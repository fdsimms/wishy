import { useState } from "react";
import type { Person, SavedIdea } from "../../shared/types.ts";
import { api, errorText } from "./api.ts";
import { SavedIdeaSheet } from "./sheets/SavedIdeaSheet.tsx";
import { confetti, money, useToast } from "./ui.tsx";

/**
 * The ideas you're keeping just for yourself about this list's owner, with the same actions as under
 * "Your shopping". Only you ever get them, so the card says so. `onChanged` reloads the list.
 */
export function SavedIdeasCard({ ideas, owner, onChanged }: { ideas: SavedIdea[]; owner: Person; onChanged: () => void }) {
  const toast = useToast();
  const [editing, setEditing] = useState<SavedIdea | null>(null);
  const [busy, setBusy] = useState(false);

  const change = async (method: string, path: string, done: string): Promise<boolean> => {
    if (busy) return false;
    setBusy(true);
    try {
      await api(method, path);
      toast(done);
      return true;
    } catch (e) {
      toast(errorText(e));
      return false;
    } finally {
      setBusy(false);
      onChanged();
    }
  };

  return (
    <div className="section no-print">
      <h2>Your ideas</h2>
      <p className="hint">Only you can see these. {owner.name} and everyone else can't.</p>
      <div className="card">
        {ideas.map((s) => (
          <div key={s.id} className="offlist">
            <div className="what gift-private">
              <div>{s.url ? <a href={s.url} target="_blank" rel="noopener noreferrer">{s.title}</a> : s.title}</div>
              <div className="by">{s.priceCents != null ? money(s.priceCents) : "No price"}</div>
              {s.note && <div className="by">{s.note}</div>}
            </div>
            <div className="actions">
              {s.listId && (
                <button
                  className="btn small primary"
                  onClick={(e) => {
                    const r = e.currentTarget.getBoundingClientRect();
                    change("POST", `/api/saved/${s.id}/get`, `Moved to your gifts. Others giving to ${owner.name} can see it under Other gifts.`).then(
                      (ok) => ok && confetti(r.left + r.width / 2, r.top + r.height / 2),
                    );
                  }}
                >
                  I'll get this
                </button>
              )}
              <button className="btn ghost small" onClick={() => setEditing(s)}>
                Edit
              </button>
              <button className="btn ghost small danger" onClick={() => change("DELETE", `/api/saved/${s.id}`, "Removed")}>
                Remove
              </button>
            </div>
          </div>
        ))}
      </div>
      {editing && <SavedIdeaSheet person={owner} idea={editing} onSaved={onChanged} onClose={() => setEditing(null)} />}
    </div>
  );
}
