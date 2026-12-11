import "server-only";
import { createHash, randomBytes } from "node:crypto";

// Token undangan / reset PIN: 32 byte acak, base64url (43 karakter).
// Database hanya menyimpan hash SHA-256-nya.
export function newToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: hashToken(token) };
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

// Akun Supabase Auth member memakai email internal yang tidak pernah dilihat
// member, supaya login nomor HP + PIN tidak membutuhkan provider SMS.
export function authEmailFor(memberId: string): string {
  return `m-${memberId}@members.samsara.internal`;
}
