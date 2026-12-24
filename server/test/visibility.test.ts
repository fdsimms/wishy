import { describe, expect, it } from "vitest";
import { rmSync } from "node:fs";
import { WEB, connectClaude, family, setup } from "./helpers.ts";
import { openDb } from "../src/db.ts";
import { PAGES_PER_SWEEP, watchPrices } from "../src/prices.ts";

// The rule the whole app is built around: a list's owner never learns what's been bought for them
// (or by whom) until the day after the occasion it's for, and never what's been suggested. These check the raw responses,
// not just the fields the screen happens to read.

async function giftEverything() {
  const t = await family();
  const { json: claimed } = await t.mum.call("POST", `/api/items/${t.itemId}/claim`);
  const claimId = claimed.items[0].claims[0].id;
  await t.dad.call("POST", `/api/claims/${claimId}/join`);
  await t.mum.call("PATCH", `/api/claims/${claimId}`, { status: "bought", stage: "arrived", paidCents: 4217, tracking: "1Z999AA10123456784" });
  await t.dad.call("POST", `/api/lists/${t.listId}/offlist`, { title: "Cascadia board game", note: "Wrapped already" });
  await t.dad.call("POST", `/api/lists/${t.listId}/ideas`, { title: "Bike lights" });
  return t;
}

const SECRETS = ["Cascadia", "thanked", "Wrapped already", "Bike lights", "bought", "getting", "claims", "offList", "ideas", "stage", "arrived", "paid", "4217", "tracking", "1Z999AA10123456784"];

describe("what a list's owner sees", () => {
  it("contains nothing about gifts before the reveal date", async () => {
    const t = await giftEverything();
    const { status, json } = await t.frankie.call("GET", `/api/lists/${t.listId}`);
    expect(status).toBe(200);
    expect(json.seesGifts).toBe(false);
    const raw = JSON.stringify(json);
    for (const s of SECRETS) expect(raw).not.toContain(s);
    // Mum and Dad appear only as people it's shared with, never next to an item.
    expect(JSON.stringify(json.items)).not.toMatch(/Mum|Dad/);
  });

  it("contains nothing about gifts in the answers to the owner's own edits", async () => {
    const t = await giftEverything();
    const responses = [
      await t.frankie.call("PATCH", `/api/items/${t.itemId}`, { title: "AeroPress Go (black)", priority: "really" }),
      await t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title: "Socks" }),
      await t.frankie.call("PATCH", `/api/lists/${t.listId}`, { title: "Xmas" }),
      await t.frankie.call("GET", "/api/home"),
      await t.frankie.call("GET", "/api/shopping"),
    ];
    for (const r of responses) {
      const raw = JSON.stringify(r.json);
      for (const s of SECRETS) expect(raw).not.toContain(s);
    }
  });

  it("contains nothing about gifts in what the owner's Claude reads or is told (the MCP)", async () => {
    const t = await giftEverything();
    const claude = await connectClaude(t, t.frankie);
    const answers = [
      await claude.tool("get_home"),
      await claude.tool("get_list", { list_id: t.listId }),
      await claude.tool("get_shopping"),
      await claude.tool("list_people"),
      await claude.tool("update_item", { item_id: t.itemId, qty: 1 }),
      await claude.tool("add_items", { list_id: t.listId, items: [{ title: "Socks" }] }),
    ];
    for (const a of answers) {
      expect(a.error).toBe(false);
      for (const s of SECRETS) expect(a.text).not.toContain(s);
    }
    // Trying a gifter's tools on their own list says only what the app says.
    const own = await claude.tool("get_gift", { item_id: t.itemId });
    expect(own.error).toBe(true);
    for (const s of SECRETS) expect(own.text).not.toContain(s);
  });

  it("lets the owner want fewer of something already bought, without saying so", async () => {
    const t = await giftEverything();
    const { json } = await t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title: "Socks", qty: 3 });
    const socks = json.items.find((i: { title: string }) => i.title === "Socks").id;
    await t.mum.call("POST", `/api/items/${socks}/claim`);
    await t.mum.call("POST", `/api/items/${socks}/claim`);
    const res = await t.frankie.call("PATCH", `/api/items/${socks}`, { title: "Socks", qty: 1 });
    expect(res.status).toBe(200);
    expect(JSON.stringify(res.json.items)).not.toMatch(/Mum|Dad|claims/);
  });

  it("can't be worked out by the owner claiming, joining or adding gifts on their own list", async () => {
    const t = await giftEverything();
    const { json: mumView } = await t.mum.call("GET", `/api/lists/${t.listId}`);
    const claimId = mumView.items[0].claims[0].id;
    expect((await t.frankie.call("POST", `/api/items/${t.itemId}/claim`)).status).toBe(403);
    expect((await t.frankie.call("POST", `/api/claims/${claimId}/join`)).status).toBe(403);
    expect((await t.frankie.call("POST", `/api/lists/${t.listId}/offlist`, { title: "x" })).status).toBe(403);
    expect((await t.frankie.call("POST", `/api/lists/${t.listId}/ideas`, { title: "x" })).status).toBe(403);
  });

  it("shows what was given from the day after the occasion, in the app's time zone", async () => {
    const t = await giftEverything();
    // 11 PM on Dec 25 in New York is already Dec 26 in UTC: still hidden.
    t.clock.now = new Date("2026-12-26T04:00:00Z");
    let { json } = await t.frankie.call("GET", `/api/lists/${t.listId}`);
    expect(json.received).toEqual([]);
    expect(json.items.map((i: { title: string }) => i.title)).toEqual(["AeroPress Go"]);
    t.clock.now = new Date("2026-12-26T05:30:00Z");
    ({ json } = await t.frankie.call("GET", `/api/lists/${t.listId}`));
    expect(json.received.map((g: { title: string }) => g.title).sort()).toEqual(["AeroPress Go", "Cascadia board game"]);
    const aeropress = json.received.find((g: { title: string }) => g.title === "AeroPress Go");
    expect(aeropress).toMatchObject({ forName: "Christmas", revealOn: "2026-12-26", thanked: false });
    expect(aeropress.givers.map((g: { name: string }) => g.name).sort()).toEqual(["Dad", "Mum"]);
    // The wish has been given, so it's off the list, and ideas never reach the owner.
    expect(json.items).toEqual([]);
    expect(json.seesGifts).toBe(false);
    expect(JSON.stringify(json)).not.toMatch(/Bike lights|Wrapped already/);
  });

  it("never tells the owner what a gift cost, even once they can see it", async () => {
    const t = await giftEverything();
    await t.dad.call("POST", `/api/lists/${t.listId}/offlist`, { title: "Pottery class", priceCents: 8765 });
    t.clock.now = new Date(2026, 11, 27, 9);
    const { json } = await t.frankie.call("GET", `/api/lists/${t.listId}`);
    expect(json.received.map((g: { title: string }) => g.title)).toContain("Pottery class");
    expect(JSON.stringify(json)).not.toMatch(/8765|4217|priceCents":4000|1Z999AA10123456784|arrived/);
  });

  it("shows where a gift not on the list is only to the people giving it", async () => {
    const t = await giftEverything();
    const { json: made } = await t.dad.call("POST", `/api/lists/${t.listId}/offlist`, { title: "Pottery class", how: "online" });
    const claimId = made.offList.find((o: { title: string }) => o.title === "Pottery class").id;
    await t.dad.call("PATCH", `/api/claims/${claimId}`, { status: "bought", stage: "ordered", tracking: "9400111899223197428490" });
    // The giver gets it on the list itself, to move along from there.
    const { json: seen } = await t.dad.call("GET", `/api/lists/${t.listId}`);
    expect(seen.offList.find((o: { id: string }) => o.id === claimId)).toMatchObject({ stage: "ordered", how: "online", tracking: "9400111899223197428490" });
    // Nobody else does: not the other gifters, and not the owner once it's been given.
    const { json: other } = await t.mum.call("GET", `/api/lists/${t.listId}`);
    const theirs = other.offList.find((o: { id: string }) => o.id === claimId);
    expect(theirs).not.toHaveProperty("stage");
    expect(theirs).not.toHaveProperty("tracking");
    t.clock.now = new Date(2026, 11, 27, 9);
    const { json: owner } = await t.frankie.call("GET", `/api/lists/${t.listId}`);
    const given = owner.received.find((o: { claimId: string }) => o.claimId === claimId);
    expect(given).toMatchObject({ title: "Pottery class" });
    for (const key of ["stage", "how", "tracking"]) expect(given).not.toHaveProperty(key);
    expect(JSON.stringify(owner)).not.toMatch(/ordered|9400111899223197428490/);
  });

  it("keeps each gift's own day when the dates are changed afterwards", async () => {
    const t = await giftEverything();
    // Turning Christmas off, or setting a birthday for tomorrow, uncovers nothing already taken.
    await t.frankie.call("PATCH", `/api/lists/${t.listId}`, { christmas: false, birthday: "12-01" });
    t.clock.now = new Date(2026, 11, 20, 9);
    expect((await t.frankie.call("GET", `/api/lists/${t.listId}`)).json.received).toEqual([]);
    t.clock.now = new Date(2026, 11, 26, 9);
    expect((await t.frankie.call("GET", `/api/lists/${t.listId}`)).json.received).not.toEqual([]);
  });
});

