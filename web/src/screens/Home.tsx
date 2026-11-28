import { useEffect, useState } from "react";
import type { HomeView } from "../../../shared/types.ts";
import { api, errorText } from "../api.ts";
import { Avatar, GiftIcon, TopBar, useMe } from "../ui.tsx";
import { NewListSheet } from "../sheets/NewListSheet.tsx";
import { NameSheet } from "../sheets/NameSheet.tsx";

export function Home({ onSignedOut, onMeChanged }: { onSignedOut: () => void; onMeChanged: () => void }) {
  const me = useMe();
  const [home, setHome] = useState<HomeView | null>(null);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);
  const [naming, setNaming] = useState(false);

  useEffect(() => {
    api<HomeView>("GET", "/api/home").then(setHome, (e) => setError(errorText(e)));
  }, []);

  const signOut = async () => {
    await api("POST", "/api/auth/signout").catch(() => {});
    onSignedOut();
  };

  return (
    <>
      <TopBar />
      <h1 style={{ marginTop: 8 }}>Hi {me.name}</h1>
      {error && <p className="error">{error}</p>}
      {home && (
        <>
          <div className="section">
            <h2>Your lists</h2>
            {home.mine.length ? (
              home.mine.map((l) => (
                <a key={l.id} className="listcard" href={`#/list/${l.id}`} style={{ textDecoration: "none", color: "inherit" }}>
                  <Avatar person={me} />
                  <span className="meta">
                    <h3>{l.title}</h3>
                    <span className="sub">
                      {l.itemCount} {l.itemCount === 1 ? "item" : "items"} · {l.viewerCount ? `shared with ${l.viewerCount} ${l.viewerCount === 1 ? "person" : "people"}` : "not shared yet"}
                    </span>
                  </span>
                  <span className="chev">›</span>
                </a>
              ))
            ) : (
              <p className="empty">You don't have a list yet.</p>
            )}
            <button className="btn" onClick={() => setCreating(true)}>
              New list
            </button>
          </div>

          <div className="section">
            <h2>Lists shared with you</h2>
            {home.shared.length ? (
              home.shared.map((l) => (
                <a key={l.id} className="listcard" href={`#/list/${l.id}`} style={{ textDecoration: "none", color: "inherit" }}>
                  <Avatar person={l.owner} />
                  <span className="meta">
                    <h3>{l.owner.name}</h3>
                    <span className="sub">
                      {l.title} · {l.availableCount} of {l.itemCount} still available
                    </span>
                    {l.newComments > 0 && (
                      <span className="new-comments">
                        {l.newComments} new {l.newComments === 1 ? "comment" : "comments"}
                      </span>
                    )}
                  </span>
                  <span className="chev">›</span>
                </a>
              ))
            ) : (
              <p className="empty">Nobody has shared a list with you yet.</p>
            )}
          </div>

          <div className="section">
            <h2>Your shopping</h2>
            <a className="listcard" href="#/shopping" style={{ textDecoration: "none", color: "inherit" }}>
              <span className="avatar" style={{ background: "var(--berry)" }} aria-hidden="true">
                <GiftIcon />
              </span>
              <span className="meta">
                <h3>
                  {home.shopping.gifts} {home.shopping.gifts === 1 ? "gift" : "gifts"} for {home.shopping.people} {home.shopping.people === 1 ? "person" : "people"}
                </h3>
                <span className="sub">{home.shopping.notBought ? `${home.shopping.notBought} not bought yet` : home.shopping.gifts ? "Everything's bought" : "Nothing picked yet"}</span>
              </span>
              <span className="chev">›</span>
            </a>
          </div>
        </>
      )}
      <div className="signout row wrapok">
        <span className="hint spacer">Signed in as {me.email}</span>
        <button className="btn ghost small" onClick={() => setNaming(true)}>
          Change name
        </button>
        <button className="btn ghost small" onClick={signOut}>
          Sign out
        </button>
      </div>
      {creating && <NewListSheet onClose={() => setCreating(false)} />}
      {naming && <NameSheet onSaved={onMeChanged} onClose={() => setNaming(false)} />}
    </>
  );
}
