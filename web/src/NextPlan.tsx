import type { PlanSummary } from "../../shared/plans.ts";
import { planWhen } from "../../shared/planWhen.ts";
import { PaperStrips } from "./PlanParts.tsx";
import { nextPlan, saysStillNeeded, saysYours } from "./planText.ts";
import { Icon } from "./ui.tsx";

/** On Home: the next plan you're on, when it is and what you said you'd bring. Nothing when no plan with a day is coming up. */
export function NextPlan({ plans }: { plans: PlanSummary[] }) {
  const plan = nextPlan(plans);
  if (!plan) return null;
  const yours = saysYours(plan.bringing);
  const needed = saysStillNeeded(plan.stillNeeded);
  return (
    <section className="stack">
      <h2>Your next plan</h2>
      <div className="rows">
        <a className="listcard" href={`#/plan/${plan.id}`}>
          <span className="nextplan-pic" aria-hidden="true">
            <PaperStrips people={plan.people} />
          </span>
          <span className="meta">
            <span className="rowtitle">{plan.title}</span>
            <span className="sub">{planWhen(plan)}</span>
            {yours && <span className="sub">{yours}</span>}
            {needed && <span className="sub">{needed}</span>}
          </span>
          <Icon name="chevron-right" className="chev" />
        </a>
      </div>
    </section>
  );
}
