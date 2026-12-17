import type { Metadata } from "next";
import Link from "next/link";
import { rejectMessage } from "@/lib/claims";
import { addDays, fmtDate, wibToday } from "@/lib/dates";
import { manageableOutlets, outletLabel, pickOutlet } from "@/lib/outlets";
import { rupiah } from "@/lib/packages";
import { runReport } from "@/lib/reports";
import { requireStaff } from "@/lib/staff";
import { adminClient } from "@/lib/supabase/admin";
import { CancelUsageForm } from "./cancel-form";

export const metadata: Metadata = { title: "Log klaim · Admin Samsara", robots: { index: false } };
export const instant = false;

type Log = {
  id: string; kind: "claim" | "visit"; result: "success" | "rejected"; reject_code: string | null;
  created_at: string; esb_receipt_no: string | null; bill_amount_idr: number | null;
  cancelled_at: string | null; cancel_reason: string | null;
  members: { id: string; name: string };
  assignments: { package_id: string; packages: { name: string } } | null;
  menu_items: { name: string } | null;
  staff: { id: string; name: string };
};

// Batas pembatalan admin outlet (cancel_usage tetap memeriksa ulang).
const cancelCutoff = () => Date.now() - 15 * 60_000;

const hhmm = (iso: string) =>
  new Intl.DateTimeFormat("id-ID", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" }).format(new Date(iso));

export default async function KlaimPage({ searchParams }: PageProps<"/admin/klaim">) {
  const staff = await requireStaff(["superadmin"]);
  const sp = await searchParams;
  const outlets = await manageableOutlets(staff);
  const outlet = pickOutlet(outlets, sp.outlet);
  if (!outlet) return <p className="lead">Belum ada outlet aktif.</p>;
  const today = wibToday();
  const date = typeof sp.tanggal === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.tanggal) && sp.tanggal <= today ? sp.tanggal : today;

  const cancelFrom = addDays(today, -29);
  const [{ data }, cancelRows] = await Promise.all([adminClient().from("usage_logs")
    .select(`id, kind, result, reject_code, created_at, esb_receipt_no, bill_amount_idr, cancelled_at, cancel_reason,
      members(id, name), assignments(package_id, packages(name)), menu_items(name), staff:staff_accounts!usage_logs_staff_id_fkey(id, name)`)
    .eq("outlet_id", outlet.id).eq("local_date", date).order("created_at", { ascending: false }).limit(500),
    runReport("cancel", { from: cancelFrom, to: today, outlet: outlet.id }),
  ]);
  const all = (data ?? []) as unknown as Log[];
  // Pilihan filter diambil dari log hari itu, jadi hanya paket/staff yang memang muncul.
  const packageOpts = [...new Map(all.filter((l) => l.assignments).map((l) => [l.assignments!.package_id, l.assignments!.packages.name])).entries()].sort((a, b) => a[1].localeCompare(b[1]));
  const staffOpts = [...new Map(all.map((l) => [l.staff.id, l.staff.name])).entries()].sort((a, b) => a[1].localeCompare(b[1]));
  const paket = typeof sp.paket === "string" && packageOpts.some(([id]) => id === sp.paket) ? sp.paket : "";
  const kasir = typeof sp.staff === "string" && staffOpts.some(([id]) => id === sp.staff) ? sp.staff : "";
  const logs = all.filter((l) => (!paket || l.assignments?.package_id === paket) && (!kasir || l.staff.id === kasir));
  const exportQs = new URLSearchParams({ outlet: outlet.id, from: date, to: date, ...(paket && { paket }), ...(kasir && { staff: kasir }) });
  const exportMonth = new URLSearchParams({ outlet: outlet.id, from: addDays(today, -29), to: today });
  const ok = logs.filter((l) => l.result === "success" && !l.cancelled_at);
  const cutoff = cancelCutoff();
  const canCancel = (l: Log) => l.result === "success" && !l.cancelled_at &&
    (staff.role === "superadmin" || new Date(l.created_at).getTime() > cutoff);
  const q = (d: string) => `/admin/klaim?outlet=${outlet.id}&tanggal=${d}`;

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <p className="label label-accent">{outletLabel(outlet)}</p>
          <h1 className="page-title">Log klaim</h1>
          <p className="lead">{fmtDate(date)} · {ok.filter((l) => l.kind === "claim").length} klaim, {ok.filter((l) => l.kind === "visit").length} kunjungan, {logs.filter((l) => l.result === "rejected").length} ditolak</p>
        </div>
        <Link href={`/admin/scan?outlet=${outlet.id}`} className="btn btn-dark !w-auto px-6">Scan member</Link>
      </header>

      <nav aria-label="Pilih tanggal dan outlet" className="flex flex-wrap items-center gap-2">
        <Link href={q(addDays(date, -1))} className="label border border-outline-variant px-4 py-2.5">← Sebelumnya</Link>
        {date < today && <Link href={q(addDays(date, 1))} className="label border border-outline-variant px-4 py-2.5">Berikutnya →</Link>}
        {date < today && <Link href={q(today)} className="label border border-outline-variant px-4 py-2.5">Hari ini</Link>}
        {outlets.length > 1 && outlets.map((o) => (
          <Link key={o.id} href={`/admin/klaim?outlet=${o.id}&tanggal=${date}`} aria-current={o.id === outlet.id ? "page" : undefined}
            className="label border border-outline-variant px-4 py-2.5 aria-[current=page]:border-primary aria-[current=page]:bg-primary aria-[current=page]:text-white md:first-of-type:ml-auto">
            {o.name}
          </Link>
        ))}
      </nav>

      <form method="get" action="/admin/klaim" className="card flex flex-wrap items-end gap-3 p-4" aria-label="Saring log">
        <input type="hidden" name="outlet" value={outlet.id} />
        <input type="hidden" name="tanggal" value={date} />
        <label className="field min-w-[12rem]"><span className="label">Paket</span>
          <select name="paket" defaultValue={paket} className="field-input">
            <option value="">Semua paket</option>
            {packageOpts.map(([id, n]) => <option key={id} value={id}>{n}</option>)}
          </select></label>
        <label className="field min-w-[12rem]"><span className="label">Staff</span>
          <select name="staff" defaultValue={kasir} className="field-input">
            <option value="">Semua staff</option>
            {staffOpts.map(([id, n]) => <option key={id} value={id}>{n}</option>)}
          </select></label>
        <button className="btn btn-outline !w-auto px-6">Terapkan</button>
        {(paket || kasir) && <Link href={q(date)} className="text-link self-center">Hapus filter</Link>}
        <span className="ml-auto flex flex-wrap gap-x-5 gap-y-1 self-center text-sm">
          <a href={`/admin/ekspor/klaim?${exportQs}`} className="text-link">Unduh CSV tanggal ini</a>
          <a href={`/admin/ekspor/klaim?${exportMonth}`} className="text-link">CSV 30 hari terakhir</a>
        </span>
      </form>

      {logs.length === 0 ? (
        <p className="border border-dashed border-outline-variant p-6 text-on-surface-variant">{paket || kasir ? "Tidak ada log yang cocok dengan filter." : `Belum ada scan di ${outlet.name} pada tanggal ini.`}</p>
      ) : (
        <ul className="card lined px-5">
          {logs.map((l) => (
            <li key={l.id} className={`grid grid-cols-[3.5rem_1fr_auto] items-baseline gap-x-4 gap-y-1 py-4 ${l.cancelled_at ? "text-on-surface-variant [&_a]:line-through" : ""}`}>
              <span className="font-mono text-[13px] tabular-nums">{hhmm(l.created_at)}</span>
              <div className="min-w-0">
                <Link href={`/admin/member/${l.members.id}`} className="font-semibold hover:underline">{l.members.name}</Link>
                <span className="text-on-surface-variant">
                  {" · "}{l.kind === "visit" ? "Kunjungan" : l.menu_items?.name ?? (l.result === "rejected" ? "Scan" : "Klaim")}
                  {l.assignments ? ` · ${l.assignments.packages.name}` : ""}
                </span>
                <p className="text-sm text-on-surface-variant">
                  {l.result === "rejected" ? rejectMessage(l.reject_code) : [
                    l.esb_receipt_no && `Struk ${l.esb_receipt_no}`,
                    l.bill_amount_idr !== null && rupiah(l.bill_amount_idr),
                    `oleh ${l.staff.name}`,
                  ].filter(Boolean).join(" · ")}
                  {l.cancelled_at && ` · Dibatalkan: ${l.cancel_reason}`}
                </p>
              </div>
              <span className={`label text-right ${l.result === "rejected" ? "!text-error" : l.cancelled_at ? "" : "!text-[#2f5a34]"}`}>
                {l.cancelled_at ? "Batal" : l.result === "success" ? "Berhasil" : "Ditolak"}
              </span>
              {canCancel(l) && <div className="col-start-2 col-end-4"><CancelUsageForm id={l.id} /></div>}
            </li>
          ))}
        </ul>
      )}
      <section className="card flex flex-col gap-3 p-5 md:p-6" aria-labelledby="batal">
        <h2 id="batal" className="section-title">Pembatalan per kasir</h2>
        <p className="text-sm text-on-surface-variant">{fmtDate(cancelFrom)} – {fmtDate(today)} di {outlet.name}. Klaim dan kunjungan berhasil yang dicatat tiap kasir, dan berapa yang kemudian dibatalkan.</p>
        {cancelRows.length === 0 ? <p className="text-on-surface-variant">Belum ada klaim di 30 hari terakhir.</p> : (
          <div className="relative overflow-x-auto">
            <table className="dash-table w-full text-left">
              <thead><tr><th>Kasir</th><th>Klaim & kunjungan</th><th>Dibatalkan</th><th>Persen batal</th></tr></thead>
              <tbody>{cancelRows.map((r, i) => (
                <tr key={i}><td>{String(r.staff)}</td><td>{String(r.recorded)}</td><td>{String(r.cancelled)}</td><td>{String(r.rate)}</td></tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </section>
      {staff.role !== "superadmin" && (
        <p className="text-sm text-on-surface-variant">Admin outlet bisa membatalkan dalam 15 menit setelah klaim. Lewat dari itu, minta superadmin.</p>
      )}
    </div>
  );
}
