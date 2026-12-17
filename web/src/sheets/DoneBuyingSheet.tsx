import { useState } from "react";
import type { ShoppingGift } from "../../../shared/types.ts";
import { PickRow, Sheet } from "../ui.tsx";

/**
 * Asked when you say you're done buying for someone while some of your gifts for them aren't marked
 * as bought yet. Being done usually means they are, so it offers to mark them in the same step, and
 * names each one so nothing is marked that you didn't see. Homemade gifts aren't bought, so they
 * never come here.
 */
export function DoneBuyingSheet({ ownerName, notBought, total, onDone, onClose }: { ownerName: string; notBought: ShoppingGift[]; total: number; onDone: (bought: string[]) => void; onClose: () => void }) {
  const [mark, setMark] = useState(true);
  const one = notBought.length === 1;
  return (
    <Sheet
      title={`Done buying for ${ownerName}?`}
      onClose={onClose}
      action={
        <button className="btn primary" onClick={() => onDone(mark ? notBought.map((g) => g.claimId) : [])}>
          I'm done buying
        </button>
      }
    >
      <p>
        {one ? (total === 1 ? "Your gift" : `1 of your ${total} gifts`) : `${notBought.length} of your ${total} gifts`} for {ownerName} {one ? "isn't" : "aren't"} marked as bought yet:
      </p>
      <ul className="plainlist">
        {notBought.map((g) => (
          <li key={g.claimId}>{g.title}</li>
        ))}
      </ul>
      <div className="group picker">
        <PickRow lead={null} name={one ? "Mark it as bought" : "Mark them as bought"} note="You can change each one later on Your shopping." checked={mark} onChange={setMark} />
      </div>
    </Sheet>
  );
}
