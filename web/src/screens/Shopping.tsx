import { useCollapsed } from "../collapse.ts";
import { useEffect, useRef, useState } from "react";
import type { Budget, Person, SavedIdea, ShoppingGift, ShoppingView } from "../../../shared/types.ts";
import { BudgetForm, GiftsFor, isWrapped } from "../GiftsFor.tsx";
import { recipientsOf, shareOn } from "../../../shared/shares.ts";
import { SavedIdeaRow } from "../IdeaRows.tsx";
import { SavedIdeaSheet } from "../sheets/SavedIdeaSheet.tsx";
import { ShoppingSkeleton } from "../skeletons.tsx";
import { api, errorText, useLastAnswer } from "../api.ts";
import { Avatar, Icon, Nothing, SlowNote, TopBar, useTitle, money, parsePrice, useToast, ViewSelect } from "../ui.tsx";
import { ViewMenus } from "../ViewMenus.tsx";
import { SettleUp } from "../SettleUp.tsx";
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
  const [newFor, setNewFor] = useState("");
  const [newBudget, setNewBudget] = useState(false);
  // The sheet for adding an idea for someone, or editing one.
  const [sheet, setSheet] = useState<{ person: Person; idea?: SavedIdea } | null>(null);
  // Which gifts to show, and in what order the people come. Totals and bars above always count everything.
  const [stage, setStage] = useState<"all" | "notbought" | "notwrapped" | "wrapped">("all");
  const [category, setCategory] = useState("");
  // People whose card is folded (everything wrapped) that were opened anyway.
  const [unfolded, setUnfolded] = useState<Set<string>>(new Set());
  // People whose card the person collapsed by hand, remembered on this device.
  const collapsedPeople = useCollapsed("shopping");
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
  const isFor = (g: ShoppingGift, id: string) => recipientsOf(g).some((p) => p.id === id);
  // Everyone with a gift, a budget or a saved idea, in the order their first gift was picked.
  const everyonePicked = [...new Map([...gifts.flatMap(recipientsOf).map((p) => [p.id, p] as const), ...budgets.map((b) => [b.for.id, b.for] as const), ...saved.map((s) => [s.for.id, s.for] as const)]).values()];
  const categories = categoryOptions(gifts.map((g) => g.category));
  const chosenCategory = categories.some((c) => c.value === category) ? category : "";
  const showGift = (g: ShoppingGift) =>
    inCategory(g.category, chosenCategory) && (stage === "all" || (stage === "notbought" ? g.status === "getting" : stage === "notwrapped" ? !isWrapped(g) : isWrapped(g)));
  const narrowing = stage !== "all" || chosenCategory !== "";
  const leftToBuy = (id: string) => gifts.filter((g) => isFor(g, id) && g.status === "getting").length;
  // People whose list you said you're done buying for (an older copy of the page has none).
  const doneFor = new Set(data.doneFor ?? []);
  // While narrowing down, only people with a gift that fits are shown. People you're done buying for go last.
  const people = everyonePicked
    .filter((p) => !narrowing || gifts.some((g) => isFor(g, p.id) && showGift(g)))
    .sort((a, b) => (peopleOrder === "name" ? a.name.localeCompare(b.name, undefined, { sensitivity: "base" }) : peopleOrder === "left" ? leftToBuy(b.id) - leftToBuy(a.id) : 0))
    .sort((a, b) => Number(doneFor.has(a.id)) - Number(doneFor.has(b.id)));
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
          <SettleUp owed={data.owed ?? []} onSettle={(id) => change("POST", `/api/settle/${id}`, undefined, "Marked as paid back.")} />
          {gifts.length >= 3 && (
            <div className="stack">
              <ViewMenus narrowed={narrowing}>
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
              </ViewMenus>
              {narrowing && (
                <p className="hint viewnote">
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
            const ideas = saved.filter((s) => s.for.id === p.id);
            const total = all.reduce((n, g) => n + shareOn(g, p.id), 0);
            const budget = budgetFor(p.id);
            const allWrapped = all.length > 0 && all.every(isWrapped);
            // Their list, where the wishes are: from a gift's own list, or an idea's.
            const listId = all.find((g) => g.for.id === p.id)?.listId ?? ideas.find((s) => s.listId)?.listId;
            // Someone whose gifts are all wrapped, with no ideas left to buy, is done, and so is someone you said
            // you're done buying for: their card folds to its first line so the people still to shop for stand
            // out. Not while narrowing down, which asked to see particular gifts.
            const doneBuying = doneFor.has(p.id);
            const canFold = ((allWrapped && ideas.length === 0) || doneBuying) && !narrowing;
            // Collapsed by hand: just the name and what it all came to. Otherwise the card folds on its own once everything is wrapped.
            const collapsed = collapsedPeople.isClosed(p.id);
            const folded = !collapsed && canFold && !unfolded.has(p.id);
            return (
              <div key={p.id} id={shopCardId(p.id)} className="card budget">
                <div className="row">
                  <Avatar person={p} size={40} />
                  <h3 className="spacer">
                    {listId ? (
                      <a className="plainlink" href={`#/list/${listId}`}>
                        {p.name}
                      </a>
                    ) : (
                      p.name
                    )}
                  </h3>
                  {/* Folded, the card's one line says what it all came to; open, the card's own summary does. */}
                  {(folded || collapsed) && (total > 0 || budget != null) && <span className="price">{money(total) || "$0"}</span>}
                  <button className="btn ghost small iconbtn no-print" aria-expanded={!collapsed} aria-label={`${collapsed ? "Show" : "Hide"} everything for ${p.name}`} onClick={() => collapsedPeople.toggle(p.id)}>
                    <Icon name={collapsed ? "chevron-right" : "chevron-down"} size={18} />
                  </button>
                </div>
                {collapsed ? null : folded ? (
                  <div className="row wrapok">
                    {allWrapped ? <span className="allwrapped spacer">Everything for {p.name} is wrapped.</span> : <span className="hint spacer">You're done buying for {p.name}.</span>}
                    <button className="btn ghost small" aria-expanded={false} onClick={() => setUnfolded((was) => toggled(was, p.id))}>
                      Show gifts
                    </button>
                  </div>
                ) : (
                  <>
                    {saysAnything(data.about?.[p.id]) && (
                      <details className="more">
                        <summary>{p.name}'s sizes and likes</summary>
                        <AboutLines about={data.about[p.id]} />
                      </details>
                    )}
                    <GiftsFor
                      person={p}
                      gifts={all}
                      shown={all.filter(showGift)}
                      budget={budget}
                      run={change}
                      onBudget={(next) => setData((d) => (d ? { ...d, budgets: next } : d))}
                      empty={`Nothing for ${p.name} yet.`}
                      more={[
                        ...(listId ? [{ label: `Open ${p.name}'s list`, icon: "gift" as const, href: `#/list/${listId}` }] : []),
                        { label: "Add an idea", icon: "lightbulb", onClick: () => setSheet({ person: p }) },
                      ]}
                    >
                      {ideas.length > 0 && (
                        <div className="ideas">
                          <div className="ideas-head">
                            <Icon name="lightbulb" size={18} />
                            <h4>Ideas to buy</h4>
                          </div>
                          <p className="hint">Only you see these.</p>
                          <div className="ideas-list">
                            {ideas.map((s) => (
                              <SavedIdeaRow key={s.id} idea={s} run={change} onEdit={() => setSheet({ person: p, idea: s })} />
                            ))}
                          </div>
                        </div>
                      )}
                    </GiftsFor>
                    {canFold && (
                      <button className="btn ghost small start" aria-expanded onClick={() => setUnfolded((was) => toggled(was, p.id))}>
                        Hide gifts
                      </button>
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

/** The set with this id added, or taken out if it was there. */
function toggled(set: Set<string>, id: string) {
  const next = new Set(set);
  if (!next.delete(id)) next.add(id);
  return next;
}
