// Urutan dan jenis tombol menu di layar klaim kasir.
// Jenis diambil dari teks kategori menu yang sudah ada (menu_items.category),
// tanpa kolom baru: kategori yang tidak dikenali masuk "lainnya".

export type MenuKind = "drink" | "food" | "other";

const DRINK = /kopi|coffee|espresso|latte|teh|tea|matcha|minum|drink|beverage|jus|juice|susu|milk|soda|smoothie|cokelat|coklat|chocolate/i;
const FOOD = /makan|food|snack|camilan|pastry|pastri|roti|bread|kue|cake|dessert|meal|nasi|mie|pasta|sandwich|toast|croissant/i;

export function menuKind(category: string | null | undefined): MenuKind {
  const c = (category ?? "").trim();
  if (!c) return "other";
  if (DRINK.test(c)) return "drink";
  if (FOOD.test(c)) return "food";
  return "other";
}

// Paling sering diklaim di outlet ini tampil lebih dulu; sisanya urut nama.
export function orderMenus<T extends { id: string; name: string }>(menus: T[], counts: Map<string, number>): T[] {
  return [...menus].sort((a, b) => (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0) || a.name.localeCompare(b.name));
}
