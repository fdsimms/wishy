import { useEffect, useState } from "react";
import type { Group, Person } from "../../../shared/types.ts";
import { api, errorText } from "../api.ts";
import { Avatar } from "../papers.tsx";
import { PeopleShape } from "../sheetSkeletons.tsx";
import { PeoplePicker, SendItYourself, Sheet, filledIn, useMe, homeAddress, useToast } from "../ui.tsx";

/** What being in a group means, in a line. */
const about = (g: Group) =>
  g.asked
    ? "You see the lists of the people in it. They'll see yours once you join."
    : g.autoShare
      ? "Everyone in it sees each other's lists."
      : "A shortcut for sharing your list. Nothing is shared automatically.";

/** A group on Groups and sharing: what it does, and everyone in it by their paper. Whoever made it can change it, and anyone else can leave. */
export function GroupBlock({ group: g, onEdit, onChanged }: { group: Group; onEdit: () => void; onChanged: (groups: Group[]) => void }) {
  const me = useMe();
  const toast = useToast();
  const [error, setError] = useState("");
  const [leaving, setLeaving] = useState(false);
  const act = async (what: "join" | "leave", done: string) => {
    try {
      onChanged(await api<Group[]>("POST", `/api/groups/${g.id}/${what}`));
      toast(done);
    } catch (e) {
      setError(errorText(e));
    }
  };
  return (
    <section className="groupblock first">
      <div className="row">
        <div className="spacer">
          <h2>{g.name}</h2>
          <p className="lede">{about(g)}</p>
          {!g.mine && <p className="hint">{g.owner.name} made this group.</p>}
        </div>
        {g.mine && (
          <button className="btn small" onClick={onEdit} aria-label={`Edit ${g.name}`}>
            Edit
          </button>
        )}
      </div>
      <div className="members">
        {[g.owner, ...g.members].map((p) => (
          <span key={p.id} className="member">
            <Avatar person={p} size={50} />
            {p.id === me.id ? "You" : p.name}
          </span>
        ))}
      </div>
      {g.mine && !g.members.length && <p className="hint">It's just you so far. Choose Edit to add people.</p>}
      {g.asked && (
        <button className="btn primary small start" onClick={() => act("join", `You joined ${g.name}. Everyone in it can see your lists now.`)}>
          Join and share my lists
        </button>
      )}
      {!g.mine &&
        (leaving ? (
          <div className="inline-confirm">
            Leave {g.name}? {g.autoShare ? "You and the people in it stop seeing each other's lists, unless you shared them yourselves too." : "Nobody is taken off any list."}
            <div className="actions">
              <button className="btn small danger" onClick={() => act("leave", `You left ${g.name}`)}>
                Leave group
              </button>
              <button className="btn small" onClick={() => setLeaving(false)}>
                Stay in it
              </button>
            </div>
          </div>
        ) : (
          <button className="btn ghost small start" onClick={() => setLeaving(true)}>
            Leave this group
          </button>
        ))}
      {error && <p className="error">{error}</p>}
    </section>
  );
}

/** Makes a group, or changes one you made: its name, who's in it, inviting someone by email, drawing names, and deleting it. */
export function GroupSheet({ group, onChanged, onDraw, onClose }: { group?: Group; onChanged: (groups: Group[]) => void; onDraw: () => void; onClose: () => void }) {
  const toast = useToast();
  const [people, setPeople] = useState<Person[] | null>(null);
  const [name, setName] = useState(group?.name ?? "");
  const [ids, setIds] = useState<string[]>(group?.members.map((m) => m.id) ?? []);
  const [autoShare, setAutoShare] = useState(group?.autoShare ?? true);
  const [deleting, setDeleting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    // Someone whose list others look after can't be in a group.
    api<Person[]>("GET", "/api/people").then((ps) => setPeople(ps.filter((p) => !p.kept)), (e) => setError(errorText(e)));
  }, []);
  // Someone invited from this sheet is in the group now: a save after that mustn't take them back out.
  const members = group?.members.map((m) => m.id).join() ?? "";
  useEffect(() => setIds((prev) => [...new Set([...prev, ...members.split(",").filter(Boolean)])]), [members]);

  const save = async () => {
    if (!filledIn(name, "group-name", "Type a name for the group first, e.g. Family.", setError)) return;
    setSaving(true);
    setError("");
    try {
      onChanged(await api<Group[]>(group ? "PUT" : "POST", group ? `/api/groups/${group.id}` : "/api/groups", { name, userIds: ids, autoShare }));
      toast(group ? `Saved ${name.trim()}` : `You made the group ${name.trim()}`);
      onClose();
    } catch (err) {
      setSaving(false);
      setError(errorText(err));
    }
  };
  const remove = async () => {
    try {
      onChanged(await api<Group[]>("DELETE", `/api/groups/${group!.id}`));
      toast(`Deleted ${group!.name}`);
      onClose();
    } catch (err) {
      setError(errorText(err));
    }
  };
  // People already in the group come first, then everyone else you know.
  const pickable = [...(group?.members ?? []), ...(people ?? []).filter((p) => !group?.members.some((m) => m.id === p.id))];

  return (
    <Sheet
      title={group ? group.name : "Make a group"}
      onClose={onClose}
      action={
        <button className="btn primary" onClick={save} disabled={saving}>
          {group ? "Save" : "Make this group"}
        </button>
      }
    >
      <div className="field">
        <label htmlFor="group-name">Group name</label>
        <input id="group-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Family" />
      </div>
      <div className="field">
        <span className="fieldlabel">Who's in it?</span>
        {pickable.length > 0 && (
          <PeoplePicker label="Who's in it" people={pickable} chosen={ids} onToggle={(id, on) => setIds(on ? [...ids, id] : ids.filter((x) => x !== id))} />
        )}
        {!people && !error && <PeopleShape without={group?.members.map((m) => m.id)} under={pickable.length > 0} />}
        {people && !pickable.length && (
          <span className="hint">Nobody to pick yet. Make the group, then choose Edit to invite people by email.</span>
        )}
      </div>
      <label className="check">
        <input type="checkbox" checked={autoShare} onChange={(e) => setAutoShare(e.target.checked)} /> Share everyone's lists with each other
      </label>
      <p className="hint">New lists are shared too. Nobody sees what's been bought on their own list.</p>
      {error && <p className="error">{error}</p>}
      {group && (
        <>
          <div className="settings-block">
            <h3>Invite someone by email</h3>
            <InviteForm group={group} onInvited={onChanged} />
          </div>
          <div className="settings-block">
            <h3>Draw names</h3>
            <p className="hint">Like Secret Santa: everyone buys for one person.</p>
            <button className="btn start" onClick={onDraw}>
              Draw names
            </button>
          </div>
          <div className="settings-block">
            {deleting ? (
              <div className="inline-confirm">
                Delete {group.name}? {group.autoShare ? "Lists it shared stop being shared, unless you shared them yourself too." : "Nobody is taken off any list."}
                <div className="actions">
                  <button className="btn small danger" onClick={remove}>
                    Delete group
                  </button>
                  <button className="btn small" onClick={() => setDeleting(false)}>
                    Keep it
                  </button>
                </div>
              </div>
            ) : (
              <button className="btn ghost danger start" onClick={() => setDeleting(true)}>
                Delete this group
              </button>
            )}
          </div>
        </>
      )}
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
      {sent && <SendItYourself who={sent.who} message={`I've added you to my group "${group.name}" on Wishy, for sharing wishlists. Go to ${homeAddress()} and sign in with ${sent.email}.`} />}
    </form>
  );
}
