import { describe, expect, it } from "vitest";
import { formatPhone, normalizePhone } from "./phone";

describe("normalizePhone", () => {
  it.each([
    ["0812-3456-4410", "+6281234564410"],
    ["6281234564410", "+6281234564410"],
    ["+62 812 3456 4410", "+6281234564410"],
    ["81234564410", "+6281234564410"],
  ])("%s", (input, out) => expect(normalizePhone(input)).toBe(out));
  it.each(["021-555-1234", "12345", "", "0812"])("menolak %s", (input) => expect(normalizePhone(input)).toBeNull());
});

it("formatPhone", () => expect(formatPhone("+6281234564410")).toBe("0812-3456-4410"));
