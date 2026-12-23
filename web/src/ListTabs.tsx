import { useId, useState, type ReactNode } from "react";
import { Icon } from "./ui.tsx";

export type ListTab = "wishes" | "gifts" | "comments";

/**
 * A gifter's view of someone's list in three tabs, one for each thing they come to it for: picking a wish
 * (Wishes), moving their gifts along (Your gifts) and talking with the others (Comments, with how many there are).
 */
export function ListTabs({ tab, onTab, comments, newComments }: { tab: ListTab; onTab: (t: ListTab) => void; comments: number; newComments: number }) {
  const tabs: { id: ListTab; label: string }[] = [
    { id: "wishes", label: "Wishes" },
    { id: "gifts", label: "Your gifts" },
    { id: "comments", label: newComments ? `Comments (${newComments} new)` : comments ? `Comments (${comments})` : "Comments" },
  ];
  return (
    <div className="listtabs no-print" role="tablist" aria-label="This list">
      {tabs.map((t) => (
        <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? "on" : ""} data-label={t.label} onClick={() => onTab(t.id)}>
          {t.label}
        </button>
      ))}
    </div>
  );
}

/** A section folded to one row, for what you look at now and then (what others are getting, ideas). */
export function Fold({ title, count = 0, children }: { title: string; count?: number; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className="fold">
      <button className="foldhead" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        <span>{title}</span>
        <span className="foldside">
          {count > 0 && <span className="hint">{count}</span>}
          <Icon name={open ? "chevron-down" : "chevron-right"} className="chev" />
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
