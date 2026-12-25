import { describe, expect, it } from "vitest";
import { family, setup, WEB } from "./helpers.ts";
import { dueReminders } from "../src/reminders.ts";

const config = { webUrl: WEB, tz: "America/New_York" };
// 10 in the morning in New York.
const at = (ymd: string) => new Date(`${ymd}T15:00:00Z`);
const due = (t: { db: Parameters<typeof dueReminders>[0] }, ymd: string) => dueReminders(t.db, config, at(ymd));

describe("reminder emails", () => {
  it("tell someone their shared list is empty, at most once a week and twice an occasion", async () => {
    const t = setup(at("2026-11-20"));
    const frankie = t.person("Frankie");
    const { json } = await frankie.call("POST", "/api/lists", { title: "Christmas 2026", revealOn: "2026-12-26" });
    expect(due(t, "2026-11-20")).toEqual([]); // not shared with anyone yet
    await frankie.call("POST", `/api/lists/${json.id}/invite`, { email: "mum@example.com", name: "Mum" });
    const [mail, ...rest] = due(t, "2026-11-20");
    expect(rest).toEqual([]);
    expect(mail).toMatchObject({ to: "frankie@example.com", subject: "Your wishlist is empty" });
    expect(mail.text).toContain('You\'ve shared your list "Christmas 2026" with Mum');
    expect(mail.text).toContain(`${WEB}#/stop-reminders/`);
    expect(due(t, "2026-11-23")).toEqual([]);
    expect(due(t, "2026-11-27").map((m) => m.subject)).toEqual(["Your wishlist is empty"]);
    expect(due(t, "2026-12-05")).toEqual([]);
  });

  it("tell gifters what's new on lists shared with them, and never the owner", async () => {
    const t = await family();
    const first = due(t, "2026-12-01");
    expect(first.map((m) => m.to).sort()).toEqual(["dad@example.com", "mum@example.com"]);
    expect(first[0].subject).toBe("New on Frankie's list");
    expect(first[0].text).toContain("- AeroPress Go");
    expect(due(t, "2026-12-03")).toEqual([]);
    t.clock.now = at("2026-12-05");
    await t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title: "Wool socks" });
    await t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title: "Secret thing", draft: true });
    const next = due(t, "2026-12-08");
    expect(next.map((m) => m.to).sort()).toEqual(["dad@example.com", "mum@example.com"]);
    expect(next[0].text).toContain("- Wool socks");
    expect(next[0].text).not.toContain("AeroPress");
    expect(next[0].text).not.toContain("Secret thing");
  });

  it("list gifts not bought yet ten days before Christmas, once", async () => {
    const t = await family();
    await t.mum.call("POST", `/api/items/${t.itemId}/claim`);
    due(t, "2026-12-01");
    const mails = due(t, "2026-12-15").filter((m) => m.subject.includes("haven't bought"));
    expect(mails.map((m) => m.to)).toEqual(["mum@example.com"]);
    expect(mails[0].subject).toBe("1 gift you haven't bought yet");
    expect(mails[0].text).toContain("- AeroPress Go, for Frankie");
    expect(mails[0].text).toContain("(Christmas, December 25)");
    expect(due(t, "2026-12-16").filter((m) => m.subject.includes("haven't bought"))).toEqual([]);
  });

  it("say started rather than bought for a gift the giver is making", async () => {
    const t = await family();
    const { json } = await t.mum.call("POST", `/api/items/${t.itemId}/claim`);
    await t.mum.call("PATCH", `/api/claims/${json.items[0].claims[0].id}`, { how: "made" });
    due(t, "2026-12-01");
    const [made] = due(t, "2026-12-15").filter((m) => m.to === "mum@example.com");
    expect(made.subject).toBe("1 gift you haven't started yet");
    expect(made.text).toContain("it isn't marked as started yet");
  });

  it("never tell an owner anything about their own gifts", async () => {
    const t = await family();
    await t.mum.call("POST", `/api/items/${t.itemId}/claim`);
    await t.dad.call("POST", `/api/lists/${t.listId}/offlist`, { title: "Cascadia" });
    const all = [...due(t, "2026-12-01"), ...due(t, "2026-12-15"), ...due(t, "2026-12-22")];
    for (const m of all.filter((m) => m.to === "frankie@example.com")) expect(m.text).not.toMatch(/AeroPress|Cascadia/);
  });

  it("aren't sent early in the morning, with nothing coming up, or to people who turned them off", async () => {
    const t = await family();
    expect(dueReminders(t.db, config, new Date("2026-12-01T12:00:00Z"))).toEqual([]); // 7 AM
    expect(due(t, "2026-10-20")).toEqual([]);
    expect(due(t, "2026-12-26")).toEqual([]);
    await t.mum.call("PUT", "/api/me/reminders", { on: false });
    expect((await t.mum.call("GET", "/api/me")).json.reminders).toBe(false);
    expect(due(t, "2026-12-01").map((m) => m.to)).toEqual(["dad@example.com"]);
  });

  it("stop from the link in the email, without signing in", async () => {
    const t = await family();
    const [mail] = due(t, "2026-12-01").filter((m) => m.to === "dad@example.com");
    const token = /stop-reminders\/([\w-]+)/.exec(mail.text)![1];
    const stop = (tok: string) =>
      t.app.request("/api/stop-reminders", { method: "POST", headers: { Origin: "https://frankiesimms.com", "Content-Type": "application/json" }, body: JSON.stringify({ token: tok }) });
    expect((await stop("nope")).status).toBe(404);
    expect((await stop(token)).status).toBe(200);
    t.clock.now = at("2026-12-05");
    await t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title: "Wool socks" });
    expect(due(t, "2026-12-09").map((m) => m.to)).toEqual(["mum@example.com"]);
  });

  it("aren't sent to someone whose list others look after", async () => {
    const t = await family();
    const { json } = await t.frankie.call("POST", "/api/kept", { name: "Lily" });
    await t.frankie.call("PUT", `/api/lists/${json.listId}/viewers`, { userIds: [t.mum.id] });
    expect(due(t, "2026-12-01").some((m) => m.to.endsWith("invalid"))).toBe(false);
  });
});

