import { describe, expect, it } from "vitest";
import { family } from "./helpers.ts";

const gone = { confirm: true };

describe("deleting your account", () => {
  it("needs to be confirmed, and then signs you out for good", async () => {
    const t = await family();
    expect((await t.mum.call("DELETE", "/api/me", {})).status).toBe(400);
    expect((await t.mum.call("GET", "/api/me")).status).toBe(200);
    expect(await t.mum.call("DELETE", "/api/me", gone)).toEqual({ status: 200, json: { ok: true } });
    expect((await t.mum.call("GET", "/api/me")).status).toBe(401);
  });

  it("deletes your lists, and emails each person who'd marked gifts on them, once", async () => {
    const t = await family();
    const { json: second } = await t.frankie.call("POST", "/api/lists", { title: "Birthday", revealOn: "2027-06-01" });
    await t.frankie.call("POST", `/api/lists/${second.id}/invite`, { email: "mum@example.com" });
    const { json: bv } = await t.frankie.call("POST", `/api/lists/${second.id}/items`, { title: "Kitchen scale" });
    await t.mum.call("POST", `/api/items/${t.itemId}/claim`);
    await t.mum.call("POST", `/api/items/${bv.items[0].id}/claim`);
    await t.mum.call("POST", `/api/lists/${t.listId}/offlist`, { title: "Scarf" });

    const before = t.mailer.sent.length;
    await t.frankie.call("DELETE", "/api/me", gone);
    await new Promise((r) => setTimeout(r, 0));
    const sent = t.mailer.sent.slice(before);
    // Dad marked nothing, so he isn't emailed. Mum gets one email for both lists.
    expect(sent.map((m) => m.to)).toEqual(["mum@example.com"]);
    expect(sent[0].subject).toBe("Frankie deleted their Wishy account");
    expect(sent[0].text).toContain('- AeroPress Go (on "Christmas 2026")\n- Scarf (on "Christmas 2026")\n- Kitchen scale (on "Birthday")');

    expect((await t.mum.call("GET", `/api/lists/${t.listId}`)).status).toBe(404);
    expect((await t.mum.call("GET", "/api/shopping")).json.gifts).toEqual([]);
    expect((await t.mum.call("GET", "/api/home")).json.shared).toEqual([]);
    // Mum, whom Frankie invited, keeps her account.
    expect((await t.mum.call("GET", "/api/me")).status).toBe(200);
  });

  it("frees a gift only you were getting, and leaves a split one with the others", async () => {
    const t = await family();
    const { json: v } = await t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title: "Socks" });
    const socks = v.items.find((i: { title: string }) => i.title === "Socks").id;
    const { json: claimed } = await t.mum.call("POST", `/api/items/${t.itemId}/claim`);
    await t.dad.call("POST", `/api/claims/${claimed.items.find((i: { id: string }) => i.id === t.itemId).claims[0].id}/join`);
    await t.mum.call("POST", `/api/items/${socks}/claim`);

    await t.mum.call("DELETE", "/api/me", gone);
    const { json } = await t.dad.call("GET", `/api/lists/${t.listId}`);
    const item = (id: string) => json.items.find((i: { id: string }) => i.id === id);
    expect(item(t.itemId).claims).toMatchObject([{ givers: [{ name: "Dad" }], mine: true }]);
    expect(item(socks).claims).toEqual([]);
    expect(json.people.map((p: { name: string }) => p.name)).not.toContain("Mum");
    expect((await t.dad.call("GET", "/api/shopping")).json.gifts.map((g: { with: unknown[] }) => g.with)).toEqual([[]]);
  });

  it("deletes the groups you made, and takes you out of others'", async () => {
    const t = await family();
    await t.frankie.call("POST", "/api/groups", { name: "Family", userIds: [t.mum.id, t.dad.id], autoShare: true });
    const { json: dads } = await t.dad.call("POST", "/api/groups", { name: "Dad's", userIds: [t.mum.id], autoShare: false });
    expect(dads.find((g: { name: string }) => g.name === "Dad's").members).toHaveLength(1);

    await t.frankie.call("DELETE", "/api/me", gone);
    expect((await t.mum.call("GET", "/api/groups")).json.map((g: { name: string }) => g.name)).toEqual(["Dad's"]);
    await t.mum.call("DELETE", "/api/me", gone);
    expect((await t.dad.call("GET", "/api/groups")).json[0].members).toEqual([]);
  });
});
