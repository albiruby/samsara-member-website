// HANYA UNTUK DEVELOPMENT: membuat member uji + link undangan, pengganti
// layar admin yang belum dibuat.
//   node --env-file=.env.local scripts/dev-invite.mjs 081234560001 "Rina Wulandari"
import { createHash, randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const [rawPhone, name = "Member Uji"] = process.argv.slice(2);
let digits = String(rawPhone ?? "").replace(/\D/g, "");
if (digits.startsWith("0")) digits = "62" + digits.slice(1);
if (!/^628\d{7,11}$/.test(digits)) {
  console.error('Pakai: node --env-file=.env.local scripts/dev-invite.mjs 0812xxxxxxxx "Nama"');
  process.exit(1);
}
const phone = "+" + digits;

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY;
if (!url || !key) { console.error("Isi SUPABASE_SECRET_KEY di .env.local dulu."); process.exit(1); }
const db = createClient(url, key, { auth: { persistSession: false } });
const must = ({ data, error }, what) => { if (error) { console.error(what, error.message); process.exit(1); } return data; };

const admin = must(await db.from("staff_accounts").select("id, outlet_id").eq("role", "admin").limit(1).single(), "admin");

let member = must(await db.from("members").select("id, activated_at").eq("phone", phone).maybeSingle(), "member");
if (!member) {
  member = must(await db.from("members").insert({
    name, phone, invited_by: admin.id, invited_outlet_id: admin.outlet_id,
  }).select("id, activated_at").single(), "insert member");

  // Contoh paket: Gold (komplimen, tanpa batas) + Work Booster 30 hari.
  const pkgs = must(await db.from("packages").select("id, name, current_version_id, package_versions!packages_current_version_fk(price_idr, duration_days)").in("name", ["Gold", "Work Booster"]), "packages");
  const today = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
  for (const p of pkgs) {
    const v = p.package_versions;
    const end = v.duration_days ? new Date(Date.parse(today) + (v.duration_days - 1) * 864e5).toISOString().slice(0, 10) : null;
    must(await db.from("assignments").insert({
      member_id: member.id, package_id: p.id, package_version_id: p.current_version_id,
      assigned_outlet_id: admin.outlet_id, price_idr: v.price_idr, start_date: today, end_date: end,
      status: "active", assigned_by: admin.id,
    }), "assign " + p.name);
  }
}
if (member.activated_at) { console.error("Member ini sudah aktif. Login di /masuk."); process.exit(1); }

await db.from("member_tokens").update({ revoked_at: new Date().toISOString() })
  .eq("member_id", member.id).eq("purpose", "invite").is("used_at", null).is("revoked_at", null);
const token = randomBytes(32).toString("base64url");
must(await db.from("member_tokens").insert({
  member_id: member.id, purpose: "invite",
  token_hash: createHash("sha256").update(token).digest("hex"),
  expires_at: new Date(Date.now() + 7 * 864e5).toISOString(),
  created_by: admin.id,
}), "token");

console.log(`Undangan untuk ${name} (${phone}), berlaku 7 hari:`);
console.log(`http://localhost:3000/u/${token}`);
