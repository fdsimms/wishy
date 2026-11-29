import { useEffect, useRef, useState } from "react";
import type { Group, HomeView } from "../../../shared/types.ts";
import { api, errorText } from "../api.ts";
import { Avatar, TopBar, useMe, useSnow } from "../ui.tsx";
import { NewListSheet } from "../sheets/NewListSheet.tsx";
import { NameSheet } from "../sheets/NameSheet.tsx";
import { GroupsSheet } from "../sheets/GroupsSheet.tsx";

export function Home({ onSignedOut, onMeChanged }: { onSignedOut: () => void; onMeChanged: () => void }) {
  const me = useMe();
  const [home, setHome] = useState<HomeView | null>(null);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);
  const [naming, setNaming] = useState(false);
  const [groups, setGroups] = useState<Group[]>([]);
  // "new" opens straight onto the form for a first group; "list" opens the groups you have.
  const [managing, setManaging] = useState<"new" | "list" | null>(null);

  const load = () => {
    api<HomeView>("GET", "/api/home").then(setHome, (e) => setError(errorText(e)));
    api<Group[]>("GET", "/api/groups").then(setGroups, () => {});
  };
  useEffect(load, []);

  const signOut = async () => {
    await api("POST", "/api/auth/signout").catch(() => {});
    onSignedOut();
  };

  return (
    <>
      <TopBar />
      <h1 style={{ marginTop: 8 }}>Hi {me.name}!</h1>
      <div className="stack" style={{ marginTop: 16 }}>
        <Countdown shopping={!!home?.shared.length} />
      </div>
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
                      {l.title} · {l.availableCount} of {l.itemCount} still up for grabs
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
            <h2>Groups</h2>
            {groups.length ? (
              <p className="hint" style={{ margin: 0 }}>
                {groups.map((g) => (g.autoShare ? `${g.name} (shares lists)` : g.name)).join(", ")}
              </p>
            ) : (
              <p className="empty">Make a group, like Family, and everyone in it sees each other's lists.</p>
            )}
            <button className="btn" onClick={() => setManaging(groups.length ? "list" : "new")}>
              {groups.length ? "Manage groups" : "New group"}
            </button>
          </div>

          <div className="section">
            <h2>Your shopping</h2>
            <a className="listcard" href="#/shopping" style={{ textDecoration: "none", color: "inherit" }}>
              <span className="sleigh" aria-hidden="true">
                🛷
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
      {managing && (
        <GroupsSheet
          startNew={managing === "new"}
          onClose={() => {
            setManaging(null);
            load();
          }}
        />
      )}
      {naming && <NameSheet onSaved={onMeChanged} onClose={() => setNaming(false)} />}
    </>
  );
}

/** Days until Christmas, in the phone's own time zone: 0 on Christmas Day, negative after it. */
function daysUntilChristmas(now = new Date()) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((new Date(now.getFullYear(), 11, 25).getTime() - today.getTime()) / 86400000);
}

function Countdown({ shopping }: { shopping: boolean }) {
  const snow = useRef<HTMLCanvasElement>(null);
  useSnow(snow);
  const days = daysUntilChristmas();
  const [big, line, sub] =
    days > 0
      ? [String(days), `${days === 1 ? "day" : "days"} until Christmas`, shopping ? "Time to get shopping." : "Time to make your list."]
      : days === 0
        ? ["🎄", "Merry Christmas!", "Hope it's a good one."]
        : ["🎁", "Hope it was a merry one!", "Open your list to see who got you what."];
  return (
    <div className="countdown">
      <canvas ref={snow} aria-hidden="true" />
      <div className="num">{big}</div>
      <div className="txt">
        <b>{line}</b>
        {sub}
      </div>
    </div>
  );
}
