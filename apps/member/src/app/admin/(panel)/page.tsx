import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { rejectMessage } from "@/lib/claims";
import { addDays, fmtDate, wibToday } from "@/lib/dates";
import { manageableOutlets } from "@/lib/outlets";
import { requireStaff } from "@/lib/staff";
import { adminClient } from "@/lib/supabase/admin";
import { Icon } from "./admin-icons";
import { OutletPicker } from "./outlet-picker";

export const metadata: Metadata = { title: "Dasbor · Admin Samsara", robots: { index: false } };
export const instant = false;

type Daily = { outlet_id: string; outlet: string; claims: number; visits: number; rejected: number; cancelled: number; members: number };
type Expiring = { id: string; end_date: string; members: { id: string; name: string }; packages: { name: string } };
type PackageRow = { id: string; name: string; package_templates: { name: string } | null; package_outlets: { outlet_id: string }[] };
type ClaimRow = {
  id: string; result: "success" | "rejected"; reject_code: string | null; created_at: string; cancelled_at: string | null;
  members: { name: string } | null; assignments: { packages: { name: string } } | null; outlets: { name: string } | null;
};

const RANGES = [1, 7, 30] as const;
const shortDate = (iso: string) =>
  new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Jakarta" }).format(new Date(`${iso}T00:00:00+07:00`));
