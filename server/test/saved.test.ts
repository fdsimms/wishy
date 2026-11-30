import { describe, expect, it } from "vitest";
import { family } from "./helpers.ts";

const save = (who: { call: (m: string, p: string, b?: unknown) => Promise<{ status: number; json: any }> }, forId: string, extra: Record<string, unknown> = {}) =>
  who.call("POST", "/api/saved", { forId, title: "Cast iron skillet", ...extra });

describe("ideas you keep for yourself", () => {
  it("keeps an idea for someone you know, with a link, price and note, and lists it under your shopping", async () => {
    const t = await family();
    const res = await save(t.mum, t.frankie.id, { url: "https://example.com/skillet", priceCents: 3500, note: "The 10 inch" });
    expect(res.status).toBe(200);
    expect(res.json).toHaveLength(1);
    expect(res.json[0]).toMatchObject({ title: "Cast iron skillet", url: "https://example.com/skillet", priceCents: 3500, note: "The 10 inch", for: { id: t.frankie.id }, listId: t.listId });
    expect((await t.mum.call("GET", "/api/shopping")).json.saved).toHaveLength(1);
    expect((await t.mum.call("GET", "/api/home")).json.shopping.saved).toBe(1);
  });

  it("shows on the list page of the person it's about, to you only", async () => {
    const t = await family();
    await save(t.mum, t.frankie.id, { note: "The 10 inch" });
    await save(t.mum, t.dad.id, { title: "Something for Dad" });
    const mine = (await t.mum.call("GET", `/api/lists/${t.listId}`)).json;
    expect(mine.saved).toHaveLength(1);
    expect(mine.saved[0]).toMatchObject({ title: "Cast iron skillet", note: "The 10 inch", for: { id: t.frankie.id } });
    // Dad has his own ideas for nobody here, and Frankie, the owner, has no such field at all.
    expect((await t.dad.call("GET", `/api/lists/${t.listId}`)).json.saved).toEqual([]);
    expect((await t.frankie.call("GET", `/api/lists/${t.listId}`)).json).not.toHaveProperty("saved");
  });

  it("is seen by nobody else, including the person it's about", async () => {
    const t = await family();
    await save(t.mum, t.frankie.id, { note: "Secret note about the skillet" });
    await save(t.mum, t.dad.id, { title: "Something for Dad" });
    // Frankie, the person it's about, and Dad, who shares a list with Mum, see none of it anywhere.
    for (const who of [t.frankie, t.dad, t.stranger]) {
      const responses = [
        await who.call("GET", "/api/shopping"),
        await who.call("GET", "/api/home"),
        await who.call("GET", "/api/people"),
        await who.call("GET", "/api/groups"),
        await who.call("GET", `/api/lists/${t.listId}`),
      ];
      for (const r of responses) expect(JSON.stringify(r.json)).not.toMatch(/skillet|Something for Dad|Secret note/);
      expect((await who.call("GET", "/api/shopping")).json.saved).toEqual([]);
      expect((await who.call("GET", "/api/home")).json.shopping.saved).toBe(0);
    }
  });

  it("can't be changed, removed or taken by anyone but you, and says only that it isn't there", async () => {
    const t = await family();
    const id = (await save(t.mum, t.frankie.id)).json[0].id as string;
    for (const who of [t.frankie, t.dad]) {
      expect((await who.call("PATCH", `/api/saved/${id}`, { title: "Mine now" })).status).toBe(404);
      expect((await who.call("DELETE", `/api/saved/${id}`)).status).toBe(404);
      expect((await who.call("POST", `/api/saved/${id}/get`)).status).toBe(404);
    }
    expect((await t.mum.call("GET", "/api/shopping")).json.saved[0].title).toBe("Cast iron skillet");
  });

  it("is only for people you know, and not for yourself", async () => {
    const t = await family();
    expect((await save(t.mum, t.stranger.id)).status).toBe(400);
    expect((await save(t.mum, t.mum.id)).status).toBe(400);
    expect((await save(t.mum, t.frankie.id, { title: "  " })).status).toBe(400);
    expect((await t.mum.call("POST", "/api/saved", { forId: t.frankie.id, title: "x", url: "javascript:alert(1)" })).json[0]?.url ?? "").toBe("");
  });

  it("can be edited and removed", async () => {
    const t = await family();
    const id = (await save(t.mum, t.frankie.id)).json[0].id as string;
    const edited = await t.mum.call("PATCH", `/api/saved/${id}`, { title: "Carbon steel pan", priceCents: 4500 });
    expect(edited.json[0]).toMatchObject({ title: "Carbon steel pan", priceCents: 4500, url: "", note: "" });
    expect((await t.mum.call("DELETE", `/api/saved/${id}`)).json).toEqual([]);
  });

  it("becomes a gift you're getting, on their list, when you say 'I'll get this'", async () => {
    const t = await family();
    const id = (await save(t.mum, t.frankie.id, { priceCents: 3500, note: "The 10 inch" })).json[0].id as string;
    const res = await t.mum.call("POST", `/api/saved/${id}/get`);
    expect(res.json).toEqual([]);
    const [gift] = (await t.mum.call("GET", "/api/shopping")).json.gifts;
    expect(gift).toMatchObject({ title: "Cast iron skillet", priceCents: 3500, status: "getting", offList: true, for: { id: t.frankie.id }, listId: t.listId });
    // The others giving to Frankie can see it, so nobody doubles up; Frankie can't, before the reveal.
    expect(JSON.stringify((await t.dad.call("GET", `/api/lists/${t.listId}`)).json.offList)).toContain("Cast iron skillet");
    expect(JSON.stringify((await t.frankie.call("GET", `/api/lists/${t.listId}`)).json)).not.toContain("skillet");
  });

  it("says why when they haven't shared a list with you, and keeps the idea", async () => {
    const t = await family();
    // Dad is on Frankie's list with Mum, but he has no list of his own to put a gift on.
    const first = await save(t.mum, t.dad.id, { title: "Wool socks" });
    const id = first.json[0].id as string;
    expect(first.json[0].listId).toBeNull();
    await save(t.mum, t.dad.id, { title: "A scarf" });
    const res = await t.mum.call("POST", `/api/saved/${id}/get`);
    expect(res.status).toBe(409);
    expect(res.json.error).toMatch(/Dad hasn't shared a list with you/);
    expect((await t.mum.call("GET", "/api/shopping")).json.saved).toHaveLength(2);
  });

  it("needs a signed-in person", async () => {
    const t = await family();
    const res = await t.app.request("/api/saved", { method: "POST", headers: { Origin: "https://frankiesimms.com", "Content-Type": "application/json" }, body: JSON.stringify({ forId: t.frankie.id, title: "x" }) });
    expect(res.status).toBe(401);
  });
});
