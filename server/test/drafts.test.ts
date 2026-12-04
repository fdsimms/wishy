import { describe, expect, it } from "vitest";
import { family } from "./helpers.ts";

// A draft is an idea the owner is still working out. Only the owner ever sees it.

async function withDraft() {
  const t = await family();
  const { json } = await t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title: "Water bottle", notes: "Compare Hydro Flask and Stanley", draft: true });
  const draftId = json.items.find((i: { title: string }) => i.title === "Water bottle").id as string;
  return { ...t, draftId };
}

describe("drafts", () => {
  it("show up for the owner, marked as drafts", async () => {
    const t = await withDraft();
    const { json } = await t.frankie.call("GET", `/api/lists/${t.listId}`);
    const draft = json.items.find((i: { id: string }) => i.id === t.draftId);
    expect(draft.draft).toBe(true);
    expect(json.items.find((i: { id: string }) => i.id === t.itemId).draft).toBeUndefined();
  });

  it("are not on the list for anyone else, and not counted", async () => {
    const t = await withDraft();
    const { json } = await t.mum.call("GET", `/api/lists/${t.listId}`);
    expect(JSON.stringify(json)).not.toMatch(/Water bottle|Hydro Flask/);
    expect(json.items).toHaveLength(1);
    const { json: home } = await t.mum.call("GET", "/api/home");
    expect(home.shared[0].itemCount).toBe(1);
    expect(home.shared[0].availableCount).toBe(1);
  });

  it("can't be taken or joined by anyone else, and look like an item that isn't there", async () => {
    const t = await withDraft();
    const res = await t.mum.call("POST", `/api/items/${t.draftId}/claim`);
    expect(res.status).toBe(404);
    expect(res.json.error).toBe("That wish isn't on the list anymore.");
    const gone = await t.mum.call("POST", `/api/items/nothing-here/claim`);
    expect(res.json.error).toBe(gone.json.error);
  });

  it("count separately on the owner's home screen", async () => {
    const t = await withDraft();
    const { json } = await t.frankie.call("GET", "/api/home");
    expect(json.mine[0].itemCount).toBe(1);
    expect(json.mine[0].draftCount).toBe(1);
  });

  it("go on the list for everyone once published", async () => {
    const t = await withDraft();
    await t.frankie.call("PATCH", `/api/items/${t.draftId}`, { title: "Water bottle", draft: false });
    const { json } = await t.mum.call("GET", `/api/lists/${t.listId}`);
    expect(json.items.map((i: { title: string }) => i.title)).toContain("Water bottle");
    const claim = await t.mum.call("POST", `/api/items/${t.draftId}/claim`);
    expect(claim.status).toBe(200);
  });

  it("stay as they are when an edit doesn't mention them", async () => {
    const t = await withDraft();
    await t.frankie.call("PATCH", `/api/items/${t.draftId}`, { title: "Water bottle (steel)" });
    const { json } = await t.mum.call("GET", `/api/lists/${t.listId}`);
    expect(JSON.stringify(json)).not.toContain("Water bottle");
  });

  it("take an item off the list for whoever was getting it, without telling the owner", async () => {
    const t = await family();
    await t.mum.call("POST", `/api/items/${t.itemId}/claim`);
    t.mailer.sent.length = 0;
    const res = await t.frankie.call("PATCH", `/api/items/${t.itemId}`, { title: "AeroPress Go", draft: true });
    expect(res.status).toBe(200);
    expect(JSON.stringify(res.json.items)).not.toMatch(/Mum|claims|getting/);
    const { json: shopping } = await t.mum.call("GET", "/api/shopping");
    expect(shopping.gifts[0].removed).toBe(true);
    expect(t.mailer.sent.some((m) => m.to === "mum@example.com")).toBe(true);
  });

  it("only their owner can make or change", async () => {
    const t = await withDraft();
    const edit = await t.mum.call("PATCH", `/api/items/${t.draftId}`, { title: "Mine now", draft: false });
    expect(edit.status).toBe(403);
    const add = await t.mum.call("POST", `/api/lists/${t.listId}/items`, { title: "Sneaky", draft: true });
    expect(add.status).toBe(403);
  });

  it("come along to next year's list as drafts", async () => {
    const t = await withDraft();
    const { json } = await t.frankie.call("POST", `/api/lists/${t.listId}/next-year`);
    const { json: next } = await t.frankie.call("GET", `/api/lists/${json.id}`);
    expect(next.items.find((i: { title: string }) => i.title === "Water bottle").draft).toBe(true);
    const { json: forMum } = await t.mum.call("GET", `/api/lists/${json.id}`);
    expect(JSON.stringify(forMum)).not.toContain("Water bottle");
  });
});
