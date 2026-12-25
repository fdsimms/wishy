import { useContext, useEffect, useRef, useState } from "react";
import type { Item, ListView, SavedIdea } from "../../../shared/types.ts";
import { ApiError, api, errorText, useLastAnswer } from "../api.ts";
import { useComingBack } from "../comingBack.ts";
import { AboutList } from "../AboutList.tsx";
import { BuyingCard } from "../BuyingCard.tsx";
import { CategoryGroups } from "../CategoryGroups.tsx";
import { Comments } from "../Comments.tsx";
import { CopiedLinkButton } from "../CopiedLinkButton.tsx";
import { DoneBuyingNote } from "../DoneBuyingNote.tsx";
import { GifterNote } from "../GifterNote.tsx";
import { GiftRow } from "../GiftRow.tsx";
import { GiftsFor, lastWrappedText } from "../GiftsFor.tsx";
import { SavedIdeaRow, SharedIdeaRow } from "../IdeaRows.tsx";
import { Fold, ListTabs, type ListTab } from "../ListTabs.tsx";
import { MoreMenu } from "../MoreMenu.tsx";
import { GiftPic, NameTag, Paper } from "../papers.tsx";
import { PrintSheet } from "../PrintSheet.tsx";
import { hasSharedLink, takeSharedLink } from "../sharedLink.ts";
import { ListSkeleton } from "../skeletons.tsx";
import { AccountContext, Icon, Nothing, SlowNote, ViewSelect, joinNames, money, useMe, useTitle, useToast } from "../ui.tsx";
import { ViewMenus } from "../ViewMenus.tsx";
import { ITEM_SORT_LABEL, categoryOptions, groupByCategory, groupsByDefault, inCategory, sortItems, type ItemSort } from "../viewing.ts";
import { iconFor } from "../wishIcon.tsx";
import { WishRow } from "../WishRow.tsx";
import { claimLines, isMine, isTaken, offListLines, othersLines, shortNames, wishFacts } from "../wishText.ts";
import { AboutFold, AboutSheet } from "../sheets/AboutSheet.tsx";
import { BulkSheet } from "../sheets/BulkSheet.tsx";
import { TakeButton } from "../sheets/ForSheet.tsx";
import { OffListSheet } from "../sheets/GiftSheets.tsx";
import { ToOpen } from "../sheets/OpenSheet.tsx";
import { WrapSheet } from "../sheets/WrapSheet.tsx";
import { GiftsGot } from "../sheets/GiftsGot.tsx";
import { ItemSheet } from "../sheets/ItemSheet.tsx";
import { ListSettingsSheet } from "../sheets/ListSettingsSheet.tsx";
import { PaperSheet } from "../sheets/PaperSheet.tsx";
import { SavedIdeaSheet } from "../sheets/SavedIdeaSheet.tsx";
import { ShareSheet } from "../sheets/ShareSheet.tsx";
import { WishSheet, takeLabel } from "../sheets/WishSheet.tsx";

type SheetState =
  | { kind: "item"; item?: Item; category?: string; link?: string }
  | { kind: "wish"; itemId: string }
  | { kind: "editIdea"; idea: SavedIdea }
  | { kind: "bulk" | "share" | "offlist" | "wrap" | "idea" | "settings" | "about" | "paper" }
  | null;

/** What an edit sends to put a draft on the list as it is. */
const publishBody = (it: Item) => ({
  title: it.title,
  notes: it.notes,
  priceCents: it.priceCents,
  priority: it.priority,
  qty: it.qty,
  openEnded: it.openEnded,
  exact: it.exact,
  image: it.image,
  emoji: it.emoji,
  links: it.links,
  draft: false,
});

/**
 * A list, yours or someone else's. Yours is the wishes and what's about the list, on one page. Someone else's
 * comes in tabs: the wishes still to choose from with your gifts under them, your gifts, and the comments.
 */
