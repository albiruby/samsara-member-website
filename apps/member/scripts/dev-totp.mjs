// HANYA UNTUK DEVELOPMENT: mencetak kode 2FA superadmin uji dari
// DEV_SUPERADMIN_TOTP_SECRET di .env.local (pengganti aplikasi authenticator).
//   node --env-file=.env.local scripts/dev-totp.mjs
import { createHmac } from "node:crypto";

const secret = process.env.DEV_SUPERADMIN_TOTP_SECRET;
if (!secret) { console.error("DEV_SUPERADMIN_TOTP_SECRET belum ada di .env.local"); process.exit(1); }
const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
let bits = "";
for (const c of secret.replace(/=+$/, "").toUpperCase()) bits += alphabet.indexOf(c).toString(2).padStart(5, "0");
const key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
const step = Math.floor(Date.now() / 1000 / 30);
const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(step));
const h = createHmac("sha1", key).update(msg).digest();
const o = h[h.length - 1] & 15;
const code = ((h.readUInt32BE(o) & 0x7fffffff) % 1e6).toString().padStart(6, "0");
console.log(code, `(berlaku ${30 - (Math.floor(Date.now() / 1000) % 30)} detik lagi)`);
