import { describe, expect, it } from "vitest";
import { createSession } from "../src/auth.ts";
import { ORIGIN, family } from "./helpers.ts";

describe("claiming", () => {
  it("lets one person get a single item, and tells the next who got there first", async () => {
    const t = await family();
    expect((await t.mum.call("POST", `/api/items/${t.itemId}/claim`)).status).toBe(200);
    const second = await t.dad.call("POST", `/api/items/${t.itemId}/claim`);
    expect(second.status).toBe(409);
    expect(second.json.error).toBe("Mum is already getting this one, so we've updated the list.");
  });

  it("names who got there first the way the list does, and never by their whole email address", async () => {
    const t = await family();
    await t.frankie.call("POST", `/api/lists/${t.listId}/invite`, { email: "grandma@example.com" });
    const grandma = t.db.prepare("SELECT id FROM users WHERE email = 'grandma@example.com'").get() as { id: string };
    const cookie = `wishy_session=${createSession(t.db, grandma.id, t.clock.now)}`;
    await t.app.request(`/api/items/${t.itemId}/claim`, { method: "POST", headers: { Cookie: cookie, Origin: ORIGIN } });
    // She hasn't said her name yet.
    const { status, json } = await t.dad.call("POST", `/api/items/${t.itemId}/claim`);
    expect(status).toBe(409);
    expect(json.error).toBe("grandma is already getting this one, so we've updated the list.");
    expect((await t.dad.call("GET", `/api/lists/${t.listId}`)).json.items[0].claims[0].givers[0].name).toBe("grandma");
  });

  it("splits an item wanted several times between people", async () => {
    const t = await family();
    const { json } = await t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title: "Socks", qty: 3 });
    const socks = json.items.find((i: { title: string }) => i.title === "Socks").id;
    await t.mum.call("POST", `/api/items/${socks}/claim`);
    await t.mum.call("POST", `/api/items/${socks}/claim`);
    await t.dad.call("POST", `/api/items/${socks}/claim`);
    const last = await t.dad.call("POST", `/api/items/${socks}/claim`);
    expect(last.status).toBe(409);
    const mine = (await t.mum.call("GET", `/api/lists/${t.listId}`)).json.items.find((i: { id: string }) => i.id === socks);
    expect(mine.claims.map((c: { qty: number }) => c.qty)).toEqual([2, 1]);
  });

  it("lets anyone get an open-ended item", async () => {
    const t = await family();
    const { json } = await t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title: "Any book", openEnded: true });
    const book = json.items.find((i: { title: string }) => i.title === "Any book").id;
    expect((await t.mum.call("POST", `/api/items/${book}/claim`)).status).toBe(200);
    expect((await t.dad.call("POST", `/api/items/${book}/claim`)).status).toBe(200);
  });

  it("frees the item when the last person going in on it leaves", async () => {
    const t = await family();
    const { json } = await t.mum.call("POST", `/api/items/${t.itemId}/claim`);
    const claimId = json.items[0].claims[0].id;
    await t.dad.call("POST", `/api/claims/${claimId}/join`);
    await t.mum.call("POST", `/api/claims/${claimId}/leave`);
    let view = (await t.dad.call("GET", `/api/lists/${t.listId}`)).json;
    expect(view.items[0].claims[0].givers.map((g: { name: string }) => g.name)).toEqual(["Dad"]);
    await t.dad.call("POST", `/api/claims/${claimId}/leave`);
    view = (await t.dad.call("GET", `/api/lists/${t.listId}`)).json;
    expect(view.items[0].claims).toEqual([]);
  });

  it("only lets someone on a gift change it", async () => {
    const t = await family();
    const { json } = await t.mum.call("POST", `/api/items/${t.itemId}/claim`);
    const claimId = json.items[0].claims[0].id;
    expect((await t.dad.call("PATCH", `/api/claims/${claimId}`, { status: "bought" })).status).toBe(403);
    expect((await t.dad.call("POST", `/api/claims/${claimId}/leave`)).status).toBe(403);
  });
});

