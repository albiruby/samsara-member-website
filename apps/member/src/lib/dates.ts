// Tanggal kalender WIB dalam format YYYY-MM-DD (kolom date di database).
export const wibToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());

export function addDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// Akhir masa berlaku: hari mulai dihitung hari pertama (30 hari dari 1 Des = 30 Des).
export const endFor = (start: string, durationDays: number | null) => (durationDays === null ? null : addDays(start, durationDays - 1));

export const fmtDate = (isoDate: string) =>
  new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${isoDate}T00:00:00Z`));
