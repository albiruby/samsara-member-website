import { describe, expect, it } from "vitest";
import { canManageMember, canResetPin, canSeePayment, canViewMember, isOwnMember } from "./member-access";

const A = "11111111-1111-1111-1111-111111111111";
const B = "22222222-2222-2222-2222-222222222222";
const superadmin = { role: "superadmin" as const, outlet_id: null };
const adminA = { role: "admin" as const, outlet_id: A };
const staffA = { role: "staff" as const, outlet_id: A };

describe("akses member", () => {
  it("semua admin dan superadmin bisa melihat member, staff kasir tidak", () => {
    expect(canViewMember(superadmin)).toBe(true);
    expect(canViewMember(adminA)).toBe(true);
    expect(canViewMember(staffA)).toBe(false);
    expect(canViewMember({ role: "admin", outlet_id: null })).toBe(false);
  });

  it("tindakan sensitif hanya untuk outlet pengundang atau superadmin", () => {
    expect(canManageMember(superadmin, B)).toBe(true);
    expect(canManageMember(adminA, A)).toBe(true);
    expect(canManageMember(adminA, B)).toBe(false);
    expect(canManageMember(staffA, A)).toBe(false);
  });

  it("member milik outlet: diundang outlet itu atau pernah dapat paket darinya", () => {
    expect(isOwnMember(adminA, A, [])).toBe(true);
    expect(isOwnMember(adminA, B, [B, A])).toBe(true);
    expect(isOwnMember(adminA, B, [B, null])).toBe(false);
    expect(isOwnMember(superadmin, B, [])).toBe(true);
    expect(isOwnMember(staffA, B, [A])).toBe(false);
  });

  it("reset PIN: outlet pengundang, outlet dengan paket aktif, atau superadmin", () => {
    expect(canResetPin(adminA, A, [])).toBe(true);
    expect(canResetPin(adminA, B, [A])).toBe(true);
    expect(canResetPin(adminA, B, [B, null])).toBe(false);
    expect(canResetPin(superadmin, B, [])).toBe(true);
    expect(canResetPin(staffA, B, [A])).toBe(false);
    expect(canResetPin({ role: "admin", outlet_id: null }, B, [null])).toBe(false);
  });

  it("rincian pembayaran hanya untuk outlet yang meng-assign", () => {
    expect(canSeePayment(superadmin, B)).toBe(true);
    expect(canSeePayment(adminA, A)).toBe(true);
    expect(canSeePayment(adminA, B)).toBe(false);
    expect(canSeePayment(adminA, null)).toBe(false);
  });
});
