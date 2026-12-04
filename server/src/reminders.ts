import { randomBytes } from "node:crypto";
import type { DB } from "./db.ts";
import { type Email, emptyListEmail, weeklyNewEmail, notBoughtEmail } from "./mail.ts";
import { currentSeason, listSeason } from "./seasons.ts";
import { isKeeper, person, shoppingView, viewersOf } from "./views.ts";

// A few reminder emails in the run-up to Christmas, for people who won't think to open the app:
//
// - "Your list is empty": your list for this Christmas is shared with someone but has nothing on it.
//   From November 15 to December 20, at most once a week and twice a season.
// - "New on Mom's list": what's been added to lists shared with you in the last week. From November 1
//   to December 24, at most once a week, and only when there's something new. It leaves out lists you
//   already get emails about ("Email me about new things", watching.ts) and lists you're done buying for.
// - "Gifts you haven't bought yet": from December 15, once a season.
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
  const md = today.slice(5);
  if (hour < 9 || !(md >= "11-01" && md <= "12-24")) return [];
  const season = currentSeason(today);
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

    // Their list for this Christmas is shared, and empty.
    const emptyKind = `empty:${season}`;
    if (md >= "11-15" && md <= "12-20" && timesSent(u.id, emptyKind) < 2 && weekSince(lastSent(u.id, emptyKind))) {
      const lists = db.prepare("SELECT id, title, reveal_on, created_at FROM lists WHERE owner_id = ? ORDER BY created_at DESC, rowid DESC").all(u.id) as { id: string; title: string; reveal_on: string | null; created_at: string }[];
      const current = lists.find((l) => listSeason(l.reveal_on, ymdOf(new Date(l.created_at))) === season);
      if (current) {
        const items = (db.prepare("SELECT COUNT(*) AS n FROM items WHERE (list_id = ? OR also_list_id = ?) AND removed_at IS NULL AND draft = 0").get(current.id, current.id) as { n: number }).n;
        const viewers = viewersOf(db, current.id).filter((v) => !v.kept);
        if (items === 0 && viewers.length > 0) {
          const names = viewers.map((v) => v.name || v.email.split("@")[0]);
          const sharedWith = names.length > 3 ? `${names.slice(0, 2).join(", ")} and ${names.length - 2} others` : names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0];
          out.push(emptyListEmail(u.email, current.title, sharedWith, link(`list/${current.id}`), stop()));
          record(u.id, emptyKind);
        }
      }
    }

    // What's new on lists shared with them since the last of these (or the last week).
    const last = lastSent(u.id, "new");
    if (weekSince(last)) {
      const since = last && now.getTime() - new Date(last).getTime() < 14 * DAY ? last : new Date(now.getTime() - 7 * DAY).toISOString();
      const rows = db
        .prepare(
          `SELECT i.title, l.owner_id FROM items i JOIN lists l ON l.id IN (i.list_id, i.also_list_id) JOIN list_viewers v ON v.list_id = l.id AND v.user_id = ?
           WHERE l.owner_id != ? AND NOT EXISTS (SELECT 1 FROM lists own WHERE own.id IN (i.list_id, i.also_list_id) AND own.owner_id = v.user_id) AND i.removed_at IS NULL AND i.draft = 0 AND i.created_at > ?
             AND NOT EXISTS (SELECT 1 FROM buying_status b WHERE b.list_id = l.id AND b.user_id = v.user_id AND (b.watching_since IS NOT NULL OR b.done_at IS NOT NULL))
             AND (i.restricted = 0 OR i.id IN (SELECT item_id FROM item_audience WHERE user_id = ?) OR EXISTS (SELECT 1 FROM keepers k WHERE k.person_id = l.owner_id AND k.keeper_id = ?))
           ORDER BY i.created_at, i.rowid`,
        )
        .all(u.id, u.id, since, u.id, u.id) as { title: string; owner_id: string }[];
      // Not a list they look after: they added those things themselves, or know about them.
      const fresh = rows.filter((r) => !isKeeper(db, r.owner_id, u.id));
      if (fresh.length) {
        const byOwner = new Map<string, string[]>();
        for (const r of fresh) byOwner.set(r.owner_id, [...(byOwner.get(r.owner_id) ?? []), r.title]);
        const lists = [...byOwner].map(([owner, items]) => ({ owner: person(db, owner).name, items: items.length > 8 ? [...items.slice(0, 7), `and ${items.length - 7} more`] : items }));
        out.push(weeklyNewEmail(u.email, lists, config.webUrl, stop()));
        record(u.id, "new");
      }
    }

    // Gifts they said they're getting and haven't bought, ten days before Christmas.
    const notBoughtKind = `notbought:${season}`;
    if (md >= "12-15" && timesSent(u.id, notBoughtKind) === 0) {
      const gifts = shoppingView(db, u.id, ymdOf).filter((g) => g.season === season && g.status === "getting" && !g.removed);
      if (gifts.length) {
        const days = Math.round((Date.UTC(season, 11, 25) - Date.parse(`${today}T00:00:00Z`)) / DAY);
        out.push(notBoughtEmail(u.email, gifts.map((g) => ({ title: g.title, for: g.for.name, made: g.how === "made" })), days, link("shopping"), stop()));
        record(u.id, notBoughtKind);
      }
    }
  }
  return out;
}
