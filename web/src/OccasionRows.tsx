import type { OccasionChoice } from "../../shared/types.ts";
import { Icon, longDate } from "./ui.tsx";

/** At the top of your list: the dates your gifts can be for, each opening Edit list to change them. */
export function OccasionRows({ occasions, hasBirthday, name, onEdit }: { occasions: OccasionChoice[]; hasBirthday: boolean; name?: string; onEdit: () => void }) {
  const row = (key: string, title: string, sub: string, action: string) => (
    <button key={key} className="listcard" onClick={onEdit}>
      <span className="iconchip small" aria-hidden="true">
        <Icon name="gift" size={16} />
      </span>
      <span className="meta">
        <span className="rowtitle">{title}</span>
        <span className="sub">{sub}</span>
      </span>
      <span className="hint">{action}</span>
    </button>
  );
  return (
    <div className="group">
      {!hasBirthday && row("add-birthday", name ? `${name}'s birthday` : "Your birthday", "Not added yet", "Add")}
      {occasions.map((o) => row(o.key, o.key === "birthday" ? (name ? `${name}'s birthday` : "Your birthday") : o.name, longDate(o.date), "Edit"))}
    </div>
  );
}
