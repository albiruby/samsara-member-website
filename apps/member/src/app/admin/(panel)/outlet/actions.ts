"use server";

import { revalidatePath } from "next/cache";
import type { FormResult } from "@/components/action-form";
import { purgeError } from "@/lib/purge";
import { audit, requireStaff } from "@/lib/staff";
import { MAX_OUTLET_PHOTOS, listOutletPhotos } from "@/lib/outlet-photos";
import { adminClient } from "@/lib/supabase/admin";
import { uploadImage } from "@/lib/upload";
import { DAYS } from "./days";

const STATUSES = ["active", "coming_soon", "inactive"];
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

function readHours(form: FormData): Record<string, [string, string]> | string {
  const hours: Record<string, [string, string]> = {};
  for (const d of DAYS) {
    if (form.get(`${d}_closed`) === "on") continue;
    const from = String(form.get(`${d}_from`) ?? "");
    const to = String(form.get(`${d}_to`) ?? "");
    if (!from && !to) continue;
    if (!TIME.test(from) || !TIME.test(to)) return "Jam buka harus format JJ:MM, misalnya 08:00.";
    hours[d] = [from, to];
  }
  return hours;
}

// Superadmin: tambah atau ubah outlet (id kosong = baru).
export async function saveOutlet(_: FormResult, form: FormData): Promise<FormResult> {
  const staff = await requireStaff(["superadmin"]);
  const id = String(form.get("id") ?? "");
  const code = String(form.get("code") ?? "").trim().toUpperCase();
  const name = String(form.get("name") ?? "").trim();
  const city = String(form.get("city") ?? "").trim() || null;
  const address = String(form.get("address") ?? "").trim() || null;
  const status = String(form.get("status") ?? "active");
  const esb = String(form.get("esb") ?? "").trim() || null;
  if (!/^[A-Z0-9-]{2,16}$/.test(code)) return { error: "Kode outlet 2–16 huruf/angka, contoh SMS-BGR." };
  if (name.length < 2 || name.length > 60) return { error: "Isi nama outlet." };
  if (!STATUSES.includes(status)) return { error: "Pilih status." };
  const hours = readHours(form);
  if (typeof hours === "string") return { error: hours };

  const row = { code, name, city, address, status, opening_hours: hours, esb_branch_code: esb };
  const db = adminClient();
  if (id) {
    if (status === "inactive") {
      const { count } = await db.from("staff_accounts").select("id", { count: "exact", head: true }).eq("outlet_id", id).eq("status", "active");
      if (count) return { error: `Masih ada ${count} akun tim aktif di outlet ini. Pindahkan atau nonaktifkan dulu.` };
    }
    const { data: before } = await db.from("outlets").select("code, name, city, address, status, opening_hours, esb_branch_code").eq("id", id).maybeSingle();
    const { error } = await db.from("outlets").update(row).eq("id", id);
    if (error) return { error: error.code === "23505" ? "Kode outlet sudah dipakai." : "Outlet belum tersimpan." };
    await audit(staff, "outlet.update", "outlets", id, row, before);
  } else {
    const { data, error } = await db.from("outlets").insert(row).select("id").single();
    if (error || !data) return { error: error?.code === "23505" ? "Kode outlet sudah dipakai." : "Outlet belum tersimpan." };
    await audit(staff, "outlet.create", "outlets", data.id, row);
  }
  revalidatePath("/admin/outlet");
  return { ok: Date.now(), message: id ? "Outlet tersimpan." : `Outlet ${name} ditambahkan.` };
}

// Foto suasana outlet (maks. 10): tampil bergantian di beranda member.
export async function addOutletPhotos(_: FormResult, form: FormData): Promise<FormResult> {
  const staff = await requireStaff(["superadmin"]);
  const id = String(form.get("id") ?? "");
  const { data: outlet } = await adminClient().from("outlets").select("id").eq("id", id).maybeSingle();
  if (!outlet) return { error: "Outlet tidak ditemukan." };
  const files = form.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
  if (!files.length) return { error: "Pilih foto dulu." };
  const room = MAX_OUTLET_PHOTOS - (await listOutletPhotos(id)).length;
  if (room <= 0) return { error: `Sudah ${MAX_OUTLET_PHOTOS} foto. Hapus salah satu dulu.` };
  let added = 0;
  for (const f of files.slice(0, room)) {
    const up = await uploadImage("media", `outlets/${id}`, f, 2);
    if (up && "error" in up) return { error: up.error };
    if (up) added++;
  }
  await audit(staff, "outlet.photo_add", "outlets", id, { count: added });
  revalidatePath("/admin/outlet");
  revalidatePath("/beranda");
  const skipped = files.length - Math.min(files.length, room);
  return { ok: Date.now(), message: `${added} foto ditambahkan${skipped ? `, ${skipped} dilewati karena batas ${MAX_OUTLET_PHOTOS} foto` : ""}.` };
}

export async function removeOutletPhoto(_: FormResult, form: FormData): Promise<FormResult> {
  const staff = await requireStaff(["superadmin"]);
  const id = String(form.get("id") ?? "");
  const path = String(form.get("path") ?? "");
  if (!/^[0-9a-f-]{36}$/.test(id) || !path.startsWith(`outlets/${id}/`) || path.includes("..")) return { error: "Foto tidak valid." };
  await adminClient().storage.from("media").remove([path]);
  await audit(staff, "outlet.photo_remove", "outlets", id, { path });
  revalidatePath("/admin/outlet");
  revalidatePath("/beranda");
  return { ok: Date.now(), message: "Foto dihapus." };
}

// Hapus permanen hanya untuk outlet yang belum punya data operasional. Outlet
// yang sudah dipakai cukup dinonaktifkan supaya riwayat tetap utuh. Mode pilih
// ala WhatsApp: semua outlet terpilih dicoba, yang ditolak database dilaporkan.
export async function deleteOutlets(ids: string[]): Promise<{ ok?: number; error?: string; message?: string }> {
  const staff = await requireStaff(["superadmin"]);
  const clean = [...new Set(ids)].filter((id) => /^[0-9a-f-]{36}$/.test(id));
  if (!clean.length) return { error: "Tidak ada outlet yang dipilih." };

  const db = adminClient();
  const { data } = await db.from("outlets").select("id, name").in("id", clean);
  const rows = data ?? [];
  if (!rows.length) return { error: "Outlet tidak ditemukan." };

  let done = 0;
  const failed: string[] = [];
  let firstError: string | null = null;
  for (const outlet of rows) {
    const photos = await listOutletPhotos(outlet.id);
    const { error } = await db.rpc("purge_outlet", { p_id: outlet.id });
    const msg = purgeError(error, "Outlet belum bisa dihapus.");
    if (msg) {
      failed.push(outlet.name);
      firstError ??= msg;
      continue;
    }
    done++;
    if (photos.length) await db.storage.from("media").remove(photos.map((p) => p.path));
    await audit(staff, "outlet.purge", "outlets", outlet.id, { name: outlet.name, bulk: true });
  }
  revalidatePath("/admin/outlet");
  revalidatePath("/beranda");

  if (!done) return { error: firstError ?? "Outlet terpilih belum bisa dihapus." };
  if (failed.length) {
    const names = failed.slice(0, 3).join(", ");
    return { ok: done, message: `${done} outlet dihapus. ${failed.length} dilewati (${names}${failed.length > 3 ? ", ..." : ""}): ${firstError}` };
  }
  return { ok: done, message: `${done} outlet dihapus permanen.` };
}
