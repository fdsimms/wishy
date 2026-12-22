import { describe, expect, it } from "vitest";
import { setup, WEB } from "./helpers.ts";
import { sendNewItemNotices } from "../src/watching.ts";

// Gifts for two people, like Mom and Dad: a gift one person gives to both, and an item that partners
// have on both their lists. Neither owner sees anything about gifts before their own reveal date.

async function couple() {
  const t = setup();
  const mom = t.person("Mom");
  const dad = t.person("Dad");
  const kid = t.person("Kid");
  const sis = t.person("Sis");
  const momList = (await mom.call("POST", "/api/lists", { title: "Christmas 2026", revealOn: "2026-12-26" })).json.id as string;
  const dadList = (await dad.call("POST", "/api/lists", { title: "Christmas 2026", revealOn: "2026-12-26" })).json.id as string;
  for (const [owner, list] of [[mom, momList], [dad, dadList]] as const) {
    for (const who of ["kid", "sis"]) await owner.call("POST", `/api/lists/${list}/invite`, { email: `${who}@example.com` });
  }
  // Mom shares with Dad, so they know each other.
  await mom.call("POST", `/api/lists/${momList}/invite`, { email: "dad@example.com" });
  return { ...t, mom, dad, kid, sis, momList, dadList };
}

type T = Awaited<ReturnType<typeof couple>>;

async function partners(t: T) {
  expect((await t.mom.call("POST", "/api/partner", { personId: t.dad.id })).status).toBe(200);
  expect((await t.dad.call("POST", "/api/partner/accept")).status).toBe(200);
}

const idOf = (json: { items: { id: string; title: string }[] }, title: string) => json.items.find((i) => i.title === title)!.id;

describe("a gift for two people", () => {
  it("shows once in Your shopping, under both, and to each owner from their own reveal date", async () => {
    const t = await couple();
    const made = await t.kid.call("POST", `/api/lists/${t.momList}/offlist`, { title: "Spa day", priceCents: 20000, alsoListId: t.dadList });
    expect(made.status).toBe(200);
    expect(made.json.offList[0]).toMatchObject({ title: "Spa day", alsoFor: [{ name: "Dad" }] });

    // The other list shows it too, naming the first one's owner.
    const fromDad = (await t.sis.call("GET", `/api/lists/${t.dadList}`)).json;
    expect(fromDad.offList[0]).toMatchObject({ title: "Spa day", alsoFor: [{ name: "Mom" }] });

    const shopping = (await t.kid.call("GET", "/api/shopping")).json;
    expect(shopping.gifts).toHaveLength(1);
    expect(shopping.gifts[0]).toMatchObject({ title: "Spa day", for: { name: "Mom" }, alsoFor: [{ name: "Dad" }] });
    const home = (await t.kid.call("GET", "/api/home")).json;
    expect(home.shopping).toMatchObject({ gifts: 1, people: 2 });

    // Neither owner sees a word of it before the reveal date.
    for (const [owner, list] of [[t.mom, t.momList], [t.dad, t.dadList]] as const) {
      const { json } = await owner.call("GET", `/api/lists/${list}`);
      // The owner sees who the list is shared with, so "Kid" is there. What matters is the gift.
      expect(JSON.stringify(json)).not.toMatch(/Spa day|20000|alsoFor/);
      expect(json).not.toHaveProperty("offList");
    }

    t.clock.now = new Date(2026, 11, 27, 12);
    for (const [owner, list, other] of [[t.mom, t.momList, "Dad"], [t.dad, t.dadList, "Mom"]] as const) {
      const { json } = await owner.call("GET", `/api/lists/${list}`);
      expect(json.offList[0]).toMatchObject({ title: "Spa day", alsoFor: [{ name: other }], priceCents: null });
    }
  });

  it("is thanked once, by whichever of them does it", async () => {
    const t = await couple();
    const claim = (await t.kid.call("POST", `/api/lists/${t.momList}/offlist`, { title: "Spa day", alsoListId: t.dadList })).json.offList[0].id as string;
    expect((await t.dad.call("PUT", `/api/claims/${claim}/thanked`, { thanked: true })).status).toBe(404);
    t.clock.now = new Date(2026, 11, 27, 12);
    expect((await t.dad.call("PUT", `/api/claims/${claim}/thanked`, { thanked: true })).status).toBe(200);
    expect((await t.mom.call("GET", `/api/lists/${t.momList}`)).json.offList[0].thanked).toBe(true);
  });

  it("can be split with people who see both lists, and no one else", async () => {
    const t = await couple();
    const ok = await t.kid.call("POST", `/api/lists/${t.momList}/offlist`, { title: "Spa day", alsoListId: t.dadList, withUserIds: [t.sis.id] });
    expect(ok.json.offList[0].givers.map((g: { name: string }) => g.name)).toEqual(["Kid", "Sis"]);
    // Dad can't be one of the people splitting a gift that's for him.
    const dads = await t.kid.call("POST", `/api/lists/${t.momList}/offlist`, { title: "Rug", alsoListId: t.dadList, withUserIds: [t.dad.id] });
    expect(dads.status).toBe(400);
  });

  it("refuses a second list that is the same person's, your own, or one you can't see", async () => {
    const t = await couple();
    const extra = (await t.mom.call("POST", "/api/lists", { title: "Another", revealOn: "2026-12-26" })).json.id as string;
    await t.mom.call("POST", `/api/lists/${extra}/invite`, { email: "kid@example.com" });
    expect((await t.kid.call("POST", `/api/lists/${t.momList}/offlist`, { title: "X", alsoListId: extra })).status).toBe(400);
    expect((await t.kid.call("POST", `/api/lists/${t.momList}/offlist`, { title: "X", alsoListId: t.momList })).status).toBe(400);
    // Dad can see Mom's list, but a gift for his own list isn't his to mark.
    expect((await t.dad.call("POST", `/api/lists/${t.momList}/offlist`, { title: "X", alsoListId: t.dadList })).status).toBe(403);
    const stranger = t.person("Stranger");
    expect((await stranger.call("POST", `/api/lists/${t.momList}/offlist`, { title: "X", alsoListId: t.dadList })).status).toBe(404);
  });

  it("goes with the first list when it is deleted, and stays with the first when the second is", async () => {
    const t = await couple();
    await t.kid.call("POST", `/api/lists/${t.momList}/offlist`, { title: "Spa day", alsoListId: t.dadList });
    await t.dad.call("DELETE", `/api/lists/${t.dadList}`);
    expect((await t.kid.call("GET", "/api/shopping")).json.gifts[0]).toMatchObject({ title: "Spa day", for: { name: "Mom" } });
    expect((await t.kid.call("GET", "/api/shopping")).json.gifts[0]).not.toHaveProperty("alsoFor");
  });
});

