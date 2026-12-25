import { useState } from "react";
import { PLAN_MAX, type AfterKind, type PlanView } from "../../../shared/plans.ts";
import { api, errorText } from "../api.ts";
import { NameTag } from "../papers.tsx";
import { PaperStrips } from "../PlanParts.tsx";
import { planWhen } from "../../../shared/planWhen.ts";
import { PlanAfterSkeleton } from "../planSkeletons.tsx";
import { Removable } from "../sheets/PlanSheets.tsx";
import { filledIn, useTitle } from "../ui.tsx";
import { PlanMissing, usePlan } from "./PlanScreen.tsx";

/** What was forgotten and what there was too much of, so the next one like it starts with a better list. */
export function PlanAfter({ id, signedIn, onSignedIn }: { id: string; signedIn: boolean; onSignedIn: () => void }) {
  const { view, setView, error, load } = usePlan(id);
  useTitle(view ? `Notes on ${view.title}` : "Notes");
  if (!view || error?.out) return <PlanMissing error={error} load={load} signedIn={signedIn} onSignedIn={onSignedIn} shape={<PlanAfterSkeleton id={id} />} />;
  return (
    <div className="welcome">
      <div className="welcomehead">
        <PaperStrips people={view.people} />
        <NameTag size="lg" sub={planWhen({ startsOn: view.startsOn, endsOn: view.endsOn }) || undefined}>
          {view.title}
        </NameTag>
      </div>
      <div className="stack">
        <h1>{view.over ? "How did it go?" : "Notes for next time"}</h1>
        <p className="lede">The next time you start this plan, it remembers what you all add here.</p>
      </div>
      <Notes view={view} kind="forgot" label="What did we forget?" example="e.g. bug spray" onSaved={setView} />
      <Notes view={view} kind="extra" label="What did we have too much of?" example="e.g. hot dog buns" onSaved={setView} />
      <a className="btn primary full" href={`#/plan/${id}`}>
        Done
      </a>
    </div>
  );
}

function Notes({ view, kind, label, example, onSaved }: { view: PlanView; kind: AfterKind; label: string; example: string; onSaved: (v: PlanView) => void }) {
  const [what, setWhat] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const box = `after-${kind}`;
  const send = async (method: string, path: string, body?: unknown) => {
    setBusy(true);
    setError("");
    try {
      onSaved(await api<PlanView>(method, `/api/plans/${view.id}/after${path}`, body));
      return true;
    } catch (e) {
      setError(errorText(e));
      return false;
    } finally {
      setBusy(false);
    }
  };
  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!filledIn(what, box, "Type something first, then tap Add.", setError)) return;
    if (await send("POST", "", { kind, what })) setWhat("");
  };
  return (
    <form onSubmit={add} className="afternotes">
      <div className="fieldrow">
        <div className="field">
          <label htmlFor={box}>{label}</label>
          <input id={box} maxLength={PLAN_MAX.after} placeholder={example} value={what} onChange={(e) => setWhat(e.target.value)} />
        </div>
        <button className="btn" disabled={busy}>
          Add
        </button>
      </div>
      {error && <p className="error">{error}</p>}
      {view.after.some((a) => a.kind === kind) && (
        <div className="rows first">
          {view.after
            .filter((a) => a.kind === kind)
            .map((a) => (
              <Removable key={a.id} title={a.what} note={`Added by ${a.by}`} label={`Remove ${a.what}`} disabled={busy} onRemove={a.canRemove ? () => send("DELETE", `/${a.id}`) : undefined} />
            ))}
        </div>
      )}
    </form>
  );
}
