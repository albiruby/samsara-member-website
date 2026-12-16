"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { FormResult } from "@/components/action-form";
import { wibToday } from "@/lib/dates";
import { issuePinReset } from "@/lib/invites";
import { notifyMember } from "@/lib/notify";
import { canResetPin } from "@/lib/member-access";
import { formatPhone, normalizePhone } from "@/lib/phone";
import { audit, requireStaff } from "@/lib/staff";
import { adminClient } from "@/lib/supabase/admin";

type Target = {
  id: string; name: string; phone: string; email: string | null; birth_date: string | null; auth_user_id: string | null;
  account_status: string; invited_outlet_id: string; membership_valid_until: string | null; photo_path: string | null;
};

async function load(id: string): Promise<Target | null> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const { data } = await adminClient().from("members")
    .select("id, name, phone, email, birth_date, auth_user_id, account_status, invited_outlet_id, membership_valid_until, photo_path")
    .eq("id", id).maybeSingle();
  return (data as Target | null) ?? null;
}

// Admin outlet pengundang, admin outlet dengan paket aktif member, & superadmin:
// link reset PIN setelah identitas member dipastikan.
export async function pinResetLink(_: FormResult, form: FormData): Promise<FormResult> {
  const staff = await requireStaff();
  const m = await load(String(form.get("id") ?? ""));
  if (!m) return { error: "Member tidak ditemukan." };
  const { data: active } = await adminClient().from("assignments").select("assigned_outlet_id")
    .eq("member_id", m.id).eq("status", "active");
  if (!canResetPin(staff, m.invited_outlet_id, (active ?? []).map((a) => a.assigned_outlet_id))) return { error: "Member tidak ditemukan." };
  if (!m.auth_user_id) return { error: "Member belum aktivasi. Buat undangan baru saja." };
  if (m.account_status !== "active") return { error: "Member diblokir. Aktifkan dulu." };
  if (form.get("verified") !== "on") return { error: "Centang konfirmasi bahwa identitas member sudah dicek." };
  return { ok: Date.now(), link: await issuePinReset(staff, { ...m, phone: formatPhone(m.phone) }) };
}

// Superadmin: ubah data member dan masa berlaku membership.
export async function updateMember(_: FormResult, form: FormData): Promise<FormResult> {
  const staff = await requireStaff(["superadmin"]);
  const m = await load(String(form.get("id") ?? ""));
  if (!m) return { error: "Member tidak ditemukan." };
  const name = String(form.get("name") ?? "").trim().replace(/\s+/g, " ");
  const phone = normalizePhone(String(form.get("phone") ?? ""));
  const email = String(form.get("email") ?? "").trim().toLowerCase() || null;
  const birth = String(form.get("birth") ?? "") || null;
  const until = String(form.get("until") ?? "") || null;
  if (name.length < 2 || name.length > 80) return { error: "Isi nama lengkap (2–80 huruf)." };
  if (!phone) return { error: "Nomor HP tidak valid." };
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { error: "Email tidak valid." };
  if (birth && !/^\d{4}-\d{2}-\d{2}$/.test(birth)) return { error: "Tanggal lahir tidak valid." };
  if (until && !/^\d{4}-\d{2}-\d{2}$/.test(until)) return { error: "Tanggal masa berlaku tidak valid." };
  // Tanggal lampau langsung menghentikan klaim benefit (claim_benefit).
  // Jangan sampai admin melakukannya tanpa sadar.
  if (until && until < wibToday() && form.get("expire_confirm") !== "on") {
    return { error: "Tanggal itu sudah lewat: keanggotaan langsung berakhir. Centang konfirmasi kalau ini memang disengaja." };
  }

  const before = { name: m.name, phone: m.phone, email: m.email, birth_date: m.birth_date, membership_valid_until: m.membership_valid_until };
  const after = { name, phone, email, birth_date: birth, membership_valid_until: until };
  const { error } = await adminClient().from("members").update(after).eq("id", m.id);
  if (error) return { error: error.code === "23505" ? "Nomor HP itu sudah dipakai member lain." : "Perubahan belum tersimpan." };
  await adminClient().from("audit_logs").insert({
    actor_id: staff.id, action: "member.update", entity: "members", entity_id: m.id, before_data: before, after_data: after,
  });
  if (phone !== m.phone) {
    // Login memakai nomor baru; kunci login nomor lama tidak relevan lagi.
    await notifyMember(m.id, { category: "account", title: "Nomor HP akun kamu diganti", body: "Mulai sekarang masuk dengan nomor HP yang baru. Kalau ini bukan permintaan kamu, hubungi outlet." });
  }
  revalidatePath(`/admin/member/${m.id}`);
  return { ok: Date.now(), message: "Data member tersimpan." };
}

