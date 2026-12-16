import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { STEP_WINDOW, currentStep, parseQr, qrToken } from "@/lib/qr";
import { addDays } from "@/lib/dates";
import { menuKind, orderMenus, type MenuKind } from "@/lib/menu-order";
import { daysLabel, type BlockType } from "@/lib/packages";
import { quotaBlocked, wibNow, type QuotaParams } from "@/lib/quota";
import { adminClient } from "@/lib/supabase/admin";
import { signedUrl } from "@/lib/upload";

// ---------------------------------------------------------------------------
// Sesi scan: bukti bahwa staff ini baru saja men-scan QR member ini di outlet ini.
// Berlaku 5 menit, jadi satu kunjungan bisa beberapa klaim tanpa scan ulang.
// Ditandatangani kunci turunan dari secret key server; tidak disimpan di database.
// ---------------------------------------------------------------------------
const SESSION_MINUTES = 5;

function sessionKey() {
  const k = process.env.SUPABASE_SECRET_KEY;
  if (!k) throw new Error("SUPABASE_SECRET_KEY belum diisi");
  return createHmac("sha256", k).update("samsara-scan-session-v1").digest();
}

export type ScanSession = { m: string; o: string; s: string; exp: number };

export function signSession(memberId: string, outletId: string, staffId: string): string {
  const body = Buffer.from(JSON.stringify({ m: memberId, o: outletId, s: staffId, exp: Date.now() + SESSION_MINUTES * 60_000 })).toString("base64url");
  return `${body}.${createHmac("sha256", sessionKey()).update(body).digest("base64url")}`;
}

export function readSession(token: string, staffId: string): ScanSession | null {
  const [body, sig] = String(token).split(".");
  if (!body || !sig) return null;
  const want = createHmac("sha256", sessionKey()).update(body).digest();
  const got = Buffer.from(sig, "base64url");
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
  const s = JSON.parse(Buffer.from(body, "base64url").toString()) as ScanSession;
  return s.s === staffId && s.exp > Date.now() ? s : null;
}

// ---------------------------------------------------------------------------
// Pemeriksaan QR dan kode cadangan. Hasil: member + perangkat + langkah yang dipakai,
// atau kode penolakan (dicatat ke usage_logs bila membernya diketahui).
// ---------------------------------------------------------------------------
type Device = { id: string; member_id: string; qr_secret: string; revoked_at: string | null };
export type Verified = { ok: true; memberId: string } | { ok: false; code: string; memberId?: string };

const secretBytes = (hex: string) => {
  const raw = Buffer.from(hex.replace(/^\\x/, ""), "hex");
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  out.set(raw);
  return out;
};

const inWindow = (step: number, now = currentStep()) => step >= now - STEP_WINDOW.behind && step <= now + STEP_WINDOW.ahead;

async function burn(deviceId: string, step: number) {
  const { data, error } = await adminClient().rpc("use_qr_token", { p_device: deviceId, p_step: step });
  if (error) throw error;
  return data === true;
}

export async function verifyQr(text: string): Promise<Verified> {
  const qr = parseQr(text);
  if (!qr) return { ok: false, code: "QR_INVALID" };
  const { data } = await adminClient().from("member_devices")
    .select("id, member_id, qr_secret, revoked_at").eq("id", qr.deviceId).maybeSingle();
  const d = data as Device | null;
  if (!d) return { ok: false, code: "QR_INVALID" };
  if (d.revoked_at) return { ok: false, code: "QR_INVALID", memberId: d.member_id };

  const want = (await qrToken(secretBytes(d.qr_secret), d.id, qr.step)).payload;
  const a = Buffer.from(want), b = Buffer.from(text.trim());
  if (a.length !== b.length || !timingSafeEqual(a, b)) return { ok: false, code: "QR_INVALID", memberId: d.member_id };
  if (!inWindow(qr.step)) return { ok: false, code: "QR_EXPIRED", memberId: d.member_id };
  if (!(await burn(d.id, qr.step))) return { ok: false, code: "QR_REUSED", memberId: d.member_id };
  return { ok: true, memberId: d.member_id };
}

// Kode 6 angka + nomor HP. 5 kode salah dalam 10 menit menahan kode cadangan member itu.
export const CODE_TRIES = 5;

