import { describe, expect, it } from "vitest";
import { rmSync } from "node:fs";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { MIGRATIONS, openDb } from "../src/db.ts";
import { AFTER_GIFTS_FOR_MANY, UNDO_AFTER_GIFTS_FOR_MANY, UNDO_GIFTS_FOR_MANY, UNDO_PLANS } from "./helpers.ts";

/**
 * One short hash per entry of MIGRATIONS: of its SQL, or for a function, of the schema it leaves
 * behind (a function's own source text changes with the build tool, so it can't be hashed).
 */
function fingerprints(): string[] {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const out = MIGRATIONS.map((m) => {
    let text: string;
    if (typeof m === "string") {
      text = "sql:" + m.replace(/\s+/g, " ").trim();
    } else {
      m(db);
      const rows = db.prepare("SELECT type, name, sql FROM sqlite_master ORDER BY type, name").all();
      text = "fn:" + JSON.stringify(rows);
    }
    if (typeof m === "string") db.exec(m);
    return createHash("sha256").update(text).digest("hex").slice(0, 12);
  });
  db.close();
  return out;
}

// Every migration that has shipped, in order. A deployed database only remembers how many it has
// run, so a shipped entry that changes or moves is skipped or run twice there. When you add a
// migration at the end of MIGRATIONS, append the hash this test prints for it, at the end.
const SHIPPED = [
  "1bef2f321307", // 0
  "efca9e9ca3b6", // 1
  "a8f2b5e3ddbc", // 2
  "4c1505a8235b", // 3
  "c354578be1c2", // 4
  "dbe0e25ee114", // 5
  "c09492506ecf", // 6
  "008416af8c9a", // 7
  "6c8df15cdd6c", // 8
  "f6e0182b4ec1", // 9
  "deb58b46bca0", // 10
  "72bed60077f3", // 11
  "92fa17b95bd6", // 12
  "40f844cc3848", // 13
  "1b5deebcce88", // 14
  "06b15305affe", // 15
  "96cd61b36453", // 16
  "d0ccd79fc090", // 17
  "9975a40e4ad9", // 18
  "e5b27704c915", // 19
  "04db425a93ab", // 20
  "0f16ba567a64", // 21
  "3e87ebec5592", // 22
  "9e9b1bb9328e", // 23
  "049af21d3b60", // 24
  "110c54a93af5", // 25
  "55aaa2bed8a3", // 26
  "d7ce86bfa142", // 27
  "2e777cae2183", // 28
  "8bd3731364c9", // 29
  "d0899f4cbfee", // 30
  "d7facfee2243", // 31
  "f0e425750360", // 32
  "02fcd0dc5a96", // 33
  "f6c964774fc1", // 34
  "70b7a141eef0", // 35
  "19c7913a41d7", // 36
  "b5207c533ea2", // 37
  "1b04af48e31a", // 38
  "900e24371911", // 39
  "f34514de86a9", // 40
  "890c05d4f539", // 41
  "77c90ff9b239", // 42
  "cbfd8eeca60f", // 43
  "7862bbc83422", // 44
  "5455cdaa3cbe", // 45
  "7e39bce5be17", // 46
  "be81eb6d21d6", // 47
  "ac540fa178e1", // 48
];

describe("MIGRATIONS", () => {
  it("still starts with every shipped migration, unchanged and in order", () => {
    const now = fingerprints();
    expect(now.length, "A shipped migration was removed from MIGRATIONS. They are never removed.").toBeGreaterThanOrEqual(SHIPPED.length);
    SHIPPED.forEach((hash, i) => {
      expect(now[i], `MIGRATIONS[${i}] is not the migration that shipped there: it was edited, or a new one was put before it. Put the original back and add any change as a new entry at the end.`).toBe(hash);
    });
    const added = now.slice(SHIPPED.length);
    expect(added, `MIGRATIONS has ${added.length} new entr${added.length === 1 ? "y" : "ies"} at the end (index ${SHIPPED.length} on). Check that's where it belongs, then append to SHIPPED in server/test/migrations.test.ts: ${added.map((h) => `"${h}",`).join(" ")}`).toEqual([]);
  });
});

