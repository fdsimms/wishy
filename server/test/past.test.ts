import { describe, expect, it } from "vitest";
import { family } from "./helpers.ts";

describe("gifts you gave in earlier years", () => {
  it("move out of Your shopping once their day has passed", async () => {
    const t = await family();
    await t.mum.call("POST", `/api/items/${t.itemId}/claim`);
    let shop = (await t.mum.call("GET", "/api/shopping")).json;
    expect(shop.gifts.map((g: { title: string; forName: string; revealOn: string }) => [g.title, g.forName, g.revealOn])).toEqual([["AeroPress Go", "Christmas", "2026-12-26"]]);
    expect(shop.past).toEqual([]);

    // December 27: Christmas has passed.
    t.clock.now = new Date("2026-12-27T15:00:00Z");
    shop = (await t.mum.call("GET", "/api/shopping")).json;
    expect(shop.gifts).toEqual([]);
    expect(shop.past.map((g: { title: string; forName: string; for: { name: string } }) => [g.title, g.forName, g.for.name])).toEqual([["AeroPress Go", "Christmas", "Frankie"]]);
    expect((await t.mum.call("GET", "/api/home")).json.shopping.gifts).toBe(0);
  });
});
