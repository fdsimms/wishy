import { useState } from "react";
import type { HomeView } from "../../shared/types.ts";
import { daysUntil } from "./occasionDates.ts";
import { Avatar, longDate } from "./ui.tsx";

/** How many are shown before "Show all". */
const SHOWN = 3;

/**
 * Birthdays and other occasions coming up for the people whose lists you see, each linking to their list.
 * Christmas isn't here: it's the same day for everyone, so the countdown and "Still to shop for" cover it.
 */
export function ComingUp({ home }: { home: HomeView }) {
  const [all, setAll] = useState(false);
  const rows = home.upcoming.filter((o) => !o.mine && o.key !== "christmas");
  if (!rows.length) return null;
  const note = (listId: string, myGifts: number) => {
    if (home.shared.find((l) => l.id === listId)?.done) return "Done buying";
    return myGifts ? `You're getting ${myGifts}` : "You haven't picked a gift";
  };
  const when = (days: number) => (days === 0 ? "Today" : days === 1 ? "Tomorrow" : `${days} days`);
  return (
    <div className="section">
      <h2>Coming up</h2>
      <div className="group">
        {(all ? rows : rows.slice(0, SHOWN)).map((o) => (
          <a key={`${o.person.id}-${o.key}`} className="listcard" href={`#/list/${o.listId}`}>
            <Avatar person={o.person} size={40} />
            <span className="meta">
              <span className="rowtitle">{o.person.name}</span>
              <span className="sub">{o.name}</span>
              <span className="sub">{longDate(o.date)}</span>
              <span className="sub">{note(o.listId, o.myGifts)}</span>
            </span>
            <span className="hint">{when(daysUntil(o.date))}</span>
          </a>
        ))}
      </div>
      {rows.length > SHOWN && (
        <button className="btn ghost small" onClick={() => setAll(!all)}>
          {all ? "Show fewer" : `Show all ${rows.length}`}
        </button>
      )}
    </div>
  );
}
