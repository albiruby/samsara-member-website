import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { adminClient } from "@/lib/supabase/admin";
import { sessionClient } from "@/lib/supabase/server";

export type StaffRole = "superadmin" | "admin" | "staff";

export type Staff = {
  id: string;
  name: string;
  email: string | null;
  role: StaffRole;
  outlet_id: string | null;
  mfa_required: boolean;
  outlets: { name: string; city: string | null } | null;
};

export const ROLE_LABEL: Record<StaffRole, string> = {
  superadmin: "Superadmin",
  admin: "Admin outlet",
  staff: "Staff",
};

// Akun tim yang sedang login (atau null). Satu kali per request.
export const currentStaff = cache(async () => {
  const supabase = await sessionClient();
  const { data } = await supabase.auth.getUser();
  const user = data.user;
  if (!user || user.app_metadata?.kind !== "staff") return { supabase, staff: null };

  const { data: staff } = await adminClient()
    .from("staff_accounts")
    .select("id, name, email, role, outlet_id, mfa_required, outlets(name, city)")
    .eq("auth_user_id", user.id)
    .eq("status", "active")
    .maybeSingle();
  return { supabase, staff: (staff as unknown as Staff) ?? null };
});

// Penjaga setiap halaman dan server action /admin.
// - belum login / bukan akun tim -> /admin/masuk
// - superadmin tanpa 2FA terverifikasi di sesi ini -> /admin/2fa
// - peran tidak diizinkan -> /admin
export async function requireStaff(roles: StaffRole[] = ["superadmin", "admin"]): Promise<Staff> {
  const { supabase, staff } = await currentStaff();
  if (!staff) redirect("/admin/masuk");
  if (staff.mfa_required) {
    const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (data?.currentLevel !== "aal2") redirect("/admin/2fa");
  }
  if (!roles.includes(staff.role)) redirect("/admin");
  return staff;
}

// Admin outlet hanya boleh mengelola member outletnya sendiri.
export function canManageOutlet(staff: Staff, outletId: string) {
  return staff.role === "superadmin" || staff.outlet_id === outletId;
}

export async function audit(
  actor: Staff,
  action: string,
  entity: string,
  entityId: string | null,
  after: Record<string, unknown> | null = null,
) {
  await adminClient().from("audit_logs").insert({
    actor_id: actor.id, action, entity, entity_id: entityId, after_data: after,
  });
}
