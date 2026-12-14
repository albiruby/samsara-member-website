"use server";

import { createClient } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import { guardStatus, recordAttempt, type GuardStatus } from "@/lib/guard";
import { adminClient } from "@/lib/supabase/admin";
import { audit, currentStaff, type Staff } from "@/lib/staff";
import { clearSealedCookie, consumeRecoveryCode, issueRecoveryCodes, readSealedCookie, setSealedCookie } from "@/lib/mfa";

export type EnrollState = { error?: string };
export type CodeState = { error?: string };

const WRONG_CODE = "Kode salah. Ketik kode 6 digit yang sedang tampil di aplikasi authenticator.";
const SESSION_GONE = "Sesi kode sudah habis. Muat ulang halaman lalu coba lagi.";

function lockMessage(status: GuardStatus): string | null {
  if (!status.locked) return null;
  return status.hard
    ? "Percobaan kode 2FA terkunci. Minta superadmin lain membuka kunci di halaman Tim."
    : `Terlalu banyak kode salah. Coba lagi dalam ${status.minutes} menit.`;
}

function codeMessage(error: { code?: string; status?: number } | null): string {
  if (!error) return WRONG_CODE;
  if (error.code === "mfa_challenge_expired" || error.code === "mfa_factor_not_found") return SESSION_GONE;
  if (error.status === 429) return "Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi.";
  return WRONG_CODE;
}

// Nama entri di aplikasi authenticator. Issuer tetap "Samsara Membership",
// nama akun memuat email supaya beberapa akun tidak tertukar.
function factorName(staff: Staff, rotated = false): string {
  const base = `Samsara · ${staff.email ?? staff.name}`;
  if (!rotated) return base.slice(0, 45);
  const day = new Intl.DateTimeFormat("id-ID", { day: "2-digit", month: "2-digit", timeZone: "Asia/Jakarta" }).format(new Date());
  return `${base} (${day})`.slice(0, 50);
}

function guardId(staff: Staff): string {
  return staff.email ?? staff.id;
}

async function signedInStaff() {
  const { supabase, staff } = await currentStaff();
  if (!staff) redirect("/admin/masuk");
  return { supabase, staff };
}

// Cek password tanpa menyentuh cookie sesi: klien sekali pakai, sesinya
// langsung dicabut. signInWithPassword lewat sessionClient akan menurunkan
// sesi AAL2 ke AAL1 di tengah proses rotasi.
async function passwordOk(staff: Staff, password: string): Promise<boolean> {
  if (!staff.email) return false;
  const probe = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } },
  );
  const { data, error } = await probe.auth.signInWithPassword({ email: staff.email, password });
  if (error || !data.session) return false;
  try {
    await adminClient().auth.admin.signOut(data.session.access_token, "local");
  } catch {
    // Sesi probe tetap hilang bersama proses; kegagalan pencabutan tidak
    // menggagalkan konfirmasi password.
  }
  return true;
}

// ---------------------------------------------------------------------------
// Enroll (belum punya faktor)
// ---------------------------------------------------------------------------

// Membuat faktor TOTP baru dan menyimpan QR di cookie tersegel. Klik ulang
// atau reload memakai QR yang sama, tidak membuat entri baru di authenticator.
export async function beginEnroll(): Promise<EnrollState> {
  const { supabase, staff } = await signedInStaff();
  const { data: list } = await supabase.auth.mfa.listFactors();
  if (list?.totp.some((f) => f.status === "verified")) redirect("/admin/2fa");

  for (const f of list?.all ?? []) {
    if (f.factor_type === "totp" && f.status !== "verified") await supabase.auth.mfa.unenroll({ factorId: f.id });
  }
  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: "totp",
    friendlyName: factorName(staff),
    issuer: "Samsara Membership",
  });
  if (error || !data) {
    console.error("enroll 2FA gagal", error);
    return { error: "QR belum bisa dibuat. Coba lagi sebentar." };
  }
  await setSealedCookie("enroll", { factorId: data.id, uri: data.totp.uri, secret: data.totp.secret });
  redirect("/admin/2fa");
}