describe("tracking numbers", () => {
  it("keeps a number or link for a bought gift, shows it to everyone giving it, and clears it when the gift goes back to not bought", async () => {
    const t = await family();
    const { json } = await t.mum.call("POST", `/api/items/${t.itemId}/claim`);
    const claimId = json.items[0].claims[0].id;
    await t.dad.call("POST", `/api/claims/${claimId}/join`);
    expect((await t.mum.call("PATCH", `/api/claims/${claimId}`, { tracking: "1Z999AA10123456784" })).status).toBe(400);
    await t.mum.call("PATCH", `/api/claims/${claimId}`, { status: "bought", tracking: "1Z 999-AA1 0123456784" });
    expect((await t.dad.call("GET", "/api/shopping")).json.gifts[0].tracking).toBe("1Z999AA10123456784");
    await t.dad.call("PATCH", `/api/claims/${claimId}`, { tracking: "https://example.com/track?id=5" });
    expect((await t.mum.call("GET", "/api/shopping")).json.gifts[0].tracking).toBe("https://example.com/track?id=5");
    await t.mum.call("PATCH", `/api/claims/${claimId}`, { status: "getting" });
    expect((await t.mum.call("GET", "/api/shopping")).json.gifts[0].tracking).toBe("");
  });

  it("refuses things that aren't a number or a web link", async () => {
    const t = await family();
    const { json } = await t.mum.call("POST", `/api/items/${t.itemId}/claim`);
    const claimId = json.items[0].claims[0].id;
    await t.mum.call("PATCH", `/api/claims/${claimId}`, { status: "bought" });
    for (const bad of ["hi", "javascript:alert(1)", "<script>alert(1)</script>", "http://"]) {
      expect((await t.mum.call("PATCH", `/api/claims/${claimId}`, { tracking: bad })).status).toBe(400);
    }
  });
});

