import { useEffect, useState } from "react";
import { type AddedCard, CARD_FROM_MAX, CARD_NOTE_MAX, CARD_TITLE_MAX, type Card, type CardInside, type CardKind, type CardOpened, type CardsView, USES_MAX } from "../../../shared/cards.ts";
import { CODE_MAX, LINK_MAX } from "../../../shared/openings.ts";
import type { Person } from "../../../shared/types.ts";
import { api, errorText } from "../api.ts";
import { type NewPhoto, PhotosField } from "../CardPhotos.tsx";
import { withHttps } from "../cardText.ts";
import { InputShape, PeopleShape } from "../sheetSkeletons.tsx";
import { PeoplePicker, PriceInput, Sheet, dollars, filledIn, joinNames, parsePrice, still, useMe, useToast } from "../ui.tsx";

const KINDS: { value: CardKind; label: string }[] = [
  { value: "money", label: "Dollars" },
  { value: "uses", label: "Several uses" },
  { value: "once", label: "One use" },
];
const EMPTY: CardOpened = { inside: { code: "", link: "", note: "" }, photos: [] };

/**
 * Adds a gift card or voucher, for you or for someone you gave it to, or changes one you have (`card`) or one you added
 * for someone (`added`). What's inside one that's there is asked for first.
 */
export function CardFormSheet({ card, added, onView, onClose }: { card?: Card; added?: AddedCard; onView: (v: CardsView) => void; onClose: () => void }) {
  const old = card ?? added;
  const title = added ? `For ${joinNames(added.for)}` : card ? "Change it or share it" : "Add a gift card or voucher";
  const [opened, setOpened] = useState<CardOpened | null>(old ? null : EMPTY);
  const [people, setPeople] = useState<Person[] | null>(added ? [] : null);
  const [error, setError] = useState("");
  /** Why there's nobody to pick, said where they'd be: the rest of the form works without them. */
  const [noPeople, setNoPeople] = useState("");
  useEffect(() => {
    if (old) api<CardOpened>("POST", `/api/cards/${old.id}/inside`).then(setOpened, (e) => setError(errorText(e)));
    if (!added) api<Person[]>("GET", "/api/people").then((all) => setPeople(all.filter((p) => !p.kept)), (e) => setNoPeople(errorText(e)));
  }, []);
  if (error)
    return (
      <Sheet title={title} onClose={onClose}>
        <p className="error">{error}</p>
      </Sheet>
    );
  return <CardForm {...{ title, card, added, opened, people, noPeople, onView, onClose }} />;
}

