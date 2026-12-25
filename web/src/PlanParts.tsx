import type { CSSProperties, ReactNode } from "react";
import type { Person } from "../../shared/types.ts";
import type { PlanView } from "../../shared/plans.ts";
import { Paper, paperColors } from "./papers.tsx";
import { PlanIcon, type PlanIconName } from "./planIcon.tsx";
import { PLAN_MAX } from "../../shared/plans.ts";

// The pieces a plan's pages share (PlanScreen, Plans, JoinPlan, PlanAfter and the sheets in sheets/PlanSheets.tsx).

/** Changes something about a plan and shows what the server answers. `said` is what the message at the bottom says after. */
export type RunPlan = (method: string, path: string, body?: unknown, said?: string) => Promise<boolean>;

type Whose = Pick<Person, "id" | "paper" | "ribbon">;

/** Everyone's paper side by side, filling whatever it's in: a plan is all of theirs. Past a dozen, the strips get too thin to tell apart. */
export const PaperStrips = ({ people }: { people: Whose[] }) => (
  <span className="paperstrips" aria-hidden="true">
    {people.slice(0, 12).map((p) => (
      <span key={p.id}>
        <Paper person={p} />
      </span>
    ))}
  </span>
);

/** The picture of something on a plan's list: a dashed outline while nobody is bringing it, then the paper of whoever is. */
export function PlanPic({ icon, by }: { icon: PlanIconName; by: Whose[] }) {
  return by.length ? (
    <span className="giftpic bought planpic" aria-hidden="true" style={{ ...paperColors(by[0]), "--t": "3.25rem" } as CSSProperties}>
      <PaperStrips people={by} />
      <span className="giftpic-in">
        <PlanIcon name={icon} />
      </span>
    </span>
  ) : (
    <span className="giftpic planpic needed" aria-hidden="true" style={{ "--t": "3.25rem" } as CSSProperties}>
      <span className="giftpic-in">
        <PlanIcon name={icon} />
      </span>
    </span>
  );
}

/** A section's title with a short count at the end of its line. */
export const CountHead = ({ title, count }: { title: string; count?: ReactNode }) => (
  <div className="counthead">
    <h2>{title}</h2>
    {count && <span className="hint">{count}</span>}
  </div>
);

/** A few things to choose one of, side by side. */
export function Choices<T extends string | number>({ label, value, options, onPick }: { label: string; value: T; options: { value: T; label: string }[]; onPick: (v: T) => void }) {
  return (
    <div className="field">
      <span className="fieldlabel">{label}</span>
      <div className="seg" role="group" aria-label={label}>
        {options.map((o) => (
          <button key={o.value} type="button" aria-pressed={o.value === value} className={o.value === value ? "on" : ""} onClick={() => onPick(o.value)}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** How many of something, up to `max`: buttons when that's only a few, else a box to type in. */
export function HowMany({ id, label = "How many?", value, max, onChange }: { id: string; label?: string; value: string; max: number; onChange: (v: string) => void }) {
  if (max <= 6) return <Choices label={label} value={value} options={Array.from({ length: max }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }))} onPick={onChange} />;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} className="short" inputMode="numeric" maxLength={2} value={value} onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))} />
    </div>
  );
}

/** The people you can say things for, as you'd call them: "Me" first. */
export const speaksFor = (view: PlanView) => view.people.filter((p) => p.yours).sort((a, b) => Number(b.id === view.me) - Number(a.id === view.me)).map((p) => ({ value: p.id, label: p.id === view.me ? "Me" : p.name }));

/** What a plan is called, when and where it is, and anything people should know: the same boxes to start one and to change it. */
export interface PlanDraft {
  title: string;
  startsOn: string;
  endsOn: string;
  startsAt: string;
  place: string;
  details: string;
}
export function PlanFields({ draft, onChange, example, children }: { draft: PlanDraft; onChange: (d: PlanDraft) => void; example: string; children?: ReactNode }) {
  const set = (more: Partial<PlanDraft>) => onChange({ ...draft, ...more });
  return (
    <>
      <div className="field">
        <label htmlFor="plan-title">What is it?</label>
        <input id="plan-title" maxLength={PLAN_MAX.title} placeholder={example} value={draft.title} onChange={(e) => set({ title: e.target.value })} />
      </div>
      {children}
      <div className="plandays">
        <div className="field">
          <label htmlFor="plan-starts">{draft.startsOn ? "First day (optional)" : "When is it? (optional)"}</label>
          <input id="plan-starts" type="date" value={draft.startsOn} onChange={(e) => set({ startsOn: e.target.value, ...(e.target.value ? {} : { endsOn: "", startsAt: "" }) })} />
        </div>
        {draft.startsOn && (
          <div className="field">
            <label htmlFor="plan-ends">Last day, if it's a trip (optional)</label>
            <input id="plan-ends" type="date" min={draft.startsOn} value={draft.endsOn} onChange={(e) => set({ endsOn: e.target.value })} />
          </div>
        )}
        {draft.startsOn && (
          <div className="field">
            <label htmlFor="plan-at">What time does it start? (optional)</label>
            <input id="plan-at" type="time" value={draft.startsAt} onChange={(e) => set({ startsAt: e.target.value })} />
          </div>
        )}
      </div>
      <div className="field">
        <label htmlFor="plan-place">Where is it? (optional)</label>
        <input id="plan-place" maxLength={PLAN_MAX.place} placeholder="e.g. 12 Elm Street, Springfield" value={draft.place} onChange={(e) => set({ place: e.target.value })} />
      </div>
      <div className="field">
        <label htmlFor="plan-details">Anything people should know? (optional)</label>
        <textarea id="plan-details" rows={3} maxLength={PLAN_MAX.details} placeholder="e.g. Park on the street. Dogs are welcome." value={draft.details} onChange={(e) => set({ details: e.target.value })} />
      </div>
    </>
  );
}
