"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { FormResult } from "@/components/action-form";
import { guardStatus, recordAttempt } from "@/lib/guard";
import { memberPassword } from "@/lib/member-auth";
import { requireMember } from "@/lib/member";
import { uploadImage } from "@/lib/upload";
import { pinProblem } from "@/lib/pin";
import { IP_BLOCKED_MSG, ipBlocked } from "@/lib/ratelimit";
import { authEmailFor } from "@/lib/tokens";
import { adminClient } from "@/lib/supabase/admin";
import { sessionClient } from "@/lib/supabase/server";
import { createClient } from "@supabase/supabase-js";

// Profil singkat: tanggal lahir dan email (opsional). Nama & nomor HP diubah lewat admin.
export async function saveProfile(_: FormResult, form: FormData): Promise<FormResult> {
  const m = await requireMember();
  const email = String(form.get("email") ?? "").trim().toLowerCase() || null;
  const birth = String(form.get("birth") ?? "") || null;
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { error: "Email tidak valid." };
  if (birth && (!/^\d{4}-\d{2}-\d{2}$/.test(birth) || birth > new Date().toISOString().slice(0, 10) || birth < "1900-01-01")) {
    return { error: "Tanggal lahir tidak valid." };
  }
  await adminClient().from("members").update({ email, birth_date: birth }).eq("id", m.id);
  revalidatePath("/profil");
  return { ok: Date.now(), message: "Profil tersimpan." };
}

// Foto profil: privat, disimpan per member; foto lama dihapus saat diganti.
export async function savePhoto(_: FormResult, form: FormData): Promise<FormResult> {
  const m = await requireMember();
  const up = await uploadImage("profile-photos", `members/${m.id}`, form.get("photo"), 2);
  if (!up) return { error: "Pilih foto dulu." };
  if ("error" in up) return { error: up.error };
  const db = adminClient();
  await db.from("members").update({ photo_path: up.path }).eq("id", m.id);
  if (m.photo_path) await db.storage.from("profile-photos").remove([m.photo_path]);
  revalidatePath("/", "layout");
  return { ok: Date.now(), message: "Foto tersimpan." };
}

export async function removePhoto(): Promise<FormResult> {
  const m = await requireMember();
  const db = adminClient();
  await db.from("members").update({ photo_path: null }).eq("id", m.id);
  if (m.photo_path) await db.storage.from("profile-photos").remove([m.photo_path]);
  revalidatePath("/", "layout");
  return { ok: Date.now(), message: "Foto dihapus." };
}

// Cek PIN lama tanpa mengganti sesi yang sedang berjalan.
async function pinMatches(memberId: string, pin: string) {
  const probe = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await probe.auth.signInWithPassword({ email: authEmailFor(memberId), password: memberPassword(memberId, pin) });
  if (!error && data.session) await probe.auth.signOut({ scope: "local" });
  return !error;
}

// Ganti PIN: PIN lama wajib benar (ikut penguncian 5x salah).
export async function changePin(_: FormResult, form: FormData): Promise<FormResult> {
  const m = await requireMember();
  const old = String(form.get("old") ?? "");
  const pin = String(form.get("pin") ?? "");
  if (await ipBlocked()) return { error: IP_BLOCKED_MSG };
  const status = await guardStatus("member", m.phone);
  if (status.locked) return { error: status.hard ? "Akun terkunci. Minta link reset PIN ke admin outlet." : `Terlalu banyak PIN salah. Coba lagi dalam ${status.minutes} menit.` };
  if (!/^\d{6}$/.test(old)) return { error: "Isi PIN lama (6 angka)." };

  const ok = await pinMatches(m.id, old);
  const result = await recordAttempt("member", m.phone, ok);
  if (!ok) {
    if ("locked" in result && result.locked) {
      return { error: result.hard ? "Akun terkunci. Minta link reset PIN ke admin outlet." : `Terlalu banyak PIN salah. Coba lagi dalam ${result.minutes} menit.` };
    }
    return { error: `PIN lama salah. Sisa ${"left" in result ? result.left : 0} percobaan.` };
  }

  const problem = pinProblem(pin, String(form.get("pin2") ?? ""), m.birth_date);
  if (problem) return { error: problem };
  if (pin === old) return { error: "PIN baru harus berbeda dari PIN lama." };
  const { error } = await adminClient().auth.admin.updateUserById(m.auth_user_id, { password: memberPassword(m.id, pin) });
  if (error) { console.error("ganti PIN gagal", error); return { error: "PIN belum bisa diganti. Coba lagi." }; }
  return { ok: Date.now(), message: "PIN diganti. Pakai PIN baru saat masuk berikutnya." };
}

// Keluar dari semua HP: semua sesi dan QR perangkat dicabut, termasuk HP ini.
export async function logoutEverywhere() {
  const m = await requireMember();
  const db = adminClient();
  const now = new Date().toISOString();
  await db.from("member_devices").update({ revoked_at: now }).eq("member_id", m.id).is("revoked_at", null);
  await db.from("push_subscriptions").update({ revoked_at: now }).eq("member_id", m.id).is("revoked_at", null);
  (await cookies()).delete("smg_push");
  await db.rpc("revoke_auth_sessions", { p_user: m.auth_user_id });
  const supabase = await sessionClient();
  await supabase.auth.signOut({ scope: "local" });
  redirect("/masuk");
}
