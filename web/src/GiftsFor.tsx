import { useRef, useState, type ReactNode } from "react";
import type { Budget, Person, ShoppingGift } from "../../shared/types.ts";
import { shareOn } from "../../shared/shares.ts";
import { api, errorText } from "./api.ts";
import { GiftRow } from "./GiftRow.tsx";
import type { GiftRun } from "./giftSteps.ts";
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
 * What you're giving one person: each gift (GiftRow), and what you can do for them. The same on their list (its
 * Your gifts tab) and on Shopping, where it's one per person. The gifts not bought yet come first and wrapped
 * ones last, as of when the gifts were first shown: a gift changed on the page stays where it is (keptOrder).
 * `shown` is the gifts to list when the page is narrowed down. `children` goes after the gifts (Shopping's
 * ideas). `summary` says what it comes to against your budget (Shopping says that under their name instead),
 * and `actions` go before the budget button, or in one "More for <name>" menu with it (`more`).
 */
export function GiftsFor({
  person,
  gifts,
  shown = gifts,
  budget,
  run,
  onBudget,
  onWish,
  empty,
  summary,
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
  onWish?: (itemId: string) => void;
  empty: ReactNode;
  summary?: boolean;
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
      {summary && (gifts.length > 0 || budget != null) && (
        <div className="giftsum">
          <div className="sumline">
            <span>{leftToDo(gifts)}</span>
            <span>{budget != null ? `${money(total) || "$0"} of ${money(budget)}` : money(total)}</span>
          </div>
          {budget != null && (
            <div className={`bar ${total > budget ? "over" : ""}`} role="img" aria-label={`${money(total) || "$0"} of a ${money(budget)} budget`}>
              <i style={{ width: `${Math.min(100, (total / budget) * 100)}%` }} />
            </div>
          )}
          {budget != null && total > budget && <span className="removed">{money(total - budget)} over your budget</span>}
        </div>
      )}
      {gifts.length === 0 && empty && <p className="hint nogifts">{empty}</p>}
      <div className="items">
        {[...shown].sort((a, b) => place.get(a.claimId)! - place.get(b.claimId)!).map((g) => (
          <GiftRow key={g.claimId} gift={g} run={run} personId={person.id} lastWrapped={lastWrappedText(gifts, g, person.name)} onWish={onWish} />
        ))}
        {children}
      </div>
      {editing ? (
        <BudgetForm initial={dollars(budget)} onSave={saveBudget} onCancel={() => setEditing(false)} />
      ) : more ? (
        <div className="actions person-actions no-print">
          <MoreMenu label={`More for ${person.name}`} items={[...more, { label: budget == null ? "Set a budget" : "Change budget", icon: "bag", onClick: () => setEditing(true) }]} />
        </div>
      ) : (
        <div className="actions person-actions no-print">
          {actions}
          <button className="btn small" onClick={() => setEditing(true)}>
            {budget == null ? "Set a budget" : "Change budget"}
          </button>
        </div>
      )}
    </div>
  );
}

/** What's left to do for someone, in a few words: "1 left to buy", "Everything's bought", "Everything's wrapped". */
export function leftToDo(gifts: ShoppingGift[]): string {
  const toBuy = gifts.filter((g) => g.status === "getting").length;
  if (!gifts.length) return "Nothing picked yet";
  if (toBuy) return `${toBuy} left to buy`;
  return gifts.every(isWrapped) ? "Everything's wrapped" : "Everything's bought";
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
