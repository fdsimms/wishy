import { useState } from "react";
import { api, errorText } from "../api.ts";
import { Sheet, filledIn, useMe, useToast } from "../ui.tsx";

export function NameSheet({ onSaved, onClose }: { onSaved: () => void; onClose: () => void }) {
  const me = useMe();
  const toast = useToast();
  const [name, setName] = useState(me.name);
  const [error, setError] = useState("");
  const save = async () => {
    if (!filledIn(name, "change-name", "Type a name so people know it's you.", setError)) return;
    try {
      await api("PATCH", "/api/me", { name });
      toast("Saved. Everyone now sees your new name.");
      onSaved();
      onClose();
    } catch (e) {
      setError(errorText(e));
    }
  };
  return (
    <Sheet
      title="Your name"
      onClose={onClose}
      action={
        <button className="btn primary small" onClick={save}>
          Save
        </button>
      }
    >
      <div className="field">
        <label htmlFor="change-name">What should people call you?</label>
        <input id="change-name" autoComplete="given-name" value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      {error && <p className="error">{error}</p>}
    </Sheet>
  );
}
