import type { CSSProperties, ReactNode } from "react";
import type { PlanSummary } from "../../shared/plans.ts";
import type { Group, HomeView, Me, Person } from "../../shared/types.ts";
import { seenAnswer } from "./api.ts";
import { CardsLink } from "./CardsLink.tsx";
import { CopiedLinkButton } from "./CopiedLinkButton.tsx";
import { DoneBuyingNote } from "./DoneBuyingNote.tsx";
import { ListTabs, type ListTab } from "./ListTabs.tsx";
import { NextPlan } from "./NextPlan.tsx";
import { Avatar, NameTag, Paper } from "./papers.tsx";
import { peopleByGroup, sortPeople } from "./People.tsx";
import { BackHead, Icon, ViewSelect, Words, still } from "./ui.tsx";
import { ViewMenus } from "./ViewMenus.tsx";

// What each screen looks like before its data arrives. A shape is built from the screen's own classes, with
// everything that's always the same drawn for real (titles, tabs, labels, buttons, icons) and gray only where
// something is still on its way, so nothing moves or changes when the real thing appears. Change a screen's
// layout and change its shape here (a plan's are in planSkeletons.tsx, a sheet's in sheetSkeletons.tsx).
// How many rows to draw, and whose name is on a list, come from what the app last saw, when it has seen it.
// index.html has Home's written out, for before the app has started.

const nothing = () => {};
const times = <T,>(n: number, one: (i: number) => T) => Array.from({ length: n }, (_, i) => one(i));
/** As many as there were last time, up to about what fits on a screen. */
const about = (n: number | undefined, unknown: number, most = 6) => Math.min(n ?? unknown, most);
/** Names aren't all the same length, so neither are the bars for them. */
const LENGTHS = [15, 11, 18, 13, 9, 16];

/** A page that's loading, and what a screen reader says about it. */
export const Loading = ({ label, className, children, style }: { label: string; className?: string; children: ReactNode; style?: CSSProperties }) => (
  <div className={className} style={style} aria-busy="true">
    {children}
    <span className="sr-only" role="status">
      {label}
    </span>
  </div>
);

/** Someone's name on a tag, before it's known. */
export const TagShape = ({ size, sub, n = 6 }: { size: "sm" | "lg"; sub?: ReactNode; n?: number }) => (
  <NameTag size={size} sub={sub}>
    <Words n={n} />
  </NameTag>
);

/** A row before what's in it is known (WishRow): its picture, its name, a line under it, and what's at its end. */
export const RowShape = ({ i = 0, end, line = 8 }: { i?: number; end?: ReactNode; line?: number }) => (
  <div className="wish">
    <span className="giftpic skeleton" style={{ "--t": "3.25rem" } as CSSProperties} />
    <div className="wish-t">
      <span className="title">
        <Words n={LENGTHS[i % LENGTHS.length]} />
      </span>
      {line > 0 && (
        <span className="sub">
          <Words n={line} />
        </span>
      )}
    </div>
    {end}
  </div>
);

/** Someone's paper as a small square (Avatar), before it's known. */
export const SquareShape = ({ rem }: { rem: number }) => <span className="avatar skeleton" style={{ "--t": `${rem}rem` } as CSSProperties} />;

const Chev = () => <Icon name="chevron-right" className="chev" />;
const RowButton = ({ children }: { children: ReactNode }) => <span className="btn small">{children}</span>;

/** The countdown and the line of gifts at the top of Home, and beside someone's list on a wide window. */
export function HeroSkeleton() {
  const gifts = seenAnswer<HomeView>("/api/home")?.shopping.gifts;
  return (
    <div className="hero" {...still}>
      <h1>
        <Words n={13} />
        <br />
        <Words n={9} />
      </h1>
      {gifts !== 0 && (
        <div className="herolink">
          <span className="minigifts" style={{ "--n": gifts ?? 5 } as CSSProperties}>
            {times(gifts ?? 5, (i) => (
              <span key={i} className="minigift skeleton" />
            ))}
          </span>
          <span className="herolink-t">
            <span>
              <Words n={22} />
            </span>
            <Icon name="chevron-right" />
          </span>
        </div>
      )}
    </div>
  );
}

