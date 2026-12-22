import { useContext, useEffect, useState, useSyncExternalStore } from "react";
import { GroupInvites } from "../sheets/GroupInvites.tsx";
import type { Draw, Group, HomeView } from "../../../shared/types.ts";
import { api, errorText, useLastAnswer } from "../api.ts";
import { AccountContext, Icon, Nothing, SlowNote, TopBar, ViewSelect, useMe, useTitle } from "../ui.tsx";
import { ViewMenus } from "../ViewMenus.tsx";
import { go } from "../route.ts";
import { HomeListsSkeleton } from "../skeletons.tsx";
import { canInstall } from "../install.ts";
import { NewListSheet } from "../sheets/NewListSheet.tsx";
import { GroupsSheet } from "../sheets/GroupsSheet.tsx";
import { commonTitle } from "../ListAvailability.tsx";
import { doneLast, ListTiles } from "../ListTiles.tsx";
import { KeptLists, NewKeptSheet, OfferedLists } from "../sheets/KeptSheets.tsx";
import { DrawCards, SecretSantaSheet } from "../sheets/DrawSheets.tsx";
import { hasSharedLink } from "../sharedLink.ts";
import { PartnerBlock, PartnerRequest } from "../sheets/PartnerSheet.tsx";
import { MoreCard } from "../MoreCard.tsx";
import { TourCard } from "../TourCard.tsx";
import { useCollapsed } from "../collapse.ts";
import { StillToShop } from "../StillToShop.tsx";
import { Countdown, countdownHasShopping, daysUntilChristmas } from "../Countdown.tsx";

