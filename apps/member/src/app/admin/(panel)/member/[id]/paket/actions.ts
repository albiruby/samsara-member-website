"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { notifyMember } from "@/lib/notify";
import { z } from "zod";
import { fmtDate, wibToday } from "@/lib/dates";
import { outletLabel } from "@/lib/outlet-match";
import { canViewMember } from "@/lib/member-access";
import { audit, canManageOutlet, requireStaff } from "@/lib/staff";
import { adminClient } from "@/lib/supabase/admin";

export type AssignState = { error?: string; values?: Record<string, string> };

const METHODS = ["cash", "qris", "card", "bank_transfer", "complimentary"] as const;
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal tidak valid.");
const Input = z.object({
  memberId: z.uuid(),
  packageId: z.uuid("Pilih paket."),
  outletId: z.uuid("Pilih outlet."),
  start: date,
  end: date.or(z.literal("")).default(""),
  method: z.enum(METHODS, "Pilih cara bayar."),
  amount: z.coerce.number().int("Nominal harus angka bulat.").min(0, "Nominal tidak boleh minus."),
  amountNote: z.string().trim().max(200).default(""),
  receipt: z.string().trim().max(40).default(""),
  paidOn: date,
});

const PROOF_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf" };

// Assign paket ke member + catat pembayarannya (satu transaksi di database).
export async function assignPackage(_: AssignState, form: FormData): Promise<AssignState> {
  const staff = await requireStaff();
  const values = Object.fromEntries([...form.entries()].filter(([k, v]) => typeof v === "string" && !k.startsWith("$"))) as Record<string, string>;
  if (staff.role !== "superadmin") values.outletId = staff.outlet_id!;
  const parsed = Input.safeParse(values);
  if (!parsed.success) return { error: parsed.error.issues[0].message, values };
  const v = parsed.data;

  const db = adminClient();
  const { data: member } = await db.from("members").select("id, name, invited_outlet_id").eq("id", v.memberId).maybeSingle();
  // Semua admin boleh meng-assign ke member mana pun, tapi hanya untuk outletnya sendiri (dicek di bawah).
  if (!member || !canViewMember(staff)) return { error: "Member tidak ditemukan.", values };
  if (!canManageOutlet(staff, v.outletId)) return { error: "Outlet tidak boleh dipakai akun ini.", values };

  const { data: pkg } = await db.from("packages")
    .select("id, name, current_version_id, package_versions!packages_current_version_fk(price_idr, duration_days, outlet_ids)")
    .eq("id", v.packageId).eq("status", "active").maybeSingle();
  const ver = pkg?.package_versions as unknown as { price_idr: number; duration_days: number | null; outlet_ids: string[] } | undefined;
  if (!pkg || !ver) return { error: "Paket tidak aktif.", values };

  // Cek cakupan outlet lebih awal supaya pesannya jelas sebelum bukti transfer diunggah.
  if (!ver.outlet_ids.includes(v.outletId)) {
    const { data: valid } = await db.from("outlets").select("name, city").in("id", ver.outlet_ids).order("name");
    const list = (valid ?? []).map(outletLabel).join(", ") || "outlet yang ditentukan paket";
    return { error: `Paket ${pkg.name} hanya berlaku di ${list}.`, values };
  }

  if (v.start < wibToday()) return { error: "Tanggal mulai tidak boleh di masa lalu.", values };
  if (v.end && v.end < v.start) return { error: "Tanggal akhir harus setelah tanggal mulai.", values };
  if (v.paidOn > wibToday()) return { error: "Tanggal bayar tidak boleh di masa depan.", values };
  if (v.method === "complimentary" && v.amount !== 0) return { error: "Komplimen nominalnya Rp 0.", values };
  if (v.method !== "complimentary" && v.amount === 0) return { error: "Nominal Rp 0 dicatat sebagai komplimen.", values };
  if (v.amount !== ver.price_idr && !v.amountNote) return { error: `Nominal beda dari harga paket (Rp ${ver.price_idr.toLocaleString("id-ID")}). Isi alasannya.`, values };
  if (["cash", "qris", "card"].includes(v.method) && !v.receipt) return { error: "Isi nomor struk ESB untuk pembayaran di kasir.", values };

  // Bukti transfer: disimpan di bucket privat sebelum transaksi; dihapus lagi kalau transaksi gagal.
  let proofPath: string | null = null;
  if (v.method === "bank_transfer") {
    const file = form.get("proof");
    if (!(file instanceof File) || file.size === 0) return { error: "Lampirkan bukti transfer.", values };
    const ext = PROOF_TYPES[file.type];
    if (!ext) return { error: "Bukti transfer harus JPG, PNG, WEBP, atau PDF.", values };
    if (file.size > 4 * 1024 * 1024) return { error: "Bukti transfer maksimal 4 MB. Kirim foto layar, bukan foto kamera beresolusi penuh.", values };
    proofPath = `${member.id}/${randomUUID()}.${ext}`;
    const { error } = await db.storage.from("payment-proofs").upload(proofPath, file, { contentType: file.type });
    if (error) { console.error("unggah bukti gagal", error); return { error: "Bukti transfer belum terunggah. Coba lagi.", values }; }
  }

  const { data: assignmentId, error } = await db.rpc("assign_package", {
    p_member: member.id, p_package: pkg.id, p_outlet: v.outletId, p_start: v.start, p_end: v.end || null, p_staff: staff.id,
    p_payment: {
      method: v.method, amount_idr: v.amount, amount_note: v.amountNote, esb_receipt_no: v.receipt, paid_on: v.paidOn, proof_path: proofPath,
    },
  });
  if (error || !assignmentId) {
    if (proofPath) await db.storage.from("payment-proofs").remove([proofPath]);
    const msg = error?.message?.startsWith("ASSIGN: ") ? error.message.slice(8) : null;
    if (!msg) console.error("assign gagal", error);
    return { error: msg ?? "Paket belum bisa di-assign. Coba lagi.", values };
  }

  await audit(staff, "assignment.create", "assignment", assignmentId, {
    member_id: member.id, package: pkg.name, outlet_id: v.outletId, start: v.start, end: v.end || null,
    payment: { method: v.method, amount: v.amount, receipt: v.receipt || null, note: v.amountNote || null },
  });
  await notifyMember(member.id, {
    category: "package",
    title: `Paket ${pkg.name} sudah aktif`,
    body: v.start > wibToday()
      ? `Paket mulai berlaku ${fmtDate(v.start)}${v.end ? ` sampai ${fmtDate(v.end)}` : ""}.`
      : `Paket bisa dipakai mulai hari ini${v.end ? ` sampai ${fmtDate(v.end)}` : ""}. Tunjukkan QR member di kasir.`,
    link: `/paket/${assignmentId}`, source: { type: "assignment", id: String(assignmentId) }, dedupe: `assigned:${assignmentId}`,
  });
  revalidatePath(`/admin/member/${member.id}`);
  redirect(`/admin/member/${member.id}?assign=1`);
}

export type CloseState = { error?: string };

// Akhiri (aktif) atau batalkan (terjadwal). Hanya superadmin.
export async function closeAssignment(_: CloseState, form: FormData): Promise<CloseState> {
  const staff = await requireStaff(["superadmin"]);
  const id = String(form.get("assignmentId") ?? "");
  const reason = String(form.get("reason") ?? "").trim();
  if (reason.length < 5) return { error: "Tulis alasan (minimal 5 huruf)." };
  const db = adminClient();
  const { data: a } = await db.from("assignments").select("id, member_id, status, start_date, end_date").eq("id", id).maybeSingle();
  if (!a) return { error: "Paket tidak ditemukan." };
  const { data: status, error } = await db.rpc("close_assignment", { p_assignment: id, p_staff: staff.id, p_reason: reason });
  if (error) return { error: error.message.startsWith("ASSIGN: ") ? error.message.slice(8) : "Belum bisa disimpan." };
  await audit(staff, status === "ended" ? "assignment.end" : "assignment.cancel", "assignment", id, { status, reason }, { status: a.status, start: a.start_date, end: a.end_date });
  revalidatePath(`/admin/member/${a.member_id}`);
  return {};
}
