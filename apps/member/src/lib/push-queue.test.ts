import { describe, expect, it } from "vitest";
import { QUEUE_TTL_MS, queueCutoff, sendableIds } from "./push-queue";

describe("antrean push", () => {
  const now = new Date("2026-12-14T10:00:00.000Z");

  it("kedaluwarsa 6 jam", () => expect(QUEUE_TTL_MS).toBe(6 * 60 * 60 * 1000));
  it("cutoff mundur 6 jam dari sekarang", () => expect(queueCutoff(now)).toBe("2026-12-14T04:00:00.000Z"));
  it("cutoff bisa diatur untuk tes", () => expect(queueCutoff(now, 60_000)).toBe("2026-12-14T09:59:00.000Z"));

  it("kabar member tanpa perangkat tidak diklaim", () => {
    const rows = [
      { id: "a", member_id: "m1" },
      { id: "b", member_id: "m2" },
      { id: "c", member_id: "m1" },
    ];
    expect(sendableIds(rows, new Set(["m1"]))).toEqual(["a", "c"]);
  });

  it("tanpa perangkat sama sekali tidak ada yang diklaim", () => {
    expect(sendableIds([{ id: "a", member_id: "m1" }], [])).toEqual([]);
  });
});
