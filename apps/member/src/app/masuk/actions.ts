"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { normalizePhone } from "@/lib/phone";
import { authEmailFor } from "@/lib/tokens";
import { adminClient } from "@/lib/supabase/admin";
import { sessionClient } from "@/lib/supabase/server";

export type LoginState = { error?: string; phone?: string };

const MAX_FAILS = 5;
const SOFT_LOCK_MINUTES = 15;
const WRONG = "Nomor HP atau PIN salah.";

// Member: 5 salah -> kunci 15 menit; 5 salah lagi -> terkunci sampai admin
// memberi link reset PIN. Pesan sengaja umum supaya tidak membocorkan
// apakah nomor terdaftar.
export async function login(_: LoginState, form: FormData): Promise<LoginState> {
  const phone = normalizePhone(String(form.get("phone") ?? ""));
  const pin = String(form.get("pin") ?? "");
  const typed = String(form.get("phone") ?? "");
  if (!phone || !/^\d{6}$/.test(pin)) return { error: WRONG, phone: typed };

  const db = adminClient();
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() || null;

  const { data: guard } = await db
    .from("login_guards")
    .select("failed_count, soft_locks, locked_until, hard_locked_at")
    .eq("subject_kind", "member")
    .eq("identifier", phone)
    .maybeSingle();

  if (guard?.hard_locked_at) {
    return { error: "Akun terkunci karena terlalu banyak PIN salah. Minta link reset PIN ke admin outlet.", phone: typed };
  }
  if (guard?.locked_until && new Date(guard.locked_until) > new Date()) {
    const mins = Math.ceil((new Date(guard.locked_until).getTime() - Date.now()) / 60000);
    return { error: `Terlalu banyak PIN salah. Coba lagi dalam ${mins} menit.`, phone: typed };
  }

  const { data: member } = await db
    .from("members")
    .select("id, account_status, activated_at")
    .eq("phone", phone)
    .maybeSingle();

  let ok = false;
  if (member?.activated_at && member.account_status === "active") {
    const supabase = await sessionClient();
    const { error } = await supabase.auth.signInWithPassword({ email: authEmailFor(member.id), password: pin });
    ok = !error;
  }

  await db.from("login_attempts").insert({ subject_kind: "member", identifier: phone, ip, success: ok });

  if (ok) {
    await db.from("login_guards").upsert({
      subject_kind: "member", identifier: phone, failed_count: 0, locked_until: null, updated_at: new Date().toISOString(),
    });
    redirect("/beranda");
  }

  const fails = (guard?.failed_count ?? 0) + 1;
  const next = { subject_kind: "member", identifier: phone, updated_at: new Date().toISOString() } as Record<string, unknown>;
  if (fails >= MAX_FAILS) {
    next.failed_count = 0;
    if ((guard?.soft_locks ?? 0) >= 1) {
      next.hard_locked_at = new Date().toISOString();
    } else {
      next.soft_locks = 1;
      next.locked_until = new Date(Date.now() + SOFT_LOCK_MINUTES * 60000).toISOString();
    }
  } else {
    next.failed_count = fails;
  }
  await db.from("login_guards").upsert(next);

  if (fails >= MAX_FAILS) {
    return { error: next.hard_locked_at
      ? "Akun terkunci karena terlalu banyak PIN salah. Minta link reset PIN ke admin outlet."
      : `Terlalu banyak PIN salah. Coba lagi dalam ${SOFT_LOCK_MINUTES} menit.`, phone: typed };
  }
  return { error: `${WRONG} Sisa ${MAX_FAILS - fails} percobaan sebelum dikunci.`, phone: typed };
}

// Keluar. Bila form membawa id perangkat QR, QR di HP itu ikut dicabut.
export async function logout(form?: FormData) {
  const supabase = await sessionClient();
  const device = String(form?.get("device") ?? "");
  if (/^[0-9a-f-]{36}$/.test(device)) {
    const { data } = await supabase.auth.getUser();
    const db = adminClient();
    const { data: m } = data.user
      ? await db.from("members").select("id").eq("auth_user_id", data.user.id).maybeSingle()
      : { data: null };
    if (m) {
      await db.from("member_devices").update({ revoked_at: new Date().toISOString() })
        .eq("id", device).eq("member_id", m.id).is("revoked_at", null);
    }
  }
  await supabase.auth.signOut();
  redirect("/masuk");
}
