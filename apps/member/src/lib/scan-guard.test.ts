import { beforeEach, describe, expect, it, vi } from "vitest";

// Klaim di outlet yang salah: server hanya meneruskan outlet dari sesi scan yang ditandatangani,
// dan sesi itu hanya diterima bila akun boleh bertugas di outlet tersebut.
process.env.SUPABASE_SECRET_KEY = "kunci-uji-lokal";

const rpc = vi.fn();
vi.mock("@/lib/supabase/admin", () => {
  const chain: Record<string, unknown> = {};
  for (const k of ["select", "eq", "in", "update"]) chain[k] = () => chain;
  chain.maybeSingle = async () => ({ data: null });
  return { adminClient: () => ({ rpc, from: () => chain }) };
});
vi.mock("@/lib/scan", async (orig) => ({
  ...(await orig<typeof import("@/lib/scan")>()),
  memberView: async () => null,
  verifyQr: async () => ({ ok: false, code: "QR_INVALID", memberId: null }),
}));

const { signSession } = await import("@/lib/scan");
const { claimAs, lookupQrAs } = await import("@/lib/scan-actions");
const { canManageOutlet } = await import("@/lib/staff");
type Actor = import("@/lib/actor").Actor;
type Staff = import("@/lib/staff").Staff;

const GROVE = "82d3b632-9092-4b34-94c4-68247a57b859";
const SAMSARA = "d2f1bc75-32de-4360-aed3-36d73ec0d22c";
const MEMBER = "89151901-f64a-4ad1-9db1-ca0930ac87bf";

const staff = (id: string, role: string, outlet: string | null) => ({ id, role, outlet_id: outlet } as unknown as Staff);
const adminActor = (s: Staff): Actor => ({ staff: s, deviceId: null, outletOk: (id) => canManageOutlet(s, id) });
const kasirActor = (s: Staff, deviceOutlet: string): Actor => ({ staff: s, deviceId: "dev-1", outletOk: (id) => id === deviceOutlet });

const adminGrove = staff("staff-grove", "admin", GROVE);
const superadmin = staff("staff-super", "superadmin", null);

beforeEach(() => {
  rpc.mockReset();
  rpc.mockResolvedValue({ data: { ok: false, code: "OUTLET_NOT_COVERED", log_id: null, today: 0, total: 0 }, error: null });
});

describe("klaim paket Samsara saat member datang ke Grove", () => {
  it("admin outlet Grove: klaim dikirim ke database dengan outlet Grove, bukan outlet paket", async () => {
    const r = await claimAs(adminActor(adminGrove), signSession(MEMBER, GROVE, adminGrove.id), "asg", "blk", "menu");
    expect(rpc).toHaveBeenCalledWith("claim_benefit", expect.objectContaining({ p_outlet: GROVE }));
    expect(r.ok).toBe(false);
    expect(r.code).toBe("OUTLET_NOT_COVERED");
  });

  it("admin outlet Grove tidak bisa memakai sesi scan berlabel Samsara", async () => {
    const r = await claimAs(adminActor(adminGrove), signSession(MEMBER, SAMSARA, adminGrove.id), "asg", "blk", "menu");
    expect(rpc).not.toHaveBeenCalled();
    expect(r.title).toBe("Sesi scan habis");
  });

  it("admin outlet Grove tidak bisa scan sebagai outlet Samsara", async () => {
    const r = await lookupQrAs(adminActor(adminGrove), SAMSARA, "qr");
    expect(r).toEqual({ error: "Outlet tidak boleh dipakai akun ini." });
  });

  it("sesi Grove yang diubah jadi Samsara ditolak (tanda tangan tidak cocok)", async () => {
    const [body, sig] = signSession(MEMBER, GROVE, superadmin.id).split(".");
    const s = JSON.parse(Buffer.from(body, "base64url").toString());
    const forged = `${Buffer.from(JSON.stringify({ ...s, o: SAMSARA })).toString("base64url")}.${sig}`;
    const r = await claimAs(adminActor(superadmin), forged, "asg", "blk", "menu");
    expect(rpc).not.toHaveBeenCalled();
    expect(r.title).toBe("Sesi scan habis");
  });

  it("sesi scan milik staff lain tidak bisa dipakai", async () => {
    const r = await claimAs(adminActor(superadmin), signSession(MEMBER, SAMSARA, adminGrove.id), "asg", "blk", "menu");
    expect(rpc).not.toHaveBeenCalled();
    expect(r.title).toBe("Sesi scan habis");
  });

  it("superadmin: sesi scan di posisi Grove tetap diklaim sebagai Grove", async () => {
    await claimAs(adminActor(superadmin), signSession(MEMBER, GROVE, superadmin.id), "asg", "blk", "menu");
    expect(rpc).toHaveBeenCalledWith("claim_benefit", expect.objectContaining({ p_outlet: GROVE }));
  });

  it("perangkat kasir Grove: sesi Samsara ditolak, sesi Grove diklaim sebagai Grove", async () => {
    const kasir = staff("staff-kasir", "staff", GROVE);
    const bad = await claimAs(kasirActor(kasir, GROVE), signSession(MEMBER, SAMSARA, kasir.id), "asg", "blk", "menu");
    expect(bad.title).toBe("Sesi scan habis");
    expect(rpc).not.toHaveBeenCalled();
    await claimAs(kasirActor(kasir, GROVE), signSession(MEMBER, GROVE, kasir.id), "asg", "blk", "menu");
    expect(rpc).toHaveBeenCalledWith("claim_benefit", expect.objectContaining({ p_outlet: GROVE }));
  });
});
