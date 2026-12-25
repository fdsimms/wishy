import { useState } from "react";
import { PLAN_MAX, type PlanAsk, type PlanBringing, type PlanNeed, type PlanPerson, type PlanView } from "../../../shared/plans.ts";
import { api, errorText } from "../api.ts";
import { Avatar } from "../papers.tsx";
import { Choices, HowMany, PlanFields, speaksFor } from "../PlanParts.tsx";
import { and, inviteMessage, nameOf, saysBringing } from "../planText.ts";
import { Icon, PickRow, Sheet, filledIn, homeAddress, useToast } from "../ui.tsx";

// What opens over a plan: bringing something, changing the list, the people on it, the plan itself and its link. Adding to
// the list is in PlanAddSheets.tsx, asking people to bring things in PlanAskSheets.tsx, and inviting people on Wishy in
// PlanInviteSheet.tsx. Each saves for itself and hands back the plan as the server has it now.

export interface SheetProps {
  view: PlanView;
  onSaved: (v: PlanView) => void;
  onClose: () => void;
}

/** Saves, one request at a time, and closes; a refusal stays in the sheet as `error`. */
export function useSave({ view, onSaved, onClose }: SheetProps) {
  const toast = useToast();
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const save = async (requests: [method: string, path: string, body?: unknown][], said?: string, stay = false): Promise<boolean> => {
    setSaving(true);
    setError("");
    try {
      let latest: PlanView | undefined;
      for (const [method, path, body] of requests) latest = await api<PlanView>(method, `/api/plans/${view.id}${path}`, body);
      if (latest) onSaved(latest);
      if (said) toast(said);
      if (!stay) onClose();
      return true;
    } catch (e) {
      setError(errorText(e));
      return false;
    } finally {
      setSaving(false);
    }
  };
  return { save, saving, error, setError };
}

/**
 * "I'll bring it" when there's something to ask first (what the dish is, how many), or something that isn't on the list.
 * `ask`: the organizer asked you to bring it, and this is your yes.
 */
export function BringSheet({ need, ask, ...props }: SheetProps & { need?: PlanNeed; ask?: PlanAsk }) {
  const { view, onClose } = props;
  const { save, saving, error, setError } = useSave(props);
  const [what, setWhat] = useState("");
  const [qty, setQty] = useState(String(ask?.qty ?? 1));
  const [who, setWho] = useState(view.me);
  const mine = ask ? [] : speaksFor(view);
  const asks = !need || need.asks;
  const most = ask?.qty ?? need?.left ?? 1;
  const submit = () => {
    if (!need && !filledIn(what, "bring-what", "Type what you're bringing.", setError)) return;
    const bring = { what, qty: Number(qty) || 1 };
    void save([ask ? ["POST", `/asks/${ask.id}/answer`, { yes: true, ...bring }] : ["POST", "/bringing", { needId: need?.id, personId: who, ...bring }]], "Thanks! Everyone can see it on the list.");
  };
  return (
    <Sheet
      title={need?.title ?? "Something else"}
      onClose={onClose}
      action={
        <button className="btn primary" onClick={submit} disabled={saving}>
          {who === view.me ? "I'll bring it" : `${mine.find((m) => m.value === who)?.label} will bring it`}
        </button>
      }
    >
      {need?.note && <p className="lede">{need.note}</p>}
      {asks && (
        <div className="field">
          <label htmlFor="bring-what">{who === view.me ? "What are you bringing?" : "What are they bringing?"}{need ? " (optional)" : ""}</label>
          <input id="bring-what" autoFocus maxLength={PLAN_MAX.what} placeholder={need ? exampleOf(need.title) : "e.g. garlic bread"} value={what} onChange={(e) => setWhat(e.target.value)} />
          {need && <span className="hint">You can leave this blank and fill it in later.</span>}
        </div>
      )}
      {need && !need.asks && most > 1 && <HowMany id="bring-qty" label="How many can you bring?" value={qty} max={most} onChange={setQty} />}
      {mine.length > 1 && <Choices label="Who's bringing it?" value={who} options={mine} onPick={setWho} />}
      {error && <p className="error">{error}</p>}
    </Sheet>
  );
}
/** An example for what someone's bringing that fits the thing on the list. */
const exampleOf = (title: string) =>
  /side/i.test(title) ? "e.g. potato salad" : /dessert/i.test(title) ? "e.g. pecan pie" : /drink/i.test(title) ? "e.g. lemonade" : /breakfast/i.test(title) ? "e.g. pancakes" : /lunch/i.test(title) ? "e.g. sandwiches" : "e.g. lasagna";

