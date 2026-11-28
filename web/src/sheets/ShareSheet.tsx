import { useEffect, useState } from "react";
import type { ListView, Person } from "../../../shared/types.ts";
import { api, errorText } from "../api.ts";
import { Avatar, Sheet, useToast } from "../ui.tsx";

/** Who the owner's list is shared with: people they already know on Wishy, plus invites by email. */
export function ShareSheet({ view, onChanged, onClose }: { view: ListView; onChanged: (v: ListView) => void; onClose: () => void }) {
  const toast = useToast();
  const [people, setPeople] = useState<Person[] | null>(null);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const shared = new Set(view.people.map((p) => p.id));

  useEffect(() => {
    api<Person[]>("GET", "/api/people").then(setPeople, (e) => setError(errorText(e)));
  }, [view.people.length]);

  const toggle = async (id: string, on: boolean) => {
    const ids = on ? [...shared, id] : [...shared].filter((x) => x !== id);
    try {
      onChanged(await api<ListView>("PUT", `/api/lists/${view.id}/viewers`, { userIds: ids }));
    } catch (e) {
      setError(errorText(e));
    }
  };

  const invite = async (e: React.FormEvent) => {
    e.preventDefault();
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
      {people && people.length > 0 && (
        <div className="card">
          {people.map((p) => (
            <label key={p.id} className="check">
              <Avatar person={p} size={26} />
              <span className="spacer">{p.name}</span>
              <input type="checkbox" checked={shared.has(p.id)} onChange={(e) => toggle(p.id, e.target.checked)} />
            </label>
          ))}
        </div>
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
        <button className="btn" disabled={sending || !email.trim()}>
          {sending ? "Sending…" : "Share and send an email"}
        </button>
        <span className="hint">The email has a link that signs them in and opens your list.</span>
      </form>
      {error && <p className="error">{error}</p>}
    </Sheet>
  );
}