const hhmm = (iso: string) =>
  new Intl.DateTimeFormat("id-ID", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Jakarta" }).format(new Date(iso)).replace(".", ":");

function Status({ c }: { c: ClaimRow }) {
  const [label, tone, hint] = c.cancelled_at ? ["Dibatalkan", "bg-stone-100 text-stone-600", undefined]
    : c.result === "success" ? ["Berhasil", "bg-emerald-50 text-emerald-800", undefined]
    : ["Ditolak", "bg-red-50 text-error", rejectMessage(c.reject_code)];
  return <span title={hint} className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-semibold ${tone}`}>
    <span className="size-1.5 rounded-full bg-current" />{label}</span>;
}

export default async function AdminHome({ searchParams }: PageProps<"/admin">) {
  const staff = await requireStaff();
  // Brief: admin outlet hanya memakai modul Member dan Assign paket; dasbor milik super admin.
  if (staff.role !== "superadmin") redirect("/admin/member");
  const sp = await searchParams;
  const isSuper = staff.role === "superadmin";
  const outlets = await manageableOutlets(staff);
  // Superadmin boleh mempersempit dasbor ke satu outlet lewat ?outlet=; admin outlet selalu outletnya sendiri.
  const picked = isSuper ? outlets.find((o) => o.id === sp.outlet) : undefined;
  const scope = picked ? [picked] : outlets;
  const scopeIds = scope.map((o) => o.id);
  const outletArg = isSuper ? (picked?.id ?? null) : staff.outlet_id;
  const scopeLabel = picked ? picked.name : isSuper ? "Semua outlet" : (outlets[0]?.name ?? "");
  const range = (RANGES.find((r) => String(r) === sp.range) ?? 1) as 1 | 7 | 30;
  const today = wibToday();
  const db = adminClient();

  const memberQ = db.from("members").select("id", { count: "exact", head: true }).eq("account_status", "active").not("activated_at", "is", null);
  // Member aktif per outlet = member yang memegang paket aktif di outlet itu
  // (bukan outlet yang mengundang), dihitung sekali per member.
  const activeMembersAt = async (outletId: string, day: string) => {
    const { data } = await db.from("assignments")
      .select("member_id, members!inner(account_status, activated_at)")
      .eq("status", "active").eq("assigned_outlet_id", outletId).lte("start_date", day)
      .or(`end_date.is.null,end_date.gte.${day}`)
      .eq("members.account_status", "active").not("members.activated_at", "is", null)
      .limit(20000);
    return { count: new Set((data ?? []).map((r) => r.member_id)).size };
  };
  const payQ = db.from("payments").select("id", { count: "exact", head: true }).eq("status", "awaiting_verification");

  const [daily, week, month, holders, packages, members, expiring, payments, feedback, events, recent] = await Promise.all([
    db.rpc("report_daily", { p_from: today, p_to: today, p_outlet: outletArg }),
    db.rpc("report_daily", { p_from: addDays(today, -6), p_to: today, p_outlet: outletArg }),
    db.rpc("report_daily", { p_from: addDays(today, -29), p_to: today, p_outlet: outletArg }),
    // Pemegang aktif per paket: dihitung di sini (skala puluhan ribu baris masih ringan).
    db.from("assignments").select("package_id").eq("status", "active").lte("start_date", today)
      .or(`end_date.is.null,end_date.gte.${today}`).in("assigned_outlet_id", scopeIds).limit(20000),
    db.from("packages").select("id, name, package_templates(name), package_outlets(outlet_id)").eq("status", "active").order("name"),
    outletArg ? activeMembersAt(outletArg, today) : memberQ,
    db.from("assignments").select("id, end_date, members(id, name), packages(name)").eq("status", "active")
      .gte("end_date", today).lte("end_date", addDays(today, 5)).in("assigned_outlet_id", scopeIds).order("end_date").limit(50),
    isSuper ? (picked ? payQ.eq("outlet_id", picked.id) : payQ) : Promise.resolve({ count: 0 }),
    isSuper ? db.from("feedback").select("id", { count: "exact", head: true }).eq("status", "new") : Promise.resolve({ count: 0 }),
    db.from("events").select("id, title, starts_at, seat_quota").eq("status", "published").gte("ends_at", new Date().toISOString())
      .in("outlet_id", scopeIds).order("starts_at").limit(5),
    db.from("usage_logs").select("id, result, reject_code, created_at, cancelled_at, members(name), assignments(packages(name)), outlets(name)")
      .eq("kind", "claim").eq("local_date", today).in("outlet_id", scopeIds).order("created_at", { ascending: false }).limit(8),
  ]);

  const rows = (daily.data ?? []) as Daily[];
  const sum = (k: keyof Daily, list: Daily[]) => list.reduce((n, r) => n + Number(r[k]), 0);
  const claimsByRange = { 1: sum("claims", rows), 7: sum("claims", (week.data ?? []) as Daily[]), 30: sum("claims", (month.data ?? []) as Daily[]) };
  const exp = (expiring.data ?? []) as unknown as Expiring[];
  const claims = (recent.data ?? []) as unknown as ClaimRow[];

  const holderCount = new Map<string, number>();
  for (const h of (holders.data ?? []) as { package_id: string }[]) holderCount.set(h.package_id, (holderCount.get(h.package_id) ?? 0) + 1);
  const pkgRows = ((packages.data ?? []) as unknown as PackageRow[])
    .filter((p) => !picked && isSuper ? true : p.package_outlets.some((o) => scopeIds.includes(o.outlet_id)))
    .map((p) => ({ id: p.id, name: p.name, kind: p.package_templates?.name ?? "Kustom", n: holderCount.get(p.id) ?? 0 }))
    .sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
  const maxHolders = Math.max(1, ...pkgRows.map((p) => p.n));

  const href = (r: number) => { const q = new URLSearchParams(); if (picked) q.set("outlet", picked.id); if (r !== 1) q.set("range", String(r)); const s = q.toString(); return s ? `/admin?${s}` : "/admin"; };

  const pending: { label: string; n: number; text: string; to: string }[] = [
    ...(isSuper ? [{ label: "Transfer menunggu cek", n: payments.count ?? 0, text: (payments.count ?? 0) ? "Perlu diverifikasi" : "Semua transfer telah diverifikasi", to: "/admin/pembayaran" }] : []),
    { label: "Paket habis ≤5 hari", n: exp.length, text: exp.length ? "Tawarkan perpanjangan ke member" : "Tidak ada paket mendekati kedaluwarsa", to: "#habis" },
    ...(isSuper ? [{ label: "Masukan baru", n: feedback.count ?? 0, text: (feedback.count ?? 0) ? "Belum direspons" : "Semua masukan telah direspons", to: "/admin/masukan" }] : []),
  ];
  const pendingTotal = pending.reduce((n, p) => n + p.n, 0);
  const now = hhmm(new Date().toISOString());

  return (
    <div className="flex flex-col gap-6 lg:gap-8">
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4 border-b border-black/8 pb-6">
        <div className="flex min-w-0 flex-col gap-3">
          <h1 className="page-title">Dasbor</h1>
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-[15px] text-on-surface-variant">{shortDate(today)}</p>
            {isSuper && outlets.length > 1
              ? <Suspense fallback={<span className="admin-chip">{scopeLabel}</span>}><OutletPicker outlets={outlets.map((o) => ({ id: o.id, name: o.name }))} value={picked?.id ?? ""} /></Suspense>
              : <span className="admin-chip">{scopeLabel}</span>}
            <form action="/admin/member" role="search" className="relative">
              <label className="sr-only" htmlFor="dash-q">Cari member</label>
              <Icon name="cari" size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-on-surface-variant" />
              <input id="dash-q" name="q" type="search" placeholder="Cari nama atau nomor HP member" className="admin-chip w-[260px] max-w-full cursor-text pl-10" maxLength={60} />
            </form>
          </div>
        </div>
        <div className="grid w-full grid-cols-2 gap-3 sm:flex sm:w-auto">
          <Link href="/admin/member/baru" className="admin-btn admin-btn-outline"><Icon name="tambah" size={18} />Undang member</Link>
          <Link href="/admin/scan" className="admin-btn admin-btn-dark"><Icon name="scan" size={18} />Scan member</Link>
        </div>
      </header>

      <dl className="card grid grid-cols-2 overflow-hidden xl:grid-cols-4">
        <div className="flex flex-col justify-between gap-2 border-b border-r border-black/8 p-5 xl:border-b-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <dt className="text-[15px] font-medium">Klaim {range === 1 ? "hari ini" : `${range} hari`}:</dt>
            <nav aria-label="Rentang klaim" className="inline-flex items-center rounded-full bg-black/5 p-0.5 text-[12px] font-semibold">
              {RANGES.map((r) => (
                <Link key={r} href={href(r)} replace scroll={false} aria-current={r === range ? "true" : undefined}
                  className="rounded-full px-2.5 py-1 text-on-surface-variant aria-[current=true]:bg-primary aria-[current=true]:text-white">{r}H</Link>
              ))}
            </nav>
          </div>
          <dd className="text-[40px] font-bold leading-none tabular-nums">{claimsByRange[range]}</dd>
        </div>
        <div className="flex flex-col justify-between gap-2 border-b border-black/8 p-5 xl:border-b-0 xl:border-r">
          <dt className="text-[15px] font-medium">Kunjungan hari ini:</dt>
          <dd className="text-[40px] font-bold leading-none tabular-nums">{sum("visits", rows)}</dd>
        </div>
        <Link href="/admin/member" className="flex flex-col justify-between gap-2 border-r border-black/8 p-5 transition-colors hover:bg-black/[.02]">
          <dt className="text-[15px] font-medium">Member aktif:</dt>
          <dd className="text-[40px] font-bold leading-none tabular-nums">{members.count ?? 0}</dd>
        </Link>
        <Link href="/admin/klaim" className="flex flex-col justify-between gap-2 p-5 transition-colors hover:bg-black/[.02]">
          <dt className="text-[15px] font-medium">Ditolak hari ini:</dt>
          <dd className="text-[40px] font-bold leading-none tabular-nums">{sum("rejected", rows)}</dd>
        </Link>
      </dl>

      <div className="grid gap-6 lg:gap-8 xl:grid-cols-12">
        <div className="contents">
          <section aria-labelledby="pemegang" className="card min-w-0 p-5 md:p-6 xl:col-span-8 xl:col-start-1 xl:row-start-1">
            <h2 id="pemegang" className="text-[19px] font-semibold normal-case">Pemegang aktif per paket</h2>
            {pkgRows.length === 0 ? <p className="mt-4 text-[15px] text-on-surface-variant">Belum ada paket aktif di {scopeLabel.toLowerCase()}.</p> : (
              <div className="relative mt-4 overflow-x-auto">
                <table className="dash-table w-full min-w-[480px] text-left">
                  <thead><tr><th>Nama paket</th><th>Jenis</th><th className="text-right">Aktif</th><th className="w-[140px]"><span className="sr-only">Porsi</span></th></tr></thead>
                  <tbody>
                    {pkgRows.map((p) => (
                      <tr key={p.id}>
                        <td><Link href={`/admin/paket/${p.id}`} className="font-medium hover:underline">{p.name}</Link></td>
                        <td className="text-on-surface-variant">{p.kind}</td>
                        <td className="text-right tabular-nums">{p.n}</td>
                        <td><span className="block h-1.5 w-full rounded-full bg-black/8"><span className="block h-full rounded-full bg-primary" style={{ width: `${(p.n / maxHolders) * 100}%` }} /></span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section aria-labelledby="log" className="card min-w-0 p-5 md:p-6 xl:col-span-8 xl:col-start-1 xl:row-start-2">
            <div className="flex items-baseline justify-between gap-4">
              <h2 id="log" className="text-[19px] font-semibold normal-case">Log klaim terbaru</h2>
              <Link href="/admin/klaim" className="text-[14px] font-semibold underline underline-offset-4">Lihat semua</Link>
            </div>
            {claims.length === 0 ? (
              <div className="mt-4 flex items-center gap-4 border-t border-black/8 pt-5">
                <span className="grid size-12 shrink-0 place-items-center rounded-xl border border-black/10 text-on-surface-variant"><Icon name="scan" size={22} /></span>
                <p className="min-w-0">
                  <span className="block font-semibold">Belum ada riwayat klaim hari ini ({fmtDate(today)})</span>
                  <span className="block text-[14px] text-on-surface-variant">Menunggu aktivitas scan member di outlet</span>
                </p>
              </div>
            ) : (
              <div className="relative mt-4 overflow-x-auto">
                <table className="dash-table w-full min-w-[560px] text-left">
                  <thead><tr><th>Waktu</th><th>Member</th><th>Paket</th><th>Outlet</th><th>Status</th></tr></thead>
                  <tbody>
                    {claims.map((c) => (
                      <tr key={c.id}>
                        <td className="tabular-nums text-on-surface-variant">{hhmm(c.created_at)}</td>
                        <td className="font-medium">{c.members?.name ?? "—"}</td>
                        <td>{c.assignments?.packages.name ?? "—"}</td>
                        <td className="text-on-surface-variant">{c.outlets?.name ?? "—"}</td>
                        <td><Status c={c} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {isSuper && rows.length > 1 && (
            <section aria-labelledby="outlet" className="card min-w-0 p-5 md:p-6 xl:col-span-8 xl:col-start-1 xl:row-start-3">
              <h2 id="outlet" className="text-[19px] font-semibold normal-case">Per outlet hari ini</h2>
              <div className="relative mt-4 overflow-x-auto">
                <table className="dash-table w-full min-w-[420px] text-left">
                  <thead><tr><th>Outlet</th><th className="text-right">Klaim</th><th className="text-right">Kunjungan</th><th className="text-right">Ditolak</th></tr></thead>
                  <tbody>{rows.map((r) => (
                    <tr key={r.outlet_id}><td className="font-medium">{r.outlet}</td><td className="text-right tabular-nums">{r.claims}</td><td className="text-right tabular-nums">{r.visits}</td><td className="text-right tabular-nums">{r.rejected}</td></tr>
                  ))}</tbody>
                </table>
              </div>
            </section>
          )}
        </div>

        <div className="contents">
          <section aria-labelledby="tindakan" className="card min-w-0 p-5 md:p-6 xl:col-span-4 xl:col-start-9 xl:row-start-1">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="tindakan" className="text-[19px] font-semibold normal-case">Perlu tindakan</h2>
                <p className="text-[14px] text-on-surface-variant">Antrean tindakan operasional</p>
              </div>
              <span className="rounded-full bg-black/5 px-3 py-1 text-[12px] font-semibold">{pendingTotal} tertunda</span>
            </div>
            <div className="mt-4 overflow-hidden rounded-xl border border-black/10">
              <ul className="divide-y divide-black/8">
                {pending.map((p) => (
                  <li key={p.label}>
                    <Link href={p.to} className="flex items-center justify-between gap-3 px-4 py-3.5 text-[15px] font-medium transition-colors hover:bg-black/[.03]">
                      <span className="min-w-0">{p.label} <span className="text-on-surface-variant">· {p.n}</span></span>
                      <Icon name="panah" size={18} className="shrink-0" />
                    </Link>
                  </li>
                ))}
              </ul>
              <p className={`flex items-center gap-2 px-4 py-3 text-[15px] font-medium ${pendingTotal ? "bg-amber-50 text-amber-900" : "bg-emerald-50 text-emerald-800"}`}>
                <Icon name="centang" size={18} />{pendingTotal ? `${pendingTotal} hal perlu dicek` : "Semua operasional lancar"}
              </p>
            </div>
            <p className="mt-3 text-[13px] text-on-surface-variant">Terakhir diperbarui: {now} · {scopeLabel}</p>
          </section>

          <section id="habis" aria-labelledby="habis-h" className="card min-w-0 scroll-mt-6 p-5 md:p-6 xl:col-span-4 xl:col-start-9 xl:row-start-2">
            <h2 id="habis-h" className="text-[19px] font-semibold normal-case">Paket hampir habis</h2>
            {exp.length === 0 ? <p className="mt-3 text-[15px] text-on-surface-variant">Tidak ada paket yang habis dalam 5 hari.</p> : (
              <ul className="mt-3 flex flex-col text-[15px]">
                {exp.slice(0, 8).map((a) => (
                  <li key={a.id} className="border-t border-black/8 first:border-t-0">
                    <Link href={`/admin/member/${a.members.id}`} className="flex items-baseline justify-between gap-3 py-2.5 hover:underline">
                      <span className="min-w-0 truncate">{a.members.name} <span className="text-on-surface-variant">· {a.packages.name}</span></span>
                      <span className="shrink-0 text-[13px] font-semibold">{a.end_date === today ? "Hari ini" : fmtDate(a.end_date)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {exp.length > 8 && <p className="mt-2 text-[13px] text-on-surface-variant">dan {exp.length - 8} lainnya</p>}
          </section>

          <section aria-labelledby="ev" className="card min-w-0 p-5 md:p-6 xl:col-span-4 xl:col-start-9 xl:row-start-3">
            <div className="flex items-center justify-between gap-3">
              <h2 id="ev" className="text-[19px] font-semibold normal-case">Event mendatang</h2>
              {isSuper && <Link href="/admin/event" className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-on-surface-variant hover:text-on-surface"><Icon name="tambah" size={16} />Buat event</Link>}
            </div>
            {(events.data ?? []).length === 0 ? <p className="mt-3 text-[15px] text-on-surface-variant">Tidak ada event terjadwal.</p> : (
              <ul className="mt-3 flex flex-col text-[15px]">
                {(events.data ?? []).map((e) => (
                  <li key={e.id} className="border-t border-black/8 first:border-t-0">
                    <Link href={isSuper ? `/admin/event/${e.id}` : "/admin/checkin"} className="flex items-baseline justify-between gap-3 py-2.5 hover:underline">
                      <span className="min-w-0 truncate">{e.title}</span>
                      <span className="shrink-0 text-[13px] font-semibold">{new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" }).format(new Date(e.starts_at))}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
