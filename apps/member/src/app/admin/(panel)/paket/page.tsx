import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { durationLabel, rupiah } from "@/lib/packages";
import { outletLabel } from "@/lib/outlet-match";
import { manageableOutlets } from "@/lib/outlets";
import { requireStaff } from "@/lib/staff";
import { adminClient } from "@/lib/supabase/admin";
import { ExportLink } from "@/components/export-link";
import { Icon } from "../admin-icons";
import { OutletPicker } from "../outlet-picker";

export const metadata: Metadata = { title: "Paket · Admin Samsara", robots: { index: false } };
export const instant = false;

type Row = {
  id: string; name: string; status: "draft" | "active" | "archived"; current_version_id: string | null;
  package_outlets: { outlet_id: string; outlets: { name: string; city: string | null } }[];
  package_versions: { id: string; version_no: number; price_idr: number; duration_days: number | null; published_at: string | null }[];
};

const STATUS: Record<Row["status"], string> = { draft: "Draft", active: "Aktif", archived: "Arsip" };
const TONE: Record<Row["status"], string> = { draft: "bg-amber-50 text-amber-900", active: "bg-emerald-50 text-emerald-800", archived: "bg-stone-100 text-stone-600" };
const FILTERS = [["", "Semua"], ["active", "Aktif"], ["draft", "Draft"], ["archived", "Arsip"]] as const;

