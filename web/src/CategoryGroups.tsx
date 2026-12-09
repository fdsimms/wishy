import type { ReactNode } from "react";
import { Icon } from "./ui.tsx";
import { useCollapsed } from "./collapse.ts";

/** A list shown in groups, each under its category's name and how many things are in it. Tap a name to hide or show its group. */
export function CategoryGroups<T>({ scope, groups, card, onAdd }: { scope: string; groups: { key: string; label: string; rows: T[] }[]; card: (row: T) => ReactNode; onAdd?: (key: string) => void }) {
  // Remembered per list, so each list comes back as it was left.
  const { isClosed: wasClosed, toggle } = useCollapsed(`list:${scope}`);
  return (
    <>
      {groups.map((g) => {
        const isClosed = wasClosed(g.key);
        return (
          <section key={g.key || "none"} className="catgroup" aria-label={g.label}>
            <h3 className="grouplabel">
              <button className="grouptoggle" aria-expanded={!isClosed} onClick={() => toggle(g.key)}>
                <Icon name={isClosed ? "chevron-right" : "chevron-down"} size={16} />
                {g.label} <span className="catcount">({g.rows.length})</span>
              </button>
              {onAdd && (
                <button className="btn small ghost groupadd" aria-label={`Add something to ${g.label}`} onClick={() => onAdd(g.key)}>
                  Add
                </button>
              )}
            </h3>
            {!isClosed && <div className="items">{g.rows.map(card)}</div>}
          </section>
        );
      })}
    </>
  );
}
