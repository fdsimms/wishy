import type { ReactNode } from "react";

/** A list shown in groups, each under its category's name and how many things are in it. */
export function CategoryGroups<T>({ groups, card }: { groups: { key: string; label: string; rows: T[] }[]; card: (row: T) => ReactNode }) {
  return (
    <>
      {groups.map((g) => (
        <section key={g.key || "none"} className="catgroup" aria-label={g.label}>
          <h3 className="grouplabel">
            {g.label} <span className="catcount">({g.rows.length})</span>
          </h3>
          <div className="items">{g.rows.map(card)}</div>
        </section>
      ))}
    </>
  );
}
