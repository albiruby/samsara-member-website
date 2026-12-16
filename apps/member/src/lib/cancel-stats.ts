// Ringkasan pembatalan klaim per kasir: berapa transaksi yang dicatat kasir itu
// (klaim dan kunjungan yang berhasil) dan berapa yang kemudian dibatalkan.

export type CancelLog = { outlet_id: string; staff_id: string; cancelled_at: string | null };
export type CancelRow = { outlet: string; staff: string; recorded: number; cancelled: number; rate: string };

export function summarizeCancellations(logs: CancelLog[], staffName: Map<string, string>, outletName: Map<string, string>): CancelRow[] {
  const by = new Map<string, { outlet: string; staff: string; recorded: number; cancelled: number }>();
  for (const l of logs) {
    const key = `${l.outlet_id}:${l.staff_id}`;
    const row = by.get(key) ?? { outlet: outletName.get(l.outlet_id) ?? "-", staff: staffName.get(l.staff_id) ?? "-", recorded: 0, cancelled: 0 };
    row.recorded++;
    if (l.cancelled_at) row.cancelled++;
    by.set(key, row);
  }
  return [...by.values()]
    .map((r) => ({ ...r, rate: r.recorded ? `${Math.round((r.cancelled / r.recorded) * 100)}%` : "–" }))
    .sort((a, b) => b.cancelled - a.cancelled || b.cancelled / b.recorded - a.cancelled / a.recorded || a.outlet.localeCompare(b.outlet) || a.staff.localeCompare(b.staff));
}
