import type { UsageItem } from "@/lib/member";

// Format tampilan riwayat pemakaian member, semua dalam WIB.
const TZ = "Asia/Jakarta";
const day = new Intl.DateTimeFormat("id-ID", { weekday: "long", timeZone: TZ });
const dayShort = new Intl.DateTimeFormat("id-ID", { weekday: "short", timeZone: TZ });
const date = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: TZ });
const dateShort = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", timeZone: TZ });
const time = new Intl.DateTimeFormat("id-ID", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: TZ });
const month = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", timeZone: TZ });

export function whenParts(iso: string) {
  const d = new Date(iso);
  return { day: day.format(d), date: date.format(d), time: time.format(d) };
}

// "Sel, 9 Des · 14.20"
export function whenShort(iso: string) {
  const d = new Date(iso);
  return `${dayShort.format(d)}, ${dateShort.format(d)} · ${time.format(d)}`;
}

export type PackageUsage = { key: string; assignmentId: string | null; name: string; claims: number; visits: number; last: string };

export type UsageStats = {
  claims: number; visits: number; cancelled: number; claimsThisMonth: number;
  last: string | null; byPackage: PackageUsage[];
};

// Yang dibatalkan tidak dihitung sebagai pemakaian. Daftar masuk dari yang terbaru.
export function usageStats(items: UsageItem[]): UsageStats {
  const thisMonth = month.format(new Date());
  const by = new Map<string, PackageUsage>();
  let claims = 0, visits = 0, cancelled = 0, claimsThisMonth = 0;
  for (const u of items) {
    if (u.cancelled) { cancelled++; continue; }
    if (u.kind === "claim") { claims++; if (month.format(new Date(u.at)) === thisMonth) claimsThisMonth++; } else visits++;
    const key = u.assignmentId ?? u.packageName ?? "lain";
    const row = by.get(key) ?? { key, assignmentId: u.assignmentId, name: u.packageName ?? "Tanpa paket", claims: 0, visits: 0, last: u.at };
    if (u.kind === "claim") row.claims++; else row.visits++;
    if (u.at > row.last) row.last = u.at;
    by.set(key, row);
  }
  const live = items.find((u) => !u.cancelled);
  return { claims, visits, cancelled, claimsThisMonth, last: live?.at ?? null, byPackage: [...by.values()].sort((a, b) => (a.last < b.last ? 1 : -1)) };
}
