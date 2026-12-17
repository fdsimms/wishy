import { useRef, useState, type ReactNode } from "react";
import type { Budget, Person, ShoppingGift } from "../../shared/types.ts";
import { shareOn } from "../../shared/shares.ts";
import { api, errorText } from "./api.ts";
import { GiftRow, type GiftRun } from "./GiftRow.tsx";
import { PriceInput, dollars, money, parsePrice, useToast } from "./ui.tsx";
import { MoreMenu, type MoreItem } from "./MoreMenu.tsx";

export const isWrapped = (g: ShoppingGift) => g.status === "bought" && g.stage === "wrapped";

/** What to say when wrapping `g` finishes everything for `name`, if it would. Wrapping the last gift for someone gets a little celebration of its own. */
export const lastWrappedText = (gifts: ShoppingGift[], g: ShoppingGift, name: string) => (gifts.every((x) => x.claimId === g.claimId || isWrapped(x)) ? `Everything for ${name} is wrapped.` : undefined);

/** What's left to do first: gifts not bought yet, then ones on their way, then wrapped ones. Ties keep their order. */
const stillToDo = (g: ShoppingGift) => (g.status === "getting" ? 0 : isWrapped(g) ? 2 : 1);

/**
 * The order to show gifts in, given the order they were shown in so far. Gifts already on the page keep
 * their place, so marking one ordered or wrapped doesn't send it to the bottom under the person's finger;
 * gifts new to the page go after them, still-to-do first. The status order (stillToDo) is decided once, when
 * the page first shows the gifts.
 */
function keptOrder(before: string[], gifts: ShoppingGift[]): string[] {
  const known = new Set(before);
  const added = gifts.filter((g) => !known.has(g.claimId)).sort((a, b) => stillToDo(a) - stillToDo(b));
  return added.length ? [...before, ...added.map((g) => g.claimId)] : before;
}

/**
 * What you're giving one person: what it comes to against your budget for them, how many you've got,
 * each gift (GiftRow), and what you can do for them. The same on their list (its Your gifts tab) and
 * on Your shopping, where it's one per person. The gifts not bought yet come first and wrapped ones
 * last, as of when the gifts were first shown: a gift changed on the page stays where it is (keptOrder). `shown` is the gifts to list when the page is narrowed down; the totals always count them all. `children` goes after the gifts (Your shopping's ideas), and
 * `actions` before the budget button. With `more`, those actions and the budget's are in one "More for <name>"
 * menu instead (Your shopping, where a card per person with three buttons each made the page a wall of them).
 */
export function GiftsFor({
  person,
  gifts,
  shown = gifts,
  budget,
  run,
  onBudget,
  empty,
  children,
  actions,
  more,
}: {
  person: Person;
  gifts: ShoppingGift[];
  shown?: ShoppingGift[];
  budget: number | null;
  run: GiftRun;
  onBudget: (budgets: Budget[]) => void;
  empty: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
  more?: MoreItem[];
}) {
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const order = useRef<string[]>([]);
  order.current = keptOrder(order.current, gifts);
  const place = new Map(order.current.map((id, i) => [id, i]));
  const total = gifts.reduce((n, g) => n + shareOn(g, person.id), 0);
  const got = gifts.filter((g) => g.status === "bought").length;
  const wrapped = gifts.filter(isWrapped).length;
  const allWrapped = gifts.length > 0 && wrapped === gifts.length;

  const saveBudget = async (text: string) => {
    const cents = parsePrice(text);
    if (cents === undefined) return toast("That doesn't look like a budget. Try a number of dollars, like 100.");
    try {
      onBudget(await api<Budget[]>("PUT", `/api/budgets/${person.id}`, { cents }));
      setEditing(false);
    } catch (e) {
      toast(errorText(e));
    }
  };

  return (
    <div className="giftsfor">
      {(gifts.length > 0 || budget != null) && (
        <div className="giftsum">
          <div className="sumline">
            <span>{budget != null ? "Spent" : "Altogether"}</span>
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
          {budget != null && total > budget && <span className="removed">{money(total - budget)} over your budget</span>}
          {allWrapped && <span className="allwrapped">Everything for {person.name} is wrapped.</span>}
          {gifts.length > 0 && !allWrapped && <span className="hint">Got {got} of {gifts.length}</span>}
          {wrapped > 0 && !allWrapped && <span className="hint">{wrapped} wrapped</span>}
        </div>
      )}
      {gifts.length === 0 && <p className="hint">{empty}</p>}
      {[...shown].sort((a, b) => place.get(a.claimId)! - place.get(b.claimId)!).map((g) => (
        <GiftRow
          key={g.claimId}
          gift={g}
          run={run}
          personId={person.id}
          lastWrapped={lastWrappedText(gifts, g, person.name)}
        />
      ))}
      {children}
      {editing ? (
        <BudgetForm initial={dollars(budget)} onSave={saveBudget} onCancel={() => setEditing(false)} />
      ) : more ? (
        <div className="actions person-actions no-print">
          <MoreMenu label={`More for ${person.name}`} items={[...more, { label: budget == null ? "Set a budget" : "Change budget", icon: "bag", onClick: () => setEditing(true) }]} />
        </div>
      ) : (
        <div className="actions person-actions no-print">
          {actions}
          <button className="btn ghost small" onClick={() => setEditing(true)}>
            {budget == null ? "Set a budget" : "Change budget"}
          </button>
        </div>
      )}
    </div>
  );
}

export function BudgetForm({ initial, onSave, onCancel }: { initial: string; onSave: (v: string) => void; onCancel: () => void }) {
  const [value, setValue] = useState(initial);
  return (
    <form
      className="row wrapok person-actions"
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
