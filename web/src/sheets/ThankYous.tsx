import type { ListView, Person } from "../../../shared/types.ts";
import { Avatar, PickRow, joinNames } from "../ui.tsx";

// After the reveal date: everything the owner was given, by who gave it, with a box to tick once they've
// said thank you. Only the owner sees it, and only for gifts they can already see.

interface Gift {
  claimId: string;
  title: string;
  givers: Person[];
  thanked: boolean;
}

/** The gifts the owner can see and could thank someone for: on the list and not on it. */
export function giftsToThank(view: ListView): Gift[] {
  const onList = view.items
    .filter((it) => !it.draft)
    .flatMap((it) => (it.claims ?? []).map((c) => ({ claimId: c.id, title: it.title, givers: c.givers, thanked: !!c.thanked })));
  const offList = (view.offList ?? []).map((o) => ({ claimId: o.id, title: o.title, givers: o.givers, thanked: !!o.thanked }));
  return [...onList, ...offList];
}

export function ThankYous({ view, meId, run }: { view: ListView; meId: string; run: (m: string, p: string, b?: unknown, done?: string) => Promise<boolean> }) {
  const gifts = giftsToThank(view);
  if (!gifts.length) return null;
  // People who gave together are thanked together, so their gifts sit next to each other.
  const sorted = [...gifts].sort((a, b) => joinNames(a.givers).localeCompare(joinNames(b.givers)));
  const done = gifts.filter((g) => g.thanked).length;
  return (
    <div className="section">
      <h2>Thank-you notes</h2>
      <p className="hint">{done === gifts.length ? "You've thanked everyone. Only you see this." : `Check each gift once you've said thank you. ${done} of ${gifts.length} done. Only you see this.`}</p>
      <div className="group picker" role="group" aria-label="Thank-you notes">
        {sorted.map((g) => (
          <PickRow
            key={g.claimId}
            lead={<Avatar person={g.givers[0] ?? { id: "", name: "?" }} size={28} />}
            name={g.title}
            note={`From ${joinNames(g.givers, meId)}`}
            checked={g.thanked}
            onChange={(on) => run("PUT", `/api/claims/${g.claimId}/thanked`, { thanked: on })}
          />
        ))}
      </div>
    </div>
  );
}
