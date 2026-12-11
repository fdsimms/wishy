import { describe, expect, it } from "vitest";
import { shareOn } from "../../shared/shares.ts";
import type { ShoppingGift } from "../../shared/types.ts";

const gift = (forId: string, alsoId: string | null, cents: number | null) =>
  ({ for: { id: forId }, alsoFor: alsoId ? { id: alsoId } : null, myShareCents: cents }) as unknown as ShoppingGift;

describe("shareOn", () => {
  it("counts a gift only against the person it's for", () => {
    expect(shareOn(gift("a", null, 5000), "a")).toBe(5000);
    expect(shareOn(gift("a", null, 5000), "b")).toBe(0);
  });

  it("splits a gift for two people, the first getting the odd cent", () => {
    expect(shareOn(gift("a", "b", 1001), "a")).toBe(501);
    expect(shareOn(gift("a", "b", 1001), "b")).toBe(500);
    expect(shareOn(gift("a", "b", 1001), "c")).toBe(0);
  });

  it("counts nothing for a gift with no price", () => {
    expect(shareOn(gift("a", null, null), "a")).toBe(0);
  });
});