/** Undoes the migration for gifts on two lists and partners, so a test can run it again. */
function undoTwoLists(db: { exec: (sql: string) => void }) {
  // The OAuth tables came after it.
  db.exec("DROP TABLE oauth_tokens; DROP TABLE oauth_grants; DROP TABLE oauth_codes; DROP TABLE oauth_clients;");
  // Gifts for any number of people came later still, and already took claims.also_list_id and its index away.
  db.exec("DROP TABLE claim_also; ALTER TABLE claims DROP COLUMN private;");
  // Later migrations added to these tables, so they're undone first.
  db.exec("ALTER TABLE group_members DROP COLUMN accepted; ALTER TABLE items DROP COLUMN was_also_list_id; ALTER TABLE login_tokens DROP COLUMN invited_by;");
  db.exec("ALTER TABLE users DROP COLUMN pronouns;");
  db.exec("ALTER TABLE claims DROP COLUMN how;");
  db.exec("ALTER TABLE ideas DROP COLUMN price_cents; ALTER TABLE ideas DROP COLUMN note;");
  db.exec("DROP INDEX items_also_list; DROP TABLE partners;");
  db.exec("ALTER TABLE items DROP COLUMN wants_partner;");
  db.exec("ALTER TABLE items DROP COLUMN also_list_id; ALTER TABLE items DROP COLUMN also_position;");
}

// A deployed database remembers how many migrations it has run, so a migration added anywhere but the
// end of MIGRATIONS makes the next deploy skip it and re-run another (the server then fails to start).
describe("migrations", () => {
  it("bring a database that was set up before the sizes fields up to date", () => {
    // The database as it was deployed: 21 migrations run, with the sizes and likes columns not there yet.
    const db = openDb(":memory:");
    for (const c of ["shirt", "pants", "shoes", "jacket", "ring", "colors", "interests", "stores"]) db.exec(`ALTER TABLE users DROP COLUMN about_${c}`);
    // Later migrations ran in this copy too, so they're undone here to run again.
    db.exec(UNDO_AFTER_GIFTS_FOR_MANY);
    db.exec("ALTER TABLE items DROP COLUMN either");
    db.exec("ALTER TABLE claims DROP COLUMN occasion_pick");
    db.exec("DROP TABLE kept_invites");
    db.exec("DROP TABLE push_subscriptions");
    undoTwoLists(db);
    db.exec("PRAGMA user_version = 21");
    const path = `${process.env.TMPDIR ?? "/tmp"}/wishy-migration-${process.pid}.db`;
    db.exec(`VACUUM INTO '${path}'`);
    const again = openDb(path);
    const columns = (again.prepare("PRAGMA table_info(users)").all() as { name: string }[]).map((c) => c.name);
    expect(columns).toContain("about_shirt");
    expect(columns).toContain("about_stores");
    again.close();
    for (const f of [path, `${path}-wal`, `${path}-shm`]) rmSync(f, { force: true });
  });
});

describe("the migration that makes every item on a list with other occasions 'either day'", () => {
  it("keeps the day of gifts already taken and leaves lists without other occasions alone", async () => {
    const { setup } = await import("./helpers.ts");
    const t = setup();
    const frankie = t.person("Frankie");
    const mum = t.person("Mum");
    const now = "2026-11-01T00:00:00.000Z";
    // Rows as that version of the app wrote them.
    const list = t.db.prepare("INSERT INTO lists (id, owner_id, title, reveal_on, created_at) VALUES (?, ?, ?, '2026-12-26', ?)");
    list.run("main", frankie.id, "Christmas 2026", now);
    list.run("other", frankie.id, "Other", now);
    t.db.prepare("INSERT INTO occasions (id, list_id, name, reveal_on, created_at) VALUES ('bday', 'main', 'Birthday', '2026-12-12', ?)").run(now);
    const item = t.db.prepare("INSERT INTO items (id, list_id, title, occasion_id, priority, position, created_at, updated_at) VALUES (?, ?, ?, ?, 'like', 0, ?, ?)");
    item.run("shoes", "main", "Shoes", "bday", now, now);
    item.run("press", "main", "AeroPress Go", null, now, now);
    item.run("plain", "other", "Plain", null, now, now);
    for (const id of ["shoes", "press"]) {
      t.db.prepare("INSERT INTO claims (id, list_id, item_id, status, created_at) VALUES (?, 'main', ?, 'getting', ?)").run(`${id}-claim`, id, now);
      t.db.prepare("INSERT INTO claim_givers (claim_id, user_id) VALUES (?, ?)").run(`${id}-claim`, mum.id);
    }
    const shoes = "shoes";
    const birthday = "bday";

    // Run only that migration again, as a deploy would: the one after it is undone too.
    const { user_version } = t.db.prepare("PRAGMA user_version").get() as { user_version: number };
    const path = `${process.env.TMPDIR ?? "/tmp"}/wishy-either-${process.pid}.db`;
    t.db.exec(`VACUUM INTO '${path}'`);
    const old = new DatabaseSync(path);
    old.exec(UNDO_AFTER_GIFTS_FOR_MANY);
    old.exec("DROP TABLE kept_invites");
    old.exec("DROP TABLE push_subscriptions");
    undoTwoLists(old);
    old.exec(`PRAGMA user_version = ${user_version - 12 - AFTER_GIFTS_FOR_MANY}`);
    old.close();
    const again = openDb(path);
    const claims = (id: string) => again.prepare("SELECT occasion_pick FROM claims WHERE item_id = ?").get(id) as { occasion_pick: string };
    expect(again.prepare("SELECT either, occasion_id FROM items WHERE id = ?").get(shoes)).toMatchObject({ either: 1, occasion_id: null });
    expect(claims(shoes).occasion_pick).toBe(birthday);
    expect(claims("press").occasion_pick).toBe("");
    expect(again.prepare("SELECT either FROM items WHERE list_id = ?").get("other")).toMatchObject({ either: 0 });
    again.close();
    for (const f of [path, `${path}-wal`, `${path}-shm`]) rmSync(f, { force: true });
  });
});

