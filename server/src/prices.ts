import type { DB } from "./db.ts";
import { type Email, price, priceDropEmail } from "./mail.ts";
import { type PushSender, notify } from "./push.ts";
import { stopLink } from "./reminders.ts";
import { getList, itemVisibleTo, person, viewableList } from "./views.ts";

// Watching prices. Once a day, the server reads the store page of every wish with a price and a link (the same read as
// "Check price now", through fetchPreview's guard), and tells the people getting one when it costs less than they last
// knew: the price on the list or, when it was already lower, the price as they said they're getting it, and after that the
// last drop they were told about. Only the people getting a wish hear about it, never its owner, only while they haven't
// bought it, and only until the day of the gift. A store that refuses (Amazon does) is tried again the next day. People
// who turned Wishy's reminders off get none of these.
//
// Which pages are read, when and in what order never depends on who is getting anything (THE RULE in views.ts): every wish
// is read the same way, and only once a sweep's pages are all read is it worked out who to tell.

const DAY = 86400_000;
/** How many store pages one sweep reads, so a busy day is spread over the hourly sweeps rather than read at once. */
export const PAGES_PER_SWEEP = 25;

/** Small changes aren't worth an email: it has to be at least 5% and $1 less. */
export const isDrop = (now: number, was: number) => was - now >= 100 && now <= was * 0.95;

export interface PriceWatchOptions {
  now: Date;
  webUrl: string;
  /** The app's time zone: emails only go from 9 in the morning. */
  tz: string;
  /** Reads a store page: fetchPreview in the app, a stub in tests. */
  read: (url: string) => Promise<{ priceCents?: number | null; available?: boolean }>;
  push?: PushSender;
}

/** A gift someone still has to buy, on `claims c`: the people who hear about its price. Takes today's date. */
const TO_BUY = "c.status = 'getting' AND c.reveal_on > ?";

/**
 * Gives everyone getting a wish a price to compare with (price_drops_told), and forgets it once they've bought it or
 * aren't getting it anymore. Someone new starts from the price on the list, or the last one read if that's lower, so
 * what it already cost when they said they're getting it isn't news.
 */
function startingPrices(db: DB, today: string) {
  db.prepare(
    `DELETE FROM price_drops_told WHERE NOT EXISTS (
       SELECT 1 FROM claims c JOIN claim_givers g ON g.claim_id = c.id
       WHERE c.item_id = price_drops_told.item_id AND g.user_id = price_drops_told.user_id AND ${TO_BUY})`,
  ).run(today);
  db.prepare(
    `INSERT INTO price_drops_told (item_id, user_id, cents)
     SELECT DISTINCT i.id, g.user_id, MIN(i.price_cents, COALESCE(p.cents, i.price_cents))
     FROM claims c JOIN claim_givers g ON g.claim_id = c.id JOIN items i ON i.id = c.item_id LEFT JOIN price_checks p ON p.item_id = i.id
     WHERE i.price_cents IS NOT NULL AND ${TO_BUY}
     ON CONFLICT (item_id, user_id) DO NOTHING`,
  ).run(today);
}

/** Reads the prices due a check, and returns the emails for any drops (pushes are sent here). Sending the emails is the caller's. */
export async function watchPrices(db: DB, opts: PriceWatchOptions): Promise<Email[]> {
  const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: opts.tz, hour: "numeric", hourCycle: "h23" }).format(opts.now));
  if (hour < 9 || hour >= 21) return [];
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: opts.tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(opts.now);
  startingPrices(db, today);

  // Nothing about claims belongs in here: not in what it picks, its order or its limit (see the top of this file).
  const due = new Date(opts.now.getTime() - DAY + 3600_000).toISOString();
  const items = db
    .prepare(
      `SELECT i.id, i.links FROM items i LEFT JOIN price_checks p ON p.item_id = i.id
       WHERE i.removed_at IS NULL AND i.draft = 0 AND i.price_cents IS NOT NULL AND i.links != '[]'
         AND EXISTS (SELECT 1 FROM lists l WHERE l.id IN (i.list_id, i.also_list_id) AND l.archived = 0)
         AND (p.checked_at IS NULL OR p.checked_at <= ?)
       ORDER BY p.checked_at IS NOT NULL, p.checked_at, i.id
       LIMIT ?`,
    )
    .all(due, PAGES_PER_SWEEP) as { id: string; links: string }[];

  const found: { id: string; links: string; url: string; cents: number }[] = [];
  for (const { id, links } of items) {
    const url = (JSON.parse(links) as { url: string }[])[0]?.url;
    if (!url) continue;
    let cents: number | null = null;
    try {
      const page = await opts.read(url);
      if (page.available !== false && page.priceCents != null) cents = page.priceCents;
    } catch {
      // Refused or unreachable: nothing to say today.
    }
    // Not when the wish was deleted or got another link while its page was read. A day with no price keeps the last one.
    db.prepare(
      `INSERT INTO price_checks (item_id, cents, checked_at) SELECT id, ?, ? FROM items WHERE id = ? AND links = ?
       ON CONFLICT (item_id) DO UPDATE SET cents = COALESCE(excluded.cents, cents), checked_at = excluded.checked_at`,
    ).run(cents, opts.now.toISOString(), id, links);
    if (cents != null) found.push({ id, links, url, cents });
  }

  // Only now that every page is read, so telling people never changes when one is. Reading takes a while, so each wish is
  // looked up as it is by now.
  const emails: Email[] = [];
  for (const { id, links, url, cents } of found) {
    const item = db
      .prepare("SELECT title, list_id, also_list_id FROM items WHERE id = ? AND links = ? AND removed_at IS NULL AND draft = 0")
      .get(id, links) as { title: string; list_id: string; also_list_id: string | null } | undefined;
    if (!item) continue;
    const host = getList(db, item.list_id)!;
    const partner = item.also_list_id ? getList(db, item.also_list_id)?.owner_id : undefined;
    const store = new URL(url).hostname.replace(/^www\./, "");
    const givers = db
      .prepare(
        `SELECT DISTINCT u.id, u.email, t.cents AS was FROM claims c JOIN claim_givers g ON g.claim_id = c.id JOIN users u ON u.id = g.user_id
         JOIN price_drops_told t ON t.item_id = c.item_id AND t.user_id = u.id
         WHERE c.item_id = ? AND ${TO_BUY} AND u.reminders = 1 AND u.kept = 0 AND u.name IS NOT NULL`,
      )
      .all(id, today) as { id: string; email: string; was: number }[];
    for (const g of givers) {
      // Someone the wish has since been kept from (or who now owns it, through a partner) hears nothing.
      if (g.id === host.owner_id || g.id === partner || !itemVisibleTo(db, id, g.id, host.owner_id)) continue;
      if (!isDrop(cents, g.was)) continue;
      db.prepare("UPDATE price_drops_told SET cents = ? WHERE item_id = ? AND user_id = ?").run(cents, id, g.id);
      // A wish on two partners' lists: the one this person can open.
      const list = getList(db, viewableList(db, g.id, item.list_id, item.also_list_id))!;
      const link = `${opts.webUrl}#/list/${list.id}`;
      emails.push(priceDropEmail(g.email, { title: item.title, for: person(db, list.owner_id).name, store, url }, cents, g.was, link, stopLink(db, opts.webUrl, g.id)));
      if (opts.push) await notify(db, opts.push, g.id, { title: `${item.title} costs less`, body: `${price(cents)} at ${store} today`, url: link });
    }
  }
  return emails;
}
