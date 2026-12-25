import { useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { recipientsOf } from "../../../shared/shares.ts";
import type { How, ShoppingGift } from "../../../shared/types.ts";
import { NEXT_LABEL, STEP_SAYS, useGiftSteps, type GiftRun } from "../giftSteps.ts";
import { longDate } from "../occasionDates.ts";
import { GiftArt, wrapOf } from "../papers.tsx";
import { TaxHelper } from "../TaxHelper.tsx";
import { ForShape } from "../sheetSkeletons.tsx";
import { GiftProgress, HOW_OPTIONS, Icon, PriceInput, Sheet, dollars, filledIn, joinNames, money, parsePrice, stepOf, trackingUrl, useMe } from "../ui.tsx";
import { iconFor } from "../wishIcon.tsx";
import { ForField, pickBody, pickOf, pickProblem, useOccasions, type ForPick } from "./ForSheet.tsx";
import { SeenBySelect } from "./GiftSheets.tsx";
import { WrapSheet, openedText } from "./WrapSheet.tsx";

/** What a gift says it's for: "Christmas", or the day its person finds out. */
const forValue = (g: ShoppingGift) => g.forName || (g.revealOn ? `They see it ${longDate(g.revealOn)}` : "Not set");

/**
 * A gift you're giving, opened: its picture, where it is, and each thing you've said about it on a row that opens
 * in place to change it. Every change is saved as it's made. The button at the bottom is its next step.
 * `onWish` opens the wish it came from; without it, the row links to it (Shopping).
 */
export function GiftSheet({ gift: g, run, lastWrapped, onWish, inWish, onClose }: { gift: ShoppingGift; run: GiftRun; lastWrapped?: string; onWish?: (itemId: string) => void; inWish?: boolean; onClose: () => void }) {
  const me = useMe();
  const { next, to, fresh } = useGiftSteps(g, run, lastWrapped);
  /** The row that's open, one at a time. */
  const [editing, setEditing] = useState("");
  const [leaving, setLeaving] = useState(false);
  /** Something to open in Wishy is being put in it, or changed. */
  const [wrapping, setWrapping] = useState(false);
  const splitting = g.with.length > 0;
  const bought = g.status === "bought";
  const people = recipientsOf(g);
  const save = async (body: object) => {
    if (await run("PATCH", `/api/claims/${g.claimId}`, body, "Saved.")) setEditing("");
  };
  const leave = async () => {
    if (await run("POST", `/api/claims/${g.claimId}/leave`, undefined, g.offList && !splitting ? "Removed" : "It's available again.")) onClose();
  };
  const leaveLabel = splitting ? "Stop splitting it" : g.offList ? "Remove this gift" : "I'm not getting it";
  const row = (id: string, label: string, value: ReactNode, form: ReactNode, secret = false) => (
    <div className="detailrow">
      <button aria-expanded={editing === id} onClick={() => setEditing(editing === id ? "" : id)}>
        <span className="k">{label}</span>
        <span className={secret ? "v gift-private" : "v"}>{value}</span>
        <Icon name={editing === id ? "chevron-down" : "chevron-right"} className="chev" size={18} />
      </button>
      {editing === id && <div className="open">{form}</div>}
    </div>
  );

  const linkRow = (label: string) => (
    <button className="linkrow" onClick={() => setWrapping(true)}>
      <span className="linkrow-t">{label}</span>
      <Icon name="chevron-right" className="chev" size={18} />
    </button>
  );

  return (
    <Sheet
      title={g.title}
      art={<GiftArt person={g.for} wrap={wrapOf(g)} icon={iconFor(g.title, g.category)} image={g.image} secret fresh={fresh} />}
      onClose={onClose}
      closeLabel="Close"
      action={
        leaving ? (
          <div className="inline-confirm">
            <span>{splitting ? "Stop splitting it?" : g.offList ? "Remove this gift?" : "Are you not getting it after all?"} {g.opening?.mine ? "What's inside is deleted." : "What you paid and its tracking are deleted."}</span>
            <div className="actions">
              <button className="btn small danger" onClick={leave}>
                {leaveLabel}
              </button>
              <button className="btn small" onClick={() => setLeaving(false)}>
                Keep it
              </button>
            </div>
          </div>
        ) : (
          <>
            {next ? (
              <button className="btn primary" onClick={() => to(next)}>
                {NEXT_LABEL[next]}
              </button>
            ) : (
              <button className="btn primary" onClick={onClose}>
                Done
              </button>
            )}
            <button className="btn ghost" onClick={() => (bought ? setLeaving(true) : leave())}>
              {leaveLabel}
            </button>
          </>
        )
      }
    >
      <div className="openhead">
        <h1 className="gift-private">{g.title}</h1>
        {splitting ? (
          <p className="lede">You're splitting it with {joinNames(g.with)}. They see what you change here.</p>
        ) : (
          <p className="lede">
            Only you can see what you paid. {joinNames(people)} can't see any of this{g.opening ? " until it's opened" : ""}.
          </p>
        )}
        {g.alsoFor && <p className="hint">It's for {joinNames(people)}.</p>}
        {g.removed && <p className="removed">{g.for.name} took this off their list</p>}
      </div>
      <div className="openstate">
        <b>{STEP_SAYS[stepOf(g.status, g.stage, g.how)]}</b>
        {g.opening ? <span>{openedText(g, g.for.name)}</span> : <GiftProgress title={g.title} status={g.status} stage={g.stage} how={g.how} onPick={to} />}
      </div>
      <div className="rows">
        {g.opening?.mine && linkRow("Change what's inside")}
        {g.canWrap && ["card", "ticket"].includes(iconFor(g.title, g.category)) && linkRow(`Send it for ${g.for.name} to open in Wishy`)}
        {row("for", "What it's for", forValue(g), <ForForm gift={g} onSave={save} />)}
        {!g.opening && row(
          "how",
          "How you're getting it",
          HOW_OPTIONS.find((o) => o.value === g.how)?.label,
          <div className="seg" role="group" aria-label="How you're getting it">
            {HOW_OPTIONS.map((o) => (
              <button key={o.value} type="button" className={g.how === o.value ? "on" : ""} aria-pressed={g.how === o.value} onClick={() => save({ how: o.value satisfies How })}>
                {o.label}
              </button>
            ))}
          </div>,
        )}
        {bought && row("paid", g.putIn ? "What you put in" : "What you paid", paidValue(g, me.id), <PaidForm gift={g} onSave={save} />)}
        {bought && !g.opening && g.how === "online" && g.tracking && (
          <a className="linkrow" href={trackingUrl(g.tracking)} target="_blank" rel="noopener noreferrer">
            <span className="linkrow-t">Track package</span>
            <Icon name="arrow-up-right" size={18} />
          </a>
        )}
        {bought && !g.opening && g.how === "online" && row("tracking", g.tracking ? "Tracking number" : "Tracking", g.tracking ? "Change" : "Add it", <TrackingForm gift={g} onSave={save} />)}
        {g.offList && (
          <>
            {row("title", "What it is", g.title, <TextForm id="gift-title" label="What it is" initial={g.title} required="Say what you got first." onSave={(title) => save({ title })} />, true)}
            {row("price", "Price", money(g.listPriceCents) || "Add it", <PriceForm initial={g.listPriceCents} onSave={(priceCents) => save({ priceCents })} />)}
            {row("note", g.private ? "Note" : "Note for the others", g.note || "Add one", <TextForm id="gift-note" label="Note (optional)" initial={g.note} placeholder="e.g. Already wrapped" onSave={(note) => save({ note })} />, true)}
            {row("seen", "Who can see it", g.private ? (splitting ? "You and whoever splits it" : "Only you") : `Everyone but ${joinNames(people)}`, <SeenBySelect id="gift-seen" recipients={people} splitting={splitting} onlyMe={g.private} onChange={(on) => save({ private: on })} />)}
          </>
        )}
        {g.itemId && !inWish && <WishLink gift={g} onWish={onWish} />}
      </div>
      {wrapping && createPortal(<WrapSheet listId={g.listId} name={g.for.name} gift={g} run={run} onClose={() => setWrapping(false)} />, document.body)}
    </Sheet>
  );
}

function WishLink({ gift: g, onWish }: { gift: ShoppingGift; onWish?: (itemId: string) => void }) {
  const inside = (
    <>
      <span className="linkrow-t">See it on {g.for.name}'s list</span>
      <Icon name="chevron-right" className="chev" size={18} />
    </>
  );
  return onWish ? (
    <button className="linkrow" onClick={() => onWish(g.itemId!)}>
      {inside}
    </button>
  ) : (
    <a className="linkrow" href={`#/list/${g.listId}/wish/${g.itemId}`}>
      {inside}
    </a>
  );
}

const paidValue = (g: ShoppingGift, meId: string) => {
  const cents = g.putIn ? g.putIn.find((p) => p.person.id === meId)?.cents : g.paidCents;
  return cents == null ? "Add it" : money(cents) || "$0";
};

const SaveButton = ({ onClick }: { onClick: () => void }) => (
  <button className="btn start" onClick={onClick}>
    Save
  </button>
);

/** What it's for only changes while its person can't see it yet, which is every gift still to give. */
function ForForm({ gift: g, onSave }: { gift: ShoppingGift; onSave: (body: object) => void }) {
  const { choices, error: failed } = useOccasions(g.listId);
  const [changed, setPick] = useState<ForPick | null>(null);
  const [error, setError] = useState("");
  if (!choices)
    return failed ? (
      <p className="error">{failed}</p>
    ) : (
      <>
        <ForShape label="" />
        <SaveButton onClick={() => {}} />
      </>
    );
  const pick = changed ?? pickOf(choices, g);
  return (
    <>
      <ForField id={`gift-for-${g.claimId}`} name={g.for.name} choices={choices} pick={pick} onChange={setPick} label="" theDay={!!g.opening} />
      {error && <p className="error">{error}</p>}
      <SaveButton onClick={() => (pickProblem(pick, !!g.opening) ? setError(pickProblem(pick, !!g.opening)) : onSave(pickBody(pick)))} />
    </>
  );
}

const NOT_A_PRICE = "That doesn't look like a price. Try 30 or 29.99.";

/** On a gift being split, each person says what they put in, and the total is what they all said (server/src/settle.ts). */
function PaidForm({ gift: g, onSave }: { gift: ShoppingGift; onSave: (body: object) => void }) {
  const me = useMe();
  const [paid, setPaid] = useState(dollars(g.putIn ? (g.putIn.find((p) => p.person.id === me.id)?.cents ?? null) : g.paidCents));
  const [error, setError] = useState("");
  const save = () => {
    const cents = parsePrice(paid);
    if (cents === undefined) return setError(NOT_A_PRICE);
    onSave(g.putIn ? { putInCents: cents } : { paidCents: cents });
  };
  return (
    <form
      className="field"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <PriceInput id="gift-paid" label={g.putIn ? "What you put in" : "What you paid"} value={paid} onChange={setPaid} placeholder="e.g. 29.99" autoFocus />
      {g.putIn
        ?.filter((p) => p.person.id !== me.id)
        .map((p) => (
          <span key={p.person.id} className="hint">
            {p.cents == null ? `${p.person.name} hasn't said yet.` : `${p.person.name} put in ${money(p.cents) || "$0"}.`}
          </span>
        ))}
      <span className="hint">Include tax and shipping.{g.putIn ? " Shopping shows who owes whom." : ""}</span>
      <TaxHelper paid={paid} onUse={setPaid} />
      {error && <p className="error">{error}</p>}
      <button className="btn start">Save</button>
    </form>
  );
}

function TrackingForm({ gift: g, onSave }: { gift: ShoppingGift; onSave: (body: object) => void }) {
  const [tracking, setTracking] = useState(g.tracking);
  return (
    <form
      className="field"
      onSubmit={(e) => {
        e.preventDefault();
        onSave({ tracking });
      }}
    >
      <label htmlFor="gift-tracking">Tracking number or link</label>
      <input id="gift-tracking" value={tracking} onChange={(e) => setTracking(e.target.value)} placeholder="e.g. 1Z999AA10123456784" autoCapitalize="off" autoCorrect="off" spellCheck={false} />
      <span className="hint">Copy it from your shipping email.</span>
      <button className="btn start">Save</button>
    </form>
  );
}

function TextForm({ id, label, initial, placeholder, required, onSave }: { id: string; label: string; initial: string; placeholder?: string; required?: string; onSave: (v: string) => void }) {
  const [value, setValue] = useState(initial);
  const [error, setError] = useState("");
  return (
    <form
      className="field"
      onSubmit={(e) => {
        e.preventDefault();
        if (!required || filledIn(value, id, required, setError)) onSave(value);
      }}
    >
      <label htmlFor={id}>{label}</label>
      <input id={id} value={value} onChange={(e) => setValue(e.target.value)} placeholder={placeholder} />
      {error && <p className="error">{error}</p>}
      <button className="btn start">Save</button>
    </form>
  );
}

function PriceForm({ initial, onSave }: { initial: number | null; onSave: (cents: number | null) => void }) {
  const [value, setValue] = useState(dollars(initial));
  const [error, setError] = useState("");
  return (
    <form
      className="field"
      onSubmit={(e) => {
        e.preventDefault();
        const cents = parsePrice(value);
        if (cents === undefined) return setError(NOT_A_PRICE);
        onSave(cents);
      }}
    >
      <label htmlFor="gift-price">Price (optional)</label>
      <PriceInput id="gift-price" value={value} onChange={setValue} placeholder="e.g. 30.00" />
      {error && <p className="error">{error}</p>}
      <button className="btn start">Save</button>
    </form>
  );
}