export async function verifyCode(phone: string, code: string): Promise<Verified> {
  const db = adminClient();
  const { data: member } = await db.from("members").select("id").eq("phone", phone).maybeSingle();
  if (!member) return { ok: false, code: "CODE_WRONG" };

  const since = new Date(Date.now() - 10 * 60_000).toISOString();
  const { count } = await db.from("usage_logs").select("id", { count: "exact", head: true })
    .eq("member_id", member.id).eq("reject_code", "CODE_WRONG").gte("created_at", since);
  if ((count ?? 0) >= CODE_TRIES) return { ok: false, code: "CODE_LOCKED", memberId: member.id };

  const { data: devices } = await db.from("member_devices")
    .select("id, member_id, qr_secret, revoked_at").eq("member_id", member.id).is("revoked_at", null);
  const now = currentStep();
  for (const d of (devices ?? []) as Device[]) {
    const secret = secretBytes(d.qr_secret);
    for (let step = now - STEP_WINDOW.behind; step <= now + STEP_WINDOW.ahead; step++) {
      if ((await qrToken(secret, d.id, step)).code !== code) continue;
      if (!(await burn(d.id, step))) return { ok: false, code: "QR_REUSED", memberId: member.id };
      return { ok: true, memberId: member.id };
    }
  }
  return { ok: false, code: "CODE_WRONG", memberId: member.id };
}

export async function logRejection(memberId: string, outletId: string, staffId: string, code: string): Promise<string | null> {
  const { data, error } = await adminClient().rpc("log_rejection", { p_member: memberId, p_outlet: outletId, p_staff: staffId, p_code: code });
  if (error) console.error("catat penolakan gagal", error);
  return (data as string | null) ?? null;
}

// ---------------------------------------------------------------------------
// Ringkasan member untuk layar staff: paket, benefit, dan sisa kuota hari ini.
// Status "bisa diklaim" di sini hanya petunjuk; keputusan akhir di claim_benefit.
// ---------------------------------------------------------------------------
export type ViewBlock =
  | { id: string; type: "claim_quota"; rule: string; menus: { id: string; name: string; category: string | null; kind: MenuKind }[];
      today: number; maxPerDay: number; total: number; maxTotal: number | null; blocked: string | null; lastAt: string | null }
  | { id: string; type: "discount"; text: string }
  | { id: string; type: "privilege"; text: string };

export type ViewPackage = {
  assignmentId: string; name: string; version: number; endDate: string | null;
  // Sisa hari sampai berakhir (0 = hari ini terakhir); null bila tanpa batas. Staff diminta menawarkan perpanjangan di H-5.
  daysLeft: number | null;
  usable: boolean; note: string | null; blocks: ViewBlock[];
  // true bila paket ini tidak berlaku di outlet tempat scan. validAt = outlet yang berlaku.
  offOutlet: boolean; validAt: string[];
};

export type MemberView = {
  id: string; name: string; phoneTail: string; joinedAt: string; photoUrl: string | null;
  problem: string | null; packages: ViewPackage[];
};

type Row = {
  id: string; status: string; start_date: string; end_date: string | null;
  packages: { name: string };
  package_versions: {
    version_no: number; outlet_ids: string[];
    benefit_blocks: { id: string; type: BlockType; params: Record<string, unknown>; sort_order: number;
      benefit_block_menu_items: { menu_items: { id: string; name: string; category: string | null; is_active: boolean; outlet_id: string } }[] }[];
  };
};

const shortDate = (d: string) =>
  new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));

