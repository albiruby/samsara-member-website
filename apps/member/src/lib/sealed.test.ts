import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
process.env.MEMBER_AUTH_PEPPER = "pepper-uji-seal";

const { seal, unseal } = await import("./sealed");

describe("cookie tersegel", () => {
  it("bisa dibuka kembali selama belum kedaluwarsa", () => {
    const token = seal({ factorId: "abc", exp: Date.now() + 60_000 });
    expect(unseal<{ factorId: string }>(token)?.factorId).toBe("abc");
  });

  it("menolak isi yang diubah", () => {
    const token = seal({ factorId: "abc", exp: Date.now() + 60_000 });
    const [iv, tag, body] = token.split(".");
    const tampered = [iv, tag, `${body.slice(0, -2)}xx`].join(".");
    expect(unseal(tampered)).toBeNull();
  });

  it("menolak token kedaluwarsa dan kosong", () => {
    expect(unseal(seal({ exp: Date.now() - 1 }))).toBeNull();
    expect(unseal(undefined)).toBeNull();
    expect(unseal("bukan.token.valid")).toBeNull();
  });
});
