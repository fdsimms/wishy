import { describe, expect, it } from "vitest";
import { keepOpened } from "../src/openings.ts";
import { deleteAccount } from "../src/actions.ts";
import { sweepCardPhotos } from "../src/cards.ts";
import { ORIGIN, connectClaude, family } from "./helpers.ts";

// Gift cards and vouchers to use later (server/src/cards.ts). Mum and Dad share a book of vouchers Frankie gave them.
// How to use it has to reach only them (and Frankie, while it's still only what Frankie put in), and nothing the app
// keeps on a device, emails or tells Claude can have it.

const HOW = { code: "BALL 2027 4471", link: "https://tickets.example/redeem?key=8813&utm_source=x", note: "Show it at the ticket window by Gate B" };
const BOOK = { title: "Baseball vouchers", kind: "uses", left: 10, useBy: "2027-09-05", inside: HOW };
const SECRET = /BALL 2027|tickets\.example|Gate B/;
const NOT_THERE = { status: 404, json: { error: "That isn't there anymore." } };
const KEY = Buffer.alloc(32, 7);

type Who = Awaited<ReturnType<typeof family>>["mum"];
const page = async (who: Who) => (await who.call("GET", "/api/cards")).json;
const inside = (who: Who, id: string) => who.call("POST", `/api/cards/${id}/inside`);

/** Frankie adds the vouchers for Mum and Dad. */
async function vouchers() {
  const t = await family();
  const added = await t.frankie.call("POST", "/api/cards", { ...BOOK, forIds: [t.mum.id, t.dad.id] });
  expect(added.json.error).toBeUndefined();
  return { ...t, id: added.json.added[0].id as string, added: added.json };
}

describe("a gift card or voucher you add", () => {
  it("is yours, with what's left on it and how to use it", async () => {
    const t = await family();
    const { json } = await t.mum.call("POST", "/api/cards", { title: "Garden Barn gift card", kind: "money", left: 5000, from: "Aunt Jo", inside: { code: "GRDN 1" } });
    expect(json.added).toEqual([]);
    expect(json.cards).toEqual([{ id: expect.any(String), title: "Garden Barn gift card", kind: "money", left: 5000, useBy: null, from: "Aunt Jo", usedUpOn: null, others: [] }]);
    expect((await inside(t.mum, json.cards[0].id)).json.inside).toEqual({ code: "GRDN 1", link: "", note: "" });
    expect(t.mailer.sent.filter((e) => e.kind === "gift card added")).toEqual([]);
  });

  it("says what's missing", async () => {
    const t = await family();
    const add = async (body: object) => (await t.mum.call("POST", "/api/cards", { ...BOOK, ...body })).json.error;
    expect(await add({ title: " " })).toBe("What it is can't be empty.");
    expect(await add({ left: 0 })).toBe("Say how many are left, up to 999.");
    expect(await add({ left: 2.5 })).toBe("Say how many are left, up to 999.");
    expect(await add({ kind: "money", left: undefined })).toBe("Say how much is left on it, up to $100,000.");
    expect(await add({ inside: { link: "javascript:alert(1)" } })).toBe("That isn't a link. It should start with https://");
    expect(await add({ useBy: "2027-02-30" })).toBe("Pick the date again.");
    expect(await add({ kind: "points" })).toMatch(/Something went wrong/);
    expect(await add({ forIds: [] })).toBe("Pick who it's for.");
    expect((await page(t.mum)).cards).toEqual([]);
  });

  it("can only go to someone you know on Wishy", async () => {
    const t = await family();
    expect((await t.stranger.call("POST", "/api/cards", { ...BOOK, forIds: [t.mum.id] })).status).toBe(400);
    expect((await page(t.mum)).cards).toEqual([]);
  });
});

