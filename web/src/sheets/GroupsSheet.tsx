import { useEffect, useState } from "react";
import type { Group, Person } from "../../../shared/types.ts";
import { api, errorText } from "../api.ts";
import { DrawForm } from "./DrawSheets.tsx";
import { Icon, PeoplePicker,SendItYourself, Sheet, filledIn, homeAddress, joinNames, useToast } from "../ui.tsx";

/** Your groups, and the ones you're in. A group can share everyone's lists with each other automatically. */
export function GroupsSheet({ onClose, openId = null }: { onClose: () => void; openId?: string | null }) {
  const toast = useToast();
  const [showing, setShowing] = useState<string | null>(openId);
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [people, setPeople] = useState<Person[]>([]);
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [inviting, setInviting] = useState<string | null>(null);
  const [drawing, setDrawing] = useState<string | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api<Group[]>("GET", "/api/groups").then(setGroups, (e) => setError(errorText(e)));
    // Someone whose list others look after can't be in a group.
    api<Person[]>("GET", "/api/people").then((ps) => setPeople(ps.filter((p) => !p.kept)), (e) => setError(errorText(e)));
  }, []);

  const act = async (method: string, path: string, done: string) => {
    try {
      setGroups(await api<Group[]>(method, path));
      setConfirmDelete(null);
      toast(done);
    } catch (e) {
      setError(errorText(e));
    }
  };

  return (
    <Sheet
      title="Groups"
      onClose={onClose}
      closeLabel="Close"
      action={
        <button className="btn primary" onClick={onClose}>
          Done
        </button>
      }
    >
      <p className="hint">
        A group is a set of people. Turn on automatic sharing and everyone in it sees everyone else's lists, including new ones. Nobody sees what's been bought on their own list.
      </p>
      {groups?.map((g) =>
        editing === g.id ? (
          <GroupForm key={g.id} group={g} people={people} onSaved={(gs) => { setGroups(gs); setEditing(null); toast(`Saved ${g.name}`); }} onCancel={() => setEditing(null)} />
        ) : (
          <div key={g.id} className="card stack">
            <div>
              <b>{g.name}</b>
              <div className="hint">
                {g.mine ? (g.members.length ? `You, ${joinNames(g.members)}` : "Just you so far") : `${g.owner.name}'s group: ${joinNames(g.members)}`}
              </div>
              <div className="hint">{g.asked ? "You see the lists of the people in it. They'll see yours once you join." : g.autoShare ? "Everyone in it sees each other's lists." : "Just a shortcut for sharing your list. Nothing is shared automatically."}</div>
            </div>
            <button className="btn ghost small" aria-expanded={showing === g.id} onClick={() => setShowing(showing === g.id ? null : g.id)}>
              <Icon name="users" size={15} /> {showing === g.id ? "Hide members" : "Show members"}
            </button>
            {showing === g.id && (
              <ul className="memberlist">
                <li>
                  {g.owner.name}
                  {g.mine ? " (you)" : " (made the group)"}
                </li>
                {g.members.map((m) => (
                  <li key={m.id}>{m.name}</li>
                ))}
              </ul>
            )}
            {g.mine && confirmDelete === g.id ? (
              <div className="inline-confirm">
                Delete {g.name}?{g.autoShare ? " Lists it shared stop being shared, unless you shared them yourself too." : " Nobody is taken off any list."}
                <div className="actions">
                  <button className="btn small danger" onClick={() => act("DELETE", `/api/groups/${g.id}`, `Deleted ${g.name}`)}>
                    Delete group
                  </button>
                  <button className="btn small" onClick={() => setConfirmDelete(null)}>
                    Keep it
                  </button>
                </div>
              </div>
            ) : g.mine ? (
              <div className="actions">
                <button className="btn small" onClick={() => setInviting(inviting === g.id ? null : g.id)}>
                  Invite by email
                </button>
                <button className="btn small" onClick={() => setEditing(g.id)}>
                  Edit group
                </button>
                <button className="btn small" aria-expanded={drawing === g.id} onClick={() => setDrawing(drawing === g.id ? null : g.id)}>
                  Secret Santa: draw names
                </button>
                <button className="btn ghost small danger" onClick={() => setConfirmDelete(g.id)}>
                  Delete
                </button>
              </div>
            ) : (
              <div className="actions">
                {g.asked && (
                  <button className="btn small" onClick={() => act("POST", `/api/groups/${g.id}/join`, `You joined ${g.name}. Everyone in it can see your lists now.`)}>
                    Join and share my lists
                  </button>
                )}
                <button className="btn small" onClick={() => act("POST", `/api/groups/${g.id}/leave`, `You left ${g.name}`)}>
                  Leave group
                </button>
              </div>
            )}
            {g.mine && drawing === g.id && <DrawForm group={g} />}
            {g.mine && inviting === g.id && (
              <InviteForm
                group={g}
                onInvited={(gs) => setGroups(gs)}
              />
            )}
          </div>
        ),
      )}
      {groups && !groups.length && editing !== "new" && <p className="empty">No groups yet. Make one for the people you shop for together.</p>}
      {editing === "new" ? (
        <GroupForm people={people} onSaved={(gs) => { setGroups(gs); setEditing(null); toast("Group made"); }} onCancel={() => setEditing(null)} />
      ) : (
        <button className="btn start" onClick={() => setEditing("new")}>
          New group
        </button>
      )}
      {error && <p className="error">{error}</p>}
    </Sheet>
  );
}

