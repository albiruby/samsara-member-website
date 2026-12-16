import { describe, expect, it } from "vitest";
import { summarizeCancellations } from "./cancel-stats";

describe("summarizeCancellations", () => {
  const staff = new Map([["s1", "Ayu"], ["s2", "Bima"]]);
  const outlets = new Map([["o1", "Samsara Bogor"]]);
  it("menghitung tercatat dan dibatalkan per kasir, yang paling sering batal di atas", () => {
    const rows = summarizeCancellations([
      { outlet_id: "o1", staff_id: "s1", cancelled_at: null },
      { outlet_id: "o1", staff_id: "s1", cancelled_at: null },
      { outlet_id: "o1", staff_id: "s2", cancelled_at: "2026-12-16T03:00:00Z" },
      { outlet_id: "o1", staff_id: "s2", cancelled_at: null },
    ], staff, outlets);
    expect(rows).toEqual([
      { outlet: "Samsara Bogor", staff: "Bima", recorded: 2, cancelled: 1, rate: "50%" },
      { outlet: "Samsara Bogor", staff: "Ayu", recorded: 2, cancelled: 0, rate: "0%" },
    ]);
  });
  it("tanpa log, hasil kosong", () => {
    expect(summarizeCancellations([], staff, outlets)).toEqual([]);
  });
});
