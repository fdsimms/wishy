import { describe, expect, it } from "vitest";
import { family } from "./helpers.ts";

// A list can hold gifts for more than one occasion (Christmas, and a birthday close to it). Each
// occasion reveals on its own date, and an item belongs to one of them.

async function withBirthday() {
  const t = await family();
  const { json } = await t.frankie.call("PATCH", `/api/lists/${t.listId}`, { occasions: [{ name: "Birthday", revealOn: "2026-12-12" }] });
  const birthday = json.occasions[0].id as string;
  const { json: view } = await t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title: "Climbing shoes", occasion: birthday });
  const shoes = view.items.find((i: { title: string }) => i.title === "Climbing shoes").id as string;
  await t.mum.call("POST", `/api/items/${shoes}/claim`);
  await t.mum.call("POST", `/api/items/${t.itemId}/claim`);
  return { ...t, birthday, shoes };
}

const itemsByTitle = (json: { items: { title: string; claims?: unknown[] }[] }) => Object.fromEntries(json.items.map((i) => [i.title, i]));

describe("occasions on a list", () => {
  it("shows the owner an occasion's gifts from its own date, and the rest from the list's", async () => {
    const t = await withBirthday();
    let { json } = await t.frankie.call("GET", `/api/lists/${t.listId}`);
    // Nothing yet: both dates are in the future.
    expect(JSON.stringify(json.items)).not.toMatch(/Mum|claims/);

    // Past the birthday, before December 26: only the birthday item shows who's getting it.
    t.clock.now = new Date(2026, 11, 13, 12);
    ({ json } = await t.frankie.call("GET", `/api/lists/${t.listId}`));
    const items = itemsByTitle(json);
    expect(items["Climbing shoes"].claims).toHaveLength(1);
    expect(items["AeroPress Go"]).not.toHaveProperty("claims");
    expect(json.seesGifts).toBe(false);
    expect(json).not.toHaveProperty("offList");
    expect(json).not.toHaveProperty("ideas");

    t.clock.now = new Date(2026, 11, 27, 12);
    ({ json } = await t.frankie.call("GET", `/api/lists/${t.listId}`));
    expect(itemsByTitle(json)["AeroPress Go"].claims).toHaveLength(1);
    expect(json.seesGifts).toBe(true);
  });

  it("is plain to everyone else: they see every item's gifts and which occasion it's for", async () => {
    const t = await withBirthday();
    const { json } = await t.dad.call("GET", `/api/lists/${t.listId}`);
    expect(json.occasions).toEqual([{ id: t.birthday, name: "Birthday", revealOn: "2026-12-12" }]);
    const items = itemsByTitle(json);
    expect(items["Climbing shoes"].claims).toHaveLength(1);
    expect(items["AeroPress Go"].claims).toHaveLength(1);
    expect((items["Climbing shoes"] as unknown as { occasion: string }).occasion).toBe(t.birthday);
    expect((items["AeroPress Go"] as unknown as { occasion: string }).occasion).toBe("");
  });

  it("only lets the owner change occasions, and only to ones on their own list", async () => {
    const t = await withBirthday();
    expect((await t.mum.call("PATCH", `/api/lists/${t.listId}`, { occasions: [] })).status).toBe(403);
    expect((await t.frankie.call("PATCH", `/api/items/${t.itemId}`, { title: "AeroPress Go", occasion: "nope" })).status).toBe(400);
    expect((await t.frankie.call("PATCH", `/api/lists/${t.listId}`, { occasions: [{ name: "Birthday" }] })).status).toBe(400);
    expect((await t.frankie.call("PATCH", `/api/lists/${t.listId}`, { occasions: [{ id: "someone-elses", name: "Birthday", revealOn: "2026-12-12" }] })).status).toBe(400);
  });

  it("keeps an item's occasion when an edit doesn't mention it, and moves it back with an empty one", async () => {
    const t = await withBirthday();
    await t.frankie.call("PATCH", `/api/items/${t.shoes}`, { title: "Climbing shoes (size 9)" });
    let { json } = await t.dad.call("GET", `/api/lists/${t.listId}`);
    expect(itemsByTitle(json)["Climbing shoes (size 9)"]).toMatchObject({ occasion: t.birthday });
    await t.frankie.call("PATCH", `/api/items/${t.shoes}`, { title: "Climbing shoes (size 9)", occasion: "" });
    ({ json } = await t.dad.call("GET", `/api/lists/${t.listId}`));
    expect(itemsByTitle(json)["Climbing shoes (size 9)"]).toMatchObject({ occasion: "" });
  });

  it("puts an occasion's items back on the list's own when the occasion is removed", async () => {
    const t = await withBirthday();
    await t.frankie.call("PATCH", `/api/lists/${t.listId}`, { occasions: [] });
    const { json } = await t.dad.call("GET", `/api/lists/${t.listId}`);
    expect(json.occasions).toEqual([]);
    expect(itemsByTitle(json)["Climbing shoes"]).toMatchObject({ occasion: "" });
    // Their gift stays, and the owner's answer still hides it until the list's date.
    const owner = await t.frankie.call("GET", `/api/lists/${t.listId}`);
    expect(JSON.stringify(owner.json.items)).not.toMatch(/Mum|claims/);
  });

  it("tells a gifter, in their shopping, which occasion a gift is for", async () => {
    const t = await withBirthday();
    const { json } = await t.mum.call("GET", "/api/shopping");
    const shoes = json.gifts.find((g: { title: string }) => g.title === "Climbing shoes");
    expect(shoes.occasion).toBe("Birthday");
    expect(json.gifts.find((g: { title: string }) => g.title === "AeroPress Go").occasion).toBe("");
  });

  it("carries occasions into next year's list a year later, and what's still needed for each", async () => {
    const t = await withBirthday();
    // After the birthday, before December 26: the birthday gift is known to be taken, the Christmas one isn't.
    t.clock.now = new Date(2026, 11, 13, 12);
    const res = await t.frankie.call("POST", `/api/lists/${t.listId}/next-year`);
    expect(res.status).toBe(200);
    // The birthday item (taken) is left behind; the Christmas one comes over whole, so nothing about it is revealed.
    expect(res.json.copied).toBe(1);
    const { json } = await t.frankie.call("GET", `/api/lists/${res.json.id}`);
    expect(json.occasions).toMatchObject([{ name: "Birthday", revealOn: "2027-12-12" }]);
    expect(json.items.map((i: { title: string }) => i.title)).toEqual(["AeroPress Go"]);
    expect(JSON.stringify(json.items)).not.toMatch(/Mum|claims/);
  });
});

