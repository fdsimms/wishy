import { useContext, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Group, HomeView } from "../../../shared/types.ts";
import { api, errorText, useLastAnswer } from "../api.ts";
import { AccountContext, Avatar, Icon, Nothing, SlowNote, TopBar, ViewSelect, useMe, useSnow, useTitle } from "../ui.tsx";
import { go } from "../route.ts";
import { HomeListsSkeleton } from "../skeletons.tsx";
import { NewListSheet } from "../sheets/NewListSheet.tsx";
import { GroupsSheet } from "../sheets/GroupsSheet.tsx";

export function Home() {
  useTitle("");
  const me = useMe();
  const account = useContext(AccountContext);
  const [home, setHome] = useLastAnswer<HomeView>("/api/home");
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);
  const [groupsAnswer, setGroups] = useLastAnswer<Group[]>("/api/groups");
  const groups = groupsAnswer ?? [];
  const [managing, setManaging] = useState(false);
  // How the lists shared with you are shown.
  const [listSort, setListSort] = useState<"newest" | "name" | "available">("newest");
  const [listShow, setListShow] = useState<"all" | "available" | "comments">("all");
  const [listGroup, setListGroup] = useState("");

  const load = () => {
    setError("");
    api<HomeView>("GET", "/api/home").then(setHome, (e) => setError(errorText(e)));
    api<Group[]>("GET", "/api/groups").then(setGroups, () => {});
  };
  useEffect(load, []);

  // On a wide screen, Your shopping sits in the right-hand column, under the countdown.
  const wide = useWide();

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
      <a className="listcard" href="#/shopping">
        <span className="iconchip" aria-hidden="true">
          <Icon name="bag" size={22} />
        </span>
        <span className="meta">
          {home.shopping.gifts ? (
            <>
              <h3>
                {plural(home.shopping.gifts, "gift", "gifts")} for {plural(home.shopping.people, "person", "people")}
              </h3>
              {/* The words and the bar say the same thing: how much is bought. */}
              <span className="sub">
                {home.shopping.notBought ? `${home.shopping.gifts - home.shopping.notBought} of ${home.shopping.gifts} bought` : "Everything's bought."}
                {home.shopping.saved > 0 && ` · ${plural(home.shopping.saved, "idea", "ideas")} to buy`}
              </span>
              <div className="bar" role="img" aria-label={`${home.shopping.gifts - home.shopping.notBought} of ${home.shopping.gifts} bought`}>
                <i style={{ width: `${((home.shopping.gifts - home.shopping.notBought) / home.shopping.gifts) * 100}%` }} />
              </div>
            </>
          ) : home.shopping.saved > 0 ? (
            <>
              <h3>{plural(home.shopping.saved, "idea", "ideas")} to buy</h3>
              <span className="sub">No gifts picked yet. Open someone's list and tap "I'll get this" to pick one.</span>
            </>
          ) : (
            <>
              <h3>No gifts yet</h3>
              <span className="sub">Open someone's list and tap "I'll get this" to pick a gift.</span>
            </>
          )}
        </span>
        <Icon name="chevron-right" className="chev" size={18} />
      </a>
      </div>
    </div>
  );

  // Shown once there are enough lists for it to help. The server's order (newest first) is the default.
  const shared = home?.shared ?? [];
  const groupNames = [...new Set(shared.flatMap((l) => l.groups))].sort((a, b) => a.localeCompare(b));
  const chosenGroup = groupNames.includes(listGroup) ? listGroup : "";
  const shownLists = shared
    .filter((l) => (listShow === "all" || (listShow === "available" ? l.availableCount > 0 : l.newComments > 0)) && (!chosenGroup || l.groups.includes(chosenGroup)))
    .sort((a, b) => (listSort === "name" ? a.owner.name.localeCompare(b.owner.name, undefined, { sensitivity: "base" }) : listSort === "available" ? b.availableCount - a.availableCount : 0));

  const sharedBlock = home && (
    <div className="section">
      <div className="sechead">
        <h2>Lists shared with you</h2>
      </div>
      {shared.length >= 4 && (
        <div className="viewbar">
          <ViewSelect
            label="Sort by"
            value={listSort}
            onChange={(v) => setListSort(v as typeof listSort)}
            options={[
              { value: "newest", label: "Newest first" },
              { value: "name", label: "Name, A to Z" },
              { value: "available", label: "Most still available" },
            ]}
          />
          <ViewSelect
            label="Show"
            value={listShow}
            onChange={(v) => setListShow(v as typeof listShow)}
            options={[
              { value: "all", label: "All lists" },
              { value: "available", label: "Gifts still available" },
              { value: "comments", label: "New comments" },
            ]}
          />
          {groupNames.length > 0 && (
            <ViewSelect label="Group" value={chosenGroup} onChange={setListGroup} options={[{ value: "", label: "All groups" }, ...groupNames.map((g) => ({ value: g, label: g }))]} />
          )}
        </div>
      )}
      {shared.length > 0 && shownLists.length === 0 ? (
        <div className="group">
          <Nothing icon="inbox">No lists match. Choose "All lists" and "All groups" to see them all.</Nothing>
        </div>
      ) : shared.length ? (
        <div className="group">
        {shownLists.map((l) => {
          return (
            <a key={l.id} className="listcard" href={`#/list/${l.id}`}>
              <Avatar person={l.owner} size={46} />
              <span className="meta">
                <h3>{l.owner.name}</h3>
                <span className="sub">
                  {l.title} · {l.itemCount === 0 ? "nothing on it yet" : l.availableCount === 0 ? "someone is getting every gift" : `${l.availableCount} of ${l.itemCount} still available`}
                </span>
                {l.groups.length > 0 && (
                  <span className="sub groupline">
                    <Icon name="users" size={13} /> {l.groups.join(", ")}
                  </span>
                )}
                {l.itemCount > 0 && (
                  // The bar is what the words say: how much is still available.
                  <div className="bar" role="img" aria-label={`${l.availableCount} of ${l.itemCount} still available`}>
                    <i style={{ width: `${(l.availableCount / l.itemCount) * 100}%` }} />
                  </div>
                )}
                {l.newComments > 0 && (
                  <span className="badge">
                    <Icon name="message" size={13} /> {l.newComments} new {l.newComments === 1 ? "comment" : "comments"}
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
        {home.mine.map((l) => (
          <a key={l.id} className="listcard" href={`#/list/${l.id}`}>
            <span className="iconchip" aria-hidden="true">
              <Icon name="gift" size={22} />
            </span>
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
          <Nothing icon="gift">You don't have a list yet. Start one so everyone knows what you'd like.</Nothing>
          <button className="btn primary full" onClick={() => setCreating(true)}>
            New list
          </button>
        </div>
      )}
    </div>
  );

  // Someone new (or who hasn't started yet) is told what to do first: put things on their list, then
  // share it. It's the newest of their lists, the one for this Christmas.
  const current = home?.mine[0];
  const nudge =
    current &&
    (current.itemCount === 0 ? (
      <div className="card callout">
        <h3>Start your list</h3>
        <p className="hint">Add the things you'd like for {current.title}. Then share it, so your family knows what to get you.</p>
        <button className="btn primary start" onClick={() => go(`list/${current.id}`)}>
          Add to my list
        </button>
      </div>
    ) : current.viewerCount === 0 ? (
      <div className="card callout">
        <h3>Share your list</h3>
        <p className="hint">Nobody can see {current.title} yet. Share it so your family knows what to get you.</p>
        <button className="btn primary start" onClick={() => go(`list/${current.id}/share`)}>
          Share my list
        </button>
      </div>
    ) : null);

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
            <button key={g.id} className="chip" onClick={() => setManaging(true)}>
              <Icon name="users" size={15} />
              {g.name}
              {g.autoShare ? " · shares lists" : ""}
            </button>
          ))}
        </div>
      ) : (
        <p className="hint">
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
              <button className="btn start" onClick={load}>
                Try again
              </button>
            </div>
          )}
          {!home && !error && (
            <>
              <HomeListsSkeleton />
              <SlowNote onRetry={load} />
            </>
          )}
          {nudge}
          {home && (sharedFirst ? (
            <>
              {!wide && shoppingBlock}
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
        {home && (
          <div className="home-aside">
            {wide && sharedFirst && shoppingBlock}
            {groupsBlock}
            {/* The tour, for anyone who wants to see it again and hasn't found it under their name. */}
            <div className="section">
              <button className="btn ghost start" onClick={account.tour}>
                <Icon name="help" size={18} /> How Wishy works
              </button>
            </div>
          </div>
        )}
      </div>
      {creating && <NewListSheet onClose={() => setCreating(false)} />}
      {managing && (
        <GroupsSheet
          onClose={() => {
            setManaging(false);
            load();
          }}
        />
      )}
    </div>
  );
}

const WIDE = "(min-width: 960px)";
/** True while the window is wide enough for Home's two columns (styles.css, "Home"). */
function useWide() {
  return useSyncExternalStore(
    (on) => {
      const m = matchMedia(WIDE);
      m.addEventListener("change", on);
      return () => m.removeEventListener("change", on);
    },
    () => matchMedia(WIDE).matches,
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
        ? [<Icon key="i" name="gift" size={44} />, "Merry Christmas!", "Enjoy the day."]
        : [<Icon key="i" name="gift" size={44} />, "Hope you had a good Christmas.", "Open your list to see who got you what."];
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
