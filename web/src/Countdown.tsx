import { useRef } from "react";
import type { HomeView } from "../../shared/types.ts";
import { daysUntil, occasionTitle, weekdayDate } from "./occasionDates.ts";
import { Icon, useSnow } from "./ui.tsx";
import { useChristmasLook } from "./season.ts";

/** Whether Home's countdown carries Your shopping: once a gift is picked and there's something to count down to. Home leaves its own Your shopping card out then. */
export const countdownHasShopping = (home: HomeView | null | undefined) => !!home && home.shopping.gifts > 0 && home.upcoming.length > 0;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * Home's one festive moment: the days until whatever comes next for you or the people whose lists you see,
 * over falling snow while the Christmas look is on. Once you've picked a gift it also says how far along
 * your shopping is and opens Your shopping, so how long and how close are answered in one place.
 */
export function Countdown({ home }: { home: HomeView }) {
  const snow = useRef<HTMLCanvasElement>(null);
  useSnow(snow);
  const christmas = useChristmasLook();
  const next = home.upcoming[0];
  if (!next) return null;
  const days = daysUntil(next.date);
  const what = occasionTitle(next, next.person.name, next.mine);
  const [big, line, sub] =
    days > 0
      ? [String(days), `${days === 1 ? "day" : "days"} until ${what}`, weekdayDate(next.date)]
      : [<Icon key="i" name="gift" size={44} />, next.key === "christmas" ? "Merry Christmas!" : `Today is ${what}!`, weekdayDate(next.date)];
  const shop = countdownHasShopping(home) ? home.shopping : null;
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
