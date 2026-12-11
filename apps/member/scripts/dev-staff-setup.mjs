// HANYA UNTUK DEVELOPMENT: membuat link aktivasi akun tim (admin/superadmin)
// dari data contoh, pengganti layar "kelola tim" yang belum dibuat.
//   node --env-file=.env.local scripts/dev-staff-setup.mjs "Superadmin Dev" superadmin@samsara.test
//   node --env-file=.env.local scripts/dev-staff-setup.mjs Ayu ayu@samsara.test
import { createHash, randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const [name, rawEmail] = process.argv.slice(2);
const email = String(rawEmail ?? "").trim().toLowerCase();
if (!name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
  console.error('Pakai: node --env-file=.env.local scripts/dev-staff-setup.mjs "Nama di staff_accounts" email@contoh.test');
  process.exit(1);
}
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY;
if (!url || !key) { console.error("Isi SUPABASE_SECRET_KEY di .env.local dulu."); process.exit(1); }
const db = createClient(url, key, { auth: { persistSession: false } });

const { data: staff, error } = await db.from("staff_accounts")
  .select("id, name, role, auth_user_id").eq("name", name).in("role", ["superadmin", "admin"]).maybeSingle();
if (error || !staff) { console.error(`Akun tim "${name}" (admin/superadmin) tidak ditemukan.`); process.exit(1); }
if (staff.auth_user_id) { console.error(`${name} sudah aktif. Login di /admin/masuk.`); process.exit(1); }

const up = await db.from("staff_accounts").update({ email }).eq("id", staff.id);
if (up.error) { console.error("Email gagal disimpan:", up.error.message); process.exit(1); }
await db.from("staff_tokens").update({ revoked_at: new Date().toISOString() })
  .eq("staff_id", staff.id).is("used_at", null).is("revoked_at", null);
const token = randomBytes(32).toString("base64url");
const ins = await db.from("staff_tokens").insert({
  staff_id: staff.id, purpose: "setup",
  token_hash: createHash("sha256").update(token).digest("hex"),
  expires_at: new Date(Date.now() + 72 * 3600e3).toISOString(),
});
if (ins.error) { console.error("Token gagal dibuat:", ins.error.message); process.exit(1); }

console.log(`Link aktivasi ${staff.name} (${staff.role}, ${email}), berlaku 72 jam:`);
console.log(`http://localhost:3000/admin/aktivasi/${token}`);
