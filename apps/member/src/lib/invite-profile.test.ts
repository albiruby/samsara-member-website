import { beforeEach, describe, expect, it, vi } from "vitest";

// Undangan baru: nama dan tanggal lahir wajib, lalu tersimpan saat akun diaktifkan.
let purpose: "invite" | "pin_reset" = "invite";
const memberUpdates: Record<string, unknown>[] = [];

vi.mock("@/lib/supabase/admin", () => ({
  adminClient: () => ({
    auth: { admin: { createUser: async () => ({ data: { user: { id: "u1" } }, error: null }), deleteUser: async () => ({ error: null }) } },
    from: (table: string) => {
      const row = table === "member_tokens"
        ? { id: "t1", member_id: "m1", purpose, failed_attempts: 0, members: { name: "Budi", phone: "+6281200000000", birth_date: null, auth_user_id: null, account_status: "active" } }
        : null;
      const q: Record<string, unknown> = {};
      for (const m of ["eq", "is", "gt"]) q[m] = () => q;
      q.maybeSingle = async () => ({ data: row });
      q.select = () => q;
      q.then = (resolve: (v: unknown) => void) => resolve({ data: [{ id: "x" }], error: null });
      q.update = (patch: Record<string, unknown>) => { if (table === "members") memberUpdates.push(patch); return q; };
      return q;
    },
  }),
}));
vi.mock("@/lib/supabase/server", () => ({ sessionClient: async () => ({ auth: { signInWithPassword: async () => ({}) } }) }));
vi.mock("@/lib/ratelimit", () => ({ ipBlocked: async () => false, logAttempt: async () => {}, IP_BLOCKED_MSG: "" }));
vi.mock("@/lib/member-auth", () => ({ memberPassword: () => "rahasia-uji" }));
vi.mock("@/lib/guard", () => ({ clearGuard: async () => {} }));
vi.mock("@/lib/notify", () => ({ notifyMember: async () => {} }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`REDIRECT ${to}`); } }));

const { activate } = await import("@/app/u/[token]/actions");

const form = (values: Record<string, string>) => {
  const data = new FormData();
  const all = { token: "abc", phone: "081200000000", pin: "482913", pin2: "482913", consent: "on", name: "Budi Santoso", birth: "1995-04-17", ...values };
  for (const [k, v] of Object.entries(all)) data.set(k, v);
  return data;
};

describe("profil saat onboarding", () => {
  beforeEach(() => { purpose = "invite"; memberUpdates.length = 0; });

  it("menolak tanpa nama atau tanggal lahir", async () => {
    expect((await activate({ step: "pin" }, form({ name: " " }))).error).toBe("Isi nama lengkap kamu.");
    expect((await activate({ step: "pin" }, form({ birth: "" }))).error).toBe("Isi tanggal lahir yang benar.");
    expect((await activate({ step: "pin" }, form({ birth: "2999-01-01" }))).error).toBe("Isi tanggal lahir yang benar.");
    expect(memberUpdates).toHaveLength(0);
  });

  it("menolak PIN dari tanggal lahir yang baru diisi", async () => {
    const r = await activate({ step: "pin" }, form({ pin: "170495", pin2: "170495" }));
    expect(r.error).toBe("Jangan pakai tanggal lahir sebagai PIN.");
  });

  it("menyimpan nama dan tanggal lahir", async () => {
    await expect(activate({ step: "pin" }, form({}))).rejects.toThrow("REDIRECT /beranda?baru=1");
    expect(memberUpdates[0]).toMatchObject({ name: "Budi Santoso", birth_date: "1995-04-17" });
  });
});
