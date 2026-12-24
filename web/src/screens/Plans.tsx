import { useEffect, useState } from "react";
import type { PlanSummary } from "../../../shared/plans.ts";
import { api, errorText, useLastAnswer } from "../api.ts";
import { NameTag } from "../papers.tsx";
import { PaperStrips } from "../PlanParts.tsx";
import { planDates } from "../planText.ts";
import { PlansSkeleton } from "../skeletons.tsx";
import { Icon, Nothing, SlowNote, useTitle } from "../ui.tsx";

/** Your plans: a sheet of everyone's papers for each one coming up, and the past ones as rows under them. */
export function Plans() {
  useTitle("Plans");
  const [plans, setPlans] = useLastAnswer<PlanSummary[]>("/api/plans");
  const [error, setError] = useState("");
  const load = () => {
    setError("");
    api<PlanSummary[]>("GET", "/api/plans").then(setPlans, (e) => setError(errorText(e)));
  };
  useEffect(load, []);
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
  const coming = plans.filter((p) => !p.over);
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
      {coming.length ? (
        <>
          <div className="plantiles">
            {coming.map((p) => (
              <a key={p.id} className="plantile" href={`#/plan/${p.id}`}>
                <span className="person-paper">
                  <PaperStrips people={p.people} />
                  <NameTag size="sm" sub={planDates(p) || undefined}>
                    {p.title}
                  </NameTag>
                </span>
                <span className="person-lines">
                  <span>{p.people.length === 1 ? "Only you so far" : `${p.people.length} people are coming`}</span>
                  {p.stillNeeded > 0 && <b>{p.stillNeeded === 1 ? "1 thing is still needed" : `${p.stillNeeded} things are still needed`}</b>}
                  {p.bringing.length > 0 && <span className="lede">You're bringing {list(p.bringing)}</span>}
                </span>
              </a>
            ))}
          </div>
          {start}
        </>
      ) : (
        <Nothing action={start}>{past.length ? "Nothing is coming up." : "A plan is one list for something you're doing together, e.g. a potluck, a camping trip or a moving day. Everyone sees what's needed and picks what they're bringing."}</Nothing>
      )}
      {past.length > 0 && (
        <section className="section">
          <h2>Past plans</h2>
          <div className="rows">
            {past.map((p) => (
              <a key={p.id} className="listcard" href={`#/plan/${p.id}`}>
                <span className="meta">
                  <span className="rowtitle">{p.title}</span>
                  <span className="hint">{planDates(p)}</span>
                </span>
                <Icon name="chevron-right" className="chev" />
              </a>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

/** "lasagna, ice and 2 more": as many as fit on a line or two. */
function list(things: string[]): string {
  if (things.length > 3) return `${things.slice(0, 2).join(", ")} and ${things.length - 2} more things`;
  return things.length === 1 ? things[0] : `${things.slice(0, -1).join(", ")} and ${things.at(-1)}`;
}
