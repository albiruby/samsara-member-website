import { ChevronRight, ClipboardCheck, Ticket } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { fmtDate } from "@/lib/dates";
import { STATUS_LABEL, memberHistory, packageDetail, requireMember } from "@/lib/member";
import { PACKAGE_SELECT, type PackageRow, TIERS, daysLeft, packageStatus } from "@/lib/member-packages";
import { adminClient } from "@/lib/supabase/admin";
import { usageStats, whenShort } from "@/lib/usage-stats";

export const metadata: Metadata = { title: "Paket · Samsara Membership" };
export const instant = false;

// Tempat paket berlaku (dari versi paket), bukan outlet yang meng-assign.
const place = (outlets: string[] | undefined, r: PackageRow) =>
  !outlets?.length ? r.outlets.name : outlets.length > 2 ? `Berlaku di ${outlets.length} outlet` : outlets.join(", ");

export default async function PaketPage() {
  const m = await requireMember();
  const [{ data, error }, { usage, past }] = await Promise.all([
    adminClient().from("assignments").select(PACKAGE_SELECT).eq("member_id", m.id).in("status", ["active", "scheduled"]).order("start_date"),
    memberHistory(m.id),
  ]);
  if (error) throw new Error("Gagal memuat paket", { cause: error });
  const rows = (data ?? []) as unknown as PackageRow[];
  const scheduled = rows.filter((r) => r.status === "scheduled").length;
  const usedBy = new Map(usageStats(usage).byPackage.map((p) => [p.assignmentId, p]));
  // Brief: tiap paket di daftar menampilkan benefit dan, untuk paket kuota, status klaim hari ini.
  const details = new Map((await Promise.all(rows.map((r) => packageDetail(m.id, r.id)))).flatMap((d) => (d ? [[d.id, d] as const] : [])));

  return (
    <div className="m-wrap flex flex-col gap-5 pt-5 md:pt-8">
      <header className="flex flex-col gap-1">
        <p className="samsara-mono-label text-brass">{rows.length - scheduled} paket berjalan{scheduled > 0 ? ` · ${scheduled} terjadwal` : ""}</p>
        <h1 className="font-display text-2xl font-bold tracking-tight md:text-3xl">Paket Kamu</h1>
      </header>

      {rows.length === 0 ? (
        <p className="samsara-card p-4 text-sm text-muted">Belum ada paket aktif. Paket muncul di sini setelah admin outlet meng-assign-nya untukmu.</p>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {rows.map((r) => {
            const Icon = TIERS.includes(r.packages.name) ? Ticket : ClipboardCheck;
            const used = usedBy.get(r.id);
            const soon = daysLeft(r) !== null;
            const benefits = details.get(r.id)?.blocks ?? [];
            const quota = benefits.find((b) => b.quota)?.quota ?? null;
            return (
              <li key={r.id}>
                <Link href={`/paket/${r.id}`} className="samsara-card flex h-full flex-col gap-3 overflow-hidden p-4">
                  {details.get(r.id)?.image && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={details.get(r.id)!.image!} alt="" loading="lazy" className="-mx-4 -mt-4 aspect-[3/2] w-[calc(100%+2rem)] max-w-none object-cover" />
                  )}
                  <div className="flex items-start justify-between gap-3">
                    <span className="grid size-10 place-items-center rounded-xl bg-pine-soft text-pine">
                      <Icon className="size-5" strokeWidth={1.7} aria-hidden="true" />
                    </span>
                    <span className={`samsara-mono-label rounded-full px-2.5 py-1 !text-[10px] ${r.status === "scheduled" ? "bg-canvas text-muted" : soon ? "bg-brass-soft text-brass" : "bg-pine-soft text-pine"}`}>
                      {r.status === "scheduled" ? "Terjadwal" : soon ? "Segera habis" : "Aktif"}
                    </span>
                  </div>
                  <div>
                    <p className="font-display text-base font-bold">{r.packages.name}</p>
                    <p className="mt-0.5 text-xs text-muted">{place(details.get(r.id)?.outlets, r)} · {packageStatus(r)}</p>
                    <p className="mt-0.5 text-xs text-muted">{fmtDate(r.start_date)}{r.end_date ? ` – ${fmtDate(r.end_date)}` : " · tanpa batas waktu"}</p>
                  </div>
                  {benefits.length > 0 && (
                    <ul className="flex flex-col gap-1 text-sm">
                      {benefits.map((b) => <li key={b.id} className="font-medium">{b.title}</li>)}
                    </ul>
                  )}
                  {quota && (
                    <p className={`text-xs font-semibold ${quota.ok ? "text-[#2f5a34]" : "text-on-surface-variant"}`}>
                      {quota.live ? `Klaim hari ini ${quota.today}/${quota.perDay} · ` : ""}{quota.note}
                    </p>
                  )}
                  <div className="flex items-center justify-between border-t border-hairline pt-3 text-xs">
                    <span className="text-muted">{used ? <><b className="font-semibold text-pine">{used.claims}x</b> klaim · terakhir {whenShort(used.last)}</> : "Belum dipakai"}</span>
                    <ChevronRight className="size-4 text-muted" aria-hidden="true" />
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      {past.length > 0 && (
        <section className="flex flex-col gap-2.5" aria-labelledby="lama">
          <h2 id="lama" className="samsara-mono-label text-brass">Paket sebelumnya</h2>
          <ul className="samsara-card divide-y divide-hairline">
            {past.map((p) => (
              <li key={p.id}>
                <Link href={`/paket/${p.id}`} className="flex items-center justify-between gap-3 p-4">
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold">{p.name}</span>
                    <span className="block text-xs text-muted">{fmtDate(p.start)}{p.end ? ` – ${fmtDate(p.end)}` : ""}</span>
                  </span>
                  <span className="samsara-mono-label shrink-0 text-muted">{STATUS_LABEL[p.status] ?? p.status}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
