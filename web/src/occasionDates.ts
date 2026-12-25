import type { OccasionChoice } from "../../shared/types.ts";

// How an occasion and its date are said.

const local = (ymd: string) => {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(y, m - 1, d);
};

/** "December 26" from "2026-12-26", read as a local date, or "December 26, 2027" when it isn't this year. */
export function longDate(ymd: string, now = new Date()): string {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { month: "long", day: "numeric", ...(y === now.getFullYear() ? {} : { year: "numeric" }) });
}

/** Today in the phone's own time zone, or `plus` days from it, as YYYY-MM-DD. */
export function dayFromNow(plus = 0, now = new Date()): string {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + plus).toLocaleDateString("en-CA");
}

/** Days from today to a date: 0 today, negative once it has passed. */
export function daysUntil(ymd: string, now = new Date()): number {
  return Math.round((local(ymd).getTime() - local(dayFromNow(0, now)).getTime()) / 86400000);
}

/** "Mom's birthday", "your birthday", "Christmas", "Sam's Housewarming". */
export function occasionTitle(o: Pick<OccasionChoice, "key" | "name">, who: string, mine: boolean): string {
  if (o.key === "christmas") return "Christmas";
  const whose = mine ? "your" : `${who}'s`;
  return `${whose} ${o.key === "birthday" ? "birthday" : o.name}`;
}

/** What a gift is for, or when its person sees it if the giver picked the day. "" when neither is known. */
export function forText(g: { forName: string; revealOn: string | null }): string {
  if (g.forName) return `For ${g.forName}`;
  return g.revealOn ? `They see it ${longDate(g.revealOn)}` : "";
}

/**
 * The year a gift was for, or "". Its person usually sees it the day after the occasion, so one for a birthday on
 * December 31 is first seen in the year after. A day the giver picked, and something to open in Wishy, are the day itself.
 */
export function giftYear(g: { forName: string; revealOn: string | null; opening?: unknown }): string {
  if (!g.revealOn) return "";
  const [y, m, d] = g.revealOn.split("-").map(Number);
  return String(new Date(y, m - 1, g.forName && !g.opening ? d - 1 : d).getFullYear());
}
