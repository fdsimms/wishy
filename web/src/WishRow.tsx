import type { ReactNode } from "react";
import type { Item } from "../../shared/types.ts";
import { Icon, PriorityBadge, Thumb, money } from "./ui.tsx";

/**
 * A wish on someone else's list, as one short row: its picture, name and price, the first line of its
 * note, who's getting it, and one button. A tap anywhere else on the row opens the whole wish in a sheet
 * (`onOpen`), where everything the row leaves out is: the store's links, Check price now, the rest of the
 * note and every other button. So the row only drops what the sheet shows.
 *
 * What changes what to buy stays on the row: how much they want it, the occasion, "Exact one only" and
 * "More than one person can get this". The category is left off: the sheet shows it, and on a long list
 * (groupsByDefault) a group's heading names it.
 */
export function WishRow({ item: it, showPriority, occasion, status, action, onOpen }: { item: Item; showPriority: boolean; occasion: string; status: ReactNode; action: ReactNode; onOpen: () => void }) {
  const priority = showPriority && it.priority !== "like";
  const eyebrow = priority || !!occasion || it.openEnded || it.exact;
  return (
    <div className="wish">
      <Thumb src={it.image} size={64} secret />
      <div className="wtext">
        {eyebrow && (
          <span className="eyebrow">
            {priority && <PriorityBadge priority={it.priority} />}
            {occasion && <span className="pill">For {occasion}</span>}
            {it.openEnded && <span className="pill">More than one person can get this</span>}
            {it.exact && <span className="pill">Exact one only</span>}
          </span>
        )}
        <div className="head">
          <h3 className="title gift-private">{it.title}</h3>
          <span className="price">
            {money(it.priceCents)}
            {it.qty > 1 && <span className="hint"> × {it.qty}</span>}
            <Icon name="chevron-right" className="chev" size={16} />
          </span>
        </div>
        {it.notes && <div className="wnote gift-private">{it.notes}</div>}
        <div className="wfoot">
          {status}
          {action}
        </div>
      </div>
      <button className="wopen" onClick={onOpen} aria-label={`More about ${it.title}`} />
    </div>
  );
}
