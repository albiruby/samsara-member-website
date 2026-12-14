export type OutletLike = { name: string; city?: string | null; code?: string | null };

export const outletLabel = (o: Pick<OutletLike, "name" | "city">) => (o.city ? `${o.name} · ${o.city}` : o.name);

// "Samsara · Bogor", "Samsara - Bogor", dan "Samsara, Bogor" dianggap sama.
const SEPARATORS = /\s*[·•,–—-]\s*/g;
const normalize = (value: string) =>
  value.trim().toLowerCase().replace(SEPARATORS, " - ").replace(/\s+/g, " ");

// Mencocokkan isian bebas ke satu outlet: label lengkap, kode, atau nama yang unik.
// Nama yang dipakai lebih dari satu outlet (kota berbeda) harus ditulis lengkap dengan kotanya.
export function matchOutlet<T extends OutletLike>(outlets: T[], input: string): T | "ambiguous" | null {
  const q = normalize(input);
  if (!q) return null;

  const byLabel = outlets.find((o) => normalize(outletLabel(o)) === q);
  if (byLabel) return byLabel;

  const byCode = outlets.find((o) => o.code && normalize(o.code) === q);
  if (byCode) return byCode;

  const byName = outlets.filter((o) => normalize(o.name) === q);
  if (byName.length === 1) return byName[0];
  return byName.length > 1 ? "ambiguous" : null;
}
