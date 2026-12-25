import { describe, expect, it } from "vitest";
import { cardIcon, inOrder, saysLeft, saysUseBy, withHttps } from "../../web/src/cardText.ts";

describe("what a gift card says", () => {
  it("says what's left", () => {
    expect(saysLeft({ kind: "money", left: 3250 })).toBe("$32.50 left");
    expect(saysLeft({ kind: "money", left: 5000 })).toBe("$50 left");
    expect(saysLeft({ kind: "uses", left: 1 })).toBe("1 left");
    expect(saysLeft({ kind: "once", left: 1 })).toBe("");
    for (const kind of ["money", "uses", "once"] as const) expect(saysLeft({ kind, left: 0 })).toBe("Used up");
  });

  it("can be used all through its last day", () => {
    expect(saysUseBy({ useBy: "2027-09-05" }, "2027-09-05")).toBe("Use it by September 5, 2027");
    expect(saysUseBy({ useBy: "2027-09-05" }, "2027-09-06")).toBe("It ended on September 5, 2027");
    expect(saysUseBy({ useBy: null }, "2027-09-06")).toBe("");
  });

  it("puts the ones to use soonest first, and the ones that ended last", () => {
    const cards = [{ useBy: null, n: "none" }, { useBy: "2026-01-01", n: "ended" }, { useBy: "2027-09-05", n: "later" }, { useBy: "2027-01-31", n: "soon" }];
    expect(inOrder(cards, "2026-12-25").map((c) => c.n)).toEqual(["soon", "later", "none", "ended"]);
  });

  it("is drawn as what it's for, or as a card", () => {
    expect(cardIcon("Baseball vouchers")).toBe("ball");
    expect(cardIcon("Hartley's voucher")).toBe("card");
  });

  it("finishes a web address, and leaves anything else to be refused", () => {
    expect(withHttps(" ballpark.example/vouchers?key=1 ")).toBe("https://ballpark.example/vouchers?key=1");
    expect(withHttps("https://ballpark.example")).toBe("https://ballpark.example");
    expect(withHttps("javascript:alert(1)")).toBe("javascript:alert(1)");
    expect(withHttps("the ticket window")).toBe("the ticket window");
    expect(withHttps("")).toBe("");
  });
});
