"use server";

import { redirect } from "next/navigation";
import { wibToday } from "@/lib/dates";
import { clearGuard } from "@/lib/guard";
import { notifyMember } from "@/lib/notify";
import { normalizePhone } from "@/lib/phone";
import { pinProblem } from "@/lib/pin";
import { memberPassword } from "@/lib/member-auth";
import { IP_BLOCKED_MSG, ipBlocked, logAttempt } from "@/lib/ratelimit";
import { authEmailFor, hashToken } from "@/lib/tokens";
import { adminClient } from "@/lib/supabase/admin";
import { sessionClient } from "@/lib/supabase/server";

export type InviteState = { step: "phone" | "pin"; phone?: string; typed?: string; error?: string; name?: string; birth?: string };

const MAX_PHONE_TRIES = 5;
const INVALID = "Link ini sudah tidak berlaku. Minta admin outlet membuat link baru.";

type OpenToken = {
  id: string; member_id: string; purpose: "invite" | "pin_reset"; failed_attempts: number;
  members: { name: string; phone: string; birth_date: string | null; auth_user_id: string | null; account_status: string };
};

// Token yang masih bisa dipakai: belum dipakai, belum dicabut, belum lewat.
async function openToken(token: string): Promise<OpenToken | null> {
  const { data } = await adminClient()
    .from("member_tokens")
    .select("id, member_id, purpose, failed_attempts, members!inner(name, phone, birth_date, auth_user_id, account_status)")
    .eq("token_hash", hashToken(token))
    .is("used_at", null)
    .is("revoked_at", null)
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  const row = data as unknown as OpenToken | null;
  if (!row) return null;
  // Reset PIN hanya untuk member yang sudah aktivasi dan tidak diblokir.
  if (row.purpose === "pin_reset" && (!row.members.auth_user_id || row.members.account_status !== "active")) return null;
  return row;
}

// Langkah 1: nomor HP harus sama dengan nomor member. 5 kali salah, link
// dicabut supaya link yang diteruskan tidak bisa dipakai menebak.
export async function checkPhone(_: InviteState, form: FormData): Promise<InviteState> {
  const token = String(form.get("token") ?? "");
  const typed = String(form.get("phone") ?? "");
  const phone = normalizePhone(typed);
  if (await ipBlocked()) return { step: "phone", typed, error: IP_BLOCKED_MSG };
  const row = await openToken(token);
  if (!row) return { step: "phone", error: INVALID };

  if (phone && phone === row.members.phone) return { step: "pin", phone, name: row.members.name };

  await logAttempt(row.purpose, row.member_id, false);
  const tries = row.failed_attempts + 1;
  await adminClient()
    .from("member_tokens")
    .update({ failed_attempts: tries, ...(tries >= MAX_PHONE_TRIES ? { revoked_at: new Date().toISOString() } : {}) })
    .eq("id", row.id);
  if (tries >= MAX_PHONE_TRIES) return { step: "phone", error: INVALID };
  return { step: "phone", typed, error: "Nomor tidak cocok. Pakai nomor HP yang didaftarkan di outlet." };
}

