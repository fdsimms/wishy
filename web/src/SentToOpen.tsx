import { useState } from "react";
import { REMIND_AFTER } from "../../shared/openings.ts";
import type { ShoppingGift } from "../../shared/types.ts";
import type { GiftRun } from "./giftSteps.ts";
import { daysUntil } from "./occasionDates.ts";
import { GiftPic } from "./papers.tsx";
import { WrapSheet, openedText } from "./sheets/WrapSheet.tsx";
import { longDate } from "./ui.tsx";
import { iconFor } from "./wishIcon.tsx";
import { WishRow } from "./WishRow.tsx";

/** An opened one stays here this long, so its giver sees that it was. Then it's only under the gifts they gave before. */
const SHOW_OPENED = 30;

/** On Shopping, once their day has come: the things you wrapped for people to open in Wishy, and whether they have. */
export function SentToOpen({ past, run }: { past: ShoppingGift[]; run: GiftRun }) {
  const [changing, setChanging] = useState<ShoppingGift | null>(null);
  // The ones still waiting come first: those are the ones to do something about.
  const sent = past.filter((g) => g.opening && (!g.opening.openedOn || daysUntil(g.opening.openedOn) >= -SHOW_OPENED)).sort((a, b) => Number(!!a.opening!.openedOn) - Number(!!b.opening!.openedOn));
  if (!sent.length) return null;
  return (
    <section>
      <h2>Sent to open in Wishy</h2>
      <div className="items">
        {sent.map((g) => {
          const { mine, openedOn, remindedOn } = g.opening!;
          const canRemind = mine && !openedOn && daysUntil(remindedOn ?? g.revealOn!) <= -REMIND_AFTER;
          return (
            <WishRow
              key={g.claimId}
              pic={<GiftPic person={g.for} wrap={openedOn ? "bought" : "wrapped"} icon={iconFor(g.title, g.category)} secret />}
              title={g.title}
              facts={[`For ${g.for.name}`, openedText(g, g.for.name), !openedOn && remindedOn && `You reminded ${g.for.name} on ${longDate(remindedOn)}`]}
              secret
              onOpen={mine && !openedOn ? () => setChanging(g) : undefined}
              openLabel={`Change what's inside ${g.title}`}
              end={
                canRemind && (
                  <button className="btn small" onClick={() => run("POST", `/api/claims/${g.claimId}/remind`, undefined, `We emailed ${g.for.name} to remind them.`)}>
                    Remind {g.for.name}
                  </button>
                )
              }
            />
          );
        })}
      </div>
      {changing && <WrapSheet listId={changing.listId} name={changing.for.name} gift={changing} run={run} onClose={() => setChanging(null)} />}
    </section>
  );
}
