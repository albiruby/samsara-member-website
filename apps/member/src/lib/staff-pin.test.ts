import { describe, expect, it } from "vitest";
import { hashStaffPin, verifyStaffPin } from "./staff-pin";

describe("PIN kasir (scrypt)", () => {
  it("PIN benar lolos, PIN salah ditolak", () => {
    const h = hashStaffPin("482915");
    expect(verifyStaffPin("482915", h)).toBe(true);
    expect(verifyStaffPin("482916", h)).toBe(false);
  });
  it("hash berbeda tiap kali (salt acak) dan tidak memuat PIN", () => {
    const a = hashStaffPin("482915"), b = hashStaffPin("482915");
    expect(a).not.toBe(b);
    expect(a).not.toContain("482915");
  });
  it("hash kosong / rusak selalu ditolak", () => {
    expect(verifyStaffPin("482915", null)).toBe(false);
    expect(verifyStaffPin("482915", "md5$abc$def")).toBe(false);
    expect(verifyStaffPin("482915", "rusak")).toBe(false);
  });
});