describe("a gift for the whole family", () => {
  /** The couple, plus Grandma, whose list Kid and Sis give from too. Mom shares her list with everyone. */
  async function threeOf() {
    const t = await couple();
    const grandma = t.person("Grandma");
    const grandmaList = (await grandma.call("POST", "/api/lists", { title: "Christmas 2026", revealOn: "2026-12-26" })).json.id as string;
    for (const who of ["kid", "sis"]) await grandma.call("POST", `/api/lists/${grandmaList}/invite`, { email: `${who}@example.com` });
    await t.mom.call("POST", `/api/lists/${t.momList}/invite`, { email: "grandma@example.com" });
    return { ...t, grandma, grandmaList };
  }

  it("is for everyone picked, shows on each of their lists, and stays hidden from each of them until their reveal date", async () => {
    const t = await threeOf();
    const made = await t.kid.call("POST", `/api/lists/${t.momList}/offlist`, { title: "Cabin weekend", priceCents: 30001, alsoListIds: [t.dadList, t.grandmaList] });
    expect(made.status).toBe(200);
    expect(made.json.offList[0]).toMatchObject({ title: "Cabin weekend", alsoFor: [{ name: "Dad" }, { name: "Grandma" }] });
    // Sis sees it on every list it's for, with the others it's for named.
    expect((await t.sis.call("GET", `/api/lists/${t.grandmaList}`)).json.offList[0]).toMatchObject({ title: "Cabin weekend", alsoFor: [{ name: "Mom" }, { name: "Dad" }] });

    const shopping = (await t.kid.call("GET", "/api/shopping")).json;
    expect(shopping.gifts).toHaveLength(1);
    expect(shopping.gifts[0]).toMatchObject({ for: { name: "Mom" }, alsoFor: [{ name: "Dad" }, { name: "Grandma" }], myShareCents: 30001 });
    // Home counts it once, under three people, and spends a third of it on each.
    const home = (await t.kid.call("GET", "/api/home")).json;
    expect(home.shopping).toMatchObject({ gifts: 1, people: 3 });
    const spent = (id: string) => home.shared.find((l: { id: string }) => l.id === id).spentCents;
    expect([spent(t.momList), spent(t.dadList), spent(t.grandmaList)]).toEqual([10001, 10000, 10000]);
    expect(home.shared.find((l: { id: string }) => l.id === t.grandmaList).myGifts).toBe(1);

    // None of them sees it before the reveal date, on their own list or on Mom's.
    for (const [who, list] of [[t.mom, t.momList], [t.dad, t.dadList], [t.grandma, t.grandmaList], [t.dad, t.momList], [t.grandma, t.momList]] as const) {
      expect(JSON.stringify((await who.call("GET", `/api/lists/${list}`)).json)).not.toMatch(/Cabin weekend|30001/);
    }
    t.clock.now = new Date(2026, 11, 27, 12);
    expect((await t.grandma.call("GET", `/api/lists/${t.grandmaList}`)).json.offList[0]).toMatchObject({ title: "Cabin weekend", alsoFor: [{ name: "Mom" }, { name: "Dad" }] });
    // Thanked once, by whichever of them does it.
    expect((await t.grandma.call("PUT", `/api/claims/${made.json.offList[0].id}/thanked`, { thanked: true })).status).toBe(200);
  });

  it("can only be split with people who see every list it's for", async () => {
    const t = await threeOf();
    const ok = await t.kid.call("POST", `/api/lists/${t.momList}/offlist`, { title: "Cabin weekend", alsoListIds: [t.dadList, t.grandmaList], withUserIds: [t.sis.id] });
    expect(ok.status).toBe(200);
    // Grandma's list isn't shared with Dad, so Dad can't split it even if it weren't for him.
    const extra = t.person("Cousin");
    await t.mom.call("POST", `/api/lists/${t.momList}/invite`, { email: "cousin@example.com" });
    await t.dad.call("POST", `/api/lists/${t.dadList}/invite`, { email: "cousin@example.com" });
    const refused = await t.kid.call("POST", `/api/lists/${t.momList}/offlist`, { title: "Rug", alsoListIds: [t.dadList, t.grandmaList], withUserIds: [extra.id] });
    expect(refused.status).toBe(400);
    expect(refused.json.error).toMatch(/all these lists are shared with/);
  });

  it("refuses the same person twice", async () => {
    const t = await threeOf();
    const extra = (await t.dad.call("POST", "/api/lists", { title: "Another", revealOn: "2026-12-26" })).json.id as string;
    await t.dad.call("POST", `/api/lists/${extra}/invite`, { email: "kid@example.com" });
    const refused = await t.kid.call("POST", `/api/lists/${t.momList}/offlist`, { title: "X", alsoListIds: [t.dadList, extra] });
    expect(refused.status).toBe(400);
    expect(refused.json.error).toBe("Pick each person it's for only once.");
  });

  it("drops only the person whose list is deleted", async () => {
    const t = await threeOf();
    await t.kid.call("POST", `/api/lists/${t.momList}/offlist`, { title: "Cabin weekend", alsoListIds: [t.dadList, t.grandmaList] });
    await t.dad.call("DELETE", `/api/lists/${t.dadList}`);
    expect((await t.kid.call("GET", "/api/shopping")).json.gifts[0]).toMatchObject({ for: { name: "Mom" }, alsoFor: [{ name: "Grandma" }] });
  });
});

