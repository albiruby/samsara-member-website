import { describe, expect, it } from "vitest";
import { pinProblem } from "./pin";

describe("pinProblem", () => {
  it("menerima PIN wajar", () => expect(pinProblem("482915", "482915")).toBeNull());
  it.each(["12345", "1234567", "12a456", ""])("menolak bukan 6 angka: %s", (p) => expect(pinProblem(p, p)).toBe("PIN harus 6 angka."));
  it.each(["000000", "777777", "123456", "654321", "345678", "987654"])("menolak PIN mudah ditebak: %s", (p) =>
    expect(pinProblem(p, p)).toMatch(/mudah ditebak/));
  it("menolak ulangan yang berbeda", () => expect(pinProblem("482915", "482916")).toBe("PIN yang diulang tidak sama."));
  it.each(["170892", "920817", "081792"])("menolak tanggal lahir 17-08-1992: %s", (p) =>
    expect(pinProblem(p, p, "1992-08-17")).toBe("Jangan pakai tanggal lahir sebagai PIN."));
  it("tanpa tanggal lahir, PIN tanggal tetap boleh", () => expect(pinProblem("170892", "170892", null)).toBeNull());
});
