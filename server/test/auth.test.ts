import { scryptSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import { CALLBACK, ORIGIN, VERIFIER, connectClaude, mcpRequest, setup, token as oauthToken } from "./helpers.ts";
import { MAX_EMAILS_PER_DAY, checkPassword, createSession, issueLoginToken, normalizeEmail, setPassword, sweepSignIns } from "../src/auth.ts";

const post = (app: ReturnType<typeof setup>["app"], path: string, body: unknown, origin = ORIGIN) =>
  app.request(path, { method: "POST", headers: { Origin: origin, "Content-Type": "application/json" }, body: JSON.stringify(body) });

const lastLink = (sent: { text: string }[]) => /#\/signin\/([\w-]+)/.exec(sent.at(-1)!.text)![1];
const lastCode = (sent: { subject: string }[]) => /(\d{6})$/.exec(sent.at(-1)!.subject)![1];

describe("signing in", () => {
  it("lets an admin email in, by link, and the link works once", async () => {
    const { app, mailer } = setup();
    expect((await post(app, "/api/auth/start", { email: "Admin@Example.com " })).status).toBe(200);
    expect(mailer.sent[0].to).toBe("admin@example.com");
    const token = lastLink(mailer.sent);
    const res = await post(app, "/api/auth/verify", { token });
    expect(res.status).toBe(200);
    const cookie = res.headers.get("set-cookie")!;
    expect(cookie).toMatch(/wishy_session=.+HttpOnly.+Secure.+SameSite=Lax/);
    const me = await app.request("/api/me", { headers: { Cookie: cookie.split(";")[0] } });
    expect(await me.json()).toMatchObject({ email: "admin@example.com", named: false });
    expect((await post(app, "/api/auth/verify", { token })).status).toBe(401);
  });

  it("sends the link on to the Connect page when signing in to connect Claude, and nowhere else", async () => {
    const { app, mailer } = setup();
    await post(app, "/api/auth/start", { email: "admin@example.com", next: "connect?client_id=abc&state=x%20y" });
    expect(mailer.sent.at(-1)!.text).toMatch(/#\/signin\/[\w-]+\/connect\?client_id=abc&state=x%20y/);
    for (const next of ["list/abc", "connect?a=<b>", "https://evil.example.com"]) {
      await post(app, "/api/auth/start", { email: "admin@example.com", next });
      expect(mailer.sent.at(-1)!.text).not.toContain(next);
      expect(mailer.sent.at(-1)!.text).toMatch(/#\/signin\/[\w-]+(\s|$)/);
    }
  });

  it("lets someone in by the code instead, with a few tries", async () => {
    const { app, mailer } = setup();
    await post(app, "/api/auth/start", { email: "admin@example.com" });
    const code = lastCode(mailer.sent);
    const wrong = code === "000000" ? "111111" : "000000";
    expect((await post(app, "/api/auth/verify", { email: "admin@example.com", code: wrong })).status).toBe(401);
    expect((await post(app, "/api/auth/verify", { email: "admin@example.com", code })).status).toBe(200);
  });

  it("locks a code after five wrong tries", async () => {
    const { app, mailer } = setup();
    await post(app, "/api/auth/start", { email: "admin@example.com" });
    const code = lastCode(mailer.sent);
    const wrong = code === "000000" ? "111111" : "000000";
    for (let i = 0; i < 5; i++) await post(app, "/api/auth/verify", { email: "admin@example.com", code: wrong });
    expect((await post(app, "/api/auth/verify", { email: "admin@example.com", code })).status).toBe(401);
  });

  it("expires a link after 15 minutes", async () => {
    const { app, mailer, clock } = setup();
    await post(app, "/api/auth/start", { email: "admin@example.com" });
    clock.now = new Date(clock.now.getTime() + 16 * 60_000);
    expect((await post(app, "/api/auth/verify", { token: lastLink(mailer.sent) })).status).toBe(401);
  });

  it("sends nothing to an address without an account, and says the same as for one with", async () => {
    const { app, mailer } = setup();
    const res = await post(app, "/api/auth/start", { email: "someone@example.com" });
    expect(res.status).toBe(200);
    expect(mailer.sent).toEqual([]);
  });

  it("refuses a change that didn't come from the web app", async () => {
    const { app } = setup();
    expect((await post(app, "/api/auth/start", { email: "admin@example.com" }, "https://evil.frankiesimms.com")).status).toBe(403);
  });

  it("lets an invited person in through the invite's link, straight to the list", async () => {
    const t = setup();
    const frankie = t.person("Frankie");
    const { json } = await frankie.call("POST", "/api/lists", { title: "Christmas" });
    const { json: shared } = await frankie.call("POST", `/api/lists/${json.id}/invite`, { email: "nan@example.com", name: "Nana" });
    expect(shared.people[0].name).toBe("Nana");
    const invite = t.mailer.sent.at(-1)!;
    expect(invite.subject).toBe("Frankie shared a wishlist with you");
    expect(invite.text).toContain(`/${json.id}`);
    // Seven days later the invite still works.
    t.clock.now = new Date(t.clock.now.getTime() + 6 * 86400_000);
    const res = await post(t.app, "/api/auth/verify", { token: lastLink(t.mailer.sent) });
    expect(res.status).toBe(200);
    // The name Frankie typed is only a suggestion: Nana is asked, starting from it.
    const me = await t.app.request("/api/me", { headers: { Cookie: res.headers.get("set-cookie")!.split(";")[0] } });
    expect(await me.json()).toMatchObject({ name: "Nana", named: false, suggestedName: "Nana" });
  });
});

describe("an email address", () => {
  it("is refused when it's too long, however long, without holding anyone up", () => {
    const long = `a@${".".repeat(80_000)}@`;
    const start = performance.now();
    expect(() => normalizeEmail(long)).toThrow("That email address doesn't look right");
    expect(performance.now() - start).toBeLessThan(500);
    const at200 = `${"a".repeat(188)}@example.com`;
    expect(normalizeEmail(at200)).toBe(at200);
    expect(() => normalizeEmail(`a${at200}`)).toThrow("That email address doesn't look right");
  });
});

describe("the limit on sign-in emails", () => {
  it("answers the same for an address that has had too many, so it doesn't say who has an account", async () => {
    const { app, mailer } = setup();
    for (let i = 0; i < 8; i++) expect((await post(app, "/api/auth/start", { email: "admin@example.com" })).status).toBe(200);
    expect(mailer.sent).toHaveLength(5);
  });

  it("sends one address no more than a day's worth, however they're spread out, and answers the same", async () => {
    const t = setup();
    // Every quarter of an hour for a day and a half, with the hourly sweep running too.
    const sentAt: number[] = [];
    const start = t.clock.now.getTime();
    for (let i = 0; i < 36 * 4; i++) {
      t.clock.now = new Date(start + i * 15 * 60_000);
      if (i % 4 === 0) sweepSignIns(t.db, t.clock.now);
      const before = t.mailer.sent.length;
      expect((await post(t.app, "/api/auth/start", { email: "admin@example.com" })).status).toBe(200);
      if (t.mailer.sent.length > before) sentAt.push(i / 4);
    }
    expect(sentAt.filter((h) => h < 24)).toHaveLength(MAX_EMAILS_PER_DAY);
    // A day after the first ones, there's room again.
    expect(sentAt.filter((h) => h >= 24).length).toBeGreaterThan(5);
    for (const from of sentAt) expect(sentAt.filter((h) => h >= from && h < from + 24).length).toBeLessThanOrEqual(MAX_EMAILS_PER_DAY);
  });

  it("isn't used up by invites from someone else", async () => {
    const t = setup();
    const frankie = t.person("Frankie");
    t.person("Dad");
    const list = (await frankie.call("POST", "/api/lists", { title: "Christmas 2026" })).json.id as string;
    const statuses = [];
    for (let i = 0; i < 7; i++) statuses.push((await frankie.call("POST", `/api/lists/${list}/invite`, { email: "dad@example.com" })).status);
    // The sender is told to wait; Dad can still ask for his own sign-in email.
    expect(statuses.slice(0, 5)).toEqual([200, 200, 200, 200, 200]);
    expect(statuses[6]).toBe(429);
    const before = t.mailer.sent.length;
    expect((await post(t.app, "/api/auth/start", { email: "dad@example.com" })).status).toBe(200);
    expect(t.mailer.sent).toHaveLength(before + 1);
  });
});

describe("passwords", () => {
  const put = (app: ReturnType<typeof setup>["app"], cookie: string, password: unknown) =>
    app.request("/api/me/password", { method: "PUT", headers: { Cookie: cookie, Origin: ORIGIN, "Content-Type": "application/json" }, body: JSON.stringify({ password }) });

  it("signs in with a password once one is set, and not before", async () => {
    const { app, person } = setup();
    const mom = person("Mom");
    expect((await post(app, "/api/auth/password", { email: "mom@example.com", password: "correct horse" })).status).toBe(401);
    expect((await put(app, mom.cookie, "short")).status).toBe(400);
    expect((await put(app, mom.cookie, "correct horse")).status).toBe(200);
    const res = await post(app, "/api/auth/password", { email: " Mom@Example.com", password: "correct horse" });
    expect(res.status).toBe(200);
    const me = await app.request("/api/me", { headers: { Cookie: res.headers.get("set-cookie")!.split(";")[0] } });
    expect(await me.json()).toMatchObject({ email: "mom@example.com", hasPassword: true });
    expect((await post(app, "/api/auth/password", { email: "mom@example.com", password: "wrong horse!" })).status).toBe(401);
  });

  it("answers the same for an unknown email and a wrong password, and needs a signed-in person to set one", async () => {
    const { app, person } = setup();
    const mom = person("Mom");
    await put(app, mom.cookie, "correct horse");
    const wrong = await post(app, "/api/auth/password", { email: "mom@example.com", password: "nope nope nope" });
    const unknown = await post(app, "/api/auth/password", { email: "who@example.com", password: "nope nope nope" });
    expect(await unknown.json()).toEqual(await wrong.json());
    expect((await put(app, "wishy_session=x", "correct horse")).status).toBe(401);
  });

  it("stops accepting a password for 15 minutes after 10 wrong tries, even the right one, and the email link still works", async () => {
    const { app, person, clock, mailer } = setup();
    const mom = person("Mom");
    await put(app, mom.cookie, "correct horse");
    const before = mailer.sent.length;
    for (let i = 0; i < 10; i++) await post(app, "/api/auth/password", { email: "mom@example.com", password: `wrong ${i} wrong` });
    expect((await post(app, "/api/auth/password", { email: "mom@example.com", password: "correct horse" })).status).toBe(401);
    expect((await post(app, "/api/auth/start", { email: "mom@example.com" })).status).toBe(200);
    expect(mailer.sent).toHaveLength(before + 1);
    clock.now = new Date(clock.now.getTime() + 16 * 60_000);
    expect((await post(app, "/api/auth/password", { email: "mom@example.com", password: "correct horse" })).status).toBe(200);
  });
});

describe("checking passwords", () => {
  it("still accepts one saved before hashing moved off the main thread", async () => {
    const t = setup();
    t.person("Mom");
    const salt = Buffer.from("0123456789abcdef");
    const stored = `scrypt$${salt.toString("base64url")}$${scryptSync("caf\u00e9 au lait", salt, 32).toString("base64url")}`;
    t.db.prepare("UPDATE users SET password_hash = ? WHERE email = 'mom@example.com'").run(stored);
    // The same letters, typed on a device that writes the accent apart.
    expect((await post(t.app, "/api/auth/password", { email: "mom@example.com", password: "cafe\u0301 au lait" })).status).toBe(200);
    expect((await post(t.app, "/api/auth/password", { email: "mom@example.com", password: "cafe au lait" })).status).toBe(401);
  });

  it("lets the server do other things meanwhile", async () => {
    const t = setup();
    const order: string[] = [];
    const checking = Promise.resolve(checkPassword(t.db, "nobody@example.com", "a guess", t.clock.now)).then(() => order.push("password checked"));
    setImmediate(() => order.push("something else"));
    await checking;
    expect(order).toEqual(["something else", "password checked"]);
  });

  it("counts every wrong one, even when they all come at once", async () => {
    const t = setup();
    const mom = t.person("Mom");
    await mom.call("PUT", "/api/me/password", { password: "correct horse" });
    const tries = await Promise.all(Array.from({ length: 12 }, () => post(t.app, "/api/auth/password", { email: "mom@example.com", password: "wrong horse" })));
    expect(tries.map((r) => r.status)).toEqual(Array(12).fill(401));
    // The tenth was the last for a quarter of an hour.
    expect((await post(t.app, "/api/auth/password", { email: "mom@example.com", password: "correct horse" })).status).toBe(401);
    t.clock.now = new Date(t.clock.now.getTime() + 16 * 60_000);
    expect((await post(t.app, "/api/auth/password", { email: "mom@example.com", password: "correct horse" })).status).toBe(200);
  });

  it("doesn't accept the old one while it's being changed", async () => {
    const t = setup();
    const mom = t.person("Mom");
    await mom.call("PUT", "/api/me/password", { password: "correct horse" });
    const here = createSession(t.db, mom.id, t.clock.now);
    const [, signedIn] = await Promise.all([setPassword(t.db, mom.id, "battery staple", here), checkPassword(t.db, "mom@example.com", "correct horse", t.clock.now)]);
    expect(signedIn).toBeNull();
    expect(await checkPassword(t.db, "mom@example.com", "battery staple", t.clock.now)).toBe(mom.id);
  });

  it("changes it once when two devices change it at the same moment, and signs the other one out", async () => {
    const t = setup();
    const mom = t.person("Mom");
    const other = `wishy_session=${createSession(t.db, mom.id, t.clock.now)}`;
    const put = (cookie: string, password: string) => t.app.request("/api/me/password", { method: "PUT", headers: { Cookie: cookie, Origin: ORIGIN, "Content-Type": "application/json" }, body: JSON.stringify({ password }) });
    const [first, second] = await Promise.all([put(mom.cookie, "correct horse"), put(other, "battery staple")]);
    expect([first.status, second.status].sort()).toEqual([200, 401]);
    const [kept, out, password] = first.status === 200 ? [mom.cookie, other, "correct horse"] : [other, mom.cookie, "battery staple"];
    expect((await t.app.request("/api/me", { headers: { Cookie: kept } })).status).toBe(200);
    expect((await t.app.request("/api/me", { headers: { Cookie: out } })).status).toBe(401);
    expect(await checkPassword(t.db, "mom@example.com", password, t.clock.now)).toBe(mom.id);
  });
});

describe("the sweep of old sign-ins", () => {
  it("clears sessions, links and codes that have run out, and nothing that still works", async () => {
    const t = setup();
    const mom = t.person("Mom");
    const dad = t.person("Dad");
    const day = 86400_000;
    const start = t.clock.now.getTime();
    const invite = issueLoginToken(t.db, dad.id, t.clock.now, 7 * day, mom.id);
    issueLoginToken(t.db, dad.id, t.clock.now, 15 * 60_000);
    const rows = () => ["sessions", "login_tokens"].map((table) => (t.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n);
    const sweepAt = (days: number) => {
      t.clock.now = new Date(start + days * day);
      sweepSignIns(t.db, t.clock.now);
      return rows();
    };
    expect(rows()).toEqual([2, 2]);
    // A code stops working in minutes, and is kept a day longer to count how many were sent.
    expect(sweepAt(0.5)).toEqual([2, 2]);
    expect(sweepAt(2)).toEqual([2, 1]);
    expect(sweepAt(6.9)).toEqual([2, 1]);
    expect((await post(t.app, "/api/auth/verify", { token: invite.token })).status).toBe(200);
    expect(sweepAt(9)).toEqual([3, 0]);
    expect(sweepAt(179)).toEqual([3, 0]);
    expect((await mom.call("GET", "/api/me")).status).toBe(200);
    // The two from the start, 180 days on. The one from the invite has a week left.
    expect(sweepAt(181)).toEqual([1, 0]);
  });
});

describe("setting or changing a password", () => {
  /** Mom, signed in on two devices with Claude connected, and Dad, signed in on his own. */
  async function signedInTwice() {
    const t = setup();
    const mom = t.person("Mom");
    const dad = t.person("Dad");
    await post(t.app, "/api/auth/start", { email: "mom@example.com" });
    const signedIn = await post(t.app, "/api/auth/verify", { token: lastLink(t.mailer.sent) });
    const other = signedIn.headers.get("set-cookie")!.split(";")[0];
    const claude = await connectClaude(t, mom);
    const works = async (cookie: string) => (await t.app.request("/api/me", { headers: { Cookie: cookie } })).status;
    return { ...t, mom, dad, other, claude, works };
  }

  it("signs the person out everywhere but where they did it, each time", async () => {
    const t = await signedInTwice();
    expect(await t.works(t.other)).toBe(200);
    // One that's refused changes nothing.
    expect((await t.mom.call("PUT", "/api/me/password", { password: "short" })).status).toBe(400);
    expect(await t.works(t.other)).toBe(200);
    expect((await t.mom.call("PUT", "/api/me/password", { password: "correct horse" })).status).toBe(200);
    expect(await t.works(t.other)).toBe(401);
    expect(await t.works(t.mom.cookie)).toBe(200);
    // Changing it later does the same, and nobody else is signed out.
    const again = await post(t.app, "/api/auth/password", { email: "mom@example.com", password: "correct horse" });
    const cookie = again.headers.get("set-cookie")!.split(";")[0];
    expect((await t.mom.call("PUT", "/api/me/password", { password: "battery staple" })).status).toBe(200);
    expect(await t.works(cookie)).toBe(401);
    expect(await t.works(t.mom.cookie)).toBe(200);
    expect(await t.works(t.dad.cookie)).toBe(200);
  });

  it("disconnects the apps they connected, and one still connecting, but nobody else's", async () => {
    const t = await signedInTwice();
    const dads = await connectClaude(t, t.dad);
    const { json: allowed } = await t.mom.call("POST", "/api/oauth/answer", { query: t.claude.query, allow: true });
    const code = new URL(allowed.redirect).searchParams.get("code")!;
    expect((await mcpRequest(t, t.claude.tokens.access_token as string, "tools/list")).status).toBe(200);
    await t.mom.call("PUT", "/api/me/password", { password: "correct horse" });
    expect((await mcpRequest(t, t.claude.tokens.access_token as string, "tools/list")).status).toBe(401);
    expect((await oauthToken(t, { grant_type: "refresh_token", refresh_token: t.claude.tokens.refresh_token as string })).status).toBe(400);
    expect((await oauthToken(t, { grant_type: "authorization_code", code, code_verifier: VERIFIER, client_id: t.claude.clientId, redirect_uri: CALLBACK })).json).toMatchObject({ error: "invalid_grant" });
    expect((await t.mom.call("GET", "/api/connections")).json).toEqual([]);
    expect((await mcpRequest(t, dads.tokens.access_token as string, "tools/list")).status).toBe(200);
  });

  it("emails them that it was set, then that it was changed, and says what to do if it wasn't them", async () => {
    const t = setup();
    const mom = t.person("Mom");
    await mom.call("PUT", "/api/me/password", { password: "short" });
    expect(t.mailer.sent).toEqual([]);
    await mom.call("PUT", "/api/me/password", { password: "correct horse" });
    await mom.call("PUT", "/api/me/password", { password: "battery staple" });
    expect(t.mailer.sent.map((e) => [e.to, e.subject])).toEqual([
      ["mom@example.com", "Your Wishy password was set"],
      ["mom@example.com", "Your Wishy password was changed"],
    ]);
    expect(t.mailer.sent[0].text).toContain("If it wasn't you");
    expect(JSON.stringify(t.mailer.sent)).not.toMatch(/correct horse|battery staple/);
  });
});

describe("a code and an invite at once", () => {
  it("still takes the code when someone invites the person after it was sent", async () => {
    const t = setup();
    const frankie = t.person("Frankie");
    t.person("Mum");
    const { json } = await frankie.call("POST", "/api/lists", { title: "Christmas 2026" });
    await post(t.app, "/api/auth/start", { email: "mum@example.com" });
    const code = lastCode(t.mailer.sent);
    t.clock.now = new Date(t.clock.now.getTime() + 1000);
    await frankie.call("POST", `/api/lists/${json.id}/invite`, { email: "mum@example.com" });
    expect((await post(t.app, "/api/auth/verify", { email: "mum@example.com", code })).status).toBe(200);
  });
});
