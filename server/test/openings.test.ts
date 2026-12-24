import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.ts";
import { loadCodesKey, seal, unseal } from "../src/codes.ts";
import { LogMailer } from "../src/mail.ts";
import { tellNewlyArrived } from "../src/openings.ts";
import { NoPush, type Push } from "../src/push.ts";
import { amountCents, cleanAmount, insideTitle } from "../../shared/openings.ts";
import { API, ORIGIN, WEB, connectClaude, family } from "./helpers.ts";

// Something to open in Wishy (server/src/openings.ts). Frankie is the one it's for. Mum wraps it, and Dad is another
// person buying for Frankie. The code has to reach Frankie, on the day, and nobody and nothing else ever.

const CARD = { kind: "card", what: "Garden Barn", amount: "50", code: "GRDN 4471 0926 8813", note: "For the tulip bulbs" };
const CODE = "GRDN 4471";
/** Nothing Frankie is sent before opening it can have any of these in it. */
const INSIDE = ["Garden Barn", "GRDN", "tulip", "$50", "5000"];
const CHRISTMAS_MORNING = new Date("2026-12-25T15:00:00Z");
const NOT_THERE = { status: 404, json: { error: "That gift isn't there anymore." } };

/** Christmas is on `family`'s list, so it's what a gift is for unless it says something else. */
async function wrapped(inside: object = CARD) {
  const t = await family();
  const { status, json } = await t.mum.call("POST", `/api/lists/${t.listId}/wrapped`, { ...inside, occasion: "christmas" });
  expect(json.error).toBeUndefined();
  expect(status).toBe(200);
  const gift = json.myGifts[0];
  return { ...t, gift, claimId: gift.claimId as string };
}

const listOf = async (who: { call: (m: string, p: string) => Promise<{ json: any }> }, listId: string) => (await who.call("GET", `/api/lists/${listId}`)).json;

