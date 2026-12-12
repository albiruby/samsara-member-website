import "server-only";
import { qrDataUrl, siteOrigin, type ShareLink } from "@/lib/links";
import { audit, type Staff } from "@/lib/staff";
import { newToken } from "@/lib/tokens";
import { adminClient } from "@/lib/supabase/admin";

export type Invite = { link: string; qr: string; expiresAt: string; name: string; phone: string; message?: string };

const INVITE_DAYS = 7;

// Membuat undangan baru; undangan lama yang masih terbuka dicabut.
// Token mentah hanya ada di respons ini, database menyimpan hash-nya.
export async function issueInvite(staff: Staff, member: { id: string; name: string; phone: string }, reissue: boolean): Promise<Invite> {
  const db = adminClient();
  await db.from("member_tokens").update({ revoked_at: new Date().toISOString() })
    .eq("member_id", member.id).eq("purpose", "invite").is("used_at", null).is("revoked_at", null);

  const { token, hash } = newToken();
  const expiresAt = new Date(Date.now() + INVITE_DAYS * 864e5).toISOString();
  const { error } = await db.from("member_tokens").insert({
    member_id: member.id, purpose: "invite", token_hash: hash, expires_at: expiresAt, created_by: staff.id,
  });
  if (error) throw error;
  await audit(staff, reissue ? "member.invite_reissue" : "member.invite", "members", member.id);

  const link = `${await siteOrigin()}/u/${token}`;
  // Teks pendamping dari Pengaturan; {nama} dan {link} diisi otomatis.
  const { data: tpl } = await db.from("app_settings").select("value").eq("key", "invite_message").maybeSingle();
  const message = typeof tpl?.value === "string" && tpl.value.trim()
    ? tpl.value.replaceAll("{nama}", member.name.split(" ")[0]).replaceAll("{link}", link)
    : undefined;
  return { link, qr: await qrDataUrl(link), expiresAt, name: member.name, phone: member.phone, message };
}

const RESET_HOURS = 24;

// Link reset PIN (24 jam, sekali pakai) setelah admin memastikan identitas
// member. Link reset lama yang masih terbuka dicabut.
export async function issuePinReset(staff: Staff, member: { id: string; name: string; phone: string }): Promise<ShareLink> {
  const db = adminClient();
  await db.from("member_tokens").update({ revoked_at: new Date().toISOString() })
    .eq("member_id", member.id).eq("purpose", "pin_reset").is("used_at", null).is("revoked_at", null);
  const { token, hash } = newToken();
  const expiresAt = new Date(Date.now() + RESET_HOURS * 3600e3).toISOString();
  const { error } = await db.from("member_tokens").insert({
    member_id: member.id, purpose: "pin_reset", token_hash: hash, expires_at: expiresAt, created_by: staff.id,
  });
  if (error) throw error;
  await audit(staff, "pin.reset_link", "members", member.id);
  const link = `${await siteOrigin()}/u/${token}`;
  return {
    link, qr: await qrDataUrl(link), expiresAt, name: member.name, phone: member.phone, title: "Link reset PIN siap",
    hint: "Minta member scan QR ini, atau kirim link ke nomor HP yang terdaftar. Member mengetik nomor HP lalu membuat PIN baru; semua HP lain keluar.",
  };
}
