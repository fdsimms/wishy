import { useEffect, useState } from "react";
import type { HomeView, How, ListView } from "../../../shared/types.ts";
import { api, errorText } from "../api.ts";
import { HOW_OPTIONS, PeoplePicker, PriceInput, Sheet, filledIn, parsePrice, useToast } from "../ui.tsx";

/** A gift that isn't on the list, so the other gifters don't buy the same thing. */
export function OffListSheet({ view, onSaved, onClose }: { view: ListView; onSaved: (v: ListView) => void; onClose: () => void }) {
  const toast = useToast();
  const [title, setTitle] = useState("");
  const [price, setPrice] = useState("");
  const [note, setNote] = useState("");
  const [how, setHow] = useState<How>("online");
  const [withIds, setWithIds] = useState<string[]>([]);
  // A gift can be for two people, like Mom and Dad. The other one is picked from the lists you can see for the same Christmas.
  const [lists, setLists] = useState<HomeView["shared"]>([]);
  const [alsoId, setAlsoId] = useState("");
  useEffect(() => {
    api<HomeView>("GET", "/api/home").then((h) => setLists(h.shared), () => {});
  }, []);
  const season = lists.find((l) => l.id === view.id)?.season;
  const others = [...new Map(lists.filter((l) => l.season === season && l.owner.id !== view.owner.id).map((l) => [l.owner.id, l])).values()];
  const also = others.find((l) => l.id === alsoId);
  const [error, setError] = useState("");

  const save = async () => {
    if (!filledIn(title, "off-title", "Say what you got first.", setError)) return;
    const priceCents = parsePrice(price);
    if (priceCents === undefined) return setError("That doesn't look like a price. Try 30 or 29.99.");
    try {
      onSaved(await api<ListView>("POST", `/api/lists/${view.id}/offlist`, { title, priceCents, note, how, withUserIds: withIds.filter((id) => id !== also?.owner.id), ...(also ? { alsoListId: also.id } : {}) }));
      toast("Added. Everyone else can see it now.");
      onClose();
    } catch (e) {
      setError(errorText(e));
    }
  };

  return (
    <Sheet
      title="A gift not on the list"
      onClose={onClose}
      action={
        <button className="btn primary" onClick={save}>
          Save
        </button>
      }
    >
      <p className="hint">
        Everyone but {also ? `${view.owner.name} and ${also.owner.name}` : view.owner.name} will see this.
      </p>
      <div className="field">
        <label htmlFor="off-title">What did you get?</label>
        <input id="off-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Cascadia board game" />
      </div>
      <div className="field">
        <label htmlFor="off-price">Price (optional)</label>
        <PriceInput id="off-price" value={price} onChange={setPrice} placeholder="e.g. 30.00" />
      </div>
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
        <label htmlFor="off-note">Note for the others</label>
        <input id="off-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Already wrapped" />
      </div>
      {others.length > 0 && (
        <div className="field">
          <label htmlFor="off-also">Is it for someone else too?</label>
          <select id="off-also" value={alsoId} onChange={(e) => setAlsoId(e.target.value)}>
            <option value="">No, just {view.owner.name}</option>
            {others.map((l) => (
              <option key={l.id} value={l.id}>
                Yes, {l.owner.name} too
              </option>
            ))}
          </select>
          {also && <span className="hint">It shows on both {view.owner.name}'s list and {also.owner.name}'s, and each of them sees it on the day their own list shows them what they were given.</span>}
        </div>
      )}
      {view.people.filter((p) => p.id !== also?.owner.id).length > 0 && (
        <div className="field">
          <span className="fieldlabel">Splitting it with anyone?</span>
          <PeoplePicker label="Splitting it with" people={view.people.filter((p) => p.id !== also?.owner.id)} chosen={withIds} onToggle={(id, on) => setWithIds(on ? [...withIds, id] : withIds.filter((x) => x !== id))} />
        </div>
      )}
      {error && <p className="error">{error}</p>}
    </Sheet>
  );
}
