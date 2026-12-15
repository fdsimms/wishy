import { describe, expect, it } from "vitest";
import { family, WEB } from "./helpers.ts";
import { watchPrices } from "../src/prices.ts";

/** Mum is getting Frankie's AeroPress ($40); the store's page says whatever `price` is set to. */
async function watching() {
  const t = await family();
  // Noon in New York, the app's time zone in these tests, wherever the tests run: prices are only read 9 AM to 9 PM.
  t.clock.now = new Date("2026-12-01T17:00:00Z");
  await t.mum.call("POST", `/api/items/${t.itemId}/claim`);
  const store = { price: 4000 as number | null, refuse: false, reads: 0 };
  const read = async () => {
    store.reads++;
    if (store.refuse) throw new Error("403");
    return { priceCents: store.price };
  };
  const sweep = () => watchPrices(t.db, { now: t.clock.now, webUrl: WEB, tz: "America/New_York", read });
  const nextDay = () => (t.clock.now = new Date(t.clock.now.getTime() + 86400_000));
  return { ...t, store, sweep, nextDay };
}

describe("watching prices", () => {
  it("tells the people getting a wish when it costs less, once for each drop", async () => {
    const t = await watching();
    t.store.price = 3500;
    const first = await t.sweep();
    expect(first.map((e) => [e.to, e.subject])).toEqual([["mum@example.com", '"AeroPress Go" is $35 today']]);
    expect(first[0].text).toContain("It was $40.");
    expect(first[0].text).toContain("rei.com");
    // Read once a day: the same day, nothing is read again.
    expect(await t.sweep()).toEqual([]);
    expect(t.store.reads).toBe(1);
    // The same price the next day isn't news; a lower one is.
    t.nextDay();
    expect(await t.sweep()).toEqual([]);
    t.nextDay();
    t.store.price = 2999;
    const again = await t.sweep();
    expect(again).toHaveLength(1);
    expect(again[0].text).toContain("It was $35.");
  });

  it("says nothing about a small change, a rise, or a store that refuses, and tries again the next day", async () => {
    const t = await watching();
    t.store.price = 3900;
    expect(await t.sweep()).toEqual([]);
    t.nextDay();
    t.store.price = 4500;
    expect(await t.sweep()).toEqual([]);
    t.nextDay();
    t.store.refuse = true;
    expect(await t.sweep()).toEqual([]);
    t.nextDay();
    t.store.refuse = false;
    t.store.price = 3000;
    expect(await t.sweep()).toHaveLength(1);
    expect(t.store.reads).toBe(4);
  });

  it("stops once the gift is bought, after the list is revealed, and for someone who turned reminders off", async () => {
    const t = await watching();
    t.store.price = 3000;
    // Before 9 in the morning, nothing is read.
    t.clock.now = new Date("2026-12-02T12:00:00Z"); // 7 AM in New York
    expect(await t.sweep()).toEqual([]);
    expect(t.store.reads).toBe(0);
    await t.mum.call("PUT", "/api/me/reminders", { on: false });
    t.clock.now = new Date("2026-12-02T17:00:00Z");
    expect(await t.sweep()).toEqual([]);
    expect(t.store.reads).toBe(1);
    await t.mum.call("PUT", "/api/me/reminders", { on: true });
    const claimId = (await t.mum.call("GET", `/api/lists/${t.listId}`)).json.items[0].claims[0].id;
    await t.mum.call("PATCH", `/api/claims/${claimId}`, { status: "bought" });
    t.nextDay();
    expect(await t.sweep()).toEqual([]);
    await t.mum.call("PATCH", `/api/claims/${claimId}`, { status: "getting" });
    t.clock.now = new Date("2026-12-26T17:00:00Z"); // reveal day
    expect(await t.sweep()).toEqual([]);
    expect(t.store.reads).toBe(1);
  });
});
