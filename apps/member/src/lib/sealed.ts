import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

// Cookie httpOnly berisi data sementara yang tidak boleh dibaca browser:
// QR yang sedang menunggu verifikasi, dan kode pemulihan yang baru dibuat.
// Isinya dienkripsi AES-256-GCM dengan kunci turunan MEMBER_AUTH_PEPPER.
// Format: iv.tag.ciphertext (base64url).

function key() {
  const pepper = process.env.MEMBER_AUTH_PEPPER;
  if (!pepper) throw new Error("MEMBER_AUTH_PEPPER belum diisi. Lihat .env.example.");
  return createHash("sha256").update(`seal:${pepper}`).digest();
}

export function seal(data: Record<string, unknown>): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(data), "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), body].map((b) => b.toString("base64url")).join(".");
}

export function unseal<T>(token: string | undefined | null): (T & { exp: number }) | null {
  if (!token) return null;
  const [iv, tag, body] = token.split(".");
  if (!iv || !tag || !body) return null;
  try {
    const decipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64url"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    const plain = Buffer.concat([decipher.update(Buffer.from(body, "base64url")), decipher.final()]).toString("utf8");
    const value = JSON.parse(plain) as T & { exp?: number };
    if (!value.exp || value.exp < Date.now()) return null;
    return value as T & { exp: number };
  } catch {
    return null;
  }
}

// Nama cookie dan masa berlaku. Path dibatasi ke halaman 2FA supaya cookie
// tidak ikut terkirim ke seluruh aplikasi.
export const SEAL_TTL_MS = 10 * 60 * 1000;
export const MFA_COOKIE = {
  enroll: { name: "samsara_mfa_enroll", path: "/admin/2fa" },
  rotate: { name: "samsara_mfa_rotate", path: "/admin/2fa" },
  codes: { name: "samsara_mfa_codes", path: "/admin/2fa" },
} as const;