// Langkah 2: buat PIN. Token baru dihabiskan di sini (bukan saat link dibuka),
// supaya pratinjau link di aplikasi chat tidak menghanguskannya.
export async function activate(_: InviteState, form: FormData): Promise<InviteState> {
  const token = String(form.get("token") ?? "");
  const phone = normalizePhone(String(form.get("phone") ?? ""));
  const pin = String(form.get("pin") ?? "");
  const name = String(form.get("name") ?? "").trim().replace(/\s+/g, " ");
  const birth = String(form.get("birth") ?? "");
  const back = { step: "pin" as const, phone: phone ?? undefined, name, birth };

  const row = await openToken(token);
  if (!row || phone !== row.members.phone) return { step: "phone", error: INVALID };

  // Undangan baru: member melengkapi nama dan tanggal lahir sebelum membuat PIN.
  const invite = row.purpose === "invite";
  if (invite && (name.length < 2 || name.length > 80)) return { ...back, error: "Isi nama lengkap kamu." };
  if (invite && (!/^\d{4}-\d{2}-\d{2}$/.test(birth) || Number.isNaN(Date.parse(birth)) || birth > wibToday() || birth < "1900-01-01")) {
    return { ...back, error: "Isi tanggal lahir yang benar." };
  }
  const problem = pinProblem(pin, String(form.get("pin2") ?? ""), invite ? birth : row.members.birth_date);
  if (problem) return { ...back, error: problem };
  if (row.purpose === "invite" && form.get("consent") !== "on") return { ...back, error: "Centang persetujuan data pribadi untuk melanjutkan." };

  const db = adminClient();
  // Satu perintah UPDATE dengan syarat = sekali pakai, aman dari dua tab bersamaan.
  const { data: consumed } = await db
    .from("member_tokens")
    .update({ used_at: new Date().toISOString() })
    .eq("id", row.id)
    .is("used_at", null)
    .is("revoked_at", null)
    .select("id");
  if (!consumed?.length) return { step: "phone", error: INVALID };
  const undo = () => db.from("member_tokens").update({ used_at: null }).eq("id", row.id);

  if (row.purpose === "pin_reset") {
    const userId = row.members.auth_user_id!;
    const { error } = await db.auth.admin.updateUserById(userId, { password: memberPassword(row.member_id, pin) });
    if (error) {
      await undo();
      console.error("reset PIN gagal", error);
      return { ...back, error: "PIN belum bisa diganti. Coba lagi sebentar." };
    }
    // Semua sesi dan QR di HP lain berhenti; kunci login dibuka.
    await db.rpc("revoke_auth_sessions", { p_user: userId });
    await db.from("member_devices").update({ revoked_at: new Date().toISOString() }).eq("member_id", row.member_id).is("revoked_at", null);
    await clearGuard("member", row.members.phone);
    await notifyMember(row.member_id, {
      category: "account", title: "PIN kamu baru saja diganti",
      body: "PIN diganti lewat link reset dari admin outlet, dan semua HP lain sudah keluar. Kalau ini bukan kamu, segera hubungi outlet.",
    });
    const supabase = await sessionClient();
    await supabase.auth.signInWithPassword({ email: authEmailFor(row.member_id), password: memberPassword(row.member_id, pin) });
    redirect("/beranda");
  }

  const { data: created, error: authError } = await db.auth.admin.createUser({
    email: authEmailFor(row.member_id),
    password: memberPassword(row.member_id, pin),
    email_confirm: true,
    app_metadata: { kind: "member", member_id: row.member_id },
  });
  if (authError || !created.user) {
    await undo();
    console.error("createUser gagal", authError);
    return { ...back, error: "Akun belum bisa dibuat. Coba lagi sebentar." };
  }

  const { data: version } = await db.from("app_settings").select("value").eq("key", "privacy_policy_version").maybeSingle();
  const now = new Date().toISOString();
  const { data: linked, error: linkError } = await db.from("members").update({
    auth_user_id: created.user.id,
    activated_at: now,
    name,
    birth_date: birth,
    pdp_consent_at: now,
    pdp_consent_version: (version?.value as string) ?? null,
  }).eq("id", row.member_id).is("auth_user_id", null).select("id");
  // Akun login yang tidak tersambung ke member membuat link terpakai tapi member tidak bisa masuk,
  // dan undangan ulang pun gagal karena akunnya sudah ada. Batalkan semuanya supaya bisa diulang.
  if (linkError || !linked?.length) {
    console.error("sambung akun member gagal", linkError);
    const { error: delError } = await db.auth.admin.deleteUser(created.user.id);
    if (delError) console.error("hapus akun yatim gagal", delError);
    await undo();
    return { ...back, error: "Akun belum bisa dibuat. Coba lagi sebentar." };
  }

  const supabase = await sessionClient();
  await supabase.auth.signInWithPassword({ email: authEmailFor(row.member_id), password: memberPassword(row.member_id, pin) });
  redirect("/beranda?baru=1");
}
