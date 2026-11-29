import { useEffect, useRef, useState } from "react";
import type { Budget, Person, SavedIdea, ShoppingView, Stage } from "../../../shared/types.ts";
import { SavedIdeaSheet } from "../sheets/SavedIdeaSheet.tsx";
import { ShoppingSkeleton } from "../skeletons.tsx";
import type { IconName } from "../ui.tsx";
import { api, errorText } from "../api.ts";
import { Avatar, Icon, Nothing, PriceInput, SlowNote, TopBar, useTitle, confetti, dollars, joinNames, money, parsePrice, useToast } from "../ui.tsx";

const STAGES: Stage[] = ["ordered", "arrived", "wrapped"];
const STAGE_LABEL: Record<Stage, [IconName, string]> = { ordered: ["package", "Ordered"], arrived: ["home", "Arrived"], wrapped: ["gift", "Wrapped"] };

/** Everything this person is getting, for everyone, grouped by who it's for, with their budgets. */
export function Shopping() {
  useTitle("Your shopping");
  const toast = useToast();
  const [data, setData] = useState<ShoppingView | null>(null);
  const [everyone, setEveryone] = useState<Person[]>([]);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [newFor, setNewFor] = useState("");
  const [newBudget, setNewBudget] = useState(false);
  // The sheet for adding an idea for someone, or editing one.
  const [sheet, setSheet] = useState<{ person: Person; idea?: SavedIdea } | null>(null);
  const busy = useRef(false);

  const load = () => {
    setError("");
    return api<ShoppingView>("GET", "/api/shopping").then(setData, (e) => setError(errorText(e)));
  };
  useEffect(() => {
    load();
    api<Person[]>("GET", "/api/people").then(setEveryone, () => {});
  }, []);

  /** Makes a change, then reloads. Resolves true when it was made. */
  const change = async (method: string, path: string, body?: unknown, done?: string): Promise<boolean> => {
    if (busy.current) return false;
    busy.current = true;
    try {
      await api(method, path, body);
      if (done) toast(done);
      return true;
    } catch (e) {
      toast(errorText(e));
      return false;
    } finally {
      busy.current = false;
      load();
    }
  };

  const saveBudget = async (personId: string, text: string) => {
    const cents = parsePrice(text);
    if (cents === undefined) return toast("That doesn't look like a budget. Try a number of dollars, like 100.");
    try {
      const budgets = await api<Budget[]>("PUT", `/api/budgets/${personId}`, { cents });
      setData((d) => (d ? { ...d, budgets } : d));
      setEditing(null);
      setNewFor("");
      setNewBudget(false);
    } catch (e) {
      toast(errorText(e));
    }
  };

  if (!data)
    return (
      <>
        <TopBar back />
        {error ? (
          <>
            <p className="error">{error}</p>
            <button className="btn" style={{ marginTop: 16 }} onClick={load}>
              Try again
            </button>
          </>
        ) : (
          <>
            <ShoppingSkeleton />
            <SlowNote onRetry={load} />
          </>
        )}
      </>
    );

  const { gifts, budgets, saved } = data;
  const budgetFor = (id: string) => budgets.find((b) => b.for.id === id)?.cents ?? null;
  // Everyone with a gift, a budget or a saved idea, in the order their first gift was picked.
  const people = [...new Map([...gifts.map((g) => [g.for.id, g.for] as const), ...budgets.map((b) => [b.for.id, b.for] as const), ...saved.map((s) => [s.for.id, s.for] as const)]).values()];
  const unbudgeted = everyone.filter((p) => budgetFor(p.id) == null);

  return (
    <>
      <TopBar back />
      <h1 style={{ marginTop: 4 }}>Your shopping</h1>
      <p className="hint" style={{ margin: "4px 0 0" }}>
        Everything you're getting, for everyone, and what you plan to spend. Only you see this page.
      </p>
      <div className="stack" style={{ marginTop: 16 }}>
        {people.length === 0 && saved.length === 0 && (
          <div className="card">
            <Nothing icon="bag">You haven't picked any gifts yet. Open someone's list and tap "I'll get this" to pick one.</Nothing>
          </div>
        )}
        {people.map((p) => {
          const theirs = gifts.filter((g) => g.for.id === p.id);
          const ideas = saved.filter((s) => s.for.id === p.id);
          const total = theirs.reduce((n, g) => n + (g.myShareCents ?? 0), 0);
          const budget = budgetFor(p.id);
          const allWrapped = theirs.length > 0 && theirs.every((g) => g.status === "bought" && g.stage === "wrapped");
          return (
            <div key={p.id} className="card budget">
              <div className="row">
                <Avatar person={p} size={30} />
                <h3 className="spacer">
                  {theirs[0] ? (
                    <a href={`#/list/${theirs[0].listId}`} style={{ color: "inherit", textDecoration: "none", display: "inline-flex", alignItems: "center", minHeight: 44 }}>
                      {p.name}
                    </a>
                  ) : (
                    p.name
                  )}
                </h3>
                <span className="price">
                  {money(total) || "$0"}
                  {budget != null && <span className="hint"> of {money(budget)}</span>}
                </span>
              </div>
              {budget != null && (
                <div className={`bar ${total > budget ? "over" : ""}`} role="img" aria-label={`${money(total) || "$0"} of a ${money(budget)} budget`}>
                  <i style={{ width: `${Math.min(100, (total / budget) * 100)}%` }} />
                </div>
              )}
              {allWrapped && <span className="allwrapped">Everything for {p.name} is wrapped.</span>}
              {budget != null && total > budget && <span className="removed">{money(total - budget)} over your budget</span>}
              {editing === p.id ? (
                <BudgetForm initial={dollars(budget)} onSave={(v) => saveBudget(p.id, v)} onCancel={() => setEditing(null)} />
              ) : (
                <button className="btn ghost small" style={{ alignSelf: "flex-start" }} onClick={() => setEditing(p.id)}>
                  {budget == null ? "Set a budget" : "Change budget"}
                </button>
              )}
              {theirs.length === 0 && ideas.length === 0 && <Nothing icon="gift">Nothing for {p.name} yet.</Nothing>}
              {theirs.map((g) => (
                <div key={g.claimId} className="gift">
                  <div className="what">
                    <div>{g.title}</div>
                    <div className="hint">
                      {g.myShareCents != null ? `Your share ${money(g.myShareCents)}` : "No price"}
                      {g.with.length > 0 && ` · with ${joinNames(g.with)}`}
                      {g.offList && " · not on the list"}
                    </div>
                    {g.removed && <div className="removed">{g.for.name} took this off their list</div>}
                  </div>
                  {g.status === "getting" ? (
                    <div className="actions">
                      <button className="btn small primary" onClick={(e) => {
                          const r = e.currentTarget.getBoundingClientRect();
                          change("PATCH", `/api/claims/${g.claimId}`, { status: "bought" }, "Marked as bought.").then(
                            (ok) => ok && confetti(r.left + r.width / 2, r.top + r.height / 2),
                          );
                        }}
                      >
                        Mark as bought
                      </button>
                      <button className="btn ghost small" onClick={() => change("POST", `/api/claims/${g.claimId}/leave`, undefined, "It's available again.")}>
                        {g.with.length ? "Stop splitting it" : "Not getting it"}
                      </button>
                    </div>
                  ) : (
                    <div className="actions">
                      <div className="stage" role="group" aria-label="Where this gift is">
                        {STAGES.map((s) => (
                          <button
                            key={s}
                            className={g.stage === s ? "on" : ""}
                            onClick={() => {
                              // Wrapping the last gift for someone gets a little celebration.
                              const lastOne = s === "wrapped" && theirs.every((x) => x.claimId === g.claimId || (x.status === "bought" && x.stage === "wrapped"));
                              change("PATCH", `/api/claims/${g.claimId}`, { stage: s }, lastOne ? `Everything for ${p.name} is wrapped.` : undefined).then(
                                (ok) => ok && lastOne && confetti(innerWidth / 2, innerHeight / 3),
                              );
                            }}
                          >
                            <Icon name={STAGE_LABEL[s][0]} size={16} /> {STAGE_LABEL[s][1]}
                          </button>
                        ))}
                      </div>
                      <button className="btn ghost small" onClick={() => change("PATCH", `/api/claims/${g.claimId}`, { status: "getting" }, "Moved back to not bought yet.")}>
                        Not bought yet
                      </button>
                    </div>
                  )}
                </div>
              ))}
              {ideas.length > 0 && (
                <div className="ideas">
                  <h3>Ideas to buy</h3>
                  <p className="hint">Only you see these.</p>
                  {ideas.map((s) => (
                    <div key={s.id} className="gift">
                      <div className="what">
                        <div>
                          {s.url ? (
                            <a href={s.url} target="_blank" rel="noopener noreferrer">
                              {s.title} <Icon name="arrow-up-right" size={14} />
                            </a>
                          ) : (
                            s.title
                          )}
                        </div>
                        <div className="hint">{[s.priceCents != null ? money(s.priceCents) : "", s.note].filter(Boolean).join(" · ") || "No price"}</div>
                      </div>
                      <div className="actions">
                        {s.listId && (
                          <button
                            className="btn small primary"
                            onClick={(e) => {
                              const r = e.currentTarget.getBoundingClientRect();
                              change("POST", `/api/saved/${s.id}/get`, undefined, `Moved to your gifts. Others giving to ${p.name} can see it under Also bought.`).then(
                                (ok) => ok && confetti(r.left + r.width / 2, r.top + r.height / 2),
                              );
                            }}
                          >
                            I'll get this
                          </button>
                        )}
                        <button className="btn ghost small" onClick={() => setSheet({ person: p, idea: s })}>
                          Edit
                        </button>
                        <button className="btn ghost small danger" onClick={() => change("DELETE", `/api/saved/${s.id}`, undefined, "Removed")}>
                          Remove
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <button className="btn ghost small" onClick={() => setSheet({ person: p })}>
                Add an idea for {p.name}
              </button>
            </div>
          );
        })}

        {unbudgeted.filter((p) => !people.some((q) => q.id === p.id)).length > 0 && (
          <div className="card budget">
            <h3>Plan for someone else</h3>
            <div className="field">
              <label htmlFor="budget-person">Who for?</label>
              <select
                id="budget-person"
                value={newFor}
                onChange={(e) => {
                  setNewFor(e.target.value);
                  setNewBudget(false);
                }}
              >
                <option value="">Choose someone</option>
                {unbudgeted
                  .filter((p) => !people.some((q) => q.id === p.id))
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
              </select>
            </div>
            {newFor && (
              <div className="stack">
                <div className="actions">
                  <button className="btn small" onClick={() => setNewBudget(true)}>
                    Set a budget
                  </button>
                  <button className="btn small" onClick={() => setSheet({ person: everyone.find((x) => x.id === newFor)! })}>
                    Add an idea
                  </button>
                </div>
                {newBudget && <BudgetForm initial="" onSave={(v) => saveBudget(newFor, v)} onCancel={() => setNewBudget(false)} />}
              </div>
            )}
          </div>
        )}
      </div>
      {sheet && <SavedIdeaSheet person={sheet.person} idea={sheet.idea} onSaved={load} onClose={() => setSheet(null)} />}
    </>
  );
}

function BudgetForm({ initial, onSave, onCancel }: { initial: string; onSave: (v: string) => void; onCancel: () => void }) {
  const [value, setValue] = useState(initial);
  return (
    <form
      className="row wrapok"
      onSubmit={(e) => {
        e.preventDefault();
        onSave(value);
      }}
    >
      <PriceInput label="Budget in dollars" placeholder="e.g. 100" autoFocus width={130} value={value} onChange={setValue} />
      <button className="btn small primary">Save</button>
      {initial && (
        <button type="button" className="btn ghost small danger" onClick={() => onSave("")}>
          Remove budget
        </button>
      )}
      <button type="button" className="btn ghost small" onClick={onCancel}>
        Cancel
      </button>
    </form>
  );
}
