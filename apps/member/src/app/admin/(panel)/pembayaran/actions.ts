"use server";

import { revalidatePath } from "next/cache";
import { audit, requireStaff } from "@/lib/staff";
import { adminClient } from "@/lib/supabase/admin";

export type VerifyState = { error?: string };

// Superadmin memverifikasi atau menolak transfer. Paket tetap aktif; penolakan ditindaklanjuti manual.
export async function verifyPayment(_: VerifyState, form: FormData): Promise<VerifyState> {
  const staff = await requireStaff(["superadmin"]);
  const id = String(form.get("paymentId") ?? "");
  const approve = form.get("decision") === "verify";
  const reason = String(form.get("reason") ?? "").trim();
  if (!approve && reason.length < 5) return { error: "Tulis alasan penolakan (minimal 5 huruf)." };

  const { data, error } = await adminClient().from("payments")
    .update(approve
      ? { status: "verified", verified_by: staff.id, verified_at: new Date().toISOString() }
      : { status: "rejected", verified_by: staff.id, verified_at: new Date().toISOString(), rejection_reason: reason })
    .eq("id", id).eq("status", "awaiting_verification")
    .select("id").maybeSingle();
  if (error) { console.error("verifikasi gagal", error); return { error: "Belum tersimpan. Coba lagi." }; }
  if (!data) return { error: "Pembayaran ini sudah diproses." };
  await audit(staff, approve ? "payment.verify" : "payment.reject", "payment", id, approve ? { status: "verified" } : { status: "rejected", reason }, { status: "awaiting_verification" });
  revalidatePath("/admin/pembayaran");
  return {};
}
