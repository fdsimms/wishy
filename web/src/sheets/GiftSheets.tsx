import { useState } from "react";
import type { ListView } from "../../../shared/types.ts";
import { api, errorText } from "../api.ts";
import { Avatar, Sheet, filledIn, parsePrice, useToast } from "../ui.tsx";

/** A gift that isn't on the list, so the other gifters don't buy the same thing. */
export function OffListSheet({ view, onSaved, onClose }: { view: ListView; onSaved: (v: ListView) => void; onClose: () => void }) {
  const toast = useToast();
  const [title, setTitle] = useState("");
  const [price, setPrice] = useState("");
  const [note, setNote] = useState("");
  const [withIds, setWithIds] = useState<string[]>([]);
  const [error, setError] = useState("");

  const save = async () => {
    if (!filledIn(title, "off-title", "Say what you got first, under What did you get?", setError)) return;
    const priceCents = parsePrice(price);
    if (priceCents === undefined) return setError("The price should be a number, like 30 or 29.99.");
    try {
      onSaved(await api<ListView>("POST", `/api/lists/${view.id}/offlist`, { title, priceCents, note, withUserIds: withIds }));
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
        <button className="btn primary small" onClick={save}>
          Save
        </button>
      }
    >
      <p className="hint" style={{ margin: 0 }}>
        Everyone but {view.owner.name} will see this.
      </p>
      <div className="field">
        <label htmlFor="off-title">What did you get?</label>
        <input id="off-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Cascadia board game" />
      </div>
      <div className="field">
        <label htmlFor="off-price">Price</label>
        <input id="off-price" value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal" placeholder="Optional" />
      </div>
      <div className="field">
        <label htmlFor="off-note">Note for the others</label>
        <input id="off-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Already wrapped" />
      </div>
      {view.people.length > 0 && (
        <div className="field">
          <span className="fieldlabel">Splitting it with anyone?</span>
          {view.people.map((p) => (
            <label key={p.id} className="check">
              <Avatar person={p} size={26} />
              <span className="spacer">{p.name}</span>
              <input
                type="checkbox"
                checked={withIds.includes(p.id)}
                onChange={(e) => setWithIds(e.target.checked ? [...withIds, p.id] : withIds.filter((x) => x !== p.id))}
              />
            </label>
          ))}
        </div>
      )}
      {error && <p className="error">{error}</p>}
    </Sheet>
  );
}

export function IdeaSheet({ view, onSaved, onClose }: { view: ListView; onSaved: (v: ListView) => void; onClose: () => void }) {
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const save = async () => {
    if (!filledIn(title, "idea-title", "Type the idea first.", setError)) return;
    try {
      onSaved(await api<ListView>("POST", `/api/lists/${view.id}/ideas`, { title, url }));
      onClose();
    } catch (e) {
      setError(errorText(e));
    }
  };
  return (
    <Sheet
      title="Suggest an idea"
      onClose={onClose}
      action={
        <button className="btn primary small" onClick={save}>
          Save
        </button>
      }
    >
      <p className="hint" style={{ margin: 0 }}>
        Ideas show to everyone except {view.owner.name}. Anyone can pick one up.
      </p>
      <div className="field">
        <label htmlFor="idea-title">Idea</label>
        <input id="idea-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Bike lights" />
      </div>
      <div className="field">
        <label htmlFor="idea-url">Link</label>
        <input id="idea-url" value={url} onChange={(e) => setUrl(e.target.value)} inputMode="url" placeholder="Optional" />
      </div>
      {error && <p className="error">{error}</p>}
    </Sheet>
  );
}
