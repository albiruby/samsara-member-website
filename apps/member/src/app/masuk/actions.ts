"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { guardStatus, recordAttempt } from "@/lib/guard";
import { memberPassword } from "@/lib/member-auth";
import { normalizePhone } from "@/lib/phone";
import { IP_BLOCKED_MSG, ipBlocked } from "@/lib/ratelimit";
import { authEmailFor } from "@/lib/tokens";
import { adminClient } from "@/lib/supabase/admin";
import { sessionClient } from "@/lib/supabase/server";

export type LoginState = { error?: string; phone?: string };

const WRONG = "Nomor HP atau PIN salah.";
const lockedMsg = (hard: boolean, minutes: number) => hard
  ? "Akun terkunci karena terlalu banyak PIN salah. Minta link reset PIN ke admin outlet."
  : `Terlalu banyak PIN salah. Coba lagi dalam ${minutes} menit.`;

// Kembali ke halaman asal (mis. link event) hanya untuk path internal aplikasi member.
const safeNext = (v: FormDataEntryValue | null) => {
  const s = String(v ?? "");
  return /^\/(e|undangan|paket|notifikasi)\/[A-Za-z0-9-]+$/.test(s) ? s : "/beranda";
};

// Member: 5 salah -> kunci 15 menit; 5 salah lagi -> terkunci sampai admin
// memberi link reset PIN (lib/guard.ts, sama dengan login tim). Pesan sengaja
// umum supaya tidak membocorkan apakah nomor terdaftar.
export async function login(_: LoginState, form: FormData): Promise<LoginState> {
  const typed = String(form.get("phone") ?? "");
  const phone = normalizePhone(typed);
  const pin = String(form.get("pin") ?? "");
  if (!phone || !/^\d{6}$/.test(pin)) return { error: WRONG, phone: typed };
  if (await ipBlocked()) return { error: IP_BLOCKED_MSG, phone: typed };

  const status = await guardStatus("member", phone);
  if (status.locked) return { error: lockedMsg(status.hard, status.minutes), phone: typed };

  const { data: member } = await adminClient()
    .from("members")
    .select("id, account_status, activated_at")
    .eq("phone", phone)
    .maybeSingle();

  let ok = false;
  if (member?.activated_at && member.account_status === "active") {
    const supabase = await sessionClient();
    const { error } = await supabase.auth.signInWithPassword({ email: authEmailFor(member.id), password: memberPassword(member.id, pin) });
    ok = !error;
  }

  const result = await recordAttempt("member", phone, ok);
  if (ok) redirect(safeNext(form.get("next")));
  if ("locked" in result && result.locked) return { error: lockedMsg(result.hard, result.minutes), phone: typed };
  return { error: `${WRONG} Sisa ${"left" in result ? result.left : 0} percobaan sebelum dikunci.`, phone: typed };
}

// Keluar. Bila form membawa id perangkat QR, QR di HP itu ikut dicabut.
export async function logout(form?: FormData) {
  const supabase = await sessionClient();
  const device = String(form?.get("device") ?? "");
  const jar = await cookies();
  const pushId = jar.get("smg_push")?.value ?? "";
  if (/^[0-9a-f-]{36}$/.test(device) || /^[0-9a-f-]{36}$/.test(pushId)) {
    const { data } = await supabase.auth.getUser();
    const db = adminClient();
    const { data: m } = data.user
      ? await db.from("members").select("id").eq("auth_user_id", data.user.id).maybeSingle()
      : { data: null };
    const now = new Date().toISOString();
    if (m && /^[0-9a-f-]{36}$/.test(device)) {
      await db.from("member_devices").update({ revoked_at: now }).eq("id", device).eq("member_id", m.id).is("revoked_at", null);
    }
    // Logout menghapus langganan push HP ini, supaya HP bersama tidak menerima notifikasi member lain.
    if (m && /^[0-9a-f-]{36}$/.test(pushId)) {
      await db.from("push_subscriptions").update({ revoked_at: now }).eq("id", pushId).eq("member_id", m.id);
    }
  }
  jar.delete("smg_push");
  await supabase.auth.signOut();
  redirect("/masuk");
}
