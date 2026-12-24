import { describe, expect, it } from "vitest";
import { PER_HOUR, clientOf, createLimiter } from "../src/limits.ts";
import { ORIGIN, setup } from "./helpers.ts";

/** An app on Fly, and requests to it from a given internet connection. */
function onFly(perHour: Partial<typeof PER_HOUR> = {}, fly = true) {
  const t = setup(undefined, { onFly: fly, perHour });
  const post = async (ip: string, path: string, body: unknown) => {
    const res = await t.app.request(path, { method: "POST", headers: { Origin: ORIGIN, "Content-Type": "application/json", "Fly-Client-IP": ip }, body: JSON.stringify(body) });
    return { status: res.status, json: await res.json(), cookie: res.headers.get("set-cookie")?.split(";")[0] };
  };
  const newest = () => t.mailer.sent.at(-1)!;
  const code = () => /(\d{6})$/.exec(newest().subject)![1];
  const link = () => /signin\/([\w-]+)/.exec(newest().text)![1];
  const register = (ip: string) => post(ip, "/oauth/register", { client_name: "Claude", redirect_uris: ["https://claude.ai/api/mcp/auth_callback"] });
  return { ...t, post, code, link, register };
}

const HOME = "203.0.113.7";
const ELSEWHERE = "198.51.100.20";

describe("signing in from one internet connection", () => {
  it("never refuses 15 relatives in the same house in the same hour, some of them mistyping", async () => {
    const t = onFly();
    const statuses: Record<string, number[]> = {};
    const note = (what: string, r: { status: number }) => (statuses[what] ??= []).push(r.status);
    for (let i = 0; i < 15; i++) {
      const email = `relative${i}@example.com`;
      const who = t.person(`Relative${i}`);
      // Their own address wrong, then right, and again when the email takes a while.
      note("asked", await t.post(HOME, "/api/auth/start", { email: `relative${i}@exmaple.com` }));
      note("asked", await t.post(HOME, "/api/auth/start", { email }));
      note("asked", await t.post(HOME, "/api/auth/start", { email }));
      const code = t.code();
      const wrong = code === "000000" ? "111111" : "000000";
      for (let n = 0; n < 4; n++) note("wrong code", await t.post(HOME, "/api/auth/verify", { email, code: wrong }));
      note("signed in", await t.post(HOME, "/api/auth/verify", { email, code }));
      // A password, for the tablet, and the link in a new email on the laptop.
      expect((await who.call("PUT", "/api/me/password", { password: "correct horse" })).status).toBe(200);
      for (let n = 0; n < 2; n++) note("wrong password", await t.post(HOME, "/api/auth/password", { email, password: "wrong horse" }));
      note("signed in", await t.post(HOME, "/api/auth/password", { email, password: "correct horse" }));
      note("asked", await t.post(HOME, "/api/auth/start", { email }));
      const link = [...t.mailer.sent].reverse().find((m) => m.kind === "sign-in")!;
      note("signed in", await t.post(HOME, "/api/auth/verify", { token: /signin\/([\w-]+)/.exec(link.text)![1] }));
      note("connected", await t.register(HOME));
      t.clock.now = new Date(t.clock.now.getTime() + 3 * 60_000);
    }
    expect(statuses).toEqual({
      asked: Array(60).fill(200),
      "wrong code": Array(60).fill(401),
      "signed in": Array(45).fill(200),
      "wrong password": Array(30).fill(401),
      connected: Array(15).fill(201),
    });
  }, 60_000);

  it("has room for 15 people who each use up every try their own account gets in an hour", () => {
    // 5 emails to an address an hour, 5 tries at a code, and 10 wrong passwords before that account waits.
    expect(PER_HOUR.emails).toBeGreaterThan(15 * 5);
    expect(PER_HOUR.codes).toBeGreaterThan(15 * 5 * 2);
    expect(PER_HOUR.passwords).toBeGreaterThan(15 * 10);
  });

  it("stops sign-in emails after a lot of them, for an hour, and only from that connection", async () => {
    const t = onFly({ emails: 4 });
    t.person("Mom");
    // Counted the same whether or not the address has an account, and every connection has its own count.
    for (const email of ["nobody@example.com", "mom@example.com", "nobody@example.com", "mom@example.com"]) expect((await t.post(HOME, "/api/auth/start", { email })).status).toBe(200);
    expect(t.mailer.sent).toHaveLength(2);
    for (const email of ["nobody@example.com", "mom@example.com"]) {
      expect(await t.post(HOME, "/api/auth/start", { email })).toMatchObject({
        status: 429,
        json: { error: "Too many sign-in emails were asked for from your internet connection. Wait an hour, then try again, or sign in with your password if you have one." },
      });
    }
    expect(t.mailer.sent).toHaveLength(2);
    expect((await t.post(ELSEWHERE, "/api/auth/start", { email: "mom@example.com" })).status).toBe(200);
    t.clock.now = new Date(t.clock.now.getTime() + 3600_000);
    expect((await t.post(HOME, "/api/auth/start", { email: "mom@example.com" })).status).toBe(200);
  });

  it("stops codes after a lot that aren't right, and the link in the email still works", async () => {
    const t = onFly({ codes: 3 });
    t.person("Mom");
    const email = "mom@example.com";
    // Right ones aren't counted.
    for (let i = 0; i < 4; i++) {
      await t.post(HOME, "/api/auth/start", { email });
      expect((await t.post(HOME, "/api/auth/verify", { email, code: t.code() })).status).toBe(200);
    }
    await t.post(HOME, "/api/auth/start", { email });
    for (let i = 0; i < 3; i++) expect((await t.post(HOME, "/api/auth/verify", { email: `nobody${i}@example.com`, code: "123456" })).status).toBe(401);
    const stopped = await t.post(HOME, "/api/auth/verify", { email, code: t.code() });
    expect(stopped.status).toBe(429);
    expect(stopped.json.error).toBe("Too many codes that weren't right came from your internet connection. Tap the link in the newest email from Wishy instead, or wait an hour, then try again.");
    expect((await t.post(HOME, "/api/auth/verify", { token: t.link() })).status).toBe(200);
  });

  it("stops passwords after a lot that aren't right, whoever's they are, and signing in by email still works", async () => {
    const t = onFly({ passwords: 3 });
    await t.person("Mom").call("PUT", "/api/me/password", { password: "correct horse" });
    const right = { email: "mom@example.com", password: "correct horse" };
    for (let i = 0; i < 4; i++) expect((await t.post(HOME, "/api/auth/password", right)).status).toBe(200);
    // All at once, so none is let through while the others are still being checked.
    const tries = await Promise.all([0, 1, 2, 3, 4].map((i) => t.post(HOME, "/api/auth/password", { email: `nobody${i}@example.com`, password: "a guess" })));
    expect(tries.map((r) => r.status).sort()).toEqual([401, 401, 401, 429, 429]);
    const stopped = await t.post(HOME, "/api/auth/password", right);
    expect(stopped.status).toBe(429);
    expect(stopped.json.error).toBe("Too many passwords that weren't right came from your internet connection. Get a sign-in link by email instead, or wait an hour, then try again.");
    expect((await t.post(ELSEWHERE, "/api/auth/password", right)).status).toBe(200);
    await t.post(HOME, "/api/auth/start", { email: right.email });
    expect((await t.post(HOME, "/api/auth/verify", { email: right.email, code: t.code() })).status).toBe(200);
  });

  it("stops apps registering after a lot of them, in the terms an app understands", async () => {
    const t = onFly({ apps: 2 });
    expect((await t.register(HOME)).status).toBe(201);
    expect((await t.register(HOME)).status).toBe(201);
    expect(await t.register(HOME)).toMatchObject({ status: 429, json: { error: "temporarily_unavailable" } });
    expect((await t.register(ELSEWHERE)).status).toBe(201);
  });
});

