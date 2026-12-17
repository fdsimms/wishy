import { useRef } from "react";
import type { HomeView } from "../../shared/types.ts";
import { Icon, useSnow } from "./ui.tsx";
import { useChristmasLook } from "./season.ts";

/** Days until Christmas, in the phone's own time zone: 0 on Christmas Day, negative after it. */
export function daysUntilChristmas(now = new Date()) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((new Date(now.getFullYear(), 11, 25).getTime() - today.getTime()) / 86400000);
}

/** Whether Home's countdown carries Your shopping: once a gift is picked, and only before Christmas. Home leaves its own Your shopping card out then. */
export const countdownHasShopping = (shopping: HomeView["shopping"] | undefined) => !!shopping && shopping.gifts > 0 && daysUntilChristmas() > 0;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * Home's one festive moment: the days until Christmas, over falling snow. Once you've picked a gift it
 * also says how far along your shopping is and opens Your shopping, so the two questions December asks
 * (how long, how close) are answered in one place at the top of the screen instead of two cards.
 */
export function Countdown({ shopping, shoppingSummary }: { shopping: boolean; shoppingSummary?: HomeView["shopping"] }) {
  const snow = useRef<HTMLCanvasElement>(null);
  useSnow(snow);
  const christmas = useChristmasLook();
  const days = daysUntilChristmas();
  const [big, line, sub] =
    days > 0
      ? [String(days), `${days === 1 ? "day" : "days"} until Christmas`, shopping ? null : "Time to make your list."]
      : days === 0
        ? [<Icon key="i" name="gift" size={44} />, "Merry Christmas!", "Enjoy the day."]
        : [<Icon key="i" name="gift" size={44} />, "Hope you had a good Christmas.", "Open your list to see who got you what."];
  const shop = countdownHasShopping(shoppingSummary) ? shoppingSummary! : null;
  const got = shop ? shop.gifts - shop.notBought : 0;
  return (
    <div className="countdown">
      <canvas ref={snow} aria-hidden="true" />
      {christmas && <Icon name="star" size={20} fill className="countdown-star" />}
      <div className="countrow">
        <div className="num">{big}</div>
        <div className="txt">
          <b>{line}</b>
          {sub}
        </div>
      </div>
      {shop && (
        <a className="countshop" href="#/shopping">
          {/* The bar is what the words under it say: how many of your gifts you've got. */}
          <div className="bar" role="img" aria-label={`Got ${got} of ${shop.gifts}`}>
            <i style={{ width: `${(got / shop.gifts) * 100}%` }} />
          </div>
          <span className="countshop-row">
            <span className="countshop-facts">
              <span>{shop.notBought ? `Got ${got} of ${plural(shop.gifts, "gift", "gifts")}` : "You've got everything."}</span>
              {shop.saved > 0 && <span>{plural(shop.saved, "idea", "ideas")} to buy</span>}
            </span>
            <b>
              Your shopping <Icon name="chevron-right" size={16} />
            </b>
          </span>
        </a>
      )}
    </div>
  );
}
