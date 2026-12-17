import { useState } from "react";
import type { BuyingStatus, ShoppingGift } from "../../shared/types.ts";
import { DoneBuyingSheet } from "./sheets/DoneBuyingSheet.tsx";
import { Icon, PickRow, type IconName } from "./ui.tsx";

/** What the card asks the server to change. `bought`: gifts to mark as bought as you say you're done. */
export type BuyingChange = Partial<BuyingStatus> & { bought?: string[] };

/** Your gifts for them that "Done buying" offers to mark as bought: not bought yet, and not homemade (those aren't bought). */
const notBoughtYet = (gifts: ShoppingGift[]) => gifts.filter((g) => g.status === "getting" && g.how !== "made");

const chip = (icon: IconName) => (
  <span className="iconchip" aria-hidden="true">
    <Icon name={icon} size={18} />
  </span>
);

/**
 * A gifter's two private choices about someone's list: email me when new things go on it, and I'm
 * done buying for them. Only this person ever sees either, so the card says so. Saying you're done while
 * some of your gifts aren't marked as bought yet asks first (DoneBuyingSheet).
 */
export function BuyingCard({ buying, ownerName, gifts, onChange }: { buying: BuyingStatus; ownerName: string; gifts: ShoppingGift[]; onChange: (change: BuyingChange) => void }) {
  const [asking, setAsking] = useState(false);
  const notBought = notBoughtYet(gifts);
  const setDone = (on: boolean) => (on && notBought.length ? setAsking(true) : onChange({ done: on }));
  return (
    <div className="buying">
      <div className="group picker" role="group" aria-label={`Buying for ${ownerName}`}>
        <PickRow
          lead={chip("check")}
          name={`I'm done buying for ${ownerName}`}
          note={buying.done ? "The wishes still available are folded away. Turn this off to see them again and get emails about new wishes." : `Moves ${ownerName} to the end on your home screen and folds away the wishes still available.`}
          checked={buying.done}
          onChange={setDone}
        />
        <PickRow
          lead={chip("bell")}
          name="Email me about new wishes"
          note={buying.watching && buying.done ? `On, but paused while you're done buying for ${ownerName}.` : `Get an email when ${ownerName} adds to this list.`}
          checked={buying.watching}
          onChange={(on) => onChange({ watching: on })}
        />
      </div>
      <p className="hint">Only you can see this. {ownerName} doesn't.</p>
      {asking && (
        <DoneBuyingSheet
          ownerName={ownerName}
          notBought={notBought}
          total={gifts.length}
          onDone={(bought) => {
            setAsking(false);
            onChange({ done: true, bought });
          }}
          onClose={() => setAsking(false)}
        />
      )}
    </div>
  );
}
