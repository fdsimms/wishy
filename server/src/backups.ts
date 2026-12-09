import { existsSync, mkdirSync, readdirSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import type { DB } from "./db.ts";

// A copy of the database once a day, kept beside it on the same volume, so a bad migration, a mistaken
// delete or a corrupted file can be undone. It does not survive losing the volume itself. The copy is
// made with VACUUM INTO, which gives a consistent, compacted file while the app keeps running.

/** How many days of copies to keep unless BACKUP_KEEP says otherwise. */
export const DEFAULT_KEEP = 14;

const NAME = /^wishy-(\d{4}-\d{2}-\d{2})\.db$/;

/**
 * Makes today's copy in `dir` if there isn't one yet, then deletes all but the newest `keep`.
 * `today` is the app's own day (YYYY-MM-DD), so the day changes when the family's day does.
 * Answers the file it made, or null when today's copy already existed.
 */
export function backUp(db: DB, dir: string, today: string, keep: number = DEFAULT_KEEP): string | null {
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `wishy-${today}.db`);
  let made: string | null = null;
  if (!existsSync(file)) {
    // Written under another name and renamed, so a copy that fails halfway is never mistaken for a good one.
    const partial = `${file}.partial`;
    rmSync(partial, { force: true });
    try {
      db.prepare("VACUUM INTO ?").run(partial);
      renameSync(partial, file);
    } catch (e) {
      rmSync(partial, { force: true });
      throw e;
    }
    made = file;
  }
  const copies = readdirSync(dir).filter((f) => NAME.test(f)).sort();
  for (const old of copies.slice(0, Math.max(0, copies.length - Math.max(1, keep)))) rmSync(join(dir, old), { force: true });
  return made;
}
