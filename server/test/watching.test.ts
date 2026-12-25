import { describe, expect, it } from "vitest";
import { family, WEB } from "./helpers.ts";
import { QUIET_MINUTES, sendNewItemNotices } from "../src/watching.ts";

const later = (t: { clock: { now: Date } }, minutes: number) => (t.clock.now = new Date(t.clock.now.getTime() + minutes * 60_000));
const sweep = (t: Awaited<ReturnType<typeof family>>) => sendNewItemNotices(t.db, t.mailer, { now: t.clock.now, tz: "America/New_York", webUrl: WEB });
const buying = (t: Awaited<ReturnType<typeof family>>, who: "mum" | "dad", body: object) => t[who].call("PUT", `/api/lists/${t.listId}/buying`, body);

describe("saying you're done buying", () => {
  it("is kept per person, and only that person ever sees it", async () => {
    const t = await family();
    expect((await t.mum.call("GET", `/api/lists/${t.listId}`)).json.buying).toEqual({ watching: false, done: false });
    const { json } = await buying(t, "mum", { done: true });
    expect(json.buying).toEqual({ watching: false, done: true });
    expect((await t.dad.call("GET", `/api/lists/${t.listId}`)).json.buying).toEqual({ watching: false, done: false });
    expect((await t.mum.call("GET", "/api/home")).json.shared[0].done).toBe(true);
    expect((await t.dad.call("GET", "/api/home")).json.shared[0].done).toBe(false);

    // The owner's responses carry nothing about it, even after the reveal date.
    for (const day of [new Date(2026, 11, 1, 12), new Date(2026, 11, 27, 9)]) {
      t.clock.now = day;
      const owner = await t.frankie.call("GET", `/api/lists/${t.listId}`);
      expect(owner.json.buying).toBeUndefined();
      expect(JSON.stringify(owner.json)).not.toContain('"done"');
      expect(JSON.stringify((await t.frankie.call("GET", "/api/home")).json)).not.toContain('"done"');
    }
    expect((await buying(t, "mum", { done: false })).json.buying.done).toBe(false);
  });

  it("can't be set by the owner, a stranger, or with something that isn't true or false", async () => {
    const t = await family();
    expect((await t.frankie.call("PUT", `/api/lists/${t.listId}/buying`, { done: true })).status).toBe(403);
    expect((await t.stranger.call("PUT", `/api/lists/${t.listId}/buying`, { done: true })).status).toBe(404);
    expect((await buying(t, "mum", { done: "yes" })).status).toBe(400);
  });

  it("can mark your gifts from the list bought in the same step, and only yours", async () => {
    const t = await family();
    const { json: added } = await t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title: "Wool socks" });
    const socks = added.items.find((i: { title: string }) => i.title === "Wool socks").id;
    const { json: mug } = await t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title: "Mug" });
    await t.mum.call("POST", `/api/items/${t.itemId}/claim`);
    await t.mum.call("POST", `/api/items/${socks}/claim`);
    await t.dad.call("POST", `/api/items/${mug.items.find((i: { title: string }) => i.title === "Mug").id}/claim`);
    const gifts = (await t.mum.call("GET", `/api/lists/${t.listId}`)).json.myGifts as { claimId: string; title: string; status: string }[];
    const press = gifts.find((g) => g.title === "AeroPress Go")!.claimId;
    const dads = ((await t.dad.call("GET", `/api/lists/${t.listId}`)).json.myGifts as { claimId: string }[])[0].claimId;

    // Only together with saying you're done, and only your own gifts: otherwise nothing changes.
    expect((await buying(t, "mum", { bought: [press] })).status).toBe(400);
    expect((await buying(t, "mum", { done: true, bought: [press, dads] })).status).toBe(403);
    let view = (await t.mum.call("GET", `/api/lists/${t.listId}`)).json;
    expect(view.buying.done).toBe(false);
    expect(view.myGifts.every((g: { status: string }) => g.status === "getting")).toBe(true);

    view = (await buying(t, "mum", { done: true, bought: [press] })).json;
    expect(view.buying.done).toBe(true);
    expect(Object.fromEntries(view.myGifts.map((g: { title: string; status: string }) => [g.title, g.status]))).toEqual({ "AeroPress Go": "bought", "Wool socks": "getting" });
    expect(((await t.dad.call("GET", `/api/lists/${t.listId}`)).json.myGifts as { status: string }[])[0].status).toBe("getting");
  });

  it("is on Your shopping for this Christmas's list only", async () => {
    const t = await family();
    await t.mum.call("POST", `/api/items/${t.itemId}/claim`);
    await buying(t, "mum", { done: true });
    expect((await t.mum.call("GET", "/api/shopping")).json.doneFor).toEqual([t.frankie.id]);
    expect((await t.dad.call("GET", "/api/shopping")).json.doneFor).toEqual([]);
    expect((await t.frankie.call("GET", "/api/shopping")).json.doneFor).toEqual([]);
    // Next Christmas starts fresh: last year's list being done doesn't fold anyone away.
    t.clock.now = new Date(2026, 11, 27, 9);
    expect((await t.mum.call("GET", "/api/shopping")).json.doneFor).toEqual([]);
  });
});

