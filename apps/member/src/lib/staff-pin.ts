import "server-only";
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

// PIN ganti pengguna di perangkat kasir (6 angka). Disimpan sebagai scrypt.
export function hashStaffPin(pin: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(pin, salt, 32);
  return `scrypt$${salt.toString("base64url")}$${hash.toString("base64url")}`;
}

export function verifyStaffPin(pin: string, stored: string | null): boolean {
  if (!stored) return false;
  const [kind, salt, hash] = stored.split("$");
  if (kind !== "scrypt" || !salt || !hash) return false;
  const expected = Buffer.from(hash, "base64url");
  const actual = scryptSync(pin, Buffer.from(salt, "base64url"), expected.length);
  return timingSafeEqual(actual, expected);
}
