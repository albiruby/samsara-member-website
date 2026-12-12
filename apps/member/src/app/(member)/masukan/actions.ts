"use server";

import { revalidatePath } from "next/cache";
import type { FormResult } from "@/components/action-form";
import { requireMember } from "@/lib/member";
import { adminClient } from "@/lib/supabase/admin";
import { uploadImage } from "@/lib/upload";

const TOPICS = ["package", "claim", "event", "outlet", "general"];

export async function sendFeedback(_: FormResult, form: FormData): Promise<FormResult> {
  const m = await requireMember();
  const topic = String(form.get("topic") ?? "general");
  const outletId = String(form.get("outlet") ?? "") || null;
  const ratingRaw = String(form.get("rating") ?? "");
  const rating = ratingRaw ? Number(ratingRaw) : null;
  const body = String(form.get("body") ?? "").trim();
  if (!TOPICS.includes(topic)) return { error: "Pilih topik." };
  if (rating !== null && (!Number.isInteger(rating) || rating < 1 || rating > 5)) return { error: "Nilai 1–5." };
  if (body.length < 5 || body.length > 2000) return { error: "Tulis masukan 5–2000 huruf." };
  const db = adminClient();
  if (outletId) {
    const { data } = await db.from("outlets").select("id").eq("id", outletId).maybeSingle();
    if (!data) return { error: "Outlet tidak dikenal." };
  }
  // Maks. 10 masukan per hari supaya tidak dibanjiri.
  const { count } = await db.from("feedback").select("id", { count: "exact", head: true })
    .eq("member_id", m.id).gte("created_at", new Date(Date.now() - 864e5).toISOString());
  if ((count ?? 0) >= 10) return { error: "Kamu sudah mengirim banyak masukan hari ini. Coba lagi besok." };
  const photo = await uploadImage("feedback-photos", m.id, form.get("photo"), 4);
  if (photo && "error" in photo) return { error: photo.error };
  const { error } = await db.from("feedback").insert({
    member_id: m.id, topic, outlet_id: outletId, rating, body, photo_path: photo?.path ?? null, status: "new",
  });
  if (error) { console.error("masukan gagal", error); return { error: "Masukan belum terkirim. Coba lagi." }; }
  revalidatePath("/masukan");
  return { ok: Date.now(), message: "Terkirim. Balasan tim akan masuk ke inbox kamu." };
}