describe("your shopping", () => {
  it("splits the price between everyone going in, and tracks where each gift is", async () => {
    const t = await family();
    const { json } = await t.mum.call("POST", `/api/items/${t.itemId}/claim`);
    const claimId = json.items[0].claims[0].id;
    await t.dad.call("POST", `/api/claims/${claimId}/join`);
    await t.mum.call("PATCH", `/api/claims/${claimId}`, { status: "bought" });
    await t.mum.call("PATCH", `/api/claims/${claimId}`, { stage: "wrapped" });
    const [gift] = (await t.dad.call("GET", "/api/shopping")).json.gifts;
    expect(gift).toMatchObject({ title: "AeroPress Go", priceCents: 4000, myShareCents: 2000, status: "bought", stage: "wrapped", for: { name: "Frankie" } });
    expect(gift.with.map((p: { name: string }) => p.name)).toEqual(["Mum"]);
  });

  it("gives each way of getting a gift its own steps, and moves a gift to the matching step when the way changes", async () => {
    const t = await family();
    const { json } = await t.mum.call("POST", `/api/items/${t.itemId}/claim`);
    const claimId = json.items[0].claims[0].id;
    const gift = async () => (await t.mum.call("GET", "/api/shopping")).json.gifts[0];
    expect(await gift()).toMatchObject({ how: "online", status: "getting", stage: null });
    await t.mum.call("PATCH", `/api/claims/${claimId}`, { status: "bought", tracking: "1Z999AA10123456784" });
    expect(await gift()).toMatchObject({ how: "online", stage: "ordered", tracking: "1Z999AA10123456784" });
    // Making it instead: it's being made, and a tracking number no longer means anything.
    await t.mum.call("PATCH", `/api/claims/${claimId}`, { how: "made" });
    expect(await gift()).toMatchObject({ how: "made", stage: "making", tracking: "" });
    expect((await t.mum.call("PATCH", `/api/claims/${claimId}`, { stage: "arrived" })).status).toBe(400);
    expect((await t.mum.call("PATCH", `/api/claims/${claimId}`, { tracking: "1Z999AA10123456784" })).status).toBe(400);
    await t.mum.call("PATCH", `/api/claims/${claimId}`, { stage: "made" });
    // A gift in hand stays in hand: made, then bought in a store, then arrived.
    await t.mum.call("PATCH", `/api/claims/${claimId}`, { how: "store" });
    expect(await gift()).toMatchObject({ how: "store", stage: "bought" });
    await t.mum.call("PATCH", `/api/claims/${claimId}`, { how: "online" });
    expect(await gift()).toMatchObject({ how: "online", stage: "arrived" });
    await t.mum.call("PATCH", `/api/claims/${claimId}`, { how: "store", stage: "wrapped" });
    expect(await gift()).toMatchObject({ how: "store", stage: "wrapped" });
    await t.mum.call("PATCH", `/api/claims/${claimId}`, { how: "made" });
    expect(await gift()).toMatchObject({ how: "made", stage: "wrapped" });
    // Back to not started keeps the way.
    await t.mum.call("PATCH", `/api/claims/${claimId}`, { status: "getting" });
    expect(await gift()).toMatchObject({ how: "made", status: "getting", stage: null });
    expect((await t.mum.call("PATCH", `/api/claims/${claimId}`, { how: "carrier pigeon" })).status).toBe(400);
  });

  it("starts a gift not on the list at the first step of the way it's being got", async () => {
    const t = await family();
    await t.mum.call("POST", `/api/lists/${t.listId}/offlist`, { title: "Knitted scarf", how: "made" });
    await t.mum.call("POST", `/api/lists/${t.listId}/offlist`, { title: "Candle", how: "store" });
    await t.mum.call("POST", `/api/lists/${t.listId}/offlist`, { title: "Board game" });
    const gifts = (await t.mum.call("GET", "/api/shopping")).json.gifts;
    expect(gifts.map((g: { title: string; how: string; stage: string }) => [g.title, g.how, g.stage])).toEqual([
      ["Knitted scarf", "made", "making"],
      ["Candle", "store", "bought"],
      ["Board game", "online", "ordered"],
    ]);
  });

  it("keeps an item the owner removed, marked as removed, and emails whoever was getting it", async () => {
    const t = await family();
    await t.mum.call("POST", `/api/items/${t.itemId}/claim`);
    await t.frankie.call("DELETE", `/api/items/${t.itemId}`);
    const [gift] = (await t.mum.call("GET", "/api/shopping")).json.gifts;
    expect(gift).toMatchObject({ title: "AeroPress Go", removed: true });
    await new Promise((r) => setTimeout(r, 0));
    expect(t.mailer.sent.at(-1)).toMatchObject({ to: "mum@example.com", subject: 'Frankie took "AeroPress Go" off their list' });
    expect((await t.mum.call("GET", `/api/lists/${t.listId}`)).json.items).toEqual([]);
  });

  it("emails whoever is getting an item when the owner edits it", async () => {
    const t = await family();
    await t.mum.call("POST", `/api/items/${t.itemId}/claim`);
    const before = t.mailer.sent.length;
    await t.frankie.call("PATCH", `/api/items/${t.itemId}`, { title: "AeroPress Go", notes: "The black one" });
    await new Promise((r) => setTimeout(r, 0));
    expect(t.mailer.sent.slice(before).map((m) => m.to)).toEqual(["mum@example.com"]);
  });
});

describe("gifts not on the list and ideas", () => {
  it("records a gift with others, but only people the list is shared with", async () => {
    const t = await family();
    expect((await t.mum.call("POST", `/api/lists/${t.listId}/offlist`, { title: "Scarf", withUserIds: [t.stranger.id] })).status).toBe(400);
    expect((await t.mum.call("POST", `/api/lists/${t.listId}/offlist`, { title: "Scarf", withUserIds: [t.frankie.id] })).status).toBe(400);
    const { json } = await t.mum.call("POST", `/api/lists/${t.listId}/offlist`, { title: "Scarf", priceCents: 3000, withUserIds: [t.dad.id] });
    expect(json.offList[0].givers.map((g: { name: string }) => g.name)).toEqual(["Dad", "Mum"]);
    expect((await t.dad.call("GET", "/api/shopping")).json.gifts[0]).toMatchObject({ title: "Scarf", myShareCents: 1500, offList: true });
  });

  it("turns an idea into a gift the taker is getting", async () => {
    const t = await family();
    const { json } = await t.dad.call("POST", `/api/lists/${t.listId}/ideas`, { title: "Bike lights" });
    const ideaId = json.ideas[0].id;
    expect((await t.mum.call("DELETE", `/api/ideas/${ideaId}`)).status).toBe(403);
    const { json: after } = await t.mum.call("POST", `/api/ideas/${ideaId}/take`);
    expect(after.ideas).toEqual([]);
    expect(after.offList[0]).toMatchObject({ title: "Bike lights", status: "getting", mine: true });
  });

  it("keeps an idea's price and note, and passes them to the gift it becomes", async () => {
    const t = await family();
    const { json } = await t.dad.call("POST", `/api/lists/${t.listId}/ideas`, { title: "Bike lights", priceCents: 2500, note: "The USB ones" });
    expect(json.ideas[0]).toMatchObject({ priceCents: 2500, note: "The USB ones" });
    const { json: after } = await t.mum.call("POST", `/api/ideas/${json.ideas[0].id}/take`);
    expect(after.offList[0]).toMatchObject({ title: "Bike lights", priceCents: 2500, note: "The USB ones" });
  });
});

