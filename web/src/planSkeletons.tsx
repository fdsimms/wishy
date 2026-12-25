import type { PlanSummary } from "../../shared/plans.ts";
import { planWhen } from "../../shared/planWhen.ts";
import { seenAnswer } from "./api.ts";
import { NameTag } from "./papers.tsx";
import { CountHead, PaperStrips } from "./PlanParts.tsx";
import { Loading, RowShape, TagShape } from "./skeletons.tsx";
import { Icon, Words, still } from "./ui.tsx";

// A plan's pages before they load, the way skeletons.tsx does every other screen. Your plans (Home asks for them, too)
// have already said what a plan is called, when it is and who's coming, so its top is drawn for real when they have.

const seenPlan = (id: string) => seenAnswer<PlanSummary[]>("/api/plans")?.find((p) => p.id === id);

/** Plans: its title, and the plans there were last time, or one. */
export function PlansSkeleton() {
  const seen = seenAnswer<PlanSummary[]>("/api/plans");
  const plans: (PlanSummary | undefined)[] = seen ? seen.filter((p) => !p.over && !p.coming) : [undefined];
  return (
    <Loading label="Loading your plans" className="narrowpage">
      <div className="titlehead">
        <h1>Plans</h1>
        <p className="lede">Who's coming, and who's bringing what.</p>
      </div>
      <div {...still}>
        <div className="plantiles">
          {plans.map((p, i) => (
            <div key={i} className="plantile">
              <span className={p ? "person-paper" : "person-paper skeleton"}>
                {p && <PaperStrips people={p.people} />}
                {p ? (
                  <NameTag size="sm" sub={planWhen(p) || undefined}>
                    {p.title}
                  </NameTag>
                ) : (
                  <TagShape size="sm" n={13} sub={<Words n={16} />} />
                )}
              </span>
              <span className="person-lines">
                {p?.place !== "" && <span>{p?.place ?? <Words n={18} />}</span>}
                <span>
                  <Words n={19} />
                </span>
                {p?.stillNeeded !== 0 && (
                  <b>
                    <Words n={24} />
                  </b>
                )}
              </span>
            </div>
          ))}
        </div>
        <span className="btn primary start">Start a plan</span>
      </div>
    </Loading>
  );
}

