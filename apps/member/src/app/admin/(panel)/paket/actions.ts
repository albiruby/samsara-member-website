"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { PackageDraft, publishProblems } from "@/lib/packages";
import { purgeError } from "@/lib/purge";
import { audit, requireStaff } from "@/lib/staff";
import type { FormResult } from "@/components/action-form";
import { adminClient } from "@/lib/supabase/admin";
import { uploadImage } from "@/lib/upload";

export type CreateState = { error?: string; values?: { name: string; template: string; outlets: string[] } };

// Paket baru = draft versi 1 dari starter template (atau kosong). Hanya superadmin.
export async function createPackage(_: CreateState, form: FormData): Promise<CreateState> {
  const staff = await requireStaff(["superadmin"]);
  const name = String(form.get("name") ?? "").trim().replace(/\s+/g, " ");
  const template = String(form.get("template") ?? "");
  const outlets = form.getAll("outlets").map(String);
  const values = { name, template, outlets };

  if (name.length < 2 || name.length > 60) return { error: "Isi nama paket (2–60 huruf).", values };
  if (!outlets.length) return { error: "Pilih minimal satu outlet tempat paket berlaku.", values };
  const db = adminClient();
  if (template) {
    const { data: known } = await db.from("package_templates").select("code").eq("code", template).maybeSingle();
    if (!known) return { error: "Pilih titik awal paket.", values };
  }
  const { data: valid } = await db.from("outlets").select("id").in("id", outlets).neq("status", "inactive");
  if ((valid ?? []).length !== outlets.length) return { error: "Ada outlet yang tidak aktif.", values };

  const { data: id, error } = await db.rpc("package_create", {
    p_name: name, p_template_code: template || null, p_outlet_ids: outlets, p_staff: staff.id,
  });
  if (error || !id) { console.error("buat paket gagal", error); return { error: "Paket belum bisa dibuat. Coba lagi.", values }; }
  await audit(staff, "package.create", "package", id, { name, template, outlets });
  redirect(`/admin/paket/${id}/ubah`);
}

// Ubah paket terbit: buka draft (salinan versi berjalan) lalu ke pembuat paket.
export async function openDraft(form: FormData) {
  await requireStaff(["superadmin"]);
  const id = String(form.get("id") ?? "");
  const { error } = await adminClient().rpc("package_draft_open", { p_package: id });
  if (error) { console.error("buka draft gagal", error); redirect(`/admin/paket/${id}`); }
  redirect(`/admin/paket/${id}/ubah`);
}

// Salin paket jadi paket baru (draft). Pemegang paket asli tidak ikut.
export async function duplicatePackage(form: FormData) {
  const staff = await requireStaff(["superadmin"]);
  const id = z.uuid().safeParse(form.get("id"));
  if (!id.success) return;
  const db = adminClient();
  const { data: src } = await db.from("packages").select("name").eq("id", id.data).maybeSingle();
  if (!src) return;
  const name = `${src.name} (salinan)`.slice(0, 60);
  const { data: newId, error } = await db.rpc("package_duplicate", { p_package: id.data, p_name: name, p_staff: staff.id });
  if (error || !newId) { console.error("duplikasi paket gagal", error); redirect(`/admin/paket/${id.data}`); }
  await audit(staff, "package.duplicate", "package", newId, { from: id.data, name });
  redirect(`/admin/paket/${newId}/ubah`);
}

// Gambar paket untuk draft (versi terbit tidak diubah, supaya riwayat versi tetap utuh).
export async function setPackageImage(_: FormResult, form: FormData): Promise<FormResult> {
  const staff = await requireStaff(["superadmin"]);
  const versionId = z.uuid().safeParse(form.get("versionId"));
  if (!versionId.success) return { error: "Draft tidak ditemukan." };
  const db = adminClient();
  const { data: v } = await db.from("package_versions").select("id, package_id, published_at").eq("id", versionId.data).maybeSingle();
  if (!v || v.published_at) return { error: "Hanya draft yang bisa diubah." };
  const up = await uploadImage("media", "packages", form.get("image"), 2);
  if (up && "error" in up) return { error: up.error };
  if (!up && form.get("remove") !== "on") return { error: "Pilih gambar dulu." };
  await db.from("package_versions").update({ image_path: up ? up.path : null }).eq("id", v.id);
  await audit(staff, "package.image", "package", v.package_id, { removed: !up });
  revalidatePath(`/admin/paket/${v.package_id}/ubah`);
  return { ok: Date.now(), message: up ? "Gambar tersimpan." : "Gambar dihapus." };
}

