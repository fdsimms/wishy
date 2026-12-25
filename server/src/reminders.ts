import { randomBytes } from "node:crypto";
import type { DB } from "./db.ts";
import { type Email, emptyListEmail, weeklyNewEmail, notBoughtEmail } from "./mail.ts";
import { addDays, upcomingOf } from "./occasions.ts";
import { DONE_BUYING, isCurrentGift, isKeeper, isReceived, person, shoppingView, viewersOf } from "./views.ts";
import { currentList } from "./actions.ts";

// A few reminder emails in the run-up to an occasion, for people who won't think to open the app:
//
// - "Your list is empty": your list is shared with someone, has nothing on it, and something of yours is
//   coming up within six weeks. At most once a week and twice for each occasion.
// - "New on Mom's list": what's been added to lists shared with you in the last week, when the person has
//   something coming up within six weeks. At most once a week, and only when there's something new. It leaves
//   out lists you already get emails about (watching.ts) and lists you're done buying for.
// - "Gifts you haven't bought yet": ten days before a gift's day, once for each day.
//
// None of them ever says anything about gifts to the person they're for: the new-things email is only
// about other people's lists, and the not-bought one only lists your own gifts for other people.
// People can turn them off (the link in each, or the menu on their name). Someone who has never signed
// in, or whose list others look after, gets none. Only sent from 9 in the morning, in the app's time zone.

const DAY = 86400_000;

export interface ReminderConfig {
  webUrl: string;
  tz: string;
}

/** The "stop these emails" link for a person, making their token the first time. */
export function stopLink(db: DB, webUrl: string, userId: string): string {
  let token = (db.prepare("SELECT reminder_token FROM users WHERE id = ?").get(userId) as { reminder_token: string | null }).reminder_token;
  if (!token) {
    token = randomBytes(18).toString("base64url");
    db.prepare("UPDATE users SET reminder_token = ? WHERE id = ?").run(token, userId);
  }
  return `${webUrl}#/stop-reminders/${token}`;
}