describe("one added for other people", () => {
  it("is on each of their pages, from whoever added it, and they're told without being told how to use it", async () => {
    const t = await vouchers();
    expect(t.added.cards).toEqual([]);
    expect(t.added.added[0]).toMatchObject({ title: "Baseball vouchers", for: [{ name: "Mum" }, { name: "Dad" }] });
    for (const [who, other] of [[t.mum, "Dad"], [t.dad, "Mum"]] as const) {
      expect((await page(who)).cards[0]).toMatchObject({ title: "Baseball vouchers", left: 10, from: "Frankie", others: [{ name: other }] });
      // The link is exactly as it was pasted.
      expect((await inside(who, t.id)).json.inside).toEqual(HOW);
      expect((await who.call("GET", "/api/home")).json.cardsToUse).toBe(1);
    }
    const emails = t.mailer.sent.filter((e) => e.kind === "gift card added");
    expect(emails.map((e) => e.to).sort()).toEqual(["dad@example.com", "mum@example.com"]);
    expect(JSON.stringify(emails)).not.toMatch(SECRET);
  });

  it("is one book for both of them, so each voucher used counts for both", async () => {
    const t = await vouchers();
    await Promise.all([t.mum.call("POST", `/api/cards/${t.id}/use`, { amount: 1 }), t.dad.call("POST", `/api/cards/${t.id}/use`, { amount: 1 })]);
    expect((await page(t.mum)).cards[0].left).toBe(8);
    // Changing something else on a form opened earlier doesn't put the count back.
    await t.mum.call("PATCH", `/api/cards/${t.id}`, { title: "Ballpark vouchers" });
    expect((await page(t.dad)).cards[0]).toMatchObject({ title: "Ballpark vouchers", left: 8 });
  });

  it("is never readable by anyone else, or changed by them", async () => {
    const t = await vouchers();
    expect(await inside(t.stranger, t.id)).toEqual(NOT_THERE);
    expect((await t.stranger.call("PATCH", `/api/cards/${t.id}`, { title: "Mine" })).status).toBe(404);
    expect((await t.stranger.call("POST", `/api/cards/${t.id}/use`, { amount: 1 })).status).toBe(404);
    expect((await t.stranger.call("DELETE", `/api/cards/${t.id}`)).status).toBe(404);
  });

  it("can be corrected by whoever added it, who isn't told how much is used", async () => {
    const t = await vouchers();
    await t.mum.call("POST", `/api/cards/${t.id}/use`, { amount: 3 });
    expect((await page(t.frankie)).added).toEqual([{ id: t.id, title: "Baseball vouchers", useBy: "2027-09-05", for: [expect.objectContaining({ name: "Mum" }), expect.objectContaining({ name: "Dad" })] }]);
    const fixed = { ...HOW, link: "https://tickets.example/new" };
    expect((await t.frankie.call("PATCH", `/api/cards/${t.id}`, { inside: fixed })).status).toBe(200);
    expect((await inside(t.mum, t.id)).json.inside).toEqual(fixed);
    expect((await page(t.mum)).cards[0].left).toBe(7);
    for (const change of [{ left: 10 }, { from: "Me" }, { addIds: [t.mum.id] }]) expect((await t.frankie.call("PATCH", `/api/cards/${t.id}`, change)).status).toBe(403);
    expect((await t.frankie.call("POST", `/api/cards/${t.id}/use`, { amount: 1 })).status).toBe(403);
    expect((await t.frankie.call("DELETE", `/api/cards/${t.id}`)).status).toBe(403);
  });

  it("is only theirs once one of them changes what it says", async () => {
    const t = await vouchers();
    await t.mum.call("PATCH", `/api/cards/${t.id}`, { inside: { ...HOW, note: "The book is in my desk" } });
    expect((await page(t.frankie)).added).toEqual([]);
    expect(await inside(t.frankie, t.id)).toEqual(NOT_THERE);
    expect((await inside(t.dad, t.id)).json.inside.note).toBe("The book is in my desk");
  });
});