/** Someone on Home. `who` is them, when the app has seen them before. */
const PersonShape = ({ i, who }: { i: number; who?: Person }) => (
  <div className="person" {...still}>
    <span className={who ? "person-paper" : "person-paper skeleton"}>
      {who && <Paper person={who} />}
      {who ? <NameTag size="sm">{who.name}</NameTag> : <TagShape size="sm" n={[5, 4, 6, 5][i % 4]} />}
    </span>
    <span className="person-lines">
      <span>
        <Words n={[15, 12, 14, 11][i % 4]} />
      </span>
    </span>
  </div>
);

/** The people on Home, in the order and under the groups they were last time. */
export function PeopleSkeleton() {
  const home = seenAnswer<HomeView>("/api/home");
  if (!home)
    return (
      <Loading label="Loading everyone's lists" className="people">
        {times(4, (i) => (
          <PersonShape key={i} i={i} />
        ))}
      </Loading>
    );
  return (
    <Loading label="Loading everyone's lists" style={{ display: "contents" }}>
      {peopleByGroup(sortPeople(home.shared, "todo", home.upcoming)).map(([name, lists], g, all) => {
        const grid = (
          <div key={g} className="people">
            {lists.map((l, i) => (
              <PersonShape key={l.id} i={i} who={l.owner} />
            ))}
          </div>
        );
        if (all.length === 1) return grid;
        return (
          <section key={g} className="peoplegroup" {...still}>
            <h2>
              <span className="grouptoggle">
                {name ?? "Everyone else"}
                <Icon name="chevron-down" size={20} className="flip" />
              </span>
            </h2>
            {grid}
          </section>
        );
      })}
    </Loading>
  );
}

/** What's always at the bottom of Home. */
const HomeLinksShape = ({ cards }: { cards: boolean }) => (
  <div className="home-links">
    {cards && <CardsLink toUse={0} />}
    <a className="listcard" href="#/groups">
      <span className="meta rowtitle">Groups and sharing</span>
      <Chev />
    </a>
  </div>
);

/** Everything on Home under its top, before it's here. */
export function HomeMainSkeleton() {
  const toUse = seenAnswer<HomeView>("/api/home")?.cardsToUse ?? 0;
  return (
    <>
      <NextPlan plans={seenAnswer<PlanSummary[]>("/api/plans") ?? []} />
      {toUse > 0 && <CardsLink toUse={toUse} />}
      <PeopleSkeleton />
      <HomeLinksShape cards={!toUse} />
    </>
  );
}

/** The whole home screen, for before we even know who you are. */
export const HomeSkeleton = () => (
  <div className="home">
    <HeroSkeleton />
    <div className="home-main">
      <HomeMainSkeleton />
    </div>
  </div>
);

/** The people beside someone's list on a wide window (PeopleRail). */
export function RailSkeleton({ listId }: { listId: string }) {
  const home = seenAnswer<HomeView>("/api/home");
  const people: (HomeView["shared"][number] | undefined)[] = home ? sortPeople(home.shared, "todo", home.upcoming) : [undefined, undefined, undefined, undefined];
  return (
    <div className="rail-in" {...still}>
      <HeroSkeleton />
      <nav>
        {people.map((l, i) => (
          <span key={i} className="railperson" aria-current={l?.id === listId ? "page" : undefined}>
            {l ? <Avatar person={l.owner} size={52} /> : <SquareShape rem={3.25} />}
            <span>
              <b>{l?.owner.name ?? <Words n={[5, 4, 6, 5][i]} />}</b>
              <span className="hint">
                <Words n={14} />
              </span>
            </span>
          </span>
        ))}
      </nav>
      <span className="linkrow">
        <span className="linkrow-t">Groups and sharing</span>
        <Icon name="chevron-right" />
      </span>
    </div>
  );
}

/** Whether a list is your own, going by what the app last saw. */
export const seemsMine = (id: string) => seenAnswer<Me>("/api/me")?.myList === id || !!seenAnswer<HomeView>("/api/home")?.mine.some((l) => l.id === id);