describe("which store pages the price watcher reads", () => {
  const link = (n: number) => `https://shop.example.com/${n}`;
  async function manyWishes() {
    const t = await family();
    t.clock.now = new Date("2026-12-01T17:00:00Z"); // noon in New York, wherever the tests run
    const ids: string[] = [];
    // More than one sweep reads, so the order and the limit show too.
    for (let i = 0; i < PAGES_PER_SWEEP + 5; i++) {
      const { json } = await t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title: `Wish ${i}`, priceCents: 4000, links: [{ url: link(i) }] });
      ids.push(json.items.find((w: { title: string }) => w.title === `Wish ${i}`).id);
    }
    return { ...t, ids };
  }

  it("are the same ones, at the same times and in the same order, whoever is getting what", async () => {
    const t = await manyWishes();
    // The same lists, where nobody ever says they're getting anything.
    const path = `${process.env.TMPDIR ?? "/tmp"}/wishy-prices-${process.pid}.db`;
    t.db.exec(`VACUUM INTO '${path}'`);
    const quiet = openDb(path);
    /** What each of a day's sweeps reads. The price goes down every day, so there's always someone to tell. */
    const day = async (db: typeof t.db, d: number) => {
      const sweeps: string[][] = [];
      let emails = 0;
      for (const hour of [0, 1, 2]) {
        const read: string[] = [];
        const now = new Date(t.clock.now.getTime() + d * 86400_000 + hour * 3600_000);
        emails += (await watchPrices(db, { now, webUrl: WEB, tz: "America/New_York", read: async (url) => (read.push(url), { priceCents: 4000 - 500 * d }) })).length;
        sweeps.push(read);
      }
      return { sweeps, emails };
    };
    const steps = [
      async () => {},
      async () => {
        for (const i of [2, 11, 29]) await t.mum.call("POST", `/api/items/${t.ids[i]}/claim`);
      },
      async () => {
        await t.dad.call("POST", `/api/items/${t.ids[20]}/claim`);
        for (const c of (await t.mum.call("GET", "/api/shopping")).json.gifts) await t.mum.call("PATCH", `/api/claims/${c.claimId}`, { status: "bought" });
      },
      async () => {
        for (const c of (await t.mum.call("GET", "/api/shopping")).json.gifts) await t.mum.call("POST", `/api/claims/${c.claimId}/leave`);
      },
    ];
    const told: number[] = [];
    for (const [d, step] of steps.entries()) {
      await step();
      const busy = await day(t.db, d);
      expect(busy.sweeps).toEqual((await day(quiet, d)).sweeps);
      expect(busy.sweeps.map((s) => s.length)).toEqual([PAGES_PER_SWEEP, 6, 0]);
      told.push(busy.emails);
    }
    expect(told).toEqual([0, 3, 1, 1]);
    quiet.close();
    for (const f of [path, `${path}-wal`, `${path}-shm`]) rmSync(f, { force: true });
  });

  it("are all read before anyone is told, so telling someone never holds up the next page", async () => {
    const t = await manyWishes();
    await t.mum.call("POST", "/api/push/subscribe", { endpoint: "https://push.example.com/mum", keys: { p256dh: "p", auth: "a" } });
    for (const id of t.ids) await t.mum.call("POST", `/api/items/${id}/claim`);
    const did: string[] = [];
    const push = { publicKey: "key", send: async () => (did.push("told"), true) };
    await watchPrices(t.db, { now: t.clock.now, webUrl: WEB, tz: "America/New_York", read: async () => (did.push("read"), { priceCents: 1000 }), push });
    expect(did.filter((d) => d === "read")).toHaveLength(PAGES_PER_SWEEP);
    expect(did.filter((d) => d === "told").length).toBeGreaterThan(20);
    expect(did.lastIndexOf("read")).toBeLessThan(did.indexOf("told"));
  });
});