/** `opened` and `people` are null while they load: what's inside, and who it could be for, are gray until then. */
function CardForm({ title: heading, card, added, opened, people: known, noPeople, onView, onClose }: { title: string; card?: Card; added?: AddedCard; opened: CardOpened | null; people: Person[] | null; noPeople: string; onView: (v: CardsView) => void; onClose: () => void }) {
  const me = useMe();
  const toast = useToast();
  const { inside, photos } = opened ?? EMPTY;
  const people = known ?? [];
  const old = card ?? added;
  const [title, setTitle] = useState(old?.title ?? "");
  const [kind, setKind] = useState<CardKind>(card?.kind ?? "money");
  const [amount, setAmount] = useState(card?.kind === "money" ? dollars(card.left) : "");
  const [count, setCount] = useState(card?.kind === "uses" ? String(card.left) : "");
  const [how, setHow] = useState(inside);
  const [kept, setKept] = useState(photos);
  const [taken, setTaken] = useState<NewPhoto[]>([]);
  // What's inside goes into its fields once, when it arrives. They can't be typed in before that.
  const [filled, setFilled] = useState(!!opened);
  if (opened && !filled) {
    setFilled(true);
    setHow(inside);
    setKept(photos);
  }
  const [adding, setAdding] = useState(false);
  const [useBy, setUseBy] = useState(old?.useBy ?? "");
  const [from, setFrom] = useState(card?.from ?? "");
  const had = card ? [me.id, ...card.others.map((p) => p.id)] : [];
  const [forIds, setForIds] = useState<string[]>(card ? had : [me.id]);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const mine = forIds.includes(me.id);
  const everyone: (Person & { locked?: boolean })[] = [{ ...me, name: "Me" }, ...people, ...(card?.others ?? []).filter((o) => !people.some((p) => p.id === o.id))].map((p) => ({ ...p, locked: had.includes(p.id) }));
  const others = everyone.filter((p) => p.id !== me.id && forIds.includes(p.id));
  const whose = [...(mine ? ["you"] : []), ...others.map((p) => p.name)];
  const names = whose.length < 2 ? (whose[0] ?? "nobody yet") : `${whose.slice(0, -1).join(", ")} and ${whose.at(-1)}`;

  const save = async () => {
    setError("");
    if (!filledIn(title, "card-title", "Say what it is first.", setError)) return;
    const left = kind === "once" ? 1 : kind === "money" ? parsePrice(amount) : /^\d{1,3}$/.test(count.trim()) ? Number(count) : undefined;
    if (!added && (left == null || (!left && !card))) return setError(kind === "money" ? "Say how much is left on it. Try 30 or 29.99." : `Say how many are left, up to ${USES_MAX}.`);
    if (!forIds.length && !added) return setError("Pick who it's for.");
    const now = { code: how.code.trim(), link: withHttps(how.link), note: how.note.trim() };
    const changed = (Object.keys(now) as (keyof CardInside)[]).some((k) => now[k] !== inside[k]);
    setSaving(true);
    try {
      // Only what was changed is sent, so what someone else used meanwhile isn't put back.
      const addPhotos = taken.map((p) => p.id);
      const body = !old
        ? { title, kind, left, useBy, from, inside: now, forIds, addPhotos }
        : {
            ...(title.trim() !== old.title ? { title } : {}),
            ...(useBy !== (old.useBy ?? "") ? { useBy } : {}),
            ...(changed ? { inside: now } : {}),
            ...(addPhotos.length ? { addPhotos } : {}),
            ...(kept.length < photos.length ? { dropPhotos: photos.filter((p) => !kept.includes(p)) } : {}),
            ...(card && from.trim() !== card.from ? { from } : {}),
            ...(card && (kind !== card.kind || (kind !== "once" && left !== card.left)) ? { kind, left } : {}),
            ...(card && forIds.length > had.length ? { addIds: forIds.filter((id) => !had.includes(id)) } : {}),
          };
      onView(await api<CardsView>(old ? "PATCH" : "POST", old ? `/api/cards/${old.id}` : "/api/cards", body));
      const told = others.filter((p) => !had.includes(p.id));
      toast(told.length ? `Saved. We emailed ${joinNames(told)}.` : "Saved");
      onClose();
    } catch (e) {
      setError(errorText(e));
      setSaving(false);
    }
  };

  return (
    <Sheet
      title={heading}
      onClose={onClose}
      action={
        <button className="btn primary" onClick={opened ? save : undefined} disabled={saving || adding}>
          Save
        </button>
      }
    >
      <div className="field">
        <label htmlFor="card-title">What is it?</label>
        <input id="card-title" value={title} maxLength={CARD_TITLE_MAX} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Baseball vouchers" />
      </div>
      {!added && (
        <>
          <div className="field">
            <span className="fieldlabel">What's on it?</span>
            <div className="seg" role="group" aria-label="What's on it?">
              {KINDS.map((k) => (
                <button key={k.value} type="button" className={kind === k.value ? "on" : ""} aria-pressed={kind === k.value} onClick={() => setKind(k.value)}>
                  {k.label}
                </button>
              ))}
            </div>
          </div>
          {kind === "money" && (
            <div className="field">
              <label htmlFor="card-amount">How much is left?</label>
              <PriceInput id="card-amount" value={amount} onChange={setAmount} placeholder="e.g. 50.00" />
            </div>
          )}
          {kind === "uses" && (
            <div className="field">
              <label htmlFor="card-count">How many are left?</label>
              <input id="card-count" inputMode="numeric" autoComplete="off" value={count} maxLength={3} onChange={(e) => setCount(e.target.value.replace(/\D/g, ""))} placeholder="e.g. 10" />
            </div>
          )}
        </>
      )}
      {!opened && (
        <span className="sr-only" role="status">
          Loading what's inside
        </span>
      )}
      <div {...(opened ? {} : still)}>
        <PhotosField cardId={old?.id} kept={kept} added={taken} onKept={setKept} onAdded={setTaken} onBusy={setAdding} />
      </div>
      <div className="field">
        <label htmlFor="card-link">Website to use it (optional)</label>
        {opened ? <input id="card-link" inputMode="url" value={how.link} maxLength={LINK_MAX} onChange={(e) => setHow({ ...how, link: e.target.value })} placeholder="e.g. https://ballpark.example/vouchers" autoCapitalize="off" autoCorrect="off" autoComplete="off" spellCheck={false} /> : <InputShape n={26} />}
      </div>
      <div className="field">
        <label htmlFor="card-code">Code (optional)</label>
        {opened ? <input id="card-code" value={how.code} maxLength={CODE_MAX} onChange={(e) => setHow({ ...how, code: e.target.value })} placeholder="e.g. GRDN 4471 0926 8813" autoCapitalize="off" autoCorrect="off" autoComplete="off" spellCheck={false} /> : <InputShape n={18} />}
      </div>
      <div className="field">
        <label htmlFor="card-note">How to use it (optional)</label>
        {opened ? <textarea id="card-note" value={how.note} maxLength={CARD_NOTE_MAX} onChange={(e) => setHow({ ...how, note: e.target.value })} placeholder="e.g. Trade one for a ticket at the ticket window. The book is in the desk drawer." /> : <InputShape n={40} tall />}
      </div>
      <div className="field">
        <label htmlFor="card-useby">Last day to use it (optional)</label>
        <input id="card-useby" type="date" value={useBy} onChange={(e) => setUseBy(e.target.value)} />
      </div>
      {mine && !added && (
        <div className="field">
          <label htmlFor="card-from">Who gave it to you? (optional)</label>
          <input id="card-from" value={from} maxLength={CARD_FROM_MAX} onChange={(e) => setFrom(e.target.value)} placeholder="e.g. Aunt Jo" />
        </div>
      )}
      {!added && (!known || people.length > 0) && (
        <div className="field">
          <span className="fieldlabel">{card ? "Who has it?" : "Who is it for?"}</span>
          {picking && noPeople ? (
            <p className="error">{noPeople}</p>
          ) : picking && !known ? (
            <PeopleShape />
          ) : picking ? (
            <PeoplePicker label={card ? "Who has it?" : "Who is it for?"} people={everyone} chosen={forIds} onToggle={(id, on) => setForIds(on ? [...forIds, id] : forIds.filter((x) => x !== id))} />
          ) : (
            <div className="row wrapok">
              <span>{names === "you" ? "Only you" : names[0].toUpperCase() + names.slice(1)}</span>
              <button type="button" className="btn small" onClick={() => setPicking(true)}>
                {card ? "Share it" : "Add someone"}
              </button>
            </div>
          )}
          {others.some((p) => !had.includes(p.id)) && (
            <span className="hint">
              {joinNames(others.filter((p) => !had.includes(p.id)))} will get an email and can see it right away.
              {!mine && ` To keep it a surprise, use "Send something to open" on their list instead.`}
            </span>
          )}
        </div>
      )}
      {error && <p className="error">{error}</p>}
    </Sheet>
  );
}
