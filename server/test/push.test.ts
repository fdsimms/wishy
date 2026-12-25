import { describe, expect, it } from "vitest";
import { createECDH, randomBytes } from "node:crypto";
import { generateVAPIDKeys } from "web-push";
import { notify, type Push, type PushSender, WebPushSender } from "../src/push.ts";
import { sendNewItemNotices } from "../src/watching.ts";
import { LogMailer } from "../src/mail.ts";
import { createApp } from "../src/app.ts";
import { API, ORIGIN, WEB, connectClaude, family } from "./helpers.ts";

// Notifications on a phone go to the people the emails already go to, and never to a list's owner.

function fakeSender() {
  const sent: { endpoint: string; push: Push }[] = [];
  const gone = new Set<string>();
  const sender: PushSender = {
    publicKey: "key",
    async send(sub, push) {
      if (gone.has(sub.endpoint)) return false;
      sent.push({ endpoint: sub.endpoint, push });
      return true;
    },
  };
  return { sender, sent, gone };
}

/** The family app again, with the fake sender and a device registered for each person. */
async function withPush() {
  const t = await family();
  const f = fakeSender();
  const app = createApp(t.db, new LogMailer(false), {
    webUrl: WEB,
    apiUrl: API,
    adminEmails: new Set(),
    tz: "America/New_York",
    secureCookies: true,
    now: () => t.clock.now,
    push: f.sender,
  });
  const as = (p: { cookie: string }) => async (method: string, path: string, body?: unknown) => {
    const res = await app.request(path, { method, headers: { Cookie: p.cookie, Origin: ORIGIN, "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, json: await res.json() };
  };
  const call = { frankie: as(t.frankie), mum: as(t.mum), dad: as(t.dad), stranger: as(t.stranger) };
  for (const [name, c] of Object.entries(call)) await c("POST", "/api/push/subscribe", { endpoint: `https://push.example.com/${name}`, keys: { p256dh: "p", auth: "a" } });
  return { ...t, ...f, call, app };
}

describe("notifications", () => {
  it("are off, and say so, when the server has no keys", async () => {
    const t = await family();
    expect((await t.mum.call("GET", "/api/push/key")).json).toEqual({ publicKey: null });
  });

  it("refuse a subscription that isn't an https address with keys", async () => {
    const t = await withPush();
    expect((await t.call.mum("POST", "/api/push/subscribe", { endpoint: "http://x.example.com", keys: { p256dh: "p", auth: "a" } })).status).toBe(400);
    expect((await t.call.mum("POST", "/api/push/subscribe", { endpoint: "https://x.example.com" })).status).toBe(400);
  });

  it("can go through any browser's service, but not to a private address or an unusual port", async () => {
    const t = await withPush();
    const subscribe = async (endpoint: string) => (await t.call.mum("POST", "/api/push/subscribe", { endpoint, keys: { p256dh: "p", auth: "a" } })).status;
    for (const ok of [
      "https://web.push.apple.com/QAbc",
      "https://fcm.googleapis.com/fcm/send/abc:def",
      "https://updates.push.services.mozilla.com/wpush/v2/abc",
      "https://wns2-bl2p.notify.windows.com/w/?token=abc",
      "https://push.a-small-browser.example/abc",
    ])
      expect(await subscribe(ok), ok).toBe(200);
    for (const no of ["https://127.0.0.1/x", "https://2130706433/x", "https://10.0.0.4/x", "https://[::1]/x", "https://[fdaa::3]/x", "https://[::ffff:127.0.0.1]/x", "https://push.example.com:8080/x", "https://", "ftp://push.example.com/x"])
      expect(await subscribe(no), no).toBe(400);
  });

  it("are never sent to a name with a private address, or to one saved before that was checked", async () => {
    const vapid = generateVAPIDKeys();
    const sender = new WebPushSender(vapid.publicKey, vapid.privateKey, "mailto:wishy@example.com");
    const device = createECDH("prime256v1");
    const keys = { p256dh: device.generateKeys("base64url"), auth: randomBytes(16).toString("base64url") };
    const push = { title: "Hello", body: "Hello", url: WEB };
    // Refused while the name is looked up, so nothing connects.
    await expect(sender.send({ endpoint: "https://localhost/x", ...keys }, push)).rejects.toMatchObject({ code: "EPRIVATE" });
    // There's no name to look up in these. The device is dropped.
    expect(await sender.send({ endpoint: "https://127.0.0.1/x", ...keys }, push)).toBe(false);
    expect(await sender.send({ endpoint: "https://localhost:8443/x", ...keys }, push)).toBe(false);
  });

  it("go to the other gifters on a new comment, never to the commenter or the list's owner", async () => {
    const t = await withPush();
    await t.call.mum("POST", `/api/items/${t.itemId}/claim`);
    await t.call.dad("PUT", `/api/lists/${t.listId}/buying`, { watching: true });
    await t.call.mum("POST", `/api/lists/${t.listId}/comments`, { body: "Split the bike?" });
    await new Promise((r) => setTimeout(r, 30));
    const to = t.sent.map((s) => s.endpoint);
    expect(to).toEqual(["https://push.example.com/dad"]);
    expect(to).not.toContain("https://push.example.com/frankie");
    expect(to).not.toContain("https://push.example.com/mum");
    expect(to).not.toContain("https://push.example.com/stranger");
    for (const s of t.sent) expect(JSON.stringify(s.push)).not.toContain("bike");
  });

  it("go to someone who was done buying for an occasion that has passed", async () => {
    const t = await withPush();
    await t.call.dad("PUT", `/api/lists/${t.listId}/buying`, { watching: true, done: true });
    await t.call.mum("POST", `/api/lists/${t.listId}/comments`, { body: "Hello" });
    await new Promise((r) => setTimeout(r, 30));
    expect(t.sent).toEqual([]);
    t.clock.now = new Date("2027-01-10T17:00:00Z");
    await t.call.mum("POST", `/api/lists/${t.listId}/comments`, { body: "Hello again" });
    await new Promise((r) => setTimeout(r, 30));
    expect(t.sent.map((s) => s.endpoint)).toEqual(["https://push.example.com/dad"]);
  });

  it("go out for a comment posted through Claude too", async () => {
    const t = await withPush();
    await t.call.dad("PUT", `/api/lists/${t.listId}/buying`, { watching: true });
    const claude = await connectClaude({ ...t, app: t.app }, { ...t.mum, call: t.call.mum });
    await claude.tool("add_comment", { list_id: t.listId, text: "Split the bike?" });
    await new Promise((r) => setTimeout(r, 30));
    expect(t.sent.map((s) => s.endpoint)).toEqual(["https://push.example.com/dad"]);
  });

  it("tell a watcher about new things on a list, and not the owner", async () => {
    const t = await withPush();
    // The list's first wish was added before mum started watching, so it isn't news to her.
    t.clock.now = new Date(t.clock.now.getTime() + 60_000);
    await t.call.mum("PUT", `/api/lists/${t.listId}/buying`, { watching: true });
    t.clock.now = new Date(t.clock.now.getTime() + 60_000);
    await t.call.frankie("POST", `/api/lists/${t.listId}/items`, { title: "Wool socks" });
    t.clock.now = new Date(t.clock.now.getTime() + 11 * 60_000);
    await sendNewItemNotices(t.db, new LogMailer(false), { now: t.clock.now, tz: "America/New_York", webUrl: WEB, push: t.sender });
    expect(t.sent.map((s) => s.endpoint)).toEqual(["https://push.example.com/mum"]);
    expect(t.sent[0].push).toMatchObject({ title: "New on Frankie's list", body: "Wool socks", url: `${WEB}#/list/${t.listId}` });
  });

  it("drop a device the browser has forgotten", async () => {
    const t = await withPush();
    t.gone.add("https://push.example.com/mum");
    await notify(t.db, t.sender, t.mum.id, { title: "x", body: "y", url: WEB });
    expect(t.db.prepare("SELECT COUNT(*) AS n FROM push_subscriptions WHERE user_id = ?").get(t.mum.id)).toEqual({ n: 0 });
  });

  it("stop for a device when it's turned off, and go to whoever signed in on it last", async () => {
    const t = await withPush();
    await t.call.mum("POST", "/api/push/unsubscribe", { endpoint: "https://push.example.com/mum" });
    await notify(t.db, t.sender, t.mum.id, { title: "x", body: "y", url: WEB });
    expect(t.sent).toEqual([]);
    await t.call.dad("POST", "/api/push/subscribe", { endpoint: "https://push.example.com/frankie", keys: { p256dh: "p", auth: "a" } });
    await notify(t.db, t.sender, t.dad.id, { title: "x", body: "y", url: WEB });
    expect(t.sent.map((s) => s.endpoint).sort()).toEqual(["https://push.example.com/dad", "https://push.example.com/frankie"]);
    t.sent.length = 0;
    await notify(t.db, t.sender, t.frankie.id, { title: "x", body: "y", url: WEB });
    expect(t.sent).toEqual([]);
  });
});
