import { BadgePercent, DoorOpen } from "lucide-react";
import type { UsageItem } from "@/lib/member";

const TZ = "Asia/Jakarta";
const when = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", timeZone: TZ });
const clock = new Intl.DateTimeFormat("id-ID", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: TZ });

export const usageTitle = (u: UsageItem) => (u.kind === "visit" ? "Kunjungan" : u.menu ?? "Klaim benefit");

function Badge({ u }: { u: UsageItem }) {
  const [text, tone] = u.cancelled ? ["Dibatalkan", "bg-canvas text-muted"]
    : u.kind === "visit" ? ["Kunjungan", "bg-brass-soft text-brass"] : ["Berhasil", "bg-pine-soft text-pine"];
  return <span className={`samsara-mono-label mt-1 inline-block rounded-md px-2 py-0.5 !text-[10px] ${tone}`}>{text}</span>;
}

// Baris riwayat: ikon, apa yang dipakai, paket & outlet, lalu tanggal-jam dan status.
export function UsageRows({ items }: { items: UsageItem[] }) {
  return (
    <ul className="divide-y divide-hairline">
      {items.map((u) => {
        const Icon = u.kind === "visit" ? DoorOpen : BadgePercent;
        const d = new Date(u.at);
        return (
          <li key={u.id} className={`flex items-center justify-between gap-3 p-4 ${u.cancelled ? "opacity-60" : ""}`}>
            <div className="flex min-w-0 items-center gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-full border border-hairline bg-canvas text-pine">
                <Icon className="size-4" strokeWidth={1.75} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className={`truncate text-sm font-bold text-pine ${u.cancelled ? "line-through" : ""}`}>{usageTitle(u)}</p>
                <p className="truncate text-xs text-muted">{[u.packageName, u.outlet].filter(Boolean).join(" · ")}</p>
              </div>
            </div>
            <div className="shrink-0 text-right">
              <p className="font-mono text-[11px] tabular-nums text-muted">{when.format(d)} · {clock.format(d)}</p>
              <Badge u={u} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