describe("items", () => {
  it("labels links with the store's name and refuses anything that isn't a web link", async () => {
    const t = await family();
    const { json } = await t.mum.call("GET", `/api/lists/${t.listId}`);
    expect(json.items[0].links).toEqual([{ url: "https://www.rei.com/product/aeropress-go", label: "rei.com" }]);
    const bad = await t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title: "x", links: ["javascript:alert(1)"] });
    expect(bad.status).toBe(400);
  });

  it("only lets the owner add, change or remove items", async () => {
    const t = await family();
    expect((await t.mum.call("POST", `/api/lists/${t.listId}/items`, { title: "x" })).status).toBe(403);
    expect((await t.mum.call("PATCH", `/api/items/${t.itemId}`, { title: "x" })).status).toBe(403);
    expect((await t.mum.call("DELETE", `/api/items/${t.itemId}`)).status).toBe(403);
  });
});

describe("what you paid", () => {
  async function bought() {
    const t = await family();
    const { json } = await t.mum.call("POST", `/api/items/${t.itemId}/claim`);
    const claimId = json.items[0].claims[0].id as string;
    await t.mum.call("PATCH", `/api/claims/${claimId}`, { status: "bought" });
    return { t, claimId };
  }
  const shopping = async (who: { call: (m: string, p: string) => Promise<{ json: any }> }) => (await who.call("GET", "/api/shopping")).json.gifts[0];

  it("is kept on the gift and replaces the list's price in your shopping", async () => {
    const { t, claimId } = await bought();
    const res = await t.mum.call("PATCH", `/api/claims/${claimId}`, { paidCents: 4217 });
    expect(res.status).toBe(200);
    expect(res.json.items[0].claims[0].paidCents).toBe(4217);
    expect(await shopping(t.mum)).toMatchObject({ paidCents: 4217, priceCents: 4217, myShareCents: 4217 });
  });

  it("is shared out between everyone splitting the gift, and either can say it", async () => {
    const { t, claimId } = await bought();
    await t.dad.call("POST", `/api/claims/${claimId}/join`);
    await t.dad.call("PATCH", `/api/claims/${claimId}`, { paidCents: 5000 });
    expect(await shopping(t.mum)).toMatchObject({ paidCents: 5000, myShareCents: 2500 });
  });

  it("can be cleared, and is cleared when the gift goes back to not bought", async () => {
    const { t, claimId } = await bought();
    await t.mum.call("PATCH", `/api/claims/${claimId}`, { paidCents: 1000 });
    await t.mum.call("PATCH", `/api/claims/${claimId}`, { paidCents: null });
    expect((await shopping(t.mum)).paidCents).toBeNull();
    await t.mum.call("PATCH", `/api/claims/${claimId}`, { paidCents: 1000 });
    await t.mum.call("PATCH", `/api/claims/${claimId}`, { status: "getting" });
    expect((await shopping(t.mum)).paidCents).toBeNull();
  });

  it("is refused for a gift that isn't bought, for a bad amount, and for someone else's gift", async () => {
    const { t, claimId } = await bought();
    await t.mum.call("PATCH", `/api/claims/${claimId}`, { status: "getting" });
    expect((await t.mum.call("PATCH", `/api/claims/${claimId}`, { paidCents: 1000 })).status).toBe(400);
    await t.mum.call("PATCH", `/api/claims/${claimId}`, { status: "bought" });
    expect((await t.mum.call("PATCH", `/api/claims/${claimId}`, { paidCents: -5 })).status).toBe(400);
    expect((await t.dad.call("PATCH", `/api/claims/${claimId}`, { paidCents: 1000 })).status).toBe(403);
  });

  it("isn't shown to other gifters on the list", async () => {
    const { t, claimId } = await bought();
    await t.mum.call("PATCH", `/api/claims/${claimId}`, { paidCents: 4217 });
    const dadsView = (await t.dad.call("GET", `/api/lists/${t.listId}`)).json;
    expect(dadsView.items[0].claims[0].paidCents).toBeNull();
    expect(JSON.stringify(dadsView)).not.toContain("4217");
  });
});

