import "server-only";
import { qrDataUrl, siteOrigin, type ShareLink } from "@/lib/links";
import { audit, type Staff } from "@/lib/staff";
import { newToken } from "@/lib/tokens";
import { adminClient } from "@/lib/supabase/admin";

const HOURS = { setup: 72, password_reset: 24 } as const;

// Link aktivasi (akun baru) atau reset password akun tim. Link lama yang
// masih terbuka dicabut; database hanya menyimpan hash token.
export async function issueStaffLink(
  actor: Staff, target: { id: string; name: string }, purpose: "setup" | "password_reset",
): Promise<ShareLink> {
  const db = adminClient();
  await db.from("staff_tokens").update({ revoked_at: new Date().toISOString() })
    .eq("staff_id", target.id).is("used_at", null).is("revoked_at", null);
  const { token, hash } = newToken();
  const expiresAt = new Date(Date.now() + HOURS[purpose] * 3600e3).toISOString();
  const { error } = await db.from("staff_tokens").insert({
    staff_id: target.id, purpose, token_hash: hash, expires_at: expiresAt, created_by: actor.id,
  });
  if (error) throw error;
  await audit(actor, purpose === "setup" ? "staff.setup_link" : "staff.password_reset_link", "staff_accounts", target.id);

  const link = `${await siteOrigin()}/admin/aktivasi/${token}`;
  return {
    link, qr: await qrDataUrl(link), expiresAt, name: target.name,
    title: purpose === "setup" ? "Link aktivasi siap" : "Link reset password siap",
    hint: purpose === "setup"
      ? "Kirim ke pemilik akun lewat jalur pribadi. Mereka membuat password sendiri, berlaku 72 jam, sekali pakai."
      : "Kirim ke pemilik akun lewat jalur pribadi. Password lama berhenti berlaku setelah link dipakai. Berlaku 24 jam, sekali pakai.",
  };
}
