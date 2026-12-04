import { useState } from "react";
import type { ListView } from "../../../shared/types.ts";
import { api, errorText } from "../api.ts";
import { Sheet, defaultRevealOn, filledIn, longDate, useToast } from "../ui.tsx";
import { go } from "../route.ts";
import { RevealField } from "./NewListSheet.tsx";
import { KeptSettings } from "./KeptSheets.tsx";

export function ListSettingsSheet({ view, onSaved, onClose }: { view: ListView; onSaved: (v: ListView) => void; onClose: () => void }) {
  const [title, setTitle] = useState(view.title);
  const [revealOn, setRevealOn] = useState(view.revealOn ?? defaultRevealOn());
  const [never, setNever] = useState(view.revealOn == null);
  // The list's other occasions, like a birthday. One that has an id already exists.
  const [occasions, setOccasions] = useState<{ id?: string; name: string; revealOn: string }[]>(view.occasions.map((o) => ({ ...o })));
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
          : `Started next year's list with ${r.copied} ${r.copied === 1 ? "wish" : "wishes"}` + (r.left ? `. Left off ${r.left} you were given.` : "."),
      );
      onClose();
      go(`list/${r.id}`);
    } catch (e) {
      setError(errorText(e));
    }
  };

  const save = async () => {
    if (!filledIn(title, "settings-title", "Give the list a name first.", setError)) return;
    for (let i = 0; i < occasions.length; i++) {
      if (!filledIn(occasions[i].name, `occasion-name-${i}`, "Give each occasion a name.", setError)) return;
      if (!occasions[i].revealOn) return setError("Pick a date for each occasion.");
    }
    try {
      onSaved(await api<ListView>("PATCH", `/api/lists/${view.id}`, { title, revealOn: never ? null : revealOn, occasions }));
      toast("Saved");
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
        <button className="btn primary" onClick={save}>
          Save
        </button>
      }
    >
      <div className="field">
        <label htmlFor="settings-title">Name</label>
        <input id="settings-title" value={title} onChange={(e) => setTitle(e.target.value)} />
      </div>
      {/* Someone whose list is looked after for them never signs in, so when they'd see their gifts doesn't come up. */}
      {!view.keeper && <RevealField revealOn={revealOn} never={never} onDate={setRevealOn} onNever={setNever} />}
      <div className="field settings-group">
        <span className="fieldlabel">Other occasions</span>
        <span className="hint">For wishes on this list that are for something else, like your birthday. Each one has its own date.</span>
        {occasions.map((o, i) => (
          <div className="occasion-edit" key={o.id ?? `new-${i}`}>
            <div className="occasion-fields">
              <div className="field">
                <label htmlFor={`occasion-name-${i}`}>Name</label>
                <input id={`occasion-name-${i}`} value={o.name} maxLength={40} onChange={(e) => setOccasions(occasions.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
              </div>
              <div className="field">
                <label htmlFor={`occasion-date-${i}`}>Show me from</label>
                <input id={`occasion-date-${i}`} type="date" value={o.revealOn} onChange={(e) => setOccasions(occasions.map((x, j) => (j === i ? { ...x, revealOn: e.target.value } : x)))} />
              </div>
            </div>
            <button className="btn ghost small danger start" onClick={() => setOccasions(occasions.filter((_, j) => j !== i))}>
              Remove {o.name.trim() || "this occasion"}
            </button>
          </div>
        ))}
        {occasions.length < 5 && (
          <button className="btn small start" onClick={() => setOccasions([...occasions, { name: occasions.length ? "" : "Birthday", revealOn: view.revealOn ?? defaultRevealOn() }])}>
            Add an occasion
          </button>
        )}
      </div>
      <details className="more">
        <summary>Next year and delete</summary>
        <div className="settings-more">
          <div className="field">
            <span className="fieldlabel">Next year</span>
            <span className="hint">
              {view.seesGifts
                ? `Start a new list shared with the same people, with everything nobody got ${view.keeper ? view.owner.name : "you"}.`
                : `Start a new list shared with the same people, with everything on this one.${view.revealOn ? ` From ${longDate(view.revealOn)}, this leaves off what you were given.` : ""}`}
            </span>
            {confirmNext ? (
              <div className="inline-confirm">
                You'll have two lists. You can delete either one from Edit list.
                <div className="actions">
                  <button className="btn small" onClick={startNextYear}>
                    Start it
                  </button>
                  <button className="btn small" onClick={() => setConfirmNext(false)}>
                    Not now
                  </button>
                </div>
              </div>
            ) : (
              <button className="btn small start" onClick={() => setConfirmNext(true)}>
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
              <button className="btn small danger start" onClick={() => setConfirmDelete(true)}>
                Delete this list
              </button>
            )}
          </div>
        </div>
      </details>
      {view.keeper && <KeptSettings view={view} onChanged={onSaved} />}
      {error && <p className="error">{error}</p>}
    </Sheet>
  );
}
