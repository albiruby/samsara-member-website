import { beforeEach, describe, expect, it, vi } from "vitest";

// Admin outlet boleh mengurus staff kasir di outletnya sendiri saja.
const GROVE = "82d3b632-9092-4b34-94c4-68247a57b859";
const SAMSARA = "d2f1bc75-32de-4360-aed3-36d73ec0d22c";
const T = { grove: "11111111-1111-4111-8111-111111111111", samsara: "22222222-2222-4222-8222-222222222222", adminSamsara: "33333333-3333-4333-8333-333333333333" };
const accounts: Record<string, { id: string; name: string; role: string; outlet_id: string | null }> = {
  [T.grove]: { id: T.grove, name: "Robi", role: "staff", outlet_id: GROVE },
  [T.samsara]: { id: T.samsara, name: "Amel", role: "staff", outlet_id: SAMSARA },
  [T.adminSamsara]: { id: T.adminSamsara, name: "Andy", role: "admin", outlet_id: GROVE },
};

let actor: { id: string; role: string; outlet_id: string | null };
const inserts: Record<string, unknown>[] = [];
const updates: Record<string, unknown>[] = [];

vi.mock("@/lib/staff", () => ({ requireStaff: async () => actor, audit: async () => {} }));
vi.mock("@/lib/guard", () => ({ clearGuard: async () => {} }));
vi.mock("@/lib/staff-links", () => ({ issueStaffLink: async () => null }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/supabase/admin", () => ({
  adminClient: () => ({
    from: (table: string) => {
      let id = "";
      const chain: Record<string, unknown> = {};
      chain.select = () => chain;
      chain.neq = () => chain;
      chain.eq = (col: string, v: string) => { if (col === "id") id = v; return chain; };
      chain.maybeSingle = async () => ({ data: table === "outlets" ? { id } : accounts[id] ?? null });
      chain.update = (patch: Record<string, unknown>) => { updates.push(patch); return chain; };
      chain.insert = (row: Record<string, unknown>) => { inserts.push(row); return { select: () => ({ single: async () => ({ data: { id: "new", name: row.name }, error: null }) }) }; };
      return chain;
    },
  }),
}));

const { createStaff, setSwitchPin, unlockStaff } = await import("./actions");
const form = (o: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return f; };
const pin = { pin: "482913", pin2: "482913" };

beforeEach(() => { inserts.length = 0; updates.length = 0; actor = { id: "a", role: "admin", outlet_id: GROVE }; });

describe("admin outlet mengurus staff kasir", () => {
  it("menambah staff selalu ke outletnya sendiri, walau form diubah", async () => {
    const r = await createStaff({}, form({ name: "Budi", role: "admin", outlet: SAMSARA, email: "x@y.id", ...pin }));
    expect(r.error).toBeUndefined();
    expect(inserts[0]).toMatchObject({ role: "staff", outlet_id: GROVE, email: null });
  });

  it("boleh ganti PIN dan buka kunci staff di outletnya", async () => {
    expect((await setSwitchPin({}, form({ id: T.grove, ...pin }))).error).toBeUndefined();
    expect((await unlockStaff({}, form({ id: T.grove }))).error).toBeUndefined();
  });

  it("tidak bisa menyentuh staff outlet lain atau akun admin", async () => {
    expect((await setSwitchPin({}, form({ id: T.samsara, ...pin }))).error).toBe("Akun tidak ditemukan.");
    expect((await unlockStaff({}, form({ id: T.samsara }))).error).toBe("Akun tidak ditemukan.");
    expect((await setSwitchPin({}, form({ id: T.adminSamsara, ...pin }))).error).toBe("Akun tidak ditemukan.");
    expect(updates).toHaveLength(0);
  });

  it("superadmin tetap bisa mengurus semua outlet", async () => {
    actor = { id: "s", role: "superadmin", outlet_id: null };
    expect((await setSwitchPin({}, form({ id: T.samsara, ...pin }))).error).toBeUndefined();
  });
});