describe("partners", () => {
  it("need the other person to agree before anything is shared", async () => {
    const t = await couple();
    const { json: added } = await t.mom.call("POST", `/api/lists/${t.momList}/items`, { title: "Couch", sharedWithPartner: true });
    expect(added.error).toMatch(/partner/i);

    expect((await t.mom.call("POST", "/api/partner", { personId: t.dad.id })).json.partner).toMatchObject({ state: "asked", person: { name: "Dad" } });
    expect((await t.dad.call("GET", "/api/home")).json.partner).toMatchObject({ state: "invited", person: { name: "Mom" } });
    // Asking isn't agreeing.
    expect((await t.mom.call("POST", `/api/lists/${t.momList}/items`, { title: "Couch", sharedWithPartner: true })).status).toBe(400);
    // Nobody can accept for the person who asked.
    expect((await t.mom.call("POST", "/api/partner/accept")).status).toBe(404);
    expect((await t.dad.call("POST", "/api/partner/accept")).json.partner).toMatchObject({ state: "linked" });
    expect((await t.mom.call("GET", "/api/home")).json.partner).toMatchObject({ state: "linked", person: { name: "Dad" } });
  });

  it("can be asked only by and for people you share lists with, one partner each", async () => {
    const t = await couple();
    const stranger = t.person("Stranger");
    expect((await t.mom.call("POST", "/api/partner", { personId: stranger.id })).status).toBe(404);
    expect((await t.mom.call("POST", "/api/partner", { personId: t.mom.id })).status).toBe(400);
    await t.mom.call("POST", "/api/partner", { personId: t.dad.id });
    expect((await t.mom.call("POST", "/api/partner", { personId: t.kid.id })).status).toBe(409);
    // If the one they asked asks back, that's a yes.
    expect((await t.dad.call("POST", "/api/partner", { personId: t.mom.id })).json.partner).toMatchObject({ state: "linked" });
  });

  it("can be removed from either side, which puts items back on the list they began on", async () => {
    const t = await couple();
    await partners(t);
    const view = (await t.mom.call("POST", `/api/lists/${t.momList}/items`, { title: "Couch", sharedWithPartner: true })).json;
    expect((await t.dad.call("GET", `/api/lists/${t.dadList}`)).json.items).toHaveLength(1);
    expect(view.items[0].shared).toMatchObject({ with: { name: "Dad" }, hosted: true });
    expect((await t.dad.call("DELETE", "/api/partner")).status).toBe(200);
    expect((await t.dad.call("GET", `/api/lists/${t.dadList}`)).json.items).toHaveLength(0);
    expect((await t.mom.call("GET", `/api/lists/${t.momList}`)).json.items).toHaveLength(1);
    expect((await t.mom.call("GET", "/api/home")).json).not.toHaveProperty("partner");
  });
});