/**
 * A list. Whose it is decides the page: your own has the buttons for adding to it and what's about it, someone
 * else's has tabs, "I'll get this" beside each wish and the gifts you're giving. Home has said whose it is by the time
 * most lists are opened, and otherwise it's someone else's (a link to one).
 */
export function ListSkeleton({ id, tab = "wishes", onTab = nothing, children }: { id: string; tab?: ListTab; onTab?: (t: ListTab) => void; children?: ReactNode }) {
  const me = seenAnswer<Me>("/api/me");
  const home = seenAnswer<HomeView>("/api/home");
  const mine = home?.mine.find((l) => l.id === id);
  const theirs = home?.shared.find((l) => l.id === id);
  const own = seemsMine(id);
  const person = own ? me : theirs?.owner;
  const editor = own || !!theirs?.keeper;
  const wishes = (mine ?? theirs)?.itemCount;
  return (
    <Loading label="Loading the list" className={own ? "listpage mylist" : "listpage"}>
      <header className="paperhead">
        <span className={person ? "paperhead-in" : "paperhead-in skeleton"}>{person && <Paper person={person} />}</span>
        {!own && (
          <a className="roundbtn" href="#/" aria-label="Back to Home">
            <Icon name="chevron-left" size={24} weight={2.2} />
          </a>
        )}
        {editor && (
          <div className="moremenu" {...still}>
            <MoreShape label="More" />
          </div>
        )}
        <NameTag size="lg" sub={wishes === 0 ? undefined : <Words n={own ? 7 : 6} />}>
          <h1>{own ? "My list" : (theirs?.owner.name ?? <Words n={4} />)}</h1>
        </NameTag>
      </header>
      {!own && <ListTabs tab={tab} onTab={onTab} comments={0} newComments={theirs?.newComments ?? 0} />}
      {own || tab === "wishes" ? (
        <Wishes own={own} editor={editor} name={theirs?.owner.name} wishes={wishes} free={theirs?.availableCount} gifts={theirs?.myGifts} done={theirs?.done} />
      ) : tab === "gifts" ? (
        <YourGifts gifts={theirs?.myGifts} />
      ) : (
        <CommentsShape name={theirs?.owner.name} />
      )}
      {children}
    </Loading>
  );
}

/** MoreMenu's button. */
const MoreShape = ({ label }: { label: ReactNode }) => (
  <span className="btn small">
    {label}
    <Icon name="chevron-down" size={16} />
  </span>
);

