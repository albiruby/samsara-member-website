import Link from "next/link";
import type { UsageItem } from "@/lib/member";

const dayFmt = new Intl.DateTimeFormat("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Jakarta" });
const timeFmt = new Intl.DateTimeFormat("id-ID", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" });

// Pemakaian dikelompokkan per tanggal (WIB), terbaru di atas.
export function UsageList({ items, showPackage = true, empty }: { items: UsageItem[]; showPackage?: boolean; empty: string }) {
  if (!items.length) {
    return <p className="border border-dashed border-outline-variant p-4 text-sm text-on-surface-variant">{empty}</p>;
  }
  const groups = new Map<string, UsageItem[]>();
  for (const u of items) {
    const day = dayFmt.format(new Date(u.at));
    groups.set(day, [...(groups.get(day) ?? []), u]);
  }
  return (
    <div className="flex flex-col gap-6">
      {[...groups].map(([day, list]) => (
        <section key={day} className="flex flex-col gap-1">
          <h3 className="label">{day}</h3>
          <ul className="lined">
            {list.map((u) => (
              <li key={u.id} className={`grid grid-cols-[3.25rem_1fr_auto] items-baseline gap-x-3 py-3 ${u.cancelled ? "opacity-60" : ""}`}>
                <span className="font-mono text-[13px] tabular-nums">{timeFmt.format(new Date(u.at))}</span>
                <span className="min-w-0">
                  <b className={`font-semibold ${u.cancelled ? "line-through" : ""}`}>{u.kind === "visit" ? "Kunjungan" : u.menu ?? "Klaim"}</b>
                  <span className="block text-sm text-on-surface-variant">
                    {u.outlet}
                    {showPackage && u.packageName && (
                      <> · {u.assignmentId ? <Link href={`/paket/${u.assignmentId}`} className="underline-offset-2 hover:underline">{u.packageName}</Link> : u.packageName}</>
                    )}
                  </span>
                </span>
                <span className="label text-right">{u.cancelled ? "Dibatalkan" : u.kind === "visit" ? "Kunjungan" : "Klaim"}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
