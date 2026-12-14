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
  const staff = await requireStaff();
  const outlets = (await manageableOutlets(staff)).filter((o) => o.status === "active");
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

      {outlets.length > 1 && (
        <nav aria-label="Pilih outlet" className="flex flex-wrap gap-2">
          {outlets.map((o) => (
            <Link key={o.id} href={`/admin/scan?outlet=${o.id}`} aria-current={o.id === outlet.id ? "page" : undefined}
              className="label border border-outline-variant px-4 py-2.5 aria-[current=page]:border-primary aria-[current=page]:bg-primary aria-[current=page]:text-white">
              {o.name}
            </Link>
          ))}
        </nav>
      )}

      <Scanner key={outlet.id} outletId={outlet.id} outletName={outlet.name}
        api={{ lookupQr, lookupCode, claim, visit, startPairing: startPairing.bind(null, outlet.id), pollPairing, stopPairing }} />
    </div>
  );
}
