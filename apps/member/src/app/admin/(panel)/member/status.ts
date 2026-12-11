// Status member untuk tampilan admin, dari kolom aktivasi + undangan terakhir.
export type TokenRow = { purpose: string; expires_at: string; used_at: string | null; revoked_at: string | null; created_at: string };

export type MemberStatus =
  | { kind: "active"; label: string }
  | { kind: "pending"; label: string; until: string }
  | { kind: "expired"; label: string };

export function memberStatus(m: { activated_at: string | null; account_status: string; member_tokens: TokenRow[] }): MemberStatus {
  if (m.activated_at) return { kind: "active", label: m.account_status === "blocked" ? "Diblokir" : "Aktif" };
  const open = m.member_tokens
    .filter((t) => t.purpose === "invite" && !t.used_at && !t.revoked_at && new Date(t.expires_at) > new Date())
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  if (open) return { kind: "pending", label: "Menunggu aktivasi", until: open.expires_at };
  return { kind: "expired", label: "Undangan kedaluwarsa" };
}

export const STATUS_STYLE: Record<MemberStatus["kind"], string> = {
  active: "text-[#2f5a34]",
  pending: "text-terracotta-text",
  expired: "text-error",
};
