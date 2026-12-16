"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { FormResult } from "@/components/action-form";
import { fromWibInput } from "@/lib/dates";
import { MAX_QUESTIONS, newSlug } from "@/lib/events";
import { purgeError } from "@/lib/purge";
import { audit, requireStaff } from "@/lib/staff";
import { adminClient } from "@/lib/supabase/admin";
import { readTarget } from "@/lib/target";
import { uploadImage } from "@/lib/upload";

const QTYPES = ["rating", "text", "choice"];

function readQuestions(form: FormData): { type: string; label: string; options: string[] | null }[] | string {
  const out = [];
  for (let i = 0; i < MAX_QUESTIONS; i++) {
    const label = String(form.get(`q_label_${i}`) ?? "").trim();
    if (!label) continue;
    const type = String(form.get(`q_type_${i}`) ?? "rating");
    if (!QTYPES.includes(type)) return "Jenis pertanyaan tidak dikenal.";
    if (label.length > 200) return "Pertanyaan maksimal 200 huruf.";
    let options: string[] | null = null;
    if (type === "choice") {
      options = String(form.get(`q_options_${i}`) ?? "").split(",").map((s) => s.trim()).filter(Boolean).slice(0, 8);
      if (options.length < 2) return `Pertanyaan pilihan "${label}" butuh minimal 2 pilihan (pisahkan dengan koma).`;
    }
    out.push({ type, label, options });
  }
  return out;
}

// Buat / ubah event (hanya selama draf). Daftar undangan baru dibekukan saat dipublikasikan.
export async function saveEvent(_: FormResult, form: FormData): Promise<FormResult> {
  const staff = await requireStaff(["superadmin"]);
  const id = String(form.get("id") ?? "");
  const intent = String(form.get("intent") ?? "draft");
  const title = String(form.get("title") ?? "").trim();
  const description = String(form.get("description") ?? "").trim();
  const outletId = String(form.get("outlet") ?? "");
  const startsAt = fromWibInput(String(form.get("starts_at") ?? ""));
  const endsAt = fromWibInput(String(form.get("ends_at") ?? ""));
  const deadline = fromWibInput(String(form.get("rsvp_deadline") ?? ""));
  const quota = Number(form.get("seat_quota"));
  const guests = Number(form.get("guests_allowed"));
  const cutoff = Number(form.get("waitlist_cutoff_hours"));

  if (title.length < 3 || title.length > 100) return { error: "Judul 3–100 huruf." };
  if (description.length < 10 || description.length > 3000) return { error: "Deskripsi 10–3000 huruf." };
  if (!startsAt || !endsAt || !deadline) return { error: "Lengkapi waktu mulai, selesai, dan batas RSVP." };
  if (endsAt <= startsAt) return { error: "Waktu selesai harus setelah waktu mulai." };
  if (deadline > startsAt) return { error: "Batas RSVP harus sebelum acara dimulai." };
  if (!Number.isInteger(quota) || quota < 1 || quota > 5000) return { error: "Kuota kursi 1–5000." };
  if (!Number.isInteger(guests) || guests < 0 || guests > 5) return { error: "Tamu per member 0–5." };
  if (!Number.isInteger(cutoff) || cutoff < 0 || cutoff > 168) return { error: "Penutupan daftar tunggu 0–168 jam sebelum acara." };
  const db = adminClient();
  const { data: outlet } = await db.from("outlets").select("id").eq("id", outletId).eq("status", "active").maybeSingle();
  if (!outlet) return { error: "Pilih outlet." };
  const target = await readTarget(form);
  if (typeof target === "string") return { error: target };
  const questions = readQuestions(form);
  if (typeof questions === "string") return { error: questions };
  const image = await uploadImage("media", "events", form.get("image"), 2);
  if (image && "error" in image) return { error: image.error };

  const row = {
    title, description, outlet_id: outletId, starts_at: startsAt, ends_at: endsAt, rsvp_deadline: deadline,
    seat_quota: quota, guests_allowed: guests, waitlist_cutoff_hours: cutoff, target,
    ...(image ? { image_path: image.path } : {}),
  };
  let eventId = id;
  let before: Record<string, unknown> | null = null;
  if (id) {
    const { data: cur } = await db.from("events").select("status, title, description, outlet_id, starts_at, ends_at, rsvp_deadline, seat_quota, guests_allowed, waitlist_cutoff_hours, target").eq("id", id).maybeSingle();
    if (cur?.status !== "draft") return { error: "Event yang sudah dipublikasikan tidak bisa diubah di sini." };
    before = cur;
    await db.from("events").update(row).eq("id", id);
  } else {
    const { data, error } = await db.from("events").insert({ ...row, status: "draft", share_slug: newSlug(), created_by: staff.id }).select("id").single();
    if (error || !data) { console.error("simpan event gagal", error); return { error: "Event belum tersimpan." }; }
    eventId = data.id;
  }
  await db.from("event_questions").delete().eq("event_id", eventId);
  if (questions.length) {
    await db.from("event_questions").insert(questions.map((q, i) => ({ event_id: eventId, type: q.type, label: q.label, options: q.options, sort_order: i })));
  }
  await audit(staff, id ? "event.update" : "event.create", "events", eventId, row, before);
  revalidatePath("/admin/event");

  let message = "Draf event tersimpan.";
  if (intent === "publish") {
    const { data: n, error } = await db.rpc("event_publish", { p_event: eventId });
    const msg = eventError(error, "Event tersimpan sebagai draf, tapi belum bisa dipublikasikan.");
    if (msg) {
      revalidatePath(`/admin/event/${eventId}`);
      if (!id) redirect(`/admin/event/${eventId}`);
      return { error: msg };
    }
    await audit(staff, "event.publish", "events", eventId, { invited: n });
    message = `Dipublikasikan. Undangan masuk ke inbox ${n ?? 0} member.`;
  }
  if (!id) redirect(`/admin/event/${eventId}`);
  revalidatePath(`/admin/event/${eventId}`);
  return { ok: Date.now(), message };
}

