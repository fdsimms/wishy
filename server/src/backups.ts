import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, statfsSync, statSync } from "node:fs";
import { join } from "node:path";
import type { DB } from "./db.ts";

// A copy of the database once a day, kept beside it on the same volume, so a bad migration, a mistaken
// delete or a corrupted file can be undone. It does not survive losing the volume itself. The copy is
// made with VACUUM INTO, which gives a consistent, compacted file while the app keeps running.

/** How many days of copies to keep unless BACKUP_KEEP says otherwise. */
export const DEFAULT_KEEP = 14;

/** Space left free after a copy, so the live database, on the same volume, can always keep growing. */
export const ROOM = 100 * 1024 * 1024;

const freeIn = (dir: string) => {
  const s = statfsSync(dir);
  return s.bavail * s.bsize;
};

const NAME = /^wishy-(\d{4}-\d{2}-\d{2})\.db$/;

/**
 * Makes today's copy in `dir` if there isn't one yet, then deletes all but the newest `keep`.
 * `today` is the app's own day (YYYY-MM-DD), so the day changes when the family's day does.
 * When the volume is short of room, the oldest copies go first, down to the newest one; with still no room for
 * another, it throws rather than fill the disk, since then nobody could save anything.
 * Answers the file it made, or null when today's copy already existed.
 */
export function backUp(db: DB, dir: string, today: string, keep: number = DEFAULT_KEEP, free: (dir: string) => number = freeIn): string | null {
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `wishy-${today}.db`);
  const copies = () => readdirSync(dir).filter((f) => NAME.test(f)).sort();
  let made: string | null = null;
  if (!existsSync(file)) {
    // Written under another name and renamed, so a copy that fails halfway is never mistaken for a good one.
    const partial = `${file}.partial`;
    rmSync(partial, { force: true });
    const { size } = db.prepare("SELECT page_count * page_size AS size FROM pragma_page_count, pragma_page_size").get() as { size: number };
    // Worked out before anything is deleted, so old copies never go for a new one that wouldn't fit anyway.
    let short = size + ROOM - free(dir);
    const going: string[] = [];
    for (const old of copies().slice(0, -1)) {
      if (short <= 0) break;
      going.push(old);
      short -= statSync(join(dir, old)).size;
    }
    if (short > 0) throw new Error("There isn't enough room on the volume for today's copy. Make the volume bigger.");
    for (const old of going) rmSync(join(dir, old), { force: true });
    try {
      db.prepare("VACUUM INTO ?").run(partial);
      renameSync(partial, file);
    } catch (e) {
      rmSync(partial, { force: true });
      throw e;
    }
    made = file;
  }
  const all = copies();
  for (const old of all.slice(0, Math.max(0, all.length - Math.max(1, keep)))) rmSync(join(dir, old), { force: true });
  return made;
}
