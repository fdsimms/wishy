import { describe, expect, it } from "vitest";
import { family } from "./helpers.ts";

// An item can be left for whoever gives it to choose the day: "either Christmas or the birthday". The owner
// sees each such gift only from the day its giver chose.

async function setup() {
  const t = await family();
  const { json } = await t.frankie.call("PATCH", `/api/lists/${t.listId}`, { occasions: [{ name: "Birthday", revealOn: "2026-12-12" }] });
  const birthday = json.occasions[0].id as string;
  await t.frankie.call("PATCH", `/api/items/${t.itemId}`, { title: "AeroPress Go", occasion: "any", qty: 2 });
  return { ...t, birthday };
}

const item = (json: { items: { id: string }[] }, id: string) => json.items.find((i) => i.id === id) as unknown as { occasion: string; claims?: { occasionPick?: string; mine: boolean }[] };

describe("items left for the giver to place", () => {
  it("shows as 'any' and needs a day to be taken", async () => {
    const t = await setup();
    const { json } = await t.dad.call("GET", `/api/lists/${t.listId}`);
    expect(item(json, t.itemId).occasion).toBe("any");
    expect((await t.mum.call("POST", `/api/items/${t.itemId}/claim`)).status).toBe(400);
    expect((await t.mum.call("POST", `/api/items/${t.itemId}/claim`, { occasion: "nope" })).status).toBe(400);
    expect((await t.mum.call("POST", `/api/items/${t.itemId}/claim`, { occasion: t.birthday })).status).toBe(200);
  });

  it("only allows 'any' on a list that has another occasion", async () => {
    const t = await family();
    expect((await t.frankie.call("PATCH", `/api/items/${t.itemId}`, { title: "AeroPress Go", occasion: "any" })).status).toBe(400);
  });

  it("shows the owner each gift only from the day its giver chose", async () => {
    const t = await setup();
    await t.mum.call("POST", `/api/items/${t.itemId}/claim`, { occasion: t.birthday });
    await t.dad.call("POST", `/api/items/${t.itemId}/claim`, { occasion: "" });

    // Before either date: nothing at all.
    let { json } = await t.frankie.call("GET", `/api/lists/${t.listId}`);
    expect(item(json, t.itemId)).not.toHaveProperty("claims");
    expect(JSON.stringify(json.items)).not.toMatch(/Mum|Dad|claims/);

    // After the birthday: only the birthday gift, and nothing says there is another.
    t.clock.now = new Date(2026, 11, 13, 12);
    ({ json } = await t.frankie.call("GET", `/api/lists/${t.listId}`));
    expect(item(json, t.itemId).claims).toHaveLength(1);
    expect(item(json, t.itemId).claims![0].occasionPick).toBe(t.birthday);
    expect(JSON.stringify(json.items)).not.toMatch(/Dad/);

    t.clock.now = new Date(2026, 11, 27, 12);
    ({ json } = await t.frankie.call("GET", `/api/lists/${t.listId}`));
    expect(item(json, t.itemId).claims).toHaveLength(2);
  });

  it("lets a giver change the day, and moves what the owner sees with it", async () => {
    const t = await setup();
    const { json: after } = await t.mum.call("POST", `/api/items/${t.itemId}/claim`, { occasion: t.birthday });
    const claimId = item(after, t.itemId).claims!.find((c) => c.mine) as unknown as { id: string };
    t.clock.now = new Date(2026, 11, 13, 12);
    let { json } = await t.frankie.call("GET", `/api/lists/${t.listId}`);
    expect(item(json, t.itemId).claims).toHaveLength(1);
    expect((await t.dad.call("PATCH", `/api/claims/${claimId.id}`, { occasion: "" })).status).toBe(403);
    expect((await t.mum.call("PATCH", `/api/claims/${claimId.id}`, { occasion: "" })).status).toBe(200);
    ({ json } = await t.frankie.call("GET", `/api/lists/${t.listId}`));
    expect(item(json, t.itemId)).not.toHaveProperty("claims");
  });

  it("keeps a gift on the day it was for when an item becomes 'any' or its occasion is removed", async () => {
    const t = await setup();
    await t.frankie.call("PATCH", `/api/items/${t.itemId}`, { title: "AeroPress Go", occasion: t.birthday });
    await t.mum.call("POST", `/api/items/${t.itemId}/claim`);
    await t.frankie.call("PATCH", `/api/items/${t.itemId}`, { title: "AeroPress Go", occasion: "any" });
    t.clock.now = new Date(2026, 11, 13, 12);
    let { json } = await t.frankie.call("GET", `/api/lists/${t.listId}`);
    expect(item(json, t.itemId).claims).toHaveLength(1);
    // The birthday goes: the gift falls back to the list's own day, which hasn't come.
    await t.frankie.call("PATCH", `/api/lists/${t.listId}`, { occasions: [] });
    ({ json } = await t.frankie.call("GET", `/api/lists/${t.listId}`));
    expect(item(json, t.itemId).occasion).toBe("");
    expect(item(json, t.itemId)).not.toHaveProperty("claims");
  });

  it("doesn't let the owner thank for a gift before its day", async () => {
    const t = await setup();
    const { json: after } = await t.mum.call("POST", `/api/items/${t.itemId}/claim`, { occasion: "" });
    const claim = item(after, t.itemId).claims![0] as unknown as { id: string };
    t.clock.now = new Date(2026, 11, 13, 12);
    expect((await t.frankie.call("PUT", `/api/claims/${claim.id}/thanked`, { thanked: true })).status).toBe(404);
  });

  it("keeps the day on a gift in the giver's shopping", async () => {
    const t = await setup();
    await t.mum.call("POST", `/api/items/${t.itemId}/claim`, { occasion: t.birthday });
    const { json } = await t.mum.call("GET", "/api/shopping");
    expect(json.gifts[0].occasion).toBe("Birthday");
  });
});