function eventError(error: { message: string } | null, fallback: string) {
  if (!error) return null;
  if (error.message.startsWith("EVENT: ")) return error.message.slice(7);
  console.error(fallback, error);
  return fallback;
}

export async function publishEvent(_: FormResult, form: FormData): Promise<FormResult> {
  const staff = await requireStaff(["superadmin"]);
  const id = String(form.get("id") ?? "");
  const { data: n, error } = await adminClient().rpc("event_publish", { p_event: id });
  const msg = eventError(error, "Event belum bisa dipublikasikan.");
  if (msg) return { error: msg };
  await audit(staff, "event.publish", "events", id, { invited: n });
  revalidatePath(`/admin/event/${id}`);
  return { ok: Date.now(), message: `Dipublikasikan. Undangan masuk ke inbox ${n ?? 0} member.` };
}

export async function setQuota(_: FormResult, form: FormData): Promise<FormResult> {
  const staff = await requireStaff(["superadmin"]);
  const id = String(form.get("id") ?? "");
  const quota = Number(form.get("seat_quota"));
  if (!Number.isInteger(quota) || quota < 1 || quota > 5000) return { error: "Kuota kursi 1–5000." };
  const { data: before } = await adminClient().from("events").select("seat_quota").eq("id", id).maybeSingle();
  const { error } = await adminClient().rpc("event_set_quota", { p_event: id, p_quota: quota });
  const msg = eventError(error, "Kuota belum tersimpan.");
  if (msg) return { error: msg };
  await audit(staff, "event.quota", "events", id, { seat_quota: quota }, before);
  revalidatePath(`/admin/event/${id}`);
  return { ok: Date.now(), message: "Kuota tersimpan. Daftar tunggu naik otomatis bila kursi bertambah." };
}