/** Something being brought: change it, say who it's from, or stop bringing it. Somebody else's can only be joined in on. */
export function BringingSheet({ bringing: b, onNeed, ...props }: SheetProps & { bringing: PlanBringing; onNeed: (n: PlanNeed) => void }) {
  const { view, onClose } = props;
  const { save, saving, error, setError } = useSave(props);
  const need = view.needs.find((n) => n.id === b.needId);
  const mine = speaksFor(view);
  const before = mine.filter((m) => b.by.includes(m.value)).map((m) => m.value);
  const [what, setWhat] = useState(b.what);
  const [qty, setQty] = useState(String(b.qty));
  const [who, setWho] = useState(before);
  const title = nameOf(b, view.needs);
  const change = need?.canChange && (
    <button className="btn ghost start" onClick={() => onNeed(need)}>
      Change “{need.title}” on the list
    </button>
  );

  if (!before.length)
    return (
      <Sheet
        title={title}
        onClose={onClose}
        closeLabel="Close"
        action={
          !view.over && (
            <button className="btn primary" disabled={saving} onClick={() => save([["POST", `/bringing/${b.id}/people`, {}]], "Thanks! It says you're bringing it together.")}>
              I'm bringing it too
            </button>
          )
        }
      >
        <p>{saysBringing(b, view)}.</p>
        {need?.note && <p className="lede">{need.note}</p>}
        {change}
        {error && <p className="error">{error}</p>}
      </Sheet>
    );

  const room = need ? need.left + b.qty : 1;
  const submit = () => {
    if (!need && !filledIn(what, "bringing-what", "Type what you're bringing.", setError)) return;
    if (!who.length) return setError("Pick who's bringing it. If nobody is, take it off with the button below.");
    void save([
      ["PATCH", `/bringing/${b.id}`, { what, qty: Number(qty) || 1 }],
      ...who.filter((id) => !before.includes(id)).map((id): [string, string, unknown] => ["POST", `/bringing/${b.id}/people`, { personId: id }]),
      ...before.filter((id) => !who.includes(id)).map((id): [string, string] => ["DELETE", `/bringing/${b.id}/people/${id}`]),
    ], "Saved");
  };
  return (
    <Sheet
      title={title}
      onClose={onClose}
      action={
        <button className="btn primary" onClick={submit} disabled={saving}>
          Save
        </button>
      }
    >
      {need?.note && <p className="lede">{need.note}</p>}
      {(!need || need.asks || b.what) && (
        <div className="field">
          <label htmlFor="bringing-what">What is it?{need ? " (optional)" : ""}</label>
          <input id="bringing-what" maxLength={PLAN_MAX.what} placeholder={need ? exampleOf(need.title) : "e.g. garlic bread"} value={what} onChange={(e) => setWhat(e.target.value)} />
        </div>
      )}
      {need && !need.asks && room > 1 && <HowMany id="bringing-qty" value={qty} max={room} onChange={setQty} />}
      {mine.length > 1 && (
        <div className="field">
          <span className="fieldlabel">Who's bringing it?</span>
          <div className="group picker" role="group" aria-label="Who's bringing it?">
            {mine.map((m) => (
              <PickRow key={m.value} lead={<Avatar person={view.people.find((p) => p.id === m.value)!} size={36} />} name={m.label} checked={who.includes(m.value)} onChange={(on) => setWho(on ? [...who, m.value] : who.filter((x) => x !== m.value))} />
            ))}
          </div>
        </div>
      )}
      {error && <p className="error">{error}</p>}
      <div className="remove-zone">
        {change}
        <button className="btn ghost danger start" disabled={saving} onClick={() => save(before.map((id) => ["DELETE", `/bringing/${b.id}/people/${id}`]), need ? "OK. It's back on the list for someone else." : "OK. It's off the list.")}>
          {before.length === 1 && before[0] !== view.me ? `${mine.find((m) => m.value === before[0])?.label} isn't bringing it` : "I'm not bringing it"}
        </button>
      </div>
    </Sheet>
  );
}