describe("an item on both partners' lists", () => {
  async function shared() {
    const t = await couple();
    await partners(t);
    const view = (await t.mom.call("POST", `/api/lists/${t.momList}/items`, { title: "Couch", priceCents: 90000, sharedWithPartner: true })).json;
    return { ...t, couch: idOf(view, "Couch") };
  }

  it("shows on both lists, saying whose the other one is", async () => {
    const t = await shared();
    const dads = (await t.dad.call("GET", `/api/lists/${t.dadList}`)).json;
    expect(dads.items[0]).toMatchObject({ title: "Couch", shared: { with: { name: "Mom" }, hosted: false } });
    const kids = (await t.kid.call("GET", `/api/lists/${t.dadList}`)).json;
    expect(kids.items[0].shared).toMatchObject({ with: { name: "Mom" } });
    const home = (await t.kid.call("GET", "/api/home")).json;
    expect(home.shared.map((l: { itemCount: number }) => l.itemCount)).toEqual([1, 1]);
    expect((await t.dad.call("GET", "/api/home")).json.mine[0].itemCount).toBe(1);
  });

  it("is used up once, whichever list it was taken from", async () => {
    const t = await shared();
    // The kid takes it from Dad's list. It's taken on Mom's too, for her sister.
    await t.kid.call("POST", `/api/items/${t.couch}/claim`);
    const sis = (await t.sis.call("GET", `/api/lists/${t.momList}`)).json;
    expect(sis.items[0].claims).toHaveLength(1);
    expect((await t.sis.call("POST", `/api/items/${t.couch}/claim`)).status).toBe(409);
    expect((await t.kid.call("GET", "/api/shopping")).json.gifts[0]).toMatchObject({ title: "Couch", for: { name: "Mom" }, alsoFor: [{ name: "Dad" }] });
    const home = (await t.sis.call("GET", "/api/home")).json;
    expect(home.shared.map((l: { availableCount: number }) => l.availableCount)).toEqual([0, 0]);
  });

  it("lets someone who only sees the second list take it and answer from that list", async () => {
    const t = await shared();
    const onlyDads = t.person("Cousin");
    await t.dad.call("POST", `/api/lists/${t.dadList}/invite`, { email: "cousin@example.com" });
    const { status, json } = await onlyDads.call("POST", `/api/items/${t.couch}/claim`);
    expect(status).toBe(200);
    expect(json.id).toBe(t.dadList);
    const claim = json.items[0].claims[0].id as string;
    expect((await onlyDads.call("POST", `/api/claims/${claim}/leave`)).json.id).toBe(t.dadList);
  });

  it("keeps what is claimed from both owners until each one's reveal date, and never lets either take it", async () => {
    const t = await shared();
    await t.kid.call("POST", `/api/items/${t.couch}/claim`);
    for (const [owner, list] of [[t.mom, t.momList], [t.dad, t.dadList]] as const) {
      const { json } = await owner.call("GET", `/api/lists/${list}`);
      expect(JSON.stringify(json.items)).not.toMatch(/Kid|claims/);
    }
    // Dad can see Mom's list, but the couch is on his own list too, so it isn't his to take.
    expect((await t.dad.call("POST", `/api/items/${t.couch}/claim`)).status).toBe(403);
    expect((await t.mom.call("POST", `/api/items/${t.couch}/claim`)).status).toBe(403);
    // Moving Dad's reveal date later leaves him in the dark while Mom sees it.
    await t.dad.call("PATCH", `/api/lists/${t.dadList}`, { revealOn: "2027-01-15" });
    t.clock.now = new Date(2026, 11, 27, 12);
    expect((await t.mom.call("GET", `/api/lists/${t.momList}`)).json.items[0].claims).toHaveLength(1);
    expect(JSON.stringify((await t.dad.call("GET", `/api/lists/${t.dadList}`)).json.items)).not.toMatch(/Kid|claims/);
  });

  it("can be changed by either owner, and the change shows on both lists", async () => {
    const t = await shared();
    const { status } = await t.dad.call("PATCH", `/api/items/${t.couch}`, { title: "Big couch", priceCents: 95000 });
    expect(status).toBe(200);
    expect((await t.mom.call("GET", `/api/lists/${t.momList}`)).json.items[0]).toMatchObject({ title: "Big couch", priceCents: 95000, shared: { hosted: true } });
    // Only the list it began on says who sees it.
    await t.dad.call("PATCH", `/api/items/${t.couch}`, { title: "Big couch", draft: true, audience: [t.kid.id] });
    expect((await t.mom.call("GET", `/api/lists/${t.momList}`)).json.items[0]).not.toHaveProperty("draft");
    expect((await t.kid.call("GET", `/api/lists/${t.momList}`)).json.items).toHaveLength(1);
  });

  it("can't be a draft, kept for only some people, or for another occasion", async () => {
    const t = await shared();
    expect((await t.mom.call("PATCH", `/api/items/${t.couch}`, { title: "Couch", draft: true })).status).toBe(400);
    expect((await t.mom.call("PATCH", `/api/items/${t.couch}`, { title: "Couch", audience: [t.kid.id] })).status).toBe(400);
    expect((await t.mom.call("PATCH", `/api/lists/${t.momList}`, { occasions: [{ name: "Birthday", revealOn: "2026-12-12" }] })).status).toBe(400);
    // Once it's off the other list, it can be.
    expect((await t.mom.call("PATCH", `/api/items/${t.couch}`, { title: "Couch", sharedWithPartner: false, draft: true })).status).toBe(200);
    // And a draft can't be put on someone else's list.
    const draft = idOf((await t.mom.call("POST", `/api/lists/${t.momList}/items`, { title: "Idea", draft: true })).json, "Idea");
    expect((await t.mom.call("PATCH", `/api/items/${draft}`, { title: "Idea", sharedWithPartner: true })).status).toBe(400);
    const withOccasions = await couple();
    await partners(withOccasions);
    await withOccasions.dad.call("PATCH", `/api/lists/${withOccasions.dadList}`, { occasions: [{ name: "Birthday", revealOn: "2026-12-12" }] });
    expect((await withOccasions.mom.call("POST", `/api/lists/${withOccasions.momList}/items`, { title: "Couch", sharedWithPartner: true })).status).toBe(400);
  });

  it("goes only to a partner's list for the same Christmas", async () => {
    const t = await couple();
    await partners(t);
    t.db.prepare("UPDATE lists SET reveal_on = '2027-12-26' WHERE id = ?").run(t.dadList);
    const { status, json } = await t.mom.call("POST", `/api/lists/${t.momList}/items`, { title: "Couch", sharedWithPartner: true });
    expect(status).toBe(400);
    expect(json.error).toMatch(/Dad doesn't have a list for this Christmas/);
  });

  it("stays on the other list, with its gifts, when the list it began on takes it off", async () => {
    const t = await shared();
    await t.kid.call("POST", `/api/items/${t.couch}/claim`);
    const { status, json } = await t.mom.call("DELETE", `/api/items/${t.couch}`);
    expect(status).toBe(200);
    expect(json.items).toHaveLength(0);
    // Nobody who was getting it is told it came off a list.
    expect(t.mailer.sent.some((m) => /couch/i.test(m.subject))).toBe(false);
    const dads = (await t.sis.call("GET", `/api/lists/${t.dadList}`)).json;
    expect(dads.items[0]).toMatchObject({ title: "Couch" });
    expect(dads.items[0]).not.toHaveProperty("shared");
    expect(dads.items[0].claims).toHaveLength(1);
    expect((await t.kid.call("GET", "/api/shopping")).json.gifts[0]).toMatchObject({ for: { name: "Dad" }, removed: false });
  });

  it("leaves the list it began on when the other list takes it off", async () => {
    const t = await shared();
    await t.kid.call("POST", `/api/items/${t.couch}/claim`);
    const { json } = await t.dad.call("DELETE", `/api/items/${t.couch}`);
    expect(json.items).toHaveLength(0);
    const moms = (await t.sis.call("GET", `/api/lists/${t.momList}`)).json;
    expect(moms.items[0]).toMatchObject({ title: "Couch" });
    expect(moms.items[0]).not.toHaveProperty("shared");
    expect(moms.items[0].claims).toHaveLength(1);
  });

  it("has its own place on each list", async () => {
    const t = await shared();
    await t.dad.call("POST", `/api/lists/${t.dadList}/items`, { title: "Socks" });
    const socks = idOf((await t.dad.call("GET", `/api/lists/${t.dadList}`)).json, "Socks");
    // Dad moves the couch below his socks. Mom's list isn't touched.
    await t.mom.call("POST", `/api/lists/${t.momList}/items`, { title: "Lamp" });
    const order = (await t.dad.call("PUT", `/api/lists/${t.dadList}/order`, { itemIds: [socks, t.couch] })).json;
    expect(order.items.map((i: { title: string }) => i.title)).toEqual(["Socks", "Couch"]);
    expect((await t.mom.call("GET", `/api/lists/${t.momList}`)).json.items.map((i: { title: string }) => i.title)).toEqual(["Lamp", "Couch"]);
  });
});

describe("shared items and the rest of the app", () => {
  async function sharedCouch() {
    const t = await couple();
    await partners(t);
    const view = (await t.mom.call("POST", `/api/lists/${t.momList}/items`, { title: "Couch", sharedWithPartner: true })).json;
    return { ...t, couch: idOf(view, "Couch") };
  }
  const titles = async (who: { call: (m: string, p: string) => Promise<{ json: any }> }, list: string) => (await who.call("GET", `/api/lists/${list}`)).json.items.map((i: { title: string }) => i.title);
  const nextOf = async (who: { call: (m: string, p: string) => Promise<{ json: any }> }, list: string) => (await who.call("POST", `/api/lists/${list}/next-year`)).json.id as string;

  it("goes on both lists next year, whichever list is carried over first", async () => {
    const t = await sharedCouch();
    t.clock.now = new Date(2027, 0, 5, 12);
    const momNext = await nextOf(t.mom, t.momList);
    // Dad's list for the new year isn't there yet, so for now it's only on Mom's.
    expect(await titles(t.mom, momNext)).toEqual(["Couch"]);
    expect((await t.mom.call("GET", `/api/lists/${momNext}`)).json.items[0]).not.toHaveProperty("shared");
    const dadNext = await nextOf(t.dad, t.dadList);
    expect(await titles(t.dad, dadNext)).toEqual(["Couch"]);
    expect((await t.mom.call("GET", `/api/lists/${momNext}`)).json.items[0].shared).toMatchObject({ with: { name: "Dad" }, hosted: true });
    expect((await t.dad.call("GET", `/api/lists/${dadNext}`)).json.items[0].shared).toMatchObject({ with: { name: "Mom" }, hosted: false });
    // Last year's stays as it was.
    expect((await t.dad.call("GET", `/api/lists/${t.dadList}`)).json.items[0].shared).toBeDefined();
  });

  it("goes on both lists next year when the partner's list was made first", async () => {
    const t = await sharedCouch();
    t.clock.now = new Date(2027, 0, 5, 12);
    const dadNext = await nextOf(t.dad, t.dadList);
    // The couch began on Mom's list, so it comes along when hers does.
    expect(await titles(t.dad, dadNext)).toEqual([]);
    const momNext = await nextOf(t.mom, t.momList);
    expect((await t.dad.call("GET", `/api/lists/${dadNext}`)).json.items[0].shared).toMatchObject({ with: { name: "Mom" } });
    expect((await t.mom.call("GET", `/api/lists/${momNext}`)).json.items[0].shared).toMatchObject({ with: { name: "Dad" } });
  });

  it("isn't carried to the partner's list once they're no longer partners", async () => {
    const t = await sharedCouch();
    t.clock.now = new Date(2027, 0, 5, 12);
    const momNext = await nextOf(t.mom, t.momList);
    await t.mom.call("DELETE", "/api/partner");
    const dadNext = await nextOf(t.dad, t.dadList);
    expect(await titles(t.dad, dadNext)).toEqual([]);
    expect((await t.mom.call("GET", `/api/lists/${momNext}`)).json.items[0]).not.toHaveProperty("shared");
  });

  it("emails someone watching the second list that it's new there, and takes that back if it comes off", async () => {
    const t = await couple();
    await partners(t);
    await t.kid.call("PUT", `/api/lists/${t.dadList}/buying`, { watching: true });
    t.clock.now = new Date(t.clock.now.getTime() + 60_000);
    await t.mom.call("POST", `/api/lists/${t.momList}/items`, { title: "Couch", sharedWithPartner: true });
    await t.mom.call("POST", `/api/lists/${t.momList}/items`, { title: "Lamp", sharedWithPartner: true });
    const lamp = (await t.mom.call("GET", `/api/lists/${t.momList}`)).json.items.find((i: { title: string }) => i.title === "Lamp").id as string;
    await t.mom.call("PATCH", `/api/items/${lamp}`, { title: "Lamp", sharedWithPartner: false });
    t.clock.now = new Date(t.clock.now.getTime() + 11 * 60_000);
    t.mailer.sent.length = 0;
    expect(await sendNewItemNotices(t.db, t.mailer, { now: t.clock.now, webUrl: WEB })).toBe(1);
    const mail = JSON.stringify(t.mailer.sent[0]);
    expect(mail).toContain("Couch");
    expect(mail).not.toContain("Lamp");
  });
});

describe("an item on both lists, when things change around it", () => {
  const shared = async () => {
    const t = await couple();
    await partners(t);
    const view = (await t.mom.call("POST", `/api/lists/${t.momList}/items`, { title: "Couch", sharedWithPartner: true })).json;
    return { ...t, couch: idOf(view, "Couch") };
  };

  it("still hides who is getting it from an owner who took it off their own list", async () => {
    const t = await shared();
    await t.kid.call("POST", `/api/items/${t.couch}/claim`);
    expect((await t.dad.call("DELETE", `/api/items/${t.couch}`)).status).toBe(200);
    const seen = (await t.dad.call("GET", `/api/lists/${t.momList}`)).json;
    expect(seen.items[0]).not.toHaveProperty("claims");
    expect(JSON.stringify(seen.items)).not.toContain("Kid");
    // Trying to take it doesn't tell him it's taken either.
    expect((await t.dad.call("POST", `/api/items/${t.couch}/claim`)).status).toBe(403);
    t.clock.now = new Date(2026, 11, 27, 12);
    expect((await t.dad.call("GET", `/api/lists/${t.momList}`)).json.items[0].claims).toHaveLength(1);
  });

  it("comes along to next year while the other owner is still waiting for their reveal date", async () => {
    const t = await shared();
    await t.dad.call("PATCH", `/api/lists/${t.dadList}`, { title: "Christmas 2026", revealOn: "2027-01-15" });
    await t.kid.call("POST", `/api/items/${t.couch}/claim`);
    t.clock.now = new Date(2026, 11, 27, 12);
    const next = (await t.mom.call("POST", `/api/lists/${t.momList}/next-year`)).json.id as string;
    expect((await t.mom.call("GET", `/api/lists/${next}`)).json.items.map((i: { title: string }) => i.title)).toEqual(["Couch"]);
  });

  it("can go from a draft onto both lists in one save", async () => {
    const t = await shared();
    const view = (await t.mom.call("POST", `/api/lists/${t.momList}/items`, { title: "Rug", draft: true })).json;
    const rug = idOf(view, "Rug");
    expect((await t.mom.call("PATCH", `/api/items/${rug}`, { title: "Rug", draft: false, sharedWithPartner: true })).status).toBe(200);
    expect((await t.dad.call("GET", `/api/lists/${t.dadList}`)).json.items.map((i: { title: string }) => i.title)).toContain("Rug");
  });

  it("still goes on the partner's new list after it's edited while waiting for that list", async () => {
    const t = await shared();
    const momNext = (await t.mom.call("POST", `/api/lists/${t.momList}/next-year`)).json.id as string;
    const copy = idOf((await t.mom.call("GET", `/api/lists/${momNext}`)).json, "Couch");
    expect((await t.mom.call("PATCH", `/api/items/${copy}`, { title: "Big couch", sharedWithPartner: false })).status).toBe(200);
    const dadNext = (await t.dad.call("POST", `/api/lists/${t.dadList}/next-year`)).json.id as string;
    expect((await t.dad.call("GET", `/api/lists/${dadNext}`)).json.items.map((i: { title: string }) => i.title)).toContain("Big couch");
  });

  it("stays on the partner's list, with its gifts, when the list it began on is deleted", async () => {
    const t = await shared();
    await t.kid.call("POST", `/api/items/${t.couch}/claim`);
    expect((await t.mom.call("DELETE", `/api/lists/${t.momList}`)).status).toBe(200);
    const seen = (await t.kid.call("GET", `/api/lists/${t.dadList}`)).json;
    expect(seen.items.map((i: { title: string }) => i.title)).toEqual(["Couch"]);
    expect(seen.items[0].claims).toHaveLength(1);
  });

  it("shows in Your shopping under the list the giver can open", async () => {
    const t = await shared();
    const cousin = t.person("Cousin");
    await t.dad.call("POST", `/api/lists/${t.dadList}/invite`, { email: "cousin@example.com" });
    expect((await cousin.call("POST", `/api/items/${t.couch}/claim`)).status).toBe(200);
    const gift = (await cousin.call("GET", "/api/shopping")).json.gifts[0];
    expect(gift).toMatchObject({ listId: t.dadList, for: { name: "Dad" }, alsoFor: [{ name: "Mom" }] });
    expect((await cousin.call("GET", `/api/lists/${gift.listId}`)).status).toBe(200);
  });
});

describe("deleting a list that a gift for two people was marked on", () => {
  it("leaves the gift on the other person's list and in Your shopping, whichever list goes", async () => {
    for (const [gone, left] of [["momList", "dadList"], ["dadList", "momList"]] as const) {
      const t = await couple();
      const lists = { momList: t.momList, dadList: t.dadList };
      await t.kid.call("POST", `/api/lists/${t.momList}/offlist`, { title: "Weekend away", alsoListIds: [t.dadList] });
      t.mailer.sent.length = 0;
      expect((await (gone === "momList" ? t.mom : t.dad).call("DELETE", `/api/lists/${lists[gone]}`)).status).toBe(200);
      const { gifts } = (await t.kid.call("GET", "/api/shopping")).json;
      expect(gifts.map((g: { title: string; listId: string; alsoFor?: unknown }) => [g.title, g.listId, g.alsoFor])).toEqual([["Weekend away", lists[left], undefined]]);
      expect((await t.kid.call("GET", `/api/lists/${lists[left]}`)).json.offList.map((g: { title: string }) => g.title)).toEqual(["Weekend away"]);
      // Still a gift, so nobody is told it's gone; and still a surprise for the one it's left for.
      expect(t.mailer.sent).toEqual([]);
      expect(JSON.stringify((await (gone === "momList" ? t.dad : t.mom).call("GET", `/api/lists/${lists[left]}`)).json)).not.toContain("Weekend away");
    }
  });
});