export async function memberView(memberId: string, outletId: string): Promise<MemberView | null> {
  const db = adminClient();
  const now = wibNow();
  const [{ data: m, error: memberError }, { data: rows, error: rowsError }, { data: holiday }] = await Promise.all([
    db.from("members").select("id, name, phone, joined_at, photo_path, account_status, membership_valid_until").eq("id", memberId).maybeSingle(),
    db.from("assignments").select(`id, status, start_date, end_date, packages!inner(name),
      package_versions(version_no, outlet_ids, benefit_blocks(id, type, params, sort_order,
        benefit_block_menu_items(menu_items(id, name, category, is_active, outlet_id))))`)
      .eq("member_id", memberId).in("status", ["active", "scheduled"]).order("start_date"),
    db.from("public_holidays").select("name").eq("holiday_date", now.date).maybeSingle(),
  ]);
  // Gagal baca database jangan sampai tampil sebagai "tidak ada paket" di layar kasir.
  if (memberError || rowsError) throw new Error("Gagal memuat member", { cause: memberError ?? rowsError });
  if (!m) return null;
  const list = (rows ?? []) as unknown as Row[];

  const { data: outletRows } = list.length
    ? await db.from("outlets").select("id, name, city").in("id", [...new Set(list.flatMap((r) => r.package_versions.outlet_ids))])
    : { data: [] as { id: string; name: string; city: string | null }[] };
  const outletName = new Map((outletRows ?? []).map((o) => [o.id, o.city ? `${o.name} ${o.city}` : o.name]));

  const { data: used, error: usedError } = list.length
    ? await db.from("usage_logs").select("assignment_id, block_id, local_date, created_at")
      .in("assignment_id", list.map((r) => r.id)).eq("kind", "claim").eq("result", "success").is("cancelled_at", null)
    : { data: [] as { assignment_id: string; block_id: string; local_date: string; created_at: string }[], error: null };
  // Tanpa riwayat klaim, sisa kuota akan tampil utuh padahal belum tentu.
  if (usedError) throw new Error("Gagal memuat pemakaian", { cause: usedError });

  // Menu yang paling sering diklaim di outlet ini (30 hari) tampil lebih dulu di layar kasir.
  const menuIds = [...new Set(list.flatMap((r) => r.package_versions.benefit_blocks.flatMap((b) =>
    b.benefit_block_menu_items.map((x) => x.menu_items).filter((x) => x.outlet_id === outletId).map((x) => x.id))))];
  const { data: popular } = menuIds.length
    ? await db.from("usage_logs").select("menu_item_id").eq("outlet_id", outletId).eq("kind", "claim").eq("result", "success")
      .is("cancelled_at", null).gte("local_date", addDays(now.date, -29)).in("menu_item_id", menuIds).limit(5000)
    : { data: [] as { menu_item_id: string | null }[] };
  const claimCounts = new Map<string, number>();
  for (const u of popular ?? []) if (u.menu_item_id) claimCounts.set(u.menu_item_id, (claimCounts.get(u.menu_item_id) ?? 0) + 1);

  const problem = m.account_status === "blocked" ? "MEMBER_BLOCKED"
    : m.membership_valid_until && m.membership_valid_until < now.date ? "MEMBERSHIP_EXPIRED" : null;

  const packages = list.map((r): ViewPackage => {
    const v = r.package_versions;
    const covered = v.outlet_ids.includes(outletId);
    // Status "terjadwal" yang tanggalnya sudah masuk tetap berjalan, walau tugas malam belum memindahkannya.
    const started = (r.status === "active" || r.status === "scheduled") && r.start_date <= now.date;
    const validAt = v.outlet_ids.map((id) => outletName.get(id)).filter((n): n is string => !!n).sort((a, b) => a.localeCompare(b));
    const note = !covered ? "Tidak berlaku di outlet ini" : !started ? `Mulai ${shortDate(r.start_date)}` : null;
    const blocks = [...v.benefit_blocks].sort((a, b) => a.sort_order - b.sort_order).map((b): ViewBlock => {
      if (b.type === "discount") {
        const p = b.params as { percent: number; applies_to: string; categories?: string[] };
        return { id: b.id, type: "discount", text: `Diskon ${p.percent}% ${p.applies_to === "all" ? "semua menu" : (p.categories ?? []).join(", ")}` };
      }
      if (b.type === "privilege") {
        const p = b.params as { text: string; area: string | null };
        return { id: b.id, type: "privilege", text: p.area ? `${p.text} · ${p.area}` : p.text };
      }
      const p = b.params as QuotaParams;
      const mine = (used ?? []).filter((u) => u.assignment_id === r.id && u.block_id === b.id);
      const todays = mine.filter((u) => u.local_date === now.date);
      const today = todays.length;
      const last = todays.map((u) => u.created_at).sort((x, y) => Date.parse(x) - Date.parse(y)).at(-1);
      const lastAt = last ? wibNow(new Date(last)).time.replace(":", ".") : null;
      const hours = p.time_from ? `, ${p.time_from}–${p.time_to}` : "";
      const blocked = quotaBlocked(p, now, today, mine.length, !!holiday);
      return {
        id: b.id, type: "claim_quota",
        rule: `${p.max_per_day}x per hari · ${daysLabel(p.days)}${hours}${p.block_public_holidays ? " · libur nasional tidak berlaku" : ""}`,
        menus: orderMenus(b.benefit_block_menu_items.map((x) => x.menu_items).filter((x) => x.is_active && x.outlet_id === outletId)
          .map(({ id, name, category }) => ({ id, name, category, kind: menuKind(category) })), claimCounts),
        today, maxPerDay: p.max_per_day, total: mine.length, maxTotal: p.max_total, blocked, lastAt,
      };
    });
    return { assignmentId: r.id, name: r.packages.name, version: v.version_no, endDate: r.end_date,
      daysLeft: r.end_date ? Math.round((Date.parse(r.end_date) - Date.parse(now.date)) / 86_400_000) : null, usable: covered && started, note, blocks, offOutlet: !covered, validAt };
  });
  // Yang bisa dipakai di outlet ini tampil lebih dulu.
  packages.sort((a, b) => Number(b.usable) - Number(a.usable));

  return {
    id: m.id, name: m.name, phoneTail: m.phone.slice(-4), joinedAt: m.joined_at,
    photoUrl: await signedUrl("profile-photos", m.photo_path, 600),
    problem, packages,
  };
}

