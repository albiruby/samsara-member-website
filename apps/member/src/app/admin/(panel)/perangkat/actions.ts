"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FormResult } from "@/components/action-form";
import { clearDeviceCookie, currentDevice, newDeviceSecret, setDeviceCookie } from "@/lib/device";
import { purgeError } from "@/lib/purge";
import { audit, canManageOutlet, requireStaff } from "@/lib/staff";
import { sessionClient } from "@/lib/supabase/server";
import { adminClient } from "@/lib/supabase/admin";

// Daftarkan browser ini sebagai perangkat kasir outlet. Rahasia perangkat
// hanya ada di cookie browser ini; database menyimpan hash-nya.
export async function registerDevice(_: FormResult, form: FormData): Promise<FormResult> {
  const staff = await requireStaff(["superadmin"]);
  const outletId = String(form.get("outlet") ?? "");
  const label = String(form.get("label") ?? "").trim().replace(/\s+/g, " ");
  if (!canManageOutlet(staff, outletId)) return { error: "Pilih outlet." };
  if (label.length < 2 || label.length > 40) return { error: "Beri nama perangkat, misalnya \"Tablet kasir 1\"." };
  const db = adminClient();
  const { data: outlet } = await db.from("outlets").select("id").eq("id", outletId).eq("status", "active").maybeSingle();
  if (!outlet) return { error: "Outlet tidak aktif." };
  const { secret, hash } = newDeviceSecret();
  const { data, error } = await db.from("outlet_devices")
    .insert({ outlet_id: outletId, label, device_secret_hash: hash, registered_by: staff.id }).select("id").single();
  if (error || !data) { console.error("daftar perangkat gagal", error); return { error: "Perangkat belum terdaftar. Coba lagi." }; }
  await setDeviceCookie(data.id, secret);
  await audit(staff, "device.register", "outlet_devices", data.id, { outlet_id: outletId, label });
  // Admin langsung keluar dari tablet ini supaya staff tidak bisa membuka
  // /admin dengan sesi yang tertinggal. Pendaftaran perangkat tetap tersimpan.
  await (await sessionClient()).auth.signOut({ scope: "local" });
  redirect("/kasir");
}

async function loadDevice(id: string) {
  const staff = await requireStaff(["superadmin"]);
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const { data } = await adminClient().from("outlet_devices").select("id, outlet_id").eq("id", id).maybeSingle();
  return data && canManageOutlet(staff, data.outlet_id) ? { staff, device: data } : null;
}

// Cabut perangkat (hilang / diganti): cookie-nya tidak berlaku lagi, shift diakhiri.
export async function revokeDevice(form: FormData) {
  const r = await loadDevice(String(form.get("id") ?? ""));
  if (!r) return;
  const now = new Date().toISOString();
  const db = adminClient();
  await db.from("outlet_devices").update({ revoked_at: now }).eq("id", r.device.id);
  await db.from("device_shifts").update({ ended_at: now }).eq("device_id", r.device.id).is("ended_at", null);
  await audit(r.staff, "device.revoke", "outlet_devices", r.device.id);
  revalidatePath("/admin/perangkat");
}

// Akhiri shift dari jauh (staff lupa mengunci layar).
export async function endDeviceShift(form: FormData) {
  const r = await loadDevice(String(form.get("id") ?? ""));
  if (!r) return;
  await adminClient().from("device_shifts").update({ ended_at: new Date().toISOString() }).eq("device_id", r.device.id).is("ended_at", null);
  await audit(r.staff, "device.end_shift", "outlet_devices", r.device.id);
  revalidatePath("/admin/perangkat");
}

// Lepaskan browser ini dari perangkat kasir (tanpa mencabut di database).
export async function forgetThisDevice() {
  await requireStaff(["superadmin"]);
  await clearDeviceCookie();
  revalidatePath("/admin/perangkat");
}

// Hapus permanen hanya untuk perangkat yang belum punya shift/pemakaian.
// Perangkat yang pernah dipakai cukup dicabut. Mode pilih ala WhatsApp: semua
// perangkat terpilih dicoba, yang ditolak database dilaporkan kembali.
export async function deleteDevices(ids: string[]): Promise<{ ok?: number; error?: string; message?: string }> {
  const staff = await requireStaff(["superadmin"]);
  const clean = [...new Set(ids)].filter((id) => /^[0-9a-f-]{36}$/.test(id));
  if (!clean.length) return { error: "Tidak ada perangkat yang dipilih." };

  const db = adminClient();
  const { data } = await db.from("outlet_devices").select("id, label, outlet_id").in("id", clean);
  const rows = data ?? [];
  if (!rows.length) return { error: "Perangkat tidak ditemukan." };

  const here = await currentDevice();
  let done = 0;
  const failed: string[] = [];
  let firstError: string | null = null;
  for (const d of rows) {
    const { error } = await db.rpc("purge_device", { p_id: d.id });
    const msg = purgeError(error, "Perangkat belum bisa dihapus.");
    if (msg) {
      failed.push(d.label);
      firstError ??= msg;
      continue;
    }
    done++;
    if (here?.id === d.id) await clearDeviceCookie();
    await audit(staff, "device.purge", "outlet_devices", d.id, { label: d.label, outlet_id: d.outlet_id, bulk: true });
  }
  revalidatePath("/admin/perangkat");

  if (!done) return { error: firstError ?? "Perangkat terpilih belum bisa dihapus." };
  if (failed.length) {
    const names = failed.slice(0, 3).join(", ");
    return { ok: done, message: `${done} perangkat dihapus. ${failed.length} dilewati (${names}${failed.length > 3 ? ", ..." : ""}): ${firstError}` };
  }
  return { ok: done, message: `${done} perangkat dihapus permanen.` };
}
