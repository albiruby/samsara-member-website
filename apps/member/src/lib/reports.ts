import "server-only";
import { csvFile } from "@/lib/csv";
import { addDays, wibToday } from "@/lib/dates";
import { adminClient } from "@/lib/supabase/admin";

export type ReportKind = "daily" | "menu" | "events" | "packages";
export type Range = { from: string; to: string; outlet: string | null };

const DATE = /^\d{4}-\d{2}-\d{2}$/;

// Rentang dari query string; bawaan 30 hari terakhir, maksimal 366 hari.
export function readRange(sp: Record<string, string | string[] | undefined>): Range {
  const today = wibToday();
  let from = typeof sp.from === "string" && DATE.test(sp.from) ? sp.from : addDays(today, -29);
  let to = typeof sp.to === "string" && DATE.test(sp.to) ? sp.to : today;
  if (from > to) [from, to] = [to, from];
  if (from < addDays(to, -365)) from = addDays(to, -365);
  const outlet = typeof sp.outlet === "string" && /^[0-9a-f-]{36}$/.test(sp.outlet) ? sp.outlet : null;
  return { from, to, outlet };
}

export const COLUMNS: Record<ReportKind, [string, string][]> = {
  daily: [["day", "Tanggal"], ["outlet", "Outlet"], ["claims", "Klaim"], ["visits", "Kunjungan"], ["rejected", "Ditolak"], ["cancelled", "Dibatalkan"], ["members", "Member unik"]],
  menu: [["outlet", "Outlet"], ["menu", "Menu"], ["claims", "Klaim"]],
  events: [["title", "Event"], ["outlet", "Outlet"], ["starts_at", "Mulai"], ["status", "Status"], ["seat_quota", "Kuota"], ["invited", "Diundang"],
    ["going", "RSVP hadir"], ["going_seats", "Kursi terisi"], ["waitlisted", "Daftar tunggu"], ["not_going", "Tidak hadir"],
    ["attended", "Datang (RSVP)"], ["walk_in", "Walk-in"], ["guests_arrived", "Tamu datang"], ["feedback", "Mengisi feedback"]],
  packages: [["package", "Paket"], ["holders", "Pemegang aktif"], ["ended", "Berakhir di rentang"], ["renewed", "Diperpanjang"], ["renewal_rate", "Perpanjangan"],
    ["eligible", "Paket berlaku"], ["claimers", "Pernah klaim"], ["claim_rate", "Tingkat klaim"], ["claims", "Total klaim"]],
};

const pct = (n: number, d: number) => (d > 0 ? `${Math.round((n / d) * 100)}%` : "–");

// Retensi member: yang punya paket aktif di awal rentang dan masih punya di akhir rentang.
export async function retention(r: Range): Promise<{ base: number; kept: number }> {
  const { data, error } = await adminClient().rpc("report_retention", { p_from: r.from, p_to: r.to });
  if (error) console.error("laporan retensi gagal", error);
  const row = ((data ?? []) as { base: number; kept: number }[])[0];
  return { base: Number(row?.base ?? 0), kept: Number(row?.kept ?? 0) };
}

export async function runReport(kind: ReportKind, r: Range): Promise<Record<string, unknown>[]> {
  const db = adminClient();
  if (kind === "packages") {
    const { data, error } = await db.rpc("report_packages", { p_from: r.from, p_to: r.to });
    if (error) console.error("laporan paket gagal", error);
    return ((data ?? []) as Record<string, number | string | boolean>[]).map((x) => ({
      ...x,
      renewal_rate: pct(Number(x.renewed), Number(x.ended)),
      // tingkat klaim hanya berarti untuk paket yang punya kuota klaim (mis. Work Booster)
      claim_rate: x.has_quota ? pct(Number(x.claimers), Number(x.eligible)) : "–",
    }));
  }
  const { data, error } = kind === "events"
    ? await db.rpc("report_events", { p_from: r.from, p_to: r.to })
    : await db.rpc(kind === "daily" ? "report_daily" : "report_menu", { p_from: r.from, p_to: r.to, p_outlet: r.outlet });
  if (error) console.error("laporan gagal", kind, error);
  return (data ?? []) as Record<string, unknown>[];
}

export function toCsv(kind: ReportKind, rows: Record<string, unknown>[]): string {
  return csvFile(COLUMNS[kind], rows);
}