describe("photos of it", () => {
  /** A made-up JPEG with words in it, to look for where it shouldn't be. */
  const jpeg = (words: string) => new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...Buffer.from(words)]);
  type App = Awaited<ReturnType<typeof family>>;
  const send = (t: App, who: Who, path: string, body?: Uint8Array) => t.app.request(path, { method: "POST", headers: { Cookie: who.cookie, Origin: ORIGIN }, body });
  const upload = async (t: App, who: Who, words: string) => ((await (await send(t, who, "/api/card-photos", jpeg(words))).json()) as { id: string }).id;
  const words = async (res: Response) => Buffer.from(await res.arrayBuffer()).subarray(4).toString();
  const count = (t: App) => (t.db.prepare("SELECT COUNT(*) AS n FROM card_photos").get() as { n: number }).n;

  /** Frankie adds the vouchers for Mum and Dad, with a photo of the front and the back. */
  async function photographed() {
    const t = await family();
    const front = await upload(t, t.frankie, "FRONT 4471");
    const back = await upload(t, t.frankie, "BACK 8813");
    const { json } = await t.frankie.call("POST", "/api/cards", { ...BOOK, forIds: [t.mum.id, t.dad.id], addPhotos: [front, back] });
    return { ...t, front, back, id: json.added[0].id as string };
  }

  it("are shown, in order, to the people who have it and whoever added it, and nobody else", async () => {
    const t = await photographed();
    for (const who of [t.mum, t.dad, t.frankie]) {
      expect((await inside(who, t.id)).json.photos).toEqual([t.front, t.back]);
      const res = await send(t, who, `/api/cards/${t.id}/photos/${t.front}`);
      expect(res.headers.get("Content-Type")).toBe("image/jpeg");
      expect(res.headers.get("Cache-Control")).toBe("no-store");
      expect(await words(res)).toBe("FRONT 4471");
    }
    expect((await send(t, t.stranger, `/api/cards/${t.id}/photos/${t.front}`)).status).toBe(404);
    // Asking through a card of their own doesn't get it either, or a wish's picture address.
    const { json } = await t.stranger.call("POST", "/api/cards", { title: "Mine", kind: "once" });
    expect((await send(t, t.stranger, `/api/cards/${json.cards[0].id}/photos/${t.front}`)).status).toBe(404);
    expect((await t.mum.call("GET", `/api/pictures/${t.front}`)).status).toBe(404);
  });

  it("are encrypted, and in nothing the app keeps on a device, emails or tells Claude", async () => {
    const t = await photographed();
    for (const { data } of t.db.prepare("SELECT data FROM card_photos").all() as { data: Uint8Array }[]) expect(Buffer.from(data).toString("latin1")).not.toMatch(/FRONT|BACK/);
    const about = new RegExp(`${t.front}|${t.back}|card-photos|/photos/`);
    for (const who of [t.mum, t.frankie]) for (const path of ["/api/cards", "/api/home", "/api/shopping"]) expect(JSON.stringify((await who.call("GET", path)).json)).not.toMatch(about);
    // Never the answer to a GET, which the browser or the app could keep.
    expect((await t.app.request(`/api/cards/${t.id}/photos/${t.front}`, { headers: { Cookie: t.mum.cookie } })).status).toBe(404);
    expect(JSON.stringify(t.mailer.sent)).not.toMatch(about);
    const claude = await connectClaude(t, t.mum);
    expect((await claude.tool("get_home")).text).not.toMatch(about);
  });

  it("can be added and removed without undoing what someone else did meanwhile, which makes it only theirs", async () => {
    const t = await photographed();
    const mums = await upload(t, t.mum, "SEAT MAP");
    const dads = await upload(t, t.dad, "RECEIPT");
    await t.mum.call("PATCH", `/api/cards/${t.id}`, { addPhotos: [mums], dropPhotos: [t.back] });
    expect((await t.dad.call("PATCH", `/api/cards/${t.id}`, { addPhotos: [dads], dropPhotos: [t.back] })).status).toBe(200);
    expect((await inside(t.dad, t.id)).json.photos).toEqual([t.front, mums, dads]);
    expect((await send(t, t.dad, `/api/cards/${t.id}/photos/${t.back}`)).status).toBe(404);
    expect((await page(t.frankie)).added).toEqual([]);
    expect((await send(t, t.frankie, `/api/cards/${t.id}/photos/${mums}`)).status).toBe(404);
    // The same save sent again, because its answer never arrived.
    expect((await t.mum.call("PATCH", `/api/cards/${t.id}`, { addPhotos: [mums] })).status).toBe(200);
    expect((await inside(t.mum, t.id)).json.photos).toHaveLength(3);
  });

  it("can only be ones you added yourself, and only six", async () => {
    const t = await photographed();
    const theirs = await upload(t, t.stranger, "NOT YOURS");
    const refused = await t.mum.call("PATCH", `/api/cards/${t.id}`, { title: "Changed", addPhotos: [theirs] });
    expect(refused.json.error).toBe("One of the photos didn't save. Remove it and add it again.");
    // Nor one that's on someone's card already.
    expect((await t.stranger.call("POST", "/api/cards", { title: "Mine", kind: "once", addPhotos: [t.front] })).status).toBe(400);
    expect((await page(t.stranger)).cards).toEqual([]);
    const more = await Promise.all([1, 2, 3, 4, 5].map((n) => upload(t, t.mum, `PAGE ${n}`)));
    expect((await t.mum.call("PATCH", `/api/cards/${t.id}`, { addPhotos: more })).json.error).toBe("It can have up to 6 photos. Remove one first.");
    expect((await t.mum.call("PATCH", `/api/cards/${t.id}`, { addPhotos: more, dropPhotos: [t.back] })).status).toBe(200);
    expect((await inside(t.mum, t.id)).json.photos).toHaveLength(6);
    expect((await page(t.mum)).cards[0].title).toBe("Baseball vouchers");
    expect((await send(t, t.mum, "/api/card-photos", new Uint8Array([1, 2, 3, 4]))).status).toBe(400);
  });

  it("are deleted with it, and when the form was closed without saving", async () => {
    const t = await photographed();
    await upload(t, t.mum, "NEVER SAVED");
    sweepCardPhotos(t.db, t.clock.now);
    expect(count(t)).toBe(3);
    sweepCardPhotos(t.db, new Date(t.clock.now.getTime() + 25 * 60 * 60 * 1000));
    expect(count(t)).toBe(2);
    // Whoever took them deleting their account leaves the ones on Mum and Dad's card, and takes the one on nothing.
    await upload(t, t.frankie, "NEVER SAVED");
    deleteAccount(t.db, t.frankie.id, "2026-12-01");
    expect(count(t)).toBe(2);
    await t.mum.call("DELETE", `/api/cards/${t.id}`);
    expect(await words(await send(t, t.dad, `/api/cards/${t.id}/photos/${t.back}`))).toBe("BACK 8813");
    await t.dad.call("DELETE", `/api/cards/${t.id}`);
    expect(count(t)).toBe(0);
  });
});