export async function cancelEvent(_: FormResult, form: FormData): Promise<FormResult> {
  const staff = await requireStaff(["superadmin"]);
  const id = String(form.get("id") ?? "");
  const { data: before } = await adminClient().from("events").select("status").eq("id", id).maybeSingle();
  const { error } = await adminClient().rpc("event_cancel", { p_event: id });
  const msg = eventError(error, "Event belum bisa dibatalkan.");
  if (msg) return { error: msg };
  await audit(staff, "event.cancel", "events", id, { status: "cancelled" }, before);
  revalidatePath(`/admin/event/${id}`);
  return { ok: Date.now(), message: "Event dibatalkan. Member yang sudah RSVP mendapat kabar di inbox." };
}

// Hapus permanen hanya untuk event draf/batal tanpa riwayat kehadiran. Event
// yang sudah berjalan cukup dibatalkan supaya riwayat member tetap utuh.
export async function deleteEvent(_: FormResult, form: FormData): Promise<FormResult> {
  const staff = await requireStaff(["superadmin"]);
  const id = z.uuid().safeParse(form.get("id"));
  if (!id.success) return { error: "Event tidak ditemukan." };
  if (String(form.get("confirm") ?? "").trim().toUpperCase() !== "HAPUS") {
    return { error: "Ketik HAPUS untuk mengonfirmasi penghapusan permanen." };
  }

  const db = adminClient();
  const { data: ev } = await db.from("events").select("id, title, image_path").eq("id", id.data).maybeSingle();
  if (!ev) return { error: "Event tidak ditemukan." };
  const { error } = await db.rpc("purge_event", { p_id: ev.id });
  const msg = purgeError(error, "Event belum bisa dihapus. Coba lagi.");
  if (msg) return { error: msg };

  if (ev.image_path) await db.storage.from("media").remove([ev.image_path]);
  await audit(staff, "event.purge", "events", ev.id, { title: ev.title });
  revalidatePath("/admin/event");
  redirect("/admin/event");
}

// Hapus permanen banyak event sekaligus (mode pilih ala WhatsApp). Event yang
// sudah punya riwayat RSVP/kehadiran ditolak database dan dilaporkan kembali,
// event lain tetap terhapus. Gambar banner ikut dibersihkan.
export async function deleteEvents(ids: string[]): Promise<{ ok?: number; error?: string; message?: string }> {
  const staff = await requireStaff(["superadmin"]);
  const clean = [...new Set(ids)].filter((id) => /^[0-9a-f-]{36}$/.test(id));
  if (!clean.length) return { error: "Tidak ada event yang dipilih." };

  const db = adminClient();
  const { data } = await db.from("events").select("id, title, image_path").in("id", clean);
  const rows = data ?? [];
  if (!rows.length) return { error: "Event tidak ditemukan." };

  let done = 0;
  const failed: string[] = [];
  const images: string[] = [];
  let firstError: string | null = null;
  for (const ev of rows) {
    const { error } = await db.rpc("purge_event", { p_id: ev.id });
    const msg = purgeError(error, "Event belum bisa dihapus.");
    if (msg) {
      failed.push(ev.title);
      firstError ??= msg;
      continue;
    }
    done++;
    if (ev.image_path) images.push(ev.image_path);
    await audit(staff, "event.purge", "events", ev.id, { title: ev.title, bulk: true });
  }
  if (images.length) await db.storage.from("media").remove(images);
  revalidatePath("/admin/event");

  if (!done) return { error: firstError ?? "Event terpilih belum bisa dihapus." };
  if (failed.length) {
    const names = failed.slice(0, 3).join(", ");
    return { ok: done, message: `${done} event dihapus. ${failed.length} dilewati (${names}${failed.length > 3 ? ", ..." : ""}): ${firstError}` };
  }
  return { ok: done, message: `${done} event dihapus permanen.` };
}
