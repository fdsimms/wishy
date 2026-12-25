import { useRef, useState, type ClipboardEvent, type FormEvent, type ReactNode } from "react";
import { PLAN_MAX } from "../../../shared/plans.ts";
import { Choices, HowMany } from "../PlanParts.tsx";
import { linesIn, thingsIn, tooLong } from "../planText.ts";
import { Sheet, filledIn } from "../ui.tsx";
import { Removable, useSave, type SheetProps } from "./PlanSheets.tsx";

// Adding to a plan's list and to what everyone brings for themselves. Both stay open after each thing, since there's
// usually another, and take a whole list at once, typed or pasted.

/** One line to type in, or a box for a whole list. Pasting several lines into the one changes it to the other. */
function OneOrSeveral({ id, label, example, value, onChange, several, onSeveral, hint, max }: { id: string; label: string; example: string; value: string; onChange: (v: string) => void; several: boolean; onSeveral: (on: boolean) => void; hint?: ReactNode; max: number }) {
  const paste = (e: ClipboardEvent) => {
    const text = e.clipboardData.getData("text");
    if (linesIn(text).length < 2) return;
    e.preventDefault();
    onChange([value.trim(), text.trim()].filter(Boolean).join("\n"));
    onSeveral(true);
  };
  return (
    <div className="field">
      <label htmlFor={id}>{several ? "One thing on each line" : label}</label>
      {several ? (
        <textarea id={id} key="several" autoFocus rows={7} value={value} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input id={id} key="one" autoFocus maxLength={max} placeholder={example} value={value} onChange={(e) => onChange(e.target.value)} onPaste={paste} />
      )}
      {several && hint && <span className="hint">{hint}</span>}
      {/* No way back to one line while there's a list in the box, since only its first line would fit. */}
      {!(several && linesIn(value).length > 1) && (
        <button type="button" className="btn ghost start" onClick={() => onSeveral(!several)}>
          {several ? "Add one at a time" : "Add several at once"}
        </button>
      )}
    </div>
  );
}

const count = (n: number) => (n > 1 ? `Add ${n} things` : null);

/** Adds things the plan needs. */
export function AddNeedSheet(props: SheetProps) {
  const { view, onClose } = props;
  const { save, saving, error, setError } = useSave(props);
  const [title, setTitle] = useState("");
  const [several, setSeveral] = useState(false);
  const [qty, setQty] = useState("1");
  const [note, setNote] = useState("");
  const [asks, setAsks] = useState(false);
  const before = useRef(new Set(view.needs.map((n) => n.id)));
  const added = view.needs.filter((n) => !before.current.has(n.id));
  const things = several ? thingsIn(title) : [];
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!filledIn(title, "need-title", several ? "Type or paste at least one thing, with each on its own line." : "Type what you need.", setError)) return;
    const long = tooLong(things.map((t) => t.title));
    if (long) return setError(long);
    const said = things.length > 1 ? `Added ${things.length} things to the list` : `Added ${things[0]?.title ?? title.trim()} to the list`;
    if (!(await save([["POST", "/needs", several ? { needs: things } : { title, qty, note, asks }]], said, true))) return;
    setTitle("");
    setSeveral(false);
    if (!several) {
      setQty("1");
      setNote("");
      setAsks(false);
    }
    document.getElementById("need-title")?.focus();
  };
  return (
    <Sheet
      title="Add something we need"
      onClose={onClose}
      closeLabel="Close"
      action={
        <button className="btn primary" form="need-form" disabled={saving}>
          {count(things.length) ?? "Add to the list"}
        </button>
      }
    >
      <form id="need-form" className="sheetform" onSubmit={submit}>
        <OneOrSeveral id="need-title" label="What do we need?" example="e.g. side dish" value={title} onChange={setTitle} several={several} onSeveral={setSeveral} max={PLAN_MAX.need} hint="To say how many, put it at the end, e.g. Folding chairs x6." />
        {!several && (
          <>
            <HowMany id="need-qty" value={qty} max={99} onChange={setQty} />
            <div className="field">
              <label htmlFor="need-note">Note (optional)</label>
              <input id="need-note" maxLength={PLAN_MAX.note} placeholder="e.g. enough for 6 people" value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
            <label className="check">
              <input type="checkbox" checked={asks} onChange={(e) => setAsks(e.target.checked)} />
              <span>Ask each person what theirs is, e.g. which dish</span>
            </label>
          </>
        )}
        {error && <p className="error">{error}</p>}
      </form>
      {added.length > 0 && (
        <div className="stack">
          <h3>Just added</h3>
          <div className="rows" role="group" aria-label="Just added">
            {added.map((n) => (
              <Removable key={n.id} title={n.title} note={n.qty > 1 ? `${n.qty} needed` : undefined} label={`Take ${n.title} off the list`} disabled={saving} onRemove={() => save([["DELETE", `/needs/${n.id}`]], `${n.title} is off the list`, true)} />
            ))}
          </div>
        </div>
      )}
    </Sheet>
  );
}

/** What everyone brings for themselves: add to it, or take something off. */
export function OwnSheet({ packer, ...props }: SheetProps & { packer: string }) {
  const { view, onClose } = props;
  const { save, saving, error, setError } = useSave(props);
  const [title, setTitle] = useState("");
  const [several, setSeveral] = useState(false);
  const [forId, setForId] = useState("");
  const list = view.own.filter((o) => o.canChange);
  const things = several ? linesIn(title) : [];
  const name = (id: string) => (id === view.me ? "me" : (view.people.find((p) => p.id === id)?.name ?? "someone"));
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!filledIn(title, "own-title", several ? "Type or paste at least one thing, with each on its own line." : "Type what to bring.", setError)) return;
    const long = tooLong(things);
    if (long) return setError(long);
    const said = things.length > 1 ? `Added ${things.length} things` : `Added ${things[0] ?? title.trim()}`;
    if (!(await save([["POST", "/own", { ...(several ? { things: things.map((t) => ({ title: t })) } : { title }), forId: forId || undefined }]], said, true))) return;
    setTitle("");
    setSeveral(false);
    document.getElementById("own-title")?.focus();
  };
  const packers = [packer, ...view.people.filter((p) => p.packs && p.id !== packer).map((p) => p.id)];
  return (
    <Sheet
      title="Bring your own"
      onClose={onClose}
      closeLabel="Close"
      action={
        <button className="btn primary" form="own-form" disabled={saving}>
          {count(things.length) ?? "Add it"}
        </button>
      }
    >
      <form id="own-form" className="sheetform" onSubmit={submit}>
        <OneOrSeveral id="own-title" label="What should people bring for themselves?" example="e.g. a sleeping bag" value={title} onChange={setTitle} several={several} onSeveral={setSeveral} max={PLAN_MAX.own} />
        <Choices label="Who is it for?" value={forId} options={[{ value: "", label: "Everyone" }, ...packers.map((id) => ({ value: id, label: `Just ${name(id)}` }))]} onPick={setForId} />
        {forId && <p className="hint">Only you see this one.</p>}
        {error && <p className="error">{error}</p>}
      </form>
      {list.length > 0 && (
        <div className="rows" role="group" aria-label="On the list now">
          {list.map((o) => (
            <Removable key={o.id} title={o.title} note={o.forId ? `Just for ${name(o.forId)}` : undefined} label={`Take ${o.title} off the list`} disabled={saving} onRemove={() => save([["DELETE", `/own/${o.id}`]], `${o.title} is off the list`, true)} />
          ))}
        </div>
      )}
    </Sheet>
  );
}
