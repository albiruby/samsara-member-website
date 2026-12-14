"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import type { FormResult } from "@/components/action-form";
import { requireMember } from "@/lib/member";
import { sendTestToMember } from "@/lib/push";
import { adminClient } from "@/lib/supabase/admin";

// Cookie menyimpan id langganan push HP ini, supaya logout bisa mencabutnya tanpa bantuan JavaScript.
const PUSH_COOKIE = "smg_push";

const key = /^[A-Za-z0-9_-]{16,200}$/;

export async function savePushSubscription(sub: { endpoint: string; p256dh: string; auth: string }): Promise<{ ok: boolean; error?: string }> {
  const m = await requireMember();
  const endpoint = String(sub?.endpoint ?? "");
  if (!/^https:\/\/[^\s]{10,1000}$/.test(endpoint) || !key.test(String(sub?.p256dh)) || !key.test(String(sub?.auth))) {
    return { ok: false, error: "Langganan notifikasi tidak valid." };
  }
  // Satu HP bisa dipakai bergantian: endpoint yang sama pindah ke member yang sedang login.
  const { data, error } = await adminClient().from("push_subscriptions").upsert({
    member_id: m.id, endpoint, p256dh: sub.p256dh, auth_secret: sub.auth, failed_count: 0, revoked_at: null,
  }, { onConflict: "endpoint" }).select("id").single();
  if (error || !data) { console.error("simpan langganan push gagal", error); return { ok: false, error: "Notifikasi belum bisa diaktifkan. Coba lagi." }; }
  (await cookies()).set(PUSH_COOKIE, data.id, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 400 * 86400 });
  return { ok: true };
}

export async function removePushSubscription(endpoint?: string): Promise<{ ok: boolean }> {
  const m = await requireMember();
  const jar = await cookies();
  const id = jar.get(PUSH_COOKIE)?.value;
  const db = adminClient();
  const now = new Date().toISOString();
  if (id && /^[0-9a-f-]{36}$/.test(id)) await db.from("push_subscriptions").update({ revoked_at: now }).eq("id", id).eq("member_id", m.id);
  if (endpoint) await db.from("push_subscriptions").update({ revoked_at: now }).eq("endpoint", endpoint).eq("member_id", m.id);
  jar.delete(PUSH_COOKIE);
  return { ok: true };
}

// Preferensi push per kategori. Inbox tetap menerima semuanya.
export async function saveNotifPrefs(_: FormResult, form: FormData): Promise<FormResult> {
  const m = await requireMember();
  const prefs = Object.fromEntries(["package", "event", "announcement", "feedback"].map((k) => [k, form.get(k) === "on"]));
  await adminClient().from("members").update({ notif_prefs: prefs }).eq("id", m.id);
  revalidatePath("/profil");
  return { ok: Date.now(), message: "Preferensi notifikasi tersimpan." };
}

// Tombol "Kirim tes" di profil: buktikan notifikasi HP benar-benar sampai.
export async function sendTestNotification(): Promise<{ ok: boolean; message: string }> {
  const m = await requireMember();
  const r = await sendTestToMember(m.id);
  if (!r.ok) return { ok: false, message: r.error ?? "Notifikasi tes gagal dikirim." };
  return { ok: true, message: r.sent > 1 ? `Notifikasi tes dikirim ke ${r.sent} HP.` : "Notifikasi tes dikirim. Cek layar HP kamu." };
}
