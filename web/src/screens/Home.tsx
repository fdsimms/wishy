import { useContext, useEffect, useState } from "react";
import { GroupInvites } from "../sheets/GroupInvites.tsx";
import { LIST_TITLE, type Draw, type Group, type HomeView } from "../../../shared/types.ts";
import type { PlanSummary } from "../../../shared/plans.ts";
import { CardsLink } from "../CardsLink.tsx";
import { NextPlan } from "../NextPlan.tsx";
import { PlanWaiting } from "../PlanAnswers.tsx";
import { api, errorText, useLastAnswer } from "../api.ts";
import { AccountContext, Icon, Nothing, SlowNote, ViewSelect, useMe, useTitle } from "../ui.tsx";
import { ViewMenus } from "../ViewMenus.tsx";
import { go } from "../route.ts";
import { HeroSkeleton, HomeMainSkeleton } from "../skeletons.tsx";
import { canInstall } from "../install.ts";
import { Hero } from "../Hero.tsx";
import { PeopleGrid, peopleByGroup, sortPeople, type PeopleSort } from "../People.tsx";
import { OfferedLists } from "../sheets/KeptSheets.tsx";
import { DrawCards, SecretSantaSheet } from "../sheets/DrawSheets.tsx";
import { hasSharedLink } from "../sharedLink.ts";
import { ToOpen } from "../sheets/OpenSheet.tsx";
import { PartnerRequest } from "../sheets/PartnerSheet.tsx";
import { TourCard } from "../TourCard.tsx";
import { useCollapsed } from "../collapse.ts";
import { useComingBack } from "../comingBack.ts";

/** From this many people the menus that sort and narrow them are worth their room. */
const MANY = 8;

/**
 * Home: how long until the next occasion and how your gifts are coming along, anything waiting for an answer, your
 * next plan, and the people whose lists you see. Everything about groups, a partner and lists you look after is on Groups and sharing.
 */
export function Home() {
  useTitle("");
  const account = useContext(AccountContext);
  const [home, setHome] = useLastAnswer<HomeView>("/api/home");
  const [error, setError] = useState("");
  const [groups, setGroups] = useLastAnswer<Group[]>("/api/groups");
  const [draws, setDraws] = useLastAnswer<Draw[]>("/api/draws");
  const [plans, setPlans] = useLastAnswer<PlanSummary[]>("/api/plans");
  /** The draw names sheet is open. */
  const [santa, setSanta] = useState(false);
  const [sort, setSort] = useState<PeopleSort>("todo");
  const [show, setShow] = useState<"all" | "available" | "comments" | "buying">("all");
  // Groups of people the person has collapsed, remembered on this device.
  const closed = useCollapsed("home");

  const load = () => {
    setError("");
    api<HomeView>("GET", "/api/home").then(setHome, (e) => setError(errorText(e)));
    api<Group[]>("GET", "/api/groups").then(setGroups, () => {});
    api<Draw[]>("GET", "/api/draws").then(setDraws, () => {});
    api<PlanSummary[]>("GET", "/api/plans").then(setPlans, () => {});
  };
  useEffect(load, []);
  useComingBack(load);

  // A link sent from another app (sharedLink.ts) goes to your list, which opens "Add a wish" with it.
  useEffect(() => {
    if (home?.mine[0] && hasSharedLink()) go(`list/${home.mine[0].id}`);
  }, [home]);

  const people = home?.shared ?? [];
  const shown = home
    ? sortPeople(
        people.filter((l) => show === "all" || (show === "available" ? l.availableCount > 0 : show === "buying" ? !l.done : l.newComments > 0)),
        sort,
        home.upcoming,
      )
    : [];

  return (
    <div className="home">
      {home ? <Hero home={home} /> : <HeroSkeleton />}
      <div className="home-main">
        {error && (
          <div className="stack">
            <p className="error">{error}</p>
            <button className="btn start" onClick={load}>
              Try again
            </button>
          </div>
        )}
        {!home && !error && (
          <>
            <HomeMainSkeleton />
            <SlowNote onRetry={load} />
          </>
        )}
        {home && (
          <>
            <ToOpen gifts={home.toOpen ?? []} onOpened={load} />
            <Start home={home} />
            <OfferedLists offers={home.offers} onChanged={load} />
            <GroupInvites groups={groups ?? []} onChanged={(gs) => { setGroups(gs); load(); }} />
            <PartnerRequest partner={home.partner} onChanged={load} />
            <DrawCards draws={draws ?? []} onFix={() => setSanta(true)} />
            <PlanWaiting plans={plans ?? []} onAnswered={load} />
            <NextPlan plans={plans ?? []} />
            {home.cardsToUse > 0 && <CardsLink toUse={home.cardsToUse} />}
            <YourLists home={home} onError={setError} />
            {people.length >= MANY && (
              <ViewMenus narrowed={show !== "all"}>
                <ViewSelect
                  label="Sort by"
                  value={sort}
                  onChange={(v) => setSort(v as PeopleSort)}
                  options={[
                    { value: "todo", label: "Left to do first" },
                    { value: "newest", label: "Newest first" },
                    { value: "name", label: "Name, A to Z" },
                    { value: "available", label: "Most still available" },
                  ]}
                />
                <ViewSelect
                  label="Show"
                  value={show}
                  onChange={(v) => setShow(v as typeof show)}
                  options={[
                    { value: "all", label: "Everyone" },
                    { value: "available", label: "Wishes still available" },
                    { value: "comments", label: "New comments" },
                    { value: "buying", label: "Not done buying" },
                  ]}
                />
              </ViewMenus>
            )}
            {!people.length ? (
              <Nothing>Nobody has shared their list with you yet. When someone does, you'll see them here.</Nothing>
            ) : !shown.length ? (
              <Nothing>Nobody matches. Choose "Everyone" to see them all.</Nothing>
            ) : (
              peopleByGroup(shown).map(([name, lists], i, all) => {
                if (all.length === 1) return <PeopleGrid key="" lists={lists} upcoming={home.upcoming} />;
                const isClosed = closed.isClosed(name ?? "");
                return (
                  <section key={name ?? ""} className="peoplegroup">
                    <h2>
                      <button className="grouptoggle" aria-expanded={!isClosed} onClick={() => closed.toggle(name ?? "")}>
                        {name ?? "Everyone else"}
                        <Icon name="chevron-down" size={20} className={isClosed ? "" : "flip"} />
                      </button>
                    </h2>
                    {!isClosed && <PeopleGrid lists={lists} upcoming={home.upcoming} />}
                    {/* Collapsed, a group still says when something in it needs a look. */}
                    {isClosed && lists.some((l) => l.newComments > 0) && <b>New comments</b>}
                  </section>
                );
              })
            )}
            <div className="home-links">
              {!home.cardsToUse && <CardsLink toUse={0} />}
              <a className="listcard" href="#/groups">
                <span className="meta rowtitle">Groups and sharing</span>
                <Icon name="chevron-right" className="chev" />
              </a>
              {canInstall() && (
                <button className="listcard" onClick={account.install}>
                  <span className="meta rowtitle">Add Wishy to your home screen</span>
                  <Icon name="chevron-right" className="chev" />
                </button>
              )}
            </div>
          </>
        )}
      </div>
      {santa && (
        <SecretSantaSheet
          onGroups={() => go("groups")}
          onClose={() => {
            setSanta(false);
            load();
          }}
        />
      )}
    </div>
  );
}

