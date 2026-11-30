import { useState } from "react";
import type { ReactNode } from "react";
import { Icon } from "./ui.tsx";

/** A list shown in groups, each under its category's name and how many things are in it. Tap a name to hide or show its group. */
export function CategoryGroups<T>({ groups, card, onAdd }: { groups: { key: string; label: string; rows: T[] }[]; card: (row: T) => ReactNode; onAdd?: (key: string) => void }) {
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const toggle = (key: string) =>
    setClosed((prev) => {
      const next = new Set(prev);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  return (
    <>
      {groups.map((g) => {
        const isClosed = closed.has(g.key);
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
