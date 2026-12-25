import { describe, expect, it } from "vitest";
import { family, ORIGIN } from "./helpers.ts";

// A list kept for someone who hasn't joined Wishy, offered to them by email. Whoever keeps it often uses it to
// plan gifts for that person: what they're buying, ideas, comments. None of that may reach the person.

async function withPop() {
  const t = await family();
  const { json } = await t.frankie.call("POST", "/api/kept", { name: "Pop" });
  const popId = json.personId as string;
  const popList = json.listId as string;
  await t.frankie.call("POST", `/api/lists/${popList}/items`, { title: "Wool socks" });
  await t.frankie.call("PUT", `/api/lists/${popList}/viewers`, { userIds: [t.mum.id] });
  // The plans: Mum comments, Frankie records a gift that isn't on the list and saves an idea.
  await t.mum.call("POST", `/api/lists/${popList}/comments`, { body: "Let's all chip in for the fishing rod" });
  await t.frankie.call("POST", `/api/lists/${popList}/offlist`, { title: "Fishing rod" });
  await t.frankie.call("POST", "/api/saved", { forId: popId, title: "Binoculars" });
  await t.frankie.call("POST", `/api/lists/${popList}/ideas`, { title: "Tackle box" });
  const { json: v } = await t.mum.call("GET", `/api/lists/${popList}`);
  await t.mum.call("POST", `/api/items/${v.items[0].id}/claim`);

  /** Opens the emailed link as a new browser would, and gives back a way to call the app as that person. */
  const openLink = async (email: string, name: string) => {
    const mail = t.mailer.sent.filter((m) => m.to === email).at(-1)!;
    const token = /#\/signin\/([\w-]+)/.exec(mail.text)![1];
    const res = await t.app.request("/api/auth/verify", { method: "POST", headers: { Origin: ORIGIN, "Content-Type": "application/json" }, body: JSON.stringify({ token }) });
    expect(res.status).toBe(200);
    const cookie = res.headers.get("set-cookie")!.split(";")[0];
    t.db.prepare("UPDATE users SET name = ? WHERE email = ? AND name IS NULL").run(name, email);
    return async (method: string, path: string, body?: unknown) => {
      const r = await t.app.request(path, { method, headers: { Cookie: cookie, Origin: ORIGIN, "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
      return { status: r.status, json: await r.json() };
    };
  };
  return { ...t, popId, popList, openLink };
}

describe("offering a kept list to the person it's for", () => {
  it("emails them an offer that says nothing about gifts, and changes nothing until they accept", async () => {
    const t = await withPop();
    expect((await t.frankie.call("POST", `/api/kept/${t.popId}/invite`, { email: "pop@example.com" })).status).toBe(200);
    const mail = t.mailer.sent.at(-1)!;
    expect(mail).toMatchObject({ to: "pop@example.com", subject: "Frankie started a wishlist for you on Wishy" });
    expect(mail.text).not.toMatch(/bought|gift|getting|idea|comment/i);
    // Frankie still looks after it, and it shows that an offer is out.
    const { json } = await t.frankie.call("GET", `/api/lists/${t.popList}`);
    expect(json).toMatchObject({ keeper: true, offeredTo: "pop@example.com" });
    // Someone else can't offer it, and nobody can offer it to a stand-in address or to themselves.
    expect((await t.mum.call("POST", `/api/kept/${t.popId}/invite`, { email: "x@example.com" })).status).toBe(404);
    expect((await t.frankie.call("POST", `/api/kept/${t.popId}/invite`, { email: "frankie@example.com" })).status).toBe(400);
    expect((await t.frankie.call("POST", `/api/kept/${t.popId}/invite`, { email: `${t.popId}@kept.wishy.invalid` })).status).toBe(400);
  });

  it("lets them take it over without ever seeing what's being planned for them", async () => {
    const t = await withPop();
    await t.frankie.call("POST", `/api/kept/${t.popId}/invite`, { email: "pop@example.com" });
    const pop = await t.openLink("pop@example.com", "Pop");
    const { json: before } = await pop("GET", "/api/home");
    expect(before.offers).toEqual([{ personId: t.popId, name: "Pop", from: "Frankie" }]);
    // Their own list exists but isn't the kept one yet, and the offer isn't theirs to see anywhere else.
    expect(before.mine).toHaveLength(1);
    expect((await pop("GET", `/api/lists/${t.popList}`)).status).toBe(404);

    expect((await pop("POST", `/api/offers/${t.popId}/accept`)).status).toBe(200);
    const { json: home } = await pop("GET", "/api/home");
    expect(home.offers).toEqual([]);
    expect(home.mine).toHaveLength(1);
    expect(home.mine[0]).toMatchObject({ title: "Wishlist", itemCount: 1, viewerCount: 2 });
    const { json: list } = await pop("GET", `/api/lists/${home.mine[0].id}`);
    expect(list).toMatchObject({ isOwner: true, seesGifts: false });
    expect(list.items.map((i: { title: string }) => i.title)).toEqual(["Wool socks"]);
    // Not the claim, the gift that wasn't on the list, the idea, the comment, or the saved idea.
    const all = JSON.stringify([list, (await pop("GET", "/api/shopping")).json, home]);
    for (const secret of ["Fishing rod", "Binoculars", "Tackle box", "chip in"]) expect(all).not.toContain(secret);
    expect(list.items[0].claims).toBeUndefined();
    expect(list.comments).toBeUndefined();

    // Frankie and Mum can still see it and keep what they marked, but Frankie no longer changes it.
    const { json: forFrankie } = await t.frankie.call("GET", `/api/lists/${list.id}`);
    expect(forFrankie).toMatchObject({ isOwner: false, seesGifts: true });
    expect(forFrankie.keeper).toBeUndefined();
    expect(forFrankie.offList.map((g: { title: string }) => g.title)).toEqual(["Fishing rod"]);
    expect((await t.frankie.call("POST", `/api/lists/${list.id}/items`, { title: "x" })).status).toBe(403);
    expect((await t.mum.call("GET", `/api/lists/${list.id}`)).json.items[0].claims).toHaveLength(1);
    // Frankie's private ideas stay Frankie's, now for the real person.
    const saved = (await t.frankie.call("GET", "/api/shopping")).json.saved;
    expect(saved).toMatchObject([{ title: "Binoculars", for: { id: expect.any(String), name: "Pop" } }]);
    // The stand-in is gone.
    expect((await t.frankie.call("PATCH", `/api/kept/${t.popId}`, { name: "x" })).status).toBe(404);

    // After the day they see what they were given, but still never the gifters' comments.
    t.clock.now = new Date(2026, 11, 27, 9);
    const after = await pop("GET", `/api/lists/${list.id}`);
    expect(after.json.received.map((g: { title: string }) => g.title).sort()).toEqual(["Fishing rod", "Wool socks"]);
    expect(JSON.stringify(after.json)).not.toContain("chip in");
  });

  it("folds it into a list they already have, for someone who already uses Wishy", async () => {
    const t = await withPop();
    const { json: theirs } = await t.stranger.call("GET", "/api/home");
    const own = theirs.mine[0].id as string;
    await t.stranger.call("POST", `/api/lists/${own}/items`, { title: "Own thing" });
    await t.stranger.call("PATCH", "/api/me", { about: { shirt: "Large" } });
    await t.frankie.call("POST", `/api/kept/${t.popId}/invite`, { email: "stranger@example.com" });
    const { json: home } = await t.stranger.call("GET", "/api/home");
    expect(home.offers).toHaveLength(1);
    expect((await t.stranger.call("POST", `/api/offers/${t.popId}/accept`)).status).toBe(200);
    const { json: after } = await t.stranger.call("GET", "/api/home");
    expect(after.mine).toHaveLength(1);
    const { json: list } = await t.stranger.call("GET", `/api/lists/${own}`);
    expect(list.items.map((i: { title: string }) => i.title).sort()).toEqual(["Own thing", "Wool socks"]);
    expect(list.seesGifts).toBe(false);
    expect(JSON.stringify(list)).not.toMatch(/Fishing rod|chip in/);
    // Mum and Frankie are shared on it, and Mum's claim moved with the item.
    expect((await t.mum.call("GET", `/api/lists/${own}`)).json.items.find((i: { title: string }) => i.title === "Wool socks").claims).toHaveLength(1);
    expect((await t.frankie.call("GET", `/api/lists/${own}`)).status).toBe(200);
  });

  it("keeps what was said about the list's days when it's folded in", async () => {
    const t = await withPop();
    const { json: theirs } = await t.stranger.call("GET", "/api/home");
    const own = theirs.mine[0].id as string;
    await t.frankie.call("PATCH", `/api/lists/${t.popList}`, { birthday: "03-04", christmas: false });
    // Done buying is for that birthday, so it's over the day after it.
    await t.mum.call("PUT", `/api/lists/${t.popList}/buying`, { done: true });
    await t.frankie.call("POST", `/api/kept/${t.popId}/invite`, { email: "stranger@example.com" });
    await t.stranger.call("POST", `/api/offers/${t.popId}/accept`);
    expect((await t.stranger.call("GET", `/api/lists/${own}`)).json.occasions.map((o: { key: string }) => o.key)).toEqual(["birthday"]);
    expect((await t.mum.call("GET", `/api/lists/${own}`)).json.buying.done).toBe(true);
    t.clock.now = new Date("2027-03-06T17:00:00Z");
    expect((await t.mum.call("GET", `/api/lists/${own}`)).json.buying.done).toBe(false);
  });

  it("can only be taken over by the address it was offered to, and can be declined or withdrawn", async () => {
    const t = await withPop();
    await t.frankie.call("POST", `/api/kept/${t.popId}/invite`, { email: "stranger@example.com" });
    expect((await t.mum.call("POST", `/api/offers/${t.popId}/accept`)).status).toBe(404);
    expect((await t.mum.call("GET", "/api/home")).json.offers).toEqual([]);
    expect((await t.stranger.call("POST", `/api/offers/${t.popId}/decline`)).status).toBe(200);
    expect((await t.stranger.call("POST", `/api/offers/${t.popId}/accept`)).status).toBe(404);
    // Frankie still looks after it, and the offer is gone from her view.
    expect((await t.frankie.call("GET", `/api/lists/${t.popList}`)).json.offeredTo).toBeUndefined();

    await t.frankie.call("POST", `/api/kept/${t.popId}/invite`, { email: "stranger@example.com" });
    expect((await t.frankie.call("DELETE", `/api/kept/${t.popId}/invite`)).status).toBe(200);
    expect((await t.stranger.call("GET", "/api/home")).json.offers).toEqual([]);
    expect((await t.stranger.call("POST", `/api/offers/${t.popId}/accept`)).status).toBe(404);
  });
});
