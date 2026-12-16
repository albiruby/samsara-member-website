import { describe, expect, it } from "vitest";
import { isSafeInternalPath, safeInternalPath } from "./safe-path";

describe("link notifikasi", () => {
  it("menerima path internal", () => {
    expect(isSafeInternalPath("/paket")).toBe(true);
    expect(isSafeInternalPath("/undangan/abc?tab=selesai#x")).toBe(true);
  });

  it("menolak alamat luar dan bentuk yang bisa dibaca browser sebagai alamat luar", () => {
    for (const p of ["//evil.example", "/\\evil.example", "/a\\b", "https://evil.example", "javascript:alert(1)", "paket", "/ spasi", "/a\nb", "", null, undefined]) {
      expect(isSafeInternalPath(p)).toBe(false);
    }
  });

  it("memakai cadangan bila link tidak aman", () => {
    expect(safeInternalPath("//evil.example", "/notifikasi")).toBe("/notifikasi");
    expect(safeInternalPath("/paket", "/notifikasi")).toBe("/paket");
  });
});
