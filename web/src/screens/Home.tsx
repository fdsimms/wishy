import { useEffect, useRef, useState } from "react";
import type { Group, HomeView } from "../../../shared/types.ts";
import { api, errorText } from "../api.ts";
import { Avatar, Icon, Nothing, TopBar, useMe, useSnow, useTitle } from "../ui.tsx";
import { NewListSheet } from "../sheets/NewListSheet.tsx";
import { NameSheet } from "../sheets/NameSheet.tsx";
import { GroupsSheet } from "../sheets/GroupsSheet.tsx";

export function Home({ onSignedOut, onMeChanged }: { onSignedOut: () => void; onMeChanged: () => void }) {
  useTitle("");
  const me = useMe();
  const [home, setHome] = useState<HomeView | null>(null);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);
  const [naming, setNaming] = useState(false);
  const [groups, setGroups] = useState<Group[]>([]);
  const [managing, setManaging] = useState(false);

  const load = () => {
    setError("");
    api<HomeView>("GET", "/api/home").then(setHome, (e) => setError(errorText(e)));
    api<Group[]>("GET", "/api/groups").then(setGroups, () => {});
  };
  useEffect(load, []);

  const signOut = async () => {
    await api("POST", "/api/auth/signout").catch(() => {});
    onSignedOut();
  };

  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

  // Who has shared with you comes first, since shopping is what December is for. Someone with
  // nothing shared with them yet starts with their own list instead.
  const sharedFirst = !!home && (home.shared.length > 0 || home.shopping.gifts > 0);

  const shoppingBlock = home && (
    <div className="section">
      <div className="sechead">
        <h2>Your shopping</h2>
      </div>
      <div className="group">
      <a className="listcard sleigh-card" href="#/shopping" style={{ textDecoration: "none", color: "inherit" }}>
        <span className="iconchip" aria-hidden="true">
          <Icon name="bag" size={22} />
        </span>
        <span className="meta">
          {home.shopping.gifts ? (
            <>
              <h3>
                {plural(home.shopping.gifts, "gift", "gifts")} for {plural(home.shopping.people, "person", "people")}
              </h3>
              <span className="sub">
                {home.shopping.notBought ? `${home.shopping.notBought} not bought yet` : "Everything's bought. Ho ho ho!"}
                {home.shopping.saved > 0 && ` · ${plural(home.shopping.saved, "idea", "ideas")} to buy`}
              </span>
              <div className="bar fun" role="img" aria-label={`${home.shopping.gifts - home.shopping.notBought} of ${home.shopping.gifts} bought`}>
                <i style={{ width: `${((home.shopping.gifts - home.shopping.notBought) / home.shopping.gifts) * 100}%` }} />
              </div>
            </>
          ) : home.shopping.saved > 0 ? (
            <>
              <h3>{plural(home.shopping.saved, "idea", "ideas")} to buy</h3>
              <span className="sub">Nothing picked yet. Open someone's list and tap "I'll get this" to start filling the sleigh.</span>
            </>
          ) : (
            <>
              <h3>The sleigh is empty</h3>
              <span className="sub">Open someone's list and tap "I'll get this" to start filling it.</span>
            </>
          )}
        </span>
        <Icon name="chevron-right" className="chev" size={18} />
      </a>
      </div>
    </div>
  );

  const sharedBlock = home && (
    <div className="section">
      <div className="sechead">
        <h2>Lists shared with you</h2>
      </div>
      {home.shared.length ? (
        <div className="group">
        {home.shared.map((l, i) => {
          const spoken = l.itemCount - l.availableCount;
          return (
            <a key={l.id} className="listcard" href={`#/list/${l.id}`} style={{ textDecoration: "none", color: "inherit", "--i": i } as React.CSSProperties}>
              <Avatar person={l.owner} size={46} />
              <span className="meta">
                <h3>{l.owner.name}</h3>
                <span className="sub">
                  {l.title} · {l.itemCount === 0 ? "nothing on it yet" : l.availableCount === 0 ? "every gift is spoken for!" : `${l.availableCount} of ${l.itemCount} still up for grabs`}
                </span>
                {l.itemCount > 0 && (
                  <div className="bar fun" role="img" aria-label={`${spoken} of ${l.itemCount} spoken for`}>
                    <i style={{ width: `${(spoken / l.itemCount) * 100}%` }} />
                  </div>
                )}
                {l.newComments > 0 && (
                  <span className="new-comments">
                    {l.newComments} new {l.newComments === 1 ? "comment" : "comments"}
                  </span>
                )}
              </span>
              <Icon name="chevron-right" className="chev" size={18} />
            </a>
          );
        })}
        </div>
      ) : (
        <div className="group">
          <Nothing icon="inbox">Nothing shared with you yet. When someone shares their list, it shows up here.</Nothing>
        </div>
      )}
    </div>
  );

  const mineBlock = home && (
    <div className="section">
      <div className="sechead">
        <h2>Your lists</h2>
        <button className="btn ghost small" onClick={() => setCreating(true)}>
          New list
        </button>
      </div>
      {home.mine.length ? (
        <div className="group">
        {home.mine.map((l, i) => (
          <a key={l.id} className="listcard mine" href={`#/list/${l.id}`} style={{ textDecoration: "none", color: "inherit", "--i": i } as React.CSSProperties}>
            <Avatar person={me} size={46} />
            <span className="meta">
              <h3>{l.title}</h3>
              <span className="sub">
                {l.itemCount ? plural(l.itemCount, "wish", "wishes") : "nothing on it yet"} · {l.viewerCount ? `shared with ${plural(l.viewerCount, "person", "people")}` : "not shared yet"}
              </span>
            </span>
            <Icon name="chevron-right" className="chev" size={18} />
          </a>
        ))}
        </div>
      ) : (
        <div className="group">
          <Nothing icon="gift">No list yet. Start one and tell everyone what you're dreaming of.</Nothing>
          <button className="btn primary full" onClick={() => setCreating(true)}>
            New list
          </button>
        </div>
      )}
    </div>
  );

  const groupsBlock = home && (
    <div className="section">
      <div className="sechead">
        <h2>Groups</h2>
        <button className="btn ghost small" onClick={() => setManaging(true)}>
          {groups.length ? "Manage groups" : "New group"}
        </button>
      </div>
      {groups.length ? (
        <div className="groupchips">
          {groups.map((g) => (
            <span key={g.id} className="chip">
              {g.name}
              {g.autoShare ? " · shares lists" : ""}
            </span>
          ))}
        </div>
      ) : (
        <p className="hint" style={{ margin: 0 }}>
          Make a group, like Family, and everyone in it sees each other's lists.
        </p>
      )}
    </div>
  );

  return (
    <div className="home">
      <TopBar />
      <h1 className="greeting">Hi {me.name}!</h1>
      <div className="home-grid">
        <div className="home-count">
          <Countdown shopping={!!home?.shared.length} />
        </div>
        <div className="home-main">
          {error && (
            <div className="section">
              <p className="error">{error}</p>
              <button className="btn" style={{ alignSelf: "flex-start" }} onClick={load}>
                Try again
              </button>
            </div>
          )}
          {!home && !error && (
            <div className="section" role="status" aria-label="Loading your lists">
              <div className="skeleton" style={{ height: 24, width: "50%" }} />
              <div className="skeleton" style={{ height: 80 }} />
              <div className="skeleton" style={{ height: 80 }} />
            </div>
          )}
          {home && (sharedFirst ? (
            <>
              {shoppingBlock}
              {sharedBlock}
              {mineBlock}
            </>
          ) : (
            <>
              {mineBlock}
              {sharedBlock}
            </>
          ))}
        </div>
        {home && <div className="home-aside">{groupsBlock}</div>}
      </div>
      {(home || error) && <div className="footer">
        <span className="hint">Signed in as {me.email}</span>
        <div className="row wrapok">
          <button className="btn ghost small" onClick={() => setNaming(true)}>
            Change name
          </button>
          <button className="btn ghost small" onClick={signOut}>
            Sign out
          </button>
        </div>
      </div>}
      {creating && <NewListSheet onClose={() => setCreating(false)} />}
      {managing && (
        <GroupsSheet
          onClose={() => {
            setManaging(false);
            load();
          }}
        />
      )}
      {naming && <NameSheet onSaved={onMeChanged} onClose={() => setNaming(false)} />}
    </div>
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
        ? [<Icon key="i" name="gift" size={44} />, "Merry Christmas!", "Hope it's a good one."]
        : [<Icon key="i" name="gift" size={44} />, "Hope it was a merry one!", "Open your list to see who got you what."];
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