describe("what everyone else sees", () => {
  it("never includes anyone's email address, not even for the list's owner or whoever looks after it", async () => {
    const t = await family();
    const { json: mine } = await t.mum.call("POST", "/api/lists", { title: "Mum's list" });
    const { json: lily } = await t.frankie.call("POST", "/api/kept", { name: "Lily" });
    const claude = await connectClaude(t, t.frankie);
    const answers = [
      (await t.frankie.call("GET", `/api/lists/${t.listId}`)).json,
      (await t.frankie.call("POST", `/api/lists/${t.listId}/invite`, { email: "dad@example.com" })).json,
      (await t.mum.call("GET", `/api/lists/${t.listId}`)).json,
      // Mum only knows Dad from Frankie's list.
      (await t.mum.call("PUT", `/api/lists/${mine.id}/viewers`, { userIds: [t.dad.id] })).json,
      (await t.frankie.call("PUT", `/api/lists/${lily.listId}/viewers`, { userIds: [t.mum.id, t.dad.id] })).json,
      (await claude.tool("get_list", { list_id: t.listId })).data,
    ];
    for (const a of answers) {
      expect(a.people.map((p: { name: string }) => p.name)).toContain("Dad");
      expect(JSON.stringify(a)).not.toContain("@");
    }
  });

  it("says nothing about gifts when the owner deletes their account", async () => {
    const t = await giftEverything();
    const before = t.mailer.sent.length;
    const res = await t.frankie.call("DELETE", "/api/me", { confirm: true });
    expect(res).toEqual({ status: 200, json: { ok: true } });
    await new Promise((r) => setTimeout(r, 0));
    // Only the gifters are told what they'd marked; nothing goes to the owner.
    expect(t.mailer.sent.slice(before).map((m) => m.to).sort()).toEqual(["dad@example.com", "mum@example.com"]);
  });

  it("shows a gift's stage (ordered, arrived, wrapped) only to the people giving it", async () => {
    const t = await giftEverything();
    const stages = async (who: typeof t.mum) => (await who.call("GET", `/api/lists/${t.listId}`)).json.items[0].claims.map((c: { stage: string | null }) => c.stage);
    expect(await stages(t.mum)).toEqual(["arrived"]);
    expect(await stages(t.dad)).toEqual(["arrived"]);
    // Grandma isn't giving it: she sees that it's bought, not where it is.
    const grandma = t.person("Grandma");
    await t.frankie.call("POST", `/api/lists/${t.listId}/invite`, { email: "grandma@example.com" });
    expect(await stages(grandma)).toEqual([null]);
  });

  it("shows how a gift is being got only to the people giving it", async () => {
    const t = await giftEverything();
    const { json } = await t.mum.call("GET", `/api/lists/${t.listId}`);
    await t.mum.call("PATCH", `/api/claims/${json.items[0].claims[0].id}`, { how: "made" });
    const hows = async (who: typeof t.mum) => (await who.call("GET", `/api/lists/${t.listId}`)).json.items[0].claims.map((c: { how: string | null }) => c.how);
    expect(await hows(t.mum)).toEqual(["made"]);
    expect(await hows(t.dad)).toEqual(["made"]);
    const grandma = t.person("Grandma");
    await t.frankie.call("POST", `/api/lists/${t.listId}/invite`, { email: "grandma@example.com" });
    expect(await hows(grandma)).toEqual([null]);
    expect(JSON.stringify((await t.frankie.call("GET", `/api/lists/${t.listId}`)).json)).not.toContain('"made"');
  });

  it("shows what each person put into a split gift, and who owes whom, only to the people giving it", async () => {
    const t = await giftEverything();
    const claimId = (await t.mum.call("GET", `/api/lists/${t.listId}`)).json.items[0].claims[0].id;
    await t.mum.call("PATCH", `/api/claims/${claimId}`, { status: "bought", putInCents: 3333 });
    const grandma = t.person("Grandma");
    await t.frankie.call("POST", `/api/lists/${t.listId}/invite`, { email: "grandma@example.com" });
    for (const when of [new Date(2026, 11, 20, 9), new Date(2026, 11, 27, 9)]) {
      t.clock.now = when;
      for (const who of [t.frankie, grandma]) {
        for (const path of [`/api/lists/${t.listId}`, "/api/home", "/api/shopping"]) {
          const { json } = await who.call("GET", path);
          expect(JSON.stringify(json), `${who.name} ${path}`).not.toMatch(/3333|1667|1666|putIn/);
        }
        expect((await who.call("GET", "/api/shopping")).json.owed).toEqual([]);
      }
    }
    expect((await t.dad.call("GET", "/api/shopping")).json.owed).toEqual([{ person: { id: t.mum.id, name: "Mum", paper: "sprigs" }, cents: -1667 }]);
  });

  it("tells only the people giving a wish that its price dropped, never its owner", async () => {
    const t = await giftEverything();
    t.clock.now = new Date("2026-12-01T17:00:00Z"); // noon in New York, wherever the tests run
    const emails = await watchPrices(t.db, { now: t.clock.now, webUrl: "https://frankiesimms.com/wishy/", tz: "America/New_York", read: async () => ({ priceCents: 1000 }) });
    // Mum and Dad's gift is marked bought, so nobody is told; Grandma, who said she's getting it, is.
    expect(emails).toEqual([]);
    const grandma = t.person("Grandma");
    await t.frankie.call("POST", `/api/lists/${t.listId}/invite`, { email: "grandma@example.com" });
    const { json } = await t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title: "Wool socks", priceCents: 3000, links: [{ url: "https://www.rei.com/product/socks" }] });
    await grandma.call("POST", `/api/items/${json.items.find((i: { title: string }) => i.title === "Wool socks").id}/claim`);
    const told = await watchPrices(t.db, { now: t.clock.now, webUrl: "https://frankiesimms.com/wishy/", tz: "America/New_York", read: async () => ({ priceCents: 1000 }) });
    expect(told.map((e) => e.to)).toEqual(["grandma@example.com"]);
  });

  it("shows a gift's tracking number only to the people giving it", async () => {
    const t = await giftEverything();
    const numbers = async (who: typeof t.mum) => (await who.call("GET", `/api/lists/${t.listId}`)).json.items[0].claims.map((c: { tracking: string }) => c.tracking);
    expect(await numbers(t.mum)).toEqual(["1Z999AA10123456784"]);
    expect(await numbers(t.dad)).toEqual(["1Z999AA10123456784"]);
    const grandma = t.person("Grandma");
    await t.frankie.call("POST", `/api/lists/${t.listId}/invite`, { email: "grandma@example.com" });
    expect(await numbers(grandma)).toEqual([""]);
  });

  it("shows gifters every claim, gift not on the list and idea", async () => {
    const t = await giftEverything();
    const { json } = await t.mum.call("GET", `/api/lists/${t.listId}`);
    expect(json.seesGifts).toBe(true);
    expect(json.items[0].claims[0]).toMatchObject({ status: "bought", mine: true });
    expect(json.offList[0]).toMatchObject({ title: "Cascadia board game", mine: false });
    expect(json.ideas[0]).toMatchObject({ title: "Bike lights" });
  });

  it("hides the list from someone it isn't shared with", async () => {
    const t = await giftEverything();
    const { status, json } = await t.stranger.call("GET", `/api/lists/${t.listId}`);
    expect(status).toBe(404);
    expect(JSON.stringify(json)).not.toContain("AeroPress");
    expect((await t.stranger.call("POST", `/api/items/${t.itemId}/claim`)).status).toBe(404);
  });

  it("takes the list away from someone the owner stops sharing with", async () => {
    const t = await giftEverything();
    await t.frankie.call("PUT", `/api/lists/${t.listId}/viewers`, { userIds: [t.mum.id] });
    expect((await t.dad.call("GET", `/api/lists/${t.listId}`)).status).toBe(404);
    expect((await t.mum.call("GET", `/api/lists/${t.listId}`)).status).toBe(200);
  });

  it("won't let the owner share with someone they aren't connected to", async () => {
    const t = await family();
    const { status } = await t.frankie.call("PUT", `/api/lists/${t.listId}/viewers`, { userIds: [t.stranger.id] });
    expect(status).toBe(400);
  });
});

