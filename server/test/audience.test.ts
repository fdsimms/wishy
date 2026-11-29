import { describe, expect, it } from "vitest";
import { family } from "./helpers.ts";

// An item can be kept from some of the people a list is shared with ("only my wife sees this"). To
// everyone else it must not exist: not in the list, not in a count, not in an error.

async function withHiddenItem() {
  const t = await family();
  const res = await t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title: "Bedroom wallpaper", audience: [t.mum.id] });
  const hidden = res.json.items.find((i: { title: string }) => i.title === "Bedroom wallpaper");
  return { t, hiddenId: hidden.id as string, ownerView: res.json };
}

describe("an item kept for only some people", () => {
  it("shows to the people it's for and to nobody else on the list", async () => {
    const { t } = await withHiddenItem();
    const mum = (await t.mum.call("GET", `/api/lists/${t.listId}`)).json;
    expect(mum.items.map((i: { title: string }) => i.title).sort()).toEqual(["AeroPress Go", "Bedroom wallpaper"]);
    const dad = (await t.dad.call("GET", `/api/lists/${t.listId}`)).json;
    expect(dad.items.map((i: { title: string }) => i.title)).toEqual(["AeroPress Go"]);
    expect(JSON.stringify(dad)).not.toMatch(/wallpaper/i);
  });

  it("tells the owner who it's for, and never tells anyone else", async () => {
    const { t, ownerView } = await withHiddenItem();
    const item = ownerView.items.find((i: { title: string }) => i.title === "Bedroom wallpaper");
    expect(item.onlyFor.map((p: { name: string }) => p.name)).toEqual(["Mum"]);
    expect(ownerView.items.find((i: { title: string }) => i.title === "AeroPress Go").onlyFor).toBeUndefined();
    for (const who of [t.mum, t.dad]) expect(JSON.stringify((await who.call("GET", `/api/lists/${t.listId}`)).json)).not.toContain("onlyFor");
  });

  it("is left out of every count for people it's kept from", async () => {
    const { t } = await withHiddenItem();
    const mumHome = (await t.mum.call("GET", "/api/home")).json.shared[0];
    const dadHome = (await t.dad.call("GET", "/api/home")).json.shared[0];
    expect([mumHome.itemCount, mumHome.availableCount]).toEqual([2, 2]);
    expect([dadHome.itemCount, dadHome.availableCount]).toEqual([1, 1]);
    // The owner counts everything on their own list.
    expect((await t.frankie.call("GET", "/api/home")).json.mine[0].itemCount).toBe(2);
    // Taking it doesn't change what Dad sees either.
    const claimed = (await t.mum.call("POST", `/api/items/${(await t.frankie.call("GET", `/api/lists/${t.listId}`)).json.items.find((i: { title: string }) => i.title === "Bedroom wallpaper").id}/claim`)).json;
    expect(claimed.items).toHaveLength(2);
    const dadAfter = (await t.dad.call("GET", "/api/home")).json.shared[0];
    expect([dadAfter.itemCount, dadAfter.availableCount]).toEqual([1, 1]);
  });

  it("can't be taken, or joined, by someone it's kept from, and the answer says nothing about it", async () => {
    const { t, hiddenId } = await withHiddenItem();
    const mumView = (await t.mum.call("POST", `/api/items/${hiddenId}/claim`)).json;
    const claimId = mumView.items.find((i: { id: string }) => i.id === hiddenId).claims[0].id as string;
    // Exactly what Dad would hear about an item that was removed.
    const removedId = (await t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title: "Temporary" })).json.items.find((i: { title: string }) => i.title === "Temporary").id;
    await t.frankie.call("DELETE", `/api/items/${removedId}`);
    const gone = await t.dad.call("POST", `/api/items/${removedId}/claim`);
    const hidden = await t.dad.call("POST", `/api/items/${hiddenId}/claim`);
    expect(hidden.status).toBe(404);
    expect(hidden).toEqual(gone);
    const join = await t.dad.call("POST", `/api/claims/${claimId}/join`);
    expect(join.status).toBe(404);
    expect(JSON.stringify(join.json)).not.toMatch(/wallpaper|Mum/i);
    // Even once it's taken, he gets no "someone just took it" kind of answer.
    expect(JSON.stringify(hidden.json)).not.toMatch(/took|Mum/);
  });

  it("is left out of what a gifter sees in their shopping, but not once it's theirs", async () => {
    const { t, hiddenId } = await withHiddenItem();
    await t.mum.call("POST", `/api/items/${hiddenId}/claim`);
    expect((await t.mum.call("GET", "/api/shopping")).json.gifts[0]).toMatchObject({ title: "Bedroom wallpaper", removed: false });
    expect(JSON.stringify((await t.dad.call("GET", "/api/shopping")).json)).not.toMatch(/wallpaper/i);
  });

  it("only goes to people the list is shared with, and needs at least one", async () => {
    const t = await family();
    const post = (audience: unknown) => t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title: "X", audience });
    expect((await post([t.stranger.id])).status).toBe(400);
    expect((await post([])).status).toBe(400);
    expect((await post("everyone")).status).toBe(400);
    expect((await post([t.mum.id, t.mum.id])).status).toBe(200);
    expect((await t.mum.call("POST", `/api/lists/${t.listId}/items`, { title: "Sneaky", audience: [t.dad.id] })).status).toBe(403);
    const bulk = await t.frankie.call("POST", `/api/lists/${t.listId}/items/bulk`, { items: [{ title: "A" }, { title: "B", audience: [t.stranger.id] }] });
    expect(bulk.status).toBe(400);
    expect(bulk.json.error).toMatch(/^Item 2:/);
  });

  it("stays as it was when an edit doesn't mention who it's for, and goes back to everyone only when told", async () => {
    const { t, hiddenId } = await withHiddenItem();
    // An out-of-date copy of the app doesn't send the field at all.
    const edited = await t.frankie.call("PATCH", `/api/items/${hiddenId}`, { title: "Bedroom wallpaper (blue)" });
    expect(edited.json.items.find((i: { id: string }) => i.id === hiddenId).onlyFor).toHaveLength(1);
    expect(JSON.stringify((await t.dad.call("GET", `/api/lists/${t.listId}`)).json)).not.toMatch(/wallpaper/i);
    const open = await t.frankie.call("PATCH", `/api/items/${hiddenId}`, { title: "Bedroom wallpaper (blue)", audience: null });
    expect(open.json.items.find((i: { id: string }) => i.id === hiddenId).onlyFor).toBeUndefined();
    expect(JSON.stringify((await t.dad.call("GET", `/api/lists/${t.listId}`)).json)).toMatch(/wallpaper/i);
  });

  it("comes off the list, for someone who'd said they're getting it, when the owner keeps it from them, without telling the owner", async () => {
    const { t, hiddenId } = await withHiddenItem();
    await t.mum.call("POST", `/api/items/${hiddenId}/claim`);
    const before = t.mailer.sent.length;
    const res = await t.frankie.call("PATCH", `/api/items/${hiddenId}`, { title: "Bedroom wallpaper", audience: [t.dad.id] });
    expect(res.status).toBe(200);
    // Nothing in the owner's answer says anyone had claimed it: it names only who it's now for.
    expect(JSON.stringify(res.json.items)).not.toMatch(/Mum|claims|getting/);
    expect(res.json.items.find((i: { id: string }) => i.id === hiddenId).onlyFor.map((p: { name: string }) => p.name)).toEqual(["Dad"]);
    await new Promise((r) => setTimeout(r, 0));
    const sent = t.mailer.sent.slice(before);
    expect(sent.map((m) => m.to)).toEqual(["mum@example.com"]);
    expect(sent[0].subject).toContain("took");
    expect((await t.mum.call("GET", "/api/shopping")).json.gifts[0].removed).toBe(true);
    expect(JSON.stringify((await t.mum.call("GET", `/api/lists/${t.listId}`)).json)).not.toMatch(/wallpaper/i);
    // And Dad, who it's now for, sees it, taken by nobody he can see.
    expect((await t.dad.call("GET", `/api/lists/${t.listId}`)).json.items.map((i: { title: string }) => i.title)).toContain("Bedroom wallpaper");
  });

  it("tells someone who's still on it, as always, when it changes", async () => {
    const { t, hiddenId } = await withHiddenItem();
    await t.mum.call("POST", `/api/items/${hiddenId}/claim`);
    const before = t.mailer.sent.length;
    await t.frankie.call("PATCH", `/api/items/${hiddenId}`, { title: "Bedroom wallpaper (green)", audience: [t.mum.id, t.dad.id] });
    await new Promise((r) => setTimeout(r, 0));
    expect(t.mailer.sent.slice(before).map((m) => m.subject)).toEqual([expect.stringContaining("changed")]);
  });

  it("stays hidden from everyone else when the people it's for stop seeing the list", async () => {
    const { t, hiddenId } = await withHiddenItem();
    await t.frankie.call("PUT", `/api/lists/${t.listId}/viewers`, { userIds: [t.dad.id] });
    expect(JSON.stringify((await t.dad.call("GET", `/api/lists/${t.listId}`)).json)).not.toMatch(/wallpaper/i);
    const owner = (await t.frankie.call("GET", `/api/lists/${t.listId}`)).json;
    expect(owner.items.find((i: { id: string }) => i.id === hiddenId).onlyFor).toEqual([]);
  });

  it("is kept for the same people on next year's list", async () => {
    const { t } = await withHiddenItem();
    const next = (await t.frankie.call("POST", `/api/lists/${t.listId}/next-year`)).json;
    expect((await t.mum.call("GET", `/api/lists/${next.id}`)).json.items.map((i: { title: string }) => i.title)).toContain("Bedroom wallpaper");
    expect(JSON.stringify((await t.dad.call("GET", `/api/lists/${next.id}`)).json)).not.toMatch(/wallpaper/i);
  });

  it("is added in a pile with its audience, and shows its claims to the owner after the reveal date like any other item", async () => {
    const t = await family();
    const added = await t.frankie.call("POST", `/api/lists/${t.listId}/items/bulk`, { items: [{ title: "Quiet one", audience: [t.mum.id] }, { title: "Loud one" }] });
    const quiet = added.json.view.items.find((i: { title: string }) => i.title === "Quiet one");
    expect(quiet.onlyFor).toHaveLength(1);
    await t.mum.call("POST", `/api/items/${quiet.id}/claim`);
    t.clock.now = new Date(2026, 11, 27, 9);
    const owner = (await t.frankie.call("GET", `/api/lists/${t.listId}`)).json;
    expect(owner.seesGifts).toBe(true);
    expect(owner.items.find((i: { id: string }) => i.id === quiet.id).claims[0].givers[0].name).toBe("Mum");
    expect(JSON.stringify((await t.dad.call("GET", `/api/lists/${t.listId}`)).json)).not.toContain("Quiet one");
  });
});
