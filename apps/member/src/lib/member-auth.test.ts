import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { hashRecoveryCode, memberPassword, newRecoveryCodes, normalizeRecoveryCode } from "./member-auth";

const PEPPER = "pepper-uji-jangan-dipakai-di-produksi";

beforeEach(() => {
  process.env.MEMBER_AUTH_PEPPER = PEPPER;
});

afterEach(() => {
  process.env.MEMBER_AUTH_PEPPER = PEPPER;
});

describe("memberPassword", () => {
  it("menghasilkan password turunan yang stabil dan panjang", () => {
    const a = memberPassword("member-1", "123456");
    expect(a).toBe(memberPassword("member-1", "123456"));
    expect(a).toHaveLength(43);
  });

  it("membedakan member dan PIN", () => {
    const base = memberPassword("member-1", "123456");
    expect(memberPassword("member-2", "123456")).not.toBe(base);
    expect(memberPassword("member-1", "654321")).not.toBe(base);
  });

  it("menolak berjalan tanpa kunci server", () => {
    delete process.env.MEMBER_AUTH_PEPPER;
    expect(() => memberPassword("member-1", "123456")).toThrow(/MEMBER_AUTH_PEPPER/);
  });
});

describe("kode pemulihan", () => {
  it("membuat 10 kode unik berformat ABCD-EFGH", () => {
    const { codes, hashes } = newRecoveryCodes();
    expect(codes).toHaveLength(10);
    expect(new Set(codes).size).toBe(10);
    for (const code of codes) expect(code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    expect(hashes).toHaveLength(10);
    for (const hash of hashes) expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(new Set(hashes).size).toBe(10);
  });

  it("menormalkan spasi, tanda hubung, dan huruf kecil", () => {
    expect(normalizeRecoveryCode(" abcd-efgh ")).toBe("ABCDEFGH");
    expect(normalizeRecoveryCode("ABCD EFGH")).toBe("ABCDEFGH");
  });

  it("hash sama untuk penulisan yang berbeda", () => {
    expect(hashRecoveryCode("abcd-efgh")).toBe(hashRecoveryCode("ABCD EFGH"));
  });
});
