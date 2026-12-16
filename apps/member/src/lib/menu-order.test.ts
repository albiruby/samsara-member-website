import { describe, expect, it } from "vitest";
import { menuKind, orderMenus } from "./menu-order";

describe("menuKind", () => {
  it("mengenali minuman dan makanan dari kategori", () => {
    expect(menuKind("Kopi")).toBe("drink");
    expect(menuKind("Teh")).toBe("drink");
    expect(menuKind("Non-Coffee")).toBe("drink");
    expect(menuKind("Pastry")).toBe("food");
    expect(menuKind("Makanan Berat")).toBe("food");
  });
  it("kategori kosong atau asing jadi lainnya", () => {
    expect(menuKind(null)).toBe("other");
    expect(menuKind("")).toBe("other");
    expect(menuKind("Merchandise")).toBe("other");
  });
});

describe("orderMenus", () => {
  const menus = [{ id: "a", name: "Americano" }, { id: "b", name: "Cappuccino" }, { id: "c", name: "Kopi Susu" }];
  it("yang paling sering diklaim di atas", () => {
    expect(orderMenus(menus, new Map([["c", 9], ["b", 3]])).map((m) => m.id)).toEqual(["c", "b", "a"]);
  });
  it("tanpa data klaim, urut nama", () => {
    expect(orderMenus([...menus].reverse(), new Map()).map((m) => m.id)).toEqual(["a", "b", "c"]);
  });
});