export function Home() {
  useTitle("");
  const me = useMe();
  const account = useContext(AccountContext);
  const [home, setHome] = useLastAnswer<HomeView>("/api/home");
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);
  const [addingKept, setAddingKept] = useState(false);
  const [groupsAnswer, setGroups] = useLastAnswer<Group[]>("/api/groups");
  const groups = groupsAnswer ?? [];
  const [draws, setDraws] = useLastAnswer<Draw[]>("/api/draws");
  /** The Groups sheet is open: true for all groups, or a group's id to show who is in it. */
  const [managing, setManaging] = useState<boolean | string>(false);
  /** The Secret Santa sheet is open. */
  const [santa, setSanta] = useState(false);
  // How the lists shared with you are shown.
  const [listSort, setListSort] = useState<"newest" | "name" | "available">("newest");
  const [listShow, setListShow] = useState<"all" | "available" | "comments" | "buying">("all");
  // Groups of shared lists the person has collapsed, remembered on this device.
  const closedGroups = useCollapsed("home");

  const load = () => {
    setError("");
    api<HomeView>("GET", "/api/home").then(setHome, (e) => setError(errorText(e)));
    api<Group[]>("GET", "/api/groups").then(setGroups, () => {});
    api<Draw[]>("GET", "/api/draws").then(setDraws, () => {});
  };
  useEffect(load, []);

  // A link sent from another app (sharedLink.ts) goes to your list for this Christmas, which opens
  // "Add something" with it.
  useEffect(() => {
    if (home?.mine[0] && hasSharedLink()) go(`list/${home.mine[0].id}`);
  }, [home]);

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
      <div className="group featured">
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
              {/* The words and the bar say the same thing: how much you've got (bought, or started making). */}
              <span className="sub">
                {home.shopping.notBought ? `Got ${home.shopping.gifts - home.shopping.notBought} of ${home.shopping.gifts}` : "You've got everything."}
              </span>
              {home.shopping.saved > 0 && <span className="sub">{plural(home.shopping.saved, "idea", "ideas")} to buy</span>}
              <div className="bar" role="img" aria-label={`Got ${home.shopping.gifts - home.shopping.notBought} of ${home.shopping.gifts}`}>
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
              <span className="sub">Gifts you pick show up here.</span>
            </>
          )}
        </span>
        <Icon name="chevron-right" className="chev" size={18} />
      </a>
      </div>
    </div>
  );

  // Sorting and narrowing down apply inside each group. The server's order (newest first) is the default.
  // Lists you look after for someone have their own section, so they aren't among the ones shared with you.
  const shared = home?.shared.filter((l) => !l.keeper) ?? [];
  const kept = home?.shared.filter((l) => l.keeper) ?? [];
  const shownLists = shared
    .filter((l) => listShow === "all" || (listShow === "available" ? l.availableCount > 0 : listShow === "buying" ? !l.done : l.newComments > 0))
    .sort((a, b) => (listSort === "name" ? a.owner.name.localeCompare(b.owner.name, undefined, { sensitivity: "base" }) : listSort === "available" ? b.availableCount - a.availableCount : 0));
  // Lists you're done buying for go last in each group, after the people you're still shopping for.
  const ordered = doneLast(shownLists);
  const byGroup = sharedByGroup(ordered);
  // Lists that aren't in a group have nothing to be told apart from, so "Shared with you directly" is left out when they're all there is.
  const onlyDirect = byGroup.length === 1 && byGroup[0][0] == null;

  // When every list here is for the same Christmas (the usual case), the section says its name once
  // instead of every tile repeating it.
  const sharedTitle = commonTitle(shared);

  const shopping = home?.shopping ?? { gifts: 0, saved: 0 };
  const sharedBlock = home && (
    <div className="section">
      <div className="sechead">
        <div>
          <div className="row wrapok">
            <h2>Lists shared with you</h2>
            {/* Said only when it isn't the Christmas your own list is for, which goes without saying. */}
            {sharedTitle && sharedTitle !== home?.mine[0]?.title && <span className="pill hint">{sharedTitle}</span>}
          </div>
          {shopping.gifts === 0 && shopping.saved === 0 && shared.length > 0 && (
            <p className="hint">Open a list and tap "I'll get this" on a wish you plan to buy. Then nobody else buys it.</p>
          )}
        </div>
      </div>
      {shared.length >= 4 && (
        <ViewMenus narrowed={listShow !== "all"}>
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
              { value: "available", label: "Wishes still available" },
              { value: "comments", label: "New comments" },
              { value: "buying", label: "Not done buying" },
            ]}
          />
        </ViewMenus>
      )}
      {shared.length > 0 && shownLists.length === 0 ? (
        <div className="group">
          <Nothing icon="inbox">No lists match. Choose "All lists" to see them all.</Nothing>
        </div>
      ) : shared.length ? (
        byGroup.map(([name, lists]) => (
          <div key={name ?? ""} className="sharedgroup">
            {!onlyDirect && <h3 className={closedGroups.isClosed(name ?? "") ? "grouplabel closed" : "grouplabel"}>
              <button className="grouptoggle" aria-expanded={!closedGroups.isClosed(name ?? "")} onClick={() => closedGroups.toggle(name ?? "")}>
                <Icon name={closedGroups.isClosed(name ?? "") ? "chevron-right" : "chevron-down"} size={16} />
                <Icon name="users" size={15} /> {name ?? "Shared with you directly"} <span className="catcount">({lists.length})</span>
              </button>
              {/* Collapsed, a group still says when something in it needs a look. */}
              {closedGroups.isClosed(name ?? "") && lists.some((l) => l.newComments > 0) && (
                <span className="badge">
                  <Icon name="message" size={13} /> New comments
                </span>
              )}
            </h3>}
            {(onlyDirect || !closedGroups.isClosed(name ?? "")) && <ListTiles
              lists={lists}
              showTitle={!sharedTitle}
              extra={(l) => (
                <>
                  {l.myGifts > 0 && !l.done && (
                    <span className="badge mine">
                      <Icon name="gift" size={13} /> You're getting {l.myGifts}
                    </span>
                  )}
                  {l.newComments > 0 && (
                    <span className="badge">
                      <Icon name="message" size={13} /> {l.newComments} new {l.newComments === 1 ? "comment" : "comments"}
                    </span>
                  )}
                </>
              )}
            />}
          </div>
        ))
      ) : (
        <div className="group">
          <Nothing icon="inbox">Nothing shared with you yet. When someone shares their list, it shows up here.</Nothing>
        </div>
      )}
    </div>
  );

  // Someone new (or who hasn't started yet) is told what to do first: put things on their list, then
  // share it. It's the newest of their lists, the one for this Christmas.
  const current = home?.mine[0];
  // While the callout below says "Start your list", a card for that same empty list would say it twice.
  const mineBlock = home && !(current?.itemCount === 0 && home.mine.length === 1) && (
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
              <span className="sub">{l.itemCount ? plural(l.itemCount, "wish", "wishes") : "Nothing on it yet"}</span>
              {l.draftCount > 0 && <span className="sub">{plural(l.draftCount, "draft", "drafts")}</span>}
              <span className="sub">{l.viewerCount ? `Shared with ${plural(l.viewerCount, "person", "people")}` : "Not shared yet"}</span>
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

  // Someone who hasn't seen the tour is offered it here too, rather than in a second card above this one.
  const tourButton = !me.tourSeen && (
    <button className="btn ghost start" onClick={account.tour}>
      Take the tour
    </button>
  );
  const nudge =
    current &&
    (current.itemCount === 0 ? (
      <div className="card callout">
        <h3>Start your list</h3>
        <p className="hint">Add the things you'd like for {current.title}. Then share it, so your family knows what to get you.</p>
        <div className="row">
          <button className="btn primary start" onClick={() => go(`list/${current.id}/add`)}>
            Add something
          </button>
          {tourButton}
        </div>
      </div>
    ) : current.viewerCount === 0 ? (
      <div className="card callout">
        <h3>Share your list</h3>
        <p className="hint">Nobody can see {current.title} yet. Share it so your family knows what to get you.</p>
        <div className="row">
          <button className="btn primary start" onClick={() => go(`list/${current.id}/share`)}>
            Share my list
          </button>
          {tourButton}
        </div>
      </div>
    ) : null);

  // Lists you look after, a partner and groups are for some families. Until someone uses one, they
  // are three rows in one place rather than three sections.
  const quiet = !!home && !kept.length && !home.partner && !groups.length;
  const shoppingEmpty = shopping.gifts === 0 && shopping.saved === 0;
  // Once a gift is picked, the countdown says how far along shopping is, so its own card isn't shown too.
  const merged = countdownHasShopping(home?.shopping);
  const keptBlock = home && !quiet && <KeptLists lists={kept} onAdd={() => setAddingKept(true)} />;

  const groupsBlock = home && (
    <div className="section">
      <div className="sechead">
        <h2>Groups</h2>
        <button className="btn ghost small" onClick={() => setManaging(true)}>
          {groups.length ? "Manage groups" : "New group"}
        </button>
      </div>
      <div className="group">
        {groups.map((g) => (
          <button key={g.id} className="listcard" onClick={() => setManaging(g.id)}>
            <span className="iconchip small" aria-hidden="true">
              <Icon name="users" size={16} />
            </span>
            <span className="meta">
              <span className="rowtitle">{g.name}</span>
              {g.autoShare && <span className="sub">Shares lists with its members</span>}
            </span>
            <Icon name="chevron-right" className="chev" size={18} />
          </button>
        ))}
        {!groups.length && (
          <p className="hint" style={{ padding: "var(--s-4)", margin: 0 }}>
            Make a group, and everyone in it sees each other's lists.
          </p>
        )}
        <button className="listcard" onClick={() => setSanta(true)}>
          <span className="iconchip small" aria-hidden="true">
            <Icon name="gift" size={16} />
          </span>
          <span className="meta">
            <span className="rowtitle">Secret Santa</span>
            <span className="sub">Draw names, so everyone buys for one person</span>
          </span>
          <Icon name="chevron-right" className="chev" size={18} />
        </button>
      </div>
      {canInstall() && (
        <div className="group">
          <button className="listcard" onClick={account.install}>
            <span className="iconchip small" aria-hidden="true">
              <Icon name="phone" size={16} />
            </span>
            <span className="meta">
              <span className="rowtitle">Add to home screen</span>
            </span>
            <Icon name="chevron-right" className="chev" size={18} />
          </button>
        </div>
      )}
    </div>
  );

  return (
    <div className="home">
      <TopBar />
      {/* The tour is offered by the "New to Wishy?" card below until it's been seen, and after that from the menu on your name. */}
      <div className="greetrow">
        <h1 className="greeting">Hi {me.name}!</h1>
      </div>
      <div className="home-grid">
        <div className="home-count">
          <Countdown shopping={!!home?.shared.length} shoppingSummary={home?.shopping} />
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
          {home && !me.tourSeen && !nudge && <TourCard />}
          {nudge}
          {home && <OfferedLists offers={home.offers} onChanged={load} />}
          {home && <GroupInvites groups={groups} onChanged={(gs) => { setGroups(gs); load(); }} />}
          {home && <PartnerRequest partner={home.partner} onChanged={load} />}
          <DrawCards draws={draws ?? []} onFix={() => setSanta(true)} />
          {home && (sharedFirst ? (
            <>
              {/* With nothing picked yet, the lists to pick from come first. */}
              {!wide && !shoppingEmpty && !merged && shoppingBlock}
              {/* Only once shopping has started, and only before Christmas: until then the lists below say it. */}
              {!shoppingEmpty && daysUntilChristmas() > 0 && <StillToShop lists={shared} />}
              {sharedBlock}
              {!wide && shoppingEmpty && shoppingBlock}
              {mineBlock}
              {keptBlock}
            </>
          ) : (
            <>
              {mineBlock}
              {keptBlock}
              {sharedBlock}
            </>
          ))}
        </div>
        {home && (
          <div className="home-aside">
            {wide && sharedFirst && !merged && shoppingBlock}
            {quiet ? (
              <MoreCard onAddKept={() => setAddingKept(true)} onGroups={() => setManaging(true)} onSanta={() => setSanta(true)} onInstall={account.install} onChanged={load} />
            ) : (
              <>
                <PartnerBlock partner={home.partner} onChanged={load} />
                {groupsBlock}
              </>
            )}
          </div>
        )}
      </div>
      {creating && <NewListSheet onClose={() => setCreating(false)} />}
      {addingKept && <NewKeptSheet onClose={() => setAddingKept(false)} />}
      {santa && (
        <SecretSantaSheet
          onGroups={(id) => {
            setSanta(false);
            setManaging(id ?? true);
          }}
          onClose={() => {
            setSanta(false);
            load();
          }}
        />
      )}
      {managing && (
        <GroupsSheet
          openId={typeof managing === "string" ? managing : null}
          onClose={() => {
            setManaging(false);
            load();
          }}
        />
      )}
    </div>
  );
}

/** Shared lists under each group they come from, groups A to Z. A list in two groups shows under both. Lists in no group come last (name null). */
function sharedByGroup(shared: HomeView["shared"]): [string | null, HomeView["shared"]][] {
  const byName = new Map<string, HomeView["shared"]>();
  const none: HomeView["shared"] = [];
  for (const l of shared) {
    if (!l.groups.length) none.push(l);
    for (const g of l.groups) byName.set(g, [...(byName.get(g) ?? []), l]);
  }
  const out: [string | null, HomeView["shared"]][] = [...byName].sort((a, b) => a[0].localeCompare(b[0]));
  if (none.length) out.push([null, none]);
  return out;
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
