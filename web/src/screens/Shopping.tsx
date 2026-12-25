import { useEffect, useRef, useState } from "react";
import { recipientsOf, shareOn } from "../../../shared/shares.ts";
import type { Budget, Person, SavedIdea, ShoppingGift, ShoppingView } from "../../../shared/types.ts";
import { api, errorText, useLastAnswer } from "../api.ts";
import { useComingBack } from "../comingBack.ts";
import { useCollapsed } from "../collapse.ts";
import { BudgetForm, GiftsFor, isWrapped, leftToDo } from "../GiftsFor.tsx";
import { giftsLine } from "../Hero.tsx";
import { SavedIdeaRow } from "../IdeaRows.tsx";
import { Fold } from "../ListTabs.tsx";
import { NameTag, Paper } from "../papers.tsx";
import { SentToOpen } from "../SentToOpen.tsx";
import { SettleUp } from "../SettleUp.tsx";
import { shopCardId, ShoppingPeople, useJump } from "../ShoppingPeople.tsx";
import { ShoppingSkeleton } from "../skeletons.tsx";
import { Icon, Nothing, SlowNote, ViewSelect, money, parsePrice, useTitle, useToast } from "../ui.tsx";
import { ViewMenus } from "../ViewMenus.tsx";
import { categoryOptions, inCategory } from "../viewing.ts";
import { AboutFold, saysAnything } from "../sheets/AboutSheet.tsx";
import { PastGifts } from "../sheets/PastGifts.tsx";
import { SavedIdeaSheet } from "../sheets/SavedIdeaSheet.tsx";
import { WrapSheet } from "../sheets/WrapSheet.tsx";

