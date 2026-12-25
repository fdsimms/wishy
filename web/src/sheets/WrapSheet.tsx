import { useEffect, useState } from "react";
import { AMOUNT_MAX, CODE_MAX, INSIDE_NOTE_MAX, LINK_MAX, WHAT_MAX, cleanAmount, insideTitle, type Inside, type OpeningKind } from "../../../shared/openings.ts";
import { USES_MAX } from "../../../shared/cards.ts";
import type { OccasionChoice, ShoppingGift } from "../../../shared/types.ts";
import { api, errorText } from "../api.ts";
import type { GiftRun } from "../giftSteps.ts";
import { withHttps } from "../cardText.ts";
import { dayFromNow, longDate } from "../occasionDates.ts";
import { InputShape, ForShape } from "../sheetSkeletons.tsx";
import { Loading } from "../skeletons.tsx";
import { Sheet, Words, filledIn, money, still } from "../ui.tsx";
import { ForField, pickBody, pickOf, pickProblem, startPick, useOccasions, type ForPick } from "./ForSheet.tsx";

const KINDS: { value: OpeningKind; label: string }[] = [
  { value: "card", label: "Gift card" },
  { value: "link", label: "Link" },
  { value: "note", label: "Just a note" },
];
const EMPTY: Inside = { kind: "card", what: "", amount: "", code: "", link: "", note: "" };

/** "Mom can open it on December 25", or how that went once the day has come. */
export const openedText = (g: ShoppingGift, name: string) =>
  g.opening?.openedOn ? `${name} opened it on ${longDate(g.opening.openedOn)}` : g.revealOn && g.revealOn > dayFromNow() ? `${name} can open it on ${longDate(g.revealOn)}` : `${name} hasn't opened it yet`;

/**
 * Wrapping something for its person to open in Wishy: a gift card's code, a link or a note. `gift` is one you're already
 * giving, to put it in, or to change what you put in it (`gift.opening`). A code or a link is shown once more before it's
 * wrapped, since Wishy can't check either and they won't be there to say it doesn't work until the day.
 */
export function WrapSheet({ listId, name, occasions, gift, run, onClose }: { listId: string; name: string; occasions?: OccasionChoice[]; gift?: ShoppingGift; run: GiftRun; onClose: () => void }) {
  const changing = !!gift?.opening;
  const { choices, error: failed } = useOccasions(listId, occasions);
  const [start, setStart] = useState<Inside | null>(changing ? null : { ...EMPTY, ...(gift ? { what: gift.title.slice(0, WHAT_MAX), amount: money(gift.listPriceCents) } : {}) });
  const [error, setError] = useState("");
  useEffect(() => {
    if (changing)
      api<{ inside: Inside | null }>("POST", `/api/claims/${gift.claimId}/inside`).then(
        (r) => {
          setStart(r.inside ?? EMPTY);
          if (!r.inside) setError("Wishy can't read what was inside. Fill it in again.");
        },
        (e) => setError(errorText(e)),
      );
  }, []);
  const title = changing ? "Change what's inside" : `Something for ${name} to open`;
  if (failed || (!start && error))
    return (
      <Sheet title={title} onClose={onClose}>
        <p className="error">{error || failed}</p>
      </Sheet>
    );
  return <WrapForm title={title} start={start} choices={choices} firstError={error} {...{ listId, name, gift, run, onClose }} />;
}

/** What's inside, before it's known what kind of thing it is. */
const InsideShape = () => (
  <Loading label="Loading what's inside" className="sheetform">
    <div className="field" {...still}>
      <span className="fieldlabel">What is it?</span>
      <div className="seg">
        {KINDS.map((k) => (
          <button key={k.value} type="button">
            {k.label}
          </button>
        ))}
      </div>
    </div>
    {[5, 8, 4, 12].map((n) => (
      <div key={n} className="field">
        <span className="fieldlabel">
          <Words n={n} />
        </span>
        <InputShape n={n * 2} />
      </div>
    ))}
    <div className="field">
      <span className="fieldlabel">Note (optional)</span>
      <InputShape n={24} tall />
    </div>
  </Loading>
);

