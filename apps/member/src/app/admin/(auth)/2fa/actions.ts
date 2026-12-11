"use server";

import { redirect } from "next/navigation";
import { audit, currentStaff } from "@/lib/staff";

export type EnrollState = { factorId?: string; qr?: string; secret?: string; error?: string };
export type CodeState = { error?: string };

const BAD_CODE = "Kode salah atau sudah lewat. Ketik kode terbaru dari aplikasi authenticator.";

async function signedInStaff() {
  const { supabase, staff } = await currentStaff();
  if (!staff) redirect("/admin/masuk");
  return { supabase, staff };
}

// Membuat faktor TOTP baru. Faktor yang belum diverifikasi (percobaan lama) dihapus dulu.
export async function beginEnroll(): Promise<EnrollState> {
  const { supabase } = await signedInStaff();
  const { data: list } = await supabase.auth.mfa.listFactors();
  if (list?.totp.some((f) => f.status === "verified")) redirect("/admin/2fa");
  for (const f of list?.all ?? []) {
    if (f.factor_type === "totp" && f.status !== "verified") await supabase.auth.mfa.unenroll({ factorId: f.id });
  }
  const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: "Samsara Admin", issuer: "Samsara Membership" });
  if (error || !data) {
    console.error("enroll 2FA gagal", error);
    return { error: "QR belum bisa dibuat. Coba lagi sebentar." };
  }
  return { factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret };
}

export async function verifyEnroll(_: CodeState, form: FormData): Promise<CodeState> {
  const { supabase, staff } = await signedInStaff();
  const factorId = String(form.get("factorId") ?? "");
  const code = String(form.get("code") ?? "").replace(/\s/g, "");
  if (!factorId || !/^\d{6}$/.test(code)) return { error: BAD_CODE };
  // Faktor harus milik user ini dan belum terverifikasi.
  const { data: list } = await supabase.auth.mfa.listFactors();
  if (!list?.all.some((f) => f.id === factorId && f.status !== "verified")) return { error: BAD_CODE };
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
  if (error) return { error: BAD_CODE };
  await audit(staff, "staff.mfa_enroll", "staff_accounts", staff.id);
  redirect("/admin");
}

export async function verifyCode(_: CodeState, form: FormData): Promise<CodeState> {
  const { supabase } = await signedInStaff();
  const code = String(form.get("code") ?? "").replace(/\s/g, "");
  const { data: list } = await supabase.auth.mfa.listFactors();
  const factor = list?.totp.find((f) => f.status === "verified");
  if (!factor) redirect("/admin/2fa");
  if (!/^\d{6}$/.test(code)) return { error: BAD_CODE };
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code });
  if (error) return { error: BAD_CODE };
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
