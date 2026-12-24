import { rmSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { PAPERS, wrappingOf } from "../../shared/papers.ts";
import { MIGRATIONS, openDb } from "../src/db.ts";
import { UNDO_PLANS, family, setup } from "./helpers.ts";

describe("wrapping paper", () => {
  it("gives everyone a different paper until all of them are taken", () => {
    const t = setup();
    const papers = PAPERS.map((_, i) => t.person(`P${i}`)).map((p) => (t.db.prepare("SELECT paper FROM users WHERE id = ?").get(p.id) as { paper: string }).paper);
    expect(papers).toEqual(PAPERS.map((p) => p.id));
    // The next person shares one, starting again from the first.
    const next = t.person("Extra");
    expect(t.db.prepare("SELECT paper FROM users WHERE id = ?").get(next.id)).toEqual({ paper: PAPERS[0].id });
  });

  it("is on a person wherever others see them", async () => {
    const t = await family();
    expect(await t.mum.call("PUT", `/api/people/${t.mum.id}/paper`, { paper: "moons", ribbon: "white" })).toMatchObject({ status: 200 });
    expect((await t.mum.call("GET", "/api/me")).json).toMatchObject({ paper: "moons", ribbon: "white" });
    expect((await t.dad.call("GET", "/api/people")).json.find((p: { id: string }) => p.id === t.mum.id)).toMatchObject({ paper: "moons", ribbon: "white" });
    expect((await t.mum.call("GET", `/api/lists/${t.listId}`)).json.owner).toMatchObject({ paper: "stars" });
  });

  it("only lets you change your own, or that of someone whose list you look after", async () => {
    const t = await family();
    expect((await t.dad.call("PUT", `/api/people/${t.mum.id}/paper`, { paper: "moons", ribbon: "red" })).status).toBe(403);
    const { json: lily } = await t.mum.call("POST", "/api/kept", { name: "Lily" });
    expect((await t.dad.call("PUT", `/api/people/${lily.personId}/paper`, { paper: "moons", ribbon: "red" })).status).toBe(403);
    expect((await t.mum.call("PUT", `/api/people/${lily.personId}/paper`, { paper: "moons", ribbon: "red" })).status).toBe(200);
    expect((await t.mum.call("GET", `/api/lists/${lily.listId}`)).json.owner).toMatchObject({ paper: "moons", ribbon: "red" });
  });

  it("refuses a paper or ribbon there isn't", async () => {
    const t = await family();
    expect((await t.mum.call("PUT", `/api/people/${t.mum.id}/paper`, { paper: "tartan", ribbon: "red" })).status).toBe(400);
    expect((await t.mum.call("PUT", `/api/people/${t.mum.id}/paper`, { paper: "moons", ribbon: "pink" })).status).toBe(400);
  });

  it("falls back to the same paper every time for an answer saved before papers", () => {
    const old = { id: "abc" };
    expect(wrappingOf(old)).toEqual(wrappingOf(old));
    expect(PAPERS.map((p) => p.id)).toContain(wrappingOf(old).paper);
    // A chosen paper with no ribbon chosen comes with its own.
    expect(wrappingOf({ id: "abc", paper: "sprigs" })).toEqual({ paper: "sprigs", ribbon: "yellow" });
  });

  it("goes round everyone who was already here, in the order they joined", () => {
    const t = setup();
    for (const name of ["Ann", "Ben", "Cat"]) t.person(name);
    const path = `${process.env.TMPDIR ?? "/tmp"}/wishy-papers-${process.pid}.db`;
    t.db.exec(`VACUUM INTO '${path}'`);
    const old = new DatabaseSync(path);
    old.exec("ALTER TABLE users DROP COLUMN paper; ALTER TABLE users DROP COLUMN ribbon;");
    old.exec(`${UNDO_PLANS} DROP TABLE picture_fills; PRAGMA user_version = ${MIGRATIONS.length - 3}`);
    old.close();
    const again = openDb(path);
    expect(again.prepare("SELECT name, paper, ribbon FROM users ORDER BY rowid").all()).toEqual([
      { name: "Ann", paper: "stars", ribbon: "" },
      { name: "Ben", paper: "sprigs", ribbon: "" },
      { name: "Cat", paper: "stripes", ribbon: "" },
    ]);
    again.close();
    for (const f of [path, `${path}-wal`, `${path}-shm`]) rmSync(f, { force: true });
  });
});

describe("Home's gifts", () => {
  it("say how far along each one is, and how many are left to buy for each person", async () => {
    const t = await family();
    const { json } = await t.mum.call("POST", `/api/items/${t.itemId}/claim`, {});
    expect((await t.mum.call("GET", "/api/home")).json).toMatchObject({ shared: [{ myGifts: 1, notBought: 1 }], shopping: { parcels: [{ for: { id: t.frankie.id }, step: "picked" }] } });
    const claimId = json.items[0].claims[0].id;
    await t.mum.call("PATCH", `/api/claims/${claimId}`, { status: "bought", stage: "wrapped" });
    expect((await t.mum.call("GET", "/api/home")).json).toMatchObject({ shared: [{ myGifts: 1, notBought: 0 }], shopping: { parcels: [{ step: "wrapped" }] } });
    // Nothing of it reaches the person it's for.
    expect((await t.frankie.call("GET", "/api/home")).json.shopping).toMatchObject({ gifts: 0, parcels: [] });
  });
});

describe("a gift's picture", () => {
  const image = "https://www.rei.com/aeropress.jpg";
  const edit = { title: "AeroPress Go", image, category: "kitchen" };

  it("comes with the gift on Shopping, until the wish isn't shown to its giver anymore", async () => {
    const t = await family();
    await t.frankie.call("PATCH", `/api/items/${t.itemId}`, edit);
    await t.mum.call("POST", `/api/items/${t.itemId}/claim`, {});
    const gift = async () => (await t.mum.call("GET", "/api/shopping")).json.gifts[0];
    expect(await gift()).toMatchObject({ itemId: t.itemId, image, removed: false });
    // Kept for someone else, so it looks taken off: no way to the wish, and a picture changed since doesn't show.
    await t.frankie.call("PATCH", `/api/items/${t.itemId}`, { ...edit, image: "https://www.rei.com/surprise.jpg", audience: [t.dad.id] });
    const kept = await gift();
    expect(kept).toMatchObject({ image: "", removed: true });
    expect(kept).not.toHaveProperty("itemId");
  });

  it("comes with a gift you got, once its day has passed", async () => {
    const t = await family();
    await t.frankie.call("PATCH", `/api/items/${t.itemId}`, edit);
    await t.mum.call("POST", `/api/items/${t.itemId}/claim`, {});
    await t.dad.call("POST", `/api/lists/${t.listId}/offlist`, { title: "Scarf" });
    t.clock.now = new Date("2026-12-26T12:00:00Z");
    const { received } = (await t.frankie.call("GET", `/api/lists/${t.listId}`)).json;
    expect(received).toHaveLength(2);
    expect(received).toEqual(expect.arrayContaining([expect.objectContaining({ title: "AeroPress Go", image, category: "kitchen" }), expect.objectContaining({ title: "Scarf", image: "", category: "" })]));
  });
});
