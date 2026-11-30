import { describe, expect, it } from "vitest";
import { rmSync } from "node:fs";
import { openDb } from "../src/db.ts";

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
