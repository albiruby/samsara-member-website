import { describe, expect, it } from "vitest";
import { scrubEvent, scrubText } from "./sentry-scrub";

describe("token di URL tidak dikirim ke Sentry", () => {
  it.each([
    ["https://app.test/u/AbC123xyz", "https://app.test/u/[token]"],
    ["/admin/aktivasi/tok_en-1?x=1", "/admin/aktivasi/[token]?x=1"],
    ["/e/k3j4h5g6f7d8", "/e/[token]"],
    ["https://app.test/p/Zx9-token_7", "https://app.test/p/[token]"],
    ["/admin/paket/123", "/admin/paket/123"],
    ["/admin/member/123", "/admin/member/123"],
  ])("%s", (input, out) => expect(scrubText(input)).toBe(out));

  it("membersihkan request, transaksi, dan breadcrumb", () => {
    const e = scrubEvent({ request: { url: "https://x/u/rahasia" }, transaction: "GET /u/rahasia", breadcrumbs: [{ data: { url: "/u/rahasia", to: "/e/abc123" } }] });
    expect(JSON.stringify(e)).not.toContain("rahasia");
    expect(JSON.stringify(e)).not.toContain("abc123");
  });

  it("membersihkan header Referer", () => {
    const e = scrubEvent({ request: { url: "https://x/kasir", headers: { Referer: "https://x/p/rahasia" } } });
    expect(JSON.stringify(e)).not.toContain("rahasia");
  });
});
