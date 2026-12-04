import { useState } from "react";
import type { Person, SavedIdea } from "../../../shared/types.ts";
import { api, errorText } from "../api.ts";
import { PriceInput, Sheet, dollars, filledIn, parsePrice, useToast } from "../ui.tsx";

/** An idea you're keeping for yourself about someone: only you see it. Adds one, or edits `idea`. */
export function SavedIdeaSheet({ person, idea, onSaved, onClose }: { person: Person; idea?: SavedIdea; onSaved: () => void; onClose: () => void }) {
  const toast = useToast();
  const [title, setTitle] = useState(idea?.title ?? "");
  const [url, setUrl] = useState(idea?.url ?? "");
  const [price, setPrice] = useState(dollars(idea?.priceCents ?? null));
  const [note, setNote] = useState(idea?.note ?? "");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (!filledIn(title, "saved-title", "Give the idea a name first.", setError)) return;
    const priceCents = parsePrice(price);
    if (priceCents === undefined) return setError("That doesn't look like a price. Try 30 or 29.99.");
    setSaving(true);
    setError("");
    try {
      const body = { title, url: url.trim(), priceCents, note };
      if (idea) await api("PATCH", `/api/saved/${idea.id}`, body);
      else await api("POST", "/api/saved", { ...body, forId: person.id });
      toast(idea ? "Saved" : `Saved. Only you can see it. It's on this page and in "Your shopping".`);
      onSaved();
      onClose();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      title={idea ? "Edit idea" : `Idea for ${person.name}`}
      onClose={onClose}
      action={
        <button className="btn primary" onClick={save} disabled={saving}>
          Save
        </button>
      }
    >
      <p className="hint">Only you can see this. It won't show up on {person.name}'s list or to anyone else.</p>
      <div className="field">
        <label htmlFor="saved-title">What is it?</label>
        <input id="saved-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Cast iron skillet" />
      </div>
      <div className="field">
        <label htmlFor="saved-url">Link (optional)</label>
        <input id="saved-url" inputMode="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" />
      </div>
      <div className="field">
        <label htmlFor="saved-price">Price (optional)</label>
        <PriceInput id="saved-price" value={price} onChange={setPrice} placeholder="e.g. 30.00" />
      </div>
      <div className="field">
        <label htmlFor="saved-note">Note to yourself</label>
        <textarea id="saved-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. They mentioned wanting one in October" />
      </div>
      {error && <p className="error">{error}</p>}
    </Sheet>
  );
}
