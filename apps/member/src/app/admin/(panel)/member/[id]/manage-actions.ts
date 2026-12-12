"use server";

import { revalidatePath } from "next/cache";
import type { FormResult } from "@/components/action-form";
import { issuePinReset } from "@/lib/invites";
import { notifyMember } from "@/lib/notify";
import { formatPhone, normalizePhone } from "@/lib/phone";
import { audit, canManageOutlet, requireStaff } from "@/lib/staff";
import { adminClient } from "@/lib/supabase/admin";

type Target = {
  id: string; name: string; phone: string; email: string | null; birth_date: string | null; auth_user_id: string | null;
  account_status: string; invited_outlet_id: string; membership_valid_until: string | null;
};

async function load(id: string): Promise<Target | null> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const { data } = await adminClient().from("members")
    .select("id, name, phone, email, birth_date, auth_user_id, account_status, invited_outlet_id, membership_valid_until")
    .eq("id", id).maybeSingle();
  return (data as Target | null) ?? null;
}

// Admin outlet & superadmin: link reset PIN setelah identitas member dipastikan.
export async function pinResetLink(_: FormResult, form: FormData): Promise<FormResult> {
  const staff = await requireStaff();
  const m = await load(String(form.get("id") ?? ""));
  if (!m || !canManageOutlet(staff, m.invited_outlet_id)) return { error: "Member tidak ditemukan." };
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
  await audit(staff, "member.status", "members", m.id, { status, reason: reason || null });
  revalidatePath(`/admin/member/${m.id}`);
  return { ok: Date.now(), message: status === "blocked" ? "Member diblokir." : "Member aktif lagi." };
}