describe("changing a gift that isn't on the list", () => {
  it("lets the giver change its name, price and note, and add what they paid later", async () => {
    const t = await family();
    const made = await t.mum.call("POST", `/api/lists/${t.listId}/offlist`, { title: "Whisk", priceCents: null });
    const id = made.json.offList[0].id;
    const res = await t.mum.call("PATCH", `/api/claims/${id}`, { title: "Miniature whisk", priceCents: 1200, note: "Wrapped", paidCents: 1099 });
    expect(res.status).toBe(200);
    expect(res.json.offList[0]).toMatchObject({ title: "Miniature whisk", priceCents: 1200, note: "Wrapped", paidCents: 1099 });
    const seenByDad = (await t.dad.call("GET", `/api/lists/${t.listId}`)).json.offList[0];
    expect(seenByDad).toMatchObject({ title: "Miniature whisk", priceCents: null });
    expect(seenByDad.paidCents).toBeUndefined();
    const cleared = await t.mum.call("PATCH", `/api/claims/${id}`, { priceCents: null });
    expect(cleared.json.offList[0]).toMatchObject({ title: "Miniature whisk", priceCents: null, paidCents: 1099 });
  });

  it("refuses anyone who isn't giving it, and a gift that is on the list", async () => {
    const t = await family();
    const made = await t.mum.call("POST", `/api/lists/${t.listId}/offlist`, { title: "Whisk" });
    expect((await t.dad.call("PATCH", `/api/claims/${made.json.offList[0].id}`, { title: "Nope" })).status).toBe(403);
    const claimed = await t.mum.call("POST", `/api/items/${t.itemId}/claim`);
    const claimId = claimed.json.items[0].claims[0].id;
    expect((await t.mum.call("PATCH", `/api/claims/${claimId}`, { title: "Other" })).status).toBe(400);
  });
});

describe("your gifts on the list itself", () => {
  it("puts what you're giving from a list on it, wishes and gifts not on the list, in Your shopping's shape", async () => {
    const t = await family();
    await t.mum.call("POST", `/api/items/${t.itemId}/claim`);
    await t.mum.call("POST", `/api/lists/${t.listId}/offlist`, { title: "Pottery class", priceCents: 8000 });
    await t.dad.call("POST", `/api/lists/${t.listId}/offlist`, { title: "Cascadia board game" });
    await t.mum.call("PUT", `/api/budgets/${t.frankie.id}`, { cents: 15000 });
    const { json } = await t.mum.call("GET", `/api/lists/${t.listId}`);
    expect(json.myGifts.map((g: { title: string }) => g.title)).toEqual(["AeroPress Go", "Pottery class"]);
    expect(json.myGifts[1]).toMatchObject({ offList: true, myShareCents: 8000, status: "bought" });
    expect(json.budgetCents).toBe(15000);
    // The same gifts Your shopping shows.
    const shopping = (await t.mum.call("GET", "/api/shopping")).json.gifts;
    expect(json.myGifts).toEqual(shopping);
    // Dad's own, and his budget (none) only.
    const { json: dads } = await t.dad.call("GET", `/api/lists/${t.listId}`);
    expect(dads.myGifts.map((g: { title: string }) => g.title)).toEqual(["Cascadia board game"]);
    expect(dads.budgetCents).toBeNull();
    // Home counts them on the list's tile.
    const home = (await t.mum.call("GET", "/api/home")).json;
    expect(home.shared.find((l: { id: string }) => l.id === t.listId).myGifts).toBe(2);
  });

  it("puts your budget and what you've spent on the list's tile on Home, only for you", async () => {
    const t = await family();
    await t.mum.call("POST", `/api/lists/${t.listId}/offlist`, { title: "Pottery class", priceCents: 8000 });
    const tile = async (who: typeof t.mum) => (await who.call("GET", "/api/home")).json.shared.find((l: { id: string }) => l.id === t.listId);
    // No budget set: the tile has nothing to say about one.
    expect(await tile(t.mum)).toMatchObject({ budgetCents: null, spentCents: 8000 });
    await t.mum.call("PUT", `/api/budgets/${t.frankie.id}`, { cents: 15000 });
    expect(await tile(t.mum)).toMatchObject({ budgetCents: 15000, spentCents: 8000 });
    // Dad never sees Mum's budget, or what she spent.
    expect(await tile(t.dad)).toMatchObject({ budgetCents: null, spentCents: 0 });
  });

  it("never gives the owner a list of gifts or a budget on their own list", async () => {
    const t = await family();
    await t.mum.call("POST", `/api/items/${t.itemId}/claim`);
    await t.mum.call("PUT", `/api/budgets/${t.frankie.id}`, { cents: 15000 });
    const { json } = await t.frankie.call("GET", `/api/lists/${t.listId}`);
    expect(json).not.toHaveProperty("myGifts");
    expect(json).not.toHaveProperty("budgetCents");
  });
});

