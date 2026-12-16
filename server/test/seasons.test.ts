import { describe, expect, it } from "vitest";
import { currentSeason, listSeason, titleForSeason, revealOnForSeason } from "../src/seasons.ts";
import { ensureAllSeasons, ensureSeasonList } from "../src/actions.ts";
import { todayIn } from "../src/views.ts";
import { family, setup } from "./helpers.ts";

const TZ = "America/New_York";
const ymdOf = (d: Date) => todayIn(TZ, d);

describe("which Christmas a date or list belongs to", () => {
  it("starts the next Christmas on December 26", () => {
    expect(currentSeason("2026-01-05")).toBe(2026);
    expect(currentSeason("2026-12-25")).toBe(2026);
    expect(currentSeason("2026-12-26")).toBe(2027);
    expect(currentSeason("2027-03-01")).toBe(2027);
  });
  it("puts a list in the Christmas of its reveal date, or of the day it was made", () => {
    expect(listSeason("2026-12-26", "2026-06-01")).toBe(2026);
    expect(listSeason("2027-01-06", "2026-11-01")).toBe(2026);
    expect(listSeason(null, "2026-12-01")).toBe(2026);
    expect(listSeason(null, "2026-12-27")).toBe(2027);
  });
  it("names and dates the next one", () => {
    expect(titleForSeason("Christmas 2026", 2027)).toBe("Christmas 2027");
    expect(titleForSeason("Mom's wishes", 2027)).toBe("Mom's wishes 2027");
    expect(revealOnForSeason("2026-12-26", 1)).toBe("2027-12-26");
    expect(revealOnForSeason(null, 1)).toBeNull();
  });
});

