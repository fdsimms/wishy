import { useState } from "react";
import type { PlanAsk, PlanSummary, PlanView } from "../../shared/plans.ts";
import { planWhen } from "../../shared/planWhen.ts";
import { api, BASE, errorText } from "./api.ts";
import type { RunPlan } from "./PlanParts.tsx";
import { and, placeLink, saysAsked, waitingFor } from "./planText.ts";
import { Icon, useToast } from "./ui.tsx";

// What a plan is waiting to hear from you (if you're coming, if you'll bring what you've been asked to), on its own page,
// on Home and on Plans, and where the plan is.

/** On Home and Plans: each plan you've been invited to or asked to bring something to, until you answer. */
export function PlanWaiting({ plans, onAnswered }: { plans: PlanSummary[]; onAnswered: () => void }) {
  const toast = useToast();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const say = async (p: PlanSummary, coming: boolean) => {
    setBusy(true);
    setError("");
    try {
      await api("PUT", `/api/plans/${p.id}/coming`, { coming });
      toast(coming ? "Thanks! Everyone can see you're coming." : "OK. Everyone can see you can't come.");
      onAnswered();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const live = plans.filter((p) => !p.over);
  return (
    <>
      {live.map((p) => {
        const when = planWhen(p);
        if (p.coming === "asked")
          return (
            <div className="callout" key={p.id}>
              <h2>
                {p.invitedBy} invited you to {p.title}
              </h2>
              {(when || p.place) && (
                <p className="joinfacts">
                  {when && <span>When: {when}</span>}
                  {p.place && <span>Where: {p.place}</span>}
                </p>
              )}
              <div className="actions">
                <button className="btn primary" disabled={busy} onClick={() => say(p, true)}>
                  I'm coming
                </button>
                <button className="btn" disabled={busy} onClick={() => say(p, false)}>
                  I can't come
                </button>
                <a className="btn ghost" href={`#/plan/${p.id}`}>
                  See the plan
                </a>
              </div>
            </div>
          );
        if (p.asked && !p.coming)
          return (
            <div className="callout" key={p.id}>
              <h2>
                {p.asked.by} asked you to bring something to {p.title}
              </h2>
              <p>{and(p.asked.what)}</p>
              <a className="btn primary start" href={`#/plan/${p.id}`}>
                Say if you can
              </a>
            </div>
          );
        return null;
      })}
      {error && <p className="error">{error}</p>}
    </>
  );
}

/** At the top of the plan: whatever is waiting for your answer, or that you've said you can't come. */
export function PlanAnswers({ view, run, onBring, onOff }: { view: PlanView; run: RunPlan; onBring: (a: PlanAsk) => void; onOff: () => void }) {
  const [busy, setBusy] = useState(false);
  if (view.over) return null;
  const me = view.people.find((p) => p.id === view.me)!;
  const organizer = view.people.find((p) => p.organizer && p.id !== view.me)?.name;
  const asked = waitingFor(view, view.me);
  const send = async (method: string, path: string, body: unknown, said: string) => {
    setBusy(true);
    await run(method, path, body, said);
    setBusy(false);
  };
  const coming = (yes: boolean) => send("PUT", "/coming", { coming: yes }, yes ? "Thanks! Everyone can see you're coming." : "OK. Everyone can see you can't come.");

  if (me.coming === "asked")
    return (
      <div className="callout">
        <h3>{view.invitedBy} invited you</h3>
        <p>Are you coming?</p>
        {asked.length > 0 && <p>{organizer ?? "Someone"} also asked if you can bring {and(asked.map((a) => saysAsked(a, view.needs)))}.</p>}
        <div className="actions">
          <button className="btn primary" disabled={busy} onClick={() => coming(true)}>
            I'm coming
          </button>
          <button className="btn" disabled={busy} onClick={() => coming(false)}>
            I can't come
          </button>
        </div>
      </div>
    );
  if (me.coming === "no")
    return (
      <div className="callout">
        <h3>You said you can't come</h3>
        <p>If that's changed, say so and everyone will see it.</p>
        <div className="actions">
          <button className="btn primary" disabled={busy} onClick={() => coming(true)}>
            I'm coming after all
          </button>
          {!view.guest && (
            <button className="btn ghost" disabled={busy} onClick={onOff}>
              Take this off my plans
            </button>
          )}
        </div>
      </div>
    );
  if (!asked.length) return null;
  const answer = (a: PlanAsk, yes: boolean) => {
    // What the dish is, or how many of them: asked in a sheet first.
    if (yes && (a.qty > 1 || view.needs.find((n) => n.id === a.needId)?.asks)) return onBring(a);
    void send("POST", `/asks/${a.id}/answer`, { yes }, yes ? "Thanks! Everyone can see you're bringing it." : `OK. ${organizer ?? "Whoever is organizing"} will see that you can't.`);
  };
  return (
    <div className="callout">
      <h3>{organizer ? `${organizer} asked if you can bring:` : "You've been asked to bring:"}</h3>
      {asked.map((a) => {
        const need = view.needs.find((n) => n.id === a.needId);
        const title = saysAsked(a, view.needs);
        return (
          <div className="askrow" key={a.id}>
            <span className="spacer">
              <b>{title}</b>
              {need?.note && <span className="hint">{need.note}</span>}
            </span>
            <span className="actions">
              <button className={asked.length === 1 ? "btn small primary" : "btn small"} disabled={busy} aria-label={`I'll bring it: ${title}`} onClick={() => answer(a, true)}>
                I'll bring it
              </button>
              <button className="btn small ghost" disabled={busy} aria-label={`I can't bring ${title}`} onClick={() => answer(a, false)}>
                I can't
              </button>
            </span>
          </div>
        );
      })}
    </div>
  );
}

/** Where it is, with a map, and a way to put it in your own calendar. */
export function PlanWhere({ view }: { view: PlanView }) {
  const calendar = !view.over && view.startsOn && view.calendar;
  if (!view.place && !calendar) return null;
  const link = placeLink(view.place);
  return (
    <div className="rows planwhere">
      {view.place && (
        <a className="linkrow add" href={link} target="_blank" rel="noreferrer">
          <Icon name="map-pin" size={22} />
          <span className="spacer">
            <span className="linkrow-t">{view.place}</span>
            <span className="hint">{link === view.place ? "Open the link" : "See it on a map"}</span>
          </span>
        </a>
      )}
      {calendar && (
        <a className="linkrow add" href={`${BASE}/api/plan-calendar/${view.calendar}.ics`}>
          <Icon name="calendar" size={22} />
          <span className="linkrow-t">Add to my calendar</span>
        </a>
      )}
    </div>
  );
}