export function ListScreen({ id, opens, tab: startTab, wish }: { id: string; opens?: "share" | "add"; tab?: "gifts" | "comments"; wish?: string }) {
  const me = useMe();
  const account = useContext(AccountContext);
  const toast = useToast();
  // A list you've opened before shows as you left it while the newest copy loads.
  const [view, setViewState] = useLastAnswer<ListView>(`/api/lists/${id}`);
  // Comments that were new when this list was opened. Opening it marks them read, so the next answer
  // from the server (after any change) calls them old; this keeps them marked until you leave. Taken
  // from every answer as it arrives, since two that arrive together are drawn only once.
  const [newIds, setNewIds] = useState<Set<string>>(new Set());
  const setView = (v: ListView) => {
    const fresh = v.comments?.filter((c) => c.isNew).map((c) => c.id) ?? [];
    if (fresh.length) setNewIds((was) => new Set([...was, ...fresh]));
    setViewState(v);
  };
  const [error, setError] = useState("");
  const [sheet, setSheet] = useState<SheetState>(null);
  /** A wish being changed from its own sheet, by someone who looks after the list. */
  const [editing, setEditing] = useState<Item | null>(null);
  const [arranging, setArranging] = useState(false);
  // How the list is shown. The owner's order is the default; these only change what this person sees.
  const [sort, setSort] = useState<ItemSort>("order");
  const [category, setCategory] = useState("");
  const [show, setShow] = useState<"all" | "available" | "mine">("all");
  // null until the person chooses: then the list decides (groupsByDefault).
  const [grouped, setGrouped] = useState<boolean | null>(null);
  useEffect(() => {
    setGrouped(null);
    setSort("order");
    setCategory("");
    setShow("all");
  }, [id]);
  // A gifter's tab (ListTabs). It's kept in the address, without a new history entry, so a link can open one.
  const [tab, setTabState] = useState<ListTab>(startTab ?? "wishes");
  useEffect(() => {
    if (startTab) setTabState(startTab);
  }, [startTab]);
  const showTab = (t: ListTab) => {
    setTabState(t);
    history.replaceState(null, "", `#/list/${id}${t === "wishes" ? "" : `/${t}`}`);
    // Scrolled down a long tab, the next one starts at its top, under the tabs.
    const bar = document.querySelector(".listtabs");
    if (bar && bar.getBoundingClientRect().top < 0) bar.scrollIntoView({ block: "start" });
  };
  const busy = useRef(false);
  useTitle(view ? (view.isOwner ? "My list" : `${view.owner.name}'s list`) : "A wishlist");

  const [failedStatus, setFailedStatus] = useState(0);
  const failed = (e: unknown) => {
    setError(errorText(e));
    setFailedStatus(e instanceof ApiError ? e.status : 0);
  };
  const load = () => {
    setError("");
    api<ListView>("GET", `/api/lists/${id}`).then(setView, failed);
  };
  useEffect(load, [id]);
  // The list that's showing stays up, with whatever is open over it, unless it's no longer there.
  useComingBack(() => api<ListView>("GET", `/api/lists/${id}`).then(setView, (e) => (!view || (e instanceof ApiError && e.status === 404)) && failed(e)));

  // Opened from Home's "Share my list" or "Add a wish": put that sheet up once the list is here, and
  // take "/share" or "/add" off the address so going back or reloading doesn't put it up again.
  const asked = useRef(opens);
  useEffect(() => {
    if (!asked.current || !view) return;
    const kind = asked.current === "add" ? "item" : "share";
    asked.current = undefined;
    history.replaceState(null, "", `#/list/${id}`);
    if (view.isOwner || view.keeper) setSheet({ kind });
  }, [view]);

  // Opened at one wish (#/list/<id>/wish/<wish id>, from a gift on Shopping): put it up once, the same way.
  const askedWish = useRef(wish);
  if (wish) askedWish.current = wish;
  useEffect(() => {
    if (!askedWish.current || !view) return;
    const itemId = askedWish.current;
    askedWish.current = undefined;
    history.replaceState(null, "", `#/list/${id}`);
    if (!view.isOwner && view.items.some((x) => x.id === itemId)) setSheet({ kind: "wish", itemId });
  }, [view, wish]);

  // A link sent from another app (sharedLink.ts) starts a new item on your own list.
  useEffect(() => {
    if (!view?.isOwner || !hasSharedLink()) return;
    const link = takeSharedLink();
    if (link) setSheet({ kind: "item", link });
  }, [view]);

  /**
   * Runs a change that answers with the list, one at a time so a double tap doesn't claim twice.
   * Resolves true when the change was made.
   */
  const run = async (method: string, path: string, body?: unknown, done?: string): Promise<boolean> => {
    if (busy.current) return false;
    busy.current = true;
    try {
      const next = await api<ListView>(method, path, body);
      if (next?.id === id) setView(next);
      if (done) toast(done);
      // A gift or wish that's on two lists can be answered with the other one, and a saved idea's changes are
      // answered with only those ideas. This list is asked for again then, or it would show what it did before.
      if (next?.id !== id) await api<ListView>("GET", `/api/lists/${id}`).then(setView, (e) => toast(errorText(e)));
      return true;
    } catch (e) {
      toast(errorText(e));
      // Someone else may have changed the list; show it as it is now.
      api<ListView>("GET", `/api/lists/${id}`).then(setView, () => {});
      return false;
    } finally {
      busy.current = false;
    }
  };

  /**
   * Moves an item and saves the whole order. The screen changes at once; the server's answer isn't
   * applied, since a quick second tap can be answered first. A refusal reloads the list.
   */
  const move = (index: number, delta: number) => {
    if (!view) return;
    // Only what's on the list is arranged; drafts stay after it.
    const items = view.items.filter((x) => !x.draft);
    const [item] = items.splice(index, 1);
    items.splice(index + delta, 0, item);
    const all = [...items, ...view.items.filter((x) => x.draft)];
    setView({ ...view, items: all });
    api("PUT", `/api/lists/${id}/order`, { itemIds: all.map((x) => x.id) }).catch((e) => {
      toast(errorText(e));
      api<ListView>("GET", `/api/lists/${id}`).then(setView, () => {});
    });
  };

  // Dragging an item by its handle. The item follows the pointer; a line shows where it would land;
  // letting go moves it. Pointer events, so a finger works as well as a mouse. Positions are page
  // coordinates measured when the drag starts, so scrolling while dragging keeps the maths right.
  const [drag, setDrag] = useState<{ from: number; to: number; dy: number } | null>(null);
  const dragging = useRef<{ from: number; startY: number; startScroll: number; clientY: number; mids: number[]; to: number; raf: number } | null>(null);
  const itemEls = useRef<(HTMLDivElement | null)[]>([]);

  const track = () => {
    const d = dragging.current;
    if (!d) return;
    // Near the top or bottom edge, scroll so a long list can be dragged all the way.
    if (d.clientY < 90) window.scrollBy(0, -14);
    else if (d.clientY > window.innerHeight - 90) window.scrollBy(0, 14);
    const dy = d.clientY - d.startY + (window.scrollY - d.startScroll);
    const center = d.mids[d.from] + dy;
    let to = 0;
    d.mids.forEach((m, i) => {
      if (Math.abs(m - center) < Math.abs(d.mids[to] - center)) to = i;
    });
    d.to = to;
    setDrag((cur) => (cur && cur.to === to && cur.dy === dy ? cur : { from: d.from, to, dy }));
    d.raf = requestAnimationFrame(track);
  };
  const startDrag = (e: React.PointerEvent, from: number) => {
    if (e.button !== 0 || dragging.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const mids = itemEls.current.slice(0, view?.items.filter((x) => !x.draft).length).map((el) => {
      const r = el!.getBoundingClientRect();
      return r.top + window.scrollY + r.height / 2;
    });
    dragging.current = { from, startY: e.clientY, startScroll: window.scrollY, clientY: e.clientY, mids, to: from, raf: requestAnimationFrame(track) };
    setDrag({ from, to: from, dy: 0 });
  };
  const endDrag = (commit: boolean) => {
    const d = dragging.current;
    if (!d) return;
    cancelAnimationFrame(d.raf);
    dragging.current = null;
    setDrag(null);
    if (commit && d.to !== d.from) move(d.from, d.to - d.from);
  };
  useEffect(() => () => cancelAnimationFrame(dragging.current?.raf ?? 0), []);

  // A list that isn't there stays not there, which isn't something that went wrong: it says so
  // calmly, with the way home. Anything else may work on a second try.
  if (error)
    return (
      <div className="listpage center">
        <p className={failedStatus === 404 ? "lede" : "error"}>{error}</p>
        {failedStatus === 404 ? (
          <a className="btn primary" href="#/">
            Go to Home
          </a>
        ) : (
          <button className="btn" onClick={load}>
            Try again
          </button>
        )}
      </div>
    );
  if (!view)
    return (
      <div className="listpage">
        <ListSkeleton />
        <SlowNote onRetry={load} />
      </div>
    );

  const owner = view.isOwner;
  const ownerName = view.owner.name;
  const gifter = !owner;
  // Your own paper as you have it now: this answer may be from before you changed it.
  const person = owner ? { ...view.owner, paper: me.paper, ribbon: me.ribbon } : view.owner;
  // Someone who looks after the list for its person changes it like an owner, and gives gifts like everyone else.
  const editor = owner || !!view.keeper;
  // A gifter's page comes in tabs; the owner's is one page.
  const tabbed = gifter && !!view.myGifts;
  const onWishes = !tabbed || tab === "wishes";
  const myGifts = view.myGifts ?? [];

  // Drafts are the owner's alone, so they aren't part of the list as everyone else sees it.
  const listed = view.items.filter((i) => !i.draft);
  const drafts = view.items.filter((i) => i.draft);
  // The heart is left off when they really want every one of them: it says nothing then.
  const hearts = listed.length === 1 || listed.some((i) => i.priority !== "really");

  // Sorting and filtering never apply while arranging: the order being arranged is the whole list's.
  const order = listed.map((it, i) => ({ it, i }));
  const categories = categoryOptions(listed.map((i) => i.category));
  const groupedNow = grouped ?? groupsByDefault(listed.map((i) => i.category));
  const chosenCategory = categories.some((c) => c.value === category) ? category : "";
  const chosenShow = gifter ? show : "all";
  const narrowed = arranging
    ? order
    : sortItems(
        order.filter(({ it }) => inCategory(it.category, chosenCategory) && (chosenShow === "all" || (chosenShow === "available" ? !isTaken(it) : isMine(it)))),
        sort,
      );
  const narrowing = !arranging && (chosenCategory !== "" || chosenShow !== "all");
  // A gifter sees what they can still get, in the owner's order, then their own gifts, then what someone else has
  // taken, folded away: the reason to open a list is to find what isn't taken.
  const open = gifter && !arranging ? narrowed.filter(({ it }) => !isTaken(it) && !isMine(it)) : narrowed;
  const done = gifter ? narrowed.filter(({ it }) => isTaken(it) && !isMine(it)) : [];
  const shownIds = new Set(narrowed.map(({ it }) => it.id));
  const yours = myGifts.filter((g) => (g.itemId ? shownIds.has(g.itemId) : !narrowing));
  // Gifts not on the list that someone else is giving. Your own are among yours.
  const othersOff = gifter && !narrowing ? (view.offList ?? []).filter((o) => !o.mine) : [];
  const takenCount = done.length + othersOff.length;
  const takers = shortNames([...done.flatMap(({ it }) => it.claims ?? []), ...othersOff].flatMap((c) => c.givers).filter((g) => g.id !== me.id));
  // Done buying for them: what's still available is folded too. Not while narrowing down, which asked to see
  // particular wishes.
  const doneBuying = gifter && !!view.buying?.done && !narrowing;
  // Sorting and narrowing earn their place on a list long enough to scroll; a shorter one is read at a glance. They
  // stay while something is narrowed or sorted, so it can be put back.
  const showControls = onWishes && !arranging && (listed.length >= 8 || narrowing || sort !== "order");
  const left = listed.filter((i) => !isTaken(i)).length;
  const count = (n: number) => (n === 1 ? "1 wish" : `${n} wishes`);
  const giftFor = (it: Item) => myGifts.find((g) => g.itemId === it.id);
  const openWish = (itemId: string) => setSheet({ kind: "wish", itemId });
  const ideaCount = (view.ideas?.length ?? 0) + (gifter ? (view.saved?.length ?? 0) : 0);

  /** A wish on someone else's list. */
  const wishRow = ({ it }: { it: Item }) => (
    <WishRow
      key={it.id}
      pic={<GiftPic person={person} wrap={!isTaken(it) ? "open" : it.claims!.every((c) => c.status === "bought") ? "bought" : "picked"} icon={iconFor(it.title, it.category)} image={it.image} secret />}
      title={it.title}
      wants={hearts && it.priority === "really"}
      note={it.notes}
      facts={[money(it.priceCents), ...wishFacts(it), ...othersLines(it)]}
      secret
      className={isTaken(it) ? "taken" : ""}
      onOpen={() => openWish(it.id)}
      end={
        !isTaken(it) && (
          <TakeButton label={takeLabel(it)} title={it.title} name={ownerName} listId={view.id} choices={view.occasions} onPick={(body) => run("POST", `/api/items/${it.id}/claim`, body, `You're getting this. ${ownerName} can't see it.`)} />
        )
      }
    />
  );

  /** A wish on your own list, or a draft: a tap opens it to change it. */
  const ownRow = ({ it, i }: { it: Item; i: number }) => (
    <WishRow
      key={it.id}
      rowRef={(el) => {
        if (!it.draft) itemEls.current[i] = el;
      }}
      style={drag?.from === i ? { transform: `translateY(${drag.dy}px)` } : undefined}
      className={drag?.from === i ? "dragging" : drag && drag.to !== drag.from && drag.to === i ? (drag.to > drag.from ? "drop-below" : "drop-above") : ""}
      pic={<GiftPic person={person} wrap="open" icon={iconFor(it.title, it.category)} image={it.image} />}
      title={it.title}
      wants={hearts && it.priority === "really"}
      note={it.notes}
      facts={[
        ...wishFacts(it),
        it.onlyFor && `Only ${it.onlyFor.length === 0 ? "you" : it.onlyFor.length > 3 ? `${it.onlyFor.length} people` : joinNames(it.onlyFor)} can see it`,
        it.shared && `Also on ${it.shared.with.name}'s list`,
      ]}
      openLabel={`Edit ${it.title}`}
      onOpen={arranging ? undefined : () => setSheet({ kind: "item", item: it })}
      end={
        it.draft ? (
          <button className="btn small" onClick={() => run("PATCH", `/api/items/${it.id}`, publishBody(it), owner ? "Added to your list" : "Added to the list")}>
            Add to {owner ? "my" : "the"} list
          </button>
        ) : (
          <>
            <span className="price">{money(it.priceCents)}</span>
            {!arranging && <Icon name="chevron-right" className="chev" />}
          </>
        )
      }
    >
      {arranging && (
        <div className="actions">
          <button
            className="btn small grab"
            aria-label={`Drag ${it.title} to a new spot`}
            onPointerDown={(e) => startDrag(e, i)}
            onPointerMove={(e) => {
              if (dragging.current) dragging.current.clientY = e.clientY;
            }}
            onPointerUp={() => endDrag(true)}
            onPointerCancel={() => endDrag(false)}
          >
            <Icon name="grip" size={18} /> Drag
          </button>
          <button className="btn small" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move ${it.title} up`}>
            <Icon name="arrow-up" size={18} /> Up
          </button>
          <button className="btn small" disabled={i === listed.length - 1} onClick={() => move(i, 1)} aria-label={`Move ${it.title} down`}>
            <Icon name="arrow-down" size={18} /> Down
          </button>
          {i > 1 && (
            <button className="btn ghost small" onClick={() => move(i, -i)}>
              To the top
            </button>
          )}
        </div>
      )}
    </WishRow>
  );
  const row = gifter && !arranging ? wishRow : ownRow;

  /** The form for a wish: a new one, or `item` to change it. */
  const itemForm = (o: { item?: Item; link?: string; category?: string; onClose: () => void }) => (
    <ItemSheet {...o} listId={view.id} owner={person} people={view.people} partner={view.partner} usedCategories={view.items.map((i) => i.category)} forName={view.keeper ? ownerName : undefined} onSaved={setView} />
  );

  const more = editor && (
    <MoreMenu
      label="More"
      items={[
        { label: "Edit list", icon: "pencil", onClick: () => setSheet({ kind: "settings" }) },
        // Not while arranging, or on another tab, where the wishes they change aren't.
        ...(!arranging && onWishes
          ? [
              { label: "Add several", icon: "plus-square" as const, onClick: () => setSheet({ kind: "bulk" }) },
              ...(listed.length > 1 ? [{ label: "Arrange", icon: "grip" as const, onClick: () => setArranging(true) }] : []),
            ]
          : []),
        { label: "Print", icon: "printer", onClick: () => window.print() },
      ]}
    />
  );

  return (
    <div className={owner ? "listpage mylist" : "listpage"}>
      <PrintSheet view={view} status={gifter ? (it) => claimLines(it, me.id).map((line) => <div key={line}>{line}</div>) : undefined} />
      <header className="paperhead">
        <div className="paperhead-in">
          <Paper person={person} />
        </div>
        {gifter && (
          <a className="roundbtn" href="#/" aria-label="Back to Home">
            <Icon name="chevron-left" size={24} weight={2.2} />
          </a>
        )}
        {more}
        <NameTag size="lg" sub={listed.length === 0 ? undefined : owner ? count(listed.length) : left === 0 ? "Someone is getting every wish" : `${count(left)} left`}>
          <h1>{owner ? "My list" : ownerName}</h1>
        </NameTag>
      </header>
      {tabbed && <ListTabs tab={tab} onTab={showTab} comments={view.comments?.length ?? 0} newComments={view.comments?.filter((c) => newIds.has(c.id)).length ?? 0} />}

      {onWishes && (
        <div className="listbody">
          {owner && <ToOpen gifts={view.received ?? []} onOpened={load} />}
          {owner && !arranging && <GiftsGot view={view} person={person} run={run} />}
          {owner && !arranging && !view.people.length && listed.length > 0 && (
            <div className="callout">
              <h2>Nobody can see this list yet</h2>
              <p>Share it so your family knows what to get you.</p>
              <button className="btn start" onClick={() => setSheet({ kind: "share" })}>
                Share my list
              </button>
            </div>
          )}
          {gifter && <GifterNote name={ownerName} />}

          {editor && !arranging && (
            <>
              {listed.length === 0 && <p className="lede">{owner ? "Nothing on your list yet. Add the first thing you'd like." : `Nothing on ${ownerName}'s list yet. Add the first thing for them.`}</p>}
              <div className="owner-actions">
                <button className="btn primary" onClick={() => setSheet({ kind: "item" })}>
                  <Icon name="plus" weight={2.4} /> Add a wish
                </button>
                <CopiedLinkButton onLink={(link) => setSheet({ kind: "item", link })} />
              </div>
            </>
          )}
          {arranging && (
            <div className="row">
              <span className="lede spacer">Put what you want most at the top. Everyone sees this order.</span>
              <button className="btn primary" onClick={() => setArranging(false)}>
                Done
              </button>
            </div>
          )}

          {gifter && !editor && <AboutFold about={view.about} name={ownerName} />}
          {!editor && listed.length === 0 && <Nothing>{`${ownerName} hasn't added anything yet. Check back soon.`}</Nothing>}

          {showControls && (
            <ViewMenus narrowed={narrowing}>
              <ViewSelect
                label="Sort by"
                value={sort}
                onChange={(v) => setSort(v as ItemSort)}
                options={[{ value: "order", label: owner ? "My order" : `${ownerName}'s order` }, ...Object.entries(ITEM_SORT_LABEL).map(([value, label]) => ({ value, label }))]}
              />
              {categories.length > 0 && <ViewSelect label="Category" value={chosenCategory} onChange={setCategory} options={categories} />}
              {categories.length > 0 && <ViewSelect label="Group by" value={groupedNow ? "category" : ""} onChange={(v) => setGrouped(v === "category")} options={[{ value: "", label: "No grouping" }, { value: "category", label: "Category" }]} />}
              {gifter && (
                <ViewSelect
                  label="Show"
                  value={chosenShow}
                  onChange={(v) => setShow(v as typeof show)}
                  options={[
                    { value: "all", label: "Everything" },
                    { value: "available", label: "Still available" },
                    { value: "mine", label: "What I'm getting" },
                  ]}
                />
              )}
            </ViewMenus>
          )}
          {narrowing && (
            <p className="viewnote">
              Showing {narrowed.length} of {listed.length}
              <button
                className="btn ghost"
                onClick={() => {
                  setCategory("");
                  setShow("all");
                }}
              >
                Show everything
              </button>
            </p>
          )}
          {listed.length > 0 && narrowed.length === 0 && <Nothing>Nothing here matches. Tap "Show everything" to see the whole list.</Nothing>}

          {doneBuying ? (
            <DoneBuyingNote ownerName={ownerName} onStillBuying={() => run("PUT", `/api/lists/${view.id}/buying`, { done: false })} />
          ) : (
            open.length > 0 &&
            (groupedNow && categories.length > 0 && !arranging ? (
              <CategoryGroups scope={id} groups={groupByCategory(open)} card={row} onAdd={editor ? (key) => setSheet({ kind: "item", category: key }) : undefined} />
            ) : (
              <div className={arranging ? "items arranging" : "items"}>{open.map(row)}</div>
            ))
          )}

          {yours.length > 0 && !arranging && (
            <section>
              <h2>You're getting</h2>
              <div className="items">
                {yours.map((g) => (
                  <GiftRow key={g.claimId} gift={g} run={run} personId={view.owner.id} lastWrapped={lastWrappedText(myGifts, g, ownerName)} onWish={openWish} />
                ))}
              </div>
            </section>
          )}

          {gifter && !arranging && (
            <div className="folds">
              {doneBuying && open.length > 0 && (
                <Fold title={open.length === 1 ? "1 is still available" : `${open.length} are still available`}>
                  <div className="items">{open.map(row)}</div>
                </Fold>
              )}
              {takenCount > 0 && (
                <Fold title={`${takenCount}${open.length + yours.length ? " more" : ""} ${takenCount === 1 ? "is" : "are"} taken by ${takers}`}>
                  <div className="items">
                    {done.map(wishRow)}
                    {othersOff.map((o) => (
                      <WishRow key={o.id} pic={<GiftPic person={person} wrap={o.status === "bought" ? "bought" : "picked"} icon={iconFor(o.title)} secret />} title={o.title} facts={offListLines(o)} secret className="taken" />
                    ))}
                  </div>
                </Fold>
              )}
              {view.seesGifts && !narrowing && (
                <Fold title={ideaCount === 1 ? "1 idea" : ideaCount ? `${ideaCount} ideas` : `Ideas for ${ownerName}`}>
                  <p className="lede">{ownerName} can't see these.</p>
                  {ideaCount > 0 && (
                    <div className="items">
                      {view.ideas?.map((d) => <SharedIdeaRow key={d.id} idea={d} run={run} owner={person} listId={view.id} occasions={view.occasions} />)}
                      {view.saved?.map((s) => <SavedIdeaRow key={s.id} idea={s} run={run} onEdit={() => setSheet({ kind: "editIdea", idea: s })} />)}
                    </div>
                  )}
                  <button className="btn small start no-print" onClick={() => setSheet({ kind: "idea" })}>
                    Add an idea
                  </button>
                </Fold>
              )}
            </div>
          )}

          {editor && !arranging && drafts.length > 0 && (
            <section>
              <h2>Drafts</h2>
              <p className="lede">{owner ? "Only you can see these. Add one to your list when you've decided." : "Only the people who look after this list can see these."}</p>
              <div className="items">{drafts.map((it) => ownRow({ it, i: -1 }))}</div>
            </section>
          )}

          {editor && !arranging && (
            <AboutList
              view={{ ...view, owner: person }}
              name={owner ? undefined : ownerName}
              onShare={() => setSheet({ kind: "share" })}
              onSizes={() => setSheet({ kind: "about" })}
              onDates={() => setSheet({ kind: "settings" })}
              onPaper={() => (owner ? account.paper() : setSheet({ kind: "paper" }))}
            />
          )}
          {!editor && listed.length > 0 && (
            <div className="pagefoot no-print">
              {/* Few people print, so it's a plain helper at the foot of the wishes. Whoever changes the list has it under More. */}
              <button className="btn ghost" onClick={() => window.print()}>
                Print this list
              </button>
              {view.ownerGroups.length > 0 && <span className="hint">You're both in {joinNames(view.ownerGroups.map((name) => ({ id: name, name })))}</span>}
            </div>
          )}
        </div>
      )}

      {tabbed && tab === "gifts" && (
        <div className="listbody">
          <GiftsFor
            person={view.owner}
            gifts={myGifts}
            budget={view.budgetCents ?? null}
            run={run}
            onBudget={load}
            onWish={openWish}
            summary
            empty={`Nothing yet. Tap "I'll get this" on a wish, or add something that's not on the list.`}
            actions={
              <>
                <button className="btn small" onClick={() => setSheet({ kind: "offlist" })}>
                  Add a gift not on the list
                </button>
                {view.canWrap && (
                  <button className="btn small" onClick={() => setSheet({ kind: "wrap" })}>
                    Send something to open
                  </button>
                )}
              </>
            }
          />
          {/* Under your gifts: it's a choice you make once, and the gifts are what you came for. */}
          {!view.keeper && view.buying && <BuyingCard buying={view.buying} ownerName={ownerName} gifts={myGifts} onChange={(change) => run("PUT", `/api/lists/${view.id}/buying`, change)} />}
          <a className="linkrow" href="#/shopping">
            <span className="linkrow-t">See your shopping for everyone</span>
            <Icon name="chevron-right" className="chev" />
          </a>
        </div>
      )}
      {tabbed && tab === "comments" && view.comments && (
        <div className="listbody">
          <Comments comments={view.comments} newIds={newIds} ownerName={ownerName} run={run} listId={view.id} />
        </div>
      )}

      {sheet?.kind === "wish" &&
        view.items
          .filter((x) => x.id === sheet.itemId)
          .map((it) => (
            <WishSheet
              key={it.id}
              item={it}
              view={view}
              gift={giftFor(it)}
              run={run}
              lastWrapped={giftFor(it) && lastWrappedText(myGifts, giftFor(it)!, ownerName)}
              onEdit={editor ? () => setEditing(it) : undefined}
              onClose={() => setSheet(null)}
            />
          ))}
      {sheet?.kind === "item" && itemForm({ item: sheet.item, link: sheet.link, category: sheet.category, onClose: () => setSheet(null) })}
      {/* Over the wish it was opened from, which is there again once it's closed. */}
      {editing && itemForm({ item: editing, onClose: () => setEditing(null) })}
      {sheet?.kind === "about" && <AboutSheet personId={view.owner.id} name={ownerName} own={owner} about={view.about} pronouns={view.pronouns} onSaved={load} onClose={() => setSheet(null)} />}
      {sheet?.kind === "paper" && <PaperSheet person={view.owner} own={false} onSaved={load} onClose={() => setSheet(null)} />}
      {sheet?.kind === "bulk" && <BulkSheet listId={view.id} onSaved={setView} onClose={() => setSheet(null)} />}
      {sheet?.kind === "share" && <ShareSheet view={view} onChanged={setView} onClose={() => setSheet(null)} />}
      {sheet?.kind === "settings" && <ListSettingsSheet view={view} onSaved={setView} onClose={() => setSheet(null)} />}
      {sheet?.kind === "offlist" && <OffListSheet view={view} onSaved={setView} onClose={() => setSheet(null)} />}
      {sheet?.kind === "wrap" && <WrapSheet listId={view.id} name={ownerName} occasions={view.occasions} run={run} onClose={() => setSheet(null)} />}
      {sheet?.kind === "idea" && <SavedIdeaSheet person={view.owner} list={view} onSaved={load} onClose={() => setSheet(null)} />}
      {sheet?.kind === "editIdea" && <SavedIdeaSheet person={view.owner} idea={sheet.idea} onSaved={load} onClose={() => setSheet(null)} />}
    </div>
  );
}