export async function verifyEnroll(_: CodeState, form: FormData): Promise<CodeState> {
  const { supabase, staff } = await signedInStaff();
  const pending = await readSealedCookie<{ factorId: string }>("enroll");
  const code = String(form.get("code") ?? "").replace(/\s/g, "");
  if (!pending) return { error: "QR sudah kedaluwarsa. Muat ulang halaman untuk menampilkan QR baru." };

  const unlock = lockMessage(await guardStatus("totp", guardId(staff)));
  if (unlock) return { error: unlock };
  if (!/^\d{6}$/.test(code)) return { error: WRONG_CODE };

  // Faktor harus milik user ini dan belum terverifikasi.
  const { data: list } = await supabase.auth.mfa.listFactors();
  if (!list?.all.some((f) => f.id === pending.factorId && f.status !== "verified")) {
    await clearSealedCookie("enroll");
    return { error: "QR ini sudah tidak berlaku. Muat ulang halaman untuk menampilkan QR baru." };
  }

  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: pending.factorId, code });
  const attempt = await recordAttempt("totp", guardId(staff), !error);
  if (error) {
    if ("locked" in attempt) return { error: lockMessage(attempt) ?? WRONG_CODE };
    return { error: codeMessage(error) };
  }

  await clearSealedCookie("enroll");
  const codes = await issueRecoveryCodes(staff.id);
  await setSealedCookie("codes", { codes });
  await audit(staff, "staff.mfa_enroll", "staff_accounts", staff.id);
  redirect("/admin/2fa/kode");
}

// ---------------------------------------------------------------------------
// Verifikasi saat login (faktor sudah ada)
// ---------------------------------------------------------------------------

export async function verifyCode(_: CodeState, form: FormData): Promise<CodeState> {
  const { supabase, staff } = await signedInStaff();
  const unlock = lockMessage(await guardStatus("totp", guardId(staff)));
  if (unlock) return { error: unlock };

  const code = String(form.get("code") ?? "").replace(/\s/g, "");
  const { data: list } = await supabase.auth.mfa.listFactors();
  const factor = list?.totp.find((f) => f.status === "verified");
  if (!factor) redirect("/admin/2fa");
  if (!/^\d{6}$/.test(code)) return { error: WRONG_CODE };

  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code });
  const attempt = await recordAttempt("totp", guardId(staff), !error);
  if (error) {
    if ("locked" in attempt) return { error: lockMessage(attempt) ?? WRONG_CODE };
    return { error: codeMessage(error) };
  }
  redirect("/admin");
}

// ---------------------------------------------------------------------------
// Rotasi: pindah HP / ganti aplikasi authenticator
// ---------------------------------------------------------------------------

export async function startRotation(_: EnrollState, form: FormData): Promise<EnrollState> {
  const { supabase, staff } = await signedInStaff();
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal?.currentLevel !== "aal2") redirect("/admin/2fa");

  const unlock = lockMessage(await guardStatus("staff", guardId(staff)));
  if (unlock) return { error: unlock };
  const password = String(form.get("password") ?? "");
  if (!password) return { error: "Isi password akun ini." };

  const ok = await passwordOk(staff, password);
  const attempt = await recordAttempt("staff", guardId(staff), ok);
  if (!ok) {
    if ("locked" in attempt) return { error: lockMessage(attempt) ?? "Password salah." };
    return { error: "Password salah." };
  }

  const { data: list } = await supabase.auth.mfa.listFactors();
  if (!list?.totp.some((f) => f.status === "verified")) redirect("/admin/2fa");

  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: "totp",
    friendlyName: factorName(staff, true),
    issuer: "Samsara Membership",
  });
  if (error || !data) {
    console.error("rotasi 2FA gagal", error);
    return { error: "Authenticator baru belum bisa dibuat. Coba lagi sebentar." };
  }
  await setSealedCookie("rotate", { factorId: data.id, uri: data.totp.uri, secret: data.totp.secret });
  redirect("/admin/2fa/ganti");
}

export async function finishRotation(_: CodeState, form: FormData): Promise<CodeState> {
  const { supabase, staff } = await signedInStaff();
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal?.currentLevel !== "aal2") redirect("/admin/2fa");

  const pending = await readSealedCookie<{ factorId: string }>("rotate");
  if (!pending) return { error: "Sesi ganti authenticator sudah habis. Mulai lagi dari halaman keamanan." };

  const unlock = lockMessage(await guardStatus("totp", guardId(staff)));
  if (unlock) return { error: unlock };

  const code = String(form.get("code") ?? "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(code)) return { error: WRONG_CODE };

  const { data: list } = await supabase.auth.mfa.listFactors();
  if (!list?.all.some((f) => f.id === pending.factorId && f.status !== "verified")) {
    await clearSealedCookie("rotate");
    return { error: "Faktor baru sudah tidak ada. Mulai lagi dari halaman keamanan." };
  }

  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: pending.factorId, code });
  const attempt = await recordAttempt("totp", guardId(staff), !error);
  if (error) {
    if ("locked" in attempt) return { error: lockMessage(attempt) ?? WRONG_CODE };
    return { error: codeMessage(error) };
  }

  // Faktor lama baru dihapus setelah faktor baru terbukti bisa dipakai.
  const { data: user } = await supabase.auth.getUser();
  const userId = user.user?.id;
  if (!userId) redirect("/admin/masuk");
  const db = adminClient();
  const { data: all } = await db.auth.admin.mfa.listFactors({ userId });
  for (const f of all?.factors ?? []) {
    if (f.id !== pending.factorId) await db.auth.admin.mfa.deleteFactor({ id: f.id, userId });
  }

  await clearSealedCookie("rotate");
  const codes = await issueRecoveryCodes(staff.id);
  await setSealedCookie("codes", { codes });
  await audit(staff, "staff.mfa_rotate", "staff_accounts", staff.id);
  redirect("/admin/2fa/kode");
}

