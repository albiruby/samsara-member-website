import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { type UsageItem, memberHistory, requireMember } from "@/lib/member";
import { usageStats } from "@/lib/usage-stats";
import { UsageRows } from "./usage-rows";

export const metadata: Metadata = { title: "Riwayat · Samsara Membership" };
export const instant = false;

const LIMIT = 200;
const TZ = "Asia/Jakarta";
const ymd = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d);
const monthKey = (d: Date) => ymd(d).slice(0, 7);
const monthLabel = (d: Date) => new Intl.DateTimeFormat("id-ID", { month: "long", year: "numeric", timeZone: TZ }).format(d);

// Senin pada minggu tanggal WIB tersebut, sebagai "YYYY-MM-DD".
function weekStart(day: string) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

// Kelompok: minggu ini, minggu lalu, lalu per bulan.
function groupLabel(iso: string, thisWeek: string, lastWeek: string) {
  const d = new Date(iso);
  const w = weekStart(ymd(d));
  return w === thisWeek ? "Minggu ini" : w === lastWeek ? "Minggu lalu" : monthLabel(d);
}

export default async function RiwayatPage({ searchParams }: PageProps<"/riwayat">) {
  const member = await requireMember();
  const { usage } = await memberHistory(member.id);
  const sp = await searchParams;

  // ?paket=<id> (dari detail paket) dan ?outlet=<nama> menyaring daftar.
  const picked = typeof sp.paket === "string" ? usageStats(usage).byPackage.find((p) => p.assignmentId === sp.paket) : undefined;
  const outlets = [...new Set(usage.map((u) => u.outlet))].sort();
  const outlet = typeof sp.outlet === "string" && outlets.includes(sp.outlet) ? sp.outlet : "";
  const shown = usage.filter((u) => (!picked || u.assignmentId === picked.assignmentId) && (!outlet || u.outlet === outlet));

  const now = new Date();
  const thisMonth = shown.filter((u) => !u.cancelled && monthKey(new Date(u.at)) === monthKey(now));
  const thisWeek = weekStart(ymd(now));
  const lastWeek = weekStart(ymd(new Date(Date.parse(`${thisWeek}T00:00:00Z`) - 864e5)));
  const groups = new Map<string, UsageItem[]>();
  for (const u of shown) {
    const g = groupLabel(u.at, thisWeek, lastWeek);
    groups.set(g, [...(groups.get(g) ?? []), u]);
  }

  const href = (o: string) => {
    const p = new URLSearchParams();
    if (picked?.assignmentId) p.set("paket", picked.assignmentId);
    if (o) p.set("outlet", o);
    const qs = p.toString();
    return qs ? `/riwayat?${qs}` : "/riwayat";
  };
  const chip = (active: boolean) =>
    `inline-flex min-h-11 shrink-0 items-center rounded-full px-4 text-xs font-semibold transition-colors ${active ? "bg-pine text-white" : "border border-hairline bg-white text-pine"}`;

  return (
    <>
      <PageHeader title="Riwayat Klaim"
        right={<span className="samsara-mono-label shrink-0 text-brass">{new Intl.DateTimeFormat("id-ID", { month: "short", year: "numeric", timeZone: TZ }).format(now)}</span>} />

      {(outlets.length > 1 || picked) && (
        <nav aria-label="Saring outlet" className="m-wrap m-tabs flex gap-2 overflow-x-auto py-4">
          {picked && <Link href={outlet ? `/riwayat?outlet=${encodeURIComponent(outlet)}` : "/riwayat"} className={chip(true)}>{picked.name} ✕<span className="sr-only"> hapus saringan paket</span></Link>}
          {outlets.length > 1 && (
            <>
              <Link href={href("")} scroll={false} aria-current={!outlet ? "page" : undefined} className={chip(!outlet)}>Semua Outlet</Link>
              {outlets.map((o) => (
                <Link key={o} href={href(o)} scroll={false} aria-current={outlet === o ? "page" : undefined} className={chip(outlet === o)}>{o}</Link>
              ))}
            </>
          )}
        </nav>
      )}

      <div className={`m-wrap flex flex-col gap-5 ${outlets.length > 1 || picked ? "" : "pt-5"}`}>
        <section className="samsara-card grid grid-cols-2 divide-x divide-hairline py-4 text-center" aria-label="Ringkasan bulan ini">
          <div>
            <p className="font-display text-2xl font-bold tabular-nums">{thisMonth.filter((u) => u.kind === "visit").length}</p>
            <p className="mt-1 text-xs text-muted">Kunjungan bulan ini</p>
          </div>
          <div>
            <p className="font-display text-2xl font-bold tabular-nums">{thisMonth.filter((u) => u.kind === "claim").length}</p>
            <p className="mt-1 text-xs text-muted">Klaim bulan ini</p>
          </div>
        </section>

        {shown.length === 0 ? (
          <p className="samsara-card p-4 text-sm text-muted">
            {usage.length ? "Tidak ada riwayat untuk saringan ini." : "Klaim dan kunjungan akan muncul di sini setelah QR kamu discan staff."}
          </p>
        ) : (
          <div className="grid gap-5 xl:grid-cols-2 xl:items-start">
            {[...groups].map(([label, items]) => (
              <section key={label} className="flex flex-col gap-2.5" aria-label={label}>
                <h2 className="samsara-mono-label text-brass">{label}</h2>
                <div className="samsara-card"><UsageRows items={items} /></div>
              </section>
            ))}
          </div>
        )}
        {usage.length >= LIMIT && <p className="text-xs text-muted">Menampilkan {LIMIT} pemakaian terakhir.</p>}
        {shown.some((u) => u.cancelled) && <p className="text-xs text-muted">Klaim yang dibatalkan staff tidak dihitung.</p>}
      </div>
    </>
  );
}