/** One plan: the papers at the top, where it is, and a few things on its list. `guest`: here with only its link. */
export function PlanSkeleton({ id, guest }: { id: string; guest?: boolean }) {
  const plan = seenPlan(id);
  return (
    <Loading label="Loading the plan" className="planpage">
      <header className="paperhead planhead">
        <span className={plan ? "paperhead-in" : "paperhead-in skeleton"}>{plan && <PaperStrips people={plan.people} />}</span>
        <div className="planbar">
          {!guest && (
            <a className="roundbtn" href="#/plans" aria-label="Back to Plans">
              <Icon name="chevron-left" size={24} weight={2.2} />
            </a>
          )}
          {!plan?.over && (
            <span className="btn small" {...still}>
              <Icon name="share" size={18} weight={2} />
              Share
            </span>
          )}
          <span className="btn small" {...still}>
            More
            <Icon name="chevron-down" size={16} />
          </span>
        </div>
        <NameTag size="lg" sub={plan ? planWhen(plan) || undefined : <Words n={16} />}>
          <h1>{plan?.title ?? <Words n={10} />}</h1>
        </NameTag>
      </header>
      <div className="listtabs" {...still}>
        <button className="on" data-label="What to bring">
          What to bring
        </button>
        <button>{plan?.over ? "Who came" : "Who's coming"}</button>
      </div>
      <div className="planbody" {...still}>
        {(plan?.place !== "" || (!plan.over && plan.startsOn)) && (
          <div className="rows planwhere">
            {plan?.place !== "" && (
              <span className="linkrow add">
                <Icon name="map-pin" size={22} />
                <span className="spacer">
                  <span className="linkrow-t">{plan?.place ?? <Words n={18} />}</span>
                  <span className="hint">See it on a map</span>
                </span>
              </span>
            )}
            {(!plan || (!plan.over && plan.startsOn)) && (
              <span className="linkrow add">
                <Icon name="calendar" size={22} />
                <span className="linkrow-t">Add to my calendar</span>
              </span>
            )}
          </div>
        )}
        <section className="plansection">
          <CountHead title={plan?.over ? "What we needed" : "What we need"} count={!plan?.over && <Words n={12} />} />
          {[0, 1, 2, 3].map((i) => (
            <RowShape key={i} i={i} end={!plan?.over && <span className="btn small">I'll bring it</span>} />
          ))}
        </section>
      </div>
    </Loading>
  );
}

/** Changing a plan's list: lines to type in, and what saves them. */
export function PlanEditSkeleton() {
  const line = (i: number, counted?: boolean) => (
    <div key={i} className="editrow">
      <span className="editgrip">
        <Icon name="grip" size={20} />
      </span>
      <span className="plain-input edittitle">
        <Words n={[12, 16, 9, 14][i % 4]} />
      </span>
      <span className="editend">
        {counted && (
          <span className="plain-input editqty">
            <Words n={1} />
          </span>
        )}
        <span className="sheet-x">
          <Icon name="close" size={20} />
        </span>
      </span>
    </div>
  );
  const add = (example: string) => (
    <div className="editrow">
      <span className="editgrip">
        <Icon name="plus" size={20} weight={2.2} />
      </span>
      <input className="plain-input edittitle" disabled placeholder={example} />
    </div>
  );
  return (
    <Loading label="Loading the plan" className="planpage planedit">
      <div className="stack">
        <h1>Edit the list</h1>
        <p className="lede">Change anything here, then save it all at once.</p>
      </div>
      <section className="plansection" {...still}>
        <CountHead title="What we need" count="How many" />
        {[0, 1, 2, 3].map((i) => line(i, true))}
        {add("Add something we need")}
      </section>
      <section className="plansection" {...still}>
        <CountHead title="Bring your own" />
        {[1, 2].map((i) => line(i))}
        {add("Add something to bring")}
      </section>
      <div className="editbar" {...still}>
        <div className="actions">
          <span className="btn primary">Save the list</span>
          <span className="btn ghost">Cancel</span>
        </div>
      </div>
    </Loading>
  );
}

/** A plan's paper across the top, on the pages that start with it (its notes, and its invitation). */
const PlanTop = ({ plan }: { plan?: PlanSummary }) => (
  <div className={plan ? "welcomehead" : "welcomehead skeleton"}>
    {plan && <PaperStrips people={plan.people} />}
    <NameTag size="lg" sub={plan ? planWhen({ startsOn: plan.startsOn, endsOn: plan.endsOn }) || undefined : <Words n={16} />}>
      {plan?.title ?? <Words n={10} />}
    </NameTag>
  </div>
);

/** Notes for next time. */
export function PlanAfterSkeleton({ id }: { id: string }) {
  const plan = seenPlan(id);
  const notes = (label: string, example: string) => (
    <div className="afternotes">
      <div className="fieldrow">
        <div className="field">
          <label>{label}</label>
          <input disabled placeholder={example} />
        </div>
        <span className="btn">Add</span>
      </div>
    </div>
  );
  return (
    <Loading label="Loading the plan" className="welcome">
      <PlanTop plan={plan} />
      <div className="stack">
        <h1>{plan?.over ? "How did it go?" : "Notes for next time"}</h1>
        <p className="lede">The next time you start this plan, it remembers what you all add here.</p>
      </div>
      <div className="sheetform" {...still}>
        {notes("What did we forget?", "e.g. bug spray")}
        {notes("What did we have too much of?", "e.g. hot dog buns")}
        <span className="btn primary full">Done</span>
      </div>
    </Loading>
  );
}

/** An invitation to a plan. `named`: someone's signed in, so it doesn't ask who they are. */
export const JoinSkeleton = ({ named }: { named: boolean }) => (
  <Loading label="Opening your invitation" className="welcome">
    <PlanTop />
    <div className="sheetform" {...still}>
      <div className="stack">
        <h1>
          <Words n={5} /> invited you
        </h1>
        <p className="lede joinfacts">
          <span>
            <Words n={24} />
          </span>
          <span>
            <Words n={20} />
          </span>
          <span>
            <Words n={23} />
          </span>
        </p>
      </div>
      {!named && (
        <div className="field">
          <label>What's your name?</label>
          <input disabled placeholder="e.g. Jo" />
          <span className="hint">You don't need an account.</span>
        </div>
      )}
      <span className="btn primary full">I'm coming</span>
      {!named && <span className="btn ghost start">I already use Wishy. Sign in</span>}
      <p className="hint">Anyone with this link can see this plan. It doesn't show anyone's wishlist.</p>
    </div>
  </Loading>
);
