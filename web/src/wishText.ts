import type { Claim, Item, Link, OffListGift, Person } from "../../shared/types.ts";
import { forText } from "./occasionDates.ts";
import { joinNames } from "./ui.tsx";

// What's said about a wish and who's getting it, a fact at a time, for the rows, the opened wish and the printed list.

const takenQty = (it: Item) => (it.claims ?? []).reduce((n, c) => n + c.qty, 0);
/** Nobody else can get it: as many as they wanted are spoken for. */
export const isTaken = (it: Item) => !it.openEnded && takenQty(it) >= it.qty;
export const isMine = (it: Item) => !!it.claims?.some((c) => c.mine);

/** What a claim is of: "one" for a wish anyone can get one of, the number when they wanted several. */
const what = (it: Item, c: Claim) => (it.openEnded ? "one" : it.qty > 1 ? String(c.qty) : "this");

const theirs = (givers: Person[], bought: boolean, of: string) =>
  givers.length > 1 ? `${joinNames(givers)} ${bought ? `got ${of} together` : `are splitting ${of}`}` : `${givers[0]?.name} ${bought ? "got" : "is getting"} ${of}`;

/** Who else is getting a wish, a line each, and how many are left when they wanted several. Nothing while nobody is. */
export function othersLines(it: Item): string[] {
  const lines = (it.claims ?? []).filter((c) => !c.mine).map((c) => theirs(c.givers, c.status === "bought", what(it, c)));
  const left = it.qty - takenQty(it);
  if (it.qty > 1 && !it.openEnded && it.claims?.length && left > 0) lines.push(`${left} of ${it.qty} still available`);
  return lines;
}

/** Everything about who's getting it, yours included, for the printed list. */
export function claimLines(it: Item, meId: string): string[] {
  if (!it.claims?.length) return ["Available"];
  const mine = it.claims.filter((c) => c.mine).map((c) => {
    const others = c.givers.filter((g) => g.id !== meId);
    if (others.length) return `You're splitting ${what(it, c)} with ${joinNames(others)}`;
    return `You ${c.status === "bought" ? (c.how === "made" ? (c.stage === "making" ? "are making" : "made") : "bought") : "are getting"} ${what(it, c)}`;
  });
  return [...mine, ...othersLines(it)];
}

/** What to know before buying it. `full` for the opened wish, which has room for a sentence. */
export function wishFacts(it: Item, full = false): string[] {
  return [
    it.priority === "idea" ? "Just an idea" : "",
    it.exact ? (full ? "Exact one only. Please don't swap it for something similar." : "Exact one only") : "",
    it.openEnded ? "More than one person can get this" : "",
    it.qty > 1 && !it.openEnded ? `${it.qty} wanted` : "",
  ].filter(Boolean);
}

/** A gift someone else is giving that isn't on the list. */
export const offListLines = (o: OffListGift) => [
  theirs(o.givers, o.status === "bought", "this"),
  "Not on the list",
  o.alsoFor ? `Also for ${joinNames(o.alsoFor)}` : "",
  forText(o),
  o.note,
];

/** "Dad", "Dad and Nora", "Dad, Nora and 2 others". */
export function shortNames(people: Person[]): string {
  const once = [...new Map(people.map((p) => [p.id, p])).values()];
  if (once.length <= 3) return joinNames(once);
  return `${once.slice(0, 2).map((p) => p.name).join(", ")} and ${once.length - 2} others`;
}

/** "See it at etsy.com", or the name its owner gave the link. */
export function linkLabel(l: Link): string {
  try {
    const host = new URL(l.url).hostname.replace(/^www\./, "");
    if (!l.label || l.label === host) return `See it at ${host}`;
  } catch {
    // A label is all there is to go by.
  }
  return l.label;
}
