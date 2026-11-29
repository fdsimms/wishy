import { useEffect, useState } from "react";
import type { Group, Person } from "../../../shared/types.ts";
import { api, errorText } from "../api.ts";
import { Avatar, Sheet, filledIn, joinNames, useToast } from "../ui.tsx";

/** Your groups, and the ones you're in. A group can share everyone's lists with each other automatically. */
export function GroupsSheet({ startNew = false, onClose }: { startNew?: boolean; onClose: () => void }) {
  const toast = useToast();
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [people, setPeople] = useState<Person[]>([]);
  const [editing, setEditing] = useState<string | "new" | null>(startNew ? "new" : null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [inviting, setInviting] = useState<string | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api<Group[]>("GET", "/api/groups").then(setGroups, (e) => setError(errorText(e)));
    api<Person[]>("GET", "/api/people").then(setPeople, (e) => setError(errorText(e)));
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
      action={
        <button className="btn primary small" onClick={onClose}>
          Done
        </button>
      }
    >
      <p className="hint" style={{ margin: 0 }}>
        A group is a set of people, like Family. Turn on automatic sharing and everyone in it sees everyone else's lists, including new ones. Nobody sees what's been bought on their own list.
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
              <div className="hint">{g.autoShare ? "Everyone in it sees each other's lists." : "Just a shortcut for sharing your list. Nothing is shared automatically."}</div>
            </div>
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
                <button className="btn ghost small danger" onClick={() => setConfirmDelete(g.id)}>
                  Delete
                </button>
              </div>
            ) : (
              <div className="actions">
                <button className="btn small" onClick={() => act("POST", `/api/groups/${g.id}/leave`, `You left ${g.name}`)}>
                  Leave group
                </button>
              </div>
            )}
            {g.mine && inviting === g.id && (
              <InviteForm
                group={g}
                onInvited={(gs, who) => {
                  setGroups(gs);
                  toast(`${who} is in ${g.name}. They'll get an email.`);
                }}
              />
            )}
          </div>
        ),
      )}
      {groups && !groups.length && editing !== "new" && <p className="empty">No groups yet. Make one for the people you shop for together.</p>}
      {editing === "new" ? (
        <GroupForm people={people} onSaved={(gs) => { setGroups(gs); setEditing(null); toast("Group made"); }} onCancel={() => setEditing(null)} />
      ) : (
        <button className="btn" onClick={() => setEditing("new")}>
          New group
        </button>
      )}
      {error && <p className="error">{error}</p>}
    </Sheet>
  );
}

/** Adds someone by email, new to Wishy or not. They get an email that signs them in. */
function InviteForm({ group, onInvited }: { group: Group; onInvited: (g: Group[], who: string) => void }) {
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const emailId = `group-invite-email-${group.id}`;

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!filledIn(email, emailId, "Type their email address first.", setError)) return;
    setSending(true);
    setError("");
    try {
      onInvited(await api<Group[]>("POST", `/api/groups/${group.id}/invite`, { email, name }), name.trim() || email.trim());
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
      <button className="btn primary" disabled={sending}>
        {sending ? "Sending…" : `Add to ${group.name} and send an email`}
      </button>
      <span className="hint">
        The email has a link that signs them in.
        {group.autoShare ? " They'll see everyone's lists in the group, and everyone will see theirs." : ""}
      </span>
      {error && <p className="error">{error}</p>}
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
          people.map((p) => (
            <label key={p.id} className="check">
              <Avatar person={p} size={26} />
              <span className="spacer">{p.name}</span>
              <input type="checkbox" checked={ids.includes(p.id)} onChange={(e) => setIds(e.target.checked ? [...ids, p.id] : ids.filter((x) => x !== p.id))} />
            </label>
          ))
        ) : (
          <span className="hint">Nobody to pick yet. Make the group, then invite people by email.</span>
        )}
      </div>
      <label className="check">
        <input type="checkbox" checked={autoShare} onChange={(e) => setAutoShare(e.target.checked)} /> Share everyone's lists with each other automatically
      </label>
      {error && <p className="error">{error}</p>}
      <div className="actions">
        <button className="btn primary small">{group ? "Save group" : "Make group"}</button>
        <button type="button" className="btn ghost small" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
