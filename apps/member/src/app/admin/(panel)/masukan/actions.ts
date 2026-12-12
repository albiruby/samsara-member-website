"use server";

import { revalidatePath } from "next/cache";
import type { FormResult } from "@/components/action-form";
import { notifyMember } from "@/lib/notify";
import { audit, requireStaff } from "@/lib/staff";
import { adminClient } from "@/lib/supabase/admin";

// Balas masukan: balasan masuk inbox member. Status bisa diubah tanpa membalas.
export async function replyFeedback(_: FormResult, form: FormData): Promise<FormResult> {
  const staff = await requireStaff(["superadmin"]);
  const id = String(form.get("id") ?? "");
  const reply = String(form.get("reply") ?? "").trim();
  const status = String(form.get("status") ?? "resolved");
  if (!["new", "in_progress", "resolved"].includes(status)) return { error: "Status tidak dikenal." };
  if (reply.length > 2000) return { error: "Balasan maksimal 2000 huruf." };
  const db = adminClient();
  const { data: f } = await db.from("feedback").select("id, member_id, reply").eq("id", id).maybeSingle();
  if (!f) return { error: "Masukan tidak ditemukan." };
  const patch: Record<string, unknown> = { status };
  if (reply && reply !== f.reply) Object.assign(patch, { reply, replied_by: staff.id, replied_at: new Date().toISOString() });
  await db.from("feedback").update(patch).eq("id", id);
  if (patch.reply) {
    await notifyMember(f.member_id, {
      category: "feedback", title: "Balasan untuk masukan kamu", body: reply, link: "/masukan",
      source: { type: "feedback", id }, dedupe: `feedback:${id}:${Date.now()}`,
    });
  }
  await audit(staff, "feedback.reply", "feedback", id, { status, replied: !!patch.reply });
  revalidatePath("/admin/masukan");
  return { ok: Date.now(), message: patch.reply ? "Balasan terkirim ke inbox member." : "Status tersimpan." };
}