describe("using it", () => {
  it("counts down to used up, and back after a mistake", async () => {
    const t = await family();
    const { json } = await t.mum.call("POST", "/api/cards", { title: "Garden Barn gift card", kind: "money", left: 5000 });
    const use = async (amount: unknown) => (await t.mum.call("POST", `/api/cards/${json.cards[0].id}/use`, { amount })).json;
    expect((await use(1750)).cards[0]).toMatchObject({ left: 3250, usedUpOn: null });
    expect((await use(4000)).error).toBe("There's only $32.50 left on it.");
    expect((await use("a lot")).error).toBe("Say how much you used.");
    expect((await use(3250)).cards[0]).toMatchObject({ left: 0, usedUpOn: "2026-12-01" });
    expect((await t.mum.call("GET", "/api/home")).json.cardsToUse).toBe(0);
    expect((await use(1)).error).toBe("This is already used up.");
    expect((await use(-3250)).cards[0]).toMatchObject({ left: 3250, usedUpOn: null });
  });

  it("can only be used once when that's what it is", async () => {
    const t = await family();
    const { json } = await t.mum.call("POST", "/api/cards", { title: "A weekend of babysitting", kind: "once" });
    const use = async (amount: number) => (await t.mum.call("POST", `/api/cards/${json.cards[0].id}/use`, { amount })).json;
    expect((await use(-1)).error).toBeDefined();
    expect((await use(1)).cards[0].left).toBe(0);
    expect((await use(-1)).cards[0]).toMatchObject({ left: 1, usedUpOn: null });
  });
});

describe("sharing it and taking it off", () => {
  it("can be shared later, which tells only the new person", async () => {
    const t = await family();
    const { json } = await t.mum.call("POST", "/api/cards", BOOK);
    const id = json.cards[0].id;
    await t.mum.call("PATCH", `/api/cards/${id}`, { addIds: [t.dad.id] });
    await t.mum.call("PATCH", `/api/cards/${id}`, { addIds: [t.dad.id] });
    expect((await inside(t.dad, id)).json.inside).toEqual(HOW);
    expect(t.mailer.sent.filter((e) => e.kind === "gift card added").map((e) => e.to)).toEqual(["dad@example.com"]);
    expect((await t.dad.call("PATCH", `/api/cards/${id}`, { addIds: [t.stranger.id] })).status).toBe(400);
  });

  it("stays with the others when one takes it off, and is deleted with the last", async () => {
    const t = await vouchers();
    await t.mum.call("DELETE", `/api/cards/${t.id}`);
    expect((await page(t.mum)).cards).toEqual([]);
    expect(await inside(t.mum, t.id)).toEqual(NOT_THERE);
    expect((await page(t.dad)).cards[0]).toMatchObject({ left: 10, others: [] });
    await t.dad.call("DELETE", `/api/cards/${t.id}`);
    expect(t.db.prepare("SELECT COUNT(*) AS n FROM cards").get()).toEqual({ n: 0 });
  });

  it("goes with its last person's account, and stays when whoever gave it deletes theirs", async () => {
    const t = await vouchers();
    deleteAccount(t.db, t.frankie.id, "2026-12-01");
    expect((await page(t.mum)).cards[0].from).toBe("Frankie");
    deleteAccount(t.db, t.mum.id, "2026-12-01");
    expect((await page(t.dad)).cards).toHaveLength(1);
    deleteAccount(t.db, t.dad.id, "2026-12-01");
    expect(t.db.prepare("SELECT COUNT(*) AS n FROM cards").get()).toEqual({ n: 0 });
  });
});

