"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { purgeError } from "@/lib/purge";
import { audit, canManageOutlet, requireStaff } from "@/lib/staff";
import { adminClient } from "@/lib/supabase/admin";

export type MenuFormState = { error?: string; ok?: number; values?: Record<string, string> };

const clean = (v: FormDataEntryValue | null) => String(v ?? "").trim().replace(/\s+/g, " ");

const MenuInput = z.object({
  name: z.string().min(2, "Nama menu minimal 2 huruf.").max(80, "Nama menu maksimal 80 huruf."),
  category: z.string().max(40, "Kategori maksimal 40 huruf."),
  esb: z.string().max(40, "Kode ESB maksimal 40 karakter."),
});

function read(form: FormData) {
  const values = { name: clean(form.get("name")), category: clean(form.get("category")), esb: clean(form.get("esb")) };
  const parsed = MenuInput.safeParse(values);
  return { values, error: parsed.success ? undefined : parsed.error.issues[0].message };
}

const duplicate = (e: { code?: string } | null) => e?.code === "23505";

// Tambah menu ke satu outlet. Hanya superadmin (brief: menu klaim diatur super admin).
export async function addMenuItem(prev: MenuFormState, form: FormData): Promise<MenuFormState> {
  const staff = await requireStaff(["superadmin"]);
  const outletId = String(form.get("outlet") ?? "");
  const { values, error } = read(form);
  if (error) return { error, values };
  if (!canManageOutlet(staff, outletId)) return { error: "Outlet tidak boleh dikelola akun ini.", values };

  const { data, error: dbError } = await adminClient().from("menu_items")
    .insert({ outlet_id: outletId, name: values.name, category: values.category || null, esb_menu_code: values.esb || null })
    .select("id").single();
  if (duplicate(dbError)) return { error: `Menu "${values.name}" sudah ada di outlet ini.`, values };
  if (dbError || !data) { console.error("tambah menu gagal", dbError); return { error: "Menu belum tersimpan. Coba lagi.", values }; }

  await audit(staff, "menu.create", "menu_item", data.id, { outlet_id: outletId, ...values });
  revalidatePath("/admin/menu");
  return { ok: (prev.ok ?? 0) + 1 };
}

async function ownedItem(id: string) {
  const staff = await requireStaff(["superadmin"]);
  const { data } = await adminClient().from("menu_items").select("id, outlet_id, name, category, esb_menu_code, is_active").eq("id", id).maybeSingle();
  if (!data || !canManageOutlet(staff, data.outlet_id)) return { staff, item: null };
  return { staff, item: data };
}

export async function updateMenuItem(_: MenuFormState, form: FormData): Promise<MenuFormState> {
  const { staff, item } = await ownedItem(String(form.get("id") ?? ""));
  const { values, error } = read(form);
  if (!item) return { error: "Menu tidak ditemukan.", values };
  if (error) return { error, values };

  const after = { name: values.name, category: values.category || null, esb_menu_code: values.esb || null };
  const { error: dbError } = await adminClient().from("menu_items").update(after).eq("id", item.id);
  if (duplicate(dbError)) return { error: `Menu "${values.name}" sudah ada di outlet ini.`, values };
  if (dbError) { console.error("ubah menu gagal", dbError); return { error: "Perubahan belum tersimpan.", values }; }

  await audit(staff, "menu.update", "menu_item", item.id, after, { name: item.name, category: item.category, esb_menu_code: item.esb_menu_code });
  revalidatePath("/admin/menu");
  return { ok: 1 };
}

// Menu yang sudah dipakai tidak dihapus (riwayat klaim menunjuk ke sini);
// hanya dinonaktifkan.
export async function toggleMenuItem(form: FormData) {
  const { staff, item } = await ownedItem(String(form.get("id") ?? ""));
  if (!item) return;
  await adminClient().from("menu_items").update({ is_active: !item.is_active }).eq("id", item.id);
  await audit(staff, item.is_active ? "menu.deactivate" : "menu.activate", "menu_item", item.id, { is_active: !item.is_active }, { is_active: item.is_active });
  revalidatePath("/admin/menu");
}

// Hapus permanen hanya untuk menu yang belum dipakai blok paket/klaim.
export async function deleteMenuItem(_: MenuFormState, form: FormData): Promise<MenuFormState> {
  const staff = await requireStaff(["superadmin"]);
  const id = String(form.get("id") ?? "");
  if (!/^[0-9a-f-]{36}$/.test(id)) return { error: "Menu tidak ditemukan." };
  const db = adminClient();
  const { data: item } = await db.from("menu_items").select("id, outlet_id, name").eq("id", id).maybeSingle();
  if (!item) return { error: "Menu tidak ditemukan." };
  const { error } = await db.rpc("purge_menu_item", { p_id: item.id });
  const msg = purgeError(error, "Menu belum bisa dihapus. Coba lagi.");
  if (msg) return { error: msg };

  await audit(staff, "menu.purge", "menu_item", item.id, { outlet_id: item.outlet_id, name: item.name });
  revalidatePath("/admin/menu");
  return { ok: 1 };
}

// Hapus permanen banyak menu sekaligus (mode pilih ala WhatsApp). Menu yang
// sudah dipakai paket/klaim ditolak database dan dilaporkan, sisanya terhapus.
export async function deleteMenuItems(ids: string[]): Promise<{ ok?: number; error?: string; message?: string }> {
  const staff = await requireStaff(["superadmin"]);
  const cleanIds = [...new Set(ids)].filter((id) => /^[0-9a-f-]{36}$/.test(id));
  if (!cleanIds.length) return { error: "Tidak ada menu yang dipilih." };

  const db = adminClient();
  const { data } = await db.from("menu_items").select("id, outlet_id, name").in("id", cleanIds);
  const rows = data ?? [];
  if (!rows.length) return { error: "Menu tidak ditemukan." };

  let done = 0;
  const failed: string[] = [];
  let firstError: string | null = null;
  for (const item of rows) {
    const { error } = await db.rpc("purge_menu_item", { p_id: item.id });
    const msg = purgeError(error, "Menu belum bisa dihapus.");
    if (msg) {
      failed.push(item.name);
      firstError ??= msg;
      continue;
    }
    done++;
    await audit(staff, "menu.purge", "menu_item", item.id, { outlet_id: item.outlet_id, name: item.name, bulk: true });
  }
  revalidatePath("/admin/menu");

  if (!done) return { error: firstError ?? "Menu terpilih belum bisa dihapus." };
  if (failed.length) {
    const names = failed.slice(0, 3).join(", ");
    return { ok: done, message: `${done} menu dihapus. ${failed.length} dilewati (${names}${failed.length > 3 ? ", ..." : ""}): ${firstError}` };
  }
  return { ok: done, message: `${done} menu dihapus permanen.` };
}
