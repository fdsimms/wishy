import type { ReactNode } from "react";
import type { HomeView } from "../../shared/types.ts";
import { ListAvailability } from "./ListAvailability.tsx";
import { Avatar, Icon } from "./ui.tsx";

/**
 * Other people's lists: short rows in one card on a phone, a grid of tiles from 700px wide (styles.css,
 * ".tiles"). Home's shared lists and the lists you look after both use it. `extra` adds a list's badges
 * (done buying, new comments) under its bar.
 */
export function ListTiles({ lists, showTitle, extra }: { lists: HomeView["shared"]; showTitle: boolean; extra?: (l: HomeView["shared"][number]) => ReactNode }) {
  return (
    <div className="tiles">
      {lists.map((l) => (
        <a key={l.id} className={`tile${l.itemCount === 0 ? " empty" : ""}${l.newComments > 0 ? " new" : ""}`} href={`#/list/${l.id}`}>
          <Avatar person={l.owner} size={40} />
          <span className="tilebody">
            <h3>{l.owner.name}</h3>
            <ListAvailability list={l} title={showTitle} />
            {extra?.(l)}
          </span>
          <Icon name="chevron-right" className="chev" size={18} />
        </a>
      ))}
    </div>
  );
}
