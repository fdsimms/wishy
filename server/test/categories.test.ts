import { describe, expect, it } from "vitest";
import { family } from "./helpers.ts";

const categoryOf = (view: { items: { title: string; category: string }[] }, title: string) => view.items.find((i) => i.title === title)?.category;

describe("item categories", () => {
  it("are chosen when adding an item, and shown to everyone the list is shared with", async () => {
    const t = await family();
    const added = await t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title: "Piranesi", category: "book" });
    expect(added.status).toBe(200);
    expect(categoryOf(added.json, "Piranesi")).toBe("book");
    expect(categoryOf((await t.mum.call("GET", `/api/lists/${t.listId}`)).json, "Piranesi")).toBe("book");
  });

  it("start empty when none is given", async () => {
    const t = await family();
    expect(categoryOf((await t.frankie.call("GET", `/api/lists/${t.listId}`)).json, "AeroPress Go")).toBe("");
  });

  it("can be changed and cleared", async () => {
    const t = await family();
    const changed = await t.frankie.call("PATCH", `/api/items/${t.itemId}`, { title: "AeroPress Go", category: "kitchen" });
    expect(categoryOf(changed.json, "AeroPress Go")).toBe("kitchen");
    const cleared = await t.frankie.call("PATCH", `/api/items/${t.itemId}`, { title: "AeroPress Go", category: "" });
    expect(categoryOf(cleared.json, "AeroPress Go")).toBe("");
  });

  it("are kept when an edit doesn't mention them", async () => {
    const t = await family();
    await t.frankie.call("PATCH", `/api/items/${t.itemId}`, { title: "AeroPress Go", category: "kitchen" });
    const edited = await t.frankie.call("PATCH", `/api/items/${t.itemId}`, { title: "AeroPress Go (travel)" });
    expect(categoryOf(edited.json, "AeroPress Go (travel)")).toBe("kitchen");
  });

  it("can be the owner's own words, tidied up", async () => {
    const t = await family();
    const added = await t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title: "Kind of Blue", category: "  Vinyl   records " });
    expect(categoryOf(added.json, "Kind of Blue")).toBe("Vinyl records");
    expect(categoryOf((await t.mum.call("GET", `/api/lists/${t.listId}`)).json, "Kind of Blue")).toBe("Vinyl records");
  });

  it("typed as a name the list already has become that category", async () => {
    const t = await family();
    expect(categoryOf((await t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title: "A", category: "toy or game" })).json, "A")).toBe("toy");
    expect(categoryOf((await t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title: "B", category: "Book" })).json, "B")).toBe("book");
  });

  it("can't be markup, too long or not text", async () => {
    const t = await family();
    const bad = await t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title: "Thing", category: "<b>nope</b>" });
    expect(bad.status).toBe(400);
    expect((await t.frankie.call("PATCH", `/api/items/${t.itemId}`, { title: "AeroPress Go", category: "x".repeat(31) })).status).toBe(400);
    expect((await t.frankie.call("PATCH", `/api/items/${t.itemId}`, { title: "AeroPress Go", category: 5 })).status).toBe(400);
    const bulk = await t.frankie.call("POST", `/api/lists/${t.listId}/items/bulk`, { items: [{ title: "A", category: "book" }, { title: "B", category: "<nope>" }] });
    expect(bulk.status).toBe(400);
    expect(bulk.json.error).toMatch(/^Item 2:/);
  });

  it("can be set when adding several at once", async () => {
    const t = await family();
    const res = await t.frankie.call("POST", `/api/lists/${t.listId}/items/bulk`, { items: [{ title: "Dune", category: "book" }, { title: "Socks" }] });
    expect(categoryOf(res.json.view, "Dune")).toBe("book");
    expect(categoryOf(res.json.view, "Socks")).toBe("");
  });

  it("come along to next year's list", async () => {
    const t = await family();
    await t.frankie.call("PATCH", `/api/items/${t.itemId}`, { title: "AeroPress Go", category: "kitchen" });
    const next = await t.frankie.call("POST", `/api/lists/${t.listId}/next-year`);
    const view = await t.frankie.call("GET", `/api/lists/${next.json.id}`);
    expect(categoryOf(view.json, "AeroPress Go")).toBe("kitchen");
  });

  it("show on Your shopping, and are empty for a gift that wasn't on the list", async () => {
    const t = await family();
    await t.frankie.call("PATCH", `/api/items/${t.itemId}`, { title: "AeroPress Go", category: "kitchen" });
    await t.mum.call("POST", `/api/items/${t.itemId}/claim`);
    await t.mum.call("POST", `/api/lists/${t.listId}/offlist`, { title: "Scarf" });
    const gifts = (await t.mum.call("GET", "/api/shopping")).json.gifts as { title: string; category: string }[];
    expect(gifts.find((g) => g.title === "AeroPress Go")?.category).toBe("kitchen");
    expect(gifts.find((g) => g.title === "Scarf")?.category).toBe("");
  });
});