export default async function PaketListPage({ searchParams }: PageProps<"/admin/paket">) {
  const staff = await requireStaff(["superadmin"]);
  const sp = await searchParams;
  const isSuper = staff.role === "superadmin";
  const db = adminClient();
  const { data, error } = await db.from("packages")
    .select("id, name, status, current_version_id, package_outlets(outlet_id, outlets(name, city)), package_versions!package_versions_package_id_fkey(id, version_no, price_idr, duration_days, published_at)")
    .order("status").order("name");
  if (error) console.error("daftar paket gagal", error);
  let all = (data ?? []) as unknown as Row[];
  // Admin outlet: hanya paket aktif yang berlaku di outletnya.
  if (!isSuper) all = all.filter((r) => r.status === "active" && r.package_outlets.some((o) => o.outlet_id === staff.outlet_id));

  const outlets = isSuper ? (await manageableOutlets(staff)).map((o) => ({ id: o.id, name: o.name })) : [];
  const outletId = isSuper ? outlets.find((o) => o.id === sp.outlet)?.id : undefined;
  const status = FILTERS.find(([v]) => v && v === sp.status)?.[0] ?? "";
  const q = (typeof sp.q === "string" ? sp.q : "").trim().slice(0, 60).toLowerCase();

  const scoped = outletId ? all.filter((r) => r.package_outlets.some((o) => o.outlet_id === outletId)) : all;
  const count = (v: string) => scoped.filter((r) => !v || r.status === v).length;
  const rows = scoped.filter((r) => (!status || r.status === status) && (!q || r.name.toLowerCase().includes(q)));
  const href = (v: string) => {
    const p = new URLSearchParams();
    if (v) p.set("status", v);
    if (outletId) p.set("outlet", outletId);
    if (q) p.set("q", q);
    const qs = p.toString();
    return qs ? `/admin/paket?${qs}` : "/admin/paket";
  };

  return (
    <div className="flex flex-col gap-7">
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
        <div className="flex min-w-0 flex-col gap-2">
          <p className="label label-accent">{isSuper ? "Semua outlet" : staff.outlets?.name}</p>
          <h1 className="page-title">Paket</h1>
          <p className="lead max-w-2xl">Paket dirakit dari blok diskon, privilege, dan kuota klaim member. Kolom “Berlaku di” menentukan outlet yang bisa meng-assign paket.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <ExportLink name="paket" button label="Ekspor CSV" icon={<Icon name="unduh" size={18} />} />
          {isSuper && <Link href="/admin/paket/baru" className="btn btn-dark !w-auto px-6">+ Paket baru</Link>}
        </div>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Filter status" className="flex flex-wrap gap-2">
          {FILTERS.filter(([v]) => isSuper || v === "" || v === "active").map(([v, label]) => (
            <Link key={v} href={href(v)} aria-current={status === v ? "page" : undefined}
              className="label min-h-10 inline-flex items-center border border-outline-variant px-4 aria-[current=page]:border-primary aria-[current=page]:bg-primary aria-[current=page]:text-white">
              {label} ({count(v)})
            </Link>
          ))}
        </nav>
        <div className="flex flex-wrap items-center gap-3">
          <form action="/admin/paket" role="search" className="relative">
            {status && <input type="hidden" name="status" value={status} />}
            {outletId && <input type="hidden" name="outlet" value={outletId} />}
            <label className="sr-only" htmlFor="paket-q">Cari paket</label>
            <input id="paket-q" name="q" type="search" defaultValue={q} placeholder="Cari paket…" maxLength={60} className="admin-chip w-[220px] cursor-text" />
          </form>
          {isSuper && outlets.length > 1 && (
            <Suspense fallback={<span className="admin-chip">Semua outlet</span>}><OutletPicker outlets={outlets} value={outletId ?? ""} /></Suspense>
          )}
        </div>
      </div>

      {rows.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-outline-variant p-6 text-on-surface-variant">{all.length ? "Tidak ada paket yang cocok dengan filter." : "Belum ada paket."}</p>
      ) : (
        <section className="card relative overflow-x-auto p-2 md:p-3" aria-label="Daftar paket">
          <table className="dash-table w-full min-w-[760px] text-left">
            <thead><tr><th>Nama paket</th><th>Versi</th><th>Status</th><th>Harga &amp; durasi</th><th>Berlaku di</th><th className="text-right">Aksi</th></tr></thead>
            <tbody>
              {rows.map((r) => {
                const cur = r.package_versions.find((v) => v.id === r.current_version_id) ?? r.package_versions.find((v) => !v.published_at);
                const hasDraft = r.current_version_id && r.package_versions.some((v) => !v.published_at);
                const to = r.status === "draft" ? `/admin/paket/${r.id}/ubah` : `/admin/paket/${r.id}`;
                return (
                  <tr key={r.id}>
                    <td className="text-[16px] font-bold uppercase"><Link href={to} className="hover:underline">{r.name}</Link></td>
                    <td className="tabular-nums">{cur ? `v${cur.version_no}` : "—"}</td>
                    <td>
                      <span className="flex flex-wrap gap-1.5">
                        <span className={`inline-flex rounded-full px-2.5 py-1 text-[12px] font-semibold ${TONE[r.status]}`}>{STATUS[r.status]}</span>
                        {hasDraft && isSuper && <span className="inline-flex rounded-full bg-amber-50 px-2.5 py-1 text-[12px] font-semibold text-amber-900">Ada draft</span>}
                      </span>
                    </td>
                    <td className="text-on-surface-variant">{cur ? `${rupiah(cur.price_idr)} · ${durationLabel(cur.duration_days)}` : "—"}</td>
                    <td>
                      {r.package_outlets.length === 0 ? (
                        <span className="inline-flex rounded-full bg-amber-50 px-2.5 py-1 text-[12px] font-semibold text-amber-900">Belum dipilih</span>
                      ) : (
                        <span className="flex flex-wrap items-center gap-1.5">
                          {r.package_outlets.map((o) => (
                            <span key={o.outlet_id} className="inline-flex rounded-full bg-surface-container px-2.5 py-1 text-[12px] font-semibold">{outletLabel(o.outlets)}</span>
                          ))}
                        </span>
                      )}
                    </td>
                    <td className="text-right"><Link href={to} className="inline-flex items-center gap-1.5 font-semibold text-terracotta-text hover:underline">{isSuper ? "Edit" : "Lihat"}<Icon name="panah" size={16} /></Link></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
