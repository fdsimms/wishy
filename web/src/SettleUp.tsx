import { useState } from "react";
import type { Owed } from "../../shared/types.ts";
import { money } from "./ui.tsx";

/**
 * Settling up on Your shopping: who owes you and whom you owe for gifts you split, from what each of you said
 * you put in (a gift's Details). "Mark as paid back" asks once more before it's recorded, since it can't be undone.
 */
export function SettleUp({ owed, onSettle }: { owed: Owed[]; onSettle: (personId: string) => Promise<boolean> }) {
  const [asking, setAsking] = useState<string | null>(null);
  if (!owed.length) return null;
  return (
    <div className="card stack">
      <div>
        <h3>Settling up</h3>
        <p className="hint">From what each of you put into gifts you split.</p>
      </div>
      {owed.map((o) => {
        const amount = money(Math.abs(o.cents));
        return (
          <div key={o.person.id} className="settle">
            <p>
              <b>{o.cents > 0 ? `${o.person.name} owes you ${amount}` : `You owe ${o.person.name} ${amount}`}</b>
            </p>
            {asking === o.person.id ? (
              <div className="inline-confirm">
                <p>{o.cents > 0 ? `Did ${o.person.name} pay you back ${amount}?` : `Did you pay ${o.person.name} back ${amount}?`}</p>
                <div className="row wrapok">
                  <button
                    className="btn primary small"
                    onClick={async () => {
                      if (await onSettle(o.person.id)) setAsking(null);
                    }}
                  >
                    Yes, mark as paid back
                  </button>
                  <button className="btn small" onClick={() => setAsking(null)}>
                    Not yet
                  </button>
                </div>
              </div>
            ) : (
              <button className="btn small start" onClick={() => setAsking(o.person.id)}>
                Mark as paid back
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
