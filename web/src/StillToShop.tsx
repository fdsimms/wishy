import { useState } from "react";
import type { HomeView } from "../../shared/types.ts";
import { availableText } from "./ListAvailability.tsx";
import { Avatar } from "./ui.tsx";

type Shared = HomeView["shared"][number];

/** How many people are shown before "Show all". */
const SHOWN = 4;

/**
 * The people whose list for this Christmas has wishes still available and nobody you've picked a gift
 * for yet. Lists you've said you're done buying for, lists you look after (they have their own
 * section) and last year's lists are left out, so saying you're done buying for someone takes them off.
 */
export function stillToShop(lists: Shared[]): Shared[] {
  const season = Math.max(0, ...lists.map((l) => l.season));
  return lists
    .filter((l) => !l.keeper && !l.done && l.season === season && l.myGifts === 0 && l.availableCount > 0)
    .sort((a, b) => a.owner.name.localeCompare(b.owner.name, undefined, { sensitivity: "base" }));
}

/** A short list on Home of who you haven't picked a gift for yet, each linking to their list. */
export function StillToShop({ lists }: { lists: Shared[] }) {
  const [all, setAll] = useState(false);
  const people = stillToShop(lists);
  if (!people.length) return null;
  const shown = all ? people : people.slice(0, SHOWN);
  return (
    <div className="section">
      <div className="sechead">
        <div>
          <h2>Still to shop for</h2>
          <p className="hint">You haven't picked a gift for {people.length === 1 ? "this person" : `these ${people.length} people`}. If you're not buying for someone, open their list and turn on "I'm done buying".</p>
        </div>
      </div>
      <div className="group">
        {shown.map((l) => (
          <a key={l.id} className="listcard" href={`#/list/${l.id}`}>
            <Avatar person={l.owner} size={40} />
            <span className="meta">
              <span className="rowtitle">{l.owner.name}</span>
              <span className="sub">{availableText(l.availableCount, l.itemCount)}</span>
            </span>
          </a>
        ))}
      </div>
      {people.length > SHOWN && (
        <button className="btn ghost small" onClick={() => setAll(!all)}>
          {all ? "Show fewer" : `Show all ${people.length}`}
        </button>
      )}
    </div>
  );
}
