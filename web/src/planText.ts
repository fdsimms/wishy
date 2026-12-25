import { PLAN_MAX, type PlanAsk, type PlanBringing, type PlanNeed, type PlanPerson, type PlanSummary, type PlanView } from "../../shared/plans.ts";
import { planWhen } from "../../shared/planWhen.ts";

// What a plan says about who's coming, who's bringing what and what's still needed. When it is comes from
// shared/planWhen.ts, which its emails use too. server/test/planText.test.ts checks it.

/** What starting a plan the same as an earlier one gives you, saying which one: "The list from June 2026, plus the 2 things you forgot". */
export function saysAgain(p: { startsOn: string; copies: { forgot: number } }): string {
  const [y, m] = p.startsOn.split("-").map(Number);
  const list = p.startsOn ? `The list from ${new Date(y, m - 1, 1).toLocaleDateString("en-US", { month: "long", year: "numeric" })}` : "The same list";
  const { forgot } = p.copies;
  return forgot ? `${list}, plus the ${forgot === 1 ? "thing" : `${forgot} things`} you forgot` : list;
}

/** "Ben", "Ben and Cora", "Ben, Cora and Dee". */
export const and = (names: string[]) => (names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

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
 * The plan Home shows: the next one you're going to with a day, or the one going on now. One with no day stays on Plans, since it's
 * never over and would be on Home for good. `plans` come soonest first, as /api/plans sends them.
 */
export const nextPlan = <T extends Pick<PlanSummary, "startsOn" | "over" | "coming">>(plans: T[]): T | undefined => plans.find((p) => p.startsOn && !p.over && !p.coming);

/** The message that goes with a plan's link, with when and where each on a line of its own. */
export function inviteMessage(view: Pick<PlanView, "title" | "startsOn" | "endsOn" | "startsAt" | "place">, url: string): string {
  const when = planWhen(view);
  return [view.title, when && `When: ${when}`, view.place && `Where: ${view.place}`, `See who's coming and pick what you're bringing here: ${url}`].filter(Boolean).join("\n");
}

/** Where a tap on the place goes: a map of it, or the link itself when that's what they typed (a video call, say). */
export const placeLink = (place: string) => (/^https?:\/\/\S+$/i.test(place) ? place : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}`);

/** What the list still needs, in a few words at the end of its heading. Someone who's been asked and hasn't answered isn't a yes yet. */
export function saysCount(view: Pick<PlanView, "needs" | "asks">): string {
  const needed = stillNeeded(view.needs);
  const waiting = waitingFor(view).length;
  return needed ? `${needed} still needed` : waiting ? `Waiting for ${waiting} ${waiting === 1 ? "answer" : "answers"}` : "We have everything";
}

/** The things people have been asked to bring and haven't answered, everyone's or one person's. */
export const waitingFor = (view: Pick<PlanView, "asks">, personId?: string): PlanAsk[] => (view.asks ?? []).filter((a) => !a.no && (!personId || a.personId === personId));

/** What someone's been asked for, with how many when it's more than one: "Folding chairs (4)". */
export const saysAsked = (a: Pick<PlanAsk, "needId" | "qty">, needs: Pick<PlanNeed, "id" | "title">[]) => {
  const title = needs.find((n) => n.id === a.needId)?.title ?? "Something";
  return a.qty > 1 ? `${title} (${a.qty})` : title;
};

// ===== adding several at once =====

/** The lines of a typed or pasted list, without the blank ones or the bullet, number or checkbox in front of each. */
export const linesIn = (text: string): string[] =>
  text
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*(?:(?:[-*•▪◦‣·\u2013\u2014]|\d+[.)]|\[[ xX]?\]|[☐☑✓✔])\s+)+/, "").replace(/\s+/g, " ").trim())
    .filter(Boolean);

/** A typed or pasted list as things a plan needs. How many goes at either end with an x: "Chairs x6", "6x chairs". */
export const thingsIn = (text: string): { title: string; qty: number }[] =>
  linesIn(text).map((line) => {
    const [, qty, title] = /^(\d{1,2})\s?[x×]\s(.+)$/i.exec(line) ?? [];
    if (Number(qty)) return { title, qty: Number(qty) };
    const [, name, many] = /^(.+?),?\s[x×]\s?(\d{1,2})$/i.exec(line) ?? [];
    return Number(many) ? { title: name, qty: Number(many) } : { title: line, qty: 1 };
  });

/** Why a list can't be added, or "" when it can. It names the line, since there may be thirty. */
export function tooLong(titles: string[]): string {
  const long = titles.find((t) => t.length > PLAN_MAX.need);
  return long ? `This line is too long: "${long.slice(0, 40).trim()}…". Make it ${PLAN_MAX.need} letters or fewer, or put each thing on its own line.` : "";
}
