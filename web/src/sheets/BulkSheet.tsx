import { useState } from "react";
import type { ListView } from "../../../shared/types.ts";
import { api, errorText } from "../api.ts";
import { parseLines } from "../bulk.ts";
import { roastAdded, roastAddedMany } from "../roasts.ts";
import { Sheet, money, useToast } from "../ui.tsx";

const MAX = 50;

/** Adds a pile of items at once: one per line, typed or pasted. */
export function BulkSheet({ listId, onSaved, onClose }: { listId: string; onSaved: (v: ListView) => void; onClose: () => void }) {
  const toast = useToast();
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const drafts = parseLines(text);

  const save = async () => {
    if (!drafts.length) {
      setError("Type or paste at least one thing first, with one item on each line.");
      document.getElementById("bulk-text")?.focus();
      return;
    }
    if (drafts.length > MAX) return setError(`That's ${drafts.length} lines. Add up to ${MAX} at a time, then add the rest.`);
    setSaving(true);
    setError("");
    try {
      const items = drafts.map((d) => ({ title: d.title, priceCents: d.priceCents, links: d.url ? [{ url: d.url }] : [] }));
      const { view } = await api<{ added: number; view: ListView }>("POST", `/api/lists/${listId}/items/bulk`, { items });
      onSaved(view);
      toast(drafts.length === 1 ? roastAdded() : roastAddedMany(drafts.length));
      onClose();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      title="Add several"
      onClose={onClose}
      action={
        <button className="btn primary" onClick={save} disabled={saving}>
          {drafts.length > 1 ? `Add ${drafts.length} items` : "Add to my list"}
        </button>
      }
    >
      <div className="field">
        <label htmlFor="bulk-text">One thing per line</label>
        <textarea
          id="bulk-text"
          rows={8}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={"Wool hiking socks $30\nCascadia board game $29.99\nhttps://www.rei.com/product/aeropress-go"}
        />
        <span className="hint">Put a price at the end of a line with a $. A pasted link becomes that item's link. You can fix names, quantities and notes afterward.</span>
      </div>
      {drafts.length > 0 && (
        <div className="card">
          <b>{drafts.length === 1 ? "1 item" : `${drafts.length} items`}</b>
          <ul className="bulk-preview">
            {drafts.map((d, i) => (
              <li key={i}>
                <span className="t">
                  {d.title}
                  {d.url && <span className="hint"> · with a link</span>}
                </span>
                <span className="price">{d.priceCents != null ? money(d.priceCents) : <span className="hint">no price</span>}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {error && <p className="error">{error}</p>}
    </Sheet>
  );
}