export type SaveState = { error?: string; problems?: string[]; savedAt?: string };

export type PickMenu = { id: string; outlet_id: string; name: string; category: string | null; is_active: boolean };
const MENU_MAX_NAMES = 30;

// Menu bebas dari pembuat paket: superadmin mengetik satu atau beberapa nama (pisah koma atau baris baru).
// Nama yang belum ada dibuat di setiap outlet paket; yang sudah ada dipakai ulang (yang nonaktif diaktifkan lagi).
export async function addMenuNames(outletIds: string[], raw: string): Promise<{ error?: string; menus?: PickMenu[] }> {
  const staff = await requireStaff(["superadmin"]);
  const seen = new Set<string>();
  const names = raw.split(/[\n,;]+/).map((n) => n.trim().replace(/\s+/g, " ")).filter((n) => {
    const k = n.toLowerCase();
    if (!n || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  if (!names.length) return { error: "Ketik nama menu dulu." };
  if (names.length > MENU_MAX_NAMES) return { error: `Maksimal ${MENU_MAX_NAMES} menu sekali tambah.` };
  if (names.some((n) => n.length < 2 || n.length > 80)) return { error: "Nama menu 2-80 huruf." };
  if (!outletIds.length) return { error: "Pilih outlet paket dulu di langkah 01." };

  const db = adminClient();
  const { data: outlets } = await db.from("outlets").select("id").in("id", outletIds).neq("status", "inactive");
  if ((outlets ?? []).length !== outletIds.length) return { error: "Ada outlet yang tidak aktif." };

  const { data: existing } = await db.from("menu_items").select("id, outlet_id, name, is_active").in("outlet_id", outletIds);
  const key = (o: string, n: string) => `${o}|${n.toLowerCase()}`;
  const have = new Map((existing ?? []).map((m) => [key(m.outlet_id, m.name), m]));
  const toCreate: { outlet_id: string; name: string }[] = [];
  const toWake: string[] = [];
  for (const o of outletIds) for (const n of names) {
    const hit = have.get(key(o, n));
    if (!hit) toCreate.push({ outlet_id: o, name: n });
    else if (!hit.is_active) toWake.push(hit.id);
  }
  if (toCreate.length) {
    const { error } = await db.from("menu_items").insert(toCreate);
    if (error) { console.error("tambah menu gagal", error); return { error: "Menu belum tersimpan. Coba lagi." }; }
  }
  if (toWake.length) await db.from("menu_items").update({ is_active: true }).in("id", toWake);

  const { data: all } = await db.from("menu_items").select("id, outlet_id, name, category, is_active").in("outlet_id", outletIds);
  const wanted = new Set(names.map((n) => n.toLowerCase()));
  const menus = ((all ?? []) as PickMenu[]).filter((m) => wanted.has(m.name.toLowerCase()));
  await audit(staff, "menu.create", "menu_item", null, { outlets: outletIds, names, created: toCreate.length, reactivated: toWake.length });
  revalidatePath("/admin/menu");
  return { menus };
}

// Simpan draft (dan terbitkan bila diminta). Isi draft dikirim sebagai JSON dari pembuat paket.
export async function saveDraft(versionId: string, json: string, publish: boolean): Promise<SaveState> {
  const staff = await requireStaff(["superadmin"]);
  let raw: unknown;
  try { raw = JSON.parse(json); } catch { return { error: "Isi paket tidak terbaca. Muat ulang halaman." }; }
  const parsed = PackageDraft.safeParse(raw);
  if (!parsed.success) {
    return { error: "Ada isian yang perlu diperbaiki.", problems: [...new Set(parsed.error.issues.map((i) => i.message))] };
  }
  const d = parsed.data;

  const db = adminClient();
  const { data: version } = await db.from("package_versions").select("id, package_id, published_at").eq("id", versionId).maybeSingle();
  if (!version || version.published_at) return { error: "Draft ini sudah tidak ada. Buka ulang dari halaman paket." };

  const { data: outlets } = await db.from("outlets").select("id").in("id", d.outlet_ids).neq("status", "inactive");
  if ((outlets ?? []).length !== d.outlet_ids.length) return { error: "Ada outlet yang tidak aktif." };

  // Menu klaim harus aktif dan milik outlet paket.
  const menuIds = [...new Set(d.blocks.flatMap((b) => (b.type === "claim_quota" ? b.menu_item_ids : [])))];
  if (menuIds.length) {
    const { data: menus } = await db.from("menu_items").select("id").in("id", menuIds).in("outlet_id", d.outlet_ids).eq("is_active", true);
    if ((menus ?? []).length !== menuIds.length) return { error: "Ada menu klaim yang nonaktif atau bukan dari outlet paket ini." };
  }

  if (publish) {
    const problems = publishProblems(d);
    if (problems.length) return { error: "Paket belum bisa diterbitkan.", problems };
  }

  const { error } = await db.rpc("package_draft_save", {
    p_version: versionId, p_name: d.name,
    p_fields: { description: d.description, terms: d.terms, price_idr: d.price_idr, duration_days: d.duration_days, outlet_ids: d.outlet_ids },
    p_blocks: d.blocks,
  });
  if (error) { console.error("simpan draft gagal", error); return { error: "Draft belum tersimpan. Coba lagi." }; }

  if (!publish) return { savedAt: new Date().toISOString() };

  // Isi versi yang sedang berjalan, diambil sebelum diganti versi baru.
  const { data: current } = await db.from("packages")
    .select("name, status, package_versions!packages_current_version_fk(version_no, description, terms, price_idr, duration_days, outlet_ids, benefit_blocks(type, params))")
    .eq("id", version.package_id).maybeSingle();
  const { error: pubError } = await db.rpc("package_publish", { p_version: versionId, p_staff: staff.id });
  if (pubError) { console.error("terbit gagal", pubError); return { error: pubError.message || "Paket belum bisa diterbitkan." }; }
  await audit(staff, "package.publish", "package", version.package_id, { version_id: versionId, ...d }, current?.package_versions ? current : null);
  revalidatePath("/admin/paket", "layout");
  redirect(`/admin/paket/${version.package_id}?terbit=1`);
}

export async function discardDraft(form: FormData) {
  const staff = await requireStaff(["superadmin"]);
  const versionId = String(form.get("versionId") ?? "");
  const packageId = String(form.get("packageId") ?? "");
  const { data: deleted, error } = await adminClient().rpc("package_draft_discard", { p_version: versionId });
  if (error) { console.error("buang draft gagal", error); redirect(`/admin/paket/${packageId}/ubah`); }
  await audit(staff, deleted ? "package.delete_draft" : "package.discard_draft", "package", packageId);
  redirect(deleted ? "/admin/paket" : `/admin/paket/${packageId}`);
}

// Arsip: tidak bisa di-assign lagi; assignment yang sudah jalan tetap berlaku.
export async function setArchived(form: FormData) {
  const staff = await requireStaff(["superadmin"]);
  const id = z.uuid().safeParse(form.get("id"));
  if (!id.success) return;
  const archive = form.get("archive") === "1";
  const db = adminClient();
  const { data: pkg } = await db.from("packages").select("id, status, current_version_id").eq("id", id.data).maybeSingle();
  if (!pkg?.current_version_id) return;
  await db.from("packages")
    .update(archive ? { status: "archived", archived_at: new Date().toISOString() } : { status: "active", archived_at: null })
    .eq("id", pkg.id);
  await audit(staff, archive ? "package.archive" : "package.unarchive", "package", pkg.id, { status: archive ? "archived" : "active" }, { status: pkg.status });
  revalidatePath(`/admin/paket/${pkg.id}`);
  revalidatePath("/admin/paket");
}

// Hapus permanen hanya untuk paket yang belum pernah di-assign dan belum punya
// pemakaian. Paket yang sudah dipakai member tetap diarsipkan oleh database.
export async function deletePackage(_: FormResult, form: FormData): Promise<FormResult> {
  const staff = await requireStaff(["superadmin"]);
  const id = z.uuid().safeParse(form.get("id"));
  if (!id.success) return { error: "Paket tidak ditemukan." };
  if (String(form.get("confirm") ?? "").trim().toUpperCase() !== "HAPUS") {
    return { error: "Ketik HAPUS untuk mengonfirmasi penghapusan permanen." };
  }

  const db = adminClient();
  const { data: pkg } = await db.from("packages").select("id, name").eq("id", id.data).maybeSingle();
  if (!pkg) return { error: "Paket tidak ditemukan." };
  const { data: versions } = await db.from("package_versions").select("image_path").eq("package_id", pkg.id);
  const { error } = await db.rpc("purge_package", { p_id: pkg.id });
  const msg = purgeError(error, "Paket belum bisa dihapus. Coba lagi.");
  if (msg) return { error: msg };

  const images = (versions ?? []).map((v) => v.image_path).filter((p): p is string => !!p);
  if (images.length) await db.storage.from("media").remove(images);
  await audit(staff, "package.purge", "package", pkg.id, { name: pkg.name });
  revalidatePath("/admin/paket");
  redirect("/admin/paket");
}
