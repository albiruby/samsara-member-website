"use server";

import { revalidatePath } from "next/cache";
import type { FormResult } from "@/components/action-form";
import { wibToday } from "@/lib/dates";
import { audit, requireStaff } from "@/lib/staff";
import { adminClient } from "@/lib/supabase/admin";

// Libur nasional: paket dengan aturan "tidak berlaku saat libur" menolak klaim di tanggal ini.
export async function addHoliday(_: FormResult, form: FormData): Promise<FormResult> {
  const staff = await requireStaff(["superadmin"]);
  const date = String(form.get("date") ?? "");
  const name = String(form.get("name") ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { error: "Pilih tanggal." };
  if (name.length < 3 || name.length > 80) return { error: "Isi nama hari libur." };
  const { error } = await adminClient().from("public_holidays").insert({ holiday_date: date, name, created_by: staff.id });
  if (error) return { error: error.code === "23505" ? "Tanggal itu sudah ada di kalender." : "Belum tersimpan." };
  await audit(staff, "holiday.add", "public_holidays", null, { date, name });
  revalidatePath("/admin/pengaturan");
  return { ok: Date.now(), message: `${name} ditambahkan.` };
}

export async function removeHoliday(form: FormData) {
  const staff = await requireStaff(["superadmin"]);
  const date = String(form.get("date") ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < wibToday()) return;
  await adminClient().from("public_holidays").delete().eq("holiday_date", date);
  await audit(staff, "holiday.remove", "public_holidays", null, { date });
  revalidatePath("/admin/pengaturan");
}

// Nilai pengaturan saat ini, untuk catatan audit "sebelum dan sesudah".
async function settings(keys: string[]) {
  const { data } = await adminClient().from("app_settings").select("key, value").in("key", keys);
  return Object.fromEntries((data ?? []).map((r) => [r.key as string, r.value as unknown]));
}

const TEXT_KEYS = { welcome_message: 500, invite_message: 500 } as const;

// Teks sambutan member baru dan teks pendamping link undangan.
export async function saveTexts(_: FormResult, form: FormData): Promise<FormResult> {
  const staff = await requireStaff(["superadmin"]);
  const db = adminClient();
  const before = await settings(Object.keys(TEXT_KEYS));
  for (const [key, max] of Object.entries(TEXT_KEYS)) {
    const value = String(form.get(key) ?? "").trim();
    if (value.length > max) return { error: `Teks terlalu panjang (maks. ${max} huruf).` };
    await db.from("app_settings").upsert({ key, value, updated_by: staff.id, updated_at: new Date().toISOString() });
  }
  await audit(staff, "settings.texts", "app_settings", null, await settings(Object.keys(TEXT_KEYS)), before);
  revalidatePath("/admin/pengaturan");
  return { ok: Date.now(), message: "Teks tersimpan." };
}

// Teks notifikasi otomatis (pengingat paket habis, pengingat event). Kosong = teks bawaan.
// Cron di database membacanya lewat notif_text(); pengganti: {hari} {paket} {nama} / {event} {nama}.
const TEMPLATE_KEYS = { tpl_expiry_title: 80, tpl_expiry_body: 200, tpl_event_title: 80, tpl_event_body: 200 } as const;

export async function saveNotifTemplates(_: FormResult, form: FormData): Promise<FormResult> {
  const staff = await requireStaff(["superadmin"]);
  const db = adminClient();
  const now = new Date().toISOString();
  const values: [string, string][] = [];
  for (const [key, max] of Object.entries(TEMPLATE_KEYS)) {
    const value = String(form.get(key) ?? "").trim();
    if (value.length > max) return { error: `Teks terlalu panjang (maks. ${max} huruf).` };
    values.push([key, value]);
  }
  const before = await settings(Object.keys(TEMPLATE_KEYS));
  for (const [key, value] of values) await db.from("app_settings").upsert({ key, value, updated_by: staff.id, updated_at: now });
  await audit(staff, "settings.notif_templates", "app_settings", null, Object.fromEntries(values), before);
  revalidatePath("/admin/pengaturan");
  return { ok: Date.now(), message: "Teks notifikasi tersimpan. Berlaku untuk pengingat berikutnya." };
}

// Kebijakan privasi. Versi baru dicatat; member yang menyetujui versi lama
// tetap tercatat dengan versi lamanya (pdp_consent_version).
export async function savePrivacy(_: FormResult, form: FormData): Promise<FormResult> {
  const staff = await requireStaff(["superadmin"]);
  const body = String(form.get("policy") ?? "").trim();
  if (body.length < 200) return { error: "Isi kebijakan privasi terlalu pendek." };
  if (body.length > 30000) return { error: "Kebijakan privasi terlalu panjang." };
  const db = adminClient();
  const now = new Date().toISOString();
  const version = form.get("bump") === "on" ? `v-${wibToday()}` : null;
  const before = await settings(["privacy_policy", "privacy_policy_version"]);
  await db.from("app_settings").upsert({ key: "privacy_policy", value: body, updated_by: staff.id, updated_at: now });
  if (version) await db.from("app_settings").upsert({ key: "privacy_policy_version", value: version, updated_by: staff.id, updated_at: now });
  await audit(staff, "settings.privacy", "app_settings", null, { privacy_policy: body, version }, before);
  revalidatePath("/admin/pengaturan");
  revalidatePath("/privasi");
  return { ok: Date.now(), message: version ? `Kebijakan tersimpan sebagai versi ${version}.` : "Kebijakan tersimpan (versi tidak berubah)." };
}
