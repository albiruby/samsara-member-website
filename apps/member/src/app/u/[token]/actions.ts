"use server";

import { redirect } from "next/navigation";
import { normalizePhone } from "@/lib/phone";
import { pinProblem } from "@/lib/pin";
import { authEmailFor, hashToken } from "@/lib/tokens";
import { adminClient } from "@/lib/supabase/admin";
import { sessionClient } from "@/lib/supabase/server";

export type InviteState = { step: "phone" | "pin"; phone?: string; typed?: string; error?: string };

const MAX_PHONE_TRIES = 5;
const INVALID = "Undangan ini sudah tidak berlaku. Minta admin outlet membuat undangan baru.";

type OpenToken = { id: string; member_id: string; failed_attempts: number; members: { phone: string } };

// Token yang masih bisa dipakai: undangan, belum dipakai, belum dicabut, belum lewat.
async function openInvite(token: string): Promise<OpenToken | null> {
  const { data } = await adminClient()
    .from("member_tokens")
    .select("id, member_id, failed_attempts, members!inner(phone)")
    .eq("token_hash", hashToken(token))
    .eq("purpose", "invite")
    .is("used_at", null)
    .is("revoked_at", null)
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  return (data as unknown as OpenToken) ?? null;
}

// Langkah 1: nomor HP harus sama dengan nomor di undangan. 5 kali salah,
// undangan dicabut supaya link yang diteruskan tidak bisa dipakai menebak.
export async function checkPhone(_: InviteState, form: FormData): Promise<InviteState> {
  const token = String(form.get("token") ?? "");
  const phone = normalizePhone(String(form.get("phone") ?? ""));
  const row = await openInvite(token);
  if (!row) return { step: "phone", error: INVALID };

  if (phone && phone === row.members.phone) return { step: "pin", phone };

  const tries = row.failed_attempts + 1;
  await adminClient()
    .from("member_tokens")
    .update({ failed_attempts: tries, ...(tries >= MAX_PHONE_TRIES ? { revoked_at: new Date().toISOString() } : {}) })
    .eq("id", row.id);
  if (tries >= MAX_PHONE_TRIES) return { step: "phone", error: INVALID };
  return { step: "phone", typed: String(form.get("phone") ?? ""), error: "Nomor tidak cocok dengan undangan ini. Pakai nomor yang didaftarkan admin." };
}

// Langkah 2: buat PIN. Token baru dihabiskan di sini (bukan saat link dibuka),
// supaya pratinjau link di aplikasi chat tidak menghanguskan undangan.
export async function activate(_: InviteState, form: FormData): Promise<InviteState> {
  const token = String(form.get("token") ?? "");
  const phone = normalizePhone(String(form.get("phone") ?? ""));
  const pin = String(form.get("pin") ?? "");
  const back = { step: "pin" as const, phone: phone ?? undefined };

  const problem = pinProblem(pin, String(form.get("pin2") ?? ""));
  if (problem) return { ...back, error: problem };
  if (form.get("consent") !== "on") return { ...back, error: "Centang persetujuan data pribadi untuk melanjutkan." };

  const row = await openInvite(token);
  if (!row || phone !== row.members.phone) return { step: "phone", error: INVALID };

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

  const { data: created, error: authError } = await db.auth.admin.createUser({
    email: authEmailFor(row.member_id),
    password: pin,
    email_confirm: true,
    app_metadata: { kind: "member", member_id: row.member_id },
  });
  if (authError || !created.user) {
    // Kembalikan token supaya member bisa mencoba lagi.
    await db.from("member_tokens").update({ used_at: null }).eq("id", row.id);
    console.error("createUser gagal", authError);
    return { ...back, error: "Akun belum bisa dibuat. Coba lagi sebentar." };
  }

  const { data: version } = await db.from("app_settings").select("value").eq("key", "privacy_policy_version").maybeSingle();
  const now = new Date().toISOString();
  await db.from("members").update({
    auth_user_id: created.user.id,
    activated_at: now,
    pdp_consent_at: now,
    pdp_consent_version: (version?.value as string) ?? null,
  }).eq("id", row.member_id);

  const supabase = await sessionClient();
  await supabase.auth.signInWithPassword({ email: authEmailFor(row.member_id), password: pin });
  redirect("/beranda?baru=1");
}