describe("a list for every Christmas", () => {
  it("gives a new person a blank list for this Christmas, once", async () => {
    const t = setup(new Date(2026, 11, 1, 12));
    const mom = t.person("Mom");
    const first = (await mom.call("GET", "/api/home")).json.mine;
    expect(first).toHaveLength(1);
    expect(first[0].title).toBe("Christmas 2026");
    expect(first[0].itemCount).toBe(0);
    expect((await mom.call("GET", `/api/lists/${first[0].id}`)).json.revealOn).toBe("2026-12-26");
    expect((await mom.call("GET", "/api/home")).json.mine).toHaveLength(1);
  });

  it("says which list is this Christmas's, for the tab bar, only when there's one", async () => {
    const t = await family();
    expect((await t.frankie.call("GET", "/api/me")).json.myList).toBe(t.listId);
    // Mum hasn't opened Home yet, so she has no list.
    expect((await t.mum.call("GET", "/api/me")).json.myList).toBeUndefined();
    await t.frankie.call("POST", "/api/lists", { title: "Birthday", revealOn: "2026-12-20" });
    expect((await t.frankie.call("GET", "/api/me")).json.myList).toBeUndefined();
  });

  it("leaves someone who already has this Christmas's list alone", async () => {
    const t = await family();
    const mine = (await t.frankie.call("GET", "/api/home")).json.mine;
    expect(mine.map((l: { id: string }) => l.id)).toEqual([t.listId]);
  });

  it("shares a new list with the people in an auto-sharing group", async () => {
    const t = setup(new Date(2026, 11, 1, 12));
    const frankie = t.person("Frankie");
    const mom = t.person("Mom");
    const group = (await frankie.call("POST", "/api/groups", { name: "Family", userIds: [], autoShare: true })).json[0].id;
    await frankie.call("POST", `/api/groups/${group}/invite`, { email: "mom@example.com" });
    await mom.call("POST", `/api/groups/${group}/join`);
    await mom.call("GET", "/api/home");
    const home = (await frankie.call("GET", "/api/home")).json;
    expect(home.shared.map((l: { owner: { name: string } }) => l.owner.name)).toEqual(["Mom"]);
  });

  it("rolls over on December 26 with the same people and what nobody got, and sends no email", async () => {
    const t = await family();
    await t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title: "Wool socks" });
    await t.mum.call("POST", `/api/items/${t.itemId}/claim`);
    t.clock.now = new Date(2026, 11, 26, 9);
    const before = t.mailer.sent.length;
    const rolled = (await t.frankie.call("GET", "/api/home")).json.mine;
    expect(rolled.map((l: { title: string }) => l.title)).toEqual(["Christmas 2027", "Christmas 2026"]);
    const next = (await t.frankie.call("GET", `/api/lists/${rolled[0].id}`)).json;
    expect(next.revealOn).toBe("2027-12-26");
    expect(next.items.map((i: { title: string }) => i.title)).toEqual(["Wool socks"]);
    expect(next.people.map((p: { name: string }) => p.name).sort()).toEqual(["Dad", "Mum"]);
    // The old list is still there, revealed.
    expect((await t.frankie.call("GET", `/api/lists/${t.listId}`)).json.seesGifts).toBe(true);
    await new Promise((r) => setTimeout(r, 0));
    expect(t.mailer.sent.length).toBe(before);
    // And it happens once.
    expect((await t.frankie.call("GET", "/api/home")).json.mine).toHaveLength(2);
  });

  it("does not let a rollover tell the owner what was bought before their reveal date", async () => {
    const t = await family();
    await t.frankie.call("PATCH", `/api/lists/${t.listId}`, { title: "Christmas 2026", revealOn: "2027-01-06" });
    await t.mum.call("POST", `/api/items/${t.itemId}/claim`);
    t.clock.now = new Date(2026, 11, 27, 9);
    const rolled = (await t.frankie.call("GET", "/api/home")).json.mine;
    expect(rolled).toHaveLength(2);
    const next = (await t.frankie.call("GET", `/api/lists/${rolled[0].id}`)).json;
    // The old list doesn't reveal until January 6, so the bought item came along like any other.
    expect(next.revealOn).toBe("2028-01-06");
    expect(next.items.map((i: { title: string }) => i.title)).toEqual(["AeroPress Go"]);
    expect(JSON.stringify(next)).not.toMatch(/claims|Mum is|offList|ideas|comments/);
  });

  it("brings everything over from a list that never reveals", async () => {
    const t = await family();
    await t.frankie.call("PATCH", `/api/lists/${t.listId}`, { title: "Frankie's wishes", revealOn: null });
    await t.mum.call("POST", `/api/items/${t.itemId}/claim`);
    t.clock.now = new Date(2026, 11, 27, 9);
    const rolled = (await t.frankie.call("GET", "/api/home")).json.mine;
    const next = (await t.frankie.call("GET", `/api/lists/${rolled[0].id}`)).json;
    expect(next.title).toBe("Frankie's wishes 2027");
    expect(next.revealOn).toBeNull();
    expect(next.items).toHaveLength(1);
  });

  it("makes everyone's list, even if they never open the app, and skips anyone still setting up", async () => {
    const t = setup(new Date(2026, 11, 1, 12));
    t.person("Frankie");
    t.person("Mom");
    // Someone invited who hasn't picked a name yet.
    t.db.prepare("INSERT INTO users (id, email, name, created_at) VALUES ('u3', 'grandpa@example.com', NULL, ?)").run(t.clock.now.toISOString());
    expect(ensureAllSeasons(t.db, ymdOf(t.clock.now), ymdOf)).toBe(2);
    expect(ensureAllSeasons(t.db, ymdOf(t.clock.now), ymdOf)).toBe(0);
    expect(t.db.prepare("SELECT COUNT(*) AS n FROM lists WHERE owner_id = 'u3'").get()).toEqual({ n: 0 });
    // Once the Christmas is over, they all roll over.
    t.clock.now = new Date(2026, 11, 28, 9);
    expect(ensureAllSeasons(t.db, ymdOf(t.clock.now), ymdOf)).toBe(2);
  });

  it("sends 'Start next year's list' to the list that rolled over instead of making a second", async () => {
    const t = await family();
    t.clock.now = new Date(2026, 11, 26, 9);
    const rolled = (await t.frankie.call("GET", "/api/home")).json.mine;
    const res = await t.frankie.call("POST", `/api/lists/${t.listId}/next-year`);
    expect(res.json).toEqual({ id: rolled[0].id, copied: 0, left: 0, existing: true });
    expect((await t.frankie.call("GET", "/api/home")).json.mine).toHaveLength(2);
  });

  it("returns the new list's id from ensureSeasonList only when it makes one", async () => {
    const t = setup(new Date(2026, 11, 1, 12));
    const mom = t.person("Mom");
    expect(ensureSeasonList(t.db, mom.id, "2026-12-01", ymdOf)).toEqual(expect.any(String));
    expect(ensureSeasonList(t.db, mom.id, "2026-12-01", ymdOf)).toBeNull();
  });
});