/** Changes something the plan needs, or takes it off the list. `onAsk`: picks someone to ask to bring it. */
export function NeedSheet({ need, onAsk, ...props }: SheetProps & { need: PlanNeed; onAsk?: () => void }) {
  const { view, onClose } = props;
  const { save, saving, error, setError } = useSave(props);
  const [title, setTitle] = useState(need.title);
  const [qty, setQty] = useState(String(need.qty));
  const [note, setNote] = useState(need.note);
  const [asks, setAsks] = useState(need.asks);
  const [removing, setRemoving] = useState(false);
  const bringing = view.bringing.filter((b) => b.needId === need.id);
  const submit = () => {
    if (!filledIn(title, "need-title", "Type what you need.", setError)) return;
    void save([["PATCH", `/needs/${need.id}`, { title, qty, note, asks }]], "Saved");
  };
  return (
    <Sheet
      title="Change what we need"
      onClose={onClose}
      action={
        <button className="btn primary" onClick={submit} disabled={saving}>
          Save
        </button>
      }
    >
      <div className="field">
        <label htmlFor="need-title">What do we need?</label>
        <input id="need-title" maxLength={PLAN_MAX.need} placeholder="e.g. side dish" value={title} onChange={(e) => setTitle(e.target.value)} />
      </div>
      <HowMany id="need-qty" value={qty} max={99} onChange={setQty} />
      <div className="field">
        <label htmlFor="need-note">Note (optional)</label>
        <input id="need-note" maxLength={PLAN_MAX.note} placeholder="e.g. enough for 6 people" value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      <label className="check">
        <input type="checkbox" checked={asks} onChange={(e) => setAsks(e.target.checked)} />
        <span>Ask each person what theirs is, e.g. which dish</span>
      </label>
      {onAsk && need.left > 0 && (
        <button className="btn start" onClick={onAsk}>
          Ask someone to bring it
        </button>
      )}
      {error && <p className="error">{error}</p>}
      <div className="remove-zone">
        {removing ? (
          <div className="inline-confirm">
            <p>
              Take {need.title} off the list?
              {bringing.length > 0 && ` ${bringing.map((b) => saysBringing(b, view)).join(", and ")}, so that moves to Extras.`}
            </p>
            <div className="actions">
              <button className="btn small danger" disabled={saving} onClick={() => save([["DELETE", `/needs/${need.id}`]], `${need.title} is off the list`)}>
                Take it off
              </button>
              <button className="btn small" onClick={() => setRemoving(false)}>
                Keep it
              </button>
            </div>
          </div>
        ) : (
          <button className="btn ghost danger start" onClick={() => setRemoving(true)}>
            We don't need this
          </button>
        )}
      </div>
    </Sheet>
  );
}

/** A row with an X to take it off. */
export const Removable = ({ title, note, label, disabled, onRemove }: { title: string; note?: string; label: string; disabled?: boolean; onRemove?: () => void }) => (
  <div className="removable">
    <span className="spacer">
      <span>{title}</span>
      {note && <span className="hint">{note}</span>}
    </span>
    {onRemove && (
      <button className="sheet-x" aria-label={label} disabled={disabled} onClick={onRemove}>
        <Icon name="close" size={22} />
      </button>
    )}
  </div>
);

/** Someone on the plan: what they can't eat, their name if it isn't from an account, and taking them off. */
export function PersonSheet({ person: p, ...props }: SheetProps & { person: PlanPerson }) {
  const { view, onClose } = props;
  const { save, saving, error, setError } = useSave(props);
  const [name, setName] = useState(p.name);
  const [food, setFood] = useState(p.food);
  const [removing, setRemoving] = useState(false);
  const me = p.id === view.me;
  const submit = () => {
    if (p.renamable && !filledIn(name, "person-name", "Type a name so people know who it is.", setError)) return;
    void save([["PATCH", `/people/${p.id}`, { food, ...(p.renamable ? { name } : {}) }]], "Saved");
  };
  return (
    <Sheet
      title={me ? "About you" : p.name}
      onClose={onClose}
      closeLabel={p.yours ? "Cancel" : "Close"}
      action={
        p.yours && (
          <button className="btn primary" onClick={submit} disabled={saving}>
            Save
          </button>
        )
      }
    >
      {p.yours && (
        <div className="field">
          <label htmlFor="person-food">{me ? "Is there anything you can't eat? (optional)" : `Is there anything ${p.name} can't eat? (optional)`}</label>
          <input id="person-food" maxLength={PLAN_MAX.food} placeholder="e.g. nuts" value={food} onChange={(e) => setFood(e.target.value)} />
          <span className="hint">Everyone on this plan sees it.</span>
        </div>
      )}
      {p.renamable && (
        <div className="field">
          <label htmlFor="person-name">{me ? "Your name" : "Their name"}</label>
          <input id="person-name" maxLength={PLAN_MAX.name} value={name} onChange={(e) => setName(e.target.value)} />
        </div>
      )}
      {error && <p className="error">{error}</p>}
      {p.removable && !me && (
        <div className={p.yours ? "remove-zone" : ""}>
          {removing ? (
            <div className="inline-confirm">
              <p>
                Take {p.name} off this plan?{!p.coming && ` What only ${p.name} was bringing goes back on the list.`}
              </p>
              <div className="actions">
                <button className="btn small danger" disabled={saving} onClick={() => save([["DELETE", `/people/${p.id}`]], `${p.name} is off the plan`)}>
                  Take off
                </button>
                <button className="btn small" onClick={() => setRemoving(false)}>
                  Keep on it
                </button>
              </div>
            </div>
          ) : (
            <button className="btn ghost danger start" onClick={() => setRemoving(true)}>
              {p.coming ? `Take ${p.name} off the plan` : `${p.name} isn't coming`}
            </button>
          )}
        </div>
      )}
    </Sheet>
  );
}

