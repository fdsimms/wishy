import { describe, expect, it } from "vitest";
import { family } from "./helpers.ts";

// A list kept for someone who doesn't use Wishy (a young child, a grandparent). Whoever looks after it
// changes it like an owner and sees gifts like a gifter.

async function withLily() {
  const t = await family();
  const { status, json } = await t.frankie.call("POST", "/api/kept", { name: "Lily" });
  expect(status).toBe(200);
  const lilyList = json.listId as string;
  const lilyId = json.personId as string;
  return { ...t, lilyList, lilyId };
}

describe("a list looked after for someone else", () => {
  it("starts with this Christmas's list, which whoever looks after it can change", async () => {
    const t = await withLily();
    const { json: view } = await t.frankie.call("GET", `/api/lists/${t.lilyList}`);
    expect(view).toMatchObject({ title: "Christmas 2026", revealOn: "2026-12-26", owner: { name: "Lily" }, isOwner: false, keeper: true, seesGifts: true });
    const { status, json } = await t.frankie.call("POST", `/api/lists/${t.lilyList}/items`, { title: "Board books" });
    expect(status).toBe(200);
    expect(json.items[0]).toMatchObject({ title: "Board books", claims: [] });
    expect((await t.frankie.call("PATCH", `/api/lists/${t.lilyList}`, { title: "Lily's Christmas" })).status).toBe(200);
    // It isn't Frankie's own list: it's under the lists she looks after.
    const { json: home } = await t.frankie.call("GET", "/api/home");
    expect(home.mine.map((l: { id: string }) => l.id)).not.toContain(t.lilyList);
    expect(home.shared.find((l: { id: string }) => l.id === t.lilyList)).toMatchObject({ keeper: true, owner: { name: "Lily" } });
  });

  it("lets whoever looks after it share it, see what's bought, and buy for it too", async () => {
    const t = await withLily();
    const { json: v } = await t.frankie.call("POST", `/api/lists/${t.lilyList}/items`, { title: "Board books" });
    const item = v.items[0].id;
    await t.frankie.call("PUT", `/api/lists/${t.lilyList}/viewers`, { userIds: [t.mum.id] });
    await t.mum.call("POST", `/api/items/${item}/claim`);
    const { json } = await t.frankie.call("GET", `/api/lists/${t.lilyList}`);
    expect(json.items[0].claims[0].givers.map((g: { name: string }) => g.name)).toEqual(["Mum"]);
    // Taking Mum off doesn't take Frankie off.
    await t.frankie.call("PUT", `/api/lists/${t.lilyList}/viewers`, { userIds: [] });
    expect((await t.frankie.call("GET", `/api/lists/${t.lilyList}`)).status).toBe(200);
    // Frankie can buy from it as well.
    const { json: v2 } = await t.frankie.call("POST", `/api/lists/${t.lilyList}/items`, { title: "Rain boots" });
    const boots = v2.items.find((i: { title: string }) => i.title === "Rain boots").id;
    expect((await t.frankie.call("POST", `/api/items/${boots}/claim`)).status).toBe(200);
    expect((await t.frankie.call("GET", "/api/shopping")).json.gifts.map((g: { for: { name: string } }) => g.for.name)).toContain("Lily");
  });

  it("is closed to people who don't look after it", async () => {
    const t = await withLily();
    await t.frankie.call("PUT", `/api/lists/${t.lilyList}/viewers`, { userIds: [t.mum.id] });
    expect((await t.mum.call("POST", `/api/lists/${t.lilyList}/items`, { title: "x" })).status).toBe(403);
    expect((await t.mum.call("PUT", `/api/kept/${t.lilyId}/keepers`, { userIds: [t.mum.id] })).status).toBe(404);
    expect((await t.mum.call("DELETE", `/api/kept/${t.lilyId}`)).status).toBe(404);
    expect((await t.stranger.call("GET", `/api/lists/${t.lilyList}`)).status).toBe(404);
    // Mum sees it as a gifter, not as someone who looks after it.
    const { json } = await t.mum.call("GET", `/api/lists/${t.lilyList}`);
    expect(json.keeper).toBeUndefined();
  });

  it("can be looked after by more than one person", async () => {
    const t = await withLily();
    await t.frankie.call("PUT", `/api/kept/${t.lilyId}/keepers`, { userIds: [t.frankie.id, t.dad.id] });
    expect((await t.dad.call("POST", `/api/lists/${t.lilyList}/items`, { title: "Teddy" })).status).toBe(200);
    const { json } = await t.frankie.call("GET", `/api/lists/${t.lilyList}`);
    expect(json.people).toEqual([expect.objectContaining({ name: "Dad", keeper: true })]);
    expect((await t.frankie.call("PUT", `/api/kept/${t.lilyId}/keepers`, { userIds: [] })).status).toBe(400);
    expect((await t.frankie.call("PUT", `/api/kept/${t.lilyId}/keepers`, { userIds: [t.stranger.id] })).status).toBe(400);
  });

  it("never signs in, and can't be shared with or put in a group", async () => {
    const t = await withLily();
    const { db, mailer } = t;
    const email = (db.prepare("SELECT email FROM users WHERE id = ?").get(t.lilyId) as { email: string }).email;
    const before = mailer.sent.length;
    const res = await t.app.request("/api/auth/start", { method: "POST", headers: { Origin: "https://frankiesimms.com", "Content-Type": "application/json" }, body: JSON.stringify({ email }) });
    expect(res.status).toBe(200);
    expect(mailer.sent.length).toBe(before);
    expect((await t.frankie.call("PUT", `/api/lists/${t.listId}/viewers`, { userIds: [t.mum.id, t.lilyId] })).status).toBe(400);
    expect((await t.frankie.call("POST", "/api/groups", { name: "Kids", userIds: [t.lilyId] })).status).toBe(400);
    // But she can be planned for.
    expect((await t.frankie.call("PUT", `/api/budgets/${t.lilyId}`, { cents: 5000 })).status).toBe(200);
    const people = (await t.frankie.call("GET", "/api/people")).json;
    expect(people.find((p: { id: string }) => p.id === t.lilyId)).toMatchObject({ name: "Lily", kept: true });
  });

  it("starts next year's list as hers, not as the keeper's", async () => {
    const t = await withLily();
    const { json } = await t.frankie.call("POST", `/api/lists/${t.lilyList}/next-year`);
    const { json: next } = await t.frankie.call("GET", `/api/lists/${json.id}`);
    expect(next).toMatchObject({ title: "Christmas 2027", owner: { name: "Lily" }, keeper: true });
  });

  it("emails gifters when it's taken off Wishy, and goes when its only keeper leaves", async () => {
    const t = await withLily();
    const { json: v } = await t.frankie.call("POST", `/api/lists/${t.lilyList}/items`, { title: "Board books" });
    await t.frankie.call("PUT", `/api/lists/${t.lilyList}/viewers`, { userIds: [t.mum.id] });
    await t.mum.call("POST", `/api/items/${v.items[0].id}/claim`);
    const before = t.mailer.sent.length;
    await t.frankie.call("DELETE", "/api/me", { confirm: true });
    await new Promise((r) => setTimeout(r, 0));
    const sent = t.mailer.sent.slice(before);
    expect(sent.map((m) => m.to)).toEqual(["mum@example.com"]);
    expect(sent[0].text).toContain("Board books");
    expect((await t.mum.call("GET", `/api/lists/${t.lilyList}`)).status).toBe(404);
    expect(t.db.prepare("SELECT 1 FROM users WHERE id = ?").get(t.lilyId)).toBeUndefined();
  });

  it("stays when another keeper is left", async () => {
    const t = await withLily();
    await t.frankie.call("PUT", `/api/kept/${t.lilyId}/keepers`, { userIds: [t.frankie.id, t.dad.id] });
    await t.frankie.call("DELETE", "/api/me", { confirm: true });
    expect((await t.dad.call("GET", `/api/lists/${t.lilyList}`)).json.keeper).toBe(true);
  });

  it("can be removed by whoever looks after it", async () => {
    const t = await withLily();
    const { json: v } = await t.frankie.call("POST", `/api/lists/${t.lilyList}/items`, { title: "Board books" });
    await t.frankie.call("PUT", `/api/lists/${t.lilyList}/viewers`, { userIds: [t.mum.id] });
    await t.mum.call("POST", `/api/items/${v.items[0].id}/claim`);
    const before = t.mailer.sent.length;
    expect((await t.frankie.call("DELETE", `/api/kept/${t.lilyId}`)).status).toBe(200);
    await new Promise((r) => setTimeout(r, 0));
    const sent = t.mailer.sent.slice(before);
    expect(sent.map((m) => m.subject)).toEqual(["Lily's wishlist was taken off Wishy"]);
    expect((await t.frankie.call("GET", "/api/me")).status).toBe(200);
  });

  it("says whose list it is in an invite", async () => {
    const t = await withLily();
    await t.frankie.call("POST", `/api/lists/${t.lilyList}/invite`, { email: "gran@example.com", name: "Gran" });
    const mail = t.mailer.sent.at(-1)!;
    expect(mail.to).toBe("gran@example.com");
    expect(mail.text).toContain("Frankie shared Lily's list");
    expect(mail.text).toContain("Lily won't see what you mark as bought");
  });
});
