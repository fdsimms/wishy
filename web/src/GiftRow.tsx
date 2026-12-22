import { forText } from "./occasionDates.ts";
import { useState, type ReactNode } from "react";
import { recipientsOf } from "../../shared/shares.ts";
import { STAGES, type ShoppingGift, type Stage } from "../../shared/types.ts";
import { GiftSheet } from "./sheets/GiftSheet.tsx";
import { Icon, confetti, joinNames, money, stepBody, stepLabel, stepOf } from "./ui.tsx";

/** Makes a change to a gift and answers true once it's saved (it shows its own error otherwise). */
export type GiftRun = (method: string, path: string, body?: unknown, done?: string) => Promise<boolean>;

/** What the button for a gift's next step says. */
const NEXT_LABEL: Record<Stage, string> = { ordered: "Mark as ordered", bought: "Mark as bought", making: "Mark as started", arrived: "Mark as arrived", made: "Mark as made", wrapped: "Mark as wrapped" };

/** The step after where a gift is now, or null once it's wrapped. */
export function nextStep(g: Pick<ShoppingGift, "status" | "stage" | "how">): Stage | null {
  const steps = STAGES[g.how];
  const now = stepOf(g.status, g.stage, g.how);
  return now === "none" ? steps[0] : (steps[steps.indexOf(now) + 1] ?? null);
}

/**
 * A gift's next step and its "Details" sheet: the buttons that move a gift along, on its row in "Your
 * gifts" and on the wish it came from. `children` are more buttons for the same row. `lastWrapped` is
 * what to say when wrapping this finishes everything for the person. `details={false}` leaves "Details"
 * off, for a row that opens the sheet itself when it's tapped (GiftRow, and a wish's row, whose sheet has it).
 */
export function GiftSteps({ gift: g, run, lastWrapped, details = true, children }: { gift: ShoppingGift; run: GiftRun; lastWrapped?: string; details?: boolean; children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const next = nextStep(g);
  const advance = (el: Element) => {
    if (!next) return;
    const r = el.getBoundingClientRect();
    const last = next === "wrapped" && !!lastWrapped;
    const done = last ? lastWrapped : `${NEXT_LABEL[next].replace("Mark as", "Marked as")}.`;
    run("PATCH", `/api/claims/${g.claimId}`, stepBody(next), done).then((ok) => {
      if (ok && last) confetti(innerWidth / 2, innerHeight / 3);
      else if (ok && (g.status === "getting" || next === "wrapped")) confetti(r.left + r.width / 2, r.top + r.height / 2);
    });
  };
  return (
    <div className="actions">
      {next && (
        // Tinted, like every button repeated on each row ("I'll get this" too): a filled one is for a page's one main action.
        <button className="btn small soft" onClick={(e) => advance(e.currentTarget)}>
          {NEXT_LABEL[next]}
        </button>
      )}
      {details && (
        <button className="btn ghost small" onClick={() => setOpen(true)}>
          Details
        </button>
      )}
      {children}
      {open && <GiftSheet gift={g} run={run} onClose={() => setOpen(false)} />}
    </div>
  );
}

/**
 * A gift you're giving, the same on someone's list ("Your gifts" tab) and on Your shopping: what it
 * is, where it is, and one button for the next step. Everything else about it (how you're getting it,
 * going back a step, what you paid, tracking, letting it go) is in its sheet, which a tap anywhere else
 * on the row opens, the same as a wish on someone's list (WishRow). The chevron by the price says so.
 *
 * `personId` is whose gifts it's shown among, so a gift for several people names the others.
 */
export function GiftRow({ gift: g, run, personId, lastWrapped }: { gift: ShoppingGift; run: GiftRun; personId: string; lastWrapped?: string }) {
  const [open, setOpen] = useState(false);
  const now = stepOf(g.status, g.stage, g.how);
  const wrapped = now === "wrapped";
  return (
    <div className={`giftrow${wrapped ? " isdone" : ""}`}>
      <button className="giftopen" onClick={() => setOpen(true)} aria-label={`Details for ${g.title}`} />
      <div className="gifthead">
        <h3 className="gift-private">{g.title}</h3>
        <span className="price">
          {g.myShareCents != null && money(g.myShareCents)}
          <Icon name="chevron-right" className="chev" size={16} />
        </span>
      </div>
      <span className={`step ${now === "none" ? "todo" : wrapped ? "ready" : "moving"}`}>
        {wrapped && <Icon name="check" size={14} />}
        {now === "none" ? (g.how === "made" ? "Not started yet" : "Not bought yet") : stepLabel(g.how, now)}
      </span>
      {g.with.length > 0 && <span className="fact">Splitting it with {joinNames(g.with)}</span>}
      {g.alsoFor && <span className="fact">Also for {joinNames(recipientsOf(g).filter((p) => p.id !== personId))}</span>}
      {g.private && <span className="fact">Only you{g.with.length ? " and the people splitting it" : ""} can see it</span>}
      {g.offList && <span className="fact">Not on the list</span>}
      {forText(g) && <span className="fact">{forText(g)}</span>}
      {g.paidCents != null && g.with.length > 0 && <span className="fact">Paid {money(g.paidCents)} altogether</span>}
      {g.removed && <span className="removed">{g.for.name} took this off their list</span>}
      <GiftSteps gift={g} run={run} lastWrapped={lastWrapped} details={false} />
      {open && <GiftSheet gift={g} run={run} onClose={() => setOpen(false)} />}
    </div>
  );
}