describe("ideas people keep for themselves", () => {
  it("never reach the person they're about, even after the reveal date", async () => {
    const t = await family();
    await t.mum.call("POST", "/api/saved", { forId: t.frankie.id, title: "Cast iron skillet", note: "Secret note" });
    t.clock.now = new Date(2026, 11, 27, 9);
    for (const r of [
      await t.frankie.call("GET", `/api/lists/${t.listId}`),
      await t.frankie.call("GET", "/api/home"),
      await t.frankie.call("GET", "/api/shopping"),
      await t.frankie.call("GET", "/api/people"),
    ]) expect(JSON.stringify(r.json)).not.toMatch(/skillet|Secret note/);
  });
});

describe("an item kept for only some of the people a list is shared with", () => {
  it("is nowhere in anything its owner's other viewers get, before or after the reveal date", async () => {
    const t = await family();
    const added = await t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title: "Bedroom wallpaper", audience: [t.mum.id] });
    const id = added.json.items.find((i: { title: string }) => i.title === "Bedroom wallpaper").id as string;
    await t.mum.call("POST", `/api/items/${id}/claim`);
    for (const day of [new Date(2026, 11, 2, 9), new Date(2026, 11, 28, 9)]) {
      t.clock.now = day;
      for (const r of [
        await t.dad.call("GET", `/api/lists/${t.listId}`),
        await t.dad.call("GET", "/api/home"),
        await t.dad.call("GET", "/api/shopping"),
        await t.dad.call("POST", `/api/items/${id}/claim`),
        await t.stranger.call("GET", `/api/lists/${t.listId}`),
      ]) expect(JSON.stringify(r.json)).not.toMatch(/wallpaper/i);
    }
  });
});