describe("what someone opens in Wishy", () => {
  async function opened(gift: object) {
    const t = await family();
    const { json } = await t.mum.call("POST", `/api/lists/${t.listId}/wrapped`, { occasion: "christmas", note: "", ...gift });
    expect(json.error).toBeUndefined();
    const claimId = json.myGifts[0].claimId as string;
    t.clock.now = new Date("2026-12-25T15:00:00Z");
    // Nothing on the page, or counted on Home, says there's one coming.
    expect(await page(t.frankie)).toEqual({ cards: [], added: [] });
    expect((await t.frankie.call("GET", "/api/home")).json.cardsToUse).toBe(0);
    const open = () => t.frankie.call("POST", `/api/claims/${claimId}/open`);
    expect((await open()).status).toBe(200);
    return { ...t, claimId, open };
  }

  it("is kept with their gift cards from then on, once", async () => {
    const t = await opened({ kind: "card", what: "Garden Barn", amount: "50", code: "GRDN 1", link: "https://garden.example/balance" });
    await t.open();
    const { cards } = await page(t.frankie);
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({ title: "Garden Barn gift card", kind: "money", left: 5000, from: "Mum" });
    expect((await inside(t.frankie, cards[0].id)).json.inside).toEqual({ code: "GRDN 1", link: "https://garden.example/balance", note: "" });
    // It's Frankie's own now: not Mum's to read or correct, and it outlives the list it came on.
    expect(await inside(t.mum, cards[0].id)).toEqual(NOT_THERE);
    expect((await page(t.mum)).added).toEqual([]);
    await t.frankie.call("DELETE", `/api/lists/${t.listId}`);
    expect((await page(t.frankie)).cards).toHaveLength(1);
  });

  it("knows how many times it can be used", async () => {
    const t = await opened({ kind: "link", what: "Baseball vouchers", link: HOW.link, uses: 10 });
    expect((await page(t.frankie)).cards[0]).toMatchObject({ title: "Baseball vouchers", kind: "uses", left: 10 });
    const once = await opened({ kind: "note", what: "A weekend of babysitting" });
    expect((await page(once.frankie)).cards[0]).toMatchObject({ kind: "once", left: 1 });
  });

  it("is picked up when the server starts, if it was opened before there was a page for them", async () => {
    const t = await opened({ kind: "card", what: "Garden Barn", amount: "20 €", code: "GRDN 1" });
    t.db.exec("DELETE FROM cards; UPDATE openings SET kept = 0");
    keepOpened(t.db, KEY);
    keepOpened(t.db, KEY);
    const { cards } = await page(t.frankie);
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({ title: "20 € Garden Barn gift card", kind: "once" });
    // Taken off, it stays off.
    await t.frankie.call("DELETE", `/api/cards/${cards[0].id}`);
    keepOpened(t.db, KEY);
    expect((await page(t.frankie)).cards).toEqual([]);
  });
});

describe("how to use it", () => {
  it("is encrypted, and in nothing the app keeps on a device or Claude can read", async () => {
    const t = await vouchers();
    expect(JSON.stringify(t.db.prepare("SELECT * FROM cards").all())).not.toMatch(SECRET);
    for (const who of [t.mum, t.frankie]) for (const path of ["/api/cards", "/api/home", "/api/shopping"]) expect(JSON.stringify((await who.call("GET", path)).json)).not.toMatch(SECRET);
    const claude = await connectClaude(t, t.mum);
    expect((await claude.tool("get_home")).text).not.toMatch(SECRET);
  });
});
