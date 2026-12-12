import type { Metadata } from "next";
import { fmtDate } from "@/lib/dates";
import { COLUMNS, readRange, retention, runReport, type ReportKind } from "@/lib/reports";
import { requireStaff } from "@/lib/staff";
import { adminClient } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "Laporan · Admin Samsara", robots: { index: false } };
export const instant = false;

const TITLE: Record<ReportKind, string> = { daily: "Rekap harian per outlet", menu: "Klaim per menu", events: "Event", packages: "Retensi, perpanjangan, dan klaim per paket" };

export default async function LaporanPage({ searchParams }: PageProps<"/admin/laporan">) {
  await requireStaff(["superadmin"]);
  const sp = await searchParams;
  const range = readRange(sp);
  const [{ data: outlets }, daily, menu, events, packages, keep] = await Promise.all([

    adminClient().from("outlets").select("id, name, city").neq("status", "inactive").order("name"),
    runReport("daily", range), runReport("menu", range), runReport("events", range), runReport("packages", range), retention(range),
  ]);
  const qs = (kind: ReportKind) => new URLSearchParams({ kind, from: range.from, to: range.to, ...(range.outlet ? { outlet: range.outlet } : {}) }).toString();
  const total = (k: string) => daily.reduce((n, r) => n + Number(r[k] ?? 0), 0);
  const fmtCell = (k: string, v: unknown) => k === "day" ? fmtDate(String(v)) : k === "starts_at" ? fmtDate(String(v).slice(0, 10)) : String(v ?? "");

  return (
    <div className="flex flex-col gap-10">
      <header className="flex flex-col gap-2">
        <p className="label label-accent">{fmtDate(range.from)} – {fmtDate(range.to)}</p>
        <h1 className="page-title">Laporan</h1>
      </header>

      <form className="flex flex-wrap items-end gap-4" method="get">
        <label className="field"><span className="label">Dari</span><input type="date" name="from" defaultValue={range.from} className="field-input" /></label>
        <label className="field"><span className="label">Sampai</span><input type="date" name="to" defaultValue={range.to} className="field-input" /></label>
        <label className="field"><span className="label">Outlet</span>
          <select name="outlet" defaultValue={range.outlet ?? ""} className="field-input">
            <option value="">Semua outlet</option>
            {(outlets ?? []).map((o) => <option key={o.id} value={o.id}>{o.city ? `${o.name} ${o.city}` : o.name}</option>)}
          </select></label>
        <button className="btn btn-dark !w-auto px-8">Tampilkan</button>
      </form>

      <dl className="grid grid-cols-2 gap-px bg-outline-variant md:grid-cols-4">
        {[["Klaim", total("claims")], ["Kunjungan", total("visits")], ["Ditolak", total("rejected")], ["Dibatalkan", total("cancelled")]].map(([l, v]) => (
          <div key={l} className="bg-surface p-5"><dt className="label">{l}</dt><dd className="mt-2 font-mono text-[32px] font-bold leading-none">{v}</dd></div>
        ))}
      </dl>

      <dl className="grid grid-cols-2 gap-px bg-outline-variant md:grid-cols-4">
        {[["Retensi member", keep.base ? `${Math.round((keep.kept / keep.base) * 100)}%` : "–", `${keep.kept} dari ${keep.base} member yang punya paket di ${fmtDate(range.from)}, masih punya di ${fmtDate(range.to)}`]].map(([l, v, n]) => (
          <div key={l} className="col-span-2 bg-surface p-5"><dt className="label">{l}</dt><dd className="mt-2 font-mono text-[32px] font-bold leading-none">{v}</dd><p className="mt-2 text-sm text-on-surface-variant">{n}</p></div>
        ))}
      </dl>

      {([["daily", daily], ["menu", menu], ["events", events], ["packages", packages]] as [ReportKind, Record<string, unknown>[]][]).map(([kind, rows]) => (
        <section key={kind} className="flex flex-col gap-3" aria-labelledby={`r-${kind}`}>
          <div className="flex flex-wrap items-baseline justify-between gap-4">
            <h2 id={`r-${kind}`} className="section-title">{TITLE[kind]}</h2>
            <a href={`/admin/laporan/csv?${qs(kind)}`} className="text-link" download>Unduh CSV</a>
          </div>
          {kind === "events" && range.outlet && <p className="text-sm text-on-surface-variant">Laporan event mencakup semua outlet.</p>}
          {rows.length === 0 ? <p className="text-on-surface-variant">Tidak ada data di rentang ini.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="label"><tr>{COLUMNS[kind].map(([k, l]) => <th key={k} className="py-2 pr-4 font-normal">{l}</th>)}</tr></thead>
                <tbody>{rows.slice(0, 200).map((r, i) => (
                  <tr key={i} className="border-t border-outline-variant">{COLUMNS[kind].map(([k]) => <td key={k} className="py-2 pr-4">{fmtCell(k, r[k])}</td>)}</tr>
                ))}</tbody>
              </table>
              {rows.length > 200 && <p className="mt-2 text-sm text-on-surface-variant">Menampilkan 200 baris pertama. Unduh CSV untuk semuanya.</p>}
            </div>
          )}
        </section>
      ))}
    </div>
  );
}