describe("wrapping something to open", () => {
  it("is a gift of the giver's like any other, wrapped, for the day itself", async () => {
    const t = await wrapped();
    expect(t.gift).toMatchObject({ title: "$50 Garden Barn gift card", listPriceCents: 5000, status: "bought", stage: "wrapped", offList: true, forName: "Christmas", revealOn: "2026-12-25", opening: { mine: true, openedOn: null, remindedOn: null } });
    // Not even its own giver's screens carry what's inside: it's asked for when they want to change it.
    for (const path of [`/api/lists/${t.listId}`, "/api/shopping", "/api/home"]) expect(JSON.stringify((await t.mum.call("GET", path)).json)).not.toContain("GRDN");
  });

  it("shows the others buying for them that a gift card is taken care of, and never what's in it", async () => {
    const t = await wrapped();
    const seen = await listOf(t.dad, t.listId);
    expect(seen.offList[0].title).toBe("$50 Garden Barn gift card");
    expect(JSON.stringify(seen)).not.toMatch(/GRDN|tulip|opening/);
    expect(await t.dad.call("POST", `/api/claims/${t.claimId}/open`)).toEqual(NOT_THERE);
    expect(await t.dad.call("POST", `/api/claims/${t.claimId}/inside`)).toEqual(NOT_THERE);
    // Splitting the cost doesn't show it either, or let them change it.
    await t.dad.call("POST", `/api/claims/${t.claimId}/join`);
    expect(await t.dad.call("POST", `/api/claims/${t.claimId}/inside`)).toEqual(NOT_THERE);
    expect((await t.dad.call("PUT", `/api/claims/${t.claimId}/inside`, CARD)).status).toBe(403);
    expect(JSON.stringify([await listOf(t.dad, t.listId), (await t.dad.call("GET", "/api/shopping")).json])).not.toMatch(/GRDN|tulip/);
  });

  it("can hold a link or just a note", async () => {
    const link = await wrapped({ kind: "link", what: "An audiobook", link: "https://audiobooks.example/redeem?utm_source=x&key=8813", note: "" });
    expect(link.gift).toMatchObject({ title: "An audiobook", listPriceCents: null });
    // The link is kept exactly as it was: its tracking could be what redeems it.
    expect((await link.mum.call("POST", `/api/claims/${link.claimId}/inside`)).json.inside).toEqual({ kind: "link", what: "An audiobook", amount: "", code: "", link: "https://audiobooks.example/redeem?utm_source=x&key=8813", note: "" });
    const note = await wrapped({ kind: "note", what: "A weekend of babysitting", code: "dropped" });
    expect(note.gift.title).toBe("A weekend of babysitting");
    expect((await note.mum.call("POST", `/api/claims/${note.claimId}/inside`)).json.inside.code).toBe("");
  });

  it("says what's missing", async () => {
    const t = await family();
    const add = async (body: object) => (await t.mum.call("POST", `/api/lists/${t.listId}/wrapped`, { occasion: "christmas", ...body })).json.error;
    expect(await add({ ...CARD, what: " " })).toBe("The store can't be empty.");
    expect(await add({ ...CARD, code: "" })).toBe("The code can't be empty.");
    expect(await add({ kind: "link", what: "An audiobook", link: "audiobooks" })).toBe("That isn't a link. It should start with https://");
    expect(await add({ kind: "link", what: "An audiobook", link: "javascript:alert(1)" })).toBe("That isn't a link. It should start with https://");
    expect(await add({ ...CARD, kind: "parcel" })).toMatch(/Something went wrong/);
    expect((await listOf(t.mum, t.listId)).myGifts).toEqual([]);
  });

  it("is only for someone else, from someone who sees their list", async () => {
    const t = await family();
    const as = (who: typeof t.mum) => who.call("POST", `/api/lists/${t.listId}/wrapped`, { ...CARD, occasion: "christmas" });
    expect((await as(t.frankie)).status).toBe(403);
    expect((await as(t.stranger)).status).toBe(404);
    expect((await listOf(t.frankie, t.listId)).canWrap).toBeUndefined();
    expect((await listOf(t.mum, t.listId)).canWrap).toBe(true);
  });

  it("isn't for someone whose list is looked after for them, who couldn't open it", async () => {
    const t = await family();
    await t.mum.call("POST", "/api/kept", { name: "Leo" });
    const leo = (await t.mum.call("GET", "/api/home")).json.shared.find((l: any) => l.owner.name === "Leo");
    expect((await listOf(t.mum, leo.id)).canWrap).toBeUndefined();
    const { status, json } = await t.mum.call("POST", `/api/lists/${leo.id}/wrapped`, { ...CARD, occasion: "christmas" });
    expect({ status, json }).toEqual({ status: 400, json: { error: "Leo doesn't use Wishy themselves, so they couldn't open it here." } });
    expect((await listOf(t.mum, leo.id)).myGifts).toEqual([]);
  });

  it("goes in a gift you're already getting, which is then seen on the day too", async () => {
    const t = await family();
    const { json } = await t.mum.call("POST", `/api/items/${t.itemId}/claim`, { occasion: "christmas" });
    const claimId = json.myGifts[0].claimId;
    expect(json.myGifts[0]).toMatchObject({ canWrap: true, revealOn: "2026-12-26" });
    const after = (await t.mum.call("PUT", `/api/claims/${claimId}/inside`, CARD)).json.myGifts[0];
    // It's still the wish it was, with its own name and price.
    expect(after).toMatchObject({ title: "AeroPress Go", listPriceCents: 4000, status: "bought", stage: "wrapped", revealOn: "2026-12-25", opening: { mine: true } });
    expect(after.canWrap).toBeUndefined();
  });

  it("isn't for a gift that's for two people", async () => {
    const t = await family();
    const { json: dads } = await t.dad.call("GET", "/api/home");
    await t.dad.call("PUT", `/api/lists/${dads.mine[0].id}/viewers`, { userIds: [t.mum.id] });
    const { json } = await t.mum.call("POST", `/api/lists/${t.listId}/offlist`, { title: "Tickets", alsoListIds: [dads.mine[0].id] });
    expect(json.myGifts[0].canWrap).toBeUndefined();
    expect((await t.mum.call("PUT", `/api/claims/${json.myGifts[0].claimId}/inside`, CARD)).json.error).toMatch(/more than one person/);
  });
});

describe("the person it's for, before the day", () => {
  it("is told nothing at all, whatever they ask", async () => {
    const t = await wrapped();
    t.clock.now = new Date("2026-12-25T04:59:00Z"); // 11:59 PM on December 24 in New York
    const claude = await connectClaude(t, t.frankie);
    const answers = [
      await listOf(t.frankie, t.listId),
      (await t.frankie.call("GET", "/api/home")).json,
      (await t.frankie.call("GET", "/api/shopping")).json,
      (await claude.tool("get_list", { list_id: t.listId })).text,
      (await claude.tool("get_home")).text,
    ];
    for (const a of answers) for (const s of [...INSIDE, "opening", "toOpen", t.claimId]) expect(JSON.stringify(a)).not.toContain(s);
    // Trying to open it is answered like a gift that doesn't exist.
    expect(await t.frankie.call("POST", `/api/claims/${t.claimId}/open`)).toEqual(NOT_THERE);
    expect(await t.frankie.call("POST", "/api/claims/nope/open")).toEqual(NOT_THERE);
    expect(await t.frankie.call("POST", `/api/claims/${t.claimId}/inside`)).toEqual(NOT_THERE);
    expect(await t.frankie.call("POST", `/api/claims/${t.claimId}/remind`)).toEqual(NOT_THERE);
    tellNewlyArrived(t.db, t.mailer, new NoPush(), { webUrl: WEB, tz: "America/New_York" }, t.clock.now);
    expect(t.mailer.sent.filter((m) => m.to === "frankie@example.com")).toEqual([]);
  });
});

