import type { BuyingStatus } from "../../shared/types.ts";
import { Icon, PickRow, type IconName } from "./ui.tsx";

const chip = (icon: IconName) => (
  <span className="iconchip" aria-hidden="true">
    <Icon name={icon} size={18} />
  </span>
);

/**
 * A gifter's two private choices about someone's list: email me when new things go on it, and I'm
 * done buying for them. Only this person ever sees either, so the card says so.
 */
export function BuyingCard({ buying, ownerName, onChange }: { buying: BuyingStatus; ownerName: string; onChange: (change: Partial<BuyingStatus>) => void }) {
  return (
    <div className="buying">
      <div className="group picker" role="group" aria-label={`Buying for ${ownerName}`}>
        <PickRow
          lead={chip("check")}
          name={`I'm done buying for ${ownerName}`}
          note={buying.done ? "This list is marked done for you. Turn this off to get emails about new wishes again." : "Marks this list done on your home screen."}
          checked={buying.done}
          onChange={(on) => onChange({ done: on })}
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
    </div>
  );
}
