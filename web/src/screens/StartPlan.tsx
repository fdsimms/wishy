import { useEffect, useState } from "react";
import { STARTERS, type PlanSummary } from "../../../shared/plans.ts";
import { api, errorText, useLastAnswer } from "../api.ts";
import { PlanFields, type PlanDraft } from "../PlanParts.tsx";
import { PlanIcon, type PlanIconName } from "../planIcon.tsx";
import { saysAgain } from "../planText.ts";
import { go } from "../route.ts";
import { BackHead, filledIn, useTitle } from "../ui.tsx";

const ICONS: Record<string, PlanIconName> = { camping: "tent", potluck: "pot", moving: "box" };

/** Starting a plan: what it is, what should be on its list, and when. `again` is an earlier plan to start the same as. */
export function StartPlan({ again }: { again?: string }) {
  useTitle("Start a plan");
  const [plans, setPlans] = useLastAnswer<PlanSummary[]>("/api/plans");
  const [draft, setDraft] = useState<PlanDraft>({ title: "", startsOn: "", endsOn: "", startsAt: "", place: "", details: "" });
  /** "again:<plan>", a starter's id, or "empty". */
  const [from, setFrom] = useState(again ? `again:${again}` : "");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    api<PlanSummary[]>("GET", "/api/plans").then(setPlans, () => {});
  }, []);

  // Up to three earlier ones, the latest first, and always the one they asked for. Any other can be started again from its own page.
  const before = (plans ?? []).filter((p) => p.copies.needs + p.copies.own + p.copies.forgot > 0);
  const earlier = [...before.filter((p) => p.id === again), ...before.filter((p) => p.id !== again && p.over).slice(0, again ? 2 : 3)];
  const chosen = earlier.find((p) => from === `again:${p.id}`);
  // It's most likely called the same again, and in the same place.
  useEffect(() => {
    if (chosen) setDraft((d) => ({ ...d, title: d.title.trim() ? d.title : chosen.title, place: d.place.trim() ? d.place : (chosen.place ?? "") }));
  }, [chosen?.id]);

  const options: { id: string; title: string; sub: string; icon: PlanIconName }[] = [
    ...earlier.map((p) => ({
      id: `again:${p.id}`,
      title: `Same as ${p.title}`,
      sub: saysAgain(p),
      icon: "clock" as const,
    })),
    ...STARTERS.map((s) => ({ id: s.id, title: s.title, sub: s.sub, icon: ICONS[s.id] })),
    { id: "empty", title: "Empty list", sub: "Add everything yourself", icon: "pen" },
  ];

  const start = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!filledIn(draft.title, "plan-title", "Type what it is, so people know what they're coming to.", setError)) return;
    if (!from) {
      setError("Pick what should be on the list.");
      document.getElementById("from-0")?.focus();
      return;
    }
    setSaving(true);
    setError("");
    try {
      const { id } = await api<{ id: string }>("POST", "/api/plans", { ...draft, ...(from.startsWith("again:") ? { again: from.slice(6) } : from === "empty" ? {} : { starter: from }) });
      go(`plan/${id}`);
    } catch (err) {
      setError(errorText(err));
      setSaving(false);
    }
  };
  return (
    <form className="narrowpage planform" onSubmit={start}>
      <BackHead title="Start a plan" href="#/plans" from="Plans" />
      <PlanFields draft={draft} onChange={setDraft} example={STARTERS.find((s) => s.id === from)?.name ?? "e.g. Lake trip"}>
        <fieldset className="startlist">
          <legend className="fieldlabel">What should be on the list?</legend>
          {options.map((o, i) => (
            <label key={o.id} className="startcard">
              <input id={`from-${i}`} type="radio" name="from" checked={from === o.id} onChange={() => setFrom(o.id)} />
              <PlanIcon name={o.icon} />
              <span className="spacer">
                <b>{o.title}</b>
                <span className="hint">{o.sub}</span>
              </span>
            </label>
          ))}
          <p className="hint">You can change anything on it afterward.</p>
        </fieldset>
      </PlanFields>
      {error && <p className="error">{error}</p>}
      <button className="btn primary full" disabled={saving}>
        {saving ? "Starting…" : "Start the plan"}
      </button>
    </form>
  );
}
