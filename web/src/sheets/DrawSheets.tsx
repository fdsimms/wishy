import { useEffect, useState } from "react";
import type { Draw, Group, Person } from "../../../shared/types.ts";
import { api, errorText } from "../api.ts";
import { go } from "../route.ts";
import { Avatar, Icon, useMe, useToast } from "../ui.tsx";

// Drawing names in a group: each person gets one other person to buy a gift for. Whoever made the group
// runs it from Groups. Everyone sees their own name on the home screen, and nobody else's.

/** On Home: whose name you drew, in each group that has drawn names this Christmas. */
export function DrawCards({ draws }: { draws: Draw[] }) {
  const mine = draws.filter((d) => d.drew);
  if (!mine.length) return null;
  return (
    <>
      {mine.map((d) => (
        <div key={d.group.id} className="card callout">
          <div className="row">
            <Avatar person={d.drew!} size={38} />
            <div className="spacer">
              <p className="hint">{d.group.name}: you drew</p>
              <h3>{d.drew!.name}</h3>
            </div>
          </div>
          <p className="hint">
            You're getting a gift for {d.drew!.name}.{d.budget ? ` What to spend: ${d.budget}.` : ""} Nobody else can see whose name you drew.
          </p>
          {d.drew!.listId && (
            <button className="btn primary start" onClick={() => go(`list/${d.drew!.listId}`)}>
              Open {d.drew!.name}'s list
            </button>
          )}
        </div>
      ))}
    </>
  );
}

/** In Groups, under a group you made: set up the drawing, draw names, draw again or call it off. */
export function DrawForm({ group }: { group: Group }) {
  const me = useMe();
  const toast = useToast();
  const [draw, setDraw] = useState<Draw | null>(null);
  const [budget, setBudget] = useState("");
  const [rules, setRules] = useState<[Person, Person][]>([]);
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [confirm, setConfirm] = useState<"again" | "off" | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const take = (all: Draw[]) => {
    const d = all.find((x) => x.group.id === group.id) ?? null;
    setDraw(d);
    if (d) {
      setBudget(d.budget);
      setRules(d.rules ?? []);
    }
  };
  useEffect(() => {
    api<Draw[]>("GET", "/api/draws").then(take, (e) => setError(errorText(e)));
  }, [group.id]);

  const people = [group.owner, ...group.members];
  const name = (id: string) => (id === me.id ? "You" : (people.find((p) => p.id === id)?.name ?? ""));

  const addRule = () => {
    if (!a || !b || a === b) return setError("Pick two different people.");
    if (rules.some(([x, y]) => (x.id === a && y.id === b) || (x.id === b && y.id === a))) return setError("Those two are already a pair.");
    setRules([...rules, [people.find((p) => p.id === a)!, people.find((p) => p.id === b)!]]);
    setA("");
    setB("");
    setError("");
  };

  const run = async (method: "PUT" | "DELETE") => {
    setBusy(true);
    setError("");
    try {
      take(await api<Draw[]>(method, `/api/groups/${group.id}/draw`, method === "PUT" ? { budget, rules: rules.map(([x, y]) => [x.id, y.id]) } : undefined));
      setConfirm(null);
      toast(method === "PUT" ? "Names are drawn. Everyone has an email saying whose name they drew." : "The draw is canceled. Nobody has a name now.");
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  if (people.length < 3) return <p className="hint">Drawing names needs at least 3 people in the group.</p>;
  if (!draw) return error ? <p className="error">{error}</p> : null;

  return (
    <div className="stack">
      <p className="hint">
        Everyone in {group.name} gets one other person to buy a gift for. Each person gets an email saying whose name they drew, and sees it on their home screen.
        Nobody else can see it, not even you.
      </p>
      {draw.drawn && (
        <div className="inline-confirm">
          <p>
            <b>Names are drawn for this Christmas.</b>
            {draw.drew ? ` You drew ${draw.drew.name}.` : ""}
          </p>
        </div>
      )}
      <div className="field">
        <label htmlFor={`draw-budget-${group.id}`}>What to spend (optional)</label>
        <input id={`draw-budget-${group.id}`} value={budget} onChange={(e) => setBudget(e.target.value)} placeholder="e.g. About $50" />
      </div>
      <div className="field">
        <span className="fieldlabel">Who shouldn't draw each other? (optional)</span>
        <span className="hint">e.g. A couple who'll buy for each other anyway.</span>
        {rules.map(([x, y], i) => (
          <div key={`${x.id}/${y.id}`} className="row">
            <span className="spacer">
              {name(x.id)} and {name(y.id)}
            </span>
            <button className="btn ghost small danger" onClick={() => setRules(rules.filter((_, j) => j !== i))}>
              Remove
            </button>
          </div>
        ))}
        <div className="row wrapok">
          <select aria-label="First person" value={a} onChange={(e) => setA(e.target.value)}>
            <option value="">Choose someone</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {name(p.id)}
              </option>
            ))}
          </select>
          <span>and</span>
          <select aria-label="Second person" value={b} onChange={(e) => setB(e.target.value)}>
            <option value="">Choose someone</option>
            {people
              .filter((p) => p.id !== a)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {name(p.id)}
                </option>
              ))}
          </select>
          <button className="btn small" onClick={addRule}>
            Add pair
          </button>
        </div>
      </div>
      {error && <p className="error">{error}</p>}
      {!draw.drawn ? (
        <button className="btn primary start" disabled={busy} onClick={() => run("PUT")}>
          <Icon name="gift" size={18} /> Draw names
        </button>
      ) : confirm === "again" ? (
        <div className="inline-confirm">
          Draw again? Everyone gets a new name, and a new email saying so.
          <div className="actions">
            <button className="btn small" disabled={busy} onClick={() => run("PUT")}>
              Draw again
            </button>
            <button className="btn small" onClick={() => setConfirm(null)}>
              Keep the names
            </button>
          </div>
        </div>
      ) : confirm === "off" ? (
        <div className="inline-confirm">
          Call off the drawing? Nobody will have a name anymore. Nobody is emailed.
          <div className="actions">
            <button className="btn small danger" disabled={busy} onClick={() => run("DELETE")}>
              Cancel the draw
            </button>
            <button className="btn small" onClick={() => setConfirm(null)}>
              Keep the names
            </button>
          </div>
        </div>
      ) : (
        <div className="actions">
          <button className="btn small" onClick={() => setConfirm("again")}>
            Draw again
          </button>
          <button className="btn ghost small danger" onClick={() => setConfirm("off")}>
            Cancel the draw
          </button>
        </div>
      )}
    </div>
  );
}
