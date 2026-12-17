import type { ReactNode } from "react";
import type { HomeView } from "../../shared/types.ts";
import { ListAvailability } from "./ListAvailability.tsx";
import { Avatar, Icon, money } from "./ui.tsx";

type Tile = HomeView["shared"][number];

/**
 * A list you said you're done buying for: what's still available and your budget no longer ask you to
 * shop, so the tile says only that you're done, what you're getting them and what it came to.
 */
function DoneBuying({ list, title }: { list: Tile; title: boolean }) {
  return (
    <>
      {title && <span className="sub">{list.title}</span>}
      <span className="sub doneline">
        <Icon name="check" size={14} /> Done buying
      </span>
      {list.myGifts > 0 && <span className="sub">You're getting {list.myGifts}</span>}
      {list.spentCents > 0 && <span className="sub">{money(list.spentCents)} spent</span>}
    </>
  );
}

/** Lists you're done buying for go after the rest, each group keeping its own order. */
export const doneLast = (lists: Tile[]) => [...lists].sort((a, b) => Number(a.done) - Number(b.done));

/**
 * Other people's lists: short rows in one card on a phone, a grid of tiles from 700px wide (styles.css,
 * ".tiles"). Home's shared lists and the lists you look after both use it. `extra` adds a list's badges
 * (what you're getting, new comments) under its bar. A list you're done buying for is a quiet one
 * (DoneBuying) in place of the count, bar and budget.
 */
export function ListTiles({ lists, showTitle, extra }: { lists: Tile[]; showTitle: boolean; extra?: (l: Tile) => ReactNode }) {
  return (
    <div className="tiles">
      {lists.map((l) => (
        <a key={l.id} className={`tile${l.done ? " quiet" : l.itemCount === 0 ? " empty" : ""}${l.newComments > 0 ? " new" : ""}`} href={`#/list/${l.id}`}>
          <Avatar person={l.owner} size={40} />
          <span className="tilebody">
            <h3>{l.owner.name}</h3>
            {l.done ? <DoneBuying list={l} title={showTitle} /> : <ListAvailability list={l} title={showTitle} />}
            {extra?.(l)}
          </span>
          <Icon name="chevron-right" className="chev" size={18} />
        </a>
      ))}
    </div>
  );
}
