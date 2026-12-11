// Your share of a gift, counted against one person. The server (Home's budget line) and the app (Your shopping, a list's Your gifts) both
// use it, so the totals can't disagree. No dependencies beyond the types.
import type { ShoppingGift } from "./types.ts";

/** Your share of a gift, counted against this person: a gift for two people counts half on each, the first getting the odd cent. */
export function shareOn(g: ShoppingGift, personId: string): number {
  if (g.myShareCents == null) return 0;
  // A gift that isn't for this person counts nothing against them (Home sums every gift once per list).
  if (g.for.id !== personId && g.alsoFor?.id !== personId) return 0;
  if (!g.alsoFor) return g.myShareCents;
  return g.for.id === personId ? Math.ceil(g.myShareCents / 2) : Math.floor(g.myShareCents / 2);
}