/** The next thing for someone new to do: put something on their list, then share it. Or the tour, once both are done and they haven't seen it. */
function Start({ home }: { home: HomeView }) {
  const me = useMe();
  const account = useContext(AccountContext);
  const mine = home.mine[0];
  const empty = mine?.itemCount === 0;
  if (!mine || (!empty && mine.viewerCount > 0)) return me.tourSeen ? null : <TourCard />;
  return (
    <div className="callout">
      <h2>{empty ? "Start your list" : "Share your list"}</h2>
      <p className="hint">{empty ? "Add the things you'd like. Then share it, so your family knows what to get you." : "Nobody can see it yet. Share it so your family knows what to get you."}</p>
      <div className="actions">
        <button className="btn primary" onClick={() => go(`list/${mine.id}/${empty ? "add" : "share"}`)}>
          {empty ? "Add a wish" : "Share my list"}
        </button>
        {/* Someone who hasn't seen the tour is offered it here too, rather than in a second box above this one. */}
        {!me.tourSeen && (
          <button className="btn ghost" onClick={account.tour}>
            Take the tour
          </button>
        )}
      </div>
    </div>
  );
}

/** Everyone has one list, and it's in the tab bar. Someone with none, or with one left over from an earlier year, sees them here. */
function YourLists({ home, onError }: { home: HomeView; onError: (m: string) => void }) {
  if (home.mine.length === 1) return null;
  const start = async () => {
    try {
      const { id } = await api<{ id: string }>("POST", "/api/lists", { title: LIST_TITLE });
      go(`list/${id}`);
    } catch (e) {
      onError(errorText(e));
    }
  };
  if (!home.mine.length)
    return (
      <div className="callout">
        <h2>Start your list</h2>
        <p className="hint">You don't have a list yet. Start one so everyone knows what you'd like.</p>
        <button className="btn primary start" onClick={start}>
          Start my list
        </button>
      </div>
    );
  return (
    <section className="stack">
      <h2>Your lists</h2>
      <div className="rows">
        {home.mine.map((l) => (
          <a key={l.id} className="listcard" href={`#/list/${l.id}`}>
            <span className="meta">
              <span className="rowtitle">{l.title}</span>
              <span className="sub">{l.itemCount === 1 ? "1 wish" : l.itemCount ? `${l.itemCount} wishes` : "Nothing on it yet"}</span>
            </span>
            <Icon name="chevron-right" className="chev" />
          </a>
        ))}
      </div>
    </section>
  );
}
