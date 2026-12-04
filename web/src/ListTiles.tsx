import type { ReactNode } from "react";
import type { HomeView } from "../../shared/types.ts";
import { ListAvailability } from "./ListAvailability.tsx";
import { Avatar } from "./ui.tsx";

/**
 * Other people's lists as a grid of small tiles (two to a row on a phone), so a family of ten fits on
 * a screen or two instead of a long column of rows. Home's shared lists and the lists you look after
 * both use it. `extra` adds a list's badges (done buying, new comments) under its bar.
 */
export function ListTiles({ lists, showTitle, extra }: { lists: HomeView["shared"]; showTitle: boolean; extra?: (l: HomeView["shared"][number]) => ReactNode }) {
  return (
    <div className="tiles">
      {lists.map((l) => (
        <a key={l.id} className={`tile${l.itemCount === 0 ? " empty" : ""}${l.newComments > 0 ? " new" : ""}`} href={`#/list/${l.id}`}>
          <span className="tilehead">
            <Avatar person={l.owner} size={40} />
            <h3>{l.owner.name}</h3>
          </span>
          <ListAvailability list={l} title={showTitle} />
          {extra?.(l)}
        </a>
      ))}
    </div>
  );
}
