import { useState } from "react";
import { Icon, type IconName } from "./ui.tsx";
import { PickPartnerSheet } from "./sheets/PartnerSheet.tsx";
import { canInstall } from "./install.ts";
import { Fold } from "./ListTabs.tsx";

function Row({ icon, title, sub, onClick }: { icon: IconName; title: string; sub?: string; onClick: () => void }) {
  return (
    <button className="listcard" onClick={onClick}>
      <span className="iconchip small" aria-hidden="true">
        <Icon name={icon} size={16} />
      </span>
      <span className="meta">
        <span className="rowtitle">{title}</span>
        {sub && <span className="sub">{sub}</span>}
      </span>
      <Icon name="chevron-right" className="chev" size={18} />
    </button>
  );
}

/**
 * For someone who isn't using lists they look after, a partner or groups (yet): those and drawing names as
 * one short list of what they can do, instead of sections that each explain themselves. Folded
 * to one row, so Home isn't a page of features to try every time it opens. Once they use one, Home
 * shows that feature's own section as before.
 */
export function MoreCard({ onAddKept, onGroups, onSanta, onInstall, onChanged }: { onAddKept: () => void; onGroups: () => void; onSanta: () => void; onInstall: () => void; onChanged: () => void }) {
  const [picking, setPicking] = useState(false);
  return (
    <div className="section">
      <Fold title="More you can do" count={0}>
        <div className="group">
          <Row icon="users" title="Make a group" sub="Everyone in it sees each other's lists." onClick={onGroups} />
          <Row icon="gift" title="Draw names" sub="Like Secret Santa: everyone buys for one person." onClick={onSanta} />
          <Row icon="users" title="Make a list for someone else" sub="Like a young child or a grandparent who won't use Wishy." onClick={onAddKept} />
          <Row icon="users" title="Share wishes with a partner" sub="Put a wish on both your lists." onClick={() => setPicking(true)} />
          {canInstall() && <Row icon="phone" title="Add to home screen" onClick={onInstall} />}
        </div>
      </Fold>
      {picking && <PickPartnerSheet onDone={onChanged} onClose={() => setPicking(false)} />}
    </div>
  );
}
