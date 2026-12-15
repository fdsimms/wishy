// Your share of a gift, counted against one person. The server (Home's budget line) and the app (Your shopping, a list's Your gifts) both
// use it, so the totals can't disagree. No dependencies beyond the types.
import type { Person, ShoppingGift } from "./types.ts";

/** Everyone a gift is for: the person whose list it was marked on first, then the others in the order they were picked. */
export function recipientsOf(g: Pick<ShoppingGift, "for" | "alsoFor">): Person[] {
  return [g.for, ...(g.alsoFor ?? [])];
}

/**
 * Your share of a gift, counted against this person: a gift for several people counts evenly on each, the first
 * ones getting the odd cents, so the shares always add up to the whole.
 */
export function shareOn(g: ShoppingGift, personId: string): number {
  if (g.myShareCents == null) return 0;
  const people = recipientsOf(g);
  const at = people.findIndex((p) => p.id === personId);
  // A gift that isn't for this person counts nothing against them (Home sums every gift once per list).
  if (at < 0) return 0;
  const each = Math.floor(g.myShareCents / people.length);
  return each + (at < g.myShareCents - each * people.length ? 1 : 0);
}
