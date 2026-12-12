// Aturan kuota klaim yang sama untuk layar staff dan aplikasi member.
// Hanya petunjuk tampilan: keputusan akhir tetap di fungsi database claim_benefit.

export type QuotaParams = {
  max_per_day: number; max_total: number | null; days: number[];
  block_public_holidays: boolean; time_from: string | null; time_to: string | null;
};

export type WibNow = { date: string; time: string; dow: number };

// Tanggal, jam (HH:MM), dan hari (0 = Minggu) saat ini di WIB.
export function wibNow(at = new Date()): WibNow {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short", hourCycle: "h23",
  }).formatToParts(at).map((p) => [p.type, p.value]));
  const dow = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(parts.weekday);
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}`, dow };
}

// Kode alasan kalau blok ini tidak bisa diklaim sekarang, atau null.
export function quotaBlocked(p: QuotaParams, now: WibNow, usedToday: number, usedTotal: number, isHoliday: boolean): string | null {
  if (!p.days.includes(now.dow)) return "NOT_ALLOWED_DAY";
  if (p.block_public_holidays && isHoliday) return "HOLIDAY";
  if (p.time_from && p.time_to && (now.time < p.time_from || now.time >= p.time_to)) return "OUTSIDE_HOURS";
  if (usedToday >= p.max_per_day) return "DAILY_LIMIT";
  if (p.max_total !== null && usedTotal >= p.max_total) return "TOTAL_LIMIT";
  return null;
}

// Kalimat untuk member (bukan untuk staff).
export function memberQuotaNote(code: string | null, p: QuotaParams, now: WibNow): string {
  const t = (s: string) => s.replace(":", ".");
  switch (code) {
    case null: return "Bisa diklaim sekarang";
    case "NOT_ALLOWED_DAY": return "Tidak berlaku hari ini";
    case "HOLIDAY": return "Tidak berlaku di libur nasional";
    case "OUTSIDE_HOURS": return p.time_from && now.time < p.time_from ? `Bisa diklaim mulai ${t(p.time_from)} WIB` : "Jam klaim hari ini sudah lewat";
    case "DAILY_LIMIT": return "Kuota hari ini sudah terpakai";
    case "TOTAL_LIMIT": return "Kuota paket sudah habis";
    default: return "";
  }
}
