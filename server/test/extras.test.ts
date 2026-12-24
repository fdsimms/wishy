import { describe, expect, it } from "vitest";
import { family } from "./helpers.ts";

describe("groups", () => {
  it("saves people you know as a group, and only those", async () => {
    const t = await family();
    expect((await t.frankie.call("POST", "/api/groups", { name: "Family", userIds: [t.stranger.id] })).status).toBe(400);
    const { json } = await t.frankie.call("POST", "/api/groups", { name: "Family", userIds: [t.mum.id, t.dad.id] });
    expect(json).toEqual([
      {
        id: expect.any(String),
        name: "Family",
        members: [{ id: t.dad.id, name: "Dad", paper: "stripes" }, { id: t.mum.id, name: "Mum", paper: "sprigs" }],
        owner: { id: t.frankie.id, name: "Frankie", paper: "stars" },
        mine: true,
        autoShare: false,
      },
    ]);
    const { json: renamed } = await t.frankie.call("PUT", `/api/groups/${json[0].id}`, { name: "Parents", userIds: [t.mum.id] });
    expect(renamed[0]).toMatchObject({ name: "Parents", members: [{ name: "Mum" }] });
    // Mum is in it now, so she sees it, but can't change it.
    expect((await t.mum.call("GET", "/api/groups")).json).toMatchObject([{ name: "Parents", mine: false }]);
    expect((await t.mum.call("PUT", `/api/groups/${json[0].id}`, { name: "Mine", userIds: [t.dad.id] })).status).toBe(404);
    expect((await t.dad.call("GET", "/api/groups")).json).toEqual([]);
    expect((await t.mum.call("DELETE", `/api/groups/${json[0].id}`)).status).toBe(404);
    expect((await t.frankie.call("DELETE", `/api/groups/${json[0].id}`)).json).toEqual([]);
  });
});

describe("groups on the home screen", () => {
  it("names the groups you share with each list's owner, and only ones you're in", async () => {
    const t = await family();
    await t.frankie.call("POST", "/api/groups", { name: "Family", userIds: [t.mum.id, t.dad.id] });
    // Mum's own group with Dad: Frankie isn't in it, so Frankie never hears of it.
    await t.mum.call("POST", "/api/groups", { name: "Book club", userIds: [t.dad.id] });
    await t.frankie.call("POST", "/api/groups", { name: "Climbing", userIds: [t.mum.id] });
    const dadSees = (await t.dad.call("GET", "/api/home")).json.shared[0];
    expect(dadSees.groups).toEqual(["Family"]);
    expect((await t.dad.call("GET", `/api/lists/${t.listId}`)).json.ownerGroups).toEqual(["Family"]);
    expect((await t.frankie.call("GET", `/api/lists/${t.listId}`)).json.ownerGroups).toEqual([]);
    const mumSees = (await t.mum.call("GET", "/api/home")).json.shared[0];
    expect(mumSees.groups).toEqual(["Climbing", "Family"]);
    // A list from someone you share no group with has none.
    const { json: lonely } = await t.stranger.call("POST", "/api/lists", { title: "Mine", revealOn: null });
    await t.stranger.call("POST", `/api/lists/${lonely.id}/invite`, { email: "dad@example.com" });
    const strangerList = (await t.dad.call("GET", "/api/home")).json.shared.find((l: { id: string }) => l.id === lonely.id);
    expect(strangerList.groups).toEqual([]);
  });
});

describe("budgets", () => {
  it("keeps a budget per person, visible only to whoever set it", async () => {
    const t = await family();
    const { json } = await t.mum.call("PUT", `/api/budgets/${t.frankie.id}`, { cents: 12000 });
    expect(json).toEqual([{ for: { id: t.frankie.id, name: "Frankie", paper: "stars" }, cents: 12000 }]);
    expect((await t.mum.call("GET", "/api/shopping")).json.budgets).toHaveLength(1);
    expect((await t.frankie.call("GET", "/api/shopping")).json.budgets).toEqual([]);
    expect((await t.mum.call("PUT", `/api/budgets/${t.stranger.id}`, { cents: 100 })).status).toBe(400);
    await t.mum.call("PUT", `/api/budgets/${t.frankie.id}`, { cents: null });
    expect((await t.mum.call("GET", "/api/shopping")).json.budgets).toEqual([]);
  });
});

describe("deleting a list", () => {
  it("removes it for everyone, tells each gifter what they'd marked, and tells the owner nothing", async () => {
    const t = await family();
    await t.mum.call("POST", `/api/items/${t.itemId}/claim`);
    await t.mum.call("POST", `/api/lists/${t.listId}/offlist`, { title: "Scarf" });
    expect((await t.mum.call("DELETE", `/api/lists/${t.listId}`)).status).toBe(403);
    const before = t.mailer.sent.length;
    const res = await t.frankie.call("DELETE", `/api/lists/${t.listId}`);
    expect(res).toEqual({ status: 200, json: { ok: true } });
    await new Promise((r) => setTimeout(r, 0));
    const sent = t.mailer.sent.slice(before);
    expect(sent.map((m) => m.to)).toEqual(["mum@example.com"]);
    expect(sent[0].text).toContain("- AeroPress Go\n- Scarf");
    expect((await t.mum.call("GET", `/api/lists/${t.listId}`)).status).toBe(404);
    expect((await t.mum.call("GET", "/api/shopping")).json.gifts).toEqual([]);
    // Everyone has a list, so Frankie gets a fresh blank one, not the deleted one.
    const mine = (await t.frankie.call("GET", "/api/home")).json.mine;
    expect(mine).toHaveLength(1);
    expect(mine[0].id).not.toBe(t.listId);
    expect(mine[0].itemCount).toBe(0);
  });
});
