import { useEffect, useState } from "react";
import type { HomeView, ListView, Person } from "../../../shared/types.ts";
import { api, errorText } from "../api.ts";
import { go } from "../route.ts";
import { Avatar, Icon, PeoplePicker, Sheet, filledIn, useMe, useToast } from "../ui.tsx";

// Lists kept for someone who doesn't use Wishy themselves, like a young child or a grandparent. The people
// who look after the list add to it and share it, and see what's been bought, like everyone else.

/** Makes a list for someone who won't use Wishy, and opens it. */
export function NewKeptSheet({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const create = async () => {
    if (!filledIn(name, "kept-name", "Type their name first.", setError)) return;
    try {
      const { listId } = await api<{ listId: string }>("POST", "/api/kept", { name });
      onClose();
      go(`list/${listId}`);
    } catch (e) {
      setError(errorText(e));
    }
  };
  return (
    <Sheet
      title="A list for someone else"
      onClose={onClose}
      action={
        <button className="btn primary" onClick={create}>
          Make their list
        </button>
      }
    >
      <p className="hint">
        For someone who won't use Wishy themselves, like a young child or a grandparent. You add things to their list and share it with the family. You'll see
        what's been bought for them, like everyone you share it with.
      </p>
      <div className="field">
        <label htmlFor="kept-name">Who is the list for?</label>
        <input id="kept-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Lily" />
      </div>
      {error && <p className="error">{error}</p>}
    </Sheet>
  );
}

/** At the top of a list you look after: what that means, and its two main buttons. */
export function KeeperBanner({ name, onShare, onSettings }: { name: string; onShare: () => void; onSettings: () => void }) {
  return (
    <div className="banner">
      <Icon name="users" className="em" size={20} />
      <div className="banner-text">
        <p>
          <b>You look after {name}'s list.</b> You can add to it and share it, and you see what's been bought for {name}, like everyone else.
        </p>
        <div className="actions">
          <button className="btn small" onClick={onShare}>
            Share
          </button>
          <button className="btn small" onClick={onSettings}>
            Edit list
          </button>
        </div>
      </div>
    </div>
  );
}

/** "Lists you look after" on Home. */
export function KeptLists({ lists, onAdd }: { lists: HomeView["shared"]; onAdd: () => void }) {
  return (
    <div className="section">
      <div className="sechead">
        <h2>Lists you look after</h2>
        <button className="btn ghost small" onClick={onAdd}>
          Add someone
        </button>
      </div>
      {lists.length ? (
        <div className="group">
          {lists.map((l) => (
            <a key={l.id} className="listcard" href={`#/list/${l.id}`}>
              <Avatar person={l.owner} size={46} />
              <span className="meta">
                <h3>{l.owner.name}</h3>
                <span className="sub">
                  {l.title} · {l.itemCount === 0 ? "nothing on it yet" : l.availableCount === 0 ? "someone is getting every gift" : `${l.availableCount} of ${l.itemCount} still available`}
                </span>
                {l.itemCount > 0 && (
                  <div className="bar" role="img" aria-label={`${l.availableCount} of ${l.itemCount} still available`}>
                    <i style={{ width: `${(l.availableCount / l.itemCount) * 100}%` }} />
                  </div>
                )}
              </span>
              <Icon name="chevron-right" className="chev" size={18} />
            </a>
          ))}
        </div>
      ) : (
        <p className="hint">Make a list for someone who won't use Wishy themselves, like a young child or a grandparent.</p>
      )}
    </div>
  );
}

/** In Edit list, on a list you look after: invite the person it's for, so the list becomes theirs when they join. */
function InviteKept({ view, onChanged }: { view: ListView; onChanged: () => Promise<void> }) {
  const toast = useToast();
  const who = view.owner;
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const send = async () => {
    if (!filledIn(email, "kept-invite", "Type their email address first.", setError)) return;
    setBusy(true);
    setError("");
    try {
      await api("POST", `/api/kept/${who.id}/invite`, { email });
      setEmail("");
      await onChanged();
      toast("Invite sent");
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const cancel = async () => {
    try {
      await api("DELETE", `/api/kept/${who.id}/invite`);
      await onChanged();
      toast("Invite canceled");
    } catch (e) {
      setError(errorText(e));
    }
  };
  return (
    <div className="field">
      <label htmlFor="kept-invite">Invite {who.name} to Wishy</label>
      <span className="hint">
        When {who.name} joins, this list becomes theirs and everything on it shows as what they'd like. They won't see what's been bought, any ideas, or any comments
        until the day their list shows them what they were given, and ideas you saved stay private to you. You keep seeing the list, but you stop looking after it.
      </span>
      {view.offeredTo ? (
        <div className="row">
          <span className="grow">Invited {view.offeredTo}. The list stays yours until they accept it.</span>
          <button className="btn small" onClick={cancel}>
            Cancel invite
          </button>
        </div>
      ) : (
        <div className="row">
          <input id="kept-invite" className="grow" type="email" inputMode="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Their email address" />
          <button className="btn small" disabled={busy} onClick={send}>
            Send invite
          </button>
        </div>
      )}
      {error && <p className="error">{error}</p>}
    </div>
  );
}

/** On Home: a list someone has been keeping for you, for you to take over or leave. */
export function OfferedLists({ offers, onChanged }: { offers: HomeView["offers"]; onChanged: () => void }) {
  const toast = useToast();
  const [error, setError] = useState("");
  const answer = async (personId: string, accept: boolean) => {
    setError("");
    try {
      await api("POST", `/api/offers/${personId}/${accept ? "accept" : "decline"}`);
      toast(accept ? "The list is yours" : "You didn't take the list. Nothing changed.");
      onChanged();
    } catch (e) {
      setError(errorText(e));
    }
  };
  return (
    <>
      {offers.map((o) => (
        <div className="card callout" key={o.personId}>
          <h3>{o.from} started a list for you</h3>
          <p className="hint">Take it to make it yours. You can change anything on it, and you choose who sees it. {o.from} can still see it.</p>
          <div className="actions">
            <button className="btn primary" onClick={() => answer(o.personId, true)}>
              Take my list
            </button>
            <button className="btn ghost" onClick={() => answer(o.personId, false)}>
              No thanks
            </button>
          </div>
        </div>
      ))}
      {error && <p className="error">{error}</p>}
    </>
  );
}

/** In Edit list, on a list you look after: their name, who else looks after it, and taking them off Wishy. */
export function KeptSettings({ view, onChanged }: { view: ListView; onChanged: (v: ListView) => void }) {
  const me = useMe();
  const toast = useToast();
  const who = view.owner;
  const [people, setPeople] = useState<Person[]>([]);
  const [keepers, setKeepers] = useState<string[]>(() => [me.id, ...view.people.filter((p) => p.keeper).map((p) => p.id)]);
  const [name, setName] = useState(who.name);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    api<Person[]>("GET", "/api/people").then((ps) => setPeople(ps.filter((p) => !p.kept)), () => {});
  }, []);

  const reload = async () => onChanged(await api<ListView>("GET", `/api/lists/${view.id}`));
  const saveKeepers = async (ids: string[]) => {
    const was = keepers;
    setKeepers(ids);
    setError("");
    try {
      await api("PUT", `/api/kept/${who.id}/keepers`, { userIds: ids });
      await reload();
    } catch (e) {
      setKeepers(was);
      setError(errorText(e));
    }
  };
  const rename = async () => {
    if (!filledIn(name, "kept-rename", "Type their name first.", setError)) return;
    try {
      await api("PATCH", `/api/kept/${who.id}`, { name });
      await reload();
      toast("Saved");
    } catch (e) {
      setError(errorText(e));
    }
  };
  const remove = async () => {
    try {
      await api("DELETE", `/api/kept/${who.id}`);
      toast(`Took ${who.name} off Wishy`);
      go("");
    } catch (e) {
      setError(errorText(e));
    }
  };

  return (
    <>
      <div className="field">
        <label htmlFor="kept-rename">Their name</label>
        <div className="row">
          <input id="kept-rename" className="grow" value={name} onChange={(e) => setName(e.target.value)} />
          {name.trim() !== who.name && (
            <button className="btn small" onClick={rename}>
              Save name
            </button>
          )}
        </div>
      </div>
      <div className="field">
        <span className="fieldlabel">Who looks after {who.name}'s list</span>
        <span className="hint">They can add to it and share it. Changes are saved as you make them.</span>
        <PeoplePicker
          label={`Who looks after ${who.name}'s list`}
          people={[{ id: me.id, name: `${me.name} (you)` }, ...people]}
          chosen={keepers}
          onToggle={(id, on) => saveKeepers(on ? [...keepers, id] : keepers.filter((x) => x !== id))}
        />
      </div>
      <InviteKept view={view} onChanged={reload} />
      <div className="field">
        <span className="fieldlabel">Take {who.name} off Wishy</span>
        {confirm ? (
          <div className="inline-confirm">
            This deletes all of {who.name}'s lists, for everyone they're shared with. Anyone who marked gifts on them gets an email listing what they'd marked. This
            can't be undone.
            <div className="actions">
              <button className="btn small danger" onClick={remove}>
                Take {who.name} off Wishy
              </button>
              <button className="btn small" onClick={() => setConfirm(false)}>
                Keep {who.name}
              </button>
            </div>
          </div>
        ) : (
          <button className="btn ghost small danger start" onClick={() => setConfirm(true)}>
            Take {who.name} off Wishy
          </button>
        )}
      </div>
      {error && <p className="error">{error}</p>}
    </>
  );
}
