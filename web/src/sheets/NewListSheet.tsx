import { useState } from "react";
import { api, errorText } from "../api.ts";
import { go } from "../route.ts";
import { Sheet, defaultRevealOn, filledIn, useToast } from "../ui.tsx";

export function NewListSheet({ onClose }: { onClose: () => void }) {
  const toast = useToast();
  const [title, setTitle] = useState(`Christmas ${defaultRevealOn().slice(0, 4)}`);
  const [revealOn, setRevealOn] = useState(defaultRevealOn());
  const [never, setNever] = useState(false);
  const [error, setError] = useState("");

  const create = async () => {
    if (!filledIn(title, "list-title", "Give the list a name first.", setError)) return;
    try {
      const { id } = await api<{ id: string }>("POST", "/api/lists", { title, revealOn: never ? null : revealOn });
      toast(`Made ${title}`);
      go(`list/${id}`);
    } catch (e) {
      setError(errorText(e));
    }
  };

  return (
    <Sheet
      title="New list"
      onClose={onClose}
      action={
        <button className="btn primary" onClick={create}>
          Create
        </button>
      }
    >
      <div className="field">
        <label htmlFor="list-title">Name</label>
        <input id="list-title" value={title} onChange={(e) => setTitle(e.target.value)} />
      </div>
      <RevealField revealOn={revealOn} never={never} onDate={setRevealOn} onNever={setNever} />
      {error && <p className="error">{error}</p>}
    </Sheet>
  );
}

export function RevealField(props: { revealOn: string; never: boolean; onDate: (d: string) => void; onNever: (n: boolean) => void }) {
  return (
    <div className="field">
      <label htmlFor="list-reveal">Show me what I was given from</label>
      <input id="list-reveal" type="date" value={props.revealOn} disabled={props.never} onChange={(e) => props.onDate(e.target.value)} />
      <label className="check">
        <input type="checkbox" checked={props.never} onChange={(e) => props.onNever(e.target.checked)} /> Never show me
      </label>
      <span className="hint">Until then, you won't see what's been bought or who bought it. Everyone you share with can.</span>
    </div>
  );
}