/** Puts someone on the plan who won't open the link themselves. */
export function AddPersonSheet(props: SheetProps) {
  const { view, onClose } = props;
  const { save, saving, error, setError } = useSave(props);
  const [name, setName] = useState("");
  const submit = () => {
    if (!filledIn(name, "add-person", "Type their name.", setError)) return;
    void save([["POST", "/people", { name }]], `${name.trim()} is on the plan`);
  };
  return (
    <Sheet
      title="Add someone"
      onClose={onClose}
      action={
        <button className="btn primary" onClick={submit} disabled={saving}>
          Add them
        </button>
      }
    >
      <p className="lede">For someone who won't open the link themselves, e.g. a child. You say what they're bringing. Send everyone else the link.</p>
      {view.canAdd.length > 0 && (
        <div className="field">
          <span className="fieldlabel">People you look after on Wishy</span>
          <div className="group">
            {view.canAdd.map((p) => (
              <button key={p.id} className="linkrow" disabled={saving} onClick={() => save([["POST", "/people", { keptId: p.id }]], `${p.name} is on the plan`)}>
                <Avatar person={p} size={36} />
                <span className="spacer linkrow-t">Add {p.name}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="field">
        <label htmlFor="add-person">{view.canAdd.length ? "Or someone else's name" : "Their name"}</label>
        <input id="add-person" autoFocus={!view.canAdd.length} maxLength={PLAN_MAX.name} placeholder="e.g. Grandpa" value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      {error && <p className="error">{error}</p>}
    </Sheet>
  );
}

/** Changes what the plan is called, when and where it is, or deletes it. Only for whoever is organizing it. */
export function EditPlanSheet({ onDeleted, ...props }: SheetProps & { onDeleted: () => void }) {
  const { view, onClose } = props;
  const { save, saving, error, setError } = useSave(props);
  const toast = useToast();
  const [draft, setDraft] = useState({ title: view.title, startsOn: view.startsOn, endsOn: view.endsOn, startsAt: view.startsAt ?? "", place: view.place ?? "", details: view.details });
  const [deleting, setDeleting] = useState(false);
  const submit = () => {
    if (!filledIn(draft.title, "plan-title", "Type what it is.", setError)) return;
    void save([["PATCH", "", draft]], "Saved");
  };
  const remove = async () => {
    try {
      await api("DELETE", `/api/plans/${view.id}`);
      toast(`${view.title} is deleted`);
      onDeleted();
    } catch (e) {
      setError(errorText(e));
    }
  };
  return (
    <Sheet
      title="Change this plan"
      onClose={onClose}
      action={
        <button className="btn primary" onClick={submit} disabled={saving}>
          Save
        </button>
      }
    >
      <PlanFields draft={draft} onChange={setDraft} example="e.g. Lake trip" />
      {error && <p className="error">{error}</p>}
      <div className="remove-zone">
        {deleting ? (
          <div className="inline-confirm">
            <p>Delete {view.title}? Everyone on it loses the list, and you can't get it back.</p>
            <div className="actions">
              <button className="btn small danger" onClick={remove}>
                Delete plan
              </button>
              <button className="btn small" onClick={() => setDeleting(false)}>
                Keep it
              </button>
            </div>
          </div>
        ) : (
          <button className="btn ghost danger start" onClick={() => setDeleting(true)}>
            Delete this plan
          </button>
        )}
      </div>
    </Sheet>
  );
}

/** "I can't come". They stay on the plan as someone who can't, so nobody has to ask them again. */
export function CantComeSheet(props: SheetProps) {
  const { view, onClose } = props;
  const { save, saving, error } = useSave(props);
  const added = view.people.filter((p) => p.added && p.packs && !p.coming);
  return (
    <Sheet
      title="Can't come?"
      onClose={onClose}
      action={
        <button className="btn primary" disabled={saving} onClick={() => save([["PUT", "/coming", { coming: false }]], "OK. Everyone can see you can't come.")}>
          I can't come
        </button>
      }
    >
      <p>Everyone will see that you can't come{added.length > 0 && `, and ${and(added.map((p) => p.name))} too`}. What only you were bringing goes back on the list for someone else.</p>
      <p className="lede">If that changes, open this plan again and say you're coming.</p>
      {error && <p className="error">{error}</p>}
    </Sheet>
  );
}

/** The plan's link: send it, and for whoever is organizing, turn it off or make a new one. `onPeople`: invites people already on Wishy instead. */
export function SharePlanSheet({ onPeople, ...props }: SheetProps & { onPeople?: () => void }) {
  const { view, onClose } = props;
  const { save, saving, error, setError } = useSave(props);
  const toast = useToast();
  const [copied, setCopied] = useState(false);
  const [changing, setChanging] = useState(false);
  const organizer = view.people.find((p) => p.organizer)?.name ?? "whoever is organizing it";
  const url = `${homeAddress()}#/join/${view.link}`;
  const message = inviteMessage(view, url);
  const canShare = typeof navigator.share === "function";
  const copy = () =>
    navigator.clipboard.writeText(message).then(
      () => setCopied(true),
      () => setError("Couldn't copy it. Press on the message to select it, then copy."),
    );
  // Closed without sending is fine too.
  const send = () => navigator.share({ text: message }).catch(() => {});
  const relink = async (on: boolean) => {
    if (await save([["PUT", "/link", { on }]], undefined, true)) {
      setChanging(false);
      setCopied(false);
      toast(on ? "There's a new link to send" : "The link is off");
    }
  };

  const people = onPeople && (
    <button className="linkrow add" onClick={onPeople}>
      <Icon name="users" size={22} />
      <span className="spacer">
        <span className="linkrow-t">Invite people already on Wishy</span>
        <span className="hint">They get an email and say if they're coming.</span>
      </span>
      <Icon name="chevron-right" className="chev" />
    </button>
  );

  if (!view.link)
    return (
      <Sheet
        title="Invite people"
        onClose={onClose}
        closeLabel="Close"
        action={
          view.organizer && (
            <button className="btn primary" disabled={saving} onClick={() => relink(true)}>
              Make a new link
            </button>
          )
        }
      >
        {people}
        <p>{view.organizer ? "The link is off, so nobody new can join. Everyone who has joined is still on the plan." : `The link is off. Ask ${organizer} to turn it back on.`}</p>
        {error && <p className="error">{error}</p>}
      </Sheet>
    );
  return (
    <Sheet
      title="Invite people"
      onClose={onClose}
      closeLabel="Close"
      action={
        <button className="btn primary" onClick={canShare ? send : copy}>
          {canShare ? "Send this message" : copied ? "Copied" : "Copy this message"}
        </button>
      }
    >
      {people}
      <p>{people ? "Send this to anyone else." : "Send this to everyone who's coming."} They only need to type their name. They don't need an account.</p>
      <p className="message planmessage">{message}</p>
      {canShare && (
        <button className="btn start" onClick={copy}>
          {copied ? "Copied" : "Copy it instead"}
        </button>
      )}
      <p className="hint">Anyone with this link can see this plan. It doesn't show anyone's wishlist.</p>
      {error && <p className="error">{error}</p>}
      {view.organizer && (
        <div className="remove-zone">
          {changing ? (
            <div className="inline-confirm">
              <p>The link you've sent stops working. Everyone who has joined stays on the plan.</p>
              <div className="actions">
                <button className="btn small" disabled={saving} onClick={() => relink(true)}>
                  Make a new link
                </button>
                <button className="btn small" disabled={saving} onClick={() => relink(false)}>
                  Turn the link off
                </button>
                <button className="btn small ghost" onClick={() => setChanging(false)}>
                  Keep this link
                </button>
              </div>
            </div>
          ) : (
            <button className="btn ghost start" onClick={() => setChanging(true)}>
              Stop this link from working
            </button>
          )}
        </div>
      )}
    </Sheet>
  );
}
