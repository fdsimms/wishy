import { useState } from "react";
import type { ListView } from "../../../shared/types.ts";
import { api, errorText } from "../api.ts";
import { Sheet, defaultRevealOn } from "../ui.tsx";
import { RevealField } from "./NewListSheet.tsx";

export function ListSettingsSheet({ view, onSaved, onClose }: { view: ListView; onSaved: (v: ListView) => void; onClose: () => void }) {
  const [title, setTitle] = useState(view.title);
  const [revealOn, setRevealOn] = useState(view.revealOn ?? defaultRevealOn());
  const [never, setNever] = useState(view.revealOn == null);
  const [error, setError] = useState("");

  const save = async () => {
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
        <button className="btn primary small" onClick={save} disabled={!title.trim()}>
          Save
        </button>
      }
    >
      <div className="field">
        <label htmlFor="settings-title">Name</label>
        <input id="settings-title" value={title} onChange={(e) => setTitle(e.target.value)} />
      </div>
      <RevealField revealOn={revealOn} never={never} onDate={setRevealOn} onNever={setNever} />
      {error && <p className="error">{error}</p>}
    </Sheet>
  );
}
