import { beforeEach, describe, expect, it, vi } from "vitest";

// Brief: login dikunci sementara setelah 5 kali salah. Tidak ada kunci permanen.
type Row = { failed_count?: number; locked_until?: string | null; hard_locked_at?: string | null };
let row: Row | null = null;

vi.mock("@/lib/ratelimit", () => ({ clientIp: async () => "1.2.3.4" }));
vi.mock("@/lib/supabase/admin", () => ({
  adminClient: () => ({
    from: (table: string) => {
      const chain = {
        insert: async () => ({ error: null }),
        upsert: async (v: Row) => { if (table === "login_guards") row = { ...row, ...v }; return { error: null }; },
        select: () => chain, eq: () => chain,
        maybeSingle: async () => ({ data: row }),
      };
      return chain;
    },
  }),
}));

const { recordAttempt } = await import("@/lib/guard");

async function failTimes(n: number) {
  let r;
  for (let i = 0; i < n; i++) r = await recordAttempt("member", "6281200000000", false);
  return r;
}

beforeEach(() => { row = null; });

describe("kunci login sesuai brief", () => {
  it("4 salah: belum dikunci, sisa 1 percobaan", async () => {
    expect(await failTimes(4)).toEqual({ left: 1 });
  });

  it("5 salah: dikunci sementara 15 menit", async () => {
    expect(await failTimes(5)).toEqual({ locked: true, hard: false, minutes: 15 });
  });

  it("5 salah berikutnya tetap hanya kunci sementara", async () => {
    await failTimes(5);
    expect(await failTimes(5)).toEqual({ locked: true, hard: false, minutes: 15 });
    expect(row?.hard_locked_at).toBeUndefined();
  });
});
