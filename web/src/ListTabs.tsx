import { useId, useState, type ReactNode } from "react";
import { Icon } from "./ui.tsx";

export type ListTab = "wishes" | "gifts" | "comments";

/**
 * A gifter's view of someone's list in three tabs, one for each thing they come to it for: picking a wish
 * (Wishes), moving their gifts along (Your gifts) and talking with the others (Comments). A count says
 * where something is waiting: gifts not bought yet, comments not read yet.
 */
export function ListTabs({ tab, onTab, toBuy, newComments }: { tab: ListTab; onTab: (t: ListTab) => void; toBuy: number; newComments: number }) {
  const tabs: { id: ListTab; label: string; count: number; what: string }[] = [
    { id: "wishes", label: "Wishes", count: 0, what: "" },
    { id: "gifts", label: "Your gifts", count: toBuy, what: "not bought yet" },
    { id: "comments", label: "Comments", count: newComments, what: "new" },
  ];
  return (
    <div className="seg listtabs no-print" role="tablist" aria-label="This list">
      {tabs.map((t) => (
        <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? "on" : ""} onClick={() => onTab(t.id)}>
          {t.label}
          {t.count > 0 && (
            <span className="tabcount">
              {t.count}
              <span className="sr-only"> {t.what}</span>
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

/** A section folded to one row, for what you look at now and then (what others are getting, ideas). */
export function Fold({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className="fold">
      <button className="foldhead" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        <span>{title}</span>
        <span className="foldside">
          {count > 0 && <span className="hint">{count}</span>}
          <Icon name={open ? "chevron-down" : "chevron-right"} size={18} />
        </span>
      </button>
      {open && (
        <div id={id} className="foldbody">
          {children}
        </div>
      )}
    </div>
  );
}