describe("a birthday in January", () => {
  it("keeps its gifts with this year's on Your shopping until the day, and its emails too", async () => {
    const t = await family();
    const { json } = await t.frankie.call("PATCH", `/api/lists/${t.listId}`, { occasions: [{ name: "Birthday", revealOn: "2027-01-10" }] });
    const { json: view } = await t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title: "Watch", occasion: json.occasions[0].id });
    const watch = view.items.find((i: { title: string }) => i.title === "Watch").id;
    await t.mum.call("POST", `/api/items/${watch}/claim`);
    await t.mum.call("POST", `/api/items/${t.itemId}/claim`);
    const shown = async () => {
      const s = (await t.mum.call("GET", "/api/shopping")).json;
      return [s.gifts, s.past].map((l: { title: string }[]) => l.map((g) => g.title));
    };
    t.clock.now = new Date(2026, 11, 27, 12);
    expect(await shown()).toEqual([["Watch"], ["AeroPress Go"]]);
    expect((await t.mum.call("GET", "/api/home")).json.shopping).toMatchObject({ gifts: 1, notBought: 1 });
    t.mailer.sent.length = 0;
    await t.frankie.call("PATCH", `/api/items/${watch}`, { title: "Wrist watch" });
    expect(t.mailer.sent.map((m) => m.to)).toEqual(["mum@example.com"]);
    t.clock.now = new Date(2027, 0, 11, 12);
    expect((await shown())[0]).toEqual([]);
  });
});
