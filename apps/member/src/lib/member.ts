import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { blockSummary, type BlockType } from "@/lib/packages";
import { memberQuotaNote, quotaBlocked, wibNow, type QuotaParams } from "@/lib/quota";
import { adminClient } from "@/lib/supabase/admin";
import { mediaUrl } from "@/lib/upload";
import { sessionClient } from "@/lib/supabase/server";

export type Member = {
  id: string; name: string; joined_at: string; phone: string; email: string | null; birth_date: string | null;
  auth_user_id: string; membership_valid_until: string | null; photo_path: string | null;
};

// Member yang sedang login (atau null). Satu kali per request.
export const currentMember = cache(async (): Promise<Member | null> => {
  const supabase = await sessionClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user || auth.user.app_metadata?.kind === "staff") return null;
  const { data } = await adminClient().from("members")
    .select("id, name, joined_at, phone, email, birth_date, auth_user_id, membership_valid_until, photo_path, account_status")
    .eq("auth_user_id", auth.user.id).maybeSingle();
  if (!data || data.account_status !== "active") return null;
  return {
    id: data.id, name: data.name, joined_at: data.joined_at, phone: data.phone, email: data.email,
    birth_date: data.birth_date, auth_user_id: data.auth_user_id, membership_valid_until: data.membership_valid_until, photo_path: data.photo_path,
  };
});

// Penjaga halaman member: bukan member aktif -> /masuk.
export async function requireMember(): Promise<Member> {
  const m = await currentMember();
  if (!m) redirect("/masuk");
  return m;
}

export const STATUS_LABEL: Record<string, string> = {
  active: "Aktif", scheduled: "Terjadwal", expired: "Berakhir", ended: "Diakhiri", cancelled: "Dibatalkan",
};
export const METHOD_LABEL: Record<string, string> = {
  cash: "Tunai", qris: "QRIS", card: "Kartu", bank_transfer: "Transfer bank", complimentary: "Komplimen", gateway: "Online",
};
export const PAY_STATUS_LABEL: Record<string, string> = {
  paid: "Lunas", verified: "Lunas", awaiting_verification: "Menunggu verifikasi", rejected: "Ditolak", refunded: "Dikembalikan",
};

export type MemberBlock = {
  id: string; type: BlockType; title: string; lines: string[];
  quota: { live: boolean; today: number; perDay: number; total: number; maxTotal: number | null; ok: boolean; note: string } | null;
};

export type UsageItem = {
  id: string; at: string; kind: "claim" | "visit"; menu: string | null; outlet: string;
  packageName: string | null; assignmentId: string | null; cancelled: boolean;
};

export type PackageDetail = {
  id: string; name: string; version: number; status: string; start: string; end: string | null;
  description: string | null; terms: string; outlets: string[]; blocks: MemberBlock[]; image: string | null;
  membershipExpired: boolean;
  payment: { method: string; amount: number; status: string } | null; usage: UsageItem[];
};

type DetailRow = {
  id: string; status: string; start_date: string; end_date: string | null;
  packages: { name: string };
  package_versions: {
    version_no: number; description: string | null; terms: string; outlet_ids: string[]; image_path: string | null;
    benefit_blocks: { id: string; type: BlockType; params: Record<string, unknown>; sort_order: number;
      benefit_block_menu_items: { menu_items: { name: string; is_active: boolean } }[] }[];
  };
  payments: { method: string; amount_idr: number; status: string } | null;
};

type UsageRow = {
  id: string; created_at: string; local_date: string; kind: "claim" | "visit"; assignment_id: string | null;
  block_id: string | null; cancelled_at: string | null;
  menu_items: { name: string } | null; outlets: { name: string; city: string | null };
  assignments: { packages: { name: string } } | null;
};

const USAGE_SELECT = "id, created_at, local_date, kind, assignment_id, block_id, cancelled_at, menu_items(name), outlets(name, city), assignments(packages(name))";

const toUsage = (u: UsageRow): UsageItem => ({
  id: u.id, at: u.created_at, kind: u.kind, menu: u.menu_items?.name ?? null, outlet: u.outlets.city ? `${u.outlets.name} ${u.outlets.city}` : u.outlets.name,
  packageName: u.assignments?.packages.name ?? null, assignmentId: u.assignment_id, cancelled: !!u.cancelled_at,
});

