import "server-only";
import { dailyLimitMessage } from "@/lib/claims";
import { normalizePhone } from "@/lib/phone";
import { memberView, logRejection, readSession, signSession, verifyCode, verifyQr, type MemberView, type Verified } from "@/lib/scan";
import type { Actor } from "@/lib/actor";
import { adminClient } from "@/lib/supabase/admin";

export type Found = { session: string; view: MemberView };
export type Rejected = { code: string; name?: string };
export type LookupResult = { found: Found } | { rejected: Rejected } | { error: string };

export type ClaimResult = {
  ok: boolean; code: string | null; title: string; detail: string | null;
  view: MemberView | null; time: string;
  unsure?: boolean; // koneksi putus: belum diketahui tercatat atau tidak
};

export const time = () => new Intl.DateTimeFormat("id-ID", { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "Asia/Jakarta" }).format(new Date());

// Usage log dari perangkat kasir ditandai device_id-nya.
async function tagDevice(actor: Actor, logId: string | null | undefined) {
  if (actor.deviceId && logId) await adminClient().from("usage_logs").update({ device_id: actor.deviceId }).eq("id", logId);
}

async function finish(actor: Actor, v: Verified, outletId: string): Promise<LookupResult> {
  const staff = actor.staff;
  if (!actor.outletOk(outletId)) return { error: "Outlet tidak boleh dipakai akun ini." };
  if (!v.ok) {
    if (v.memberId) await tagDevice(actor, await logRejection(v.memberId, outletId, staff.id, v.code));
    const name = v.memberId && v.code !== "CODE_WRONG"
      ? (await adminClient().from("members").select("name").eq("id", v.memberId).maybeSingle()).data?.name
      : undefined;
    return { rejected: { code: v.code, name } };
  }
  const view = await memberView(v.memberId, outletId);
  if (!view) return { error: "Member tidak ditemukan." };
  if (view.problem) {
    await tagDevice(actor, await logRejection(view.id, outletId, staff.id, view.problem));
    return { rejected: { code: view.problem, name: view.name } };
  }
  return { found: { session: signSession(view.id, outletId, staff.id), view } };
}

export async function lookupQrAs(actor: Actor, outletId: string, text: string): Promise<LookupResult> {
  return finish(actor, await verifyQr(String(text).slice(0, 200)), outletId);
}

export async function lookupCodeAs(actor: Actor, outletId: string, phoneInput: string, codeInput: string): Promise<LookupResult> {
  const phone = normalizePhone(phoneInput);
  const code = String(codeInput).replace(/\D/g, "");
  if (!phone) return { error: "Nomor HP tidak valid." };
  if (code.length !== 6) return { error: "Kode terdiri dari 6 angka." };
  return finish(actor, await verifyCode(phone, code), outletId);
}

// Setelah klaim/kunjungan, hasilnya tetap ditampilkan walau tampilan member gagal dimuat ulang,
// supaya kasir tidak mengulang klaim yang sebenarnya sudah tercatat.
async function viewAfter(memberId: string, outletId: string) {
  try { return await memberView(memberId, outletId); } catch (e) { console.error("muat ulang member gagal", e); return null; }
}

export const EXPIRED: ClaimResult = { ok: false, code: null, title: "Sesi scan habis", detail: "Scan ulang QR member.", view: null, time: "" };

export async function claimAs(actor: Actor, session: string, assignmentId: string, blockId: string, menuId: string): Promise<ClaimResult> {
  const staff = actor.staff;
  const s = readSession(String(session), staff.id);
  if (!s || !actor.outletOk(s.o)) return { ...EXPIRED, time: time() };

  const db = adminClient();
  const { data, error } = await db.rpc("claim_benefit", {
    p_member: s.m, p_assignment: assignmentId, p_block: blockId, p_menu: menuId, p_outlet: s.o, p_staff: staff.id,
  });
  if (error) { console.error("klaim gagal", error); return { ok: false, code: null, title: "Klaim belum tercatat", detail: "Coba lagi.", view: await viewAfter(s.m, s.o), time: time() }; }

  const r = data as { ok: boolean; code: string | null; log_id: string; today: number; total: number };
  await tagDevice(actor, r.log_id);
  const { data: menu } = await db.from("menu_items").select("name").eq("id", menuId).maybeSingle();
  const view = await viewAfter(s.m, s.o);
  const block = view?.packages.flatMap((p) => p.blocks).find((b) => b.id === blockId);
  const quota = block?.type === "claim_quota"
    ? `Hari ini ${r.today}/${block.maxPerDay}${block.maxTotal !== null ? ` · total ${r.total}/${block.maxTotal}` : ""}`
    : null;
  const detail = r.code === "DAILY_LIMIT" && block?.type === "claim_quota" ? dailyLimitMessage(block.lastAt) : quota;
  return { ok: r.ok, code: r.code, title: menu?.name ?? "Klaim", detail, view, time: time() };
}

export async function visitAs(actor: Actor, session: string, assignmentId: string, receipt: string, amountInput: string): Promise<ClaimResult> {
  const staff = actor.staff;
  const s = readSession(String(session), staff.id);
  if (!s || !actor.outletOk(s.o)) return { ...EXPIRED, time: time() };

  const digits = String(amountInput).replace(/\D/g, "");
  const amount = digits ? Number(digits) : null;
  if (amount !== null && amount > 1_000_000_000) return { ok: false, code: null, title: "Nominal terlalu besar", detail: null, view: await viewAfter(s.m, s.o), time: time() };

  const { data: logId, error } = await adminClient().rpc("record_visit", {
    p_member: s.m, p_assignment: assignmentId, p_outlet: s.o, p_staff: staff.id,
    p_receipt: String(receipt).trim().slice(0, 40), p_amount: amount,
  });
  const view = await viewAfter(s.m, s.o);
  if (error) {
    const msg = error.message.startsWith("CLAIM: ") ? error.message.slice(7) : "Kunjungan belum tercatat. Coba lagi.";
    if (!error.message.startsWith("CLAIM: ")) console.error("kunjungan gagal", error);
    return { ok: false, code: null, title: "Kunjungan ditolak", detail: msg, view, time: time() };
  }
  await tagDevice(actor, logId as string);
  return { ok: true, code: null, title: "Kunjungan tercatat", detail: receipt ? `Struk ${String(receipt).trim()}` : null, view, time: time() };
}
