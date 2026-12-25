import { useState } from "react";
import type { PlanAsk, PlanNeed, PlanPerson } from "../../../shared/plans.ts";
import { HowMany } from "../PlanParts.tsx";
import { and, saysAsked, waitingFor } from "../planText.ts";
import { Sheet } from "../ui.tsx";
import { useSave, type SheetProps } from "./PlanSheets.tsx";

// The organizer asking people to bring things, and what's been asked for and not answered.

/** Whether there's anyone to ask: somebody else who hasn't said they can't come. */
export const canAsk = (view: SheetProps["view"]) => view.organizer && !view.over && view.people.some((p) => p.id !== view.me && p.coming !== "no");

interface Pick {
  personId: string;
  qty: string;
}

/** Everything still needed with who to ask for it, or with `need`, that one thing. */
export function PlanAskSheet({ need: only, ...props }: SheetProps & { need?: PlanNeed }) {
  const { view, onClose } = props;
  const { save, saving, error, setError } = useSave(props);
  const [picks, setPicks] = useState<Record<string, Pick[]>>({});
  const needs = view.needs.filter((n) => n.left > 0 && (!only || n.id === only.id));
  const people = [...view.people.filter((p) => p.coming !== "no")].sort((a, b) => Number(b.id === view.me) - Number(a.id === view.me));
  const by = new Map(people.map((p) => [p.id, p]));
  const all = needs.flatMap((n) => (picks[n.id] ?? []).map((k) => ({ needId: n.id, personId: k.personId, qty: Number(k.qty) || 1 })));
  // Anyone you speak for is just bringing it.
  const askees = [...new Set(all.map((a) => a.personId))].map((id) => by.get(id)!).filter((p) => p && !p.yours);
  const submit = () => {
    if (!all.length) {
      setError("Choose who to ask first.");
      document.getElementById("ask-0-0")?.focus();
      return;
    }
    void save([["POST", "/asks", { asks: all }]], askees.length ? `Asked ${and(askees.map((p) => p.name))}. You'll see the ${askees.length === 1 ? "answer" : "answers"} here.` : "Saved");
  };
  return (
    <Sheet
      title={only ? `Who should bring ${only.title}?` : "Ask people to bring things"}
      onClose={onClose}
      action={
        <button className="btn primary" onClick={submit} disabled={saving}>
          {askees.length > 1 ? `Ask ${askees.length} people` : askees.length ? `Ask ${askees[0].name}` : all.length ? "Save" : "Ask them"}
        </button>
      }
    >
      <p className="lede">They say if they can or can't, and you see their answer on the plan.</p>
      {needs.map((n, i) => (
        <AskFor key={n.id} need={n} at={i} people={people} me={view.me} asks={(view.asks ?? []).filter((a) => a.needId === n.id)} picks={picks[n.id] ?? []} onPick={(k) => setPicks({ ...picks, [n.id]: k })} label={only ? "Who?" : n.title} />
      ))}
      {!needs.length && <p>Nothing on the list needs anyone right now.</p>}
      {error && <p className="error">{error}</p>}
    </Sheet>
  );
}

/** One thing: who to ask, how many when it's more than one, and for something like side dishes, a different person for each. */
function AskFor({ need, at, people, me, asks, picks, onPick, label }: { need: PlanNeed; at: number; people: PlanPerson[]; me: string; asks: PlanAsk[]; picks: Pick[]; onPick: (p: Pick[]) => void; label: string }) {
  const waiting = new Set(asks.filter((a) => !a.no).map((a) => a.personId));
  const cant = new Set(asks.filter((a) => a.no).map((a) => a.personId));
  const free = people.filter((p) => !waiting.has(p.id));
  const boxes = need.asks ? Math.min(need.left, picks.length + 1, free.length) : 1;
  const set = (i: number, k: Pick | null) => onPick(k ? [...picks.slice(0, i), k, ...picks.slice(i + 1)] : picks.filter((_, x) => x !== i));
  return (
    <div className="field askfor" role="group" aria-label={need.title}>
      <label htmlFor={`ask-${at}-0`}>{label}</label>
      {need.note && <span className="hint">{need.note}</span>}
      {need.left > 1 && <span className="hint">{need.left} needed</span>}
      {Array.from({ length: Math.max(1, boxes) }, (_, i) => {
        const p = people.find((x) => x.id === picks[i]?.personId);
        return (
          <div key={i} className="askpick">
            <select id={`ask-${at}-${i}`} aria-label={i ? `Someone else for ${need.title}` : undefined} value={p?.id ?? ""} onChange={(e) => set(i, e.target.value ? { personId: e.target.value, qty: need.asks ? "1" : String(need.left) } : null)}>
              <option value="">{i ? "And someone else" : "Choose someone"}</option>
              {free
                .filter((x) => x.id === p?.id || !picks.some((k) => k.personId === x.id))
                .map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.id === me ? "Me" : cant.has(x.id) ? `${x.name} (said they can't)` : x.name}
                  </option>
                ))}
            </select>
            {p && !need.asks && need.left > 1 && <HowMany id={`ask-${at}-qty`} label={p.id === me ? "How many will you bring?" : `How many should ${p.name} bring?`} value={picks[i].qty} max={need.left} onChange={(qty) => set(i, { ...picks[i], qty })} />}
            {p?.byLink && <span className="hint">{p.name} joined with the link, so there's no email to send. {p.name} sees it on the plan.</span>}
            {p?.yours && p.id !== me && <span className="hint">You say what {p.name} is bringing, so there's no need to ask.</span>}
          </div>
        );
      })}
    </div>
  );
}

/** Something someone's been asked to bring and hasn't answered: the organizer can stop asking, and anyone can bring it instead. */
export function AskedSheet({ ask, onBring, onNeed, ...props }: SheetProps & { ask: PlanAsk; onBring: (n: PlanNeed) => void; onNeed: (n: PlanNeed) => void }) {
  const { view, onClose } = props;
  const { save, saving, error } = useSave(props);
  const need = view.needs.find((n) => n.id === ask.needId)!;
  const name = view.people.find((p) => p.id === ask.personId)?.name ?? "Someone";
  const organizer = view.people.find((p) => p.organizer)?.name ?? "Someone";
  const instead = () => onBring({ ...need, left: need.left + ask.qty });
  return (
    <Sheet
      title={saysAsked(ask, view.needs)}
      onClose={onClose}
      closeLabel="Close"
      action={
        view.organizer ? (
          <button className="btn primary" disabled={saving} onClick={() => save([["DELETE", `/asks/${ask.id}`]], `OK. ${need.title} is back on the list.`)}>
            Stop asking {name}
          </button>
        ) : (
          <button className="btn primary" onClick={instead}>
            I'll bring it instead
          </button>
        )
      }
    >
      <p>
        {view.organizer ? "You" : organizer} asked {name} to bring it, and {name} hasn't answered yet.
      </p>
      {need.note && <p className="lede">{need.note}</p>}
      {view.organizer && (
        <button className="btn start" onClick={instead}>
          I'll bring it instead
        </button>
      )}
      {need.canChange && (
        <button className="btn ghost start" onClick={() => onNeed(need)}>
          Change “{need.title}” on the list
        </button>
      )}
      {error && <p className="error">{error}</p>}
    </Sheet>
  );
}

/** What someone's been asked to bring, for their row under Who's coming. */
export const askedFor = (view: SheetProps["view"], personId: string) => {
  const asked = waitingFor(view, personId);
  return asked.length ? `Asked to bring ${and(asked.map((a) => saysAsked(a, view.needs)))}` : "";
};
