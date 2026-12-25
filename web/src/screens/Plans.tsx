import { useEffect, useState } from "react";
import type { PlanSummary } from "../../../shared/plans.ts";
import { api, errorText, useLastAnswer } from "../api.ts";
import { useComingBack } from "../comingBack.ts";
import { NameTag } from "../papers.tsx";
import { PaperStrips } from "../PlanParts.tsx";
import { planWhen } from "../../../shared/planWhen.ts";
import { PlanWaiting } from "../PlanAnswers.tsx";
import { saysStillNeeded, saysYours } from "../planText.ts";
import { PlansSkeleton } from "../planSkeletons.tsx";
import { Icon, Nothing, SlowNote, useTitle } from "../ui.tsx";

/**
 * Your plans: what's waiting for your answer, a sheet of everyone's papers for each one you're going to, and under them
 * the ones you can't come to and the past ones as rows.
 */
export function Plans() {
  useTitle("Plans");
  const [plans, setPlans] = useLastAnswer<PlanSummary[]>("/api/plans");
  const [error, setError] = useState("");
  const load = () => {
    setError("");
    api<PlanSummary[]>("GET", "/api/plans").then(setPlans, (e) => setError(errorText(e)));
  };
  useEffect(load, []);
  useComingBack(load);
  if (!plans)
    return error ? (
      <div className="center">
        <p className="error">{error}</p>
        <button className="btn" onClick={load}>
          Try again
        </button>
      </div>
    ) : (
      <>
        <PlansSkeleton />
        <SlowNote onRetry={load} />
      </>
    );
  const live = plans.filter((p) => !p.over);
  const coming = live.filter((p) => !p.coming);
  const past = plans.filter((p) => p.over);
  const start = (
    <a className="btn primary start" href="#/plans/new">
      Start a plan
    </a>
  );
  return (
    <div className="narrowpage">
      <div className="titlehead">
        <h1>Plans</h1>
        <p className="lede">Who's coming, and who's bringing what.</p>
      </div>
      {error && <p className="error">{error}</p>}
      <div className="planwaiting">
        <PlanWaiting plans={live} onAnswered={load} />
      </div>
      {coming.length ? (
        <>
          <div className="plantiles">
            {coming.map((p) => (
              <a key={p.id} className="plantile" href={`#/plan/${p.id}`}>
                <span className="person-paper">
                  <PaperStrips people={p.people} />
                  <NameTag size="sm" sub={planWhen(p) || undefined}>
                    {p.title}
                  </NameTag>
                </span>
                <span className="person-lines">
                  {p.place && <span>{p.place}</span>}
                  <span>{p.people.length === 1 ? "Only you so far" : `${p.people.length} people are coming`}</span>
                  {p.stillNeeded > 0 && <b>{saysStillNeeded(p.stillNeeded)}</b>}
                  {p.bringing.length > 0 && <span className="lede">{saysYours(p.bringing)}</span>}
                </span>
              </a>
            ))}
          </div>
          {start}
        </>
      ) : (
        <Nothing action={start}>{plans.length ? "Nothing is coming up." : "A plan is one list for something you're doing together, e.g. a potluck, a camping trip or a moving day. Everyone sees what's needed and picks what they're bringing."}</Nothing>
      )}
      <PlanRows title="Plans you can't come to" plans={live.filter((p) => p.coming === "no")} />
      <PlanRows title="Past plans" plans={past} />
    </div>
  );
}

function PlanRows({ title, plans }: { title: string; plans: PlanSummary[] }) {
  if (!plans.length) return null;
  return (
    <section className="section">
      <h2>{title}</h2>
      <div className="rows">
        {plans.map((p) => (
          <a key={p.id} className="listcard" href={`#/plan/${p.id}`}>
            <span className="meta">
              <span className="rowtitle">{p.title}</span>
              <span className="hint">{planWhen({ startsOn: p.startsOn, endsOn: p.endsOn })}</span>
            </span>
            <Icon name="chevron-right" className="chev" />
          </a>
        ))}
      </div>
    </section>
  );
}
