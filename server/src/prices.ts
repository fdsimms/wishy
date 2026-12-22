import type { DB } from "./db.ts";
import { type Email, price, priceDropEmail } from "./mail.ts";
import { type PushSender, notify } from "./push.ts";
import { stopLink } from "./reminders.ts";
import { getList, itemVisibleTo, person } from "./views.ts";

// Watching prices. Once a day, the server reads the store page of each wish someone said they're getting and hasn't
// bought yet (the same read as "Check price now", through fetchPreview's guard), and tells each of them when it costs
// less than they last knew: the price on the list, or the last drop they were told about. Only the people getting
// a wish hear about it, never its owner, and only until the day of the gift they're getting. A store that refuses (Amazon
// does) is tried again the next day. People who turned Wishy's reminders off get none of these.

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

/** Reads the prices due a check, and returns the emails for any drops (pushes are sent here). Sending the emails is the caller's. */
export async function watchPrices(db: DB, opts: PriceWatchOptions): Promise<Email[]> {
  const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: opts.tz, hour: "numeric", hourCycle: "h23" }).format(opts.now));
  if (hour < 9 || hour >= 21) return [];
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: opts.tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(opts.now);
  const due = new Date(opts.now.getTime() - DAY + 3600_000).toISOString();
  const items = db
    .prepare(
      `SELECT DISTINCT i.id, i.title, i.links, i.price_cents, i.list_id, i.also_list_id FROM items i
       JOIN claims c ON c.item_id = i.id AND c.status = 'getting'
       JOIN lists l ON l.id = i.list_id
       LEFT JOIN price_checks p ON p.item_id = i.id
       WHERE i.removed_at IS NULL AND i.draft = 0 AND i.price_cents IS NOT NULL AND i.links != '[]'
         AND c.reveal_on IS NOT NULL AND c.reveal_on > ?
         AND (p.checked_at IS NULL OR p.checked_at <= ?)
       ORDER BY p.checked_at IS NOT NULL, p.checked_at
       LIMIT ?`,
    )
    .all(today, due, PAGES_PER_SWEEP) as { id: string; title: string; links: string; price_cents: number; list_id: string; also_list_id: string | null }[];

  const emails: Email[] = [];
  for (const item of items) {
    const url = (JSON.parse(item.links) as { url: string }[])[0]?.url;
    if (!url) continue;
    let cents: number | null = null;
    try {
      const page = await opts.read(url);
      if (page.available !== false && page.priceCents != null) cents = page.priceCents;
    } catch {
      // Refused or unreachable: nothing to say today.
    }
    db.prepare("INSERT INTO price_checks (item_id, cents, checked_at) VALUES (?, ?, ?) ON CONFLICT (item_id) DO UPDATE SET cents = excluded.cents, checked_at = excluded.checked_at").run(item.id, cents, opts.now.toISOString());
    if (cents == null) continue;

    const list = getList(db, item.list_id)!;
    const partner = item.also_list_id ? getList(db, item.also_list_id)?.owner_id : undefined;
    const owner = person(db, list.owner_id);
    const store = new URL(url).hostname.replace(/^www\./, "");
    const givers = db
      .prepare(
        `SELECT DISTINCT u.id, u.email FROM claims c JOIN claim_givers g ON g.claim_id = c.id JOIN users u ON u.id = g.user_id
         WHERE c.item_id = ? AND c.status = 'getting' AND c.reveal_on > ? AND u.reminders = 1 AND u.kept = 0 AND u.name IS NOT NULL`,
      )
      .all(item.id, today) as { id: string; email: string }[];
    for (const g of givers) {
      // Someone the wish has since been kept from (or who now owns it, through a partner) hears nothing.
      if (g.id === list.owner_id || g.id === partner || !itemVisibleTo(db, item.id, g.id, list.owner_id)) continue;
      const told = (db.prepare("SELECT cents FROM price_drops_told WHERE item_id = ? AND user_id = ?").get(item.id, g.id) as { cents: number } | undefined)?.cents;
      const was = told ?? item.price_cents;
      if (!isDrop(cents, was)) continue;
      db.prepare("INSERT INTO price_drops_told (item_id, user_id, cents) VALUES (?, ?, ?) ON CONFLICT (item_id, user_id) DO UPDATE SET cents = excluded.cents").run(item.id, g.id, cents);
      const link = `${opts.webUrl}#/list/${list.id}`;
      emails.push(priceDropEmail(g.email, { title: item.title, for: owner.name, store, url }, cents, was, link, stopLink(db, opts.webUrl, g.id)));
      if (opts.push) await notify(db, opts.push, g.id, { title: `${item.title} costs less`, body: `${price(cents)} at ${store} today`, url: link });
    }
  }
  return emails;
}
