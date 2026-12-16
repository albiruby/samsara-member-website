import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { memberPassword } from "./member-auth";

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

