"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { clearGuard } from "@/lib/guard";
import type { ShareLink } from "@/lib/links";
import { normalizePhone } from "@/lib/phone";
import { pinProblem } from "@/lib/pin";
import { purgeError } from "@/lib/purge";
import { audit, requireStaff, type Staff, type StaffRole } from "@/lib/staff";
import { issueStaffLink } from "@/lib/staff-links";
import { hashStaffPin } from "@/lib/staff-pin";
import { adminClient } from "@/lib/supabase/admin";

export type TeamState = { error?: string; ok?: number; message?: string; link?: ShareLink; values?: Record<string, string> };

const ROLES: StaffRole[] = ["superadmin", "admin", "staff"];
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

type Target = { id: string; name: string; role: StaffRole; email: string | null; auth_user_id: string | null; status: string; outlet_id: string | null; mfa_required: boolean };

async function loadTarget(id: string): Promise<Target | null> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const { data } = await adminClient().from("staff_accounts")
    .select("id, name, role, email, auth_user_id, status, outlet_id, mfa_required").eq("id", id).maybeSingle();
  return (data as Target | null) ?? null;
}

// Superadmin mengurus semua akun. Admin outlet hanya staff kasir di outletnya
// sendiri (tambah, PIN, buka kunci), supaya outlet tidak menunggu superadmin.
function canManage(actor: Staff, t: Target) {
  return actor.role === "superadmin" || (t.role === "staff" && !!actor.outlet_id && t.outlet_id === actor.outlet_id);
}

// Akun baru. Admin & superadmin: email + link aktivasi (password dibuat sendiri).
// Staff kasir: tanpa email, masuk lewat perangkat kasir dengan PIN 6 angka.
export async function createStaff(_: TeamState, form: FormData): Promise<TeamState> {
  const actor = await requireStaff();
  const values = Object.fromEntries(["name", "role", "outlet", "email", "phone"].map((k) => [k, String(form.get(k) ?? "").trim()]));
  // Admin outlet hanya boleh menambah staff kasir untuk outletnya sendiri.
  if (actor.role !== "superadmin") {
    if (!actor.outlet_id) return { error: "Akun ini tidak terikat ke outlet.", values };
    values.role = "staff";
    values.outlet = actor.outlet_id;
  }
  const name = values.name.replace(/\s+/g, " ");
  const role = values.role as StaffRole;
  const email = values.email.toLowerCase();
  const pin = String(form.get("pin") ?? "");

  if (name.length < 2 || name.length > 60) return { error: "Isi nama (2–60 huruf).", values };
  if (!ROLES.includes(role)) return { error: "Pilih peran.", values };
  const outletId = role === "superadmin" ? null : values.outlet;
  const db = adminClient();
  if (role !== "superadmin" && !outletId) return { error: "Pilih outlet.", values };
  if (outletId) {
    const { data: outlet } = await db.from("outlets").select("id").eq("id", outletId).neq("status", "inactive").maybeSingle();
    if (!outlet) return { error: "Pilih outlet.", values };
  }
  if (role !== "staff" && !EMAIL.test(email)) return { error: "Isi email kerja untuk login admin.", values };
  const phone = values.phone ? normalizePhone(values.phone) : null;
  if (values.phone && !phone) return { error: "Nomor HP tidak valid.", values };
  if (role === "staff" || pin) {
    const problem = pinProblem(pin, String(form.get("pin2") ?? ""));
    if (problem) return { error: `PIN kasir: ${problem}`, values };
  }

  const { data: created, error } = await db.from("staff_accounts").insert({
    name, role, outlet_id: outletId, email: role === "staff" ? null : email, phone,
    // 2FA wajib untuk superadmin (constraint DB) dan aktif secara bawaan untuk
    // admin outlet. Staff kasir tidak login web, jadi tidak relevan.
    mfa_required: role === "superadmin" ? true : role === "admin" ? form.get("mfa") === "on" : false,
    created_by: actor.id,
    switch_pin_hash: pin ? hashStaffPin(pin) : null,
  }).select("id, name").single();
  if (error || !created) {
    if (error?.code === "23505") return { error: "Email atau nomor HP itu sudah dipakai akun lain.", values };
    console.error("buat akun tim gagal", error);
    return { error: "Akun belum bisa disimpan. Coba lagi.", values };
  }
  await audit(actor, "staff.create", "staff_accounts", created.id, { name, role, outlet_id: outletId });
  revalidatePath("/admin/tim");

  if (role === "staff") return { ok: Date.now(), message: `${name} bisa langsung masuk di perangkat kasir dengan PIN-nya.` };
  return { ok: Date.now(), link: await issueStaffLink(actor, created, "setup") };
}

