import type { Person, ShoppingGift } from "../../../shared/types.ts";
import { Fold } from "../ListTabs.tsx";
import { giftYear } from "../occasionDates.ts";
import { GiftPic } from "../papers.tsx";
import { joinNames } from "../ui.tsx";
import { iconFor } from "../wishIcon.tsx";
import { openedText } from "./WrapSheet.tsx";
import { WishRow } from "../WishRow.tsx";

/** At the end of Shopping: what you gave each person before, so you don't give the same thing twice. */
export function PastGifts({ past }: { past: ShoppingGift[] }) {
  if (!past.length) return null;
  const people = [...new Map(past.map((g) => [g.for.id, g.for] as const)).values()].sort((a: Person, b: Person) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
  return (
    <Fold title="Gifts you gave before">
      <p className="lede">So you don't give the same thing twice.</p>
      {people.map((p) => (
        <section key={p.id}>
          <h2>{p.name}</h2>
          <div className="items">
            {past
              .filter((g) => g.for.id === p.id)
              .map((g) => (
                <WishRow
                  key={g.claimId}
                  pic={<GiftPic person={p} wrap="wrapped" icon={iconFor(g.title, g.category)} />}
                  title={g.title}
                  facts={[[g.forName, giftYear(g)].filter(Boolean).join(" "), g.with.length > 0 && `With ${joinNames(g.with)}`, g.opening && openedText(g, p.name)]}
                  secret
                />
              ))}
          </div>
        </section>
      ))}
    </Fold>
  );
}
