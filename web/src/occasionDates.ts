import type { OccasionChoice } from "../../shared/types.ts";
import { longDate } from "./ui.tsx";

// How an occasion and its date are said.

const local = (ymd: string) => {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(y, m - 1, d);
};

/** Today in the phone's own time zone, or `plus` days from it, as YYYY-MM-DD. */
export function dayFromNow(plus = 0, now = new Date()): string {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + plus).toLocaleDateString("en-CA");
}

/** Days from today to a date: 0 today, negative once it has passed. */
export function daysUntil(ymd: string, now = new Date()): number {
  return Math.round((local(ymd).getTime() - local(dayFromNow(0, now)).getTime()) / 86400000);
}

/** "Saturday, January 3". */
export const weekdayDate = (ymd: string) => local(ymd).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });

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