describe("gifts for different occasions", () => {
  async function withBirthday() {
    const t = await giftEverything();
    await t.frankie.call("PATCH", `/api/lists/${t.listId}`, { birthday: "12-12" });
    const { json: view } = await t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title: "Climbing shoes" });
    const shoes = view.items.find((i: { title: string }) => i.title === "Climbing shoes").id as string;
    // The birthday comes first, so it's what a gift is for when nothing is said.
    expect((await t.mum.call("POST", `/api/items/${shoes}/claim`)).status).toBe(200);
    return { ...t, shoes };
  }

  it("shows the owner only the gifts whose own day has come, and nothing that says there are others", async () => {
    const t = await withBirthday();
    for (const r of [await t.frankie.call("GET", `/api/lists/${t.listId}`), await t.frankie.call("PATCH", `/api/items/${t.shoes}`, { title: "Climbing shoes" })]) {
      for (const s of SECRETS) expect(JSON.stringify(r.json)).not.toContain(s);
    }
    t.clock.now = new Date(2026, 11, 13, 12);
    const { json } = await t.frankie.call("GET", `/api/lists/${t.listId}`);
    expect(json.received.map((g: { title: string }) => g.title)).toEqual(["Climbing shoes"]);
    expect(json.received[0]).toMatchObject({ forName: "Birthday", revealOn: "2026-12-13" });
    expect(json.items.map((i: { title: string }) => i.title)).toEqual(["AeroPress Go"]);
    expect(json.items[0]).not.toHaveProperty("claims");
    for (const s of ["Cascadia", "Wrapped already", "Bike lights", "offList", "ideas"]) expect(JSON.stringify(json)).not.toContain(s);
  });

  it("lets a giver pick the day the owner finds out, within a year", async () => {
    const t = await family();
    const claim = (body: object) => t.mum.call("POST", `/api/items/${t.itemId}/claim`, body);
    expect((await claim({ occasion: "date" })).status).toBe(400);
    expect((await claim({ occasion: "date", on: "2026-12-01" })).status).toBe(400);
    expect((await claim({ occasion: "date", on: "2028-01-01" })).status).toBe(400);
    expect((await claim({ occasion: "nope" })).status).toBe(400);
    expect((await claim({ occasion: "date", on: "2026-12-05" })).status).toBe(200);
    expect((await t.frankie.call("GET", `/api/lists/${t.listId}`)).json.received).toEqual([]);
    t.clock.now = new Date(2026, 11, 5, 9);
    expect((await t.frankie.call("GET", `/api/lists/${t.listId}`)).json.received).toMatchObject([{ title: "AeroPress Go", forName: "" }]);
  });

  it("won't let what a gift is for change once the owner has seen it", async () => {
    const t = await family();
    const { json } = await t.mum.call("POST", `/api/items/${t.itemId}/claim`, { occasion: "date", on: "2026-12-05" });
    const claimId = json.items[0].claims[0].id;
    t.clock.now = new Date(2026, 11, 6, 9);
    expect((await t.mum.call("PATCH", `/api/claims/${claimId}`, { occasion: "christmas" })).status).toBe(400);
  });

  it("keeps counting down what's left of a wish for more than one", async () => {
    const t = await family();
    const { json } = await t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title: "Socks", qty: 3 });
    const socks = json.items.find((i: { title: string }) => i.title === "Socks").id;
    await t.mum.call("POST", `/api/items/${socks}/claim`, { occasion: "date", on: "2026-12-05" });
    t.clock.now = new Date(2026, 11, 6, 9);
    const owner = (await t.frankie.call("GET", `/api/lists/${t.listId}`)).json;
    expect(owner.items.find((i: { id: string }) => i.id === socks).qty).toBe(2);
    // Editing what's shown keeps the one already given counted.
    const edited = (await t.frankie.call("PATCH", `/api/items/${socks}`, { title: "Wool socks", qty: 2 })).json;
    expect(edited.items.find((i: { id: string }) => i.id === socks).qty).toBe(2);
    const dads = (await t.dad.call("GET", `/api/lists/${t.listId}`)).json.items.find((i: { id: string }) => i.id === socks);
    expect(dads).toMatchObject({ qty: 2, claims: [] });
  });
});