describe("on the day", () => {
  it("they see who it's from and nothing else, until they open it", async () => {
    const t = await wrapped();
    t.clock.now = new Date("2026-12-25T05:01:00Z"); // 12:01 AM on December 25 in New York
    const claude = await connectClaude(t, t.frankie);
    const list = await listOf(t.frankie, t.listId);
    const home = (await t.frankie.call("GET", "/api/home")).json;
    const closed = { claimId: t.claimId, title: "", category: "", image: "", forName: "Christmas", revealOn: "2026-12-25", thanked: false, opening: { opened: false } };
    expect(list.received).toEqual([{ ...closed, givers: [expect.objectContaining({ name: "Mum" })] }]);
    expect(home.toOpen).toEqual(list.received);
    for (const a of [list, home, (await claude.tool("get_list", { list_id: t.listId })).text]) for (const s of INSIDE) expect(JSON.stringify(a)).not.toContain(s);

    const { json } = await t.frankie.call("POST", `/api/claims/${t.claimId}/open`);
    expect(json).toEqual({ inside: { kind: "card", what: "Garden Barn", amount: "$50", code: "GRDN 4471 0926 8813", link: "", note: "For the tulip bulbs" } });
    const after = await listOf(t.frankie, t.listId);
    expect(after.received[0]).toMatchObject({ title: "$50 Garden Barn gift card", opening: { opened: true } });
    expect((await t.frankie.call("GET", "/api/home")).json.toOpen).toBeUndefined();
    // The code itself is only in the answer to opening it, which can be asked for again: in a store, months later.
    expect(JSON.stringify(after)).not.toContain("GRDN");
    expect((await claude.tool("get_list", { list_id: t.listId })).text).not.toContain("GRDN");
    t.clock.now = new Date("2027-05-02T15:00:00Z");
    expect((await t.frankie.call("POST", `/api/claims/${t.claimId}/open`)).json).toEqual(json);
  });

  it("its giver sees when it was opened, and can fix what's inside until then", async () => {
    const t = await wrapped();
    t.clock.now = CHRISTMAS_MORNING;
    const past = async () => (await t.mum.call("GET", "/api/shopping")).json.past[0];
    expect((await past()).opening).toEqual({ mine: true, openedOn: null, remindedOn: null });
    expect((await t.mum.call("PUT", `/api/claims/${t.claimId}/inside`, { ...CARD, amount: "$75", code: "GRDN 9999" })).status).toBe(200);
    expect(await past()).toMatchObject({ title: "$75 Garden Barn gift card", listPriceCents: 7500, revealOn: "2026-12-25" });
    expect((await t.frankie.call("POST", `/api/claims/${t.claimId}/open`)).json.inside.code).toBe("GRDN 9999");
    expect((await past()).opening.openedOn).toBe("2026-12-25");
    const refused = "Frankie already opened this, so what's inside can't change.";
    expect((await t.mum.call("PUT", `/api/claims/${t.claimId}/inside`, CARD)).json.error).toBe(refused);
    expect((await t.mum.call("POST", `/api/claims/${t.claimId}/inside`)).json.error).toBe(refused);
  });

  it("can be today, and just because", async () => {
    const t = await family();
    t.clock.now = new Date("2026-12-01T17:00:00Z");
    const add = (on: string) => t.mum.call("POST", `/api/lists/${t.listId}/wrapped`, { ...CARD, occasion: "date", on });
    expect((await add("2026-11-30")).json.error).toBe("Pick today or a day after it and within a year.");
    expect((await add("2026-12-01")).status).toBe(200);
    const mail = t.mailer.sent.filter((m) => m.kind === "something to open");
    expect(mail.map((m) => m.to)).toEqual(["frankie@example.com"]);
    const [gift] = (await listOf(t.frankie, t.listId)).received;
    expect((await t.frankie.call("POST", `/api/claims/${gift.claimId}/open`)).json.inside.code).toContain(CODE);
  });

  it("is told by one email and one notification that say only who it's from", async () => {
    const t = await wrapped();
    await t.dad.call("POST", `/api/lists/${t.listId}/wrapped`, { kind: "note", what: "A day at the zoo", occasion: "christmas" });
    const pushed: Push[] = [];
    const push = { publicKey: "k", send: async (_: unknown, p: Push) => (pushed.push(p), true) };
    await t.frankie.call("POST", "/api/push/subscribe", { endpoint: "https://web.push.apple.com/x", keys: { p256dh: "p", auth: "a" } });
    const tell = (at: string) => tellNewlyArrived(t.db, t.mailer, push, { webUrl: WEB, tz: "America/New_York" }, new Date(at));
    const told = () => t.mailer.sent.filter((m) => m.kind === "something to open");
    tell("2026-12-25T13:00:00Z"); // 8 AM
    expect(told()).toEqual([]);
    tell("2026-12-25T14:05:00Z"); // 9:05 AM
    tell("2026-12-25T15:05:00Z");
    await new Promise((r) => setTimeout(r));
    expect(told().map((m) => [m.to, m.subject])).toEqual([["frankie@example.com", "Mum and Dad sent you something to open"]]);
    expect(told()[0].text).toContain(`${WEB}#/list/${t.listId}`);
    expect(pushed).toEqual([{ title: "Something to open", body: "Mum and Dad sent you something to open.", url: `${WEB}#/list/${t.listId}` }]);
    for (const s of [...INSIDE, "zoo"]) expect(JSON.stringify([told(), pushed])).not.toContain(s);
  });
});