describe("reminders follow each person's occasions", () => {
  it("go out before a birthday at any time of year", async () => {
    const t = setup(at("2027-03-01"));
    const frankie = t.person("Frankie");
    const mum = t.person("Mum");
    const { json } = await frankie.call("POST", "/api/lists", { title: "Wishlist" });
    await frankie.call("POST", `/api/lists/${json.id}/invite`, { email: "mum@example.com" });
    expect(due(t, "2027-03-01")).toEqual([]);
    await frankie.call("PATCH", `/api/lists/${json.id}`, { birthday: "04-02" });
    expect(due(t, "2027-03-01").map((m) => [m.to, m.subject])).toEqual([["frankie@example.com", "Your wishlist is empty"]]);
    const { json: view } = await frankie.call("POST", `/api/lists/${json.id}/items`, { title: "Kite" });
    await mum.call("POST", `/api/items/${view.items[0].id}/claim`);
    expect(due(t, "2027-03-20")).toEqual([]);
    const [mail] = due(t, "2027-03-23");
    expect(mail).toMatchObject({ to: "mum@example.com", subject: "1 gift you haven't bought yet" });
    expect(mail.text).toContain("- Kite, for Frankie (Birthday, April 2)");
  });
});

describe("the weekly email and per-list emails", () => {
  it("don't both cover the same list", async () => {
    const t = await family();
    await t.mum.call("PUT", `/api/lists/${t.listId}/buying`, { watching: true });
    await t.dad.call("PUT", `/api/lists/${t.listId}/buying`, { done: true });
    expect(due(t, "2026-12-01").filter((m) => m.subject.startsWith("New on"))).toEqual([]);
  });

  it("cover a list again once the occasion you were done buying for has passed", async () => {
    const t = await family();
    // Mum has a birthday coming up to be told about in January, and Dad is done buying until then.
    await t.frankie.call("PATCH", `/api/lists/${t.listId}`, { birthday: "01-20" });
    await t.dad.call("PUT", `/api/lists/${t.listId}/buying`, { done: true });
    t.clock.now = at("2026-12-20");
    await t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title: "Scarf" });
    expect(due(t, "2026-12-21").filter((m) => m.to === "dad@example.com")).toEqual([]);
    t.clock.now = at("2026-12-28");
    await t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title: "Kite" });
    expect(due(t, "2026-12-29").find((m) => m.to === "dad@example.com")?.text).toContain("- Kite");
  });
});

describe("wishes that were given", () => {
  it("don't count as something on the list", async () => {
    const t = await family();
    await t.frankie.call("PATCH", `/api/lists/${t.listId}`, { birthday: "01-20" });
    await t.mum.call("POST", `/api/items/${t.itemId}/claim`, { occasion: "christmas" });
    const empty = (ymd: string) => due(t, ymd).filter((m) => m.subject === "Your wishlist is empty");
    expect(empty("2026-12-24")).toEqual([]);
    // Home says 0 wishes from the 26th, and so does the reminder.
    t.clock.now = at("2026-12-28");
    expect((await t.frankie.call("GET", "/api/home")).json.mine[0].itemCount).toBe(0);
    expect(empty("2026-12-28").map((m) => m.to)).toEqual(["frankie@example.com"]);
  });

  it("aren't news to anyone", async () => {
    const t = await family();
    await t.frankie.call("PATCH", `/api/lists/${t.listId}`, { birthday: "01-20" });
    t.clock.now = at("2026-12-22");
    const { json } = await t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title: "Late scarf" });
    await t.mum.call("POST", `/api/items/${json.items.find((i: { title: string }) => i.title === "Late scarf").id}/claim`, { occasion: "christmas" });
    expect(due(t, "2026-12-28").filter((m) => m.subject.startsWith("New on"))).toEqual([]);
  });
});

describe("a draft put on the list later", () => {
  it("is new from the day others can see it", async () => {
    const t = await family();
    const { json } = await t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title: "Telescope", draft: true });
    const draft = json.items.find((i: { title: string }) => i.title === "Telescope");
    const news = (ymd: string) => due(t, ymd).filter((m) => m.to === "mum@example.com" && m.subject.startsWith("New on"));
    expect(news("2026-12-01")[0].text).not.toContain("Telescope");
    t.clock.now = at("2026-12-12");
    await t.frankie.call("PATCH", `/api/items/${draft.id}`, { title: "Telescope", draft: false });
    expect(news("2026-12-13")[0].text).toContain("- Telescope");
  });
});
