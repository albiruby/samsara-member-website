// Uji beban + konkurensi klaim di database DEV.
//
// Mengirim N klaim bersamaan untuk satu paket member lewat claim_benefit (fungsi yang
// sama dengan layar scan), lalu memeriksa:
//   1. jumlah klaim sukses tidak melebihi max_per_day (penguncian baris bekerja),
//   2. waktu respons p50 / p95.
// Baris usage_logs yang dibuat skrip ini dihapus lagi di akhir.
//
// Pakai (dari apps/member, env dari .env.local):
//   node --env-file=.env.local scripts/load-scan.mjs --assignment <uuid> --block <uuid> --menu <uuid> \
//        --outlet <uuid> --staff <uuid> [--n 30] --i-know-this-writes-to-dev
//
// JANGAN dijalankan ke database production.
import { createClient } from "@supabase/supabase-js";

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, v, i, all) => {
  if (v.startsWith("--")) acc.push([v.slice(2), all[i + 1]?.startsWith("--") || all[i + 1] === undefined ? true : all[i + 1]]);
  return acc;
}, []));

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY;
const DEV_REF = "unwgbvjjtsmigzicdmpn";
if (!args["i-know-this-writes-to-dev"]) { console.error("Tambahkan --i-know-this-writes-to-dev (skrip ini menulis ke database)."); process.exit(1); }
if (!url || !key) { console.error("NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SECRET_KEY belum ada."); process.exit(1); }
if (!url.includes(DEV_REF)) { console.error("Ditolak: URL bukan project Supabase dev."); process.exit(1); }
for (const k of ["assignment", "block", "menu", "outlet", "staff"]) {
  if (!/^[0-9a-f-]{36}$/.test(String(args[k] ?? ""))) { console.error(`--${k} <uuid> wajib.`); process.exit(1); }
}

const n = Number(args.n ?? 30);
const db = createClient(url, key, { auth: { persistSession: false } });
const { data: a } = await db.from("assignments").select("member_id").eq("id", args.assignment).single();
const { data: blk } = await db.from("benefit_blocks").select("params").eq("id", args.block).single();
if (!a || !blk) { console.error("Assignment / blok tidak ditemukan."); process.exit(1); }

const started = new Date().toISOString();
const times = [];
const results = await Promise.all(Array.from({ length: n }, async () => {
  const t0 = performance.now();
  const { data, error } = await db.rpc("claim_benefit", {
    p_member: a.member_id, p_assignment: args.assignment, p_block: args.block, p_menu: args.menu, p_outlet: args.outlet, p_staff: args.staff,
  });
  times.push(performance.now() - t0);
  return error ? { error: error.message } : data;
}));

const ok = results.filter((r) => r?.ok).length;
const codes = results.reduce((m, r) => { const c = r?.error ?? r?.code ?? "OK"; m[c] = (m[c] ?? 0) + 1; return m; }, {});
times.sort((x, y) => x - y);
const pct = (p) => times[Math.min(times.length - 1, Math.floor((p / 100) * times.length))].toFixed(0);
const max = blk.params.max_per_day;

console.log(`${n} klaim bersamaan -> sukses ${ok}, hasil:`, codes);
console.log(`waktu respons p50 ${pct(50)} ms, p95 ${pct(95)} ms, maks ${times.at(-1).toFixed(0)} ms`);

// Bersihkan semua baris yang dibuat skrip ini.
const { error: delError } = await db.from("usage_logs").delete().eq("assignment_id", args.assignment).eq("staff_id", args.staff).gte("created_at", started);
if (delError) console.error("Pembersihan gagal, hapus manual:", delError.message);

if (ok > max) { console.error(`GAGAL: ${ok} klaim sukses melebihi batas harian ${max}.`); process.exit(2); }
console.log(`LULUS: klaim sukses (${ok}) tidak melebihi batas harian (${max}).`);
