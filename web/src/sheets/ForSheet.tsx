import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { comingUp } from "../../../shared/occasions.ts";
import type { ListView, OccasionChoice } from "../../../shared/types.ts";
import { api, errorText } from "../api.ts";
import { dayFromNow, occasionTitle, longDate } from "../occasionDates.ts";
import { ForShape } from "../sheetSkeletons.tsx";
import { Sheet } from "../ui.tsx";

// "What's it for?": the occasion a gift is for, which decides when its person finds out who got it.

/** An occasion's key, or "date" with `on`, the day the person finds out. "" while nothing is picked. */
export interface ForPick {
  occasion: string;
  on: string;
}

/** The next thing coming up, nothing yet when that's a long way off, or a day to be picked when there's no occasion to pick. */
export const startPick = (choices: OccasionChoice[]): ForPick => ({ occasion: comingUp(choices, dayFromNow())?.key ?? (choices.length ? "" : "date"), on: "" });

/** A gift's pick as it stands now. */
export const pickOf = (choices: OccasionChoice[], g: { forName: string; revealOn: string | null }): ForPick => {
  const found = choices.find((c) => c.name === g.forName);
  return found ? { occasion: found.key, on: "" } : { occasion: "date", on: g.revealOn ?? "" };
};

export const pickBody = (p: ForPick) => (p.occasion === "date" ? { occasion: "date", on: p.on } : { occasion: p.occasion });

/** What's missing from a pick, or "" when it can be sent. */
export const pickProblem = (p: ForPick, theDay = false) => (!p.occasion ? "Pick what it's for." : p.occasion === "date" && !p.on ? (theDay ? "Pick the day they can open it." : "Pick the day they find out who got it.") : "");

/** The occasions on a list, asked for when a screen doesn't have the list itself (a gift on Shopping). */
export function useOccasions(listId: string, known?: OccasionChoice[]): { choices: OccasionChoice[] | null; error: string } {
  const [loaded, setLoaded] = useState<OccasionChoice[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!known) api<ListView>("GET", `/api/lists/${listId}`).then((v) => setLoaded(v.occasions), (e) => setError(errorText(e)));
  }, [listId]);
  return { choices: known ?? loaded, error };
}

/** `theDay`: it's something to open in Wishy (WrapSheet), which its person sees on the day itself rather than after it. */
export function ForField({ id, name, choices, pick, onChange, label = "What's it for?", theDay = false }: { id: string; name: string; choices: OccasionChoice[]; pick: ForPick; onChange: (p: ForPick) => void; label?: string; theDay?: boolean }) {
  const chosen = choices.find((c) => c.key === pick.occasion);
  const day = chosen?.date ?? pick.on;
  const says = !pick.occasion
    ? `${name} ${theDay ? "can open it on the day you pick" : "sees who got it after the day you pick"}.`
    : theDay
    ? day
      ? `${name} can open it ${day === dayFromNow() ? "today" : `on ${longDate(day)}`}. Wishy emails them when it's there.`
      : `Pick the day ${name} can open it. It can be today.`
    : chosen
      ? `${name} sees who got it after ${longDate(chosen.date)}.`
      : pick.on
        ? `${name} sees who got it on ${longDate(pick.on)}.`
        : `${name} can't see it until then.`;
  const button = (key: string, title: string) => (
    <button key={key} type="button" className={pick.occasion === key ? "on" : ""} aria-pressed={pick.occasion === key} onClick={() => onChange({ ...pick, occasion: key })}>
      {title}
    </button>
  );
  return (
    <div className="field">
      {label && <span className="fieldlabel">{label}</span>}
      <div className="seg" role="group" aria-label={label || "What it's for"}>
        {choices.map((c) => button(c.key, occasionTitle(c, name, false)))}
        {button("date", "Just because")}
      </div>
      {pick.occasion === "date" && (
        <div className="field">
          <label htmlFor={`${id}-on`}>The day {name} {theDay ? "can open" : "sees"} it</label>
          <input id={`${id}-on`} type="date" value={pick.on} min={dayFromNow(theDay ? 0 : 1)} max={dayFromNow(365)} onChange={(e) => onChange({ ...pick, on: e.target.value })} />
        </div>
      )}
      <span className="hint">{says}</span>
    </div>
  );
}

/** Asks what a gift is for before taking it. `choices` is null while the list's occasions load, and `failed` why they didn't. `onPick` answers true once it's taken. */
export function ForSheet({ title, name, choices, failed, button, onPick, onClose }: { title: string; name: string; choices: OccasionChoice[] | null; failed?: string; button: string; onPick: (body: ReturnType<typeof pickBody>) => Promise<boolean>; onClose: () => void }) {
  const [picked, setPick] = useState<ForPick | null>(null);
  const pick = picked ?? startPick(choices ?? []);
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
        !failed && (
          <button className="btn primary" onClick={choices ? save : undefined} disabled={saving}>
            {button}
          </button>
        )
      }
    >
      {choices ? <ForField id="gift-for" name={name} choices={choices} pick={pick} onChange={setPick} /> : failed ? <p className="error">{failed}</p> : <ForShape />}
      {error && <p className="error">{error}</p>}
    </Sheet>
  );
}

/** A button that asks what the gift is for, then takes it. */
export function TakeButton({ label, title, name, listId, choices, onPick }: { label: string; title: string; name: string; listId: string; choices?: OccasionChoice[]; onPick: (body: ReturnType<typeof pickBody>) => Promise<boolean> }) {
  const [asking, setAsking] = useState(false);
  return (
    <>
      <button className="btn small" onClick={() => setAsking(true)}>
        {label}
      </button>
      {/* On the page itself, so it opens over everything wherever the button is. */}
      {asking && createPortal(<Loaded listId={listId} choices={choices} title={title} name={name} button={label} onPick={onPick} onClose={() => setAsking(false)} />, document.body)}
    </>
  );
}

/** ForSheet, asking for the list's occasions when the screen it's on doesn't have them. */
function Loaded({ listId, choices: known, ...props }: Omit<Parameters<typeof ForSheet>[0], "choices" | "failed"> & { listId: string; choices?: OccasionChoice[] }) {
  const { choices, error } = useOccasions(listId, known);
  return <ForSheet {...props} choices={choices} failed={error} />;
}
