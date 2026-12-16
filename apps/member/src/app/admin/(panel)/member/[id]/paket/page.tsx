import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { addDays, wibToday } from "@/lib/dates";
import { outletLabel } from "@/lib/outlet-match";
import { canViewMember } from "@/lib/member-access";
import { requireStaff } from "@/lib/staff";
import { adminClient } from "@/lib/supabase/admin";
import { AssignForm, type AssignOption } from "./assign-form";

export const metadata: Metadata = { title: "Assign paket · Admin Samsara", robots: { index: false } };
export const instant = false;

type PkgRow = {
  id: string; name: string;
  package_versions: { price_idr: number; duration_days: number | null; outlet_ids: string[]; description: string | null } | null;
};

export default async function AssignPage({ params }: PageProps<"/admin/member/[id]/paket">) {
  const staff = await requireStaff();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();

  const db = adminClient();
  const [{ data: member }, { data: pkgs }, { data: running }, { data: outlets }] = await Promise.all([
    db.from("members").select("id, name, invited_outlet_id, account_status").eq("id", id).maybeSingle(),
    db.from("packages").select("id, name, package_versions!packages_current_version_fk(price_idr, duration_days, outlet_ids, description)").eq("status", "active").order("name"),
    db.from("assignments").select("package_id, end_date").eq("member_id", id).in("status", ["active", "scheduled"]),
    db.from("outlets").select("id, name, city, status").order("name"),
  ]);
  if (!member || !canViewMember(staff)) notFound();

  const allOutlets = (outlets ?? []) as { id: string; name: string; city: string | null; status: string }[];
  const outletName = new Map(allOutlets.map((o) => [o.id, outletLabel(o)]));
  const today = wibToday();
  const options: AssignOption[] = ((pkgs ?? []) as unknown as PkgRow[])
    .filter((p) => p.package_versions && (staff.role === "superadmin" || p.package_versions.outlet_ids.includes(staff.outlet_id!)))
    .map((p) => {
      const v = p.package_versions!;
      const mine = (running ?? []).filter((r) => r.package_id === p.id);
      // Perpanjangan dimulai sehari setelah paket yang sama berakhir.
      const unlimited = mine.some((r) => r.end_date === null);
      const lastEnd = mine.map((r) => r.end_date as string).sort().at(-1);
      const start = lastEnd && addDays(lastEnd, 1) > today ? addDays(lastEnd, 1) : today;
      return {
        id: p.id, name: p.name, description: v.description, price: v.price_idr, duration: v.duration_days,
        outletIds: v.outlet_ids, outletNames: v.outlet_ids.map((oid) => outletName.get(oid) ?? "?"),
        suggestedStart: start, renewal: mine.length > 0, blocked: unlimited,
      };
    });

  return (
    <div className="flex max-w-4xl flex-col gap-8">
      <header className="flex flex-col gap-3">
        <Link href={`/admin/member/${id}`} className="text-link self-start !min-h-0">← {member.name}</Link>
        <p className="label label-accent">Assign paket</p>
        <h1 className="page-title">{member.name}</h1>
      </header>
      {member.account_status !== "active" ? (
        <p className="alert">Akun member ini diblokir. Aktifkan dulu sebelum meng-assign paket.</p>
      ) : options.length === 0 ? (
        <p className="border border-dashed border-outline-variant p-6 text-on-surface-variant">
          Belum ada paket aktif yang mencakup outlet ini. Minta superadmin menambah cakupan outlet di halaman Paket.
        </p>
      ) : (
        <AssignForm
          memberId={id} today={today} options={options}
          outlets={staff.role === "superadmin"
            ? allOutlets.filter((o) => o.status !== "inactive").map(({ id: oid, name, city }) => ({ id: oid, name, city }))
            : null}
          defaultOutlet={staff.role === "superadmin" ? member.invited_outlet_id : staff.outlet_id!}
          memberOutletId={member.invited_outlet_id}
        />
      )}
    </div>
  );
}
