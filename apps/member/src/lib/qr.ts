// QR dinamis member. Dipakai di HP member (membuat QR) dan di server (memeriksa),
// jadi hanya memakai WebCrypto, tanpa "server-only".
//
// Isi QR : SMS1.<device id>.<langkah waktu>.<tanda tangan>
// Kode   : 6 angka cadangan bila kamera tidak bisa dipakai (staff ketik nomor HP + kode).
// Langkah waktu berganti tiap 30 detik; secret per perangkat tidak pernah ikut di QR.

export const QR_STEP_SECONDS = 30;
export const QR_PREFIX = "SMS1";

export const currentStep = (ms = Date.now()) => Math.floor(ms / 1000 / QR_STEP_SECONDS);

export function b64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function fromB64url(text: string): Uint8Array<ArrayBuffer> {
  const s = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(s.length));
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

async function hmac(secret: Uint8Array<ArrayBuffer>, message: string) {
  const key = await crypto.subtle.importKey("raw", secret, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message)));
}

export async function qrToken(secret: Uint8Array<ArrayBuffer>, deviceId: string, step: number) {
  const mac = await hmac(secret, `${deviceId}.${step}`);
  // Kode 6 angka dari byte lain tanda tangan yang sama (pola RFC 4226).
  const o = mac[31] & 0x0f;
  const n = ((mac[o] & 0x7f) << 24) | (mac[o + 1] << 16) | (mac[o + 2] << 8) | mac[o + 3];
  return {
    payload: `${QR_PREFIX}.${deviceId}.${step}.${b64url(mac.slice(0, 12))}`,
    code: String(n % 1_000_000).padStart(6, "0"),
  };
}

export type ParsedQr = { deviceId: string; step: number; sig: string };

export function parseQr(text: string): ParsedQr | null {
  const m = /^SMS1\.([0-9a-f-]{36})\.(\d{1,12})\.([A-Za-z0-9_-]{16})$/.exec(text.trim());
  return m ? { deviceId: m[1], step: Number(m[2]), sig: m[3] } : null;
}

// Selisih jam HP member dengan server: diterima 1 langkah ke depan dan 2 ke belakang (sekitar 1 menit).
export const STEP_WINDOW = { behind: 2, ahead: 1 };
