import { describe, expect, it } from "vitest";
import { matchOutlet, outletLabel } from "@/lib/outlet-match";

const outlets = [
  { id: "1", name: "Samsara", city: "Bogor", code: "SMS-BGR" },
  { id: "2", name: "Outpace", city: "Bogor", code: "OPC" },
  { id: "3", name: "Grove", city: "Bogor", code: "GRV-BGR" },
  { id: "4", name: "Svarga", city: "Sukabumi", code: "SVG-SKB" },
  { id: "5", name: "Samsara", city: "Jakarta", code: "SMS-JKT" },
];

// matchOutlet mengembalikan outlet, penanda "ambiguous", atau null.
const id = (input: string) => {
  const found = matchOutlet(outlets, input);
  return found && found !== "ambiguous" ? found.id : found;
};

describe("outletLabel", () => {
  it("menambahkan kota bila ada", () => {
    expect(outletLabel(outlets[0])).toBe("Samsara · Bogor");
    expect(outletLabel({ name: "Outpace", city: null })).toBe("Outpace");
  });
});

describe("matchOutlet", () => {
  it("mencocokkan label lengkap dengan pemisah apa pun", () => {
    expect(id("Samsara · Bogor")).toBe("1");
    expect(id("Samsara - Bogor")).toBe("1");
    expect(id("samsara, bogor")).toBe("1");
  });

  it("mencocokkan kode outlet", () => {
    expect(id("sms-bgr")).toBe("1");
    expect(id(" OPC ")).toBe("2");
  });

  it("menerima nama yang hanya dipakai satu outlet", () => {
    expect(id("Svarga")).toBe("4");
    expect(id("Outpace")).toBe("2");
  });

  it("menandai nama yang ambigu tanpa kota", () => {
    expect(id("Samsara")).toBe("ambiguous");
    expect(id("Samsara · Jakarta")).toBe("5");
  });

  it("mengembalikan null untuk isian kosong atau tidak dikenal", () => {
    expect(id("")).toBeNull();
    expect(id("Tidak Ada")).toBeNull();
  });
});
