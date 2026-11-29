import { useEffect, useState } from "react";
import type { Group, ListView, Person } from "../../../shared/types.ts";
import { api, errorText } from "../api.ts";
import { Avatar, Sheet, filledIn, useToast } from "../ui.tsx";

/** Who the owner's list is shared with: people they already know on Wishy, plus invites by email. */
export function ShareSheet({ view, onChanged, onClose }: { view: ListView; onChanged: (v: ListView) => void; onClose: () => void }) {
  const toast = useToast();
  const [people, setPeople] = useState<Person[] | null>(null);
  const [groups, setGroups] = useState<Group[]>([]);
  const [groupName, setGroupName] = useState("");
  const [autoShare, setAutoShare] = useState(false);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  // Checkboxes show a change at once and go back only if the server refuses it.
  const [pending, setPending] = useState<string[] | null>(null);
  const shared = new Set(pending ?? view.people.map((p) => p.id));
  // People a group shares this list with stay on it until the group changes.
  const viaGroup = new Map(view.people.filter((p) => p.viaGroup).map((p) => [p.id, p.viaGroup!]));
  const myGroups = groups.filter((g) => g.mine);

  useEffect(() => {
    api<Person[]>("GET", "/api/people").then(setPeople, (e) => setError(errorText(e)));
  }, [view.people.length]);
  useEffect(() => {
    api<Group[]>("GET", "/api/groups").then(setGroups, (e) => setError(errorText(e)));
  }, []);

  const toggle = (id: string, on: boolean) => share(on ? [...shared, id] : [...shared].filter((x) => x !== id));

  /** Checking a group shares with everyone in it; unchecking stops sharing with all of them. */
  const toggleGroup = (g: Group, on: boolean) => {
    const members = g.members.map((m) => m.id);
    share(on ? [...new Set([...shared, ...members])] : [...shared].filter((x) => !members.includes(x)));
  };

  const saveGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!filledIn(groupName, "group-name", "Type a name for the group first, e.g. Family.", setError)) return;
    try {
      setGroups(await api<Group[]>("POST", "/api/groups", { name: groupName, userIds: [...shared], autoShare }));
      toast(autoShare ? `Saved the group ${groupName.trim()}. Everyone in it now sees each other's lists.` : `Saved the group ${groupName.trim()}`);
      setGroupName("");
      setAutoShare(false);
      onChanged(await api<ListView>("GET", `/api/lists/${view.id}`));
    } catch (err) {
      setError(errorText(err));
    }
  };

  const deleteGroup = async (g: Group) => {
    try {
      setGroups(await api<Group[]>("DELETE", `/api/groups/${g.id}`));
      toast(`Deleted the group ${g.name}. Nobody was taken off your list.`);
    } catch (err) {
      setError(errorText(err));
    }
  };

  const share = async (ids: string[]) => {
    setPending(ids);
    try {
      onChanged(await api<ListView>("PUT", `/api/lists/${view.id}/viewers`, { userIds: ids }));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setPending(null);
    }
  };

  const invite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!filledIn(email, "invite-email", "Type their email address first.", setError)) return;
    setSending(true);
    setError("");
    try {
      onChanged(await api<ListView>("POST", `/api/lists/${view.id}/invite`, { email, name }));
      toast(`Shared with ${name.trim() || email}. They'll get an email.`);
      setEmail("");
      setName("");
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSending(false);
    }
  };

  return (
    <Sheet
      title="Who can see your list"
      onClose={onClose}
      action={
        <button className="btn primary small" onClick={onClose}>
          Done
        </button>
      }
    >
      <p className="hint" style={{ margin: 0 }}>
        Everyone here can see your list and what's been bought from it. You can't.
      </p>
      {myGroups.length > 0 && (
        <div className="card">
          {myGroups.map((g) => (
            <div key={g.id} className="check">
              <input
                type="checkbox"
                id={`group-${g.id}`}
                checked={g.members.every((m) => shared.has(m.id))}
                onChange={(e) => toggleGroup(g, e.target.checked)}
              />
              <label htmlFor={`group-${g.id}`} className="spacer">
                <b>{g.name}</b>
                <span className="hint"> · {g.members.map((m) => m.name).join(", ")}</span>
              </label>
              <button className="btn ghost small danger" onClick={() => deleteGroup(g)}>
                Delete
              </button>
            </div>
          ))}
        </div>
      )}
      {people && people.length > 0 && (
        <div className="card">
          {people.map((p) => (
            <label key={p.id} className="check">
              <Avatar person={p} size={26} />
              <span className="spacer">{p.name}</span>
              {viaGroup.has(p.id) && <span className="hint">via {viaGroup.get(p.id)}</span>}
              <input type="checkbox" checked={shared.has(p.id)} disabled={viaGroup.has(p.id)} onChange={(e) => toggle(p.id, e.target.checked)} />
            </label>
          ))}
        </div>
      )}
      {shared.size > 1 && (
        <form className="field" onSubmit={saveGroup}>
          <label htmlFor="group-name">Save these {shared.size} people as a group</label>
          <div className="row">
            <input id="group-name" style={{ flex: 1, minWidth: 0 }} className="plain-input" value={groupName} onChange={(e) => setGroupName(e.target.value)} placeholder="Group name, e.g. Family" />
            <button className="btn small">
              Save group
            </button>
          </div>
          <label className="check">
            <input type="checkbox" checked={autoShare} onChange={(e) => setAutoShare(e.target.checked)} /> Share everyone's lists with each other automatically
          </label>
        </form>
      )}
      <form className="stack" onSubmit={invite}>
        <div className="field">
          <label htmlFor="invite-email">Share with someone new</label>
          <input id="invite-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Their email address" />
        </div>
        <div className="field">
          <label htmlFor="invite-name">Their name</label>
          <input id="invite-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Nana" />
        </div>
        <button className="btn" disabled={sending}>
          {sending ? "Sending…" : "Share and send an email"}
        </button>
        <span className="hint">The email has a link that signs them in and opens your list.</span>
      </form>
      {error && <p className="error">{error}</p>}
    </Sheet>
  );
}
