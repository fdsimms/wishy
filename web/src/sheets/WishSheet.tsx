import { useState, type ReactNode } from "react";
import type { Item } from "../../../shared/types.ts";
import { Sheet, pictureUrl } from "../ui.tsx";

/**
 * A wish on someone else's list, opened from its row (WishRow): its picture, large, over the whole wish as the
 * list showed it before rows, with every link and button (`children`, ListScreen's card). There's no one action
 * to pin at the bottom: which buttons a wish has depends on who is getting it, so they stay on the card.
 */
export function WishSheet({ item, ownerName, onClose, children }: { item: Item; ownerName: string; onClose: () => void; children: ReactNode }) {
  const [broken, setBroken] = useState(false);
  return (
    <Sheet title={`${ownerName}'s wish`} onClose={onClose} closeLabel="Close">
      {item.image && !broken && <img className="wishpic gift-private" src={pictureUrl(item.image)} alt="" referrerPolicy="no-referrer" onError={() => setBroken(true)} />}
      <div className="items">{children}</div>
    </Sheet>
  );
}
