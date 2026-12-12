import type { Metadata } from "next";
import Link from "next/link";
import { outletLabel } from "@/lib/outlets";
import { ROLE_LABEL, requireStaff, type StaffRole } from "@/lib/staff";
import { adminClient } from "@/lib/supabase/admin";
import { NewStaffForm } from "./new-staff-form";
import { ExportLink } from "@/components/export-link";

export const metadata: Metadata = { title: "Tim · Admin Samsara", robots: { index: false } };
export const instant = false;

type Row = {
  id: string; name: string; role: StaffRole; email: string | null; status: string; auth_user_id: string | null;
  switch_pin_hash: string | null; outlet_id: string | null; outlets: { name: string; city: string | null } | null;
};

const ORDER: StaffRole[] = ["superadmin", "admin", "staff"];

export default async function TimPage() {
  await requireStaff(["superadmin"]);
  const db = adminClient();
  const [{ data }, { data: outlets }] = await Promise.all([
    db.from("staff_accounts").select("id, name, role, email, status, auth_user_id, switch_pin_hash, outlet_id, outlets(name, city)").order("name"),
    db.from("outlets").select("id, name, city").neq("status", "inactive").order("name"),
  ]);
  const rows = (data ?? []) as unknown as Row[];
  const groups = new Map<string, Row[]>();
  for (const r of [...rows].sort((a, b) => ORDER.indexOf(a.role) - ORDER.indexOf(b.role))) {
    const key = r.outlets ? outletLabel(r.outlets) : "Semua outlet";
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }

  return (
    <div className="flex flex-col gap-12">
      <header className="flex flex-col gap-2">
        <p className="label label-accent">{rows.filter((r) => r.status === "active").length} akun aktif</p>
        <h1 className="page-title">Tim</h1>
          <ExportLink name="tim" />
        <p className="lead max-w-2xl">Satu akun per orang, supaya setiap klaim dan perubahan tercatat atas nama yang melakukannya.</p>
      </header>

      <div className="grid gap-12 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <section className="flex flex-col gap-8" aria-label="Daftar akun">
          {[...groups].map(([outlet, list]) => (
            <div key={outlet} className="flex flex-col gap-2">
              <h2 className="label label-accent">{outlet}</h2>
              <ul className="lined">
                {list.map((r) => (
                  <li key={r.id}>
                    <Link href={`/admin/tim/${r.id}`} className="grid grid-cols-[1fr_auto] items-baseline gap-4 py-3 hover:bg-surface-low">
                      <span className={r.status === "active" ? "" : "text-on-surface-variant line-through"}>
                        <b className="font-semibold">{r.name}</b>
                        <span className="block text-sm text-on-surface-variant">
                          {r.email ?? (r.switch_pin_hash ? "Masuk di perangkat kasir" : "Belum punya PIN kasir")}
                        </span>
                      </span>
                      <span className="label text-right">
                        {ROLE_LABEL[r.role]}
                        {r.status !== "active" ? " · nonaktif" : r.role !== "staff" && !r.auth_user_id ? " · belum aktivasi" : ""}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>

        <section className="flex flex-col gap-4" aria-labelledby="baru">
          <h2 id="baru" className="section-title">Tambah akun</h2>
          <NewStaffForm outlets={(outlets ?? []).map((o) => ({ id: o.id, label: outletLabel(o) }))} />
        </section>
      </div>
    </div>
  );
}
