import { createHash, createHmac, randomInt } from "node:crypto";

// Kunci turunan untuk password Supabase member dan hash kode pemulihan.
// Nilainya hanya ada di server (Vercel env + .env.local). Mengganti kunci ini
// membuat semua PIN member dan kode pemulihan lama tidak berlaku.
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

// Kode pemulihan 2FA: 8 karakter dari alfabet tanpa 0/O/1/I, ditampilkan
// sebagai ABCD-EFGH. Database hanya menyimpan hash-nya.
const RECOVERY_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function normalizeRecoveryCode(raw: string): string {
  return raw.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
}

export function hashRecoveryCode(raw: string): string {
  return createHash("sha256").update(`recovery:${pepper()}:${normalizeRecoveryCode(raw)}`).digest("hex");
}

export function newRecoveryCodes(count = 10): { codes: string[]; hashes: string[] } {
  const bare: string[] = [];
  while (bare.length < count) {
    let code = "";
    for (let i = 0; i < 8; i += 1) code += RECOVERY_ALPHABET[randomInt(RECOVERY_ALPHABET.length)];
    if (!bare.includes(code)) bare.push(code);
  }
  const codes = bare.map((c) => `${c.slice(0, 4)}-${c.slice(4)}`);
  return { codes, hashes: bare.map(hashRecoveryCode) };
}
