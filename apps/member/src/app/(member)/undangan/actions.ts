"use server";

import { revalidatePath } from "next/cache";
import type { FormResult } from "@/components/action-form";
import { eventQuestions } from "@/lib/events";
import { requireMember } from "@/lib/member";
import { adminClient } from "@/lib/supabase/admin";

// RSVP hadir / tidak hadir (bisa diubah sampai batas RSVP).
export async function rsvp(_: FormResult, form: FormData): Promise<FormResult> {
  const m = await requireMember();
  const eventId = String(form.get("event") ?? "");
  const going = form.get("going") === "1";
  const guests = Math.max(0, Math.floor(Number(form.get("guests") ?? 0)) || 0);
  const { data, error } = await adminClient().rpc("event_rsvp", { p_event: eventId, p_member: m.id, p_going: going, p_guests: going ? guests : 0 });
  if (error) {
    if (!error.message.startsWith("RSVP: ")) console.error("rsvp gagal", error);
    return { error: error.message.startsWith("RSVP: ") ? error.message.slice(6) : "Jawaban belum tersimpan. Coba lagi." };
  }
  const r = data as { response: string; position?: number };
  revalidatePath(`/undangan/${eventId}`);
  revalidatePath("/undangan");
  return {
    ok: Date.now(),
    message: r.response === "going" ? "Kursi kamu aman. Tunjukkan QR member saat datang."
      : r.response === "waitlisted" ? `Kursi penuh. Kamu di daftar tunggu nomor ${r.position}; kami kabari di inbox kalau dapat kursi.`
      : "Terima kasih sudah memberi kabar.",
  };
}

// Jawaban setelah acara (hanya untuk yang check-in, sekali).
export async function answer(_: FormResult, form: FormData): Promise<FormResult> {
  const m = await requireMember();
  const eventId = String(form.get("event") ?? "");
  const db = adminClient();
  const { data: att } = await db.from("event_attendance").select("member_id").eq("event_id", eventId).eq("member_id", m.id).maybeSingle();
  if (!att) return { error: "Pertanyaan ini untuk yang hadir di acara." };
  const questions = await eventQuestions(eventId);
  const rows = [];
  for (const q of questions) {
    const v = String(form.get(`q_${q.id}`) ?? "").trim();
    if (!v) continue;
    if (q.type === "rating") {
      const n = Number(v);
      if (!Number.isInteger(n) || n < 1 || n > 5) return { error: "Nilai 1–5." };
      rows.push({ question_id: q.id, member_id: m.id, rating: n, answer_text: null });
    } else if (q.type === "choice") {
      if (!q.options?.includes(v)) return { error: "Pilihan tidak dikenal." };
      rows.push({ question_id: q.id, member_id: m.id, rating: null, answer_text: v });
    } else rows.push({ question_id: q.id, member_id: m.id, rating: null, answer_text: v.slice(0, 1000) });
  }
  if (!rows.length) return { error: "Isi minimal satu jawaban." };
  const { error } = await db.from("event_answers").upsert(rows, { onConflict: "question_id,member_id", ignoreDuplicates: true });
  if (error) { console.error("jawaban gagal", error); return { error: "Jawaban belum tersimpan." }; }
  revalidatePath(`/undangan/${eventId}`);
  return { ok: Date.now(), message: "Terima kasih atas masukannya." };
}
