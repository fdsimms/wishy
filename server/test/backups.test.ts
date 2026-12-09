import { mkdtempSync, readdirSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { backUp } from "../src/backups.ts";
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
});
