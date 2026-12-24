import { describe, expect, it } from "vitest";
import { family, WEB } from "./helpers.ts";
import { PAGES_PER_SWEEP, watchPrices } from "../src/prices.ts";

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

  it("tells nobody once the gift is bought, from the day it's given, or while they have reminders off", async () => {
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
    t.store.price = 2000;
    t.clock.now = new Date("2026-12-26T17:00:00Z"); // reveal day
    expect(await t.sweep()).toEqual([]);
  });

  it("doesn't call it news when it already cost less before they said they're getting it", async () => {
    const t = await family();
    t.clock.now = new Date("2026-12-01T17:00:00Z");
    let price: number | null = 3000;
    const day = async () => {
      const emails = await watchPrices(t.db, { now: t.clock.now, webUrl: WEB, tz: "America/New_York", read: async () => ({ priceCents: price }) });
      t.clock.now = new Date(t.clock.now.getTime() + 86400_000);
      return emails.map((e) => /It was \$\d+/.exec(e.text)![0]);
    };
    expect(await day()).toEqual([]);
    // A day the store shows no price doesn't make it forget the last one.
    price = null;
    expect(await day()).toEqual([]);
    await t.mum.call("POST", `/api/items/${t.itemId}/claim`);
    price = 3000;
    expect(await day()).toEqual([]);
    price = 2500;
    expect(await day()).toEqual(["It was $30"]);
    // The same for someone who joins them later, and for someone who gives it up and takes it back.
    const claimId = (await t.mum.call("GET", `/api/lists/${t.listId}`)).json.items[0].claims[0].id;
    await t.dad.call("POST", `/api/claims/${claimId}/join`);
    await t.mum.call("POST", `/api/claims/${claimId}/leave`);
    price = 2000;
    expect(await day()).toEqual(["It was $25"]);
    await t.mum.call("POST", `/api/claims/${claimId}/join`);
    expect(await day()).toEqual([]);
    price = 1500;
    expect(await day()).toEqual(["It was $20", "It was $20"]);
  });

  it("starts over when the wish gets a new price or a new link", async () => {
    const t = await watching();
    const edit = (over: Record<string, unknown>) => t.frankie.call("PATCH", `/api/items/${t.itemId}`, { title: "AeroPress Go", priceCents: 4000, priority: "really", links: [{ url: "https://www.rei.com/product/aeropress-go" }], ...over });
    // The owner puts the lower price on the list themselves.
    expect(await t.sweep()).toEqual([]);
    expect((await edit({ priceCents: 3000 })).status).toBe(200);
    t.store.price = 3000;
    t.nextDay();
    expect(await t.sweep()).toEqual([]);
    // Another page is another product, or another store: what the old one said doesn't count, and it's read right away.
    await edit({ links: [{ url: "https://www.target.com/p/aeropress" }] });
    t.store.price = 3500;
    const [email] = await t.sweep();
    expect(email.text).toContain("It was $40.");
    expect(email.text).toContain("target.com");
  });

  it("reads each wish that's on a list once a day, and none that's removed, a draft or on a list put away", async () => {
    const t = await family();
    t.clock.now = new Date("2026-12-01T17:00:00Z");
    const add = async (title: string, over: Record<string, unknown> = {}) => {
      const { json } = await t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title, priceCents: 2000, links: [{ url: `https://shop.example.com/${title}` }], ...over });
      return json.items.find((i: { title: string }) => i.title === title).id as string;
    };
    await add("draft", { draft: true });
    await add("no-price", { priceCents: null });
    await add("no-link", { links: [] });
    await t.frankie.call("DELETE", `/api/items/${await add("removed")}`);
    for (let i = 0; i < PAGES_PER_SWEEP; i++) await add(`wish-${i}`);
    const reads: string[] = [];
    const sweep = () => watchPrices(t.db, { now: t.clock.now, webUrl: WEB, tz: "America/New_York", read: async (url) => (reads.push(url), { priceCents: 2000 }) });
    await sweep();
    expect(reads).toHaveLength(PAGES_PER_SWEEP);
    t.clock.now = new Date(t.clock.now.getTime() + 3600_000);
    await sweep();
    await sweep();
    expect(reads).toHaveLength(PAGES_PER_SWEEP + 1);
    expect(new Set(reads).size).toBe(PAGES_PER_SWEEP + 1);
    expect(reads.filter((url) => !/wish-|aeropress/.test(url))).toEqual([]);
    t.db.prepare("UPDATE lists SET archived = 1 WHERE id = ?").run(t.listId);
    t.clock.now = new Date(t.clock.now.getTime() + 86400_000);
    await sweep();
    expect(reads).toHaveLength(PAGES_PER_SWEEP + 1);
  });
});
