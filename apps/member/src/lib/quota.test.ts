import { describe, expect, it } from "vitest";
import { memberQuotaNote, quotaBlocked, wibNow, type QuotaParams, type WibNow } from "./quota";

// Paket Work Booster (seed dev): 1x per hari, Senin–Jumat, 08:00–16:00 WIB, tidak berlaku saat libur nasional.
const WORK_BOOSTER: QuotaParams = { max_per_day: 1, max_total: null, days: [1, 2, 3, 4, 5], block_public_holidays: true, time_from: "08:00", time_to: "16:00" };
// Paket Kopi 10x: 2x per hari, total 10, setiap hari, tanpa batas jam.
const KOPI_10X: QuotaParams = { max_per_day: 2, max_total: 10, days: [0, 1, 2, 3, 4, 5, 6], block_public_holidays: false, time_from: null, time_to: null };

const at = (date: string, time: string, dow: number): WibNow => ({ date, time, dow });

describe("Work Booster: harus BISA diklaim", () => {
  it.each([
    ["Selasa 09:00, belum klaim", at("2026-12-15", "09:00", 2)],
    ["Senin tepat 08:00 (batas bawah termasuk)", at("2026-12-14", "08:00", 1)],
    ["Jumat 15:59 (menit terakhir)", at("2026-12-18", "15:59", 5)],
  ])("%s", (_, now) => {
    expect(quotaBlocked(WORK_BOOSTER, now, 0, 30, false)).toBeNull();
  });
});

describe("Work Booster: harus DITOLAK", () => {
  it("Sabtu", () => expect(quotaBlocked(WORK_BOOSTER, at("2026-12-19", "10:00", 6), 0, 0, false)).toBe("NOT_ALLOWED_DAY"));
  it("Minggu", () => expect(quotaBlocked(WORK_BOOSTER, at("2026-12-20", "10:00", 0), 0, 0, false)).toBe("NOT_ALLOWED_DAY"));
  it("Natal (Jumat, libur nasional)", () => expect(quotaBlocked(WORK_BOOSTER, at("2026-12-25", "10:00", 5), 0, 0, true)).toBe("HOLIDAY"));
  it("07:59 (sebelum jam klaim)", () => expect(quotaBlocked(WORK_BOOSTER, at("2026-12-15", "07:59", 2), 0, 0, false)).toBe("OUTSIDE_HOURS"));
  it("tepat 16:00 (batas terakhir, masih diterima)", () => expect(quotaBlocked(WORK_BOOSTER, at("2026-12-15", "16:00", 2), 0, 0, false)).toBeNull());
  it("16:01 (sudah lewat)", () => expect(quotaBlocked(WORK_BOOSTER, at("2026-12-15", "16:01", 2), 0, 0, false)).toBe("OUTSIDE_HOURS"));
  it("sudah 1 klaim hari ini", () => expect(quotaBlocked(WORK_BOOSTER, at("2026-12-15", "10:00", 2), 1, 1, false)).toBe("DAILY_LIMIT"));
  it("hari yang salah dilaporkan lebih dulu daripada libur", () =>
    expect(quotaBlocked(WORK_BOOSTER, at("2027-01-03", "10:00", 0), 0, 0, true)).toBe("NOT_ALLOWED_DAY"));
});

describe("Kopi 10x", () => {
  it("bisa klaim ke-2 hari ini", () => expect(quotaBlocked(KOPI_10X, at("2026-12-19", "21:00", 6), 1, 5, false)).toBeNull());
  it("libur nasional tidak berpengaruh", () => expect(quotaBlocked(KOPI_10X, at("2026-12-25", "10:00", 5), 0, 0, true)).toBeNull());
  it("klaim ke-3 hari ini ditolak", () => expect(quotaBlocked(KOPI_10X, at("2026-12-19", "10:00", 6), 2, 4, false)).toBe("DAILY_LIMIT"));
  it("total 10 habis", () => expect(quotaBlocked(KOPI_10X, at("2026-12-19", "10:00", 6), 0, 10, false)).toBe("TOTAL_LIMIT"));
});

describe("wibNow", () => {
  it("UTC 17:30 = 00:30 WIB hari berikutnya", () => {
    expect(wibNow(new Date("2026-12-14T17:30:00Z"))).toEqual({ date: "2026-12-15", time: "00:30", dow: 2 });
  });
  it("jam 23:59 WIB tidak tergelincir ke 24:xx", () => {
    expect(wibNow(new Date("2026-12-15T16:59:00Z")).time).toBe("23:59");
  });
});

describe("memberQuotaNote", () => {
  it("sebelum jam buka menyebut jam mulai", () =>
    expect(memberQuotaNote("OUTSIDE_HOURS", WORK_BOOSTER, at("2026-12-15", "07:00", 2))).toBe("Bisa diklaim mulai 08.00 WIB"));
  it("setelah jam tutup", () =>
    expect(memberQuotaNote("OUTSIDE_HOURS", WORK_BOOSTER, at("2026-12-15", "17:00", 2))).toBe("Jam klaim hari ini sudah lewat"));
  it("bisa diklaim", () => expect(memberQuotaNote(null, WORK_BOOSTER, at("2026-12-15", "09:00", 2))).toBe("Bisa diklaim sekarang"));
});
