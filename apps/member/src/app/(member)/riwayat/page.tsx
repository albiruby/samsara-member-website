import type { Metadata } from "next";
import Link from "next/link";
import { fmtDate } from "@/lib/dates";
import { STATUS_LABEL, memberHistory, requireMember } from "@/lib/member";
import { usageStats, whenParts, whenShort } from "@/lib/usage-stats";
import { UsageTable } from "./usage-table";

export const metadata: Metadata = { title: "Riwayat · Samsara Membership" };
export const instant = false;

const LIMIT = 200;

export default async function RiwayatPage({ searchParams }: PageProps<"/riwayat">) {
  const member = await requireMember();
  const { usage, past } = await memberHistory(member.id);
  const stats = usageStats(usage);

  // ?paket=<id> menyaring tabel ke satu paket (hanya id yang ada di riwayat member ini).
  const wanted = (await searchParams).paket;
  const picked = typeof wanted === "string" ? stats.byPackage.find((p) => p.assignmentId === wanted) : undefined;
  const shown = picked ? usage.filter((u) => u.assignmentId === picked.assignmentId) : usage;
  const lastAt = stats.last ? whenParts(stats.last) : null;

  const tiles: { label: string; value: string; sub?: string }[] = [
    { label: "Total klaim", value: String(stats.claims) },
    { label: "Klaim bulan ini", value: String(stats.claimsThisMonth) },
    { label: "Kunjungan", value: String(stats.visits) },
    { label: "Terakhir dipakai", value: lastAt ? lastAt.time : "-", sub: lastAt ? `${lastAt.day}, ${lastAt.date}` : "Belum pernah" },
  ];

  return (
    <div className="wrap flex max-w-[1040px] flex-col gap-10 pb-[calc(48px+var(--safe-bottom))] pt-6 md:pt-12">
      <header className="flex flex-col gap-3">
        <Link href="/beranda" className="label inline-flex min-h-11 w-fit items-center hover:underline">← Beranda</Link>
        <h1 className="page-title">Riwayat</h1>
        <p className="lead">
          {usage.length ? "Semua klaim dan kunjungan kamu: hari apa, jam berapa, di outlet mana." : "Klaim dan kunjungan akan muncul di sini setelah QR kamu discan staff."}
        </p>
      </header>

      {usage.length > 0 && (
        <>
          <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {tiles.map((t) => (
              <div key={t.label} className="flex flex-col gap-1 border border-outline-variant bg-white p-4">
                <dt className="label">{t.label}</dt>
                <dd className="text-[32px] font-extrabold leading-none tabular-nums">{t.value}</dd>
                {t.sub && <dd className="text-sm text-on-surface-variant">{t.sub}</dd>}
              </div>
            ))}
          </dl>

          <section aria-labelledby="perpaket" className="flex flex-col gap-2">
            <h2 id="perpaket" className="section-title">Per paket</h2>
            <ul className="lined">
              {stats.byPackage.map((p) => (
                <li key={p.key}>
                  <Link href={p.assignmentId ? `/riwayat?paket=${p.assignmentId}` : "/riwayat"} scroll={false}
                    aria-current={picked?.key === p.key ? "true" : undefined}
                    className="grid grid-cols-[1fr_auto] items-baseline gap-x-4 gap-y-1 py-4 hover:bg-surface-low aria-[current=true]:bg-surface-low">
                    <b className="font-bold uppercase">{p.name}</b>
                    <span className="font-mono text-[13px] tabular-nums"><b>{p.claims}</b> klaim{p.visits > 0 && <> · <b>{p.visits}</b> kunjungan</>}</span>
                    <span className="text-sm text-on-surface-variant">Terakhir {whenShort(p.last)} WIB</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}

      <section aria-labelledby="pemakaian" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 id="pemakaian" className="section-title">{picked ? `Riwayat ${picked.name}` : "Riwayat lengkap"}</h2>
          {picked && <Link href="/riwayat" scroll={false} className="text-link">Tampilkan semua paket</Link>}
        </div>
        <UsageTable items={shown} showPackage={!picked} empty="Belum ada pemakaian." />
        {usage.length >= LIMIT && <p className="text-sm text-on-surface-variant">Menampilkan {LIMIT} pemakaian terakhir.</p>}
        {stats.cancelled > 0 && <p className="text-sm text-on-surface-variant">{stats.cancelled} klaim dibatalkan staff dan tidak dihitung.</p>}
      </section>

      {past.length > 0 && (
        <section aria-labelledby="lama" className="flex flex-col gap-2">
          <h2 id="lama" className="section-title">Paket sebelumnya</h2>
          <ul className="lined">
            {past.map((p) => (
              <li key={p.id}>
                <Link href={`/paket/${p.id}`} className="grid grid-cols-[1fr_auto] items-baseline gap-4 py-4 hover:bg-surface-low">
                  <span>
                    <b className="font-bold uppercase">{p.name}</b>
                    <span className="block text-sm text-on-surface-variant">{fmtDate(p.start)}{p.end ? ` – ${fmtDate(p.end)}` : ""}</span>
                  </span>
                  <span className="label">{STATUS_LABEL[p.status] ?? p.status}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
