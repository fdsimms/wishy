import { useEffect, useState } from "react";
import type { HomeView, How, ListView, Person } from "../../../shared/types.ts";
import { api, errorText, seenAnswer } from "../api.ts";
import { ForField, pickBody, pickProblem, startPick, type ForPick } from "./ForSheet.tsx";
import { HOW_OPTIONS, PeoplePicker, PriceInput, Sheet, filledIn, joinNames, parsePrice, useToast } from "../ui.tsx";

/** Who a gift not on the list is shown to: everyone else giving to the people it's for, or only its givers. */
export function SeenBySelect({ id, recipients, splitting, onlyMe, onChange }: { id: string; recipients: Person[]; splitting: boolean; onlyMe: boolean; onChange: (onlyMe: boolean) => void }) {
  const them = joinNames(recipients);
  return (
    <div className="field">
      <label htmlFor={id}>Who can see it?</label>
      <select id={id} value={onlyMe ? "me" : "everyone"} onChange={(e) => onChange(e.target.value === "me")}>
        <option value="everyone">Everyone but {them}</option>
        <option value="me">{splitting ? "Only me and the people splitting it" : "Only me"}</option>
      </select>
      {onlyMe && (
        <span className="hint">
          {recipients.length > 1 ? "Nobody else giving to them sees it." : `Nobody else giving to ${them} sees it. ${them} still sees it on the day their list shows them what they were given.`}
        </span>
      )}
    </div>
  );
}

/** A gift that isn't on the list, so the other gifters don't buy the same thing, or one kept to yourself. */
export function OffListSheet({ view, onSaved, onClose }: { view: ListView; onSaved: (v: ListView) => void; onClose: () => void }) {
  const toast = useToast();
  const [title, setTitle] = useState("");
  const [price, setPrice] = useState("");
  const [note, setNote] = useState("");
  const [how, setHow] = useState<How>("online");
  const [withIds, setWithIds] = useState<string[]>([]);
  const [onlyMe, setOnlyMe] = useState(false);
  // A gift can be for more than one person, like Mom and Dad, or the whole family. The others are picked from the
  // lists you can see, one per person.
  const [lists, setLists] = useState<HomeView["shared"]>(() => seenAnswer<HomeView>("/api/home")?.shared ?? []);
  const [alsoIds, setAlsoIds] = useState<string[]>([]);
  useEffect(() => {
    api<HomeView>("GET", "/api/home").then((h) => setLists(h.shared), () => {});
  }, []);
  const others = [...new Map(lists.filter((l) => l.owner.id !== view.owner.id).map((l) => [l.owner.id, l])).values()];
  const [pick, setPick] = useState<ForPick>(() => startPick(view.occasions));
  const also = others.filter((l) => alsoIds.includes(l.id));
  const recipients = [view.owner, ...also.map((l) => l.owner)];
  const isRecipient = (id: string) => recipients.some((p) => p.id === id);
  const splitters = withIds.filter((id) => !isRecipient(id));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const save = async () => {
    if (!filledIn(title, "off-title", "Say what you got first.", setError)) return;
    const priceCents = parsePrice(price);
    if (priceCents === undefined) return setError("That doesn't look like a price. Try 30 or 29.99.");
    if (pickProblem(pick)) return setError(pickProblem(pick));
    setSaving(true);
    setError("");
    try {
      onSaved(await api<ListView>("POST", `/api/lists/${view.id}/offlist`, { title, priceCents, note, how, withUserIds: splitters, alsoListIds: also.map((l) => l.id), private: onlyMe, ...pickBody(pick) }));
      toast(onlyMe ? `Added. Only you${splitters.length ? " and the people splitting it" : ""} can see it.` : "Added. Everyone else can see it now.");
      onClose();
    } catch (e) {
      setSaving(false);
      setError(errorText(e));
    }
  };

  return (
    <Sheet
      title="A gift not on the list"
      onClose={onClose}
      action={
        <button className="btn primary" onClick={save} disabled={saving}>
          Save
        </button>
      }
    >
      <p className="hint">{onlyMe ? `Only you${splitters.length ? " and the people splitting it with you" : ""} will see this.` : `Everyone but ${joinNames(recipients)} will see this.`}</p>
      <div className="field">
        <label htmlFor="off-title">What did you get?</label>
        <input id="off-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Cascadia board game" />
      </div>
      <div className="field">
        <label htmlFor="off-price">Price (optional)</label>
        <PriceInput id="off-price" value={price} onChange={setPrice} placeholder="e.g. 30.00" />
      </div>
      <ForField id="off-for" name={view.owner.name} choices={view.occasions} pick={pick} onChange={setPick} />
      <div className="field">
        <label htmlFor="off-how">How are you getting it?</label>
        <select id="off-how" value={how} onChange={(e) => setHow(e.target.value as How)}>
          {HOW_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <span className="hint">Only you{withIds.length ? " and the people splitting it with you" : ""} can see this.</span>
      </div>
      <div className="field">
        <label htmlFor="off-note">{onlyMe ? "Note (optional)" : "Note for the others"}</label>
        <input id="off-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Already wrapped" />
      </div>
      {others.length > 0 && (
        <div className="field">
          <span className="fieldlabel">Is it for anyone else too?</span>
          <PeoplePicker label="Also for" people={others.map((l) => l.owner)} chosen={also.map((l) => l.owner.id)} onToggle={(id, on) => {
            const list = others.find((l) => l.owner.id === id)!;
            setAlsoIds(on ? [...alsoIds, list.id] : alsoIds.filter((x) => x !== list.id));
          }} />
          {others.length > 1 && also.length < others.length && (
            <button className="btn ghost small start" onClick={() => setAlsoIds(others.map((l) => l.id))}>
              Pick everyone
            </button>
          )}
          {also.length > 0 && <span className="hint">It shows on {also.length > 1 ? "each of their lists" : `both ${view.owner.name}'s list and ${also[0].owner.name}'s`}, and each of them sees it on the day their own list shows them what they were given.</span>}
        </div>
      )}
      {view.people.filter((p) => !isRecipient(p.id)).length > 0 && (
        <div className="field">
          <span className="fieldlabel">Splitting it with anyone?</span>
          <PeoplePicker label="Splitting it with" people={view.people.filter((p) => !isRecipient(p.id))} chosen={withIds} onToggle={(id, on) => setWithIds(on ? [...withIds, id] : withIds.filter((x) => x !== id))} />
        </div>
      )}
      <SeenBySelect id="off-seen" recipients={recipients} splitting={splitters.length > 0} onlyMe={onlyMe} onChange={setOnlyMe} />
      {error && <p className="error">{error}</p>}
    </Sheet>
  );
}
