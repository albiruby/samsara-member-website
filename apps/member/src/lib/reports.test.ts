import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/admin", () => ({ adminClient: () => ({}) }));
const { readRange, toCsv } = await import("./reports");

describe("CSV laporan", () => {
  it("BOM + header Indonesia + escape koma/kutip", () => {
    const csv = toCsv("menu", [{ outlet: "Samsara Bogor", menu: 'Kopi "susu", gula aren', claims: 3 }]);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain("Outlet,Menu,Klaim");
    expect(csv).toContain('Samsara Bogor,"Kopi ""susu"", gula aren",3');
  });
  it("sel berawalan = diberi ' (cegah formula injection di Excel)", () => {
    expect(toCsv("menu", [{ outlet: "=HYPERLINK(\"x\")", menu: "+1", claims: 1 }])).toContain("'=HYPERLINK");
  });
});

describe("rentang laporan", () => {
  it("dari > sampai ditukar", () => expect(readRange({ from: "2026-12-10", to: "2026-12-01" })).toMatchObject({ from: "2026-12-01", to: "2026-12-10" }));
  it("maksimal 366 hari (inklusif)", () => expect(readRange({ from: "2020-01-01", to: "2026-12-31" }).from).toBe("2025-12-31"));
  it("outlet bukan uuid diabaikan", () => expect(readRange({ outlet: "' or 1=1" }).outlet).toBeNull());
});
