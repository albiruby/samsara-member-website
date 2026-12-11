"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { PackageDraft, publishProblems } from "@/lib/packages";
import { audit, requireStaff } from "@/lib/staff";
import { adminClient } from "@/lib/supabase/admin";

const TEMPLATES = ["daily_subscription", "punch_card", "free_item", "privilege_package", "outlet_discount"] as const;

export type CreateState = { error?: string; values?: { name: string; template: string; outlets: string[] } };

// Paket baru = draft versi 1 dari starter template (atau kosong). Hanya superadmin.
export async function createPackage(_: CreateState, form: FormData): Promise<CreateState> {
  const staff = await requireStaff(["superadmin"]);
  const name = String(form.get("name") ?? "").trim().replace(/\s+/g, " ");
  const template = String(form.get("template") ?? "");
  const outlets = form.getAll("outlets").map(String);
  const values = { name, template, outlets };

  if (name.length < 2 || name.length > 60) return { error: "Isi nama paket (2–60 huruf).", values };
  if (template && !(TEMPLATES as readonly string[]).includes(template)) return { error: "Pilih titik awal paket.", values };
  if (!outlets.length) return { error: "Pilih minimal satu outlet tempat paket berlaku.", values };
  const db = adminClient();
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

export type SaveState = { error?: string; problems?: string[]; savedAt?: string };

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

  const { error: pubError } = await db.rpc("package_publish", { p_version: versionId, p_staff: staff.id });
  if (pubError) { console.error("terbit gagal", pubError); return { error: pubError.message || "Paket belum bisa diterbitkan." }; }
  await audit(staff, "package.publish", "package", version.package_id, { version_id: versionId, ...d });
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
  const { data: pkg } = await db.from("packages").select("id, current_version_id").eq("id", id.data).maybeSingle();
  if (!pkg?.current_version_id) return;
  await db.from("packages")
    .update(archive ? { status: "archived", archived_at: new Date().toISOString() } : { status: "active", archived_at: null })
    .eq("id", pkg.id);
  await audit(staff, archive ? "package.archive" : "package.unarchive", "package", pkg.id);
  revalidatePath(`/admin/paket/${pkg.id}`);
  revalidatePath("/admin/paket");
}