export async function updateStaff(_: TeamState, form: FormData): Promise<TeamState> {
  const actor = await requireStaff(["superadmin"]);
  const t = await loadTarget(String(form.get("id") ?? ""));
  if (!t) return { error: "Akun tidak ditemukan." };
  const name = String(form.get("name") ?? "").trim().replace(/\s+/g, " ");
  const rawPhone = String(form.get("phone") ?? "").trim();
  const phone = rawPhone ? normalizePhone(rawPhone) : null;
  if (name.length < 2 || name.length > 60) return { error: "Isi nama (2–60 huruf)." };
  if (rawPhone && !phone) return { error: "Nomor HP tidak valid." };
  const patch: Record<string, unknown> = { name, phone };
  if (t.role !== "superadmin") {
    const outletId = String(form.get("outlet") ?? "");
    const { data: outlet } = await adminClient().from("outlets").select("id").eq("id", outletId).neq("status", "inactive").maybeSingle();
    if (!outlet) return { error: "Pilih outlet." };
    patch.outlet_id = outletId;
  }
  const { error } = await adminClient().from("staff_accounts").update(patch).eq("id", t.id);
  if (error) return { error: error.code === "23505" ? "Nomor HP itu sudah dipakai akun lain." : "Perubahan belum tersimpan." };
  await audit(actor, "staff.update", "staff_accounts", t.id, patch);
  revalidatePath(`/admin/tim/${t.id}`);
  return { ok: Date.now(), message: "Tersimpan." };
}

// Nonaktifkan / aktifkan. Nonaktif = tidak bisa login, sesi & shift kasir diakhiri.
export async function setStaffStatus(_: TeamState, form: FormData): Promise<TeamState> {
  const actor = await requireStaff(["superadmin"]);
  const t = await loadTarget(String(form.get("id") ?? ""));
  if (!t) return { error: "Akun tidak ditemukan." };
  if (t.id === actor.id) return { error: "Tidak bisa menonaktifkan akun sendiri." };
  const status = form.get("status") === "blocked" ? "blocked" : "active";
  const db = adminClient();
  if (status === "blocked" && t.role === "superadmin") {
    const { count } = await db.from("staff_accounts")
      .select("id", { count: "exact", head: true })
      .eq("role", "superadmin").eq("status", "active").neq("id", t.id);
    if (!count) return { error: "Ini superadmin aktif terakhir. Tambah superadmin lain dulu sebelum menonaktifkan akun ini." };
  }
  await db.from("staff_accounts").update({ status }).eq("id", t.id);
  if (status === "blocked") {
    if (t.auth_user_id) await db.rpc("revoke_auth_sessions", { p_user: t.auth_user_id });
    await db.from("device_shifts").update({ ended_at: new Date().toISOString() }).eq("staff_id", t.id).is("ended_at", null);
    await db.from("staff_tokens").update({ revoked_at: new Date().toISOString() }).eq("staff_id", t.id).is("used_at", null).is("revoked_at", null);
  }
  await audit(actor, "staff.status", "staff_accounts", t.id, { status });
  revalidatePath(`/admin/tim/${t.id}`);
  return { ok: Date.now(), message: status === "blocked" ? "Akun dinonaktifkan." : "Akun aktif lagi." };
}

// Link aktivasi baru (belum aktivasi) atau link reset password (sudah aktif).
export async function staffLink(_: TeamState, form: FormData): Promise<TeamState> {
  const actor = await requireStaff(["superadmin"]);
  const t = await loadTarget(String(form.get("id") ?? ""));
  if (!t || t.role === "staff" || !t.email) return { error: "Akun ini tidak memakai email." };
  if (t.status !== "active") return { error: "Aktifkan akun dulu." };
  return { ok: Date.now(), link: await issueStaffLink(actor, t, t.auth_user_id ? "password_reset" : "setup") };
}

// Kebijakan 2FA per akun. Superadmin selalu wajib (constraint DB); staff kasir
// tidak login lewat web. Mematikan kebijakan tidak menghapus faktor yang sudah
// terpasang, supaya tidak perlu enroll ulang saat dinyalakan lagi.
export async function setStaffMfa(_: TeamState, form: FormData): Promise<TeamState> {
  const actor = await requireStaff(["superadmin"]);
  const t = await loadTarget(String(form.get("id") ?? ""));
  if (!t) return { error: "Akun tidak ditemukan." };
  if (t.role === "staff") return { error: "Staff kasir tidak login lewat web." };
  const value = form.get("mfa") === "on";
  if (t.role === "superadmin" && !value) return { error: "2FA superadmin wajib dan tidak bisa dimatikan." };
  const { error } = await adminClient().from("staff_accounts").update({ mfa_required: value }).eq("id", t.id);
  if (error) {
    if (error.code === "23514") return { error: "2FA superadmin wajib dan tidak bisa dimatikan." };
    console.error("ubah kebijakan 2FA gagal", error);
    return { error: "Kebijakan 2FA belum tersimpan. Coba lagi." };
  }
  await audit(actor, "staff.mfa_policy", "staff_accounts", t.id, { from: t.mfa_required, to: value });
  revalidatePath(`/admin/tim/${t.id}`);
  return {
    ok: Date.now(),
    message: value
      ? "2FA diwajibkan. Pemilik akun menyambungkan authenticator saat login berikutnya."
      : "2FA tidak lagi diwajibkan. Faktor yang sudah terpasang tetap tersimpan.",
  };
}