describe("the migration for gifts for any number of people", () => {
  it("keeps each gift for two people for both of them, and starts every gift shown to the others", () => {
    const db = openDb(":memory:");
    const now = new Date().toISOString();
    for (const id of ["mom", "dad", "kid"]) db.prepare("INSERT INTO users (id, email, name, created_at) VALUES (?, ?, ?, ?)").run(id, `${id}@example.com`, id, now);
    for (const id of ["mom", "dad"]) db.prepare("INSERT INTO lists (id, owner_id, title, created_at) VALUES (?, ?, 'Christmas', ?)").run(`${id}-list`, id, now);
    // The database as deployed before it: one column for the second person, and no way to keep a gift private.
    db.exec(UNDO_AFTER_GIFTS_FOR_MANY);
    db.exec(UNDO_GIFTS_FOR_MANY);
    db.exec(`PRAGMA user_version = ${MIGRATIONS.length - 1 - AFTER_GIFTS_FOR_MANY}`);
    db.prepare("INSERT INTO claims (id, list_id, also_list_id, title, status, created_at) VALUES ('both', 'mom-list', 'dad-list', 'Spa day', 'bought', ?)").run(now);
    db.prepare("INSERT INTO claims (id, list_id, title, status, created_at) VALUES ('one', 'mom-list', 'Scarf', 'bought', ?)").run(now);
    const path = `${process.env.TMPDIR ?? "/tmp"}/wishy-many-${process.pid}.db`;
    db.exec(`VACUUM INTO '${path}'`);
    const again = openDb(path);
    expect(again.prepare("SELECT claim_id, list_id FROM claim_also").all()).toEqual([{ claim_id: "both", list_id: "dad-list" }]);
    expect(again.prepare("SELECT id, private FROM claims ORDER BY id").all()).toEqual([
      { id: "both", private: 0 },
      { id: "one", private: 0 },
    ]);
    expect((again.prepare("PRAGMA table_info(claims)").all() as { name: string }[]).map((c) => c.name)).not.toContain("also_list_id");
    again.close();
    for (const f of [path, `${path}-wal`, `${path}-shm`]) rmSync(f, { force: true });
  });
});

describe("the migration that remembers everyone whose list a wish has been on", () => {
  it("starts with both people for a wish on two lists, or that came off one, and nobody for the rest", () => {
    const db = openDb(":memory:");
    const now = new Date().toISOString();
    for (const id of ["ann", "ben"]) {
      db.prepare("INSERT INTO users (id, email, name, created_at) VALUES (?, ?, ?, ?)").run(id, `${id}@example.com`, id, now);
      db.prepare("INSERT INTO lists (id, owner_id, title, created_at) VALUES (?, ?, 'Wishlist', ?)").run(`${id}-list`, id, now);
    }
    const item = db.prepare("INSERT INTO items (id, list_id, also_list_id, was_also_list_id, title, priority, position, created_at, updated_at) VALUES (?, 'ann-list', ?, ?, 'x', 'like', 0, ?, ?)");
    item.run("both", "ben-list", null, now, now);
    item.run("was", null, "ben-list", now, now);
    item.run("gone", null, "a-deleted-list", now, now);
    item.run("ann-only", null, null, now, now);
    db.exec("DROP TABLE item_owners");
    db.exec(MIGRATIONS[44] as string);
    expect(db.prepare("SELECT item_id || ' ' || user_id AS row FROM item_owners ORDER BY row").all().map((r) => (r as { row: string }).row)).toEqual(["both ann", "both ben", "gone ann", "was ann", "was ben"]);
  });
});

