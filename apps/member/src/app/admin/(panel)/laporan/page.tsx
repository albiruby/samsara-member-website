import type { Metadata } from "next";
import { fmtDate } from "@/lib/dates";
import { COLUMNS, readRange, retention, runReport, type ReportKind } from "@/lib/reports";
import { requireStaff } from "@/lib/staff";
import { adminClient } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "Laporan · Admin Samsara", robots: { index: false } };
export const instant = false;

const TITLE: Record<ReportKind, string> = { daily: "Rekap harian per outlet", menu: "Klaim per menu", events: "Event", packages: "Retensi, perpanjangan, dan klaim per paket", cancel: "Pembatalan per kasir" };

export default async function LaporanPage({ searchParams }: PageProps<"/admin/laporan">) {
  await requireStaff(["superadmin"]);
  const sp = await searchParams;
  const range = readRange(sp);
  const [{ data: outlets }, daily, menu, events, packages, keep, cancel] = await Promise.all([

    adminClient().from("outlets").select("id, name, city").neq("status", "inactive").order("name"),
    runReport("daily", range), runReport("menu", range), runReport("events", range), runReport("packages", range), retention(range), runReport("cancel", range),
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

      <form className="card flex flex-wrap items-end gap-4 p-5" method="get">
        <label className="field"><span className="label">Dari</span><input type="date" name="from" defaultValue={range.from} className="field-input" /></label>
        <label className="field"><span className="label">Sampai</span><input type="date" name="to" defaultValue={range.to} className="field-input" /></label>
        <label className="field"><span className="label">Outlet</span>
          <select name="outlet" defaultValue={range.outlet ?? ""} className="field-input">
            <option value="">Semua outlet</option>
            {(outlets ?? []).map((o) => <option key={o.id} value={o.id}>{o.city ? `${o.name} ${o.city}` : o.name}</option>)}
          </select></label>
        <button className="btn btn-dark !w-auto px-8">Tampilkan</button>
      </form>

      <dl className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-5">
        {[["Klaim", total("claims")], ["Kunjungan", total("visits")], ["Ditolak", total("rejected")], ["Dibatalkan", total("cancelled")]].map(([l, v]) => (
          <div key={l} className="card p-5"><dt className="text-[15px] font-medium text-on-surface-variant">{l}</dt><dd className="mt-2 text-[36px] font-bold leading-none tabular-nums">{v}</dd></div>
        ))}
      </dl>

      <section className="card p-5 md:p-6" aria-labelledby="retensi">
        <h2 id="retensi" className="section-title">Retensi member</h2>
        <p className="mt-3 text-[40px] font-bold leading-none tabular-nums">{keep.base ? `${Math.round((keep.kept / keep.base) * 100)}%` : "–"}</p>
        <span className="mt-4 block h-2 w-full rounded-full bg-black/8"><span className="block h-full rounded-full bg-primary" style={{ width: `${keep.base ? Math.round((keep.kept / keep.base) * 100) : 0}%` }} /></span>
        <p className="mt-3 text-sm text-on-surface-variant">{keep.kept} dari {keep.base} member yang punya paket di {fmtDate(range.from)}, masih punya di {fmtDate(range.to)}</p>
      </section>

      {([["daily", daily], ["cancel", cancel], ["menu", menu], ["events", events], ["packages", packages]] as [ReportKind, Record<string, unknown>[]][]).map(([kind, rows]) => (
        <section key={kind} className="card flex flex-col gap-3 p-5 md:p-6" aria-labelledby={`r-${kind}`}>
          <div className="flex flex-wrap items-baseline justify-between gap-4">
            <h2 id={`r-${kind}`} className="section-title">{TITLE[kind]}</h2>
            <a href={`/admin/laporan/csv?${qs(kind)}`} className="text-link" download>Unduh CSV</a>
          </div>
          {kind === "cancel" && <p className="text-sm text-on-surface-variant">Klaim dan kunjungan berhasil yang dicatat tiap kasir, dan berapa yang kemudian dibatalkan.</p>}
          {kind === "events" && range.outlet && <p className="text-sm text-on-surface-variant">Laporan event mencakup semua outlet.</p>}
          {rows.length === 0 ? <p className="text-on-surface-variant">Tidak ada data di rentang ini.</p> : (
            <div className="relative overflow-x-auto">
              <table className="dash-table w-full min-w-[640px] text-left">
                <thead><tr>{COLUMNS[kind].map(([k, l]) => <th key={k}>{l}</th>)}</tr></thead>
                <tbody>{rows.slice(0, 200).map((r, i) => (
                  <tr key={i}>{COLUMNS[kind].map(([k]) => <td key={k}>{fmtCell(k, r[k])}</td>)}</tr>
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
