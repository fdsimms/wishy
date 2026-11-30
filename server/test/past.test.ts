import { describe, expect, it } from "vitest";
import { family } from "./helpers.ts";

describe("gifts you gave in earlier years", () => {
  it("move out of this year's shopping when Christmas rolls over", async () => {
    const t = await family();
    await t.mum.call("POST", `/api/items/${t.itemId}/claim`);
    let shop = (await t.mum.call("GET", "/api/shopping")).json;
    expect(shop.gifts.map((g: { title: string; season: number }) => [g.title, g.season])).toEqual([["AeroPress Go", 2026]]);
    expect(shop.past).toEqual([]);

    // December 27: Christmas 2027 has started.
    t.clock.now = new Date("2026-12-27T15:00:00Z");
    shop = (await t.mum.call("GET", "/api/shopping")).json;
    expect(shop.gifts).toEqual([]);
    expect(shop.past.map((g: { title: string; season: number; for: { name: string } }) => [g.title, g.season, g.for.name])).toEqual([["AeroPress Go", 2026, "Frankie"]]);
    expect((await t.mum.call("GET", "/api/home")).json.shopping.gifts).toBe(0);
  });
});