// Reset 2FA: authenticator lama dihapus, pemilik akun menyambungkan ulang saat login berikutnya.
export async function resetMfa(_: TeamState, form: FormData): Promise<TeamState> {
  const actor = await requireStaff(["superadmin"]);
  const t = await loadTarget(String(form.get("id") ?? ""));
  if (!t?.auth_user_id) return { error: "Akun ini belum aktivasi." };
  if (t.id === actor.id) return { error: "Reset 2FA akun sendiri harus dilakukan superadmin lain." };
  const db = adminClient();
  const { data, error } = await db.auth.admin.mfa.listFactors({ userId: t.auth_user_id });
  if (error) { console.error("listFactors gagal", error); return { error: "2FA belum bisa direset. Coba lagi." }; }
  for (const f of data?.factors ?? []) await db.auth.admin.mfa.deleteFactor({ id: f.id, userId: t.auth_user_id });
  // Kode pemulihan lama ikut dibuang: setelah pemilik akun memasang faktor
  // baru, kode dari set lama tidak boleh masih bisa mematikan faktor itu.
  await db.from("staff_recovery_codes").delete().eq("staff_id", t.id);
  await db.rpc("revoke_auth_sessions", { p_user: t.auth_user_id });
  if (t.email) await clearGuard("totp", t.email);
  await audit(actor, "staff.mfa_reset", "staff_accounts", t.id);
  return { ok: Date.now(), message: "2FA direset. Saat login berikutnya, pemilik akun menyambungkan authenticator baru." };
}

// PIN ganti pengguna di perangkat kasir. Dibuat bersama pemilik akun.
export async function setSwitchPin(_: TeamState, form: FormData): Promise<TeamState> {
  const actor = await requireStaff();
  const t = await loadTarget(String(form.get("id") ?? ""));
  if (!t || !canManage(actor, t)) return { error: "Akun tidak ditemukan." };
  if (t.role === "superadmin") return { error: "Superadmin tidak memakai perangkat kasir." };
  const pin = String(form.get("pin") ?? "");
  const problem = pinProblem(pin, String(form.get("pin2") ?? ""));
  if (problem) return { error: problem };
  await adminClient().from("staff_accounts").update({ switch_pin_hash: hashStaffPin(pin) }).eq("id", t.id);
  await clearGuard("staff", `pin:${t.id}`);
  await audit(actor, "staff.pin_set", "staff_accounts", t.id);
  return { ok: Date.now(), message: "PIN kasir tersimpan." };
}

// Membuka kunci login (setelah 5 password / PIN salah).
export async function unlockStaff(_: TeamState, form: FormData): Promise<TeamState> {
  const actor = await requireStaff();
  const t = await loadTarget(String(form.get("id") ?? ""));
  if (!t || !canManage(actor, t)) return { error: "Akun tidak ditemukan." };
  if (t.email) await clearGuard("staff", t.email);
  if (t.email) await clearGuard("totp", t.email);
  await clearGuard("staff", `pin:${t.id}`);
  await audit(actor, "staff.unlock", "staff_accounts", t.id);
  return { ok: Date.now(), message: "Kunci login dibuka." };
}

// Hapus permanen hanya untuk akun yang belum punya jejak aktivitas. Akun lama
// hampir selalu ditolak database; untuk mereka, nonaktifkan saja.
export async function deleteStaff(_: TeamState, form: FormData): Promise<TeamState> {
  const actor = await requireStaff(["superadmin"]);
  const t = await loadTarget(String(form.get("id") ?? ""));
  if (!t) return { error: "Akun tidak ditemukan." };
  if (t.id === actor.id) return { error: "Tidak bisa menghapus akun sendiri." };
  if (String(form.get("confirm") ?? "").trim().toUpperCase() !== "HAPUS") {
    return { error: "Ketik HAPUS untuk mengonfirmasi penghapusan permanen." };
  }
  if (t.role === "superadmin") {
    const { count } = await adminClient().from("staff_accounts")
      .select("id", { count: "exact", head: true })
      .eq("role", "superadmin").eq("status", "active").neq("id", t.id);
    if (!count) return { error: "Ini superadmin aktif terakhir. Tambah superadmin lain dulu sebelum menghapus akun ini." };
  }

  const db = adminClient();
  const { data: authId, error } = await db.rpc("purge_staff", { p_id: t.id });
  const msg = purgeError(error, "Akun belum bisa dihapus. Coba lagi.");
  if (msg) return { error: msg };

  if (authId) {
    const { error: authError } = await db.auth.admin.deleteUser(authId as string);
    if (authError) console.error("hapus auth user staf gagal", authError);
  }
  await audit(actor, "staff.purge", "staff_accounts", t.id, { name: t.name, role: t.role, email: t.email });
  revalidatePath("/admin/tim");
  redirect("/admin/tim");
}
