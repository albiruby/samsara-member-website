import Link from "next/link";
import type { UsageItem } from "@/lib/member";
import { whenParts } from "@/lib/usage-stats";

const what = (u: UsageItem) => (u.kind === "visit" ? "Kunjungan" : u.menu ?? "Klaim");
const status = (u: UsageItem) => (u.cancelled ? "Dibatalkan" : u.kind === "visit" ? "Kunjungan" : "Klaim");

function PackageLink({ u }: { u: UsageItem }) {
  if (!u.packageName) return <>-</>;
  return u.assignmentId ? <Link href={`/paket/${u.assignmentId}`} className="underline-offset-2 hover:underline">{u.packageName}</Link> : <>{u.packageName}</>;
}

// Tabel pemakaian: hari, tanggal, jam, apa yang dipakai, paket, outlet. Di HP jadi daftar bertumpuk.
export function UsageTable({ items, showPackage = true, empty }: { items: UsageItem[]; showPackage?: boolean; empty: string }) {
  if (!items.length) {
    return <p className="border border-dashed border-outline-variant p-4 text-sm text-on-surface-variant">{empty}</p>;
  }
  return (
    <>
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full border-collapse text-left text-[15px]">
          <thead>
            <tr className="border-b-2 border-on-surface">
              {["Hari", "Tanggal", "Jam", "Aktivitas", ...(showPackage ? ["Paket"] : []), "Outlet", "Status"].map((h) => (
                <th key={h} scope="col" className="label whitespace-nowrap py-2 pr-4 font-normal">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {items.map((u) => {
              const w = whenParts(u.at);
              return (
                <tr key={u.id} className={`border-b border-outline-variant align-baseline ${u.cancelled ? "opacity-60" : ""}`}>
                  <td className="whitespace-nowrap py-3 pr-4">{w.day}</td>
                  <td className="whitespace-nowrap py-3 pr-4">{w.date}</td>
                  <td className="whitespace-nowrap py-3 pr-4 font-mono text-[13px] tabular-nums">{w.time} WIB</td>
                  <td className={`py-3 pr-4 font-semibold ${u.cancelled ? "line-through" : ""}`}>{what(u)}</td>
                  {showPackage && <td className="py-3 pr-4"><PackageLink u={u} /></td>}
                  <td className="py-3 pr-4">{u.outlet}</td>
                  <td className="label whitespace-nowrap py-3">{status(u)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <ul className="lined md:hidden">
        {items.map((u) => {
          const w = whenParts(u.at);
          return (
            <li key={u.id} className={`flex flex-col gap-1 py-3 ${u.cancelled ? "opacity-60" : ""}`}>
              <p className="label">{w.day}, {w.date} · <span className="tabular-nums">{w.time} WIB</span></p>
              <div className="flex items-baseline justify-between gap-3">
                <b className={`font-semibold ${u.cancelled ? "line-through" : ""}`}>{what(u)}</b>
                <span className="label shrink-0">{status(u)}</span>
              </div>
              <p className="text-sm text-on-surface-variant">
                {u.outlet}
                {showPackage && u.packageName && <> · <PackageLink u={u} /></>}
              </p>
            </li>
          );
        })}
      </ul>
    </>
  );
}
