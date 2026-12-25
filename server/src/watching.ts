import type { DB } from "./db.ts";
import { type Mailer, newItemsEmail, sendOrLog } from "./mail.ts";
import { type PushSender, notify } from "./push.ts";
import { DONE_BUYING, getList, canView, itemVisibleTo, person, pronounsOf, todayIn } from "./views.ts";

// Two private things a gifter can say about a list: "email me when new things go on it" and "I'm done
// buying for them". Only that person ever sees either (the owner never does, and neither do the other
// gifters), and the owner learns nothing from the emails, which only go to the watcher.

/** How long a list has to stay unchanged before its new items are emailed, so a pile added one by one is one email. */
export const QUIET_MINUTES = 10;

/**
 * Notes that an item just went on a list (added, turned from a draft into a wish, or put on a partner's list too), for
 * the next sweep and for the weekly email (reminders.ts), which goes by this rather than by when the item was made.
 */
export function announceItem(db: DB, listId: string, itemId: string, at: string) {
  db.prepare("INSERT OR REPLACE INTO item_listed (item_id, list_id, listed_at) VALUES (?, ?, ?)").run(itemId, listId, at);
  db.prepare("INSERT OR REPLACE INTO item_news (item_id, list_id, listed_at) VALUES (?, ?, ?)").run(itemId, listId, at);
}

/**
 * Emails each person watching a list, who isn't done buying for it, one note about what went on it
 * since they started watching. Only for lists that have been quiet for QUIET_MINUTES, and only about
 * items that person can see (an item kept from them, a draft, or one since removed isn't mentioned).
 * Returns how many emails it sent. A failed send is logged and not retried.
 */
export async function sendNewItemNotices(db: DB, mailer: Mailer, opts: { now: Date; tz: string; webUrl: string; push?: PushSender }): Promise<number> {
  const cutoff = new Date(opts.now.getTime() - QUIET_MINUTES * 60_000).toISOString();
  const quiet = db.prepare("SELECT list_id FROM item_news GROUP BY list_id HAVING MAX(listed_at) <= ?").all(cutoff) as { list_id: string }[];
  const emails: Parameters<Mailer["send"]>[0][] = [];
  const pushes: { userId: string; title: string; body: string; url: string }[] = [];

  for (const { list_id } of quiet) {
    const list = getList(db, list_id);
    const news = db
      .prepare(
        `SELECT n.item_id, n.listed_at, i.title FROM item_news n JOIN items i ON i.id = n.item_id
         WHERE n.list_id = ? AND i.removed_at IS NULL AND i.draft = 0 ORDER BY n.listed_at, n.rowid`,
      )
      .all(list_id) as { item_id: string; listed_at: string; title: string }[];
    if (list && news.length) {
      const watchers = db
        .prepare(
          `SELECT b.user_id, b.watching_since, u.email FROM buying_status b JOIN users u ON u.id = b.user_id
           WHERE b.list_id = ? AND b.watching_since IS NOT NULL AND NOT ${DONE_BUYING}`,
        )
        .all(list_id, todayIn(opts.tz, opts.now)) as { user_id: string; watching_since: string; email: string }[];
      for (const w of watchers) {
        if (w.user_id === list.owner_id || !canView(db, list, w.user_id)) continue;
        const titles = news.filter((n) => n.listed_at >= w.watching_since && itemVisibleTo(db, n.item_id, w.user_id, list.owner_id)).map((n) => n.title);
        if (titles.length) {
          const owner = person(db, list.owner_id).name;
          pushes.push({ userId: w.user_id, title: `New on ${owner}'s list`, body: titles.length === 1 ? titles[0] : `${titles.length} new wishes`, url: `${opts.webUrl}#/list/${list_id}` });
        }
        if (titles.length) emails.push(newItemsEmail(w.email, person(db, list.owner_id).name, list.title, titles, `${opts.webUrl}#/list/${list_id}`, pronounsOf(db, list.owner_id)));
      }
    }
    db.prepare("DELETE FROM item_news WHERE list_id = ?").run(list_id);
  }

  if (opts.push) for (const p of pushes) await notify(db, opts.push, p.userId, { title: p.title, body: p.body, url: p.url });

  let sent = 0;
  for (const email of emails) {
    if (await sendOrLog(mailer, email)) sent++;
  }
  return sent;
}
