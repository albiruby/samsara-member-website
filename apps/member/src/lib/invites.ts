import "server-only";
import { headers } from "next/headers";
import QRCode from "qrcode";
import { audit, type Staff } from "@/lib/staff";
import { newToken } from "@/lib/tokens";
import { adminClient } from "@/lib/supabase/admin";

export type Invite = { link: string; qr: string; expiresAt: string; name: string; phone: string };

const INVITE_DAYS = 7;

async function origin() {
  if (process.env.NEXT_PUBLIC_SITE_URL) return process.env.NEXT_PUBLIC_SITE_URL.replace(/\/$/, "");
  const h = await headers();
  return `${h.get("x-forwarded-proto") ?? "http"}://${h.get("x-forwarded-host") ?? h.get("host")}`;
}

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

  const link = `${await origin()}/u/${token}`;
  const svg = await QRCode.toString(link, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#171613", light: "#ffffff" } });
  return { link, qr: `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`, expiresAt, name: member.name, phone: member.phone };
}