/** Works out which reminders are due now, records them as sent, and returns them. Sending is the caller's. */
export function dueReminders(db: DB, config: ReminderConfig, now: Date): Email[] {
  const ymdOf = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: config.tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: config.tz, hour: "numeric", hourCycle: "h23" }).format(now));
  const today = ymdOf(now);
  if (hour < 9) return [];
  const soon = addDays(today, 42);
  const link = (hash: string) => `${config.webUrl}#/${hash}`;
  const iso = now.toISOString();

  const lastSent = (userId: string, kind: string) =>
    (db.prepare("SELECT MAX(sent_at) AS at FROM reminders_sent WHERE user_id = ? AND kind = ?").get(userId, kind) as { at: string | null }).at;
  const timesSent = (userId: string, kind: string) => (db.prepare("SELECT COUNT(*) AS n FROM reminders_sent WHERE user_id = ? AND kind = ?").get(userId, kind) as { n: number }).n;
  const record = (userId: string, kind: string) => db.prepare("INSERT INTO reminders_sent (user_id, kind, sent_at) VALUES (?, ?, ?)").run(userId, kind, iso);
  const weekSince = (at: string | null) => !at || now.getTime() - new Date(at).getTime() >= 7 * DAY - 3600_000;

  const users = db.prepare("SELECT id, email FROM users WHERE name IS NOT NULL AND kept = 0 AND reminders = 1").all() as { id: string; email: string }[];
  const out: Email[] = [];
  for (const u of users) {
    const stop = () => stopLink(db, config.webUrl, u.id);

    // Their list is shared and empty, with something coming up.
    const listId = currentList(db, u.id);
    const next = listId ? upcomingOf(db, u.id, listId, today)[0] : undefined;
    const emptyKind = `empty:${next?.date}`;
    if (listId && next && next.date <= soon && timesSent(u.id, emptyKind) < 2 && weekSince(lastSent(u.id, emptyKind))) {
      const { title } = db.prepare("SELECT title FROM lists WHERE id = ?").get(listId) as { title: string };
      // What Home counts: a wish they were given isn't one anymore.
      const items = (db.prepare("SELECT id, qty, open_ended FROM items WHERE (list_id = ? OR also_list_id = ?) AND removed_at IS NULL AND draft = 0").all(listId, listId) as { id: string; qty: number; open_ended: number }[]).filter(
        (i) => !isReceived(db, i, today, u.id),
      ).length;
      const viewers = viewersOf(db, listId).filter((v) => !v.kept);
      if (items === 0 && viewers.length > 0) {
        const names = viewers.map((v) => v.name || v.email.split("@")[0]);
        const sharedWith = names.length > 3 ? `${names.slice(0, 2).join(", ")} and ${names.length - 2} others` : names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0];
        out.push(emptyListEmail(u.email, title, sharedWith, link(`list/${listId}`), stop()));
        record(u.id, emptyKind);
      }
    }

    // What's new on lists shared with them since the last of these (or the last week).
    const last = lastSent(u.id, "new");
    if (weekSince(last)) {
      const since = last && now.getTime() - new Date(last).getTime() < 14 * DAY ? last : new Date(now.getTime() - 7 * DAY).toISOString();
      const rows = db
        .prepare(
          `SELECT i.id, i.title, i.qty, i.open_ended, l.owner_id, l.id AS list_id FROM items i JOIN lists l ON l.id IN (i.list_id, i.also_list_id) AND l.archived = 0 JOIN list_viewers v ON v.list_id = l.id AND v.user_id = ?
           LEFT JOIN item_listed n ON n.item_id = i.id AND n.list_id = l.id
           WHERE l.owner_id != ? AND NOT EXISTS (SELECT 1 FROM lists own WHERE own.id IN (i.list_id, i.also_list_id) AND own.owner_id = v.user_id) AND i.removed_at IS NULL AND i.draft = 0 AND COALESCE(n.listed_at, i.created_at) > ?
             AND NOT EXISTS (SELECT 1 FROM buying_status b WHERE b.list_id = l.id AND b.user_id = v.user_id AND (b.watching_since IS NOT NULL OR ${DONE_BUYING}))
             AND (i.restricted = 0 OR i.id IN (SELECT item_id FROM item_audience WHERE user_id = ?) OR EXISTS (SELECT 1 FROM keepers k WHERE k.person_id = l.owner_id AND k.keeper_id = ?))
           ORDER BY COALESCE(n.listed_at, i.created_at), i.rowid`,
        )
        .all(u.id, u.id, since, today, u.id, u.id) as { id: string; title: string; qty: number; open_ended: number; owner_id: string; list_id: string }[];
      // Not a list they look after: they added those things themselves, or know about them.
      // Nor one that's been given since, which isn't on the list anymore.
      const fresh = rows.filter((r) => !isKeeper(db, r.owner_id, u.id) && !isReceived(db, r, today, u.id) && (upcomingOf(db, r.owner_id, r.list_id, today)[0]?.date ?? "9999") <= soon);
      if (fresh.length) {
        const byOwner = new Map<string, string[]>();
        for (const r of fresh) byOwner.set(r.owner_id, [...(byOwner.get(r.owner_id) ?? []), r.title]);
        const lists = [...byOwner].map(([owner, items]) => ({ owner: person(db, owner).name, items: items.length > 8 ? [...items.slice(0, 7), `and ${items.length - 7} more`] : items }));
        out.push(weeklyNewEmail(u.email, lists, config.webUrl, stop()));
        record(u.id, "new");
      }
    }

    // Gifts they said they're getting and haven't bought, in the ten days before each one's day.
    const due = shoppingView(db, u.id).filter(
      (g) => g.status === "getting" && !g.removed && g.revealOn != null && isCurrentGift(g, today) && g.revealOn <= addDays(today, 11) && timesSent(u.id, `notbought:${g.revealOn}`) === 0,
    );
    if (due.length) {
      out.push(notBoughtEmail(u.email, due.map((g) => ({ title: g.title, for: g.for.name, forName: g.forName, date: addDays(g.revealOn!, -1), made: g.how === "made" })), link("shopping"), stop()));
      for (const day of new Set(due.map((g) => g.revealOn!))) record(u.id, `notbought:${day}`);
    }
  }
  return out;
}
