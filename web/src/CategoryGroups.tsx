import type { ReactNode } from "react";

/** A list shown in groups, each under its category's name and how many things are in it. */
export function CategoryGroups<T>({ groups, card, onAdd }: { groups: { key: string; label: string; rows: T[] }[]; card: (row: T) => ReactNode; onAdd?: (key: string) => void }) {
  return (
    <>
      {groups.map((g) => (
        <section key={g.key || "none"} className="catgroup" aria-label={g.label}>
          <h3 className="grouplabel">
            {g.label} <span className="catcount">({g.rows.length})</span>
            {onAdd && (
              <button className="btn small ghost groupadd" aria-label={`Add something to ${g.label}`} onClick={() => onAdd(g.key)}>
                Add
              </button>
            )}
          </h3>
          <div className="items">{g.rows.map(card)}</div>
        </section>
      ))}
    </>
  );
}
