import { useEffect, useState } from "react";
import type { Draw, Group, Person } from "../../../shared/types.ts";
import { api, errorText, seenAnswer } from "../api.ts";
import { go } from "../route.ts";
import { dayFromNow, longDate } from "../occasionDates.ts";
import { Avatar } from "../papers.tsx";
import { Loading } from "../skeletons.tsx";
import { PeoplePicker, Sheet, Words, still, useMe, useToast } from "../ui.tsx";

// Drawing names (Secret Santa at Christmas) in a group, so each person gets one other person to buy a gift for. Whoever made
// the group runs it, from Groups and sharing. Everyone sees their own name on Home, and nobody else's.

/** "Secret Santa" at Christmas, and a name draw for anything else. */
const drawTitle = (d: Draw) => (!d.occasion || d.occasion.name === "Christmas" ? "Secret Santa" : `${d.occasion.name} name draw`);

/** On Home, and on Groups and sharing: a drawing you run that needs mending, and whose name you drew in each group that has drawn names. */
export function DrawCards({ draws, onFix }: { draws: Draw[]; onFix: () => void }) {
  return (
    <>
      {draws.map((d) =>
        d.missing ? (
          <div key={`fix-${d.group.id}`} className="callout">
            <h3>Your {drawTitle(d)} needs fixing</h3>
            <p className="hint">{missingText(d)}</p>
            <button className="btn primary start" onClick={onFix}>
              Fix the names
            </button>
          </div>
        ) : null,
      )}
      {draws.map((d) =>
        d.drew ? (
          <div key={d.group.id} className="callout">
            <div className="row">
              <Avatar person={d.drew} size={52} />
              <div className="spacer">
                <p className="hint">
                  {drawTitle(d)} for {d.group.name}: you drew
                </p>
                <h3>{d.drew.name}</h3>
              </div>
            </div>
            <p className="hint">
              You're getting a gift for {d.drew.name}.{d.budget ? ` What to spend: ${d.budget}.` : ""} Nobody else can see whose name you drew.
            </p>
            {d.drew.listId && (
              <button className="btn primary start" onClick={() => go(`list/${d.drew!.listId}`)}>
                Open {d.drew.name}'s list
              </button>
            )}
          </div>
        ) : d.noName && !d.mine ? (
          <div key={d.group.id} className="callout">
            <h3>
              {drawTitle(d)} for {d.group.name}
            </h3>
            <p className="hint">
              You don't have anyone to buy for right now. If you drew a name before, that person isn't taking part anymore. {d.runBy.name} can give you a new name, and you'll get an email.
            </p>
          </div>
        ) : null,
      )}
    </>
  );
}

/** What's wrong with a drawing after people came or went, for whoever runs it. */
const missingText = (d: Draw) =>
  d.missing === 1
    ? `People in ${d.group.name} changed after names were drawn. One person has nobody to buy for, and one person has nobody buying for them.`
    : `People in ${d.group.name} changed after names were drawn. ${d.missing} people have nobody to buy for, and ${d.missing} people have nobody buying for them.`;

/** Opened from Groups and sharing: the drawing for each group you made, or how to start when you haven't made one. */
export function SecretSantaSheet({ onGroups, onClose }: { onGroups: (groupId?: string) => void; onClose: () => void }) {
  const [groups, setGroups] = useState<Group[] | null>(() => seenAnswer<Group[]>("/api/groups")?.filter((g) => g.mine) ?? null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    api<Group[]>("GET", "/api/groups").then((all) => setGroups(all.filter((g) => g.mine)), (e) => setError(errorText(e)));
  }, []);

  return (
    <Sheet
      title="Draw names"
      onClose={onClose}
      closeLabel="Close"
      action={
        <button className="btn" onClick={onClose}>
          Done
        </button>
      }
    >
      {!groups && !error && (
        <Loading label="Loading your groups" className="stack">
          <h3>
            <Words n={8} />
          </h3>
          <p className="hint">
            <Words n={60} />
            <br />
            <Words n={48} />
          </p>
        </Loading>
      )}
      {groups && !groups.length && (
        <>
          <p className="hint">Everyone in a group draws a name, and buys a gift for that one person. Nobody else can see whose name they drew. Make a group first, with everyone who wants to take part.</p>
          <button className="btn start" onClick={() => onGroups()}>
            Make a group
          </button>
        </>
      )}
      {groups?.length === 1 && (
        <>
          <h3>{groups[0].name}</h3>
          <DrawForm group={groups[0]} onAddPeople={() => onGroups(groups[0].id)} />
        </>
      )}
      {groups && groups.length > 1 && (
        <>
          <p className="hint">Choose the group to draw names for.</p>
          {groups.map((g) => (
            <div key={g.id} className="card stack">
              <b>{g.name}</b>
              <button className="btn small start" aria-expanded={open === g.id} onClick={() => setOpen(open === g.id ? null : g.id)}>
                {open === g.id ? "Hide" : "Draw names"}
              </button>
              {open === g.id && <DrawForm group={g} onAddPeople={() => onGroups(g.id)} />}
            </div>
          ))}
        </>
      )}
      {error && <p className="error">{error}</p>}
    </Sheet>
  );
}

