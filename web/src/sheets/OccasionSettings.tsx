import type { Occasion, OccasionSettings } from "../../../shared/types.ts";

// The dates on Edit list: a birthday, Christmas, and any others.

export type CustomDraft = Omit<Occasion, "id"> & { id?: string };
export interface DatesDraft {
  /** 1 to 12 as two digits, or "". */
  month: string;
  day: string;
  christmas: boolean;
  custom: CustomDraft[];
}

export const datesDraft = (s: OccasionSettings): DatesDraft => ({ month: s.birthday.slice(0, 2), day: s.birthday.slice(3), christmas: s.christmas, custom: s.custom.map((o) => ({ ...o })) });

/** What's wrong with the dates, or "" when they can be saved. */
export function datesProblem(d: DatesDraft): string {
  if (!d.month !== !d.day) return "Pick both the month and the day of the birthday, or neither.";
  if (d.custom.some((o) => !o.name.trim())) return "Give each occasion a name.";
  if (d.custom.some((o) => !o.date)) return "Pick a date for each occasion.";
  return "";
}

export const datesBody = (d: DatesDraft) => ({ birthday: d.month ? `${d.month}-${d.day}` : "", christmas: d.christmas, occasions: d.custom });

const two = (n: number) => String(n).padStart(2, "0");
const MONTHS = Array.from({ length: 12 }, (_, i) => ({ value: two(i + 1), label: new Date(2000, i, 1).toLocaleDateString("en-US", { month: "long" }) }));
const MAX = 10;

export function OccasionFields({ dates, name, onChange }: { dates: DatesDraft; name?: string; onChange: (d: DatesDraft) => void }) {
  const days = dates.month ? new Date(2000, Number(dates.month), 0).getDate() : 31;
  const custom = (i: number, change: Partial<CustomDraft>) => onChange({ ...dates, custom: dates.custom.map((o, j) => (j === i ? { ...o, ...change } : o)) });
  return (
    <>
      <div className="field">
        <span className="fieldlabel">{name ? `${name}'s birthday` : "Your birthday"} (optional)</span>
        <div className="row">
          <select aria-label="Birthday month" value={dates.month} onChange={(e) => onChange({ ...dates, month: e.target.value })}>
            <option value="">Month</option>
            {MONTHS.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
          <select aria-label="Birthday day" value={dates.day} onChange={(e) => onChange({ ...dates, day: e.target.value })}>
            <option value="">Day</option>
            {Array.from({ length: days }, (_, i) => (
              <option key={i} value={two(i + 1)}>
                {i + 1}
              </option>
            ))}
          </select>
        </div>
      </div>
      <label className="check">
        <input type="checkbox" checked={dates.christmas} onChange={(e) => onChange({ ...dates, christmas: e.target.checked })} /> {name ? `${name} gets` : "I get"} Christmas gifts
      </label>
      <div className="field settings-group">
        <span className="fieldlabel">Other occasions</span>
        <span className="hint">e.g. A wedding or a housewarming.</span>
        {dates.custom.map((o, i) => (
          <div className="occasion-edit" key={o.id ?? `new-${i}`}>
            <div className="occasion-fields">
              <div className="field">
                <label htmlFor={`occasion-name-${i}`}>Name</label>
                <input id={`occasion-name-${i}`} value={o.name} maxLength={40} onChange={(e) => custom(i, { name: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor={`occasion-date-${i}`}>Date</label>
                <input id={`occasion-date-${i}`} type="date" value={o.date} onChange={(e) => custom(i, { date: e.target.value })} />
              </div>
            </div>
            <label className="check">
              <input type="checkbox" checked={o.yearly} onChange={(e) => custom(i, { yearly: e.target.checked })} /> Every year
            </label>
            <button className="btn ghost small danger start" onClick={() => onChange({ ...dates, custom: dates.custom.filter((_, j) => j !== i) })}>
              Remove {o.name.trim() || "this occasion"}
            </button>
          </div>
        ))}
        {dates.custom.length < MAX && (
          <button className="btn small start" onClick={() => onChange({ ...dates, custom: [...dates.custom, { name: "", date: "", yearly: false }] })}>
            Add an occasion
          </button>
        )}
      </div>
    </>
  );
}
