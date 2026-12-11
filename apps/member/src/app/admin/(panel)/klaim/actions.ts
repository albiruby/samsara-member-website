"use server";

import { revalidatePath } from "next/cache";
import { audit, requireStaff } from "@/lib/staff";
import { adminClient } from "@/lib/supabase/admin";

export type CancelState = { error?: string };

// Batalkan klaim/kunjungan. Aturan waktu dan outlet diperiksa di cancel_usage.
export async function cancelUsage(_: CancelState, form: FormData): Promise<CancelState> {
  const staff = await requireStaff();
  const id = String(form.get("id") ?? "");
  const reason = String(form.get("reason") ?? "").trim().replace(/\s+/g, " ");
  if (reason.length < 5) return { error: "Tulis alasan (minimal 5 huruf)." };

  const { error } = await adminClient().rpc("cancel_usage", { p_log: id, p_staff: staff.id, p_reason: reason.slice(0, 200) });
  if (error) {
    if (error.message.startsWith("CLAIM: ")) return { error: error.message.slice(7) };
    console.error("batal klaim gagal", error);
    return { error: "Belum bisa dibatalkan. Coba lagi." };
  }
  await audit(staff, "usage.cancel", "usage_log", id, { reason });
  revalidatePath("/admin/klaim");
  return {};
}
