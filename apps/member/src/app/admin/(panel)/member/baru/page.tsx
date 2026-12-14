import type { Metadata } from "next";
import { requireStaff } from "@/lib/staff";
import { adminClient } from "@/lib/supabase/admin";
import { InviteForm } from "./invite-form";

export const metadata: Metadata = { title: "Undang member · Admin Samsara", robots: { index: false } };
export const instant = false;

export default async function UndangMemberPage() {
  const staff = await requireStaff();
  // Outlet "segera buka" boleh dipakai untuk undangan; hanya yang nonaktif yang disembunyikan.
  const { data } = await adminClient().from("outlets").select("id, code, name, city, status").neq("status", "inactive").order("name");
  const outlets = (data ?? []) as { id: string; code: string; name: string; city: string | null; status: string }[];
  const fixed = staff.role === "superadmin" ? null : outlets.find((o) => o.id === staff.outlet_id) ?? null;

  return (
    <div className="flex max-w-3xl flex-col gap-8">
      <header className="flex flex-col gap-3">
        <p className="label label-accent">Member</p>
        <h1 className="page-title">Undang member</h1>
        <p className="lead">Membership hanya lewat undangan. Isi data tamu, lalu tunjukkan QR atau salin link undangannya.</p>
      </header>
      <div className="card p-5 md:p-6">
        <InviteForm outlets={outlets} fixedOutlet={fixed} canChoose={staff.role === "superadmin"} />
      </div>
    </div>
  );
}
