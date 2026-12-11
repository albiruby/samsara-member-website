import { z } from "zod";

// Dipakai di server (validasi) dan di browser (pembuat paket, pratinjau), jadi tanpa "server-only".

export type BlockType = "discount" | "privilege" | "claim_quota";

export const BLOCK_LABEL: Record<BlockType, string> = {
  discount: "Diskon",
  privilege: "Privilege",
  claim_quota: "Kuota klaim",
};

export const BLOCK_HINT: Record<BlockType, string> = {
  discount: "Persen, semua menu atau kategori tertentu",
  privilege: "Teks yang tampil di layar staff saat scan",
  claim_quota: "Menu tertentu, per hari, hari dan jam",
};

// 0 = Minggu, sesuai EXTRACT(dow) di Postgres.
export const DAY_SHORT = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Jam harus berformat 08:00.");

export const DiscountParams = z.object({
  percent: z.number().int().min(1, "Diskon minimal 1%.").max(100, "Diskon maksimal 100%."),
  applies_to: z.enum(["all", "categories"]),
  categories: z.array(z.string().min(1)).optional(),
}).refine((p) => p.applies_to === "all" || (p.categories?.length ?? 0) > 0, "Pilih minimal satu kategori untuk diskon.");

export const PrivilegeParams = z.object({
  text: z.string().trim().min(2, "Isi teks privilege.").max(120, "Teks privilege maksimal 120 huruf."),
  area: z.string().trim().max(60).nullable(),
});

export const ClaimQuotaParams = z.object({
  max_per_day: z.number().int().min(1, "Maks per hari minimal 1.").max(20),
  max_total: z.number().int().min(1, "Maks total minimal 1.").max(1000).nullable(),
  days: z.array(z.number().int().min(0).max(6)).min(1, "Pilih minimal satu hari klaim."),
  block_public_holidays: z.boolean(),
  time_from: hhmm.nullable(),
  time_to: hhmm.nullable(),
}).refine((p) => (p.time_from === null) === (p.time_to === null), "Isi jam mulai dan jam akhir, atau kosongkan keduanya.")
  .refine((p) => p.time_from === null || p.time_to === null || p.time_from < p.time_to, "Jam akhir harus setelah jam mulai.");

export const Block = z.discriminatedUnion("type", [
  z.object({ type: z.literal("discount"), params: DiscountParams }),
  z.object({ type: z.literal("privilege"), params: PrivilegeParams }),
  z.object({ type: z.literal("claim_quota"), params: ClaimQuotaParams, menu_item_ids: z.array(z.uuid()).min(1, "Pilih minimal satu menu yang bisa diklaim.") }),
]);
export type Block = z.infer<typeof Block>;

export const PackageDraft = z.object({
  name: z.string().trim().min(2, "Nama paket minimal 2 huruf.").max(60, "Nama paket maksimal 60 huruf."),
  description: z.string().trim().max(300, "Deskripsi maksimal 300 huruf."),
  terms: z.string().trim().max(2000, "Syarat maksimal 2000 huruf."),
  price_idr: z.number().int().min(0, "Harga tidak boleh minus.").max(100_000_000),
  duration_days: z.number().int().min(1, "Durasi minimal 1 hari.").max(3650).nullable(),
  outlet_ids: z.array(z.uuid()).min(1, "Pilih minimal satu outlet."),
  blocks: z.array(Block).max(12, "Maksimal 12 blok per paket."),
});
export type PackageDraft = z.infer<typeof PackageDraft>;

// Syarat tambahan sebelum paket boleh diterbitkan.
export function publishProblems(d: PackageDraft): string[] {
  const out: string[] = [];
  if (!d.blocks.length) out.push("Tambahkan minimal satu blok benefit.");
  if (!d.terms) out.push("Isi syarat dan ketentuan.");
  if (d.blocks.filter((b) => b.type === "discount").length > 1) out.push("Satu paket hanya boleh punya satu blok diskon.");
  return out;
}

