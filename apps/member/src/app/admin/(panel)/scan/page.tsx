import type { Metadata } from "next";
import Link from "next/link";
import { manageableOutlets, outletLabel, pickOutlet } from "@/lib/outlets";
import { requireStaff } from "@/lib/staff";
import { claim, lookupCode, lookupQr, visit } from "./actions";
import { pollPairing, startPairing, stopPairing } from "./pairing-actions";
import { Scanner } from "./scanner";

export const metadata: Metadata = { title: "Scan member · Admin Samsara", robots: { index: false } };
export const instant = false;

export default async function ScanPage({ searchParams }: PageProps<"/admin/scan">) {
  const staff = await requireStaff(["superadmin"]);
  // Outlet "Segera buka" ikut tampil di pilihan, tapi belum bisa dipakai untuk scan.
  const all = (await manageableOutlets(staff)).filter((o) => o.status === "active" || o.status === "coming_soon");
  const outlets = all.filter((o) => o.status === "active");
  const outlet = pickOutlet(outlets, (await searchParams).outlet);
  if (!outlet) return <p className="lead">Belum ada outlet aktif.</p>;

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <p className="label label-accent">{outletLabel(outlet)}</p>
          <h1 className="page-title">Scan member</h1>
        </div>
        <Link href={`/admin/klaim?outlet=${outlet.id}`} className="text-link">Log klaim hari ini</Link>
      </header>

      {all.length > 1 && (
        <nav aria-label="Pilih outlet" className="flex flex-wrap gap-2">
          {all.map((o) => o.status === "active" ? (
            <Link key={o.id} href={`/admin/scan?outlet=${o.id}`} aria-current={o.id === outlet.id ? "page" : undefined}
              className="label border border-outline-variant px-4 py-2.5 aria-[current=page]:border-primary aria-[current=page]:bg-primary aria-[current=page]:text-white">
              {o.name}
            </Link>
          ) : (
            <span key={o.id} aria-disabled="true" title="Outlet belum buka, belum bisa dipakai untuk scan"
              className="label inline-flex cursor-not-allowed items-center gap-2 border border-dashed border-outline-variant px-4 py-2.5 text-on-surface-variant opacity-70">
              {o.name}
              <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-900">Segera buka</span>
            </span>
          ))}
        </nav>
      )}

      <Scanner key={outlet.id} outletId={outlet.id} outletName={outlet.name}
        api={{ lookupQr, lookupCode, claim, visit, startPairing: startPairing.bind(null, outlet.id), pollPairing, stopPairing }} />
    </div>
  );
}
