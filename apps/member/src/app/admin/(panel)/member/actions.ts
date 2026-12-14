"use server";

import { issueInvite, type Invite } from "@/lib/invites";
import { matchOutlet, outletLabel } from "@/lib/outlet-match";
import { normalizePhone, formatPhone } from "@/lib/phone";
import { canManageOutlet, requireStaff } from "@/lib/staff";
import { adminClient } from "@/lib/supabase/admin";

export type InviteFormState = {
  error?: string;
  invite?: Invite;
  values?: { name: string; phone: string; outlet: string };
};

// Undang member baru: buat data member + link undangan 7 hari.
export async function inviteMember(_: InviteFormState, form: FormData): Promise<InviteFormState> {
  const staff = await requireStaff();
  const name = String(form.get("name") ?? "").trim().replace(/\s+/g, " ");
  const rawPhone = String(form.get("phone") ?? "");
  const typedOutlet = staff.role === "superadmin" ? String(form.get("outlet") ?? "").trim().replace(/\s+/g, " ") : "";
  const values = { name, phone: rawPhone, outlet: staff.role === "superadmin" ? typedOutlet : staff.outlet_id ?? "" };

  if (name.length < 2 || name.length > 80) return { error: "Isi nama lengkap member (2–80 huruf).", values };
  const phone = normalizePhone(rawPhone);
  if (!phone) return { error: "Nomor HP tidak valid. Contoh: 0812 3456 7890.", values };

  const db = adminClient();
  let outlet: { id: string } | null = null;
  if (staff.role === "superadmin") {
    if (typedOutlet.length < 2 || typedOutlet.length > 80) return { error: "Isi nama outlet yang mengundang.", values };
    const { data: rows } = await db.from("outlets").select("id, code, name, city").neq("status", "inactive").order("name");
    const found = matchOutlet((rows ?? []) as { id: string; code: string | null; name: string; city: string | null }[], typedOutlet);
    if (found === "ambiguous") {
      return { error: "Ada beberapa outlet dengan nama itu. Tulis nama dan kotanya, mis. Samsara · Bogor.", values };
    }
    if (!found) {
      const labels = (rows ?? []).map((o) => outletLabel(o));
      return {
        error: `Outlet “${typedOutlet}” tidak dikenal. Ketik salah satu: ${labels.join(", ") || "belum ada outlet aktif"}.`,
        values,
      };
    }
    outlet = found;
  } else {
    const { data: row } = await db.from("outlets").select("id")
      .eq("id", staff.outlet_id ?? "").neq("status", "inactive").maybeSingle();
    outlet = row;
  }
  if (!outlet || !canManageOutlet(staff, outlet.id)) return { error: "Outlet tidak aktif atau tidak boleh dipakai akun ini.", values };

  const { data: existing } = await db.from("members").select("id, activated_at").eq("phone", phone).maybeSingle();
  if (existing) {
    return {
      error: existing.activated_at
        ? `Nomor ${formatPhone(phone)} sudah terdaftar sebagai member aktif.`
        : `Nomor ${formatPhone(phone)} sudah pernah diundang. Buat undangan baru dari halaman member.`,
      values,
    };
  }

  const { data: member, error } = await db.from("members")
    .insert({ name, phone, invited_by: staff.id, invited_outlet_id: outlet.id })
    .select("id, name, phone").single();
  if (error || !member) {
    console.error("insert member gagal", error);
    return { error: "Member belum bisa disimpan. Coba lagi.", values };
  }
  return { invite: await issueInvite(staff, { ...member, phone: formatPhone(member.phone) }, false) };
}

// Undangan ulang untuk member yang belum aktivasi (link lama otomatis dicabut).
export async function reissueInvite(_: InviteFormState, form: FormData): Promise<InviteFormState> {
  const staff = await requireStaff();
  const { data: member } = await adminClient().from("members")
    .select("id, name, phone, activated_at, invited_outlet_id")
    .eq("id", String(form.get("memberId") ?? "")).maybeSingle();
  if (!member || !canManageOutlet(staff, member.invited_outlet_id)) return { error: "Member tidak ditemukan." };
  if (member.activated_at) return { error: "Member ini sudah aktif. Untuk lupa PIN, pakai reset PIN." };
  return { invite: await issueInvite(staff, { ...member, phone: formatPhone(member.phone) }, true) };
}
