import { useState } from "react";
import { Sheet } from "../ui.tsx";

export interface Day {
  /** "" is the list's own occasion, otherwise an occasion's id. */
  value: string;
  label: string;
}

/** What a gift's day is called, or "" when it isn't said. */
export const dayLabel = (days: Day[], pick: string | undefined) => (pick === undefined ? "" : (days.find((d) => d.value === pick)?.label ?? ""));

function DaySheet({ title, days, start, button, onPick, onClose }: { title: string; days: Day[]; start: string; button: string; onPick: (day: string) => void; onClose: () => void }) {
  const [day, setDay] = useState(start);
  return (
    <Sheet
      title={title}
      onClose={onClose}
      action={
        <button className="btn primary" onClick={() => onPick(day)}>
          {button}
        </button>
      }
    >
      <div className="field">
        <label htmlFor="gift-day">Which day will you give it?</label>
        <select id="gift-day" value={day} onChange={(e) => setDay(e.target.value)}>
          {days.map((d) => (
            <option key={d.value} value={d.value}>
              {d.label}
            </option>
          ))}
        </select>
        <span className="hint">The person it's for can't see this until that day. You can change it later.</span>
      </div>
    </Sheet>
  );
}

/** Takes an item that was left for the giver to place: says which day first. `onPick` gets where the button was, for the confetti. */
export function TakeButton({ days, label, title, onPick }: { days: Day[]; label: string; title: string; onPick: (day: string, at: { x: number; y: number }) => void }) {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  return (
    <>
      <button
        className="btn small primary"
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setAt({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
        }}
      >
        {label}
      </button>
      {at && (
        <DaySheet
          title={title}
          days={days}
          start={days[0].value}
          button={label}
          onPick={(day) => {
            onPick(day, at);
            setAt(null);
          }}
          onClose={() => setAt(null)}
        />
      )}
    </>
  );
}

/** Changes the day on a gift you've already taken. */
export function ChangeDayButton({ days, current, title, save }: { days: Day[]; current: string; title: string; save: (day: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="btn ghost small" onClick={() => setOpen(true)}>
        Change the day
      </button>
      {open && (
        <DaySheet
          title={title}
          days={days}
          start={current}
          button="Save"
          onPick={(day) => {
            save(day);
            setOpen(false);
          }}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
