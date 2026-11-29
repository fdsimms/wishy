import { useState } from "react";
import type { ListView } from "../../../shared/types.ts";
import { api, errorText } from "../api.ts";
import { Sheet, defaultRevealOn, filledIn, longDate, useToast } from "../ui.tsx";
import { go } from "../route.ts";
import { RevealField } from "./NewListSheet.tsx";

export function ListSettingsSheet({ view, onSaved, onClose }: { view: ListView; onSaved: (v: ListView) => void; onClose: () => void }) {
  const [title, setTitle] = useState(view.title);
  const [revealOn, setRevealOn] = useState(view.revealOn ?? defaultRevealOn());
  const [never, setNever] = useState(view.revealOn == null);
  const [error, setError] = useState("");
  const [confirmNext, setConfirmNext] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const deleteList = async () => {
    try {
      await api("DELETE", `/api/lists/${view.id}`);
      toast(`Deleted ${view.title}`);
      onClose();
      go("");
    } catch (e) {
      setError(errorText(e));
    }
  };
  const toast = useToast();

  const startNextYear = async () => {
    try {
      const r = await api<{ id: string; copied: number; left: number; existing?: boolean }>("POST", `/api/lists/${view.id}/next-year`);
      toast(
        r.existing
          ? "You already have next year's list. Here it is."
          : `Started next year's list with ${r.copied} ${r.copied === 1 ? "item" : "items"}` + (r.left ? `. Left off ${r.left} you were given.` : "."),
      );
      onClose();
      go(`list/${r.id}`);
    } catch (e) {
      setError(errorText(e));
    }
  };

  const save = async () => {
    if (!filledIn(title, "settings-title", "Give the list a name first.", setError)) return;
    try {
      onSaved(await api<ListView>("PATCH", `/api/lists/${view.id}`, { title, revealOn: never ? null : revealOn }));
      onClose();
    } catch (e) {
      setError(errorText(e));
    }
  };

  return (
    <Sheet
      title="Edit list"
      onClose={onClose}
      action={
        <button className="btn primary small" onClick={save}>
          Save
        </button>
      }
    >
      <div className="field">
        <label htmlFor="settings-title">Name</label>
        <input id="settings-title" value={title} onChange={(e) => setTitle(e.target.value)} />
      </div>
      <RevealField revealOn={revealOn} never={never} onDate={setRevealOn} onNever={setNever} />
      <div className="field">
        <span className="fieldlabel">Next year</span>
        <span className="hint">
          {view.seesGifts
            ? "Start a new list shared with the same people, with everything nobody got you."
            : `Start a new list shared with the same people, with everything on this one.${view.revealOn ? ` From ${longDate(view.revealOn)}, this leaves off what you were given.` : ""}`}
        </span>
        {confirmNext ? (
          <div className="inline-confirm">
            This makes a second list. You can delete either one from Edit list.
            <div className="actions">
              <button className="btn small primary" onClick={startNextYear}>
                Start it
              </button>
              <button className="btn small" onClick={() => setConfirmNext(false)}>
                Not now
              </button>
            </div>
          </div>
        ) : (
          <button className="btn small" style={{ alignSelf: "flex-start" }} onClick={() => setConfirmNext(true)}>
            Start next year's list
          </button>
        )}
      </div>
      <div className="field">
        <span className="fieldlabel">Delete</span>
        {confirmDelete ? (
          <div className="inline-confirm">
            Delete {view.title}? It's gone for everyone you shared it with, including anything they marked as bought. Each of them gets an email
            listing what they'd marked, if anything. This can't be undone.
            <div className="actions">
              <button className="btn small danger" onClick={deleteList}>
                Delete list
              </button>
              <button className="btn small" onClick={() => setConfirmDelete(false)}>
                Keep it
              </button>
            </div>
          </div>
        ) : (
          <button className="btn ghost small danger" style={{ alignSelf: "flex-start" }} onClick={() => setConfirmDelete(true)}>
            Delete this list
          </button>
        )}
      </div>
      {error && <p className="error">{error}</p>}
    </Sheet>
  );
}