/** `start` is null while what's inside loads, and `choices` while the list's occasions do. */
function WrapForm({ title, start, choices, firstError, listId, name, gift, run, onClose }: { title: string; start: Inside | null; choices: OccasionChoice[] | null; firstError: string; listId: string; name: string; gift?: ShoppingGift; run: GiftRun; onClose: () => void }) {
  const changing = !!gift?.opening;
  const [form, setForm] = useState(start ?? EMPTY);
  const [uses, setUses] = useState(start?.uses ? String(start.uses) : "");
  const [picked, setPick] = useState<ForPick | null>(null);
  const pick = picked ?? (gift ? pickOf(choices ?? [], gift) : startPick(choices ?? []));
  const [checking, setChecking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(firstError);
  // What's inside goes into its fields once, when it arrives.
  const [filled, setFilled] = useState(!!start);
  if (start && !filled) {
    setFilled(true);
    setForm(start);
    setUses(start.uses ? String(start.uses) : "");
    setError(firstError);
  }
  const { kind } = form;
  const set = (change: Partial<Inside>) => setForm({ ...form, ...change });
  const whatLabel = { card: "Store", link: "What it is", note: "What you're giving" }[kind];
  const day = pick.occasion === "date" ? pick.on : (choices?.find((c) => c.key === pick.occasion)?.date ?? "");

  const save = async () => {
    setSaving(true);
    const body = { ...form, link: withHttps(form.link), uses: uses ? Number(uses) : undefined, ...(changing ? {} : pickBody(pick)) };
    const done = changing ? "Changed." : `Wrapped. ${name} can open it ${day === dayFromNow() ? "today" : `on ${longDate(day)}`}.`;
    const ok = gift ? await run("PUT", `/api/claims/${gift.claimId}/inside`, body, done) : await run("POST", `/api/lists/${listId}/wrapped`, body, done);
    if (ok) onClose();
    else setSaving(false);
  };
  const next = () => {
    setError("");
    if (!filledIn(form.what, "wrap-what", { card: "Say which store it's for first.", link: "Say what it is first.", note: "Say what you're giving first." }[kind], setError)) return;
    if (kind === "card" && !filledIn(form.code, "wrap-code", "Put in the code first.", setError)) return;
    if (kind === "link" && !filledIn(form.link, "wrap-link", "Paste the link first.", setError)) return;
    if (kind !== "note" && form.link.trim() && !/^https?:\/\/\S+\.\S+$/i.test(withHttps(form.link))) return setError("That isn't a link. It should start with https://");
    if (!changing && !choices) return;
    if (!changing && pickProblem(pick, true)) return setError(pickProblem(pick, true));
    if (kind === "note") return void save();
    setChecking(true);
  };

  if (checking)
    return (
      <Sheet
        key="check"
        title={kind === "card" ? "Is this code right?" : "Is this link right?"}
        onClose={onClose}
        action={
          <>
            <button className="btn primary" onClick={save} disabled={saving}>
              {changing ? "Save" : "Wrap it"}
            </button>
            <button className="btn ghost" onClick={() => setChecking(false)} disabled={saving}>
              Go back and change it
            </button>
          </>
        }
      >
        <p className="lede">{insideTitle({ ...form, what: form.what.trim(), amount: cleanAmount(form.amount.trim()) })}</p>
        <p className={kind === "card" ? "checkcode" : "checkcode link"}>{kind === "card" ? form.code.trim() : withHttps(form.link)}</p>
        <p>Wishy can't check that it works, so please read it once more.</p>
      </Sheet>
    );

  const seen = { card: "code", link: "link", note: "note" }[kind];
  return (
    <Sheet
      key="form"
      title={title}
      onClose={onClose}
      action={
        <button className="btn primary" onClick={start ? next : undefined} disabled={saving}>
          {kind !== "note" ? "Next" : changing ? "Save" : "Wrap it"}
        </button>
      }
    >
      <p className="lede">Send a gift card, a link or a promise. It stays wrapped until {name} opens it in Wishy.</p>
      {!start && <InsideShape />}
      {start && <>
      <div className="field">
        <span className="fieldlabel">What is it?</span>
        <div className="seg" role="group" aria-label="What is it?">
          {KINDS.map((k) => (
            <button key={k.value} type="button" className={kind === k.value ? "on" : ""} aria-pressed={kind === k.value} onClick={() => set({ kind: k.value })}>
              {k.label}
            </button>
          ))}
        </div>
      </div>
      <div className="field">
        <label htmlFor="wrap-what">{whatLabel}</label>
        <input id="wrap-what" value={form.what} maxLength={WHAT_MAX} onChange={(e) => set({ what: e.target.value })} placeholder={{ card: "e.g. Garden Barn", link: "e.g. An audiobook", note: "e.g. A weekend of babysitting" }[kind]} />
      </div>
      {kind === "card" && (
        <>
          <div className="field">
            <label htmlFor="wrap-amount">Amount (optional)</label>
            <input id="wrap-amount" value={form.amount} maxLength={AMOUNT_MAX} onChange={(e) => set({ amount: e.target.value })} placeholder="e.g. $50" autoComplete="off" />
          </div>
          <div className="field">
            <label htmlFor="wrap-code">Code</label>
            <input id="wrap-code" value={form.code} maxLength={CODE_MAX} onChange={(e) => set({ code: e.target.value })} placeholder="e.g. GRDN 4471 0926 8813" autoCapitalize="off" autoCorrect="off" autoComplete="off" spellCheck={false} />
            <span className="hint">If the card has a PIN too, put it in the note.</span>
          </div>
        </>
      )}
      {kind !== "note" && (
        <div className="field">
          <label htmlFor="wrap-link">{kind === "card" ? "Website to use it (optional)" : "Link"}</label>
          <input id="wrap-link" inputMode="url" value={form.link} maxLength={LINK_MAX} onChange={(e) => set({ link: e.target.value })} placeholder={kind === "card" ? "e.g. https://gardenbarn.example" : "e.g. https://audiobooks.example/gift/8813"} autoCapitalize="off" autoCorrect="off" autoComplete="off" spellCheck={false} />
        </div>
      )}
      {kind !== "card" && (
        <div className="field">
          <label htmlFor="wrap-uses">How many times can it be used? (optional)</label>
          <input id="wrap-uses" inputMode="numeric" autoComplete="off" value={uses} maxLength={String(USES_MAX).length} onChange={(e) => setUses(e.target.value.replace(/\D/g, ""))} placeholder="e.g. 10 for a book of 10 vouchers" />
        </div>
      )}
      <div className="field">
        <label htmlFor="wrap-note">Note (optional)</label>
        <textarea id="wrap-note" value={form.note} maxLength={INSIDE_NOTE_MAX} onChange={(e) => set({ note: e.target.value })} placeholder="e.g. For your garden. Love, Sam" />
      </div>
      </>}
      {!changing && (choices ? <ForField id="wrap-for" name={name} choices={choices} pick={pick} onChange={setPick} theDay /> : <ForShape />)}
      <p className="hint">
        Only {name} gets what's inside. Others giving to {name} see what it is, but never the {seen}.
      </p>
      {error && <p className="error">{error}</p>}
    </Sheet>
  );
}
