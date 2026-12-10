import { money } from "./ui.tsx";

// What a shared list's card says about it: the list's name, then how much is still available, then the bar.
// Each is its own line, so a long name or a longer count never wraps in the middle of a sentence.
// Home and the lists kept for someone else show the same thing, so they share this. The name is left
// out (`title={false}`) where every list on the page has the same one and the page says it once.

/** "3 of 5 wishes available". Says what is being counted, and is no longer than "3 of 5 still available" was, so a tile still keeps it on one line. */
export const availableText = (available: number, total: number) => `${available} of ${total} ${total === 1 ? "wish" : "wishes"} available`;

export function ListAvailability({ list, title = true }: { list: { title: string; itemCount: number; availableCount: number; budgetCents?: number | null; spentCents?: number }; title?: boolean }) {
  const { itemCount, availableCount, budgetCents, spentCents = 0 } = list;
  return (
    <>
      {title && <span className="sub">{list.title}</span>}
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
        <span className={spentCents > budgetCents ? "sub removed" : "sub"}>
          {spentCents > budgetCents ? `${money(spentCents - budgetCents)} over budget` : `${money(budgetCents - spentCents) || "$0"} left to spend`}
        </span>
      )}
    </>
  );
}

/** The one name every list here shares, or null when they differ (then each tile says its own). */
export function commonTitle(lists: { title: string }[]): string | null {
  const titles = new Set(lists.map((l) => l.title));
  return titles.size === 1 ? [...titles][0] : null;
}
