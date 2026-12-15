import { wibToday } from "@/lib/dates";

// Paket member yang sedang berjalan atau terjadwal (dipakai Beranda, Kartu, dan Paket).
export type PackageRow = {
  id: string; status: string; start_date: string; end_date: string | null;
  packages: { name: string }; outlets: { name: string; city: string | null };
};

export const PACKAGE_SELECT = "id, status, start_date, end_date, packages!inner(name), outlets!assignments_assigned_outlet_id_fkey(name, city)";

// Paket privilege (kartu) ditampilkan sebagai tier member.
export const TIERS = ["Platinum", "Gold", "Silver"];

const fmt = (d: string) => new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(d + "T00:00:00Z"));

// Penanda paket hampir habis mulai H-5 (sama dengan pengingat inbox).
export function daysLeft(r: PackageRow): number | null {
  if (r.status !== "active" || !r.end_date) return null;
  const days = Math.round((Date.parse(`${r.end_date}T00:00:00Z`) - Date.parse(`${wibToday()}T00:00:00Z`)) / 864e5);
  return days >= 0 && days <= 5 ? days : null;
}

export function packageStatus(r: PackageRow) {
  const left = daysLeft(r);
  return r.status === "scheduled" ? `Mulai ${fmt(r.start_date)}`
    : left === 0 ? "Hari terakhir"
    : left !== null ? `Habis ${left} hari lagi`
    : r.end_date ? `S.d. ${fmt(r.end_date)}` : "Tanpa batas";
}