describe("the migration from a list for each Christmas to one list each", () => {
  it("keeps every gift hidden until the day it was going to show, and puts away older Christmas lists", async () => {
    const { setup } = await import("./helpers.ts");
    const t = setup();
    const frankie = t.person("Frankie");
    const mum = t.person("Mum");
    const now = "2025-11-01T00:00:00.000Z";
    const list = t.db.prepare("INSERT INTO lists (id, owner_id, title, reveal_on, created_at) VALUES (?, ?, ?, ?, ?)");
    list.run("last", frankie.id, "Christmas 2025", "2025-12-26", now);
    list.run("this", frankie.id, "Christmas 2026", "2026-12-26", now);
    list.run("never", mum.id, "Someday", null, now);
    t.db.prepare("INSERT INTO occasions (id, list_id, name, reveal_on, created_at) VALUES ('bday', 'this', 'Birthday', '2026-12-12', ?)").run(now);
    const item = t.db.prepare("INSERT INTO items (id, list_id, title, occasion_id, either, priority, position, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'like', 0, ?, ?)");
    item.run("old", "last", "Old", null, 0, now, now);
    item.run("shoes", "this", "Shoes", "bday", 0, now, now);
    item.run("press", "this", "Press", null, 0, now, now);
    item.run("either", "this", "Either", null, 1, now, now);
    item.run("kept", "never", "Kept", null, 0, now, now);
    const claim = t.db.prepare("INSERT INTO claims (id, list_id, item_id, status, occasion_pick, created_at) VALUES (?, ?, ?, 'getting', ?, ?)");
    claim.run("c-old", "last", "old", null, now);
    claim.run("c-shoes", "this", "shoes", null, now);
    claim.run("c-press", "this", "press", null, now);
    claim.run("c-either", "this", "either", "bday", now);
    claim.run("c-kept", "never", "kept", null, now);

    const path = `${process.env.TMPDIR ?? "/tmp"}/wishy-onelist-${process.pid}.db`;
    t.db.exec(`VACUUM INTO '${path}'`);
    const old = new DatabaseSync(path);
    old.exec(
      "ALTER TABLE users DROP COLUMN birthday; ALTER TABLE users DROP COLUMN christmas; ALTER TABLE occasions DROP COLUMN on_date; ALTER TABLE occasions DROP COLUMN yearly; ALTER TABLE claims DROP COLUMN reveal_on; ALTER TABLE claims DROP COLUMN for_name; ALTER TABLE lists DROP COLUMN archived; ALTER TABLE buying_status DROP COLUMN done_until; ALTER TABLE draws DROP COLUMN name; ALTER TABLE users DROP COLUMN paper; ALTER TABLE users DROP COLUMN ribbon; DROP TABLE picture_fills;",
    );
    old.exec(UNDO_PLANS);
    old.exec(`PRAGMA user_version = ${MIGRATIONS.length - 10}`);
    old.close();
    const again = openDb(path);
    expect(again.prepare("SELECT id, reveal_on, for_name FROM claims ORDER BY id").all()).toEqual([
      { id: "c-either", reveal_on: "2026-12-12", for_name: "Birthday" },
      { id: "c-kept", reveal_on: null, for_name: "Christmas" },
      { id: "c-old", reveal_on: "2025-12-26", for_name: "Christmas" },
      { id: "c-press", reveal_on: "2026-12-26", for_name: "Christmas" },
      { id: "c-shoes", reveal_on: "2026-12-12", for_name: "Birthday" },
    ]);
    expect(again.prepare("SELECT id, title, archived FROM lists ORDER BY id").all()).toEqual([
      { id: "last", title: "Christmas 2025", archived: 1 },
      { id: "never", title: "Someday", archived: 0 },
      { id: "this", title: "Wishlist", archived: 0 },
    ]);
    expect(again.prepare("SELECT on_date FROM occasions WHERE id = 'bday'").get()).toEqual({ on_date: "2026-12-11" });
    again.close();
    for (const f of [path, `${path}-wal`, `${path}-shm`]) rmSync(f, { force: true });
  });
});
