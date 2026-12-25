import { useState } from "react";
import type { ListView } from "../../../shared/types.ts";
import { api, errorText } from "../api.ts";
import { Sheet, filledIn, useToast } from "../ui.tsx";
import { go } from "../route.ts";
import { OccasionFields, datesBody, datesDraft, datesProblem } from "./OccasionSettings.tsx";
import { KeptSettings } from "./KeptSheets.tsx";

export function ListSettingsSheet({ view, onSaved, onClose }: { view: ListView; onSaved: (v: ListView) => void; onClose: () => void }) {
  const [title, setTitle] = useState(view.title);
  const [dates, setDates] = useState(() => datesDraft(view.dates ?? { birthday: "", christmas: true, custom: [] }));
  const [error, setError] = useState("");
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

  const save = async () => {
    if (!filledIn(title, "settings-title", "Give the list a name first.", setError)) return;
    if (datesProblem(dates)) return setError(datesProblem(dates));
    try {
      onSaved(await api<ListView>("PATCH", `/api/lists/${view.id}`, { title, ...datesBody(dates) }));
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
      <OccasionFields dates={dates} name={view.keeper ? view.owner.name : undefined} onChange={setDates} />
      <details className="more">
        <summary>Delete</summary>
        <div className="settings-more">
          <div className="field">
            {confirmDelete ? (
              <div className="inline-confirm">
                Delete {view.title}? It's gone for everyone you shared it with, including anything they marked as bought{view.received?.some((g) => g.opening && !g.opening.opened) ? " and anything they sent you to open in Wishy that you haven't opened yet" : ""}. Each of them gets an email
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
