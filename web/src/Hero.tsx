import type { CSSProperties } from "react";
import type { HomeView } from "../../shared/types.ts";
import { daysUntil, occasionTitle } from "./occasionDates.ts";
import { MiniGift } from "./papers.tsx";
import { Icon, useMe } from "./ui.tsx";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const upperFirst = (s: string) => s[0].toUpperCase() + s.slice(1);

/** How far along your gifts are, in a few words: "5 gifts bought, 2 to go". Home and Shopping both say it. */
export function giftsLine({ gifts, notBought, wrapped }: { gifts: number; notBought: number; wrapped: number }): string {
  const bought = gifts - notBought;
  if (!bought) return `${plural(gifts, "gift", "gifts")} to buy`;
  if (notBought) return `${plural(bought, "gift", "gifts")} bought, ${notBought} to go`;
  if (wrapped === gifts) return gifts === 1 ? "Your gift is wrapped" : `All ${gifts} gifts are wrapped`;
  return gifts === 1 ? "Your gift is bought" : `All ${gifts} gifts are bought`;
}

const STEPS = { wrapped: 0, bought: 1, picked: 2 };

/**
 * The top of Home: how long until whatever comes next, for you or the people whose lists you see, and every gift
 * you're giving in one line of small parcels: wrapped, in their paper, or a dashed outline until it's bought. How
 * long is left and how much there is to do, in one look. It opens Shopping.
 */
export function Hero({ home }: { home: HomeView }) {
  const me = useMe();
  const next = home.upcoming[0];
  const { shopping } = home;
  const days = next ? daysUntil(next.date) : 0;
  const what = next && occasionTitle(next, next.person.name, next.mine);
  const title = !next
    ? `Hi, ${me.name}`
    : days > 1
      ? `${upperFirst(what)} is in ${days} days`
      : days === 1
        ? `${upperFirst(what)} is tomorrow`
        : next.key === "christmas"
          ? "Merry Christmas!"
          : next.key === "birthday" && next.mine
            ? `Happy birthday, ${me.name}!`
            : `Today is ${what}`;
  // None in an answer saved on this device before there were any (offline.ts), or from a server not updated yet.
  const parcels = [...(shopping.parcels ?? [])].sort((a, b) => STEPS[a.step] - STEPS[b.step]);
  return (
    <div className="hero">
      <h1>{title}</h1>
      {shopping.gifts > 0 ? (
        <a className="herolink" href="#/shopping">
          <span className="minigifts" style={{ "--n": parcels.length } as CSSProperties}>
            {parcels.map((p, i) => (
              <MiniGift key={i} person={p.for} wrap={p.step} />
            ))}
          </span>
          <span className="herolink-t">
            {giftsLine({ ...shopping, wrapped: parcels.filter((p) => p.step === "wrapped").length })}
            <Icon name="chevron-right" />
          </span>
        </a>
      ) : shopping.saved > 0 ? (
        <a className="herolink" href="#/shopping">
          <span className="herolink-t">
            {plural(shopping.saved, "idea", "ideas")} to buy
            <Icon name="chevron-right" />
          </span>
        </a>
      ) : home.shared.some((l) => l.availableCount > 0) ? (
        <p className="lede">Open someone's list to pick a gift for them. Nobody else will buy the same one.</p>
      ) : null}
    </div>
  );
}
