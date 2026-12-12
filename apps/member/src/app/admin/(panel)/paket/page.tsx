import type { Metadata } from "next";
import Link from "next/link";
import { durationLabel, rupiah } from "@/lib/packages";
import { requireStaff } from "@/lib/staff";
import { adminClient } from "@/lib/supabase/admin";
import { ExportLink } from "@/components/export-link";

export const metadata: Metadata = { title: "Paket · Admin Samsara", robots: { index: false } };
export const instant = false;

type Row = {
  id: string; name: string; status: "draft" | "active" | "archived"; current_version_id: string | null;
  package_outlets: { outlet_id: string; outlets: { name: string } }[];
  package_versions: { id: string; version_no: number; price_idr: number; duration_days: number | null; published_at: string | null }[];
};

const STATUS: Record<Row["status"], string> = { draft: "Draft", active: "Aktif", archived: "Arsip" };

export default async function PaketListPage() {
  const staff = await requireStaff();
  const { data, error } = await adminClient().from("packages")
    .select("id, name, status, current_version_id, package_outlets(outlet_id, outlets(name)), package_versions!package_versions_package_id_fkey(id, version_no, price_idr, duration_days, published_at)")
    .order("status").order("name");
  if (error) console.error("daftar paket gagal", error);
  let rows = (data ?? []) as unknown as Row[];
  // Admin outlet: hanya paket aktif yang berlaku di outletnya.
  if (staff.role !== "superadmin") {
    rows = rows.filter((r) => r.status === "active" && r.package_outlets.some((o) => o.outlet_id === staff.outlet_id));
  }

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
        <div className="flex flex-col gap-3">
          <p className="label label-accent">{staff.role === "superadmin" ? "Semua outlet" : staff.outlets?.name}</p>
          <h1 className="page-title">Paket</h1>
          <ExportLink name="paket" />
          <p className="lead max-w-2xl">Paket dirakit dari blok diskon, privilege, dan kuota klaim. Mengubah paket membuat versi baru; member lama tetap memakai versi saat di-assign.</p>
        </div>
        {staff.role === "superadmin" && <Link href="/admin/paket/baru" className="btn btn-dark md:w-auto md:px-8">Paket baru</Link>}
      </header>

      {rows.length === 0 ? (
        <p className="border border-dashed border-outline-variant p-6 text-on-surface-variant">Belum ada paket.</p>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {rows.map((r) => {
            const cur = r.package_versions.find((v) => v.id === r.current_version_id) ?? r.package_versions.find((v) => !v.published_at);
            const hasDraft = r.current_version_id && r.package_versions.some((v) => !v.published_at);
            const href = r.status === "draft" ? `/admin/paket/${r.id}/ubah` : `/admin/paket/${r.id}`;
            return (
              <li key={r.id}>
                <Link href={href} className={`flex h-full flex-col gap-3 border bg-white p-5 hover:border-primary ${r.status === "archived" ? "border-dashed border-outline-variant opacity-70" : "border-outline-variant"}`}>
                  <span className="flex items-baseline justify-between gap-3">
                    <span className={`label ${r.status === "active" ? "label-accent" : ""}`}>{STATUS[r.status]}{cur ? ` · v${cur.version_no}` : ""}</span>
                    {hasDraft && staff.role === "superadmin" && <span className="label">Ada draft</span>}
                  </span>
                  <b className="text-[22px] font-extrabold uppercase leading-none">{r.name}</b>
                  {cur && <span className="font-mono text-[13px]">{rupiah(cur.price_idr)} · {durationLabel(cur.duration_days)}</span>}
                  <span className="mt-auto text-sm text-on-surface-variant">{r.package_outlets.map((o) => o.outlets.name).join(", ") || "Outlet belum dipilih"}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