export const rupiah = (n: number) => (n === 0 ? "Gratis" : "Rp " + new Intl.NumberFormat("id-ID").format(n));

export const durationLabel = (days: number | null) => (days === null ? "Tanpa batas waktu" : `${days} hari`);

// "Sen–Jum", "Setiap hari", "Sen, Rab, Jum"
export function daysLabel(days: number[]): string {
  const sorted = WEEK_ORDER.filter((d) => days.includes(d));
  if (sorted.length === 7) return "Setiap hari";
  const idx = sorted.map((d) => WEEK_ORDER.indexOf(d));
  const consecutive = idx.every((v, i) => i === 0 || v === idx[i - 1] + 1);
  if (consecutive && sorted.length >= 3) return `${DAY_SHORT[sorted[0]]}–${DAY_SHORT[sorted.at(-1)!]}`;
  return sorted.map((d) => DAY_SHORT[d]).join(", ");
}

const time = (t: string) => t.replace(":", ".");

// Ringkasan satu blok dalam bahasa member, mis. "1 klaim per hari · Sen–Jum · 08.00–16.00 WIB".
export function blockSummary(b: { type: BlockType; params: Record<string, unknown> }, menuNames: string[] = []): { title: string; lines: string[] } {
  if (b.type === "discount") {
    const p = b.params as z.infer<typeof DiscountParams>;
    return {
      title: `Diskon ${p.percent}%`,
      lines: [p.applies_to === "all" ? "Semua menu" : `Kategori: ${(p.categories ?? []).join(", ")}`],
    };
  }
  if (b.type === "privilege") {
    const p = b.params as z.infer<typeof PrivilegeParams>;
    return { title: p.text || "Privilege", lines: p.area ? [`Area: ${p.area}`] : [] };
  }
  const p = b.params as z.infer<typeof ClaimQuotaParams>;
  const lines = [
    [daysLabel(p.days), p.time_from && p.time_to ? `${time(p.time_from)}–${time(p.time_to)} WIB` : null].filter(Boolean).join(" · "),
  ];
  if (p.max_total) lines.push(`Total ${p.max_total} klaim selama masa berlaku`);
  if (p.block_public_holidays) lines.push("Tidak berlaku di libur nasional");
  if (menuNames.length) lines.push(`Menu: ${menuNames.join(", ")}`);
  return { title: `${p.max_per_day} klaim per hari`, lines };
}

// Draf syarat & ketentuan dari isi blok, sebagai titik awal yang bisa diedit.
export function suggestTerms(d: Pick<PackageDraft, "blocks" | "duration_days">, menuName: (id: string) => string): string {
  const out: string[] = [];
  for (const b of d.blocks) {
    if (b.type === "claim_quota") {
      const p = b.params;
      const when = [daysLabel(p.days).replace("Setiap hari", "setiap hari"), p.time_from && p.time_to ? `${time(p.time_from)}–${time(p.time_to)} WIB` : null]
        .filter(Boolean).join(", ");
      out.push(`Bisa diklaim ${p.max_per_day}x per hari, ${when}.`);
      out.push(`Menu yang bisa diklaim: ${b.menu_item_ids.map(menuName).join(", ")}.`);
      if (b.params.max_total) out.push(`Maksimal ${b.params.max_total} klaim selama masa berlaku.`);
      if (b.params.block_public_holidays) out.push("Tidak berlaku di libur nasional.");
      if (b.params.max_total === null) out.push("Hari yang tidak diklaim hangus.");
    }
    if (b.type === "discount") {
      out.push(`Diskon ${b.params.percent}% untuk ${b.params.applies_to === "all" ? "semua menu" : "kategori " + (b.params.categories ?? []).join(", ")}, tidak berlaku bersama promo lain.`);
    }
  }
  out.push(d.duration_days ? `Berlaku ${d.duration_days} hari sejak tanggal mulai.` : "Berlaku sampai diakhiri tim Samsara.");
  out.push("Tunjukkan QR member di aplikasi kepada staff saat memakai benefit.");
  return out.join("\n");
}
