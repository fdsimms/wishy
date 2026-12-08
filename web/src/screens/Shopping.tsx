import { useEffect, useRef, useState } from "react";
import type { Budget, Person, SavedIdea, ShoppingGift, ShoppingView } from "../../../shared/types.ts";
import { PaidButton, TrackingButton } from "../sheets/GiftSheets.tsx";
import { SavedIdeaSheet } from "../sheets/SavedIdeaSheet.tsx";
import { ShoppingSkeleton } from "../skeletons.tsx";
import { api, errorText, useLastAnswer } from "../api.ts";
import { Avatar, GiftProgress, Icon, Nothing, PriceInput, SlowNote, TopBar, useTitle, confetti, dollars, joinNames, money, parsePrice, stepBody, useToast, ViewSelect } from "../ui.tsx";
import { categoryOptions, inCategory } from "../viewing.ts";
import { AboutLines, saysAnything } from "../sheets/AboutSheet.tsx";
import { PastGifts } from "../sheets/PastGifts.tsx";
import { leftFor, shopCardId, ShoppingPeople } from "../ShoppingPeople.tsx";

/** Everything this person is getting, for everyone, grouped by who it's for, with their budgets. */
export function Shopping() {
  useTitle("Your shopping");
  const toast = useToast();
  const [data, setData] = useLastAnswer<ShoppingView>("/api/shopping");
  const [everyoneAnswer, setEveryone] = useLastAnswer<Person[]>("/api/people");
  const everyone = everyoneAnswer ?? [];
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [newFor, setNewFor] = useState("");
  const [newBudget, setNewBudget] = useState(false);
  // The sheet for adding an idea for someone, or editing one.
  const [sheet, setSheet] = useState<{ person: Person; idea?: SavedIdea } | null>(null);
  // Which gifts to show, and in what order the people come. Totals and bars above always count everything.
  const [stage, setStage] = useState<"all" | "notbought" | "notwrapped" | "wrapped">("all");
  const [category, setCategory] = useState("");
  // People whose card is folded (everything wrapped) that were opened anyway.
  const [unfolded, setUnfolded] = useState<Set<string>>(new Set());
  const [peopleOrder, setPeopleOrder] = useState<"picked" | "name" | "left">("picked");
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
            <button className="btn retry" onClick={load}>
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
  // A gift for two people counts against both budgets, half each. The first person gets the odd cent.
  const isFor = (g: ShoppingGift, id: string) => g.for.id === id || g.alsoFor?.id === id;
  const shareOn = (g: ShoppingGift, id: string) => {
    if (g.myShareCents == null) return 0;
    if (!g.alsoFor) return g.myShareCents;
    return g.for.id === id ? Math.ceil(g.myShareCents / 2) : Math.floor(g.myShareCents / 2);
  };
  // Everyone with a gift, a budget or a saved idea, in the order their first gift was picked.
  const everyonePicked = [...new Map([...gifts.flatMap((g) => (g.alsoFor ? [g.for, g.alsoFor] : [g.for])).map((p) => [p.id, p] as const), ...budgets.map((b) => [b.for.id, b.for] as const), ...saved.map((s) => [s.for.id, s.for] as const)]).values()];
  const categories = categoryOptions(gifts.map((g) => g.category));
  const chosenCategory = categories.some((c) => c.value === category) ? category : "";
  const wrappedGift = (g: ShoppingGift) => g.status === "bought" && g.stage === "wrapped";
  const showGift = (g: ShoppingGift) =>
    inCategory(g.category, chosenCategory) && (stage === "all" || (stage === "notbought" ? g.status === "getting" : stage === "notwrapped" ? !wrappedGift(g) : wrappedGift(g)));
  const narrowing = stage !== "all" || chosenCategory !== "";
  const leftToBuy = (id: string) => gifts.filter((g) => isFor(g, id) && g.status === "getting").length;
  // While narrowing down, only people with a gift that fits are shown.
  const people = everyonePicked
    .filter((p) => !narrowing || gifts.some((g) => isFor(g, p.id) && showGift(g)))
    .sort((a, b) => (peopleOrder === "name" ? a.name.localeCompare(b.name, undefined, { sensitivity: "base" }) : peopleOrder === "left" ? leftToBuy(b.id) - leftToBuy(a.id) : 0));
  const nav = people.map((p) => ({ person: p, note: leftFor(gifts.filter((g) => isFor(g, p.id))) }));
  const unbudgeted = everyone.filter((p) => budgetFor(p.id) == null);
  // Everything at once, for the top of the page: what you're spending (your share of each), what you
  // planned to (the budgets you've set), and how many gifts are bought and wrapped.
  const spent = gifts.reduce((n, g) => n + (g.myShareCents ?? 0), 0);
  const planned = budgets.reduce((n, b) => n + b.cents, 0);
  const bought = gifts.filter((g) => g.status === "bought").length;
  const wrapped = gifts.filter((g) => g.stage === "wrapped").length;

  return (
    <>
      <TopBar back />
      <h1>Your shopping</h1>
      <p className="hint lede">Everything you're getting, for everyone, and what you plan to spend. Only you see this page.</p>
      <div className="stack page-body shopgrid">
        <div className="stack shoprail">
          {gifts.length > 0 && (
            <div className="card totals">
              <div className="total">
                <span className="hint">Altogether</span>
                <span className="price big">{money(spent) || "$0"}</span>
                <span className="hint">{planned > 0 ? `of ${money(planned)} in budgets` : `for ${gifts.length === 1 ? "1 gift" : `${gifts.length} gifts`}`}</span>
                {planned > 0 && (
                  <div className={`bar ${spent > planned ? "over" : ""}`} role="img" aria-label={`${money(spent) || "$0"} of ${money(planned)} in budgets`}>
                    <i style={{ width: `${Math.min(100, (spent / planned) * 100)}%` }} />
                  </div>
                )}
              </div>
              <div className="total">
                <span className="hint">Got</span>
                <span className="price big">
                  {bought} of {gifts.length}
                </span>
                <span className="hint">{wrapped ? `${wrapped} wrapped` : "None wrapped yet"}</span>
                <div className="bar" role="img" aria-label={`Got ${bought} of ${gifts.length} gifts`}>
                  <i style={{ width: `${(bought / gifts.length) * 100}%` }} />
                </div>
              </div>
            </div>
          )}
          {planned > 0 && spent > planned && <p className="removed">{money(spent - planned)} over your budgets altogether</p>}
          {gifts.length >= 3 && (
            <div className="stack">
              <div className="viewbar">
                <ViewSelect
                  label="Show"
                  value={stage}
                  onChange={(v) => setStage(v as typeof stage)}
                  options={[
                    { value: "all", label: "All gifts" },
                    { value: "notbought", label: "Still to get" },
                    { value: "notwrapped", label: "Not wrapped yet" },
                    { value: "wrapped", label: "Wrapped" },
                  ]}
                />
                {categories.length > 0 && <ViewSelect label="Category" value={chosenCategory} onChange={setCategory} options={categories} />}
                {everyonePicked.length > 1 && (
                  <ViewSelect
                    label="People"
                    value={peopleOrder}
                    onChange={(v) => setPeopleOrder(v as typeof peopleOrder)}
                    options={[
                      { value: "picked", label: "In the order I picked" },
                      { value: "name", label: "Name, A to Z" },
                      { value: "left", label: "Most left to buy first" },
                    ]}
                  />
                )}
              </div>
              {narrowing && (
                <p className="hint stack">
                  {gifts.filter(showGift).length} of {gifts.length} gifts
                  <button
                    className="btn small start"
                    onClick={() => {
                      setStage("all");
                      setCategory("");
                    }}
                  >
                    Show all gifts
                  </button>
                </p>
              )}
            </div>
          )}
          <ShoppingPeople people={nav} layout="rail" />
        </div>
        <div className="stack shopmain">
          <ShoppingPeople people={nav} layout="strip" />
          {narrowing && people.length === 0 && (
            <div className="card">
              <Nothing icon="bag">No gifts match. Choose "All gifts" and "All categories" to see them all.</Nothing>
            </div>
          )}
          {people.length === 0 && saved.length === 0 && !narrowing && (
            <div className="card">
              <Nothing icon="bag">You haven't picked any gifts yet. Open someone's list and tap "I'll get this" to pick one.</Nothing>
              {/* The way to do what it says, one tap away rather than a trip back. */}
              <a className="btn primary full no-print" href="#/">
                See lists shared with you
              </a>
            </div>
          )}
          {people.map((p) => {
            const all = gifts.filter((g) => isFor(g, p.id));
            const theirs = all.filter(showGift);
            const ideas = saved.filter((s) => s.for.id === p.id);
            const total = all.reduce((n, g) => n + shareOn(g, p.id), 0);
            const budget = budgetFor(p.id);
            const allWrapped = all.length > 0 && all.every(wrappedGift);
            // Someone whose gifts are all wrapped, with no ideas left to buy, is done: their card folds to
            // its first lines so the people still to shop for stand out. Not while narrowing down, which
            // asked to see particular gifts.
            const canFold = allWrapped && ideas.length === 0 && !narrowing;
            const folded = canFold && !unfolded.has(p.id);
            return (
              <div key={p.id} id={shopCardId(p.id)} className="card budget">
                <div className="row">
                  <Avatar person={p} size={40} />
                  <h3 className="spacer">
                    {all.find((g) => g.for.id === p.id) ? (
                      <a className="plainlink" href={`#/list/${all.find((g) => g.for.id === p.id)!.listId}`}>
                        {p.name}
                      </a>
                    ) : (
                      p.name
                    )}
                  </h3>
                  {(total > 0 || budget != null) && (
                    <span className="price">
                      {money(total) || "$0"}
                      {budget != null && <span className="hint"> of {money(budget)}</span>}
                    </span>
                  )}
                </div>
                {budget != null && (
                  <div className={`bar ${total > budget ? "over" : ""}`} role="img" aria-label={`${money(total) || "$0"} of a ${money(budget)} budget`}>
                    <i style={{ width: `${Math.min(100, (total / budget) * 100)}%` }} />
                  </div>
                )}
                {allWrapped && (
                  <div className="row wrapok">
                    <span className="allwrapped spacer">Everything for {p.name} is wrapped.</span>
                    {canFold && (
                      <button className="btn ghost small" aria-expanded={!folded} onClick={() => setUnfolded((was) => toggled(was, p.id))}>
                        {folded ? "Show gifts" : "Hide gifts"}
                      </button>
                    )}
                  </div>
                )}
                {!folded && (
                  <>
                  {saysAnything(data.about?.[p.id]) && (
                    <details className="more">
                      <summary>{p.name}'s sizes and likes</summary>
                      <AboutLines about={data.about[p.id]} />
                    </details>
                  )}
                  {budget != null && total > budget && <span className="removed">{money(total - budget)} over your budget</span>}
                  {all.length === 0 && ideas.length === 0 && <Nothing icon="gift">Nothing for {p.name} yet.</Nothing>}
                  {theirs.map((g) => (
                    <div key={g.claimId} className="gift">
                      <div className="what gift-private">
                        <div>{g.title}</div>
                        <div className="hint">
                          {g.paidCents != null
                            ? g.with.length > 0
                              ? `Paid ${money(g.paidCents)}, your share ${money(g.myShareCents)}`
                              : `Paid ${money(g.paidCents)}`
                            : g.myShareCents != null
                              ? g.with.length > 0
                                ? `Your share ${money(g.myShareCents)}`
                                : `Price ${money(g.myShareCents)}`
                              : "No price"}
                        </div>
                        {g.with.length > 0 && <div className="hint">With {joinNames(g.with)}</div>}
                        {g.alsoFor && <div className="hint">Also for {g.for.id === p.id ? g.alsoFor.name : g.for.name}, split between both budgets</div>}
                        {g.offList && <div className="hint">Not on the list</div>}
                        {g.occasion && <div className="hint">For {g.occasion}</div>}
                        {g.removed && <div className="removed">{g.for.name} took this off their list</div>}
                      </div>
                      <GiftProgress
                        title={g.title}
                        status={g.status}
                        stage={g.stage}
                        how={g.how}
                        onHow={(how) => change("PATCH", `/api/claims/${g.claimId}`, { how }, "Saved.")}
                        onPick={(step, el) => {
                          const r = el.getBoundingClientRect();
                          // Wrapping the last gift for someone gets a little celebration, and so does buying one.
                          const lastOne = step === "wrapped" && all.every((x) => x.claimId === g.claimId || wrappedGift(x));
                          const bought = g.status === "getting" && step !== "none";
                          const done = lastOne ? `Everything for ${p.name} is wrapped.` : bought ? (g.how === "made" ? "Marked as started." : "Marked as bought.") : step === "none" ? (g.how === "made" ? "Moved back to not started." : "Moved back to not bought.") : undefined;
                          change("PATCH", `/api/claims/${g.claimId}`, stepBody(step), done).then((ok) => {
                            if (ok && lastOne) confetti(innerWidth / 2, innerHeight / 3);
                            else if (ok && bought) confetti(r.left + r.width / 2, r.top + r.height / 2);
                          });
                        }}
                      />
                      <div className="gift-actions">
                        {g.status === "bought" && g.how === "online" && (g.stage === "ordered" || g.tracking) && (
                          <TrackingButton title={g.title} tracking={g.tracking} splitting={g.with.length > 0} save={(tracking) => change("PATCH", `/api/claims/${g.claimId}`, { tracking }, "Saved.")} />
                        )}
                        {g.status === "bought" && (
                          <PaidButton title={g.title} paidCents={g.paidCents} splitting={g.with.length > 0} save={(paidCents) => change("PATCH", `/api/claims/${g.claimId}`, { paidCents }, "Saved.")} />
                        )}
                        <button className="btn ghost small start" onClick={() => change("POST", `/api/claims/${g.claimId}/leave`, undefined, "It's available again.")}>
                          {g.with.length ? "Stop splitting it" : "I'm not getting it"}
                        </button>
                      </div>
                    </div>
                  ))}
                  {ideas.length > 0 && (
                    <div className="ideas">
                      <h3>Ideas to buy</h3>
                      <p className="hint">Only you see these.</p>
                      {ideas.map((s) => (
                        <div key={s.id} className="gift">
                          <div className="what gift-private">
                            <div>
                              {s.url ? (
                                <a href={s.url} target="_blank" rel="noopener noreferrer">
                                  {s.title} <Icon name="arrow-up-right" size={14} />
                                </a>
                              ) : (
                                s.title
                              )}
                            </div>
                            <div className="hint">{s.priceCents != null ? money(s.priceCents) : "No price"}</div>
                            {s.note && <div className="hint">{s.note}</div>}
                          </div>
                          <div className="actions">
                            {s.listId && (
                              <button
                                className="btn small primary"
                                onClick={(e) => {
                                  const r = e.currentTarget.getBoundingClientRect();
                                  change("POST", `/api/saved/${s.id}/get`, undefined, `Moved to your gifts. Others giving to ${p.name} can see it under Other gifts.`).then(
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
                  {/* What you can do for this person as a whole, together at the bottom of their card. */}
                  {editing === p.id ? (
                    <BudgetForm initial={dollars(budget)} onSave={(v) => saveBudget(p.id, v)} onCancel={() => setEditing(null)} />
                  ) : (
                    <div className="actions person-actions">
                      <button className="btn ghost small" onClick={() => setSheet({ person: p })}>
                        Add an idea for {p.name}
                      </button>
                      <button className="btn ghost small" onClick={() => setEditing(p.id)}>
                        {budget == null ? "Set a budget" : "Change budget"}
                      </button>
                    </div>
                  )}
                  </>
                )}
              </div>
            );
          })}

          {unbudgeted.filter((p) => !everyonePicked.some((q) => q.id === p.id)).length > 0 && (
            <div className="card budget no-print">
              <h3>Plan for someone else</h3>
              <p className="hint">Save an idea or set a budget for someone you haven't picked a gift for yet.</p>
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
                    .filter((p) => !everyonePicked.some((q) => q.id === p.id))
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
      </div>
      <PastGifts past={data.past ?? []} />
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

/** The set with this id added, or taken out if it was there. */
function toggled(set: Set<string>, id: string) {
  const next = new Set(set);
  if (!next.delete(id)) next.add(id);
  return next;
}
