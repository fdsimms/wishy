import { useState } from "react";
import { createPortal } from "react-dom";
import { recipientsOf } from "../../shared/shares.ts";
import type { ShoppingGift } from "../../shared/types.ts";
import { NEXT_LABEL, nextStep, stepFact, useGiftSteps, type GiftRun } from "./giftSteps.ts";
import { forText } from "./occasionDates.ts";
import { GiftPic, wrapOf } from "./papers.tsx";
import { GiftSheet } from "./sheets/GiftSheet.tsx";
import { openedText } from "./sheets/WrapSheet.tsx";
import { Icon, joinNames, money } from "./ui.tsx";
import { iconFor } from "./wishIcon.tsx";
import { WishRow } from "./WishRow.tsx";

/**
 * A gift you're giving, the same on someone's list and on Shopping: its picture (dashed until it's bought,
 * then in their paper, then with a ribbon), what it is, where it is, and one button for the next step. Everything
 * else about it is in its sheet, which a tap anywhere else on the row opens.
 *
 * `personId` is whose gifts it's shown among, so a gift for several people names the others. `onWish` opens the
 * wish it came from, on a page that has it; anywhere else the sheet links to it.
 */
export function GiftRow({ gift: g, run, personId, lastWrapped, onWish }: { gift: ShoppingGift; run: GiftRun; personId: string; lastWrapped?: string; onWish?: (itemId: string) => void }) {
  const [open, setOpen] = useState(false);
  const { to } = useGiftSteps(g, run, lastWrapped);
  const next = nextStep(g);
  const others = recipientsOf(g).filter((p) => p.id !== personId);
  return (
    <>
      <WishRow
        pic={<GiftPic person={recipientsOf(g).find((p) => p.id === personId) ?? g.for} wrap={wrapOf(g)} icon={iconFor(g.title, g.category)} image={g.image} secret />}
        title={g.title}
        secret
        facts={[
          stepFact(g),
          g.myShareCents != null && money(g.myShareCents),
          g.with.length > 0 && `Splitting it with ${joinNames(g.with)}`,
          others.length > 0 && `Also for ${joinNames(others)}`,
          // Christmas is what most gifts are for, so only the others say what they're for.
          g.opening ? openedText(g, g.for.name) : g.forName !== "Christmas" && forText(g),
          g.private && `Only you${g.with.length ? " and the people splitting it" : ""} can see it`,
          g.offList && "Not on the list",
          g.removed && <span className="removed">{g.for.name} took this off their list</span>,
        ]}
        openLabel={`Details for ${g.title}`}
        onOpen={() => setOpen(true)}
        end={
          next ? (
            <button className="btn small" onClick={() => to(next)}>
              {NEXT_LABEL[next]}
            </button>
          ) : (
            <Icon name="chevron-right" className="chev" />
          )
        }
      />
      {/* On the page itself, so it opens over everything wherever the row is. */}
      {open && createPortal(<GiftSheet gift={g} run={run} lastWrapped={lastWrapped} onWish={onWish} onClose={() => setOpen(false)} />, document.body)}
    </>
  );
}
