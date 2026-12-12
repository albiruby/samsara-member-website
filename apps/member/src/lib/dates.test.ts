import { describe, expect, it } from "vitest";
import { addDays, endFor, fromWibInput, toWibInput } from "./dates";

describe("tanggal WIB", () => {
  it("input datetime-local dibaca sebagai WIB", () => expect(fromWibInput("2026-12-20T09:00")).toBe("2026-12-20T02:00:00.000Z"));
  it("bolak-balik tetap sama", () => expect(toWibInput(fromWibInput("2026-12-31T23:30"))).toBe("2026-12-31T23:30"));
  it("input rusak ditolak", () => expect(fromWibInput("20-12-2026 09:00")).toBeNull());
  it("addDays melewati akhir tahun", () => expect(addDays("2026-12-30", 3)).toBe("2027-01-02"));
  it("paket 30 hari mulai 1 Des berakhir 30 Des", () => expect(endFor("2026-12-01", 30)).toBe("2026-12-30"));
  it("paket tanpa durasi tidak punya akhir", () => expect(endFor("2026-12-01", null)).toBeNull());
});
