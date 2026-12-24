import type { PlanBringing, PlanNeed, PlanPerson, PlanSummary, PlanView } from "../../shared/plans.ts";

// What a plan says about its days, and about who's bringing what. server/test/planText.test.ts checks it.

const day = (ymd: string, year: boolean) => {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", ...(year ? { year: "numeric" } : {}) });
};

/** "Sunday, February 7", or "Friday, June 11 to Sunday, June 13". The year is only said when it isn't this one or the next. "" with no day. */
export function planDates({ startsOn, endsOn }: { startsOn: string; endsOn: string }, now = new Date()): string {
  if (!startsOn) return "";
  const away = Number(startsOn.slice(0, 4)) - now.getFullYear();
  const year = away < 0 || away > 1;
  return endsOn ? `${day(startsOn, false)} to ${day(endsOn, year)}` : day(startsOn, year);
}

/** What starting a plan the same as an earlier one gives you, saying which one: "The list from June 2026, plus the 2 things you forgot". */
export function saysAgain(p: { startsOn: string; copies: { forgot: number } }): string {
  const [y, m] = p.startsOn.split("-").map(Number);
  const list = p.startsOn ? `The list from ${new Date(y, m - 1, 1).toLocaleDateString("en-US", { month: "long", year: "numeric" })}` : "The same list";
  const { forgot } = p.copies;
  return forgot ? `${list}, plus the ${forgot === 1 ? "thing" : `${forgot} things`} you forgot` : list;
}

const and = (names: string[]) => (names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/** Everyone bringing something, you first, by the names you'd use. */
const bringers = (b: Pick<PlanBringing, "by">, view: { me: string; people: Pick<PlanPerson, "id" | "name">[] }) =>
  [...b.by].sort((x, y) => Number(y === view.me) - Number(x === view.me)).map((id) => (id === view.me ? "You" : (view.people.find((p) => p.id === id)?.name ?? "Someone")));

/** "You're bringing it", "Jo is bringing 2", "You and Theo are bringing it", and once it's over, "Jo brought it". */
export function saysBringing(b: Pick<PlanBringing, "by" | "qty">, view: { me: string; over: boolean; people: Pick<PlanPerson, "id" | "name">[] }): string {
  const names = bringers(b, view);
  const it = b.qty > 1 ? String(b.qty) : "it";
  if (view.over) return `${and(names)} brought ${it}`;
  if (names.length > 1) return `${and(names)} are bringing ${it}`;
  return names[0] === "You" ? `You're bringing ${it}` : `${names[0]} is bringing ${it}`;
}

/** What a thing on the list is still short of. */
export function saysNeeded(need: Pick<PlanNeed, "qty" | "left">, over: boolean): string {
  if (over) return need.left < need.qty ? `${need.left} more ${need.left === 1 ? "was" : "were"} needed` : "Nobody said they'd bring it";
  if (need.left < need.qty) return `${need.left} more needed`;
  return need.qty > 1 ? `${need.qty} needed` : "Nobody yet";
}

/** What something being brought is called: in their own words, or as the list has it. */
export const nameOf = (b: Pick<PlanBringing, "what" | "needId">, needs: Pick<PlanNeed, "id" | "title">[]) => b.what || needs.find((n) => n.id === b.needId)?.title || "Something";

/** How many of everything on the list nobody has said they're bringing. */
export const stillNeeded = (needs: Pick<PlanNeed, "left">[]) => needs.reduce((n, x) => n + x.left, 0);

/** "3 things are still needed", or "" when everything is taken. */
export const saysStillNeeded = (n: number) => (n === 0 ? "" : n === 1 ? "1 thing is still needed" : `${n} things are still needed`);

/** "You're bringing Chili and Ice", as many as fit on a line or two, or "" for nothing yet. */
export const saysYours = (things: string[]) => (things.length ? `You're bringing ${things.length > 3 ? `${things.slice(0, 2).join(", ")} and ${things.length - 2} more things` : and(things)}` : "");

/**
 * The plan Home shows: the next one with a day, or the one going on now. One with no day stays on Plans, since it's
 * never over and would be on Home for good. `plans` come soonest first, as /api/plans sends them.
 */
export const nextPlan = <T extends Pick<PlanSummary, "startsOn" | "over">>(plans: T[]): T | undefined => plans.find((p) => p.startsOn && !p.over);

/** The message that goes with a plan's link. */
export function inviteMessage(view: Pick<PlanView, "title" | "startsOn" | "endsOn">, url: string): string {
  const dates = planDates(view);
  return `${view.title}${dates ? ` is ${dates}` : ""}. See who's coming and pick what you're bringing here: ${url}`;
}
