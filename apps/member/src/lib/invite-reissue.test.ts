import { beforeEach, describe, expect, it, vi } from "vitest";

// Undang ulang: admin outlet mana pun boleh, selama member belum aktivasi.
const state = vi.hoisted(() => ({ role: "admin", member: null as null | Record<string, unknown>, issued: 0 }));

vi.mock("next/navigation", () => ({ redirect: () => { throw new Error("redirect"); } }));
vi.mock("@/lib/invites", () => ({ issueInvite: async () => { state.issued++; return { link: "x" }; } }));
vi.mock("@/lib/staff", () => ({
  requireStaff: async () => ({ id: "s1", role: state.role, outlet_id: "grove" }),
  canManageOutlet: () => false,
}));
vi.mock("@/lib/supabase/admin", () => ({
  adminClient: () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: state.member }) }) }) }) }),
}));

import { reissueInvite } from "@/app/admin/(panel)/member/actions";

const run = () => { const f = new FormData(); f.set("memberId", "m1"); return reissueInvite({}, f); };

describe("reissueInvite", () => {
  beforeEach(() => {
    state.issued = 0; state.role = "admin";
    state.member = { id: "m1", name: "Budi", phone: "6281200000000", activated_at: null };
  });

  it("admin outlet lain boleh mengirim ulang untuk member yang belum aktivasi", async () => {
    expect(await run()).toHaveProperty("invite");
    expect(state.issued).toBe(1);
  });

  it("member yang sudah aktif ditolak", async () => {
    state.member!.activated_at = "2026-12-01T00:00:00Z";
    expect(await run()).toHaveProperty("error");
    expect(state.issued).toBe(0);
  });

  it("staff kasir ditolak", async () => {
    state.role = "staff";
    expect(await run()).toHaveProperty("error");
    expect(state.issued).toBe(0);
  });
});
