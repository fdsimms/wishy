import { describe, expect, it } from "vitest";
import { shareOn } from "../../shared/shares.ts";
import type { ShoppingGift } from "../../shared/types.ts";

const gift = (forId: string, alsoIds: string | string[] | null, cents: number | null) =>
  ({ for: { id: forId }, ...(alsoIds ? { alsoFor: [alsoIds].flat().map((id) => ({ id })) } : {}), myShareCents: cents }) as unknown as ShoppingGift;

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

  it("splits a gift for the whole family evenly, the first ones getting the odd cents, so it adds up to the whole", () => {
    const g = gift("a", ["b", "c", "d"], 1003);
    expect(["a", "b", "c", "d"].map((id) => shareOn(g, id))).toEqual([251, 251, 251, 250]);
    expect(shareOn(g, "e")).toBe(0);
  });

  it("counts nothing for a gift with no price", () => {
    expect(shareOn(gift("a", null, null), "a")).toBe(0);
  });
});
