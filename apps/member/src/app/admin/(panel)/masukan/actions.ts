"use server";

import { revalidatePath } from "next/cache";
import type { FormResult } from "@/components/action-form";
import { notifyMember } from "@/lib/notify";
import { purgeError } from "@/lib/purge";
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
  const { data: f } = await db.from("feedback").select("id, member_id, reply, status").eq("id", id).maybeSingle();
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
  await audit(staff, "feedback.reply", "feedback", id, { status, replied: !!patch.reply }, { status: f.status, replied: !!f.reply });
  revalidatePath("/admin/masukan");
  return { ok: Date.now(), message: patch.reply ? "Balasan terkirim ke inbox member." : "Status tersimpan." };
}

// Hapus permanen banyak masukan sekaligus (mode pilih ala WhatsApp). Foto di
// storage dibersihkan, balasan di inbox member ikut hilang, audit tetap ada.
export async function deleteFeedbacks(ids: string[]): Promise<{ ok?: number; error?: string; message?: string }> {
  const staff = await requireStaff(["superadmin"]);
  const clean = [...new Set(ids)].filter((id) => /^[0-9a-f-]{36}$/.test(id));
  if (!clean.length) return { error: "Tidak ada masukan yang dipilih." };

  const db = adminClient();
  const { data } = await db.from("feedback").select("id, topic, photo_path").in("id", clean);
  const rows = data ?? [];
  if (!rows.length) return { error: "Masukan tidak ditemukan." };

  let done = 0;
  const failed: string[] = [];
  const photos: string[] = [];
  let firstError: string | null = null;
  for (const f of rows) {
    const { error } = await db.rpc("purge_feedback", { p_id: f.id });
    const msg = purgeError(error, "Masukan belum bisa dihapus.");
    if (msg) {
      failed.push(f.topic);
      firstError ??= msg;
      continue;
    }
    done++;
    if (f.photo_path) photos.push(f.photo_path);
    await audit(staff, "feedback.purge", "feedback", f.id, { topic: f.topic, bulk: true });
  }
  if (photos.length) await db.storage.from("feedback-photos").remove(photos);
  revalidatePath("/admin/masukan");

  if (!done) return { error: firstError ?? "Masukan terpilih belum bisa dihapus." };
  if (failed.length) {
    return { ok: done, message: `${done} masukan dihapus. ${failed.length} dilewati: ${firstError}` };
  }
  return { ok: done, message: `${done} masukan dihapus permanen.` };
}

// Hapus permanen masukan beserta fotonya. Balasan di inbox member ikut dibuang.
export async function deleteFeedback(_: FormResult, form: FormData): Promise<FormResult> {
  const staff = await requireStaff(["superadmin"]);
  const id = String(form.get("id") ?? "");
  if (!/^[0-9a-f-]{36}$/.test(id)) return { error: "Masukan tidak ditemukan." };
  const db = adminClient();
  const { data: f } = await db.from("feedback").select("id, topic, photo_path").eq("id", id).maybeSingle();
  if (!f) return { error: "Masukan tidak ditemukan." };
  const { error } = await db.rpc("purge_feedback", { p_id: f.id });
  const msg = purgeError(error, "Masukan belum bisa dihapus. Coba lagi.");
  if (msg) return { error: msg };

  if (f.photo_path) await db.storage.from("feedback-photos").remove([f.photo_path]);
  await audit(staff, "feedback.purge", "feedback", f.id, { topic: f.topic });
  revalidatePath("/admin/masukan");
  return { ok: Date.now(), message: "Masukan dihapus permanen." };
}
