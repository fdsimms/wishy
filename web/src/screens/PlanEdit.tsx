import { useEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react";
import { PLAN_MAX, type PlanView } from "../../../shared/plans.ts";
import { api, errorText } from "../api.ts";
import { useDragOrder } from "../dragOrder.ts";
import { CountHead } from "../PlanParts.tsx";
import { PlanEditSkeleton } from "../planSkeletons.tsx";
import { and, linesIn, saysBringing, thingsIn, tooLong, waitingFor } from "../planText.ts";
import { Icon, useTitle, useToast } from "../ui.tsx";
import { PlanMissing, usePlan } from "./PlanScreen.tsx";

/** A line being edited: one that was there (`was`, as it was then), or a new one. */
interface Row {
  key: string;
  title: string;
  qty: string;
  note?: string;
  was?: { id: string; title: string; qty: string; note?: string; forId?: string };
  /** Taken off when it's saved. It stays on the page until then, so it can be put back. */
  off?: boolean;
  /** Who has it already, or who it's just for, each on a line of its own. */
  hints?: string[];
  /** Someone's bringing it, so taking it off moves theirs to Extras. */
  brought?: boolean;
}

let made = 0;
const blank = (title = "", qty = "1"): Row => ({ key: `new-${++made}`, title, qty });
/** There's always an empty line at the end to type the next thing in. */
const withBlank = (rows: Row[]) => (rows.length && !rows[rows.length - 1].was && !rows[rows.length - 1].title.trim() ? rows : [...rows, blank()]);

/** What we need and what to bring for yourself as lines to type in: change, add, move and take off as many as you like, then save them all at once. */
export function PlanEdit({ id, signedIn, onSignedIn }: { id: string; signedIn: boolean; onSignedIn: () => void }) {
  const { view, error, load } = usePlan(id);
  useTitle(view ? `Edit ${view.title}` : "Edit the list");
  // Someone here with only the link changes what they added by tapping it, on the plan itself.
  const guest = view?.guest;
  useEffect(() => {
    if (guest) location.replace(`#/plan/${id}`);
  }, [guest, id]);
  if (!view || error?.out) return <PlanMissing error={error} load={load} signedIn={signedIn} onSignedIn={onSignedIn} shape={<PlanEditSkeleton />} />;
  return guest ? null : <Editor view={view} />;
}

function Editor({ view }: { view: PlanView }) {
  const toast = useToast();
  // The lists as they were when this opened. What others do meanwhile is kept when it's saved (`editList`, server/src/plans.ts).
  const [needs, setNeeds] = useState(() => withBlank(view.needs.filter((n) => n.canChange).map((n) => ({ key: n.id, title: n.title, qty: String(n.qty), note: n.note, was: { id: n.id, title: n.title, qty: String(n.qty), note: n.note }, ...whoHas(view, n.id) }))));
  const [own, setOwn] = useState(() =>
    withBlank(view.own.filter((o) => o.canChange).map((o) => ({ key: o.id, title: o.title, qty: "1", was: { id: o.id, title: o.title, qty: "1", forId: o.forId ?? undefined }, hints: o.forId ? [`Just for ${o.forId === view.me ? "you" : (view.people.find((p) => p.id === o.forId)?.name ?? "someone")}`] : [] }))),
  );
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const back = () => location.replace(`#/plan/${view.id}`);

  const save = async () => {
    const all = [...needs, ...own];
    const empty = all.find((r) => r.was && !r.off && !r.title.trim());
    if (empty) {
      setError("One line is empty. Type what it is, or tap its X to take it off.");
      document.getElementById(`edit-${empty.key}`)?.focus();
      return;
    }
    const kept = (rows: Row[]) => rows.filter((r) => !r.off && r.title.trim());
    const long = tooLong(kept(all).map((r) => r.title.trim()));
    if (long) return setError(long);
    const changed = (r: Row) => !r.was || r.title.trim() !== r.was.title || r.qty !== r.was.qty || r.note !== r.was.note;
    const sent = (rows: Row[]) => kept(rows).map((r) => ({ id: r.was?.id, forId: r.was?.forId, ...(changed(r) ? { title: r.title, qty: Number(r.qty) || 1, note: r.note } : {}) }));
    const off = (rows: Row[]) => rows.filter((r) => r.off && r.was).map((r) => r.was!.id);
    setSaving(true);
    setError("");
    try {
      await api("PUT", `/api/plans/${view.id}/list`, { needs: sent(needs), offNeeds: off(needs), own: sent(own), offOwn: off(own) });
      toast("Saved the list");
      back();
    } catch (e) {
      setError(errorText(e));
      setSaving(false);
    }
  };

  return (
    <div className="planpage planedit">
      <div className="stack">
        <h1>Edit the list</h1>
        <p className="lede">Change anything here, then save it all at once.</p>
      </div>
      <EditLines title="What we need" example="Add something we need" rows={needs} onRows={setNeeds} counted />
      <EditLines title="Bring your own" example="Add something to bring" rows={own} onRows={setOwn} />
      <div className="editbar">
        {error && <p className="error">{error}</p>}
        <div className="actions">
          <button className="btn primary" disabled={saving} onClick={save}>
            Save the list
          </button>
          <button className="btn ghost" disabled={saving} onClick={back}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

/** Whoever is bringing it or has been asked to, so nobody renames or takes off what's already on its way without knowing. */
function whoHas(view: PlanView, needId: string): Pick<Row, "hints" | "brought"> {
  const bringing = view.bringing.filter((b) => b.needId === needId);
  const asked = waitingFor(view).filter((a) => a.needId === needId && a.personId !== view.me).map((a) => view.people.find((p) => p.id === a.personId)?.name ?? "someone");
  return { brought: bringing.length > 0, hints: [...bringing.map((b) => (b.what ? `${b.what}: ${saysBringing(b, view)}` : saysBringing(b, view))), ...(asked.length ? [`Waiting for ${and(asked)} to answer`] : [])] };
}

/** One list as lines. Enter goes to the next one, and pasting several lines makes one of each. `counted`: they can say how many. */
function EditLines({ title, example, rows, onRows, counted }: { title: string; example: string; rows: Row[]; onRows: (rows: Row[]) => void; counted?: boolean }) {
  const [moving, setMoving] = useState("");
  const wrap = useRef<HTMLDivElement>(null);
  const put = (key: string, to: Partial<Row>) => onRows(withBlank(rows.map((r) => (r.key === key ? { ...r, ...to } : r))));
  const move = (from: number, delta: number) => {
    const next = [...rows];
    const [row] = next.splice(from, 1);
    // Never under the empty line at the end.
    next.splice(Math.min(from + delta, next.length - 1), 0, row);
    onRows(withBlank(next));
  };
  const order = useDragOrder(move);
  const last = rows.length - 1;
  const boxes = () => [...(wrap.current?.querySelectorAll<HTMLInputElement>("input.edittitle") ?? [])];
  const onEnter = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
    e.preventDefault();
    const all = boxes();
    all[all.indexOf(e.currentTarget) + 1]?.focus();
  };
  const onPaste = (e: ClipboardEvent, i: number) => {
    const text = e.clipboardData.getData("text");
    if (linesIn(text).length < 2) return;
    e.preventDefault();
    const pasted = counted ? thingsIn(text).map((t) => blank(t.title, String(t.qty))) : linesIn(text).map((t) => blank(t));
    // Into an empty new line, they take its place. Otherwise they go under it.
    const at = !rows[i].was && !rows[i].title.trim() ? i : i + 1;
    onRows(withBlank([...rows.slice(0, at), ...pasted, ...rows.slice(i + 1)]));
  };
  return (
    <section className="plansection" ref={wrap}>
      <CountHead title={title} count={counted && "How many"} />
      {rows.map((r, i) => {
        const name = r.title.trim() || r.was?.title || "this line";
        if (r.off)
          return (
            <div key={r.key} className="editrow off" ref={order.row(i).rowRef}>
              <span className="spacer">
                <s>{r.was!.title}</s>
                <span className="hint">{r.brought ? "Comes off when you save. What people are already bringing moves to Extras." : "Comes off when you save."}</span>
              </span>
              <button className="btn small" onClick={() => put(r.key, { off: false })} aria-label={`Put ${r.was!.title} back`}>
                Put it back
              </button>
            </div>
          );
        const { rowRef, className, style } = order.row(i);
        const isBlank = i === last;
        return (
          <div key={r.key} className={`editrow ${className}`} ref={rowRef} style={style}>
            {isBlank ? (
              <span className="editgrip" aria-hidden="true">
                <Icon name="plus" size={20} weight={2.2} />
              </span>
            ) : (
              <button className="editgrip grab" aria-label={`Move ${name}`} aria-expanded={moving === r.key} {...order.handle(i)} onClick={() => setMoving(moving === r.key ? "" : r.key)}>
                <Icon name="grip" size={20} />
              </button>
            )}
            <input
              id={`edit-${r.key}`}
              className="plain-input edittitle"
              aria-label={isBlank ? example : `Name of ${name}`}
              placeholder={isBlank ? example : undefined}
              maxLength={counted ? PLAN_MAX.need : PLAN_MAX.own}
              enterKeyHint="next"
              value={r.title}
              onChange={(e) => put(r.key, { title: e.target.value })}
              onKeyDown={onEnter}
              onPaste={(e) => onPaste(e, i)}
            />
            {!isBlank && (
              <span className="editend">
                {counted && <input className="plain-input editqty" aria-label={`How many: ${name}`} inputMode="numeric" maxLength={2} value={r.qty} onChange={(e) => put(r.key, { qty: e.target.value.replace(/\D/g, "") })} />}
                <button className="sheet-x" aria-label={`Take ${name} off the list`} onClick={() => (r.was ? put(r.key, { off: true, title: r.was.title, qty: r.was.qty }) : onRows(withBlank(rows.filter((x) => x.key !== r.key))))}>
                  <Icon name="close" size={20} />
                </button>
              </span>
            )}
            {(r.was?.note || !!r.hints?.length) && (
              <div className="editmore">
                {r.was?.note && <input className="plain-input" aria-label={`Note on ${name}`} maxLength={PLAN_MAX.note} placeholder="Note" value={r.note} onChange={(e) => put(r.key, { note: e.target.value })} />}
                {r.hints?.map((h) => (
                  <span key={h} className="hint">
                    {h}
                  </span>
                ))}
              </div>
            )}
            {moving === r.key && !isBlank && (
              <div className="editmore actions">
                <button className="btn small" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move ${name} up`}>
                  <Icon name="arrow-up" size={18} /> Up
                </button>
                <button className="btn small" disabled={i >= last - 1} onClick={() => move(i, 1)} aria-label={`Move ${name} down`}>
                  <Icon name="arrow-down" size={18} /> Down
                </button>
                {i > 1 && (
                  <button className="btn ghost small" onClick={() => move(i, -i)}>
                    To the top
                  </button>
                )}
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
}