/** Everything this person is getting, for everyone, grouped by who it's for, with their budgets. */
export function Shopping() {
  useTitle("Shopping");
  const toast = useToast();
  const [data, setData] = useLastAnswer<ShoppingView>("/api/shopping");
  const [everyoneAnswer, setEveryone] = useLastAnswer<Person[]>("/api/people");
  const everyone = everyoneAnswer ?? [];
  const [error, setError] = useState("");
  const [newFor, setNewFor] = useState("");
  const [newBudget, setNewBudget] = useState(false);
  // The sheet for adding an idea for someone, or editing one.
  const [sheet, setSheet] = useState<{ person: Person; idea?: SavedIdea } | null>(null);
  // Whose list something to open is being wrapped for.
  const [wrapping, setWrapping] = useState<{ listId: string; name: string } | null>(null);
  // Which gifts to show, and in what order the people come. Totals and bars above always count everything.
  const [stage, setStage] = useState<"all" | "notbought" | "notwrapped" | "wrapped">("all");
  const [category, setCategory] = useState("");
  // People whose gifts fold away on their own (everything wrapped, or done buying) that were opened anyway.
  const [unfolded, setUnfolded] = useState<Set<string>>(new Set());
  // People whose gifts were folded by hand, remembered on this device.
  const collapsedPeople = useCollapsed("shopping");
  const [peopleOrder, setPeopleOrder] = useState<"picked" | "name" | "left">("picked");
  const busy = useRef(false);
  const jump = useJump();

  const load = () => {
    setError("");
    return api<ShoppingView>("GET", "/api/shopping").then(setData, (e) => setError(errorText(e)));
  };
  useEffect(() => {
    load();
    api<Person[]>("GET", "/api/people").then(setEveryone, () => {});
  }, []);
  useComingBack(load);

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
    return error ? (
      <div className="center">
        <p className="error">{error}</p>
        <button className="btn" onClick={load}>
          Try again
        </button>
      </div>
    ) : (
      <>
        <ShoppingSkeleton />
        <SlowNote onRetry={load} />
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
  const nav = people.map((p) => ({ person: p, note: leftToDo(gifts.filter((g) => isFor(g, p.id))) }));
  const unbudgeted = everyone.filter((p) => budgetFor(p.id) == null);
  // Everything at once, for the top of the page: what you're spending (your share of each), what you
  // planned to (the budgets you've set), and how many gifts are bought and wrapped.
  const spent = gifts.reduce((n, g) => n + (g.myShareCents ?? 0), 0);
  const planned = budgets.reduce((n, b) => n + b.cents, 0);
  const bought = gifts.filter((g) => g.status === "bought").length;
  const wrapped = gifts.filter((g) => g.stage === "wrapped").length;

  // What each person's gifts come to, for the length of their paper in the bar. Out of what's planned, or of what's
  // spent when that's more (or nothing's planned).
  const spentOn = everyonePicked.map((p) => ({ person: p, cents: gifts.filter((g) => isFor(g, p.id)).reduce((n, g) => n + shareOn(g, p.id), 0) })).filter((s) => s.cents > 0);
  const whole = Math.max(planned, spentOn.reduce((n, s) => n + s.cents, 0));
  const others = unbudgeted.filter((p) => !everyonePicked.some((q) => q.id === p.id));

  return (
    <>
      <div className="titlehead">
        <h1>Shopping</h1>
        <p className="lede">Only you see this page.</p>
      </div>
      <div className="shopgrid">
        <div className="shoprail">
          {(gifts.length > 0 || planned > 0) && (
            <div>
              <p className="spendline">
                <b>{money(spent) || "$0"} spent</b>
                {planned > 0 && <span>of {money(planned)} planned</span>}
              </p>
              <div className="paperbar" role="img" aria-label={planned > 0 ? `${money(spent) || "$0"} of ${money(planned)} planned` : `${money(spent) || "$0"} spent`}>
                {spentOn.map((s) => (
                  <span key={s.person.id} style={{ width: `calc(${(s.cents / whole) * 100}% - 2px)` }}>
                    <Paper person={s.person} />
                  </span>
                ))}
              </div>
              {gifts.length > 0 && <p>{giftsLine({ gifts: gifts.length, notBought: gifts.length - bought, wrapped })}</p>}
              {planned > 0 && spent > planned && <p className="removed">{money(spent - planned)} over what you planned</p>}
            </div>
          )}
          <SettleUp owed={data.owed ?? []} onSettle={(id) => change("POST", `/api/settle/${id}`, undefined, "Marked as paid back.")} />
          {(gifts.length >= 8 || narrowing || peopleOrder !== "picked") && (
            <ViewMenus narrowed={narrowing}>
              <ViewSelect
                label="Show"
                value={stage}
                onChange={(v) => setStage(v as typeof stage)}
                options={[
                  { value: "all", label: "All gifts" },
                  { value: "notbought", label: "Still to buy" },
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
          )}
          {narrowing && (
            <p className="viewnote">
              {gifts.filter(showGift).length} of {gifts.length} gifts
              <button
                className="btn ghost"
                onClick={() => {
                  setStage("all");
                  setCategory("");
                }}
              >
                Show all gifts
              </button>
            </p>
          )}
          <ShoppingPeople people={nav} layout="rail" jump={jump} />
        </div>
        <div className="shopmain">
          {people.length > 4 && <ShoppingPeople people={nav} layout="strip" jump={jump} />}
          {narrowing && people.length === 0 && <Nothing>No gifts match. Tap "Show all gifts" to see them all.</Nothing>}
          {people.length === 0 && saved.length === 0 && !narrowing && (
            <Nothing
              action={
                <a className="btn primary no-print" href="#/">
                  See everyone's lists
                </a>
              }
            >
              You haven't picked any gifts yet. Open someone's list and tap "I'll get this" to pick one.
            </Nothing>
          )}
          {!narrowing && <SentToOpen past={data.past ?? []} run={change} />}
          {people.map((p) => {
            const all = gifts.filter((g) => isFor(g, p.id));
            const ideas = saved.filter((s) => s.for.id === p.id);
            const total = all.reduce((n, g) => n + shareOn(g, p.id), 0);
            const budget = budgetFor(p.id);
            // Their list, where the wishes are: from a gift's own list, or an idea's.
            const listId = all.find((g) => g.for.id === p.id)?.listId ?? ideas.find((s) => s.listId)?.listId;
            // Someone whose gifts are all wrapped, with no ideas left to buy, is done, and so is someone you said
            // you're done buying for: their gifts fold away on their own so the people still to shop for stand out.
            // Not while narrowing down, which asked to see particular gifts. Folded or not, it can be changed by hand.
            const canFold = ((all.length > 0 && all.every(isWrapped) && ideas.length === 0) || doneFor.has(p.id)) && !narrowing;
            const folded = canFold ? !unfolded.has(p.id) : collapsedPeople.isClosed(p.id);
            const toggle = () => (canFold ? setUnfolded((was) => toggled(was, p.id)) : collapsedPeople.toggle(p.id));
            return (
              <section key={p.id} id={shopCardId(p.id)} className="budget" aria-label={p.name}>
                <div className="band">
                  <div className="band-in">
                    <Paper person={p} />
                  </div>
                  {listId ? (
                    <a href={`#/list/${listId}`} aria-label={`${p.name}'s list`}>
                      <NameTag size="sm">{p.name}</NameTag>
                    </a>
                  ) : (
                    <NameTag size="sm">{p.name}</NameTag>
                  )}
                  <button className="roundbtn no-print" aria-expanded={!folded} aria-label={`${folded ? "Show" : "Hide"} everything for ${p.name}`} onClick={toggle}>
                    <Icon name="chevron-down" size={22} weight={2.2} className={folded ? "" : "flip"} />
                  </button>
                </div>
                <div className="bandline">
                  <span>{leftToDo(all)}</span>
                  {(budget != null || total > 0) && <span>{budget == null ? money(total) : total > 0 ? `${money(total)} of ${money(budget)}` : `${money(budget)} planned`}</span>}
                </div>
                {budget != null && total > budget && <p className="removed">{money(total - budget)} over what you planned</p>}
                {!folded && (
                  <>
                    <GiftsFor
                      person={p}
                      gifts={all}
                      shown={all.filter(showGift)}
                      budget={budget}
                      run={change}
                      onBudget={(next) => setData((d) => (d ? { ...d, budgets: next } : d))}
                      empty=""
                      more={[
                        ...(listId ? [{ label: `Open ${p.name}'s list`, icon: "gift" as const, href: `#/list/${listId}` }] : []),
                        ...(listId && all.some((g) => g.for.id === p.id && (g.canWrap || g.opening)) ? [{ label: "Send something to open", icon: "gift" as const, onClick: () => setWrapping({ listId, name: p.name }) }] : []),
                        { label: "Add an idea", icon: "lightbulb", onClick: () => setSheet({ person: p }) },
                      ]}
                    >
                      {!narrowing && ideas.map((s) => <SavedIdeaRow key={s.id} idea={s} run={change} onEdit={() => setSheet({ person: p, idea: s })} />)}
                    </GiftsFor>
                    {saysAnything(data.about?.[p.id]) && <AboutFold about={data.about[p.id]} name={p.name} />}
                  </>
                )}
              </section>
            );
          })}

          {others.length > 0 && !narrowing && (
            <Fold title="Plan for someone else">
              <p className="lede">Save an idea or set a budget for someone you haven't picked a gift for yet.</p>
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
                  {others.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
              {newFor && (
                <div className="actions">
                  <button className="btn small" onClick={() => setNewBudget(true)}>
                    Set a budget
                  </button>
                  <button className="btn small" onClick={() => setSheet({ person: everyone.find((x) => x.id === newFor)! })}>
                    Add an idea
                  </button>
                </div>
              )}
              {newFor && newBudget && <BudgetForm initial="" onSave={(v) => saveBudget(newFor, v)} onCancel={() => setNewBudget(false)} />}
            </Fold>
          )}
          <PastGifts past={data.past ?? []} />
        </div>
      </div>
      {wrapping && <WrapSheet {...wrapping} run={change} onClose={() => setWrapping(null)} />}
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
