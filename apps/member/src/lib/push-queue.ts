// Aturan antrean Web Push. Dipisah dari push.ts (server-only) supaya bisa dites.

// Kabar yang telat lebih dari 6 jam tidak dikirim lagi; sudah basi untuk member.
export const QUEUE_TTL_MS = 6 * 60 * 60 * 1000;

// Batas bawah push_after untuk antrean yang masih layak kirim.
export function queueCutoff(now: Date, ttl = QUEUE_TTL_MS): string {
  return new Date(now.getTime() - ttl).toISOString();
}

// Hanya kabar milik member yang punya perangkat aktif yang boleh diklaim.
// Kabar member tanpa perangkat dibiarkan mengantre (maksimal 6 jam) sampai
// HP-nya mendaftar lagi, lalu kedaluwarsa tanpa dikirim terlambat.
export function sendableIds<T extends { id: string; member_id: string }>(
  rows: readonly T[],
  memberIdsWithDevice: Iterable<string>,
): string[] {
  const have = new Set(memberIdsWithDevice);
  return rows.filter((r) => have.has(r.member_id)).map((r) => r.id);
}
