import type { Metadata } from "next";
import Link from "next/link";
import { addDays, fmtDate, wibToday } from "@/lib/dates";
import { manageableOutlets, outletLabel } from "@/lib/outlets";
import { requireStaff } from "@/lib/staff";
import { adminClient } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "Dasbor · Admin Samsara", robots: { index: false } };
export const instant = false;

type Daily = { outlet_id: string; outlet: string; claims: number; visits: number; rejected: number; cancelled: number; members: number };
type Expiring = { id: string; end_date: string; members: { id: string; name: string }; packages: { name: string } };

export default async function AdminHome() {
  const staff = await requireStaff();
  const isSuper = staff.role === "superadmin";
  const outlets = await manageableOutlets(staff);
  const outletIds = outlets.map((o) => o.id);
  const today = wibToday();
  const db = adminClient();

  const [daily, week, month, holders, members, expiring, payments, feedback, events] = await Promise.all([
    db.rpc("report_daily", { p_from: today, p_to: today, p_outlet: isSuper ? null : staff.outlet_id }),
    db.rpc("report_daily", { p_from: addDays(today, -6), p_to: today, p_outlet: isSuper ? null : staff.outlet_id }),
    db.rpc("report_daily", { p_from: addDays(today, -29), p_to: today, p_outlet: isSuper ? null : staff.outlet_id }),
    // Pemegang aktif per paket: dihitung di sini (skala puluhan ribu baris masih ringan).
    db.from("assignments").select("package_id, packages(name)").eq("status", "active").lte("start_date", today)
      .or(`end_date.is.null,end_date.gte.${today}`).in("assigned_outlet_id", outletIds).limit(20000),
    isSuper
      ? db.from("members").select("id", { count: "exact", head: true }).eq("account_status", "active").not("activated_at", "is", null)
      : db.from("members").select("id", { count: "exact", head: true }).eq("account_status", "active").not("activated_at", "is", null).eq("invited_outlet_id", staff.outlet_id!),
    db.from("assignments").select("id, end_date, members(id, name), packages(name)").eq("status", "active")
      .gte("end_date", today).lte("end_date", addDays(today, 5)).in("assigned_outlet_id", outletIds).order("end_date").limit(15),
    isSuper ? db.from("payments").select("id", { count: "exact", head: true }).eq("status", "awaiting_verification") : Promise.resolve({ count: 0 }),
    isSuper ? db.from("feedback").select("id", { count: "exact", head: true }).eq("status", "new") : Promise.resolve({ count: 0 }),
    db.from("events").select("id, title, starts_at, seat_quota").eq("status", "published").gte("ends_at", new Date().toISOString())
      .in("outlet_id", outletIds).order("starts_at").limit(5),
  ]);

  const rows = (daily.data ?? []) as Daily[];
  const sum = (k: keyof Daily, list: Daily[]) => list.reduce((n, r) => n + Number(r[k]), 0);
  const weekRows = (week.data ?? []) as Daily[];
  const monthRows = (month.data ?? []) as Daily[];
  const exp = (expiring.data ?? []) as unknown as Expiring[];
  const byPackage = new Map<string, number>();
  for (const h of (holders.data ?? []) as unknown as { packages: { name: string } }[]) {
    byPackage.set(h.packages.name, (byPackage.get(h.packages.name) ?? 0) + 1);
  }
  const holderRows = [...byPackage].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));

  const tiles: [string, string | number, string?][] = [
    ["Klaim hari ini", sum("claims", rows), "/admin/klaim"],
    ["Kunjungan hari ini", sum("visits", rows), "/admin/klaim"],
    ["Ditolak hari ini", sum("rejected", rows), "/admin/klaim"],
    ["Klaim 7 hari", sum("claims", weekRows)],
    ["Klaim 30 hari", sum("claims", monthRows)],
    ["Member aktif", members.count ?? 0, "/admin/member"],
    ["Paket habis ≤5 hari", exp.length],
    ...(isSuper ? [["Transfer menunggu cek", payments.count ?? 0, "/admin/pembayaran"], ["Masukan baru", feedback.count ?? 0, "/admin/masukan"]] as [string, number, string][] : []),
  ];

  return (
    <div className="flex flex-col gap-12">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <p className="label label-accent">{fmtDate(today)} · {isSuper ? "Semua outlet" : outlets.map(outletLabel).join(", ")}</p>
          <h1 className="page-title">Dasbor</h1>
        </div>
        <div className="flex gap-3">
          <Link href="/admin/scan" className="btn btn-dark !w-auto px-6">Scan member</Link>
          <Link href="/admin/member/baru" className="btn btn-outline !w-auto px-6">Undang member</Link>
        </div>
      </header>

      <dl className="grid grid-cols-2 gap-px bg-outline-variant md:grid-cols-4">
        {tiles.map(([label, value, href]) => {
          const body = (<><dt className="label">{label}</dt><dd className="mt-2 font-mono text-[32px] font-bold leading-none">{value}</dd></>);
          return href
            ? <Link key={label} href={href} className="bg-surface p-5 hover:bg-surface-low">{body}</Link>
            : <div key={label} className="bg-surface p-5">{body}</div>;
        })}
      </dl>

      <section className="flex flex-col gap-3" aria-labelledby="pemegang">
        <h2 id="pemegang" className="section-title">Pemegang aktif per paket</h2>
        {holderRows.length === 0 ? <p className="text-sm text-on-surface-variant">Belum ada paket yang sedang berjalan.</p> : (
          <ul className="lined max-w-xl">
            {holderRows.map(([name, n]) => (
              <li key={name} className="flex items-baseline justify-between gap-4 py-3">
                <span className="font-semibold uppercase">{name}</span>
                <span className="font-mono text-[15px] tabular-nums">{n} member</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="grid gap-12 lg:grid-cols-2">
        <section className="flex flex-col gap-3" aria-labelledby="outlet">
          <h2 id="outlet" className="section-title">Per outlet hari ini</h2>
          {rows.length === 0 ? <p className="text-on-surface-variant">Belum ada scan hari ini.</p> : (
            <table className="w-full text-left text-[15px]">
              <thead className="label"><tr><th className="py-2 font-normal">Outlet</th><th className="font-normal">Klaim</th><th className="font-normal">Kunjungan</th><th className="font-normal">Ditolak</th></tr></thead>
              <tbody>{rows.map((r) => (
                <tr key={r.outlet_id} className="border-t border-outline-variant"><td className="py-2">{r.outlet}</td><td>{r.claims}</td><td>{r.visits}</td><td>{r.rejected}</td></tr>
              ))}</tbody>
            </table>
          )}
        </section>

        <section className="flex flex-col gap-3" aria-labelledby="habis">
          <h2 id="habis" className="section-title">Paket hampir habis</h2>
          {exp.length === 0 ? <p className="text-on-surface-variant">Tidak ada paket yang habis dalam 5 hari.</p> : (
            <ul className="lined text-[15px]">
              {exp.map((a) => (
                <li key={a.id}>
                  <Link href={`/admin/member/${a.members.id}`} className="flex justify-between gap-4 py-2 hover:bg-surface-low">
                    <span>{a.members.name} <span className="text-on-surface-variant">· {a.packages.name}</span></span>
                    <span className="label">{a.end_date === today ? "Hari ini" : fmtDate(a.end_date)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="flex flex-col gap-3" aria-labelledby="ev">
          <h2 id="ev" className="section-title">Event mendatang</h2>
          {(events.data ?? []).length === 0 ? <p className="text-on-surface-variant">Tidak ada event terjadwal.</p> : (
            <ul className="lined text-[15px]">
              {(events.data ?? []).map((e) => (
                <li key={e.id}>
                  <Link href={isSuper ? `/admin/event/${e.id}` : "/admin/checkin"} className="flex justify-between gap-4 py-2 hover:bg-surface-low">
                    <span>{e.title}</span>
                    <span className="label">{new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" }).format(new Date(e.starts_at))}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
