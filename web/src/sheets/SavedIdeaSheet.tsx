import { useState } from "react";
import type { ListView, Person, SavedIdea } from "../../../shared/types.ts";
import { api, errorText } from "../api.ts";
import { PriceInput, Sheet, dollars, filledIn, parsePrice, useToast } from "../ui.tsx";

/**
 * A gift idea for someone. Adds one, or edits `idea` (one you're keeping just for yourself). Given the list
 * it's about (`list`), a new idea can also be shared with everyone else giving to them; otherwise, as on
 * Shopping, it's kept just for you. Either way the person it's for never sees it.
 */
export function SavedIdeaSheet({ person, idea, list, onSaved, onClose }: { person: Person; idea?: SavedIdea; list?: ListView; onSaved: () => void; onClose: () => void }) {
  const toast = useToast();
  const [title, setTitle] = useState(idea?.title ?? "");
  const [url, setUrl] = useState(idea?.url ?? "");
  const [price, setPrice] = useState(dollars(idea?.priceCents ?? null));
  const [note, setNote] = useState(idea?.note ?? "");
  const [shared, setShared] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const canShare = !idea && !!list;
  const sharing = canShare && shared;

  const save = async () => {
    if (!filledIn(title, "saved-title", "Give the idea a name first.", setError)) return;
    const priceCents = parsePrice(price);
    if (priceCents === undefined) return setError("That doesn't look like a price. Try 30 or 29.99.");
    setSaving(true);
    setError("");
    try {
      const body = { title, url: url.trim(), priceCents, note };
      if (idea) await api("PATCH", `/api/saved/${idea.id}`, body);
      else if (sharing) await api("POST", `/api/lists/${list!.id}/ideas`, body);
      else await api("POST", "/api/saved", { ...body, forId: person.id });
      toast(idea ? "Saved" : sharing ? `Saved. Everyone but ${person.name} can see it.` : list ? `Saved. Only you can see it. It's on this page and in "Shopping".` : "Saved. Only you can see it.");
      onSaved();
      onClose();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    try {
      await api("DELETE", `/api/saved/${idea!.id}`);
      toast("Removed");
      onSaved();
      onClose();
    } catch (e) {
      setError(errorText(e));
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
      {canShare ? (
        <div className="field">
          <label htmlFor="saved-who">Who can see it?</label>
          <select id="saved-who" value={shared ? "shared" : "me"} onChange={(e) => setShared(e.target.value === "shared")}>
            <option value="me">Only me</option>
            <option value="shared">Everyone but {person.name}</option>
          </select>
          <span className="hint">{shared ? `The others giving to ${person.name} can see it, and any of them can tap "I'll get this".` : `It shows on ${person.name}'s list and in "Shopping", only for you.`}</span>
        </div>
      ) : (
        <p className="hint">Only you can see this. It won't show up on {person.name}'s list or to anyone else.</p>
      )}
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
        <label htmlFor="saved-note">{sharing ? "Notes (optional)" : "Note to yourself (optional)"}</label>
        <textarea id="saved-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder={sharing ? "e.g. Size medium, or the blue one" : "e.g. They mentioned wanting one in October"} />
      </div>
      {error && <p className="error">{error}</p>}
      {idea && (
        <div className="remove-zone">
          <button className="btn ghost danger start" onClick={remove}>
            Remove this idea
          </button>
        </div>
      )}
    </Sheet>
  );
}
