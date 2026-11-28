import { useEffect, useRef, useState } from "react";
import type { Claim, Item, ListView } from "../../../shared/types.ts";
import { api, errorText } from "../api.ts";
import { Avatar, EyeOffIcon, GiftIcon, PRIORITY_LABEL, TopBar, joinNames, longDate, money, useMe, useToast } from "../ui.tsx";
import { ItemSheet } from "../sheets/ItemSheet.tsx";
import { ShareSheet } from "../sheets/ShareSheet.tsx";
import { OffListSheet, IdeaSheet } from "../sheets/GiftSheets.tsx";
import { ListSettingsSheet } from "../sheets/ListSettingsSheet.tsx";

type SheetState = { kind: "item"; item?: Item } | { kind: "share" } | { kind: "offlist" } | { kind: "idea" } | { kind: "settings" } | null;

export function ListScreen({ id }: { id: string }) {
  const me = useMe();
  const toast = useToast();
  const [view, setView] = useState<ListView | null>(null);
  const [error, setError] = useState("");
  const [sheet, setSheet] = useState<SheetState>(null);
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  const busy = useRef(false);

  useEffect(() => {
    api<ListView>("GET", `/api/lists/${id}`).then(setView, (e) => setError(errorText(e)));
  }, [id]);

  /** Runs a change that answers with the list, one at a time so a double tap doesn't claim twice. */
  const run = async (method: string, path: string, body?: unknown, done?: string) => {
    if (busy.current) return;
    busy.current = true;
    try {
      const next = await api<ListView>(method, path, body);
      if (next.id === id) setView(next);
      if (done) toast(done);
    } catch (e) {
      toast(errorText(e));
      // Someone else may have changed the list; show it as it is now.
      api<ListView>("GET", `/api/lists/${id}`).then(setView, () => {});
    } finally {
      busy.current = false;
    }
  };

  if (error)
    return (
      <>
        <TopBar back />
        <p className="error">{error}</p>
      </>
    );
  if (!view)
    return (
      <>
        <TopBar back />
        <p className="empty">Loading…</p>
      </>
    );

  const owner = view.isOwner;
  const ownerName = view.owner.name;

  return (
    <>
      <TopBar back />
      {owner ? (
        <div className="row" style={{ marginTop: 4, alignItems: "flex-start" }}>
          <div className="spacer">
            <h1>Your list</h1>
            <p className="hint" style={{ margin: "4px 0 0" }}>
              {view.title}
            </p>
          </div>
          <button className="btn small" onClick={() => setSheet({ kind: "settings" })}>
            Edit list
          </button>
        </div>
      ) : (
        <div className="row" style={{ marginTop: 4 }}>
          <Avatar person={view.owner} />
          <div>
            <h1>{ownerName}'s list</h1>
            <p className="hint" style={{ margin: "2px 0 0" }}>
              {view.title}
            </p>
          </div>
        </div>
      )}

      <div className="stack" style={{ marginTop: 16 }}>
        {owner ? (
          <div className="banner owner">
            <EyeOffIcon />
            <div>
              {view.seesGifts
                ? "It's past your reveal date, so you can see who got you what."
                : `The people you share with can see what's been bought. ${view.revealOn ? `You'll see it on ${longDate(view.revealOn)}.` : "You won't see it."}`}
              <div className="row wrapok" style={{ marginTop: 8 }}>
                <span className="hint">{view.people.length ? `Shared with ${joinNames(view.people)}` : "Not shared with anyone yet"}</span>
                <button className="btn ghost small" onClick={() => setSheet({ kind: "share" })}>
                  {view.people.length ? "Change" : "Share"}
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="banner gifter">
            <GiftIcon />
            <div>{ownerName} can't see what's been bought, the gifts not on the list, or the ideas.</div>
          </div>
        )}

        {owner && (
          <button className="btn primary full" onClick={() => setSheet({ kind: "item" })}>
            Add something
          </button>
        )}

        {view.items.length === 0 && <p className="empty">{owner ? "Nothing on your list yet. Add the first thing you'd like." : `${ownerName} hasn't added anything yet.`}</p>}

        {view.items.map((it) => (
          <div key={it.id} className={`item ${!owner && isTaken(it) && !it.claims?.some((c) => c.mine) ? "done" : ""}`}>
            <ItemBody item={it} />
            {view.seesGifts && it.claims && <ClaimTags item={it} meId={me.id} />}
            {owner ? (
              confirmRemove === it.id ? (
                <div className="inline-confirm">
                  Remove {it.title}? If someone is already getting it, they'll get an email so they can cancel it.
                  <div className="actions">
                    <button className="btn small danger" onClick={() => run("DELETE", `/api/items/${it.id}`, undefined, "Removed").then(() => setConfirmRemove(null))}>
                      Remove
                    </button>
                    <button className="btn small" onClick={() => setConfirmRemove(null)}>
                      Keep it
                    </button>
                  </div>
                </div>
              ) : (
                <div className="actions">
                  <button className="btn small" onClick={() => setSheet({ kind: "item", item: it })}>
                    Edit
                  </button>
                  <button className="btn ghost small danger" onClick={() => setConfirmRemove(it.id)}>
                    Remove
                  </button>
                </div>
              )
            ) : (
              <GifterActions item={it} run={run} ownerName={ownerName} />
            )}
          </div>
        ))}
      </div>

      {view.seesGifts && view.offList && (
        <div className="section">
          <h2>Also bought (not on the list)</h2>
          <div className="card">
            {view.offList.length ? (
              view.offList.map((o) => (
                <div key={o.id} className="offlist">
                  <div className="what">
                    <div>{o.title}</div>
                    <div className="by">
                      {o.status === "getting" ? `${joinNames(o.givers, me.id)} ${o.givers.length > 1 || o.mine ? "are" : "is"} getting this` : `From ${joinNames(o.givers, me.id)}`}
                      {o.note ? ` · ${o.note}` : ""}
                    </div>
                  </div>
                  <span className="price">{money(o.priceCents)}</span>
                  {o.mine && !owner && (
                    <button className="btn ghost small danger" onClick={() => run("POST", `/api/claims/${o.id}/leave`, undefined, "Removed")}>
                      Remove
                    </button>
                  )}
                </div>
              ))
            ) : (
              <p className="empty">Nothing yet. Add a gift here so nobody buys the same thing.</p>
            )}
          </div>
          {!owner && (
            <button className="btn" onClick={() => setSheet({ kind: "offlist" })}>
              Add a gift that's not on the list
            </button>
          )}
        </div>
      )}

      {view.seesGifts && view.ideas && (!owner || view.ideas.length > 0) && (
        <div className="section">
          <h2>Ideas from others</h2>
          <div className="card">
            {view.ideas.length ? (
              view.ideas.map((d) => (
                <div key={d.id} className="offlist">
                  <div className="what">
                    <div>{d.url ? <a href={d.url} target="_blank" rel="noopener noreferrer">{d.title} ↗</a> : d.title}</div>
                    <div className="by">Suggested by {d.mine ? "you" : d.suggestedBy.name}</div>
                  </div>
                  {!owner && (
                    <div className="actions">
                      {d.mine && (
                        <button className="btn ghost small danger" onClick={() => run("DELETE", `/api/ideas/${d.id}`)}>
                          Remove
                        </button>
                      )}
                      <button className="btn small" onClick={() => run("POST", `/api/ideas/${d.id}/take`, undefined, "Moved to Also bought")}>
                        I'll get this
                      </button>
                    </div>
                  )}
                </div>
              ))
            ) : (
              <p className="empty">No ideas yet.</p>
            )}
          </div>
          {!owner && (
            <button className="btn" onClick={() => setSheet({ kind: "idea" })}>
              Suggest an idea
            </button>
          )}
        </div>
      )}

      {sheet?.kind === "item" && <ItemSheet listId={view.id} item={sheet.item} onSaved={setView} onClose={() => setSheet(null)} />}
      {sheet?.kind === "share" && <ShareSheet view={view} onChanged={setView} onClose={() => setSheet(null)} />}
      {sheet?.kind === "settings" && <ListSettingsSheet view={view} onSaved={setView} onClose={() => setSheet(null)} />}
      {sheet?.kind === "offlist" && <OffListSheet view={view} onSaved={setView} onClose={() => setSheet(null)} />}
      {sheet?.kind === "idea" && <IdeaSheet view={view} onSaved={setView} onClose={() => setSheet(null)} />}
    </>
  );
}

const taken = (it: Item) => (it.claims ?? []).reduce((n, c) => n + c.qty, 0);
const isTaken = (it: Item) => !it.openEnded && taken(it) >= it.qty;

function ItemBody({ item: it }: { item: Item }) {
  return (
    <>
      <div className="head">
        <div className="title">
          <div className={`prio ${it.priority === "really" ? "" : "like"}`}>{PRIORITY_LABEL[it.priority]}</div>
          <h3>{it.title}</h3>
        </div>
        <span className="price">
          {money(it.priceCents)}
          {it.qty > 1 && <span className="hint"> × {it.qty}</span>}
        </span>
      </div>
      {it.openEnded && <div className="hint">More than one person can get this.</div>}
      {it.notes && <div className="notes">{it.notes}</div>}
      {it.links.length > 0 && (
        <div className="links">
          {it.links.map((l, i) => (
            <a key={i} href={l.url} target="_blank" rel="noopener noreferrer">
              {l.label} ↗
            </a>
          ))}
        </div>
      )}
    </>
  );
}

function ClaimTags({ item: it, meId }: { item: Item; meId: string }) {
  const claims = it.claims ?? [];
  const tag = (c: Claim) => {
    const qty = it.qty > 1 ? ` (${c.qty})` : "";
    if (c.mine) {
      const others = c.givers.filter((g) => g.id !== meId);
      const text = others.length ? `You're going in with ${joinNames(others)}` : c.status === "bought" ? "You bought this" : "You're getting this";
      return <span key={c.id} className="tag mine">{text + qty}</span>;
    }
    if (c.givers.length > 1)
      return <span key={c.id} className={`tag ${c.status}`}>{`${joinNames(c.givers)} are going in together${c.status === "bought" ? " · bought" : ""}`}</span>;
    return (
      <span key={c.id} className={`tag ${c.status}`}>
        {c.status === "bought" ? `Bought by ${c.givers[0]?.name}${qty}` : `${c.givers[0]?.name} is getting this${qty}`}
      </span>
    );
  };
  return (
    <div className="actions">
      {claims.length ? claims.map(tag) : <span className="tag open">Available</span>}
      {it.qty > 1 && !it.openEnded && (
        <span className="hint">
          {taken(it)} of {it.qty} taken
        </span>
      )}
    </div>
  );
}

function GifterActions({ item: it, run, ownerName }: { item: Item; run: (m: string, p: string, b?: unknown, done?: string) => Promise<void>; ownerName: string }) {
  const mine = it.claims?.find((c) => c.mine);
  const full = isTaken(it);
  const buttons = [];
  if (mine) {
    if (mine.status === "getting")
      buttons.push(
        <button key="b" className="btn small primary" onClick={() => run("PATCH", `/api/claims/${mine.id}`, { status: "bought" }, "Marked bought")}>
          Mark bought
        </button>,
      );
    if (!full && !it.openEnded && it.qty > 1)
      buttons.push(
        <button key="more" className="btn small" onClick={() => run("POST", `/api/items/${it.id}/claim`, undefined, "Got it")}>
          I'll get another
        </button>,
      );
    buttons.push(
      <button key="l" className="btn ghost small" onClick={() => run("POST", `/api/claims/${mine.id}/leave`, undefined, "It's available again")}>
        {mine.givers.length > 1 ? "Leave the group gift" : mine.status === "bought" ? "Undo" : "I'm not getting it"}
      </button>,
    );
  } else {
    if (!full)
      buttons.push(
        <button key="c" className="btn small primary" onClick={() => run("POST", `/api/items/${it.id}/claim`, undefined, `Got it. ${ownerName} won't see this.`)}>
          {it.qty > 1 && !it.openEnded ? "I'll get one" : "I'll get this"}
        </button>,
      );
    const group = it.claims?.find((c) => c.status === "getting");
    if (group && !it.openEnded)
      buttons.push(
        <button key="j" className="btn small" onClick={() => run("POST", `/api/claims/${group.id}/join`, undefined, `You're going in with ${joinNames(group.givers)}`)}>
          Go in with {joinNames(group.givers)}
        </button>,
      );
  }
  return buttons.length ? <div className="actions">{buttons}</div> : null;
}
