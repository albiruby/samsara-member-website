import { createHmac } from "node:crypto";

// Kunci turunan untuk password Supabase member.
// Nilainya hanya ada di server (Vercel env + .env.local). Mengganti kunci ini
// membuat semua PIN member lama tidak berlaku.
function pepper(): string {
  const value = process.env.MEMBER_AUTH_PEPPER;
  if (!value) throw new Error("MEMBER_AUTH_PEPPER belum diisi. Lihat .env.example.");
  return value;
}

// PIN 6 angka tetap dipakai di layar, tetapi yang dikirim ke Supabase Auth
// adalah turunan HMAC 256-bit. Menebak PIN langsung ke endpoint /auth/v1/token
// jadi tidak berguna tanpa kunci server.
export function memberPassword(memberId: string, pin: string): string {
  return createHmac("sha256", pepper()).update(`member:${memberId}:${pin}`).digest("base64url");
}
