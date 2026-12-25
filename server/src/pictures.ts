import type { DB } from "./db.ts";
import { newId } from "./db.ts";
import { HttpError } from "./errors.ts";
import { canView, getList, itemShownTo } from "./views.ts";

/** Biggest picture the server keeps. The web app shrinks every photo to about 100 KB first, so this is only a backstop. */
export const MAX_PICTURE_BYTES = 1_000_000;

/** An item's `image` is either a store's https address or, for a picture someone added, this path. */
export const PICTURE_PATH = /^\/api\/pictures\/[A-Za-z0-9_-]{8,32}$/;

const isJpeg = (b: Uint8Array) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;

/** Refuses an upload that isn't one JPEG of a reasonable size. */
export function needJpeg(bytes: Uint8Array) {
  if (!bytes.length || bytes.length > MAX_PICTURE_BYTES) throw new HttpError(400, "That picture is too big. Try a smaller one.");
  if (!isJpeg(bytes)) throw new HttpError(400, "That doesn't look like a photo. Try a JPEG, PNG or HEIC picture.");
}

/** Keeps an uploaded picture and answers with the path to put in an item's `image`. Only JPEG: the web app converts every photo to one, which also drops its location data. */
export function addPicture(db: DB, userId: string, bytes: Uint8Array, now: Date): string {
  needJpeg(bytes);
  const id = newId();
  db.prepare("INSERT INTO pictures (id, user_id, data, created_at) VALUES (?, ?, ?, ?)").run(id, userId, bytes, now.toISOString());
  return `/api/pictures/${id}`;
}

/**
 * A picture's bytes for someone allowed to see it: whoever added it (so they can preview it before saving),
 * or anyone who can see an item that uses it, by the same rules as the item (drafts and kept items included).
 * Anyone else gets the same answer as for a picture that doesn't exist.
 */
export function pictureFor(db: DB, userId: string, id: string): Uint8Array {
  const row = db.prepare("SELECT user_id, data FROM pictures WHERE id = ?").get(id) as { user_id: string; data: Uint8Array } | undefined;
  const gone = new HttpError(404, "That picture isn't there anymore.");
  if (!row) throw gone;
  if (row.user_id === userId) return row.data;
  const users = db.prepare("SELECT id, list_id, also_list_id FROM items WHERE image = ? AND removed_at IS NULL").all(`/api/pictures/${id}`) as { id: string; list_id: string; also_list_id: string | null }[];
  for (const it of users) {
    // An item on two lists shows its picture to whoever sees either one.
    for (const listId of [it.list_id, it.also_list_id]) {
      const list = listId ? getList(db, listId) : undefined;
      if (list && canView(db, list, userId) && itemShownTo(db, it.id, userId, list)) return row.data;
    }
  }
  throw gone;
}

/** Deletes pictures no item uses, once they're a day old (one added in a sheet that was then closed, or on an item since deleted). */
export function sweepPictures(db: DB, now: Date): number {
  const cutoff = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
  const r = db.prepare("DELETE FROM pictures WHERE created_at < ? AND NOT EXISTS (SELECT 1 FROM items WHERE items.image = '/api/pictures/' || pictures.id)").run(cutoff);
  return Number(r.changes);
}
