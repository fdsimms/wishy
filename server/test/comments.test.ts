import { describe, expect, it } from "vitest";
import { family } from "./helpers.ts";

describe("comments between gifters", () => {
  it("are seen by everyone the list is shared with, and never by its owner", async () => {
    const t = await family();
    const { json } = await t.mum.call("POST", `/api/lists/${t.listId}/comments`, { body: "Should we all go in on the headphones?" });
    expect(json.comments).toMatchObject([{ body: "Should we all go in on the headphones?", author: { name: "Mum" }, mine: true }]);
    expect((await t.dad.call("GET", `/api/lists/${t.listId}`)).json.comments[0]).toMatchObject({ mine: false });

    const owner = await t.frankie.call("GET", `/api/lists/${t.listId}`);
    expect(owner.json.comments).toBeUndefined();
    expect(JSON.stringify(owner.json)).not.toContain("headphones");
    // Not even once the day has passed and the owner can see what they were given.
    t.clock.now = new Date(2026, 11, 27, 9);
    const after = await t.frankie.call("GET", `/api/lists/${t.listId}`);
    expect(after.json.seesGifts).toBe(false);
    expect(JSON.stringify(after.json)).not.toContain("headphones");
  });

  it("can't be posted or deleted by the owner, or deleted by anyone but their author", async () => {
    const t = await family();
    expect((await t.frankie.call("POST", `/api/lists/${t.listId}/comments`, { body: "hi" })).status).toBe(403);
    const { json } = await t.mum.call("POST", `/api/lists/${t.listId}/comments`, { body: "I'll get the socks" });
    const id = json.comments[0].id;
    expect((await t.frankie.call("DELETE", `/api/comments/${id}`)).status).toBe(403);
    expect((await t.dad.call("DELETE", `/api/comments/${id}`)).status).toBe(403);
    expect((await t.stranger.call("DELETE", `/api/comments/${id}`)).status).toBe(404);
    expect((await t.mum.call("DELETE", `/api/comments/${id}`)).json.comments).toEqual([]);
    expect((await t.mum.call("POST", `/api/lists/${t.listId}/comments`, { body: "  " })).status).toBe(400);
  });

  it("counts new comments on the home screen until the list is opened", async () => {
    const t = await family();
    await t.dad.call("GET", `/api/lists/${t.listId}`);
    t.clock.now = new Date(t.clock.now.getTime() + 60_000);
    await t.mum.call("POST", `/api/lists/${t.listId}/comments`, { body: "One" });
    await t.mum.call("POST", `/api/lists/${t.listId}/comments`, { body: "Two" });
    expect((await t.dad.call("GET", "/api/home")).json.shared[0].newComments).toBe(2);
    expect((await t.mum.call("GET", "/api/home")).json.shared[0].newComments).toBe(0);
    t.clock.now = new Date(t.clock.now.getTime() + 60_000);
    await t.dad.call("GET", `/api/lists/${t.listId}`);
    expect((await t.dad.call("GET", "/api/home")).json.shared[0].newComments).toBe(0);
  });

  it("marks which comments are new, once, so the list can point to them", async () => {
    const t = await family();
    await t.dad.call("GET", `/api/lists/${t.listId}`);
    t.clock.now = new Date(t.clock.now.getTime() + 60_000);
    await t.mum.call("POST", `/api/lists/${t.listId}/comments`, { body: "One" });
    const first = (await t.dad.call("GET", `/api/lists/${t.listId}`)).json.comments;
    expect(first).toMatchObject([{ body: "One", isNew: true }]);
    // Your own are never new, and nothing is new the second time you open it.
    expect((await t.mum.call("GET", `/api/lists/${t.listId}`)).json.comments[0].isNew).toBe(false);
    t.clock.now = new Date(t.clock.now.getTime() + 60_000);
    expect((await t.dad.call("GET", `/api/lists/${t.listId}`)).json.comments[0].isNew).toBe(false);
  });
});

describe("arranging items", () => {
  it("lets the owner put the items in any order, and nobody else", async () => {
    const t = await family();
    const { json } = await t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title: "Socks" });
    const ids = json.items.map((i: { id: string }) => i.id);
    expect(json.items.map((i: { title: string }) => i.title)).toEqual(["Socks", "AeroPress Go"]);
    const { json: after } = await t.frankie.call("PUT", `/api/lists/${t.listId}/order`, { itemIds: [...ids].reverse() });
    expect(after.items.map((i: { title: string }) => i.title)).toEqual(["AeroPress Go", "Socks"]);
    expect((await t.mum.call("GET", `/api/lists/${t.listId}`)).json.items[0].title).toBe("AeroPress Go");
    expect((await t.mum.call("PUT", `/api/lists/${t.listId}/order`, { itemIds: ids })).status).toBe(403);
  });

  it("refuses an order that leaves an item out or names one twice", async () => {
    const t = await family();
    const { json } = await t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title: "Socks" });
    const [a, b] = json.items.map((i: { id: string }) => i.id);
    expect((await t.frankie.call("PUT", `/api/lists/${t.listId}/order`, { itemIds: [a] })).status).toBe(409);
    expect((await t.frankie.call("PUT", `/api/lists/${t.listId}/order`, { itemIds: [a, a] })).status).toBe(409);
    expect((await t.frankie.call("PUT", `/api/lists/${t.listId}/order`, { itemIds: [a, b, "x"] })).status).toBe(409);
  });
});
