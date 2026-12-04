import type { Person, ShoppingGift } from "../../../shared/types.ts";
import { Avatar, joinNames } from "../ui.tsx";

/** On Your shopping: what you gave each person in earlier years, so you don't give the same thing twice. */
export function PastGifts({ past }: { past: ShoppingGift[] }) {
  if (!past.length) return null;
  const people = [...new Map(past.map((g) => [g.for.id, g.for] as const)).values()].sort((a: Person, b: Person) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
  return (
    <div className="section">
      <h2>Gifts you gave before</h2>
      <p className="hint">What you gave in earlier years, so you don't give the same thing twice. Only you see this.</p>
      <div className="stack">
        {people.map((p) => (
          <div key={p.id} className="card budget">
            <div className="row">
              <Avatar person={p} size={30} />
              <h3 className="spacer">{p.name}</h3>
            </div>
            {past
              .filter((g) => g.for.id === p.id)
              .map((g) => (
                <div key={g.claimId} className="gift">
                  <div className="what gift-private">
                    <div>{g.title}</div>
                    <div className="hint">
                      Christmas {g.season}
                    </div>
                    {g.with.length > 0 && <div className="hint">With {joinNames(g.with)}</div>}
                  </div>
                </div>
              ))}
          </div>
        ))}
      </div>
    </div>
  );
}
