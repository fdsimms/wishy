// When things happen. Each person has a birthday (optional), Christmas (unless they turn it off) and any
// occasions they add. A gift is for one of them, or for a day the giver picks, and it keeps the date its
// owner first sees it (claims.reveal_on) from the moment it's taken: changing a birthday later moves
// nothing that was already taken, so editing your own dates can't uncover a gift.
import type { DB } from "./db.ts";
import { HttpError } from "./errors.ts";
import { comingUp } from "../../shared/occasions.ts";
import type { Occasion, OccasionChoice, OccasionSettings } from "../../shared/types.ts";

export const addDays = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

const pad = (n: number) => String(n).padStart(2, "0");

/** A real calendar day, or null. "2027-02-30" isn't one. */
export function realDate(ymd: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return null;
  const t = Date.parse(`${ymd}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === ymd ? ymd : null;
}

/** The next time a month and day ("MM-DD") comes round, today included. February 29 is the 28th in other years. */
export function nextAnnual(monthDay: string, today: string): string {
  const [m, d] = monthDay.split("-").map(Number);
  const on = (year: number) => `${year}-${pad(m)}-${pad(Math.min(d, new Date(Date.UTC(year, m, 0)).getUTCDate()))}`;
  const year = Number(today.slice(0, 4));
  return on(year) >= today ? on(year) : on(year + 1);
}

export function settingsOf(db: DB, personId: string, listId: string): OccasionSettings {
  const u = db.prepare("SELECT birthday, christmas FROM users WHERE id = ?").get(personId) as { birthday: string; christmas: number };
  const rows = db.prepare("SELECT id, name, on_date, yearly FROM occasions WHERE list_id = ? ORDER BY on_date, created_at, rowid").all(listId) as {
    id: string;
    name: string;
    on_date: string;
    yearly: number;
  }[];
  return { birthday: u.birthday, christmas: !!u.christmas, custom: rows.map((r): Occasion => ({ id: r.id, name: r.name, date: r.on_date, yearly: !!r.yearly })) };
}

/** What's coming up for a person, soonest first. A one-off that has passed is left out. */
export function upcomingOf(db: DB, personId: string, listId: string, today: string): OccasionChoice[] {
  const s = settingsOf(db, personId, listId);
  const out: OccasionChoice[] = [];
  if (s.birthday) out.push({ key: "birthday", name: "Birthday", date: nextAnnual(s.birthday, today) });
  if (s.christmas) out.push({ key: "christmas", name: "Christmas", date: nextAnnual("12-25", today) });
  for (const o of s.custom) {
    const date = o.yearly ? nextAnnual(o.date.slice(5), today) : o.date;
    if (date >= today) out.push({ key: o.id, name: o.name, date });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
}

/**
 * What a gift is for and the first day its owner sees it, from a request: `occasion` is one of the keys
 * `upcomingOf` gives (the day after it), or "date" with `on`, the day the giver picks. Left out, it's the
 * next thing coming up, and refused when that's too far off to guess (`comingUp`). A gift to open in Wishy (openings.ts) is seen on `"theDay"` itself, which can be today.
 */
export function pickFor(db: DB, personId: string, listId: string, body: Record<string, unknown>, today: string, seen: "dayAfter" | "theDay" = "dayAfter"): { forName: string; revealOn: string } {
  const choices = upcomingOf(db, personId, listId, today);
  const key = body.occasion;
  if (key === "date") {
    const on = typeof body.on === "string" ? realDate(body.on) : null;
    const first = seen === "theDay" ? today : addDays(today, 1);
    if (!on || on < first || on > addDays(today, 366)) throw new HttpError(400, `Pick ${seen === "theDay" ? "today or a day after it" : "a day after today"} and within a year.`);
    return { forName: "", revealOn: on };
  }
  const unsaid = key === undefined || key === null || key === "";
  const choice = unsaid ? comingUp(choices, today) : choices.find((c) => c.key === key);
  if (!choice) {
    if (unsaid && choices.length) throw new HttpError(400, "Pick what it's for. The next occasion is more than six months away.");
    throw new HttpError(400, choices.length ? "That occasion has changed. Close this and open it again." : "Pick the day they find out who got it.");
  }
  return { forName: choice.name, revealOn: seen === "theDay" ? choice.date : addDays(choice.date, 1) };
}
