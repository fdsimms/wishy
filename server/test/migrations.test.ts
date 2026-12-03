import { describe, expect, it } from "vitest";
import { rmSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { openDb } from "../src/db.ts";

/** Undoes the migration for gifts on two lists and partners, so a test can run it again. */
function undoTwoLists(db: { exec: (sql: string) => void }) {
  // The OAuth tables came after it.
  db.exec("DROP TABLE oauth_tokens; DROP TABLE oauth_grants; DROP TABLE oauth_codes; DROP TABLE oauth_clients;");
  // Later migrations added to these tables, so they're undone first.
  db.exec("ALTER TABLE group_members DROP COLUMN accepted; ALTER TABLE items DROP COLUMN was_also_list_id; ALTER TABLE login_tokens DROP COLUMN invited_by;");
  db.exec("ALTER TABLE users DROP COLUMN pronouns;");
  db.exec("ALTER TABLE ideas DROP COLUMN price_cents; ALTER TABLE ideas DROP COLUMN note;");
  db.exec("DROP INDEX items_also_list; DROP INDEX claims_also_list; DROP TABLE partners;");
  db.exec("ALTER TABLE items DROP COLUMN wants_partner;");
  db.exec("ALTER TABLE items DROP COLUMN also_list_id; ALTER TABLE items DROP COLUMN also_position; ALTER TABLE claims DROP COLUMN also_list_id;");
}

// A deployed database remembers how many migrations it has run, so a migration added anywhere but the
// end of MIGRATIONS makes the next deploy skip it and re-run another (the server then fails to start).
describe("migrations", () => {
  it("bring a database that was set up before the sizes fields up to date", () => {
    // The database as it was deployed: 21 migrations run, with the sizes and likes columns not there yet.
    const db = openDb(":memory:");
    for (const c of ["shirt", "pants", "shoes", "jacket", "ring", "colors", "interests", "stores"]) db.exec(`ALTER TABLE users DROP COLUMN about_${c}`);
    // Later migrations ran in this copy too, so they're undone here to run again.
    db.exec("ALTER TABLE items DROP COLUMN either");
    db.exec("ALTER TABLE claims DROP COLUMN occasion_pick");
    db.exec("DROP TABLE kept_invites");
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
    const { family } = await import("./helpers.ts");
    const t = await family();
    const { json } = await t.frankie.call("PATCH", `/api/lists/${t.listId}`, { occasions: [{ name: "Birthday", revealOn: "2026-12-12" }] });
    const birthday = json.occasions[0].id as string;
    const { json: view } = await t.frankie.call("POST", `/api/lists/${t.listId}/items`, { title: "Shoes", occasion: birthday });
    const shoes = view.items.find((i: { title: string }) => i.title === "Shoes").id as string;
    await t.mum.call("POST", `/api/items/${shoes}/claim`);
    await t.mum.call("POST", `/api/items/${t.itemId}/claim`);
    const other = (await t.frankie.call("POST", "/api/lists", { title: "Other", revealOn: "2026-12-26" })).json.id as string;
    await t.frankie.call("POST", `/api/lists/${other}/items`, { title: "Plain" });

    // Run only that migration again, as a deploy would: the one after it is undone too.
    const { user_version } = t.db.prepare("PRAGMA user_version").get() as { user_version: number };
    const path = `${process.env.TMPDIR ?? "/tmp"}/wishy-either-${process.pid}.db`;
    t.db.exec(`VACUUM INTO '${path}'`);
    const old = new DatabaseSync(path);
    old.exec("DROP TABLE kept_invites");
    undoTwoLists(old);
    old.exec(`PRAGMA user_version = ${user_version - 9}`);
    old.close();
    const again = openDb(path);
    const claims = (id: string) => again.prepare("SELECT occasion_pick FROM claims WHERE item_id = ?").get(id) as { occasion_pick: string };
    expect(again.prepare("SELECT either, occasion_id FROM items WHERE id = ?").get(shoes)).toMatchObject({ either: 1, occasion_id: null });
    expect(claims(shoes).occasion_pick).toBe(birthday);
    expect(claims(t.itemId).occasion_pick).toBe("");
    expect(again.prepare("SELECT either FROM items WHERE list_id = ?").get(other)).toMatchObject({ either: 0 });
    again.close();
    for (const f of [path, `${path}-wal`, `${path}-shm`]) rmSync(f, { force: true });
  });
});
