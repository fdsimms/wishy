import { mkdtempSync, readdirSync, writeFileSync, existsSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { backUp, ROOM } from "../src/backups.ts";
import { openDb } from "../src/db.ts";

// A daily copy of the database on the same volume.

const setup = () => {
  const dir = mkdtempSync(join(tmpdir(), "wishy-backups-"));
  const db = openDb(":memory:");
  db.prepare("INSERT INTO users (id, email, name, created_at) VALUES ('u1', 'a@example.com', 'Ann', '2026-12-01T00:00:00Z')").run();
  return { dir, db };
};

describe("backUp", () => {
  it("writes a copy that opens and holds what the database held", () => {
    const { dir, db } = setup();
    const file = backUp(db, dir, "2026-12-09");
    expect(file).toBe(join(dir, "wishy-2026-12-09.db"));
    const copy = new DatabaseSync(file!, { readOnly: true });
    expect(copy.prepare("SELECT name FROM users").all()).toEqual([{ name: "Ann" }]);
    copy.close();
  });

  it("makes one copy a day, however often it runs", () => {
    const { dir, db } = setup();
    expect(backUp(db, dir, "2026-12-09")).not.toBeNull();
    expect(backUp(db, dir, "2026-12-09")).toBeNull();
    expect(readdirSync(dir)).toEqual(["wishy-2026-12-09.db"]);
  });

  it("keeps the newest copies and deletes the rest, leaving other files alone", () => {
    const { dir, db } = setup();
    writeFileSync(join(dir, "notes.txt"), "mine");
    for (const day of ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"]) backUp(db, dir, day, 3);
    expect(readdirSync(dir).sort()).toEqual(["notes.txt", "wishy-2026-12-02.db", "wishy-2026-12-03.db", "wishy-2026-12-04.db"]);
  });

  it("never deletes the only copy, and leaves no partial file", () => {
    const { dir, db } = setup();
    backUp(db, dir, "2026-12-09", 0);
    expect(existsSync(join(dir, "wishy-2026-12-09.db"))).toBe(true);
    expect(readdirSync(dir).some((f) => f.endsWith(".partial"))).toBe(false);
  });

  it("deletes the oldest copies to make room, and never the newest", () => {
    const { dir, db } = setup();
    for (const day of ["2026-12-01", "2026-12-02", "2026-12-03"]) backUp(db, dir, day);
    // What a copy needs is measured from the live database, which can take a page more or less than a copy of it.
    const { size } = db.prepare("SELECT page_count * page_size AS size FROM pragma_page_count, pragma_page_size").get() as { size: number };
    // One byte short of what a copy needs, so one old copy has to go.
    expect(backUp(db, dir, "2026-12-04", 14, () => size + ROOM - 1)).not.toBeNull();
    expect(readdirSync(dir).sort()).toEqual(["wishy-2026-12-02.db", "wishy-2026-12-03.db", "wishy-2026-12-04.db"]);
  });

  it("makes no copy, and deletes none, when there'd be no room even then", () => {
    const { dir, db } = setup();
    for (const day of ["2026-12-01", "2026-12-02"]) backUp(db, dir, day);
    expect(() => backUp(db, dir, "2026-12-03", 14, () => 0)).toThrow("enough room");
    expect(readdirSync(dir).sort()).toEqual(["wishy-2026-12-01.db", "wishy-2026-12-02.db"]);
  });
});
