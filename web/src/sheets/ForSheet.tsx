import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { ListView, OccasionChoice } from "../../../shared/types.ts";
import { api, errorText } from "../api.ts";
import { dayFromNow } from "../occasionDates.ts";
import { Sheet, longDate } from "../ui.tsx";

// "What's it for?": the occasion a gift is for, which decides when its person finds out who got it.

/** An occasion's key, or "date" with `on`, the day the person finds out. */
export interface ForPick {
  occasion: string;
  on: string;
}

/** The next thing coming up, or a day to be picked when nothing is. */
export const startPick = (choices: OccasionChoice[]): ForPick => ({ occasion: choices[0]?.key ?? "date", on: "" });

/** A gift's pick as it stands now. */
export const pickOf = (choices: OccasionChoice[], g: { forName: string; revealOn: string | null }): ForPick => {
  const found = choices.find((c) => c.name === g.forName);
  return found ? { occasion: found.key, on: "" } : { occasion: "date", on: g.revealOn ?? "" };
};

export const pickBody = (p: ForPick) => (p.occasion === "date" ? { occasion: "date", on: p.on } : { occasion: p.occasion });

/** What's missing from a pick, or "" when it can be sent. */
export const pickProblem = (p: ForPick) => (p.occasion === "date" && !p.on ? "Pick the day they find out who got it." : "");

/** The occasions on a list, asked for when a screen doesn't have the list itself (a gift on Your shopping). */
export function useOccasions(listId: string, known?: OccasionChoice[]): { choices: OccasionChoice[] | null; error: string } {
  const [loaded, setLoaded] = useState<OccasionChoice[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!known) api<ListView>("GET", `/api/lists/${listId}`).then((v) => setLoaded(v.occasions), (e) => setError(errorText(e)));
  }, [listId]);
  return { choices: known ?? loaded, error };
}

export function ForField({ id, name, choices, pick, onChange, label = "What's it for?" }: { id: string; name: string; choices: OccasionChoice[]; pick: ForPick; onChange: (p: ForPick) => void; label?: string }) {
  const chosen = choices.find((c) => c.key === pick.occasion);
  const row = (key: string, title: string, sub: string) => (
    <label key={key} className="pickrow">
      <span className="spacer">
        <span className="pickname">{title}</span>
        <span className="hint">{sub}</span>
      </span>
      <input type="radio" name={id} checked={pick.occasion === key} onChange={() => onChange({ ...pick, occasion: key })} />
    </label>
  );
  return (
    <div className="field">
      <span className="fieldlabel" id={`${id}-label`}>
        {label}
      </span>
      <div className="group picker" role="radiogroup" aria-labelledby={`${id}-label`}>
        {choices.map((c) => row(c.key, c.name, longDate(c.date)))}
        {row("date", "Just because", `Pick the day ${name} sees it`)}
      </div>
      {pick.occasion === "date" && (
        <div className="field">
          <label htmlFor={`${id}-on`}>The day {name} sees it</label>
          <input id={`${id}-on`} type="date" value={pick.on} min={dayFromNow(1)} max={dayFromNow(365)} onChange={(e) => onChange({ ...pick, on: e.target.value })} />
        </div>
      )}
      <span className="hint">
        {chosen ? `${name} sees who got it after ${longDate(chosen.date)}.` : pick.on ? `${name} sees who got it on ${longDate(pick.on)}.` : `${name} can't see it until then.`}
      </span>
    </div>
  );
}

/** Asks what a gift is for before taking it. `onPick` answers true once it's taken. */
export function ForSheet({ title, name, choices, button, onPick, onClose }: { title: string; name: string; choices: OccasionChoice[]; button: string; onPick: (body: ReturnType<typeof pickBody>) => Promise<boolean>; onClose: () => void }) {
  const [pick, setPick] = useState(() => startPick(choices));
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const save = async () => {
    const problem = pickProblem(pick);
    if (problem) return setError(problem);
    setSaving(true);
    if (await onPick(pickBody(pick))) onClose();
    setSaving(false);
  };
  return (
    <Sheet
      title={title}
      onClose={onClose}
      action={
        <button className="btn primary" onClick={save} disabled={saving}>
          {button}
        </button>
      }
    >
      <ForField id="gift-for" name={name} choices={choices} pick={pick} onChange={setPick} />
      {error && <p className="error">{error}</p>}
    </Sheet>
  );
}

/** A button that asks what the gift is for, then takes it. `onPick` gets where the button was, for the confetti. */
export function TakeButton({ className = "btn small soft", label, title, name, listId, choices, onPick }: { className?: string; label: string; title: string; name: string; listId: string; choices?: OccasionChoice[]; onPick: (body: ReturnType<typeof pickBody>, at: { x: number; y: number }) => Promise<boolean> }) {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  return (
    <>
      <button
        className={className}
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setAt({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
        }}
      >
        {label}
      </button>
      {/* On the page itself: inside a wish's card the sheet would open under the bar at the bottom of a phone. */}
      {at && createPortal(<Loaded listId={listId} choices={choices} title={title} name={name} button={label} onPick={(body) => onPick(body, at)} onClose={() => setAt(null)} />, document.body)}
    </>
  );
}

/** ForSheet, once the list's occasions are here. */
function Loaded({ listId, choices: known, ...props }: Omit<Parameters<typeof ForSheet>[0], "choices"> & { listId: string; choices?: OccasionChoice[] }) {
  const { choices, error } = useOccasions(listId, known);
  if (choices) return <ForSheet {...props} choices={choices} />;
  return (
    <Sheet title={props.title} onClose={props.onClose}>
      {error ? <p className="error">{error}</p> : <p className="hint">Loading…</p>}
    </Sheet>
  );
}
