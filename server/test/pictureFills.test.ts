import { rmSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { MIGRATIONS, openDb } from "../src/db.ts";
import { FILLS_PER_SWEEP, fillPictures } from "../src/pictureFills.ts";
import { UNDO_PLANS, family } from "./helpers.ts";

const LINK = "https://www.rei.com/product/aeropress-go";
const PICTURE = "https://cdn.example.com/aeropress.jpg";

/** Frankie's AeroPress has a link and no picture, and is waiting for one. */
async function waiting() {
  const t = await family();
  t.db.prepare("INSERT INTO picture_fills (item_id) VALUES (?)").run(t.itemId);
  const item = () => ({ ...(t.db.prepare("SELECT image, updated_at FROM items WHERE id = ?").get(t.itemId) as { image: string; updated_at: string }) });
  const left = () => (t.db.prepare("SELECT COUNT(*) AS n FROM picture_fills").get() as { n: number }).n;
  return { ...t, item, left };
}

describe("pictures for wishes added before links brought their own", () => {
  it("adds the store's picture once, and the wish doesn't count as changed", async () => {
    const t = await waiting();
    const before = t.item();
    const read: string[] = [];
    const store = async (url: string) => (read.push(url), { image: PICTURE });
    expect(await fillPictures(t.db, store)).toBe(1);
    expect(t.item()).toEqual({ image: PICTURE, updated_at: before.updated_at });
    // Frankie takes the picture off. It stays off.
    t.db.prepare("UPDATE items SET image = '' WHERE id = ?").run(t.itemId);
    expect(await fillPictures(t.db, store)).toBe(0);
    expect(read).toEqual([LINK]);
    expect(t.item().image).toBe("");
  });

  it("tries the wish's other links when a store refuses, never a store's front page, and gives up after one go", async () => {
    const t = await waiting();
    const links = ["https://refuses.example.com/p/1", "https://shop.example.com/", "https://bare.example.com/p/2"];
    t.db.prepare("UPDATE items SET links = ? WHERE id = ?").run(JSON.stringify(links.map((url) => ({ url }))), t.itemId);
    const read: string[] = [];
    const store = async (url: string) => {
      read.push(url);
      if (url.includes("refuses")) throw new Error("403");
      return { image: null };
    };
    expect(await fillPictures(t.db, store)).toBe(0);
    expect(read).toEqual([links[0], links[2]]);
    expect(t.left()).toBe(0);
  });

  it("leaves a wish alone when its owner changed it while the store was being read", async () => {
    const own = await waiting();
    const theirs = "https://cdn.example.com/theirs.jpg";
    await fillPictures(own.db, async () => {
      own.db.prepare("UPDATE items SET image = ? WHERE id = ?").run(theirs, own.itemId);
      return { image: PICTURE };
    });
    expect(own.item().image).toBe(theirs);

    const moved = await waiting();
    await fillPictures(moved.db, async () => {
      moved.db.prepare("UPDATE items SET links = '[]' WHERE id = ?").run(moved.itemId);
      return { image: PICTURE };
    });
    expect(moved.item().image).toBe("");
  });

  it("doesn't read the store for a wish that has a picture by now or was removed", async () => {
    const t = await waiting();
    t.db.prepare("UPDATE items SET removed_at = '2026-12-01' WHERE id = ?").run(t.itemId);
    expect(await fillPictures(t.db, async () => expect.fail("read the store"))).toBe(0);
    expect(t.left()).toBe(0);
  });

  it("reads a few at a time", async () => {
    const t = await waiting();
    const add = t.db.prepare("INSERT INTO items (id, list_id, title, priority, links, position, created_at, updated_at) SELECT ?, list_id, title, priority, links, position, created_at, updated_at FROM items WHERE id = ?");
    for (let i = 0; i < FILLS_PER_SWEEP; i++) {
      add.run(`more-${i}`, t.itemId);
      t.db.prepare("INSERT INTO picture_fills (item_id) VALUES (?)").run(`more-${i}`);
    }
    expect(await fillPictures(t.db, async () => ({ image: PICTURE }))).toBe(FILLS_PER_SWEEP);
    expect(await fillPictures(t.db, async () => ({ image: PICTURE }))).toBe(1);
  });

  it("is only for wishes that were there with a link and no picture when it was added", async () => {
    const t = await family();
    const add = t.db.prepare("INSERT INTO items (id, list_id, title, priority, links, image, position, removed_at, created_at, updated_at) SELECT ?, list_id, title, priority, ?, ?, position, ?, created_at, updated_at FROM items WHERE id = ?");
    add.run("pictured", `[{"url":"${LINK}"}]`, PICTURE, null, t.itemId);
    add.run("no-link", "[]", "", null, t.itemId);
    add.run("removed", `[{"url":"${LINK}"}]`, "", "2026-12-01", t.itemId);
    const path = `${process.env.TMPDIR ?? "/tmp"}/wishy-fills-${process.pid}.db`;
    t.db.exec(`VACUUM INTO '${path}'`);
    const old = new DatabaseSync(path);
    old.exec(`${UNDO_PLANS} DROP TABLE picture_fills; PRAGMA user_version = ${MIGRATIONS.length - 5}`);
    old.close();
    const again = openDb(path);
    expect(again.prepare("SELECT item_id FROM picture_fills").all()).toEqual([{ item_id: t.itemId }]);
    again.close();
    for (const f of [path, `${path}-wal`, `${path}-shm`]) rmSync(f, { force: true });
  });
});