// Superadmin: blokir (tidak bisa login, semua sesi & QR dicabut) atau aktifkan lagi.
export async function setMemberStatus(_: FormResult, form: FormData): Promise<FormResult> {
  const staff = await requireStaff(["superadmin"]);
  const m = await load(String(form.get("id") ?? ""));
  if (!m) return { error: "Member tidak ditemukan." };
  const status = form.get("status") === "blocked" ? "blocked" : "active";
  const reason = String(form.get("reason") ?? "").trim();
  if (status === "blocked" && reason.length < 5) return { error: "Tulis alasan pemblokiran (min. 5 huruf)." };
  const db = adminClient();
  await db.from("members").update({ account_status: status }).eq("id", m.id);
  if (status === "blocked") {
    if (m.auth_user_id) await db.rpc("revoke_auth_sessions", { p_user: m.auth_user_id });
    await db.from("member_devices").update({ revoked_at: new Date().toISOString() }).eq("member_id", m.id).is("revoked_at", null);
    await db.from("member_tokens").update({ revoked_at: new Date().toISOString() }).eq("member_id", m.id).is("used_at", null).is("revoked_at", null);
  }
  await audit(staff, "member.status", "members", m.id, { status, reason: reason || null }, { status: m.account_status });
  revalidatePath(`/admin/member/${m.id}`);
  return { ok: Date.now(), message: status === "blocked" ? "Member diblokir." : "Member aktif lagi." };
}

// Superadmin: hapus permanen data member. Hanya untuk data yang belum punya
// riwayat pembayaran/pemakaian — kalau ada riwayat, blokir saja supaya
// laporan keuangan tidak berubah. Member dengan pembayaran/usage ditolak oleh
// purge_member di database, bukan hanya oleh pemeriksaan di sini.
export async function deleteMember(_: FormResult, form: FormData): Promise<FormResult> {
  const staff = await requireStaff(["superadmin"]);
  const m = await load(String(form.get("id") ?? ""));
  if (!m) return { error: "Member tidak ditemukan." };
  if (String(form.get("confirm") ?? "").trim().toUpperCase() !== "HAPUS") {
    return { error: "Ketik HAPUS untuk mengonfirmasi penghapusan permanen." };
  }

  const db = adminClient();
  const { data: authId, error } = await db.rpc("purge_member", { p_member: m.id });
  if (error) {
    console.error("hapus member gagal", error);
    return { error: "Member ini punya riwayat pembayaran/pemakaian, jadi tidak bisa dihapus. Blokir saja akunnya." };
  }

  if (m.photo_path) await db.storage.from("profile-photos").remove([m.photo_path]);
  if (authId) {
    const { error: authError } = await db.auth.admin.deleteUser(authId as string);
    if (authError) console.error("hapus auth user member gagal", authError);
  }

  // audit_logs tidak punya FK ke members: catatan tetap ada setelah data hilang.
  await audit(staff, "member.purge", "members", m.id, {
    name: m.name, phone: m.phone, email: m.email, account_status: m.account_status,
  });
  revalidatePath("/admin/member");
  redirect("/admin/member?dihapus=1");
}