// A gift for two people and an item on two lists each have a second owner, who usually sees the first one's list.
describe("the second owner of a shared gift, looking at the other list", () => {
  async function couple() {
    const t = setup();
    const mom = t.person("Mom");
    const dad = t.person("Dad");
    const kid = t.person("Kid");
    const momList = (await mom.call("POST", "/api/lists", { title: "Christmas 2026", revealOn: "2026-12-26" })).json.id as string;
    const dadList = (await dad.call("POST", "/api/lists", { title: "Christmas 2026", revealOn: "2026-12-26" })).json.id as string;
    await mom.call("POST", `/api/lists/${momList}/invite`, { email: "kid@example.com" });
    await dad.call("POST", `/api/lists/${dadList}/invite`, { email: "kid@example.com" });
    await mom.call("POST", `/api/lists/${momList}/invite`, { email: "dad@example.com" });
    return { ...t, mom, dad, kid, momList, dadList };
  }

  it("doesn't show a gift for two people to the other person it's for", async () => {
    const t = await couple();
    expect((await t.kid.call("POST", `/api/lists/${t.momList}/offlist`, { title: "Spa day", priceCents: 20000, alsoListId: t.dadList })).status).toBe(200);
    const before = (await t.dad.call("GET", `/api/lists/${t.momList}`)).json;
    expect(JSON.stringify(before)).not.toMatch(/Spa day|alsoFor/);
    // Kid still sees it there.
    expect((await t.kid.call("GET", `/api/lists/${t.momList}`)).json.offList).toHaveLength(1);
    t.clock.now = new Date(2026, 11, 27, 12);
    expect((await t.dad.call("GET", `/api/lists/${t.dadList}`)).json.received).toMatchObject([{ title: "Spa day" }]);
  });

  it("doesn't show who is getting an item that's on both partners' lists, or count it as taken", async () => {
    const t = await couple();
    expect((await t.mom.call("POST", "/api/partner", { personId: t.dad.id })).status).toBe(200);
    expect((await t.dad.call("POST", "/api/partner/accept")).status).toBe(200);
    const added = (await t.mom.call("POST", `/api/lists/${t.momList}/items`, { title: "Couch", sharedWithPartner: true })).json;
    const couch = added.items.find((i: { title: string }) => i.title === "Couch").id as string;
    const available = async () => (await t.dad.call("GET", "/api/home")).json.shared.find((l: { id: string }) => l.id === t.momList).availableCount;
    expect(await available()).toBe(1);
    expect((await t.kid.call("POST", `/api/items/${couch}/claim`)).status).toBe(200);
    const seen = (await t.dad.call("GET", `/api/lists/${t.momList}`)).json;
    expect(seen.items[0]).not.toHaveProperty("claims");
    expect(JSON.stringify(seen.items)).not.toContain("Kid");
    expect(await available()).toBe(1);
    // Kid, who isn't getting the couch as a gift, sees the claim.
    expect((await t.kid.call("GET", `/api/lists/${t.momList}`)).json.items[0].claims).toHaveLength(1);
    t.clock.now = new Date(2026, 11, 27, 12);
    // Given: it's off both lists, and each of them finds it under what they got.
    for (const [who, list] of [[t.mom, t.momList], [t.dad, t.dadList]] as const) {
      const { json } = await who.call("GET", `/api/lists/${list}`);
      expect(json.items).toEqual([]);
      expect(json.received).toMatchObject([{ title: "Couch", givers: [{ name: "Kid" }] }]);
    }
  });
});

// A wish that was once on someone's list too was their wish as well. However it came off, and wherever it is now, they're told
// nothing about who is getting it on any list they can still see it on.
describe("someone whose list a wish used to be on, looking at a list it's on now", () => {
  async function friends() {
    const t = setup();
    const people = { ann: t.person("Ann"), ben: t.person("Ben"), cat: t.person("Cat"), kid: t.person("Kid") };
    const lists: Record<string, string> = {};
    for (const [name, who] of Object.entries(people)) {
      if (name === "kid") continue;
      lists[name] = (await who.call("POST", "/api/lists", { title: "Wishlist" })).json.id;
      for (const other of Object.keys(people)) if (other !== name) await who.call("POST", `/api/lists/${lists[name]}/invite`, { email: `${other}@example.com` });
    }
    const partners = async (a: "ann" | "ben" | "cat", b: "ann" | "ben" | "cat") => {
      expect((await people[a].call("POST", "/api/partner", { personId: people[b].id })).status).toBe(200);
      expect((await people[b].call("POST", "/api/partner/accept")).status).toBe(200);
    };
    const share = (who: "ann" | "ben", id: string) => people[who].call("PATCH", `/api/items/${id}`, { title: "Couch", sharedWithPartner: true });
    await partners("ann", "ben");
    const { json } = await people.ann.call("POST", `/api/lists/${lists.ann}/items`, { title: "Couch", sharedWithPartner: true });
    return { ...t, ...people, lists, partners, share, couch: json.items[0].id as string };
  }
  type T = Awaited<ReturnType<typeof friends>>;

  /** What someone is told about the couch on a list, everywhere they could be told something. */
  async function told(t: T, who: T["ben"], list: string) {
    const claude = await connectClaude(t, who);
    const wish = (view: { items: { id: string }[] }) => view.items.find((i) => i.id === t.couch) as { claims?: { id: string }[] };
    const home = (await who.call("GET", "/api/home")).json.shared.find((l: { id: string }) => l.id === list);
    return {
      claims: wish((await who.call("GET", `/api/lists/${list}`)).json).claims,
      fromClaude: wish((await claude.tool("get_list", { list_id: list })).data).claims,
      wishes: home.itemCount,
      available: home.availableCount,
    };
  }

  /** Kid gets the couch, and nothing `who` can see or do about it on `lists` changes. */
  async function neverTold(t: T, who: T["ben"], lists: string[]) {
    const nothing = { claims: undefined, fromClaude: undefined, wishes: 1, available: 1 };
    for (const list of lists) expect(await told(t, who, list)).toEqual(nothing);
    const before = await who.call("POST", `/api/items/${t.couch}/claim`);
    expect(before).toMatchObject({ status: 403, json: { error: "This was on your list too, so you can't mark it as a gift." } });
    expect((await t.kid.call("POST", `/api/items/${t.couch}/claim`)).status).toBe(200);
    for (const list of lists) {
      expect(await told(t, who, list)).toEqual(nothing);
      // Kid, who never had it on a list, sees all of it.
      const kids = await told(t, t.kid, list);
      expect(kids).toMatchObject({ claims: [{ mine: true }], fromClaude: [{ mine: true }], available: 0 });
      expect((await who.call("POST", `/api/claims/${kids.claims![0].id}/join`)).status).toBe(403);
    }
    expect(await who.call("POST", `/api/items/${t.couch}/claim`)).toEqual(before);
  }

  it("is told nothing after the partnership ends", async () => {
    const t = await friends();
    await t.ben.call("DELETE", "/api/partner");
    await neverTold(t, t.ben, [t.lists.ann]);
  });

  it("is told nothing once it's on a new partner's list, on either list", async () => {
    const t = await friends();
    await t.ben.call("DELETE", "/api/partner");
    await t.partners("ann", "cat");
    expect((await t.share("ann", t.couch)).status).toBe(200);
    await neverTold(t, t.ben, [t.lists.ann, t.lists.cat]);
    // Nor are the two it belongs to now.
    expect((await told(t, t.cat, t.lists.ann)).claims).toBeUndefined();
    expect((await told(t, t.ann, t.lists.cat)).claims).toBeUndefined();
  });

  it("is told nothing after a new partner takes it off again", async () => {
    const t = await friends();
    await t.ben.call("DELETE", "/api/partner");
    await t.partners("ann", "cat");
    await t.share("ann", t.couch);
    expect((await t.cat.call("DELETE", `/api/items/${t.couch}`)).status).toBe(200);
    await neverTold(t, t.ben, [t.lists.ann]);
    expect((await told(t, t.cat, t.lists.ann)).claims).toBeUndefined();
  });

  it("is told nothing when it began on their list and has moved on twice", async () => {
    const t = await friends();
    // Ann takes it off, so it's Ben's now, and then it's on a new partner's list too.
    await t.ann.call("DELETE", `/api/items/${t.couch}`);
    await t.ann.call("DELETE", "/api/partner");
    await t.partners("ben", "cat");
    expect((await t.share("ben", t.couch)).status).toBe(200);
    await neverTold(t, t.ann, [t.lists.ben, t.lists.cat]);
  });

  it("is told nothing after deleting the list it was on", async () => {
    const t = await friends();
    expect((await t.ann.call("DELETE", `/api/lists/${t.lists.ann}`)).status).toBe(200);
    await neverTold(t, t.ann, [t.lists.ben]);
  });
});

