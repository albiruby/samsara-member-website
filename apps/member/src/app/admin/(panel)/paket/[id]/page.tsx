import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { outletLabel } from "@/lib/outlet-match";
import { durationLabel, rupiah } from "@/lib/packages";
import { requireStaff } from "@/lib/staff";
import { adminClient } from "@/lib/supabase/admin";
import { deletePackage, duplicatePackage, openDraft, setArchived } from "../actions";
import { loadVersion, lookups, toPreview } from "../data";
import { PackagePreview } from "../package-preview";

export const metadata: Metadata = { title: "Detail paket · Admin Samsara", robots: { index: false } };
export const instant = false;

const fmt = (d: string) => new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" }).format(new Date(d));

export default async function PaketDetailPage({ params, searchParams }: PageProps<"/admin/paket/[id]">) {
  const staff = await requireStaff(["superadmin"]);
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const justPublished = (await searchParams).terbit === "1";

  const db = adminClient();
  const { data: pkg } = await db.from("packages")
    .select("id, name, status, current_version_id, package_outlets(outlet_id), package_versions!package_versions_package_id_fkey(id, version_no, published_at, staff_accounts!package_versions_published_by_fkey(name))")
    .eq("id", id).maybeSingle();
  if (!pkg) notFound();
  if (!pkg.current_version_id) {
    if (staff.role === "superadmin") redirect(`/admin/paket/${id}/ubah`);
    notFound();
  }
  // Admin outlet hanya melihat paket yang berlaku di outletnya.
  if (staff.role !== "superadmin" && !pkg.package_outlets.some((o) => o.outlet_id === staff.outlet_id)) notFound();

  const [v, l, { count: activeCount }] = await Promise.all([
    loadVersion(pkg.current_version_id),
    lookups(),
    db.from("assignments").select("id", { count: "exact", head: true }).eq("package_id", id).in("status", ["active", "scheduled"]),
  ]);
  if (!v) notFound();
  const versions = (pkg.package_versions as unknown as { id: string; version_no: number; published_at: string | null; staff_accounts: { name: string } | null }[])
    .sort((a, b) => b.version_no - a.version_no);
  const draft = versions.find((x) => !x.published_at);
  const archived = pkg.status === "archived";

  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)] lg:gap-16">
      <div className="flex flex-col gap-8">
        <Link href="/admin/paket" className="text-link self-start !min-h-0">← Semua paket</Link>
        <header className="flex flex-col gap-2">
          <p className={`label ${archived ? "" : "label-accent"}`}>{archived ? "Diarsipkan" : "Aktif"} · versi {v.version_no}</p>
          <h1 className="page-title">{pkg.name}</h1>
        </header>
        {justPublished && <p role="status" className="border-l-2 border-[#2f5a34] bg-white px-4 py-3 text-sm font-semibold">Paket diterbitkan. Admin outlet sudah bisa meng-assign versi ini.</p>}

        <dl className="card lined px-5 text-[15px]">
          {[
            ["Harga", rupiah(v.price_idr)],
            ["Masa berlaku", durationLabel(v.duration_days)],
            ["Berlaku di", v.outlet_ids.length
              ? v.outlet_ids.map((oid) => {
                  const o = l.outlets.find((x) => x.id === oid);
                  return o ? outletLabel(o) : "?";
                }).join(", ")
              : "Belum dipilih"],
            ["Member aktif", `${activeCount ?? 0} assignment aktif/terjadwal`],
          ].map(([k, val]) => (
            <div key={k} className="grid grid-cols-[130px_1fr] gap-4 py-3"><dt className="label pt-0.5">{k}</dt><dd>{val}</dd></div>
          ))}
        </dl>
        <p className="-mt-4 text-sm text-on-surface-variant">
          {v.outlet_ids.length
            ? "Paket ini hanya bisa di-assign dan dipakai di outlet tersebut."
            : "Paket ini belum punya outlet tujuan, jadi belum bisa di-assign ke member."}
          {staff.role === "superadmin" && v.outlet_ids.length > 0 && " Ubah cakupan outlet lewat tombol Ubah paket."}
        </p>

        {staff.role === "superadmin" && (
          <div className="flex flex-col gap-3 sm:flex-row">
            <form action={openDraft} className="sm:flex-1">
              <input type="hidden" name="id" value={pkg.id} />
              <button className="btn btn-dark">{draft ? `Lanjutkan draft versi ${draft.version_no}` : "Ubah paket"}</button>
            </form>
            <form action={setArchived} className="sm:flex-1">
              <input type="hidden" name="id" value={pkg.id} />
              <input type="hidden" name="archive" value={archived ? "0" : "1"} />
              <button className="btn btn-outline">{archived ? "Aktifkan lagi" : "Arsipkan"}</button>
            </form>
          </div>
        )}
        {staff.role === "superadmin" && (
          <form action={duplicatePackage} className="-mt-4 flex flex-wrap items-baseline gap-x-4 gap-y-1">
            <input type="hidden" name="id" value={pkg.id} />
            <button className="text-link">Duplikat paket</button>
            <span className="text-sm text-on-surface-variant">Salinan jadi draft baru. Pemegang paket ini tidak ikut.</span>
          </form>
        )}
        {staff.role === "superadmin" && !archived && (
          <p className="-mt-4 text-sm text-on-surface-variant">Arsip: paket tidak bisa di-assign lagi, tetapi member yang sudah punya tetap bisa memakainya.</p>
        )}

        <section className="card flex flex-col gap-3 p-5 md:p-6" aria-labelledby="riwayat">
          <h2 id="riwayat" className="section-title">Riwayat versi</h2>
          <ul className="lined text-[15px]">
            {versions.map((x) => (
              <li key={x.id} className="grid grid-cols-[90px_1fr] gap-4 py-3">
                <span className="label pt-0.5">Versi {x.version_no}</span>
                <span>{x.published_at ? `Terbit ${fmt(x.published_at)}${x.staff_accounts ? " · " + x.staff_accounts.name : ""}` : "Draft, belum terbit"}{x.id === pkg.current_version_id ? " · berjalan" : ""}</span>
              </li>
            ))}
          </ul>
        </section>

        {staff.role === "superadmin" && (
          <section className="card flex flex-col gap-3 p-5 md:p-6" aria-labelledby="hapus-paket">
            <h2 id="hapus-paket" className="section-title text-error">Hapus paket permanen</h2>
            <p className="text-[15px] text-on-surface-variant">
              Hanya paket yang belum pernah di-assign dan belum punya riwayat pemakaian yang bisa dihapus.
              Paket yang sudah dipakai member tetap diarsipkan supaya riwayat pembayaran dan klaim tidak berubah.
            </p>
            <ActionForm action={deletePackage} submit="Hapus permanen" pendingLabel="Menghapus..." variant="outline"
              confirm={`Hapus ${pkg.name} permanen? Tindakan ini tidak bisa dibatalkan.`}>
              <input type="hidden" name="id" value={pkg.id} />
              <label className="field"><span className="label">Ketik HAPUS untuk konfirmasi</span>
                <input name="confirm" className="field-input" autoComplete="off" maxLength={10} /></label>
            </ActionForm>
          </section>
        )}
      </div>
      <div className="flex flex-col gap-3 lg:sticky lg:top-6 lg:self-start">
        <p className="label">Dilihat member</p>
        <PackagePreview p={toPreview(pkg.name, v, l)} />
      </div>
    </div>
  );
}
