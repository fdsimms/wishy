import type { DB } from "./db.ts";

// Pictures for wishes added before a pasted link filled one in. The migration that made picture_fills listed them;
// each hourly sweep takes some, reads their store pages (through fetchPreview's guard, like "Fill in") and adds the
// picture. Each wish is tried once: a store that refuses leaves it with its drawing. Nobody is told, and the wish
// doesn't count as changed.

/** How many wishes one sweep looks up, so the stores aren't all read at once. */
export const FILLS_PER_SWEEP = 25;

/** A store's front page shows whatever it's selling today, not the wish. */
const isFrontPage = (url: string) => new URL(url).pathname === "/";

/** Adds what pictures it can, and returns how many. `read` is fetchPreview in the app, a stub in tests. */
export async function fillPictures(db: DB, read: (url: string) => Promise<{ image?: string | null }>): Promise<number> {
  // A wish that has a picture by now, or is gone, isn't waiting for one.
  db.prepare("DELETE FROM picture_fills WHERE item_id IN (SELECT id FROM items WHERE image != '' OR removed_at IS NOT NULL)").run();
  const items = db
    .prepare("SELECT i.id, i.links FROM picture_fills f JOIN items i ON i.id = f.item_id ORDER BY i.created_at DESC LIMIT ?")
    .all(FILLS_PER_SWEEP) as { id: string; links: string }[];
  let filled = 0;
  for (const item of items) {
    let image: string | null | undefined;
    for (const { url } of JSON.parse(item.links) as { url: string }[]) {
      try {
        if (!isFrontPage(url)) image = (await read(url)).image;
      } catch {
        // Refused or unreachable: try the wish's next link.
      }
      if (image) break;
    }
    // Reading takes seconds: leave a wish alone if its links or picture changed meanwhile, or it was removed.
    if (image) filled += Number(db.prepare("UPDATE items SET image = ? WHERE id = ? AND image = '' AND links = ? AND removed_at IS NULL").run(image, item.id, item.links).changes);
    db.prepare("DELETE FROM picture_fills WHERE item_id = ?").run(item.id);
  }
  return filled;
}