describe("something to open in Wishy", () => {
  const INSIDE = ["Garden Barn", "GRDN", "tulip", "opening", "toOpen"];
  const card = { kind: "card", what: "Garden Barn", amount: "50", code: "GRDN 4471", note: "For the tulip bulbs" };

  it("isn't hinted at to its person before the day, in anything they ask for or are refused", async () => {
    const t = await family();
    const { json } = await t.mum.call("POST", `/api/lists/${t.listId}/wrapped`, { ...card, occasion: "christmas" });
    const id = json.myGifts[0].claimId;
    const claude = await connectClaude(t, t.frankie);
    const answers = [
      await t.frankie.call("GET", `/api/lists/${t.listId}`),
      await t.frankie.call("GET", "/api/home"),
      await t.frankie.call("GET", "/api/shopping"),
      await t.frankie.call("PATCH", `/api/items/${t.itemId}`, { title: "AeroPress" }),
      await claude.tool("get_home"),
      await claude.tool("get_list", { list_id: t.listId }),
    ];
    for (const a of answers) for (const s of [...INSIDE, id]) expect(JSON.stringify(a)).not.toContain(s);
    for (const path of ["open", "inside", "remind"]) expect(await t.frankie.call("POST", `/api/claims/${id}/${path}`)).toEqual(await t.frankie.call("POST", `/api/claims/nothing/${path}`));
  });

  it("leaves its wish on its person's list until it's opened, while the others see it's been given", async () => {
    const t = await family();
    const { json: taken } = await t.mum.call("POST", `/api/items/${t.itemId}/claim`, { occasion: "christmas" });
    const id = taken.myGifts[0].claimId;
    await t.mum.call("PUT", `/api/claims/${id}/inside`, card);
    const count = async () => (await t.frankie.call("GET", "/api/home")).json.mine[0].itemCount;
    const wishes = async (who: typeof t.frankie) => (await who.call("GET", `/api/lists/${t.listId}`)).json.items.map((i: any) => [i.title, i.qty]);
    const before = [await wishes(t.frankie), await count()];
    t.clock.now = new Date("2026-12-25T17:00:00Z");
    expect([await wishes(t.frankie), await count()]).toEqual(before);
    expect(await wishes(t.dad)).toEqual([]);
    // Saving the wish meanwhile keeps the number the screen showed, and it still goes once the gift is opened.
    expect((await t.frankie.call("PATCH", `/api/items/${t.itemId}`, { title: "AeroPress Go", qty: 1 })).json.items).toMatchObject([{ title: "AeroPress Go", qty: 1 }]);
    await t.frankie.call("POST", `/api/claims/${id}/open`);
    expect(await wishes(t.frankie)).toEqual([]);
    expect(await count()).toBe(0);
  });

  it("isn't shown to a partner whose list the same wish is on, until it's been opened", async () => {
    const t = await family();
    const { json: taken } = await t.mum.call("POST", `/api/items/${t.itemId}/claim`, { occasion: "christmas" });
    const id = taken.myGifts[0].claimId;
    await t.mum.call("PUT", `/api/claims/${id}/inside`, card);
    // Frankie and Dad then put the wish on both their lists, so it's Dad's to be given too.
    await t.frankie.call("POST", "/api/partner", { personId: t.dad.id });
    await t.dad.call("POST", "/api/partner/accept");
    const { json: dadHome } = await t.dad.call("GET", "/api/home");
    expect((await t.frankie.call("PATCH", `/api/items/${t.itemId}`, { title: "AeroPress Go", sharedWithPartner: true })).status).toBe(200);
    t.clock.now = new Date("2026-12-25T17:00:00Z");
    const dads = async () => (await t.dad.call("GET", `/api/lists/${dadHome.mine[0].id}`)).json;
    // The wish stays on both their lists until then: gone, it would say what's inside.
    expect((await dads()).items.map((i: any) => i.title)).toContain("AeroPress Go");
    expect((await dads()).received).toEqual([]);
    expect((await t.dad.call("GET", "/api/home")).json.toOpen).toBeUndefined();
    expect((await t.dad.call("POST", `/api/claims/${id}/open`)).status).toBe(404);
    await t.frankie.call("POST", `/api/claims/${id}/open`);
    expect((await dads()).received).toMatchObject([{ title: "AeroPress Go", opening: { opened: true } }]);
    expect((await dads()).items.map((i: any) => i.title)).not.toContain("AeroPress Go");
    expect(JSON.stringify(await dads())).not.toMatch(/GRDN|tulip/);
    expect((await t.dad.call("POST", `/api/claims/${id}/open`)).status).toBe(404);
  });
});

