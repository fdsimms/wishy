import { useState } from "react";
import { stageFor, type How, type ShoppingGift } from "../../../shared/types.ts";
import { recipientsOf } from "../../../shared/shares.ts";
import type { GiftRun } from "../GiftRow.tsx";
import { SeenBySelect } from "./GiftSheets.tsx";
import { ForField, pickBody, pickOf, pickProblem, useOccasions, type ForPick } from "./ForSheet.tsx";
import { TaxHelper } from "../TaxHelper.tsx";
import { GiftProgress, HOW_OPTIONS, Icon, PriceInput, Sheet, dollars, filledIn, joinNames, money, parsePrice, stepBody, stepOf, trackingUrl, useMe, type GiftStep } from "../ui.tsx";

/**
 * Everything about a gift you're giving, in one place: how you're getting it, where it is, what you paid
 * and its tracking number, and for a gift that isn't on the list, its name, price, note and who can see it.
 * Opened from "Details" on the gift's row, on someone's list or on Your shopping. Saving sends it all at once.
 */
export function GiftSheet({ gift: g, run, onClose }: { gift: ShoppingGift; run: GiftRun; onClose: () => void }) {
  const me = useMe();
  // On a gift being split, each person says what they put in, and the total is what they all said (server/src/settle.ts).
  const mine = g.putIn?.find((p) => p.person.id === me.id);
  const others = g.putIn?.filter((p) => p.person.id !== me.id) ?? [];
  const [how, setHow] = useState<How>(g.how);
  const [step, setStep] = useState<GiftStep>(stepOf(g.status, g.stage, g.how));
  const [paid, setPaid] = useState(dollars(g.putIn ? (mine?.cents ?? null) : g.paidCents));
  const [tracking, setTracking] = useState(g.tracking);
  const [title, setTitle] = useState(g.title);
  const [price, setPrice] = useState(dollars(g.listPriceCents));
  const [note, setNote] = useState(g.note);
  const [onlyMe, setOnlyMe] = useState(g.private);
  // What it's for only changes while its person can't see it yet, which is every gift still to give.
  const { choices } = useOccasions(g.listId);
  const [changedPick, setPick] = useState<ForPick | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const splitting = g.with.length > 0;
  const only = `Only you${splitting ? " and the people splitting it with you" : ""} can see this.`;
  const bought = step !== "none";

  const save = async () => {
    if (g.offList && !filledIn(title, "gift-title", "Say what you got first.", setError)) return;
    const paidCents = parsePrice(paid);
    const priceCents = parsePrice(price);
    if (paidCents === undefined || (g.offList && priceCents === undefined)) return setError("That doesn't look like a price. Try 30 or 29.99.");
    if (changedPick && pickProblem(changedPick)) return setError(pickProblem(changedPick));
    setSaving(true);
    setError("");
    const body = {
      ...(changedPick ? pickBody(changedPick) : {}),
      how,
      ...stepBody(step),
      // What was paid and tracking only mean something once it's bought (and tracking, ordered online); the server clears them otherwise.
      ...(bought ? (g.putIn ? { putInCents: paidCents } : { paidCents }) : {}),
      ...(bought && how === "online" ? { tracking } : {}),
      ...(g.offList ? { title, priceCents, note, private: onlyMe } : {}),
    };
    if (await run("PATCH", `/api/claims/${g.claimId}`, body, "Saved.")) onClose();
    setSaving(false);
  };

  const leave = async () => {
    if (await run("POST", `/api/claims/${g.claimId}/leave`, undefined, g.offList && !splitting ? "Removed" : "It's available again.")) onClose();
  };

  return (
    <Sheet
      title={g.offList ? "Your gift" : g.title}
      onClose={onClose}
      action={
        <button className="btn primary" onClick={save} disabled={saving}>
          Save
        </button>
      }
    >
      {splitting && <p className="hint">You're splitting it with {joinNames(g.with)}. They see what you change here.</p>}
      {g.offList && (
        <>
          <div className="field">
            <label htmlFor="gift-title">What is it?</label>
            <input id="gift-title" value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="gift-price">Price (optional)</label>
            <PriceInput id="gift-price" value={price} onChange={setPrice} placeholder="e.g. 30.00" />
            <span className="hint">{only}</span>
          </div>
          <div className="field">
            <label htmlFor="gift-note">{onlyMe ? "Note (optional)" : "Note for the others (optional)"}</label>
            <input id="gift-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Already wrapped" />
          </div>
          <SeenBySelect id="gift-seen" recipients={recipientsOf(g)} splitting={splitting} onlyMe={onlyMe} onChange={setOnlyMe} />
        </>
      )}
      {choices && <ForField id={`gift-for-${g.claimId}`} name={g.for.name} choices={choices} pick={changedPick ?? pickOf(choices, g)} onChange={setPick} />}
      <div className="field">
        <label htmlFor="gift-how">How are you getting it?</label>
        <select
          id="gift-how"
          value={how}
          onChange={(e) => {
            const next = e.target.value as How;
            setHow(next);
            // The new way's matching step, as the server would move it.
            if (step !== "none") setStep(stageFor(next, step));
          }}
        >
          {HOW_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <span className="fieldlabel">Where is it?</span>
        <GiftProgress title={title} status={bought ? "bought" : "getting"} stage={bought ? (step as Exclude<GiftStep, "none">) : null} how={how} onPick={(s) => setStep(s)} />
      </div>
      {bought && (
        <div className="field">
          <label htmlFor="gift-paid">{g.putIn ? "What you put in (optional)" : "What you paid (optional)"}</label>
          <PriceInput id="gift-paid" value={paid} onChange={setPaid} placeholder="e.g. 29.99" />
          {others.map((p) => (
            <span key={p.person.id} className="hint">
              {p.cents == null ? `${p.person.name} hasn't said yet.` : `${p.person.name} put in ${money(p.cents) || "$0"}.`}
            </span>
          ))}
          <span className="hint">
            Include tax and shipping. {g.putIn ? "Your shopping shows who owes whom. " : ""}
            {only}
          </span>
          <TaxHelper paid={paid} onUse={setPaid} />
        </div>
      )}
      {bought && how === "online" && (
        <div className="field">
          <label htmlFor="gift-tracking">Tracking number or link (optional)</label>
          <input id="gift-tracking" value={tracking} onChange={(e) => setTracking(e.target.value)} placeholder="e.g. 1Z999AA10123456784" autoCapitalize="off" autoCorrect="off" spellCheck={false} />
          <span className="hint">Copy it from your shipping email. {only}</span>
          {g.tracking && (
            <a className="btn ghost small start" href={trackingUrl(g.tracking)} target="_blank" rel="noopener noreferrer">
              Track package <Icon name="arrow-up-right" size={14} />
            </a>
          )}
        </div>
      )}
      {error && <p className="error">{error}</p>}
      <button className="btn ghost danger start" onClick={leave}>
        {splitting ? "Stop splitting it" : g.offList ? "Remove this gift" : "I'm not getting it"}
      </button>
    </Sheet>
  );
}
