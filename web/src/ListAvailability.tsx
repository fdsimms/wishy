import { LIST_TITLE } from "../../shared/types.ts";
import { money } from "./ui.tsx";

// What a shared list's card says about it: the list's name, then how much is still available, then the bar.
// Each is its own line, so a long name or a longer count never wraps in the middle of a sentence.
// Home and the lists kept for someone else show the same thing, so they share this. The name is left
// out when it's the one every list starts with.

/** "3 of 5 wishes available". Says what is being counted, and is no longer than "3 of 5 still available" was, so a tile still keeps it on one line. */
export const availableText = (available: number, total: number) => `${available} of ${total} ${total === 1 ? "wish" : "wishes"} available`;

export function ListAvailability({ list }: { list: { title: string; itemCount: number; availableCount: number; budgetCents?: number | null; spentCents?: number } }) {
  const { itemCount, availableCount, budgetCents, spentCents = 0 } = list;
  return (
    <>
      {list.title !== LIST_TITLE && <span className="sub">{list.title}</span>}
      <span className="sub">
        {itemCount === 0 ? "Nothing on it yet" : availableCount === 0 ? "Someone is getting every wish" : availableText(availableCount, itemCount)}
      </span>
      {itemCount > 0 && (
        // The bar is what the words say: how much is still available.
        <div className="bar" role="img" aria-label={availableText(availableCount, itemCount)}>
          <i style={{ width: `${(availableCount / itemCount) * 100}%` }} />
        </div>
      )}
      {/* Your own budget for them, so only on the tiles of people you've set one for. */}
      {budgetCents != null && (
        <span className={spentCents > budgetCents ? "sub over" : "sub"}>
          {money(spentCents) || "$0"} of {money(budgetCents)} spent
        </span>
      )}
    </>
  );
}