/** Adds someone by email, new to Wishy or not. They get an email that signs them in. */
function InviteForm({ group, onInvited }: { group: Group; onInvited: (g: Group[]) => void }) {
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState<{ who: string; email: string } | null>(null);
  const emailId = `group-invite-email-${group.id}`;

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!filledIn(email, emailId, "Type their email address first.", setError)) return;
    setSending(true);
    setError("");
    try {
      onInvited(await api<Group[]>("POST", `/api/groups/${group.id}/invite`, { email, name }));
      setSent({ who: name.trim() || email.trim(), email: email.trim() });
      setEmail("");
      setName("");
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSending(false);
    }
  };

  return (
    <form className="stack" onSubmit={send}>
      <div className="field">
        <label htmlFor={emailId}>Their email address</label>
        <input id={emailId} type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="nana@example.com" />
      </div>
      <div className="field">
        <label htmlFor={`${emailId}-name`}>Their name</label>
        <input id={`${emailId}-name`} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Nana" />
      </div>
      <button className="btn" disabled={sending}>
        {sending ? "Sending…" : `Add to ${group.name} and send an email`}
      </button>
      <span className="hint">
        The email has a link that signs them in.
        {group.autoShare ? " They'll see everyone's lists in the group, and everyone will see theirs." : ""}
      </span>
      {error && <p className="error">{error}</p>}
      {sent && <SendItYourself who={sent.who} message={`I've added you to my group "${group.name}" on Wishy, for sharing Christmas wishlists. Go to ${homeAddress()} and sign in with ${sent.email}.`} />}
    </form>
  );
}

function GroupForm({ group, people, onSaved, onCancel }: { group?: Group; people: Person[]; onSaved: (g: Group[]) => void; onCancel: () => void }) {
  const [name, setName] = useState(group?.name ?? "");
  const [ids, setIds] = useState<string[]>(group?.members.map((m) => m.id) ?? []);
  const [autoShare, setAutoShare] = useState(group?.autoShare ?? true);
  const [error, setError] = useState("");
  const inputId = `group-form-name-${group?.id ?? "new"}`;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!filledIn(name, inputId, "Type a name for the group first, e.g. Family.", setError)) return;
    try {
      onSaved(await api<Group[]>(group ? "PUT" : "POST", group ? `/api/groups/${group.id}` : "/api/groups", { name, userIds: ids, autoShare }));
    } catch (err) {
      setError(errorText(err));
    }
  };

  return (
    <form className="card stack" onSubmit={save}>
      <div className="field">
        <label htmlFor={inputId}>Group name</label>
        <input id={inputId} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Family" />
      </div>
      <div className="field">
        <span className="fieldlabel">Who's in it?</span>
        {people.length ? (
          <PeoplePicker label="Who's in it" people={people} chosen={ids} onToggle={(id, on) => setIds(on ? [...ids, id] : ids.filter((x) => x !== id))} />
        ) : (
          <span className="hint">Nobody to pick yet. Make the group, then invite people by email.</span>
        )}
      </div>
      <label className="check">
        <input type="checkbox" checked={autoShare} onChange={(e) => setAutoShare(e.target.checked)} /> Share everyone's lists with each other automatically
      </label>
      {error && <p className="error">{error}</p>}
      <div className="actions">
        <button className="btn small">{group ? "Save group" : "Make group"}</button>
        <button type="button" className="btn ghost small" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