describe("a gift kept to its givers (Only me)", () => {
  it("is seen by nobody else giving, and by the person it's for only from the reveal date", async () => {
    const t = await family();
    const made = await t.mum.call("POST", `/api/lists/${t.listId}/offlist`, { title: "Family photo book", priceCents: 6500, private: true });
    expect(made.status).toBe(200);
    expect(made.json.offList[0]).toMatchObject({ title: "Family photo book", private: true, mine: true });
    expect((await t.mum.call("GET", "/api/shopping")).json.gifts[0]).toMatchObject({ title: "Family photo book", private: true });
    // Dad gives from the same list and sees nothing of it: not the gift, not that there's something hidden.
    const dads = (await t.dad.call("GET", `/api/lists/${t.listId}`)).json;
    expect(JSON.stringify(dads)).not.toMatch(/Family photo book|6500/);
    expect(dads.offList).toEqual([]);
    // Nor can he join it by its id.
    expect((await t.dad.call("POST", `/api/claims/${made.json.offList[0].id}/join`)).status).toBe(404);
    expect(JSON.stringify((await t.frankie.call("GET", `/api/lists/${t.listId}`)).json)).not.toMatch(/Family photo book/);
    t.clock.now = new Date(2026, 11, 27, 12);
    const frankies = (await t.frankie.call("GET", `/api/lists/${t.listId}`)).json;
    expect(frankies.received[0]).toMatchObject({ title: "Family photo book", givers: [{ name: "Mum" }] });
    expect(frankies.received[0]).not.toHaveProperty("private");
    expect((await t.dad.call("GET", `/api/lists/${t.listId}`)).json.offList).toEqual([]);
  });

  it("is seen by the people splitting it", async () => {
    const t = await family();
    await t.mum.call("POST", `/api/lists/${t.listId}/offlist`, { title: "Family photo book", private: true, withUserIds: [t.dad.id] });
    expect((await t.dad.call("GET", `/api/lists/${t.listId}`)).json.offList[0]).toMatchObject({ title: "Family photo book", private: true });
  });

  it("can be kept to yourself, or shown to the others again, after it's added", async () => {
    const t = await family();
    const id = (await t.mum.call("POST", `/api/lists/${t.listId}/offlist`, { title: "Family photo book" })).json.offList[0].id as string;
    expect((await t.dad.call("GET", `/api/lists/${t.listId}`)).json.offList).toHaveLength(1);
    // Only a giver can change it.
    expect((await t.dad.call("PATCH", `/api/claims/${id}`, { private: true })).status).toBe(403);
    expect((await t.mum.call("PATCH", `/api/claims/${id}`, { private: true })).status).toBe(200);
    expect((await t.dad.call("GET", `/api/lists/${t.listId}`)).json.offList).toEqual([]);
    expect((await t.mum.call("PATCH", `/api/claims/${id}`, { private: false })).status).toBe(200);
    expect((await t.dad.call("GET", `/api/lists/${t.listId}`)).json.offList).toHaveLength(1);
  });

  it("isn't offered for a gift on the list, which the others have to see", async () => {
    const t = await family();
    const claimId = (await t.mum.call("POST", `/api/items/${t.itemId}/claim`)).json.items[0].claims[0].id as string;
    const refused = await t.mum.call("PATCH", `/api/claims/${claimId}`, { private: true });
    expect(refused.status).toBe(400);
    expect(refused.json.error).toBe("Only a gift that isn't on the list can be kept to yourself.");
  });

  it("is hidden from whoever looks after the list", async () => {
    const t = await family();
    const lily = (await t.frankie.call("POST", "/api/kept", { name: "Lily" })).json as { listId: string };
    await t.frankie.call("POST", `/api/lists/${lily.listId}/invite`, { email: "mum@example.com" });
    expect((await t.mum.call("POST", `/api/lists/${lily.listId}/offlist`, { title: "Rocking horse", private: true })).status).toBe(200);
    expect(JSON.stringify((await t.frankie.call("GET", `/api/lists/${lily.listId}`)).json)).not.toMatch(/Rocking horse/);
  });

  it("for the whole family, is seen by none of them until their own reveal date, and by no other giver at all", async () => {
    const t = setup();
    const [mom, dad, kid, sis] = ["Mom", "Dad", "Kid", "Sis"].map((n) => t.person(n));
    const lists: string[] = [];
    for (const owner of [mom, dad, sis]) {
      const id = (await owner.call("POST", "/api/lists", { title: "Christmas 2026", revealOn: "2026-12-26" })).json.id as string;
      for (const who of ["mom", "dad", "kid", "sis"]) if (who !== owner.email.split("@")[0]) await owner.call("POST", `/api/lists/${id}/invite`, { email: `${who}@example.com` });
      lists.push(id);
    }
    const [momList, dadList, sisList] = lists;
    expect((await kid.call("POST", `/api/lists/${momList}/offlist`, { title: "Cabin weekend", alsoListIds: [dadList, sisList], private: true })).status).toBe(200);
    for (const who of [mom, dad, sis]) for (const list of lists) expect(JSON.stringify((await who.call("GET", `/api/lists/${list}`)).json)).not.toMatch(/Cabin weekend/);
    expect((await kid.call("GET", `/api/lists/${dadList}`)).json.offList[0]).toMatchObject({ title: "Cabin weekend", private: true, alsoFor: [{ name: "Mom" }, { name: "Sis" }] });
    t.clock.now = new Date(2026, 11, 27, 12);
    for (const [who, list] of [[mom, momList], [dad, dadList], [sis, sisList]] as const) {
      expect((await who.call("GET", `/api/lists/${list}`)).json.received).toMatchObject([{ title: "Cabin weekend" }]);
    }
  });
});