describe("changing a gift", () => {
  it("changes nothing when any part of it is refused", async () => {
    const t = await family();
    const { json } = await t.mum.call("POST", `/api/lists/${t.listId}/offlist`, { title: "Bike" });
    const res = await t.mum.call("PATCH", `/api/claims/${json.offList[0].id}`, { status: "getting", title: "" });
    expect(res.status).toBe(400);
    expect((await t.mum.call("GET", "/api/shopping")).json.gifts[0]).toMatchObject({ title: "Bike", status: "bought" });
  });
});

describe("emails about a wish that changed", () => {
  it("don't go to the person who changed it", async () => {
    const t = await family();
    const kept = (await t.frankie.call("POST", "/api/kept", { name: "Lily" })).json;
    const toy = (await t.frankie.call("POST", `/api/lists/${kept.listId}/items`, { title: "Toy" })).json.items[0].id;
    await t.frankie.call("POST", `/api/items/${toy}/claim`);
    t.mailer.sent.length = 0;
    await t.frankie.call("PATCH", `/api/items/${toy}`, { title: "Toy train" });
    await t.frankie.call("DELETE", `/api/items/${toy}`);
    expect(t.mailer.sent).toEqual([]);
  });

  it("stop once the gift has been given, but not before", async () => {
    const t = await family();
    await t.mum.call("POST", `/api/items/${t.itemId}/claim`);
    t.mailer.sent.length = 0;
    t.clock.now = new Date(2026, 11, 25, 12);
    await t.frankie.call("PATCH", `/api/items/${t.itemId}`, { title: "AeroPress" });
    expect(t.mailer.sent.map((m) => m.to)).toEqual(["mum@example.com"]);
    t.clock.now = new Date(2026, 11, 27, 12);
    await t.frankie.call("PATCH", `/api/items/${t.itemId}`, { title: "AeroPress Go" });
    await t.frankie.call("DELETE", `/api/items/${t.itemId}`);
    expect(t.mailer.sent).toHaveLength(1);
  });
});

describe("a gift on a list that isn't shared with you anymore", () => {
  it("can still be changed and dropped, and says it was", async () => {
    const t = await family();
    const { json } = await t.mum.call("POST", `/api/items/${t.itemId}/claim`);
    const claim = json.items[0].claims[0].id as string;
    expect((await t.frankie.call("PUT", `/api/lists/${t.listId}/viewers`, { userIds: [t.dad.id] })).status).toBe(200);
    expect((await t.mum.call("GET", `/api/lists/${t.listId}`)).status).toBe(404);
    expect(await t.mum.call("PATCH", `/api/claims/${claim}`, { status: "bought" })).toEqual({ status: 200, json: { ok: true } });
    expect((await t.mum.call("GET", "/api/shopping")).json.gifts[0]).toMatchObject({ status: "bought" });
    expect(await t.mum.call("POST", `/api/claims/${claim}/leave`)).toEqual({ status: 200, json: { ok: true } });
    expect((await t.mum.call("GET", "/api/shopping")).json.gifts).toEqual([]);
  });
});