describe("emails about new things on a list", () => {
  it("uses the pronouns the list's owner picked", async () => {
    const t = await family();
    await t.frankie.call("PUT", `/api/people/${t.frankie.id}/about`, { pronouns: "he" });
    later(t, 1);
    await sweep(t);
    await buying(t, "mum", { watching: true });
    later(t, 1);
    await t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title: "Mug", priority: "like" });
    t.mailer.sent.length = 0;
    later(t, QUIET_MINUTES + 1);
    await sweep(t);
    expect(t.mailer.sent[0].subject).toBe('Frankie added "Mug" to his list');
  });

  it("go to a watcher once, after the list has been quiet, and never to someone who isn't watching", async () => {
    const t = await family();
    later(t, 1);
    await sweep(t);
    await buying(t, "mum", { watching: true });
    later(t, 1);
    await t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title: "Wool socks", priority: "like" });
    await t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title: "Mug", priority: "like" });
    t.mailer.sent.length = 0;

    // Still being added to: nothing yet.
    later(t, QUIET_MINUTES - 1);
    expect(await sweep(t)).toBe(0);
    later(t, 2);
    expect(await sweep(t)).toBe(1);
    expect(t.mailer.sent).toHaveLength(1);
    const mail = t.mailer.sent[0];
    expect(mail.to).toBe("mum@example.com");
    expect(mail.subject).toBe("Frankie added 2 wishes to their list");
    expect(mail.text).toContain("Wool socks");
    expect(mail.text).toContain("Mug");
    expect(mail.text).not.toContain("AeroPress");
    expect(mail.text).toContain(`${WEB}#/list/${t.listId}`);
    expect(mail.text).not.toContain("—");

    // The same items are never sent twice, and Dad (not watching) and Frankie got nothing.
    expect(await sweep(t)).toBe(0);
  });

  it("stop while you're done buying, and start again from when you say you're not", async () => {
    const t = await family();
    later(t, 1);
    await buying(t, "mum", { watching: true });
    await buying(t, "mum", { done: true });
    later(t, 1);
    await t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title: "Scarf", priority: "like" });
    later(t, 20);
    expect(await sweep(t)).toBe(0);

    await t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title: "Hat", priority: "like" });
    later(t, 1);
    await buying(t, "mum", { done: false });
    expect((await t.mum.call("GET", `/api/lists/${t.listId}`)).json.buying).toEqual({ watching: true, done: false });
    // The hat went on before she said she wasn't done, so it isn't news to her now.
    later(t, 20);
    expect(await sweep(t)).toBe(0);
    await t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title: "Gloves", priority: "like" });
    later(t, 20);
    expect(await sweep(t)).toBe(1);
    expect(t.mailer.sent.at(-1)!.subject).toBe('Frankie added "Gloves" to their list');
  });

  it("don't mention drafts, removed items, or items kept from the watcher, until a draft goes on the list", async () => {
    const t = await family();
    later(t, 1);
    await buying(t, "mum", { watching: true });
    await buying(t, "dad", { watching: true });
    later(t, 1);
    const draft = (await t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title: "Secret draft", priority: "like", draft: true })).json;
    await t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title: "For Dad only", priority: "like", audience: [t.dad.id] });
    const gone = (await t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title: "Changed my mind", priority: "like" })).json;
    await t.frankie.call("DELETE", `/api/items/${gone.items.find((i: { title: string }) => i.title === "Changed my mind").id}`);
    later(t, 20);
    t.mailer.sent.length = 0;
    await sweep(t);
    const bodies = t.mailer.sent.map((m) => `${m.to}: ${m.text}`).join("\n");
    expect(bodies).toContain("dad@example.com");
    expect(bodies).toContain("For Dad only");
    expect(bodies).not.toContain("mum@example.com");
    expect(bodies).not.toContain("Secret draft");
    expect(bodies).not.toContain("Changed my mind");

    // Putting the draft on the list is news.
    const id = draft.items.find((i: { title: string }) => i.title === "Secret draft").id;
    await t.frankie.call("PATCH", `/api/items/${id}`, { title: "Secret draft", priority: "like", draft: false });
    later(t, 20);
    t.mailer.sent.length = 0;
    expect(await sweep(t)).toBe(2);
    expect(t.mailer.sent.map((m) => m.subject)).toEqual(['Frankie added "Secret draft" to their list', 'Frankie added "Secret draft" to their list']);
  });

  it("only cover what went on after you asked, and stop when you stop watching or lose the list", async () => {
    const t = await family();
    await t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title: "Before", priority: "like" });
    later(t, 1);
    await buying(t, "mum", { watching: true });
    later(t, 1);
    await t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title: "After", priority: "like" });
    later(t, 20);
    t.mailer.sent.length = 0;
    await sweep(t);
    expect(t.mailer.sent[0].text).toContain("After");
    expect(t.mailer.sent[0].text).not.toContain("Before");

    await t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title: "Again", priority: "like" });
    await buying(t, "mum", { watching: false });
    later(t, 20);
    t.mailer.sent.length = 0;
    expect(await sweep(t)).toBe(0);

    await buying(t, "mum", { watching: true });
    await t.frankie.call("PUT", `/api/lists/${t.listId}/viewers`, { userIds: [t.dad.id] });
    later(t, 1);
    await t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title: "Once more", priority: "like" });
    later(t, 20);
    expect(await sweep(t)).toBe(0);
  });

  it("start again after the occasion you were done buying for", async () => {
    const t = await family();
    later(t, 1);
    await buying(t, "mum", { watching: true, done: true });
    later(t, 1);
    await t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title: "Wool socks" });
    later(t, QUIET_MINUTES + 1);
    expect(await sweep(t)).toBe(0);
    t.clock.now = new Date("2027-01-10T17:00:00Z");
    expect((await t.mum.call("GET", `/api/lists/${t.listId}`)).json.buying).toEqual({ watching: true, done: false });
    await t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title: "Kite" });
    later(t, QUIET_MINUTES + 1);
    expect(await sweep(t)).toBe(1);
  });
});
