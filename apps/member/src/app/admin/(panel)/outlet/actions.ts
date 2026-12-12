"use server";

import { revalidatePath } from "next/cache";
import type { FormResult } from "@/components/action-form";
import { audit, requireStaff } from "@/lib/staff";
import { adminClient } from "@/lib/supabase/admin";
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
    const { error } = await db.from("outlets").update(row).eq("id", id);
    if (error) return { error: error.code === "23505" ? "Kode outlet sudah dipakai." : "Outlet belum tersimpan." };
    await audit(staff, "outlet.update", "outlets", id, row);
  } else {
    const { data, error } = await db.from("outlets").insert(row).select("id").single();
    if (error || !data) return { error: error?.code === "23505" ? "Kode outlet sudah dipakai." : "Outlet belum tersimpan." };
    await audit(staff, "outlet.create", "outlets", data.id, row);
  }
  revalidatePath("/admin/outlet");
  return { ok: Date.now(), message: id ? "Outlet tersimpan." : `Outlet ${name} ditambahkan.` };
}
