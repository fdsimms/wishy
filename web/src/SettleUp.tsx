import { useState } from "react";
import type { Owed } from "../../shared/types.ts";
import { paperColors } from "./papers.tsx";
import { money } from "./ui.tsx";

/**
 * Settling up on Shopping: who owes you and whom you owe for gifts you split, from what each of you said
 * you put in (a gift's details). "Paid back" asks once more before it's recorded, since it can't be undone.
 */
export function SettleUp({ owed, onSettle }: { owed: Owed[]; onSettle: (personId: string) => Promise<boolean> }) {
  const [asking, setAsking] = useState<string | null>(null);
  return (
    <>
      {owed.map((o) => {
        const amount = money(Math.abs(o.cents));
        const name = o.person.name;
        return (
          <div key={o.person.id} className="owed tinted" style={paperColors(o.person)}>
            {asking === o.person.id ? (
              <>
                <p className="spacer">{o.cents > 0 ? `Did ${name} pay you back ${amount}?` : `Did you pay ${name} back ${amount}?`}</p>
                <div className="actions">
                  <button
                    className="btn small"
                    onClick={async () => {
                      if (await onSettle(o.person.id)) setAsking(null);
                    }}
                  >
                    Yes, paid back
                  </button>
                  <button className="btn small" onClick={() => setAsking(null)}>
                    Not yet
                  </button>
                </div>
              </>
            ) : (
              <>
                <span className="spacer">
                  <b>{o.cents > 0 ? `${name} owes you ${amount}` : `You owe ${name} ${amount}`}</b>
                  <span>For gifts you split</span>
                </span>
                <button className="btn small" onClick={() => setAsking(o.person.id)}>
                  Paid back
                </button>
              </>
            )}
          </div>
        );
      })}
    </>
  );
}
