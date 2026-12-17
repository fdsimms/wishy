import { CATEGORIES, categoryLabel, type Item, type MaybeCategory, type Occasion } from "../../shared/types.ts";

// How a list is shown: sorted and narrowed down. None of this changes the list itself; the owner's order is
// still the order everyone gets by default.

export type ItemSort = "order" | "want" | "cheap" | "pricey" | "name";

export const ITEM_SORT_LABEL: Record<Exclude<ItemSort, "order">, string> = {
  want: "Most wanted first",
  cheap: "Lowest price first",
  pricey: "Highest price first",
  name: "Name, A to Z",
};

const WANT = { really: 0, like: 1, idea: 2 } as const;

/** Sorts rows holding an item. The sort is stable, so ties stay in the owner's order, and items with no price go last. */
export function sortItems<T extends { it: Item }>(rows: T[], sort: ItemSort): T[] {
  if (sort === "order") return rows;
  const price = (r: T, none: number) => r.it.priceCents ?? none;
  const by: Record<Exclude<ItemSort, "order">, (a: T, b: T) => number> = {
    want: (a, b) => WANT[a.it.priority] - WANT[b.it.priority],
    cheap: (a, b) => price(a, Infinity) - price(b, Infinity) || 0,
    pricey: (a, b) => price(b, -Infinity) - price(a, -Infinity) || 0,
    name: (a, b) => a.it.title.localeCompare(b.it.title, undefined, { sensitivity: "base" }),
  };
  // Infinity - Infinity is NaN, which a sort treats as "equal" only by accident; say so.
  return [...rows].sort((a, b) => {
    const d = by[sort](a, b);
    return Number.isNaN(d) ? 0 : d;
  });
}

/** The categories in use, in the usual order, then people's own ones by name. Leaves out "no category". */
export function categoriesInUse(used: MaybeCategory[]): string[] {
  const own = [...new Set(used)].filter((c) => c && !CATEGORIES.some((p) => p.id === c)).sort((a, b) => a.localeCompare(b));
  return [...CATEGORIES.map((c) => c.id as string).filter((id) => used.includes(id)), ...own];
}

/** The categories someone has used, in the usual order, plus "none" when some things have no category too. */
export function categoryOptions(used: MaybeCategory[]): { value: string; label: string }[] {
  const present = categoriesInUse(used);
  if (!present.length) return [];
  return [
    { value: "", label: "All categories" },
    ...present.map((c) => ({ value: c, label: categoryLabel(c) })),
    ...(used.includes("") ? [{ value: "none", label: "No category" }] : []),
  ];
}

/** Does something with this category pass the chosen filter? "" is everything and "none" is no category. */
export const inCategory = (category: MaybeCategory, chosen: string) => !chosen || (chosen === "none" ? category === "" : category === chosen);

/**
 * Whether a list is shown in category groups before the person chooses (Sort and show, "Group by"): only a
 * long list with several kinds of thing on it. On a short one, groups made a box with a heading for each
 * wish or two. `categories` is every wish's category, so narrowing the list down doesn't change it.
 */
export const groupsByDefault = (categories: MaybeCategory[]) => categories.length >= 10 && categoriesInUse(categories).length >= 3;

/**
 * Splits rows holding an item into one group per category, in the usual category order, with the things that
 * have no category last. Rows keep their order inside each group, so a sort still applies. Empty groups are left out.
 */
export function groupByCategory<T extends { it: Item }>(rows: T[]): { key: string; label: string; rows: T[] }[] {
  const groups = [...categoriesInUse(rows.map((r) => r.it.category)).map((c) => ({ key: c, label: categoryLabel(c) })), { key: "", label: "No category" }].map((g) => ({
    ...g,
    rows: rows.filter((r) => r.it.category === g.key),
  }));
  return groups.filter((g) => g.rows.length > 0);
}

/** The occasions a list's gifts are for, to choose between: the list's own ("" ) and each other one. Empty when there's only the list's own. */
export function occasionOptions(listTitle: string, occasions: Occasion[]): { value: string; label: string }[] {
  if (!occasions.length) return [];
  return [{ value: "", label: "All occasions" }, { value: "own", label: listTitle }, ...occasions.map((o) => ({ value: o.id, label: o.name }))];
}

/** Does an item for this occasion pass the chosen filter? "" is every occasion and "own" is the list's own. An item left for the giver to place ("any") is for each of them. */
export const inOccasion = (occasion: string, chosen: string) => !chosen || occasion === "any" || (chosen === "own" ? occasion === "" : occasion === chosen);
