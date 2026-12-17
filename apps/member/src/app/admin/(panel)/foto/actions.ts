"use server";

import { revalidatePath, updateTag } from "next/cache";
import { headers } from "next/headers";
import type { FormResult } from "@/components/action-form";
import { audit, requireStaff } from "@/lib/staff";
import { LOGIN_PHOTOS_TAG, MAX_OUTLET_PHOTOS, STARTER_MARKER, defaultPhotosFor, hasStarterMarker, listOutletPhotos } from "@/lib/outlet-photos";
import { adminClient } from "@/lib/supabase/admin";
import { uploadImage } from "@/lib/upload";

// Foto suasana outlet (maks. 10): tampil bergantian di banner beranda member dan di halaman masuk/aktivasi.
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
  revalidatePath("/admin/foto");
  revalidatePath("/beranda");
  updateTag(LOGIN_PHOTOS_TAG);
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
  revalidatePath("/admin/foto");
  revalidatePath("/beranda");
  updateTag(LOGIN_PHOTOS_TAG);
  return { ok: Date.now(), message: "Foto dihapus." };
}

// Foto bawaan outlet disalin sekali menjadi foto awal di penyimpanan, supaya bisa dihapus atau diganti seperti foto
// unggahan. Outlet yang sudah pernah disalin (atau sudah punya unggahan) dilewati, jadi aman dipanggil berulang.
export async function seedStarterPhotos(): Promise<{ added: number; error?: string }> {
  await requireStaff(["superadmin"]);
  const db = adminClient();
  const { data: outlets } = await db.from("outlets").select("id, name");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  if (!host) return { added: 0, error: "Alamat situs tidak terbaca." };
  const origin = `${h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https")}://${host}`;

  let added = 0;
  for (const o of outlets ?? []) {
    if (await hasStarterMarker(o.id)) continue;
    if (!(await listOutletPhotos(o.id)).length) {
      for (const d of defaultPhotosFor(o.name)) {
        const res = await fetch(`${origin}${d.src}`);
        if (!res.ok) return { added, error: "Foto bawaan belum bisa diambil." };
        const up = await uploadImage("media", `outlets/${o.id}`, new File([await res.blob()], "bawaan.webp", { type: "image/webp" }), 2);
        if (up && "error" in up) return { added, error: up.error };
        if (up) added++;
      }
    }
    // Bucket hanya menerima tipe gambar; penanda disaring dari daftar foto lewat namanya (STARTER_MARKER).
    const mark = await db.storage.from("media").upload(`outlets/${o.id}/${STARTER_MARKER}`, new File(["starter"], STARTER_MARKER, { type: "image/webp" }), { contentType: "image/webp", upsert: true });
    if (mark.error) { console.error("penanda foto awal gagal", mark.error); return { added, error: "Foto awal belum tersiapkan. Muat ulang halaman." }; }
  }
  if (added) {
    revalidatePath("/admin/foto");
    revalidatePath("/beranda");
    updateTag(LOGIN_PHOTOS_TAG);
  }
  return { added };
}