describe("reminding them", () => {
  it("is for whoever wrapped it, a week after the day and a week after the last time", async () => {
    const t = await wrapped();
    const remind = async (day: string, who = t.mum) => {
      t.clock.now = new Date(`${day}T15:00:00Z`);
      return who.call("POST", `/api/claims/${t.claimId}/remind`);
    };
    expect((await remind("2026-12-31")).json.error).toBe("You can remind Frankie a week after the day, and once a week after that.");
    expect(await remind("2027-01-01", t.dad)).toEqual(NOT_THERE);
    expect((await remind("2027-01-01")).status).toBe(200);
    expect((await remind("2027-01-02")).status).toBe(400);
    expect((await t.mum.call("GET", "/api/shopping")).json.past[0].opening.remindedOn).toBe("2027-01-01");
    const mail = t.mailer.sent.filter((m) => m.kind === "something to open reminder");
    expect(mail.map((m) => [m.to, m.subject])).toEqual([["frankie@example.com", "You still have something to open from Mum"]]);
    for (const s of INSIDE) expect(JSON.stringify(mail)).not.toContain(s);
    await t.frankie.call("POST", `/api/claims/${t.claimId}/open`);
    expect((await remind("2027-01-20")).json.error).toBe("Frankie already opened it.");
  });
});

describe("taking it back", () => {
  it("is possible until the day, then it's theirs", async () => {
    const t = await wrapped();
    expect((await t.mum.call("PATCH", `/api/claims/${t.claimId}`, { status: "getting" })).json.error).toBe("This is already wrapped for Frankie to open in Wishy.");
    t.clock.now = CHRISTMAS_MORNING;
    expect((await t.mum.call("POST", `/api/claims/${t.claimId}/leave`)).json.error).toBe("This is Frankie's now, so it can't be taken back.");
    t.clock.now = new Date("2026-12-24T15:00:00Z");
    expect((await t.mum.call("POST", `/api/claims/${t.claimId}/leave`)).status).toBe(200);
    expect(t.db.prepare("SELECT COUNT(*) AS n FROM openings").get()).toEqual({ n: 0 });
  });

  it("leaves an ordinary gift with whoever was splitting it", async () => {
    const t = await wrapped();
    await t.dad.call("POST", `/api/claims/${t.claimId}/join`);
    await t.mum.call("POST", `/api/claims/${t.claimId}/leave`);
    const [left] = (await listOf(t.dad, t.listId)).myGifts;
    expect(left).toMatchObject({ claimId: t.claimId, revealOn: "2026-12-26", canWrap: true });
    expect(left.opening).toBeUndefined();
  });

  it("moves with what it's for", async () => {
    const t = await wrapped();
    const { json } = await t.mum.call("PATCH", `/api/claims/${t.claimId}`, { occasion: "date", on: "2026-12-20" });
    expect(json.myGifts[0]).toMatchObject({ forName: "", revealOn: "2026-12-20" });
    expect((await t.mum.call("PATCH", `/api/claims/${t.claimId}`, { occasion: "christmas" })).json.myGifts[0].revealOn).toBe("2026-12-25");
  });
});