/** For a group you made: set up the drawing, draw names, mend it after people come or go, draw again or call it off. */
export function DrawForm({ group, onAddPeople }: { group: Group; onAddPeople?: () => void }) {
  const me = useMe();
  const toast = useToast();
  // The drawing as the app last saw it (Groups and sharing asks for it, too) is what's drawn, and can't be changed, until it's here.
  const [seen] = useState<Draw>(() => seenAnswer<Draw[]>("/api/draws")?.find((d) => d.group.id === group.id) ?? { group, mine: true, runBy: group.owner, drawn: false, budget: "", people: [] });
  const [loaded, setDraw] = useState<Draw | null>(null);
  const draw = loaded ?? seen;
  const [budget, setBudget] = useState(seen.budget);
  const [rules, setRules] = useState<[Person, Person][]>(seen.rules ?? []);
  const [out, setOut] = useState<string[]>(seen.out ?? []);
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [confirm, setConfirm] = useState<"again" | "off" | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // What a new drawing is for: Christmas, or an occasion typed here with its date.
  const [other, setOther] = useState(false);
  const [occasionName, setOccasionName] = useState("");
  const [date, setDate] = useState("");

  const take = (all: Draw[]) => {
    const d = all.find((x) => x.group.id === group.id) ?? null;
    setDraw(d);
    if (d) {
      setBudget(d.budget);
      setRules(d.rules ?? []);
      setOut(d.out ?? []);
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

  const taking = people.filter((p) => !out.includes(p.id));
  const ruleKeys = (rs: [Person, Person][]) => rs.map(([x, y]) => [x.id, y.id].sort().join()).sort().join(" ");
  const changed = !!loaded && (budget.trim() !== draw.budget || ruleKeys(rules) !== ruleKeys(draw.rules ?? []) || [...out].sort().join() !== [...(draw.out ?? [])].sort().join());

  /** PUT draws everyone a name, POST mends the drawing there is, DELETE calls it off. */
  const run = async (method: "PUT" | "POST" | "DELETE") => {
    if (method === "PUT" && other && (!occasionName.trim() || !date)) return setError("Say what the names are for, and pick its date.");
    setBusy(true);
    setError("");
    try {
      take(await api<Draw[]>(method, `/api/groups/${group.id}/draw`, method === "DELETE" ? undefined : { budget, out, rules: rules.map(([x, y]) => [x.id, y.id]), ...(method === "PUT" && other ? { occasionName, date } : {}) }));
      setConfirm(null);
      toast(
        method === "PUT"
          ? "Names are drawn. Everyone has an email saying whose name they drew."
          : method === "POST"
            ? "Saved. Anyone whose name changed has an email."
            : "The draw is canceled. Nobody has a name now.",
      );
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  if (people.length < 3 && !draw.drawn)
    return (
      <>
        <p className="hint">Drawing names needs at least 3 people in the group.</p>
        {onAddPeople && (
          <button className="btn start" onClick={onAddPeople}>
            Add people to {group.name}
          </button>
        )}
      </>
    );
  if (!loaded && error) return <p className="error">{error}</p>;

  return (
    <div className="stack" aria-busy={!loaded} {...(loaded ? {} : still)}>
      <p className="hint">
        Everyone taking part gets one other person to buy a gift for. Each person gets an email saying whose name they drew, and sees it on their home screen.
        Nobody else can see it, not even you.
      </p>
      {draw.drawn && (
        <div className="inline-confirm">
          <p>
            <b>
              Names are drawn for {draw.occasion?.name}, {draw.occasion && longDate(draw.occasion.date)}.
            </b>
            {draw.drew ? ` You drew ${draw.drew.name}.` : ""}
          </p>
          {!!draw.missing && (
            <>
              <p>{missingText(draw)}</p>
              <p className="hint">As few people as possible get a new name. Only they get an email.</p>
              <button className="btn primary start" disabled={busy} onClick={() => run("POST")}>
                Fix the names
              </button>
            </>
          )}
        </div>
      )}
      <div className="field">
        <label htmlFor={`draw-for-${group.id}`}>{draw.drawn ? "If you draw again, what is it for?" : "What is it for?"}</label>
        <select id={`draw-for-${group.id}`} value={other ? "other" : "christmas"} onChange={(e) => setOther(e.target.value === "other")}>
          <option value="christmas">Christmas</option>
          <option value="other">Something else</option>
        </select>
      </div>
      {other && (
        <>
          <div className="field">
            <label htmlFor={`draw-name-${group.id}`}>Name of the occasion</label>
            <input id={`draw-name-${group.id}`} value={occasionName} maxLength={40} onChange={(e) => setOccasionName(e.target.value)} placeholder="e.g. Friendsgiving" />
          </div>
          <div className="field">
            <label htmlFor={`draw-date-${group.id}`}>Date</label>
            <input id={`draw-date-${group.id}`} type="date" value={date} min={dayFromNow()} max={dayFromNow(365)} onChange={(e) => setDate(e.target.value)} />
          </div>
        </>
      )}
      <div className="field">
        <span className="fieldlabel">Who's taking part?</span>
        <PeoplePicker label="Who's taking part" people={people.map((p) => ({ ...p, name: name(p.id) }))} chosen={taking.map((p) => p.id)} onToggle={(id, on) => setOut(on ? out.filter((x) => x !== id) : [...out, id])} />
      </div>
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
            {taking.map((p) => (
              <option key={p.id} value={p.id}>
                {name(p.id)}
              </option>
            ))}
          </select>
          <span>and</span>
          <select aria-label="Second person" value={b} onChange={(e) => setB(e.target.value)}>
            <option value="">Choose someone</option>
            {taking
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
      {draw.drawn && confirm === null && changed && (
        <div className="stack">
          <p className="hint">As few people as possible get a new name. Only they get an email.</p>
          <button className="btn primary start" disabled={busy} onClick={() => run("POST")}>
            Save changes
          </button>
        </div>
      )}
      {!draw.drawn ? (
        <button className="btn primary start" disabled={busy} onClick={() => run("PUT")}>
          Draw names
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