// Detail satu paket milik member ini (null bila bukan miliknya / tidak ada).
export async function packageDetail(memberId: string, assignmentId: string): Promise<PackageDetail | null> {
  if (!/^[0-9a-f-]{36}$/.test(assignmentId)) return null;
  const db = adminClient();
  const { data, error } = await db.from("assignments")
    .select(`id, status, start_date, end_date, packages!inner(name),
      package_versions(version_no, description, terms, outlet_ids, image_path, benefit_blocks(id, type, params, sort_order,
        benefit_block_menu_items(menu_items(name, is_active)))),
      payments(method, amount_idr, status)`)
    .eq("id", assignmentId).eq("member_id", memberId).maybeSingle();
  if (error) throw new Error("Gagal memuat paket", { cause: error });
  const r = data as unknown as DetailRow | null;
  if (!r) return null;

  const now = wibNow();
  const v = r.package_versions;
  const [{ data: outlets }, { data: used, error: usedError }, { data: holiday }, { data: owner }] = await Promise.all([
    db.from("outlets").select("id, name, city").in("id", v.outlet_ids),
    db.from("usage_logs").select(USAGE_SELECT).eq("assignment_id", r.id).eq("result", "success")
      .order("created_at", { ascending: false }).limit(500),
    db.from("public_holidays").select("holiday_date").eq("holiday_date", now.date).maybeSingle(),
    db.from("members").select("membership_valid_until").eq("id", memberId).maybeSingle(),
  ]);
  // Tanpa riwayat, sisa kuota akan tampil utuh padahal belum tentu.
  if (usedError) throw new Error("Gagal memuat pemakaian", { cause: usedError });
  const usage = ((used ?? []) as unknown as UsageRow[]);
  // Masa keanggotaan yang berakhir juga memblokir klaim di server
  // (claim_benefit). UI harus menampilkan hal yang sama.
  const membershipExpired = !!owner?.membership_valid_until && owner.membership_valid_until < now.date;
  const live = (r.status === "active" || r.status === "scheduled") && r.start_date <= now.date && !membershipExpired;

  const blocks = [...v.benefit_blocks].sort((a, b) => a.sort_order - b.sort_order).map((b): MemberBlock => {
    const menus = b.benefit_block_menu_items.map((m) => m.menu_items).filter((m) => m.is_active).map((m) => m.name);
    const s = blockSummary(b, menus);
    if (b.type !== "claim_quota") return { id: b.id, type: b.type, title: s.title, lines: s.lines.filter(Boolean), quota: null };
    const p = b.params as QuotaParams;
    // Dihitung per blok, sama seperti claim_benefit.
    const mine = usage.filter((u) => u.block_id === b.id && !u.cancelled_at);
    const today = mine.filter((u) => u.local_date === now.date).length;
    const code = live ? quotaBlocked(p, now, today, mine.length, !!holiday) : null;
    return {
      id: b.id, type: b.type, title: s.title, lines: s.lines.filter(Boolean),
      quota: { live, today, perDay: p.max_per_day, total: mine.length, maxTotal: p.max_total, ok: live && code === null,
        note: membershipExpired ? "Keanggotaan berakhir. Hubungi outlet untuk memperpanjang." : live ? memberQuotaNote(code, p, now) : "" },
    };
  });

  return {
    id: r.id, name: r.packages.name, version: v.version_no, status: r.status, start: r.start_date, end: r.end_date,
    description: v.description, terms: v.terms, image: mediaUrl(v.image_path),
    membershipExpired,
    outlets: ((outlets ?? []) as { name: string; city: string | null }[]).map((o) => (o.city ? `${o.name} ${o.city}` : o.name)),
    blocks,
    payment: r.payments ? { method: r.payments.method, amount: r.payments.amount_idr, status: r.payments.status } : null,
    usage: usage.slice(0, 30).map(toUsage),
  };
}

export type PastPackage = { id: string; name: string; status: string; start: string; end: string | null };

// Riwayat pemakaian (klaim & kunjungan yang berhasil, termasuk yang dibatalkan) dan paket yang sudah selesai.
export async function memberHistory(memberId: string) {
  const db = adminClient();
  const [{ data: used, error: usedError }, { data: past, error: pastError }] = await Promise.all([
    db.from("usage_logs").select(USAGE_SELECT).eq("member_id", memberId).eq("result", "success")
      .order("created_at", { ascending: false }).limit(200),
    db.from("assignments").select("id, status, start_date, end_date, packages!inner(name)")
      .eq("member_id", memberId).in("status", ["expired", "ended", "cancelled"]).order("start_date", { ascending: false }),
  ]);
  if (usedError || pastError) throw new Error("Gagal memuat riwayat", { cause: usedError ?? pastError });
  return {
    usage: ((used ?? []) as unknown as UsageRow[]).map(toUsage),
    past: ((past ?? []) as unknown as { id: string; status: string; start_date: string; end_date: string | null; packages: { name: string } }[])
      .map((a): PastPackage => ({ id: a.id, name: a.packages.name, status: a.status, start: a.start_date, end: a.end_date })),
  };
}