/** The Wishes tab of someone's list, or all of your own. */
function Wishes({ own, editor, name, wishes, free, gifts, done }: { own: boolean; editor: boolean; name?: string; wishes?: number; free?: number; gifts?: number; done?: boolean }) {
  const detail = (label: string) => (
    <div className="detailrow">
      <button>
        <span className="k">{label}</span>
        <span className="v">
          <Words n={8} />
        </span>
        <Icon name="chevron-right" className="chev" size={18} />
      </button>
    </div>
  );
  return (
    <div className="listbody" {...still}>
      {editor && (
        <div className="owner-actions">
          <button className="btn primary">
            <Icon name="plus" weight={2.4} /> Add a wish
          </button>
          <CopiedLinkButton onLink={nothing} />
        </div>
      )}
      {(wishes ?? 0) >= 8 && (
        <ViewMenus narrowed={false}>
          <ViewSelect label="Sort by" value="" onChange={nothing} options={[{ value: "", label: own ? "My order" : `${name}'s order` }]} />
        </ViewMenus>
      )}
      {done && name ? (
        <DoneBuyingNote ownerName={name} onStillBuying={nothing} />
      ) : (
        <div className="items">
          {times(about(own ? wishes : free, 4), (i) =>
            editor ? (
              <RowShape
                key={i}
                i={i}
                line={i % 2 ? 0 : 12}
                end={
                  <>
                    <span className="price">
                      <Words n={5} />
                    </span>
                    <Chev />
                  </>
                }
              />
            ) : (
              <RowShape key={i} i={i} end={<RowButton>I'll get this</RowButton>} />
            ),
          )}
        </div>
      )}
      {!!gifts && (
        <section>
          <h2>You're getting</h2>
          <div className="items">
            {times(about(gifts, 1), (i) => (
              <RowShape key={i} i={i + 3} line={14} end={<Chev />} />
            ))}
          </div>
        </section>
      )}
      {!own && name && (
        <div className="folds">
          <div className="fold">
            <span className="foldhead">
              <span>Ideas for {name}</span>
              <Chev />
            </span>
          </div>
        </div>
      )}
      {editor && (
        <section className="aboutlist">
          <h2>{own ? "About your list" : `About ${name}'s list`}</h2>
          <div className="rows first">
            {["Shared with", `${own ? "Your" : `${name}'s`} sizes and likes`, "Christmas", `${own ? "Your" : `${name}'s`} birthday`, `${own ? "Your" : `${name}'s`} wrapping paper`].map((k) => (
              <div key={k}>{detail(k)}</div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

/** The Your gifts tab. */
const YourGifts = ({ gifts }: { gifts?: number }) => (
  <div className="listbody" {...still}>
    <div className="giftsfor">
      {gifts !== 0 && (
        <div className="giftsum">
          <div className="sumline">
            <span>
              <Words n={10} />
            </span>
            <span>
              <Words n={5} />
            </span>
          </div>
        </div>
      )}
      <div className="items">
        {times(about(gifts, 2), (i) => (
          <RowShape key={i} i={i} line={12} end={<Chev />} />
        ))}
      </div>
      <div className="actions person-actions">
        <button className="btn small">Add a gift not on the list</button>
      </div>
    </div>
    <span className="linkrow">
      <span className="linkrow-t">See your shopping for everyone</span>
      <Chev />
    </span>
  </div>
);

/** The Comments tab. */
const CommentsShape = ({ name }: { name?: string }) => (
  <div className="listbody" {...still}>
    <div className="comments">
      <p className="lede">{name ? `${name} can't see these.` : <Words n={22} />}</p>
      <div>
        {times(2, (i) => (
          <div key={i} className="comment">
            <SquareShape rem={2.25} />
            <div className="spacer">
              <div>
                <Words n={i ? 18 : 30} />
              </div>
              <div className="hint">
                <Words n={16} />
              </div>
            </div>
          </div>
        ))}
      </div>
      <div className="field">
        <label>Add a comment</label>
        <textarea disabled placeholder={name && `Everyone but ${name} will see this`} />
        <button className="btn primary start">Post</button>
      </div>
    </div>
  </div>
);

/** Shopping: what you've spent, and a few gifts under the people they're for. */
export function ShoppingSkeleton() {
  const { gifts, parcels } = seenAnswer<HomeView>("/api/home")?.shopping ?? {};
  // Each person something's for, with how many gifts that is.
  const cards: { who?: Person; gifts: number }[] = parcels
    ? [...new Map(parcels.map((g) => [g.for.id, g.for])).values()].map((who) => ({ who, gifts: parcels.filter((g) => g.for.id === who.id).length }))
    : [{ gifts: 2 }, { gifts: 2 }];
  return (
    <Loading label="Loading your shopping">
      <div className="titlehead">
        <h1>Shopping</h1>
        <p className="lede">Only you see this page.</p>
      </div>
      {gifts !== 0 && (
        <div className="shopgrid" {...still}>
          <div className="shoprail">
            <div>
              <p className="spendline">
                <b>
                  <Words n={9} />
                </b>
              </p>
              <div className="paperbar skeleton" />
              <p>
                <Words n={22} />
              </p>
            </div>
          </div>
          <div className="shopmain">
            {cards.map(({ who, gifts }, c) => (
              <section key={c} className="budget">
                <div className={who ? "band" : "band skeleton"}>
                  {who && (
                    <div className="band-in">
                      <Paper person={who} />
                    </div>
                  )}
                  {who ? <NameTag size="sm">{who.name}</NameTag> : <TagShape size="sm" n={c ? 4 : 5} />}
                  <span className="roundbtn">
                    <Icon name="chevron-down" size={22} weight={2.2} className="flip" />
                  </span>
                </div>
                <div className="bandline">
                  <span>
                    <Words n={11} />
                  </span>
                  <span>
                    <Words n={5} />
                  </span>
                </div>
                <div className="giftsfor">
                  <div className="items">
                    {times(gifts, (i) => (
                      <RowShape key={i} i={i + c} line={12} end={<RowButton>I bought it</RowButton>} />
                    ))}
                  </div>
                  <div className="actions person-actions">
                    <MoreShape label={who ? `More for ${who.name}` : <Words n={10} />} />
                  </div>
                </div>
              </section>
            ))}
          </div>
        </div>
      )}
    </Loading>
  );
}

/** Groups and sharing: a group and the people in it, then the sections that are always there. */
export function GroupsSkeleton() {
  const kept = seenAnswer<HomeView>("/api/home")?.shared.filter((l) => l.keeper) ?? [];
  const groups: (Group | undefined)[] = seenAnswer<Group[]>("/api/groups") ?? [undefined];
  const me = seenAnswer<Me>("/api/me")?.id;
  return (
    <Loading label="Loading your groups" className="narrowpage">
      <BackHead title="Groups and sharing" />
      <div {...still}>
        {groups.map((g, i) => (
          <section key={i} className="groupblock first">
            <div className="row">
              <div className="spacer">
                <h2>{g?.name ?? <Words n={8} />}</h2>
                <p className="lede">
                  <Words n={26} />
                </p>
                {g && !g.mine && <p className="hint">{g.owner.name} made this group.</p>}
              </div>
              {g?.mine !== false && <button className="btn small">Edit</button>}
            </div>
            <div className="members">
              {(g ? [g.owner, ...g.members] : [undefined, undefined, undefined, undefined]).map((p, m) => (
                <span key={m} className="member">
                  {p ? <Avatar person={p} size={50} /> : <SquareShape rem={3.125} />}
                  <span>{p ? (p.id === me ? "You" : p.name) : <Words n={4} />}</span>
                </span>
              ))}
            </div>
          </section>
        ))}
        <button className="linkrow add">
          <Icon name="plus" size={22} weight={2.2} />
          <span className="linkrow-t">{groups.length ? "Make another group" : "Make a group"}</span>
        </button>
        <section className="groupblock">
          <h2>Draw names</h2>
          <p className="lede">Like Secret Santa: everyone buys for one person.</p>
          <button className="btn start">Draw names</button>
        </section>
        <section className="groupblock">
          <h2>Lists you look after</h2>
          <p className="lede">For someone who won't use Wishy themselves, like a young child or a grandparent.</p>
          <div>
            {kept.map((l) => (
              <span key={l.id} className="listcard">
                <Avatar person={l.owner} size={52} />
                <span className="meta">
                  <span className="rowtitle">{l.owner.name}</span>
                  <span className="sub">
                    <Words n={14} />
                  </span>
                </span>
                <Chev />
              </span>
            ))}
            <button className="linkrow add">
              <Icon name="plus" size={22} weight={2.2} />
              <span className="linkrow-t">Make a list for someone else</span>
            </button>
          </div>
        </section>
        <section className="groupblock">
          <h2>Partner</h2>
          <p className="lede">Put a wish on both your lists, so it only gets bought once.</p>
        </section>
      </div>
    </Loading>
  );
}

/** Gift cards and vouchers: the ones with something left on them, and the way to add one. */
export function CardsSkeleton() {
  const toUse = seenAnswer<HomeView>("/api/home")?.cardsToUse;
  return (
    <Loading label="Loading your gift cards and vouchers" className="narrowpage">
      <BackHead title="Gift cards and vouchers" />
      {toUse !== 0 && (
        <div className="cardspage" {...still}>
          <p className="lede">Tap one to see how to use it.</p>
          <div className="items">
            {times(about(toUse, 3), (i) => (
              <RowShape key={i} i={i} end={<Chev />} />
            ))}
          </div>
          <button className="btn primary start">
            <Icon name="plus" weight={2.4} /> Add one
          </button>
        </div>
      )}
    </Loading>
  );
}