describe("telling internet connections apart", () => {
  it("believes Fly's header only on Fly", async () => {
    expect(clientOf(HOME, "172.16.0.2", true)).toBe(HOME);
    expect(clientOf(HOME, "192.168.1.5", false)).toBe("192.168.1.5");
    for (const odd of [undefined, "", "not an address", `${HOME}, ${ELSEWHERE}`]) expect(clientOf(odd, "172.16.0.2", true)).toBe("172.16.0.2");
    expect(clientOf(undefined, undefined, true)).toBe("unknown");
    // Anywhere else, a new value in the header on each request isn't a new count.
    const t = onFly({ apps: 2 }, false);
    const statuses = [];
    for (let i = 1; i <= 3; i++) statuses.push((await t.register(`203.0.113.${i}`)).status);
    expect(statuses).toEqual([201, 201, 429]);
  });

  it("counts the block of IPv6 addresses one home has as one", () => {
    const of = (ip: string) => clientOf(ip, undefined, true);
    const home = of("2001:db8:1:ab01::1");
    for (const same of ["2001:db8:1:ab01:ffff:1:2:3", "2001:DB8:1:abff::9", "2001:0db8:0001:ab00:0:0:0:0"]) expect(of(same)).toBe(home);
    for (const other of ["2001:db8:1:ac01::1", "2001:db8:2:ab01::1", "2001:db8::1", "::1"]) expect(of(other)).not.toBe(home);
    // An IPv4 address written as an IPv6 one is the IPv4 one.
    for (const same of [`::ffff:${HOME}`, "::ffff:cb00:7107"]) expect(of(same)).toBe(HOME);
    expect(of("fe80::1%eth0")).toBe(of("fe80::2"));
  });

  it("forgets the oldest once it's counting for a lot of them, so it can't keep growing", () => {
    const clock = { now: new Date(2026, 11, 24, 12) };
    const limiter = createLimiter(1, () => clock.now, 3);
    for (const who of ["a", "b", "c"]) expect(limiter.take(who)).toBe(true);
    expect(limiter.take("a")).toBe(false);
    expect(limiter.take("d")).toBe(true);
    expect(limiter.take("b")).toBe(false);
    expect(limiter.take("a")).toBe(true);
    clock.now = new Date(clock.now.getTime() + 3600_000);
    for (const who of ["a", "b", "c", "d"]) expect(limiter.take(who)).toBe(true);
  });
});