describe("when its giver deletes their account", () => {
  it("goes with them before the day", async () => {
    const t = await wrapped();
    await t.mum.call("DELETE", "/api/me", { confirm: true });
    expect(t.db.prepare("SELECT COUNT(*) AS n FROM openings").get()).toEqual({ n: 0 });
  });

  it("stays with the person it's for once the day has come, opened or not", async () => {
    const t = await wrapped();
    t.clock.now = CHRISTMAS_MORNING;
    await t.mum.call("DELETE", "/api/me", { confirm: true });
    expect((await listOf(t.frankie, t.listId)).received).toEqual([expect.objectContaining({ claimId: t.claimId, givers: [], title: "" })]);
    expect((await t.frankie.call("POST", `/api/claims/${t.claimId}/open`)).json.inside.code).toContain(CODE);
  });
});

describe("what's saved", () => {
  it("is encrypted, so the database doesn't show what's inside", async () => {
    const t = await wrapped();
    const row = t.db.prepare("SELECT * FROM openings").get() as { inside: string };
    expect(JSON.stringify(row)).not.toMatch(/GRDN|tulip|Garden/);
    expect(Buffer.from(row.inside.split(".")[1], "base64url").toString("latin1")).not.toMatch(/GRDN|tulip|Garden/);
  });

  it("can't be read with another key, or moved to another gift", async () => {
    const [a, b] = [Buffer.alloc(32, 1), Buffer.alloc(32, 2)];
    const sealed = seal(a, "gift", "the code");
    expect(unseal(a, "gift", sealed)).toBe("the code");
    expect(unseal(b, "gift", sealed)).toBeNull();
    expect(unseal(a, "another", sealed)).toBeNull();
    expect(unseal(a, "gift", `${sealed.slice(0, -2)}AA`)).toBeNull();
    expect(seal(a, "gift", "the code")).not.toBe(sealed);

    const t = await wrapped();
    t.clock.now = CHRISTMAS_MORNING;
    t.db.prepare("UPDATE openings SET inside = ?").run(seal(b, t.claimId, "{}"));
    expect((await t.frankie.call("POST", `/api/claims/${t.claimId}/open`)).json.error).toBe("Wishy can't read what's inside this one. Ask Mum to send it to you another way.");
    // Not opened: its giver can still put it right.
    expect((await t.mum.call("PUT", `/api/claims/${t.claimId}/inside`, CARD)).status).toBe(200);
    expect((await t.frankie.call("POST", `/api/claims/${t.claimId}/open`)).json.inside.code).toContain(CODE);
  });

  it("needs the server's key, and everything else works without it", async () => {
    const t = await family();
    const app = createApp(t.db, new LogMailer(false), { webUrl: WEB, apiUrl: API, adminEmails: new Set(), tz: "America/New_York", secureCookies: true, now: () => t.clock.now });
    const send = (method: string, path: string, body?: unknown) => app.request(path, { method, headers: { Cookie: t.mum.cookie, Origin: ORIGIN, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    expect((await send("POST", `/api/lists/${t.listId}/wrapped`, CARD)).status).toBe(502);
    expect((await send("GET", `/api/lists/${t.listId}`)).status).toBe(200);
  });

  it("uses one key file, made the first time and readable only by the server", () => {
    const dir = mkdtempSync(join(tmpdir(), "wishy-key-"));
    try {
      const path = join(dir, "codes.key");
      const key = loadCodesKey(path);
      expect(key.length).toBe(32);
      expect(loadCodesKey(path)).toEqual(key);
      expect(statSync(path).mode & 0o777).toBe(0o600);
      expect(readFileSync(path, "utf8")).toBe(key.toString("base64"));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("what a gift to open is called", () => {
  it("is the amount and the store, or what it is", () => {
    expect(insideTitle({ kind: "card", what: "Garden Barn", amount: "$50" })).toBe("$50 Garden Barn gift card");
    expect(insideTitle({ kind: "card", what: "Garden Barn gift card", amount: "" })).toBe("Garden Barn gift card");
    expect(insideTitle({ kind: "note", what: "A day at the zoo", amount: "" })).toBe("A day at the zoo");
  });
  it("counts dollars toward a budget and leaves the rest alone", () => {
    expect(["50", "$50", "$1,250.5", "$ 20", "20 €", "3 months", ""].map((a) => amountCents(cleanAmount(a)))).toEqual([5000, 5000, 125050, 2000, null, null, null]);
  });
});