export async function cancelRotation(): Promise<void> {
  const { supabase, staff } = await signedInStaff();
  const pending = await readSealedCookie<{ factorId: string }>("rotate");
  if (pending) {
    const { data: user } = await supabase.auth.getUser();
    if (user.user) {
      try {
        await adminClient().auth.admin.mfa.deleteFactor({ id: pending.factorId, userId: user.user.id });
      } catch (error) {
        console.error("batalkan rotasi 2FA gagal", error);
      }
    }
    await audit(staff, "staff.mfa_rotate_cancel", "staff_accounts", staff.id);
  }
  await clearSealedCookie("rotate");
  redirect("/admin/2fa");
}

// ---------------------------------------------------------------------------
// HP hilang: password + satu kode pemulihan
// ---------------------------------------------------------------------------

export async function recoverMfa(_: CodeState, form: FormData): Promise<CodeState> {
  const { staff } = await signedInStaff();
  if (!staff.email) return { error: "Akun ini tidak punya email login." };

  const unlock = lockMessage(await guardStatus("totp", guardId(staff)));
  if (unlock) return { error: unlock };

  const password = String(form.get("password") ?? "");
  const recovery = String(form.get("recovery") ?? "");
  if (!password || !recovery) return { error: "Isi password dan satu kode pemulihan." };

  // Password salah tetap dihitung di kunci login biasa.
  const passOk = await passwordOk(staff, password);
  if (!passOk) await recordAttempt("staff", guardId(staff), false);

  const codeOk = passOk ? await consumeRecoveryCode(staff.id, recovery) : false;
  const attempt = await recordAttempt("totp", guardId(staff), passOk && codeOk);

  if (!passOk || !codeOk) {
    if ("locked" in attempt) return { error: lockMessage(attempt) ?? "Password atau kode pemulihan tidak cocok." };
    return { error: "Password atau kode pemulihan tidak cocok." };
  }

  const db = adminClient();
  const { data: row } = await db.from("staff_accounts").select("auth_user_id").eq("id", staff.id).maybeSingle();
  const userId = row?.auth_user_id as string | null | undefined;
  if (userId) {
    const { data: factors } = await db.auth.admin.mfa.listFactors({ userId });
    for (const f of factors?.factors ?? []) await db.auth.admin.mfa.deleteFactor({ id: f.id, userId });
    await db.rpc("revoke_auth_sessions", { p_user: userId });
  }
  await clearSealedCookie("rotate");
  await clearSealedCookie("enroll");
  await audit(staff, "staff.mfa_recover", "staff_accounts", staff.id);
  redirect("/admin/masuk?pulih=1");
}

// ---------------------------------------------------------------------------
// Halaman kode pemulihan (tampil sekali)
// ---------------------------------------------------------------------------

export async function finishCodes(): Promise<void> {
  await clearSealedCookie("codes");
  redirect("/admin");
}

/**
 * Hanya development: kode 2FA saat ini untuk superadmin uji, dari DEV_SUPERADMIN_TOTP_SECRET.
 * Ditolak di production dan untuk akun selain DEV_SUPERADMIN_EMAIL.
 */
export async function devTotpCode(): Promise<Record<string, string>> {
  const secret = process.env.DEV_SUPERADMIN_TOTP_SECRET;
  if (process.env.NODE_ENV !== "development" || !secret) return {};
  const { staff } = await currentStaff();
  if (!staff || staff.email !== process.env.DEV_SUPERADMIN_EMAIL) return {};
  const { totp } = await import("@/lib/dev-totp");
  return { code: totp(secret) };
}
