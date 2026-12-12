import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { actionLabel, actionTone, AUDIT_GROUPS, group, matchActions, SENSITIVE_SUFFIXES, summarize } from "@/lib/audit-labels";
import { addDays, wibToday } from "@/lib/dates";
import { requireStaff } from "@/lib/staff";
import { adminClient } from "@/lib/supabase/admin";
import { Icon } from "../admin-icons";
import { CopyJson } from "./copy-json";
import { AuditFilters } from "./filters";

export const metadata: Metadata = { title: "Log audit · Admin Samsara", robots: { index: false } };
export const instant = false;

const PAGE = 20;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f-]{36}$/;
const TONE = { good: "bg-emerald-500", bad: "bg-red-500", plain: "bg-stone-400" } as const;
const GROUP_FILTERS = Object.entries(AUDIT_GROUPS).filter(([k]) => k !== "report");

type Row = { id: number; action: string; entity: string; entity_id: string | null; before_data: unknown; after_data: unknown; created_at: string; staff_accounts: { name: string } | null };

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";
const wibPart = (iso: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("id-ID", { ...o, timeZone: "Asia/Jakarta" }).format(new Date(iso));
const shortTime = (iso: string, thisYear: string) => {
  const date = wibPart(iso, { day: "numeric", month: "short", ...(wibPart(iso, { year: "numeric" }) === thisYear ? {} : { year: "numeric" }) });
  return `${date}, ${wibPart(iso, { hour: "2-digit", minute: "2-digit", hour12: false })}`;
};

function pageList(cur: number, total: number): (number | "…")[] {
  const set = new Set([1, total, cur - 1, cur, cur + 1].filter((n) => n >= 1 && n <= total));
  const out: (number | "…")[] = [];
  [...set].sort((a, b) => a - b).forEach((n, i, all) => { if (i && n - all[i - 1] > 1) out.push("…"); out.push(n); });
  return out;
}

// Jejak perubahan oleh tim. Hanya dibaca; tidak ada yang bisa mengubah atau menghapus dari aplikasi.
export default async function AuditPage({ searchParams }: PageProps<"/admin/audit">) {
  await requireStaff(["superadmin"]);
  const sp = await searchParams;
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const g = one("g") in AUDIT_GROUPS ? one("g") : "";
  const actor = UUID.test(one("a")) ? one("a") : "";
  const date = DATE.test(one("d")) ? one("d") : "";
  const sensitive = one("s") === "1";
  const q = one("q").replace(/[,()%*\\:"]/g, " ").trim().slice(0, 40);
  const pageNo = /^\d+$/.test(one("h")) ? Math.max(1, Number(one("h"))) : 1;
  const db = adminClient();

  let query = db.from("audit_logs")
    .select("id, action, entity, entity_id, before_data, after_data, created_at, staff_accounts(name)", { count: "exact" })
    .order("id", { ascending: false }).range((pageNo - 1) * PAGE, pageNo * PAGE - 1);
  if (g) query = query.like("action", `${g}.%`);
  if (actor) query = query.eq("actor_id", actor);
  if (date) query = query.gte("created_at", `${date}T00:00:00+07:00`).lt("created_at", `${addDays(date, 1)}T00:00:00+07:00`);
  if (sensitive) query = query.or(SENSITIVE_SUFFIXES.map((s) => `action.like.%.${s}`).join(","));
  if (q) {
    const { data: who } = await db.from("staff_accounts").select("id").ilike("name", `%${q}%`).limit(20);
    const ids = (who ?? []).map((w) => w.id);
    const hit = matchActions(q);
    query = query.or([
      `action.ilike.%${q}%`, `entity.ilike.%${q}%`,
      ...(ids.length ? [`actor_id.in.(${ids.join(",")})`] : []),
      ...(hit.exact.length ? [`action.in.(${hit.exact.join(",")})`] : []),
      ...hit.groups.map((k) => `action.like.${k}.%`),
    ].join(","));
  }
  const [{ data, count }, { data: staff }] = await Promise.all([query, db.from("staff_accounts").select("id, name").order("name")]);
  const rows = (data ?? []) as unknown as Row[];
  const total = count ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const from = total ? (pageNo - 1) * PAGE + 1 : 0;
  const thisYear = wibToday().slice(0, 4);
  const active = Boolean(g || actor || date || sensitive || q);
  const link = (h: number) => `/admin/audit?${new URLSearchParams({ ...(q ? { q } : {}), ...(g ? { g } : {}), ...(actor ? { a: actor } : {}), ...(date ? { d: date } : {}), ...(sensitive ? { s: "1" } : {}), ...(h > 1 ? { h: String(h) } : {}) })}`;
  if (pageNo > pages) redirect(link(pages));
  const exportQuery = new URLSearchParams({ ...(g ? { g } : {}), ...(date ? { d: date } : {}) }).toString();

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
        <div className="flex min-w-0 flex-col gap-2">
          <h1 className="page-title">Log audit</h1>
          <p className="lead max-w-2xl">Siapa mengubah apa dan kapan. Klaim dan kunjungan tercatat di <Link href="/admin/klaim" className="text-link !min-h-0">Log klaim ↗</Link></p>
        </div>
        <a href={`/admin/ekspor/audit${exportQuery ? `?${exportQuery}` : ""}`} className="btn btn-outline !w-auto px-5"><Icon name="unduh" size={18} />Unduh CSV</a>
      </header>

      <AuditFilters active={active}>
        <label className="relative min-w-0 flex-[2_1_260px]">
          <span className="sr-only">Cari aktivitas, pelaku, atau target</span>
          <Icon name="cari" size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-on-surface-variant" />
          <input name="q" type="search" defaultValue={q} maxLength={40} placeholder="Cari aktivitas, pelaku, atau target…" className="field-input !h-11 w-full !pl-10" />
        </label>
        <label className="min-w-0 flex-[1_1_160px]"><span className="sr-only">Kategori</span>
          <select name="g" defaultValue={g} className="field-input !h-11 w-full">
            <option value="">Semua kategori</option>
            {GROUP_FILTERS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select></label>
        <label className="min-w-0 flex-[1_1_160px]"><span className="sr-only">Pelaku</span>
          <select name="a" defaultValue={actor} className="field-input !h-11 w-full">
            <option value="">Semua pelaku</option>
            {(staff ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select></label>
        <label className="min-w-0 flex-[1_1_150px]"><span className="sr-only">Tanggal</span>
          <input name="d" type="date" defaultValue={date} className="field-input !h-11 w-full" /></label>
        <label className="flex min-h-11 cursor-pointer items-center gap-3 pl-1 text-[15px]">
          <span>Aksi sensitif</span>
          <input type="checkbox" name="s" value="1" defaultChecked={sensitive} className="peer sr-only" />
          <span aria-hidden="true" className="relative h-7 w-12 shrink-0 rounded-full bg-black/15 transition-colors after:absolute after:left-0.5 after:top-0.5 after:size-6 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:bg-primary peer-checked:after:translate-x-5 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary" />
        </label>
      </AuditFilters>

      <section className="card audit-card overflow-hidden" aria-label="Catatan perubahan">
        <div className="audit-head border-b border-black/8 px-6 py-4 font-mono text-[12px] font-medium uppercase tracking-[.06em] text-on-surface-variant">
          <span>Waktu</span><span>Pelaku</span><span>Aktivitas &amp; ringkasan</span><span>Kategori</span><span className="text-right">Detail</span>
        </div>
        {rows.length === 0 && <p className="p-6 text-on-surface-variant">{active ? "Tidak ada catatan yang cocok dengan filter." : "Belum ada catatan."}</p>}
        <ul>
          {rows.map((r, i) => {
            const pairs = summarize(r.after_data ?? r.before_data);
            const hasData = r.before_data != null || r.after_data != null;
            const name = r.staff_accounts?.name ?? "Sistem";
            const cells = (
              <>
                <span className="audit-time text-[15px] tabular-nums" title={wibPart(r.created_at, { dateStyle: "full", timeStyle: "short" })}>{shortTime(r.created_at, thisYear)}</span>
                <span className="audit-actor flex min-w-0 items-center gap-3">
                  <span aria-hidden="true" className={`grid size-8 shrink-0 place-items-center rounded-full text-[12px] font-bold text-white ${r.staff_accounts ? "bg-warm-sand" : "bg-stone-400"}`}>{r.staff_accounts ? initials(name) : "S"}</span>
                  <span className="truncate font-medium">{name}</span>
                </span>
                <span className="audit-act flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1.5">
                  <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${TONE[actionTone(r.action)]}`} />
                  <span className="font-medium">{actionLabel(r.action)}</span>
                  <code className="rounded-md bg-black/5 px-2 py-0.5 font-mono text-[12px] text-on-surface-variant">{r.action}</code>
                </span>
                <span className="audit-cat"><span className="inline-flex rounded-full bg-black/5 px-3 py-1 text-[12px] font-semibold">{AUDIT_GROUPS[group(r.action)] ?? group(r.action)}</span></span>
              </>
            );
            const rowClass = "audit-row px-5 py-4 md:px-6";
            return (
              <li key={r.id} className={i ? "border-t border-black/8" : ""}>
                {hasData ? (
                  <details className="group">
                    <summary className={`${rowClass} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}>
                      {cells}
                      <span className="audit-det flex items-center justify-end gap-1.5 text-[15px] font-medium">
                        <span className="group-open:hidden">Detail</span><span className="hidden group-open:inline">Tutup</span>
                        <Icon name="turun" size={16} className="transition-transform group-open:rotate-180" />
                      </span>
                    </summary>
                    <div className="mx-5 mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-black/[.04] px-4 py-3 md:mx-6">
                      <dl className="flex min-w-0 flex-wrap gap-x-5 gap-y-1 text-[14px]">
                        {pairs.length === 0 && <dd className="text-on-surface-variant">Tidak ada ringkasan.</dd>}
                        {pairs.map(([k, v]) => <div key={k} className="min-w-0"><dt className="inline text-on-surface-variant">{k}: </dt><dd className="inline break-words font-semibold">{v}</dd></div>)}
                        {r.entity === "members" && r.entity_id && <Link href={`/admin/member/${r.entity_id}`} className="text-link !min-h-0 text-sm">Lihat member</Link>}
                      </dl>
                      <CopyJson json={JSON.stringify({ sebelum: r.before_data ?? null, sesudah: r.after_data ?? null }, null, 2)} />
                    </div>
                  </details>
                ) : <div className={rowClass}>{cells}</div>}
              </li>
            );
          })}
        </ul>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-black/8 px-5 py-4 md:px-6">
          <p className="text-[15px] text-on-surface-variant">{total ? `Menampilkan ${from}–${from + rows.length - 1} dari ${total} entri` : "Tidak ada entri"}</p>
          {pages > 1 && (
            <nav aria-label="Halaman" className="flex flex-wrap items-center gap-2">
              {pageNo > 1 ? <Link href={link(pageNo - 1)} className="btn btn-outline !min-h-10 !w-auto px-4">Sebelumnya</Link> : <span className="btn btn-outline !min-h-10 !w-auto px-4 opacity-40">Sebelumnya</span>}
              {pageList(pageNo, pages).map((n, i) => n === "…"
                ? <span key={`e${i}`} className="px-1 text-on-surface-variant">…</span>
                : <Link key={n} href={link(n)} aria-current={n === pageNo ? "page" : undefined}
                    className="grid size-10 place-items-center rounded-xl border border-outline-variant bg-white text-[15px] aria-[current=page]:border-primary aria-[current=page]:bg-primary aria-[current=page]:text-white">{n}</Link>)}
              {pageNo < pages ? <Link href={link(pageNo + 1)} className="btn btn-outline !min-h-10 !w-auto px-4">Berikutnya</Link> : <span className="btn btn-outline !min-h-10 !w-auto px-4 opacity-40">Berikutnya</span>}
            </nav>
          )}
        </div>
      </section>
    </div>
  );
}
