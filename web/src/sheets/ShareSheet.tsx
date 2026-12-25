import { useEffect, useState } from "react";
import type { Group, ListView, Person } from "../../../shared/types.ts";
import { api, errorText } from "../api.ts";
import { GroupsShape, PeopleShape } from "../sheetSkeletons.tsx";
import { Icon, PeoplePicker, PickRow, SendItYourself, Sheet, filledIn, homeAddress, joinNames, useToast } from "../ui.tsx";

/** Who the owner's list is shared with: people they already know on Wishy, plus invites by email. */
export function ShareSheet({ view, onChanged, onClose }: { view: ListView; onChanged: (v: ListView) => void; onClose: () => void }) {
  const toast = useToast();
  const [people, setPeople] = useState<Person[] | null>(null);
  const [loadedGroups, setGroups] = useState<Group[] | null>(null);
  const groups = loadedGroups ?? [];
  const [groupName, setGroupName] = useState("");
  const [autoShare, setAutoShare] = useState(false);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  // Who was just invited, for the message to send them yourself.
  const [sent, setSent] = useState<{ who: string; email: string } | null>(null);
  // Checkboxes show a change at once and go back only if the server refuses it.
  const [pending, setPending] = useState<string[] | null>(null);
  const shared = new Set(pending ?? view.people.map((p) => p.id));
  // People a group shares this list with stay on it until the group changes.
  const viaGroup = new Map(view.people.filter((p) => p.viaGroup).map((p) => [p.id, p.viaGroup!]));
  // On a list you look after for someone: the others who look after it stay on it, and it's theirs, not yours.
  const keepers = new Set(view.people.filter((p) => p.keeper).map((p) => p.id));
  const whose = view.isOwner ? "your list" : `${view.owner.name}'s list`;
  const myGroups = groups.filter((g) => g.mine);
  // Offer to save the people picked as a group only when they aren't one already.
  const sameAs = (g: Group) => g.members.length === shared.size && g.members.every((m) => shared.has(m.id));
  const isNewSet = !!loadedGroups && shared.size > 1 && !groups.some(sameAs);

  useEffect(() => {
    // Not the list's own person, and not anyone who doesn't use Wishy themselves.
    api<Person[]>("GET", "/api/people").then((ps) => setPeople(ps.filter((p) => !p.kept && p.id !== view.owner.id)), (e) => setError(errorText(e)));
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
    <Sheet
      title={`Who can see ${whose}`}
      onClose={onClose}
      closeLabel="Close"
      action={
        <button className="btn primary" onClick={onClose}>
          Done
        </button>
      }
    >
      <p className="hint">
        {view.isOwner
          ? "Everyone you check can see your list and what's been bought from it. You can't. Changes are saved as you make them."
          : `Everyone you check can see ${whose} and what's been bought from it. Changes are saved as you make them.`}
      </p>
      {!loadedGroups && !error && <GroupsShape note={(g) => joinNames(g.members)} checked={(g) => g.members.every((m) => shared.has(m.id))} />}
      {myGroups.length > 0 && (
        <div className="group picker" role="group" aria-label="Your groups">
          {myGroups.map((g) => (
            <PickRow
              key={g.id}
              lead={
                <span className="iconchip small" aria-hidden="true">
                  <Icon name="users" size={16} />
                </span>
              }
              name={g.name}
              note={joinNames(g.members)}
              checked={g.members.every((m) => shared.has(m.id))}
              onChange={(on) => toggleGroup(g, on)}
            />
          ))}
        </div>
      )}
      {!people && !error && <PeopleShape without={[view.owner.id]} chosen={shared} />}
      {people && people.length > 0 && (
        <PeoplePicker
          label="People"
          people={people.map((p) => ({
            ...p,
            note: keepers.has(p.id) ? "looks after this list" : viaGroup.has(p.id) ? `through ${viaGroup.get(p.id)}` : undefined,
            locked: viaGroup.has(p.id) || keepers.has(p.id),
          }))}
          chosen={shared}
          onToggle={toggle}
        />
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
        <button className="btn start" disabled={sending}>
          {sending ? "Sending…" : "Share and send an email"}
        </button>
        <span className="hint">The email has a link that signs them in and opens {whose}.</span>
      </form>
      {sent && <SendItYourself who={sent.who} message={`I've shared ${view.isOwner ? "my" : `${view.owner.name}'s`} wishlist with you on Wishy. Go to ${homeAddress()} and sign in with ${sent.email}.`} />}
      {isNewSet && (
        <details className="more">
          <summary>Save these {shared.size} people as a group</summary>
          <form className="stack" onSubmit={saveGroup}>
            <span className="hint">Next time, share with all of them in one tap.</span>
            <div className="row">
              <input id="group-name" aria-label="Group name" className="plain-input grow" value={groupName} onChange={(e) => setGroupName(e.target.value)} placeholder="Group name, e.g. Family" />
              <button className="btn small">Save group</button>
            </div>
            <label className="check">
              <input type="checkbox" checked={autoShare} onChange={(e) => setAutoShare(e.target.checked)} /> Share everyone's lists with each other automatically
            </label>
          </form>
        </details>
      )}
      {error && <p className="error">{error}</p>}
    </Sheet>
  );
}
