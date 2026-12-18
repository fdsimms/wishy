import { useEffect, useRef, useState } from "react";
import { categoryLabel, type Claim, type Comment, type Item, type ListView, type OffListGift, type Person, type SavedIdea, type ShoppingGift } from "../../../shared/types.ts";
import { PriceCheckButton } from "../PriceCheckButton.tsx";
import { ApiError, api, errorText, useLastAnswer } from "../api.ts";
import { ListSkeleton } from "../skeletons.tsx";
import { Avatar, Bow, Icon, Nothing, PriorityBadge, Thumb, SlowNote, TopBar, confetti, useTitle, filledIn, joinNames, longDate, money, stepLabel, stepOf, useMe, useToast, ViewSelect } from "../ui.tsx";
import { ITEM_SORT_LABEL, categoryOptions, groupByCategory, groupsByDefault, inCategory, inOccasion, occasionOptions, sortItems, type ItemSort } from "../viewing.ts";
import { BuyingCard } from "../BuyingCard.tsx";
import { DoneBuyingNote } from "../DoneBuyingNote.tsx";
import { SavedIdeaRow, SharedIdeaRow } from "../IdeaRows.tsx";
import { GiftSteps, type GiftRun } from "../GiftRow.tsx";
import { GiftsFor, lastWrappedText } from "../GiftsFor.tsx";
import { Fold, ListTabs, type ListTab } from "../ListTabs.tsx";
import { PrintSheet } from "../PrintSheet.tsx";
import { availableText } from "../ListAvailability.tsx";
import { CategoryGroups } from "../CategoryGroups.tsx";
import { ItemSheet } from "../sheets/ItemSheet.tsx";
import { hasSharedLink, takeSharedLink } from "../sharedLink.ts";
import { BulkSheet } from "../sheets/BulkSheet.tsx";
import { ShareSheet } from "../sheets/ShareSheet.tsx";
import { OffListSheet } from "../sheets/GiftSheets.tsx";
import { ListSettingsSheet } from "../sheets/ListSettingsSheet.tsx";
import { SavedIdeaSheet } from "../sheets/SavedIdeaSheet.tsx";
import { KeeperBanner } from "../sheets/KeptSheets.tsx";
import { AboutCard, AboutSheet, saysAnything } from "../sheets/AboutSheet.tsx";
import { ThankYous } from "../sheets/ThankYous.tsx";
import { ChangeDayButton, TakeButton, dayLabel, type Day } from "../sheets/DaySheet.tsx";
import { WishRow } from "../WishRow.tsx";
import { ViewMenus } from "../ViewMenus.tsx";
import { CopiedLinkButton } from "../CopiedLinkButton.tsx";
import { MoreMenu } from "../MoreMenu.tsx";
import { GifterNote } from "../GifterNote.tsx";
import { WishSheet } from "../sheets/WishSheet.tsx";

type SheetState = { kind: "item"; item?: Item; category?: string; link?: string } | { kind: "bulk" } | { kind: "share" } | { kind: "offlist" } | { kind: "idea" } | { kind: "editIdea"; idea: SavedIdea } | { kind: "settings" } | { kind: "about" } | { kind: "wish"; itemId: string } | null;

/**
 * Opens the browser's print dialog. What prints is PrintSheet, a page of its own; the rest of the screen is hidden.
 * Your own list has Print in its More menu; anyone else's has it at the foot of the wishes, a plain helper rather
 * than a button beside the name, since few people print.
 */
function PrintButton() {
  return (
    <div className="pagefoot no-print">
      <button className="btn ghost small" onClick={() => window.print()}>
        <Icon name="printer" size={16} /> Print this list
      </button>
    </div>
  );
}

export function ListScreen({ id, opens, tab: startTab }: { id: string; opens?: "share" | "add"; tab?: "gifts" | "comments" }) {
  const me = useMe();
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
  const [arranging, setArranging] = useState(false);
  // How the list is shown. The owner's order is the default; these only change what this person sees.
  const [sort, setSort] = useState<ItemSort>("order");
  const [category, setCategory] = useState("");
  const [occasion, setOccasion] = useState("");
  const [show, setShow] = useState<"all" | "available" | "mine">("all");
  // null until the person chooses: then the list decides (groupsByDefault).
  const [grouped, setGrouped] = useState<boolean | null>(null);
  useEffect(() => {
    setGrouped(null);
    setSort("order");
    setCategory("");
    setOccasion("");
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
  // On and after the reveal date, the owner's list opens as boxes to unwrap; this shows it as usual.
  const [plainView, setPlainView] = useState(false);
  const busy = useRef(false);
  useTitle(view ? (view.isOwner ? "Your wishlist" : `${view.owner.name}'s list`) : "A wishlist");

  const [failedStatus, setFailedStatus] = useState(0);
  const load = () => {
    setError("");
    api<ListView>("GET", `/api/lists/${id}`).then(setView, (e) => {
      setError(errorText(e));
      setFailedStatus(e instanceof ApiError ? e.status : 0);
    });
  };
  useEffect(load, [id]);

  // Opened from Home's "Share my list" or "Add something": put that sheet up once the list is here, and
  // take "/share" or "/add" off the address so going back or reloading doesn't put it up again.
  const asked = useRef(opens);
  useEffect(() => {
    if (!asked.current || !view) return;
    const kind = asked.current === "add" ? "item" : "share";
    asked.current = undefined;
    history.replaceState(null, "", `#/list/${id}`);
    if (view.isOwner || view.keeper) setSheet({ kind });
  }, [view]);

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
      if (next.id === id) setView(next);
      if (done) toast(done);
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

  /** For the ideas kept just for you, whose changes answer with those ideas rather than the list: makes the change, then reloads. */
  const runThenLoad: GiftRun = async (method, path, body, done) => {
    const ok = await run(method, path, body, done);
    if (ok) load();
    return ok;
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
  if (error && failedStatus === 404)
    return (
      <div className="listpage">
        <TopBar back />
        <div className="card">
          <Nothing icon="gift">{error}</Nothing>
          <a className="btn primary full" href="#/">
            Go to Home
          </a>
        </div>
      </div>
    );
  if (error)
    return (
      <div className="listpage">
        <TopBar back />
        <p className="error">{error}</p>
        <button className="btn retry" onClick={load}>
          Try again
        </button>
      </div>
    );
  if (!view)
    return (
      <>
        <TopBar back />
        <ListSkeleton />
        <SlowNote onRetry={load} />
      </>
    );

  const owner = view.isOwner;
  const ownerName = view.owner.name;
  const revealing = owner && view.seesGifts && !plainView;
  // Other occasions on the list whose date hasn't come yet, for the owner's banner.
  const todayYmd = new Date().toLocaleDateString("en-CA");
  const waiting = view.occasions
    .filter((o) => o.revealOn > todayYmd)
    .map((o) => ` For ${o.name}, you'll see it from ${longDate(o.revealOn)}.`)
    .join("");
  const gifter = !owner;
  // Someone who looks after the list for its person changes it like an owner, and gives gifts like everyone else.
  const editor = owner || !!view.keeper;
  // A gifter's page comes in tabs; the owner's is one page.
  const tabbed = gifter && !!view.myGifts;
  const onWishes = !tabbed || tab === "wishes";

  // Hide the priority badge when every item has the same one: it says nothing then.
  // Drafts are the owner's alone, so they aren't part of the list as everyone else sees it.
  const listed = view.items.filter((i) => !i.draft);
  const drafts = view.items.filter((i) => i.draft);
  const mixedPriorities = new Set(listed.map((i) => i.priority)).size > 1 || listed.length === 1;

  // A gifter sees what they can still get first, in the owner's order, with their own gifts among
  // them. What someone else has fully taken goes underneath, quietly: it's done, and the reason to
  // open a list is to find what isn't.
  const order = listed.map((it, i) => ({ it, i }));
  const doneByOthers = (it: Item) => gifter && isTaken(it) && !it.claims?.some((c) => c.mine);
  // Sorting and filtering never apply while arranging: the order being arranged is the whole list's.
  const categories = categoryOptions(listed.map((i) => i.category));
  const groupedNow = grouped ?? groupsByDefault(listed.map((i) => i.category));
  const chosenCategory = categories.some((c) => c.value === category) ? category : "";
  const occasions = occasionOptions(view.title, view.occasions);
  const chosenOccasion = occasions.some((o) => o.value === occasion) ? occasion : "";
  const days: Day[] = [{ value: "", label: view.title }, ...view.occasions.map((o) => ({ value: o.id, label: o.name }))];
  const chosenShow = gifter ? show : "all";
  const narrowed = arranging
    ? order
    : sortItems(
        order.filter(({ it }) => inCategory(it.category, chosenCategory) && inOccasion(it.occasion, chosenOccasion) && (chosenShow === "all" || (chosenShow === "available" ? !isTaken(it) : !!it.claims?.some((c) => c.mine)))),
        sort,
      );
  const narrowing = !arranging && (chosenCategory !== "" || chosenOccasion !== "" || chosenShow !== "all");
  const open = narrowed.filter(({ it }) => !doneByOthers(it));
  const done = narrowed.filter(({ it }) => doneByOthers(it));
  // Done buying for them: your own gifts stay, and what's still available folds under them. Not while
  // narrowing down, which asked to see particular wishes.
  const stillOpen = gifter && view.buying?.done && !narrowing && !arranging ? open.filter(({ it }) => !it.claims?.some((c) => c.mine)) : [];
  const shownOpen = stillOpen.length ? open.filter((row) => !stillOpen.includes(row)) : open;
  // Sorting and narrowing earn their place on a list long enough to scroll; a shorter one is read at a glance. They
  // stay while something is narrowed or sorted, so it can be put back.
  const showControls = !revealing && !arranging && (listed.length >= 6 || narrowing || sort !== "order");
  const available = listed.filter((i) => !isTaken(i)).length;
  const newComments = view.comments?.filter((c) => newIds.has(c.id)).length ?? 0;
  // Gifts not on the list that someone else is giving. Your own are in "Your gifts".
  const othersOff = gifter ? (view.offList ?? []).filter((o) => !o.mine) : [];

  const ideas = (
    <>
      {gifter && <p className="hint">{ownerName} can't see these.</p>}
      {(view.ideas?.length ?? 0) + (gifter ? (view.saved?.length ?? 0) : 0) > 0 && (
        <div className="card">
          {view.ideas?.map((d) => <SharedIdeaRow key={d.id} idea={d} run={run} gifter={gifter} />)}
          {gifter && view.saved?.map((s) => <SavedIdeaRow key={s.id} idea={s} run={runThenLoad} onEdit={() => setSheet({ kind: "editIdea", idea: s })} labelled />)}
        </div>
      )}
      {gifter && (
        <button className="btn small start no-print" onClick={() => setSheet({ kind: "idea" })}>
          Add an idea
        </button>
      )}
    </>
  );

  // Inside a category's group the category goes without saying, so its pill is left off there.
  const card = ({ it, i }: { it: Item; i: number }, inCategoryGroup = false, whole = false) => {
    const isDraft = !!it.draft;
    const mine = !!it.claims?.some((c) => c.mine);
    const editable = editor && !arranging;
    const cls = ["item", mine ? "wrapped" : "", doneByOthers(it) ? "taken" : "", editable ? "tappable" : "", drag?.from === i ? "dragging" : "", drag && drag.to !== drag.from && drag.to === i ? (drag.to > drag.from ? "drop-below" : "drop-above") : ""];
    const occasionName = view.occasions.length ? (it.occasion === "any" ? "" : (view.occasions.find((o) => o.id === it.occasion)?.name ?? view.title)) : "";
    const gifterActions = (main?: boolean) => <GifterActions item={it} run={run} ownerName={ownerName} days={days} gift={view.myGifts?.find((g) => it.claims?.some((c) => c.mine && c.id === g.claimId))} lastWrapped={(g) => lastWrappedText(view.myGifts!, g, ownerName)} main={main} />;
    // Someone else's list is short rows, each opening the whole wish in a sheet (WishRow.tsx). Not for whoever looks after it: they edit wishes from there.
    if (!editor && !whole)
      return (
        <div key={it.id} className={cls.filter(Boolean).join(" ")}>
          {mine && <Bow />}
          <WishRow item={it} showPriority={mixedPriorities} occasion={occasionName} status={<ClaimTags item={it} meId={me.id} owner={false} days={days} />} action={gifterActions(true)} onOpen={() => setSheet({ kind: "wish", itemId: it.id })} />
        </div>
      );
    return (
      <div
        key={it.id}
        ref={(el) => {
          if (!isDraft) itemEls.current[i] = el;
        }}
        className={cls.filter(Boolean).join(" ")}
        style={drag?.from === i ? { transform: `translateY(${drag.dy}px)` } : undefined}
      >
        {/* A gift you're getting is wrapped, with a bow (styles.css, "Wrapped gifts"). */}
        {mine && <Bow />}
        <ItemBody item={it} showPriority={mixedPriorities && !isDraft} showCategory={!inCategoryGroup} secret={gifter} picture={!whole} occasion={occasionName} onOpen={editable ? () => setSheet({ kind: "item", item: it }) : undefined} />
        {it.claims && !isDraft && <ClaimTags item={it} meId={me.id} owner={owner} days={days} />}
        {isDraft ? (
          <div className="actions">
            <button className="btn small" onClick={() => run("PATCH", `/api/items/${it.id}`, publishBody(it), owner ? "Added to your list" : "Added to the list")}>
              {owner ? "Add to my list" : "Add to the list"}
            </button>
          </div>
        ) : editor && arranging ? (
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
              <Icon name="grip" size={16} /> Drag
            </button>
            <button className="btn small" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move ${it.title} up`}>
              <Icon name="arrow-up" size={16} /> Up
            </button>
            <button className="btn small" disabled={i === listed.length - 1} onClick={() => move(i, 1)} aria-label={`Move ${it.title} down`}>
              <Icon name="arrow-down" size={16} /> Down
            </button>
            {i > 0 && (
              <button className="btn ghost small" onClick={() => move(i, -i)}>
                Move to the top
              </button>
            )}
          </div>
        ) : owner ? null : (
          gifterActions()
        )}
      </div>
    );
  };

  const addButtons = (
    <div className="owner-actions">
      <button className="btn primary grow" onClick={() => setSheet({ kind: "item" })}>
        Add something
      </button>
      <CopiedLinkButton onLink={(link) => setSheet({ kind: "item", link })} />
    </div>
  );

  return (
    <div className="listpage">
      <PrintSheet view={view} status={gifter ? (it) => <ClaimTags item={it} meId={me.id} owner={false} days={days} /> : undefined} />
      <TopBar back />
      {owner ? (
        <div className="pagehead more">
          <div className="grow">
            <h1>Your wishlist</h1>
            <p className="hint">{view.title}</p>
            {listed.length > 0 && <p className="hint">{listed.length === 1 ? "1 wish" : `${listed.length} wishes`}</p>}
          </div>
          {/* Everything but adding a wish: Add several and Arrange only where the buttons below would be (not while arranging or on a reveal). */}
          <MoreMenu
            label="More"
            items={[
              { label: "Edit list", icon: "pencil", onClick: () => setSheet({ kind: "settings" }) },
              ...(editor && !arranging && !revealing && onWishes
                ? [
                    { label: "Add several", icon: "plus-square" as const, onClick: () => setSheet({ kind: "bulk" }) },
                    ...(listed.length > 1 ? [{ label: "Arrange", icon: "grip" as const, onClick: () => setArranging(true) }] : []),
                  ]
                : []),
              { label: "Print", icon: "printer", onClick: () => window.print() },
            ]}
          />
        </div>
      ) : (
        <>
          <div className="listhead">
            <Avatar person={view.owner} size={56} />
            <div>
              <h1>{ownerName}'s list</h1>
              <p className="hint">{view.title}</p>
              {view.ownerGroups.length > 0 && (
                <p className="hint groupline">
                  <Icon name="users" size={13} /> {view.ownerGroups.join(", ")}
                </p>
              )}
            </div>
          </div>
          {listed.length > 0 && (
            <div className="listprogress">
              {/* The bar is what the words say: how much is still available. */}
              <div className="bar" role="img" aria-label={availableText(available, listed.length)}>
                <i style={{ width: `${(available / listed.length) * 100}%` }} />
              </div>
              <p className="hint">{available === 0 ? "Someone is getting every wish." : availableText(available, listed.length)}</p>
            </div>
          )}
        </>
      )}

      <div className="stack page-body">
        {/* An empty list leads with adding the first wish, ahead of who can see it and sizes, which can wait. */}
        {editor && !arranging && !revealing && onWishes && listed.length === 0 && (
          <div className="card">
            <Nothing icon="gift">{owner ? "Nothing on your list yet. Add the first thing you'd like." : `Nothing on ${ownerName}'s list yet. Add the first thing for them.`}</Nothing>
            {addButtons}
          </div>
        )}
        {owner ? (
          <div className="banner owner">
            <Icon name={view.seesGifts ? "gift" : "eye-off"} className="em" size={20} />
            <div className="banner-text">
              {!view.people.length && (
                <p>
                  <b>Nobody can see this list yet.</b> Share it so your family knows what to get you.
                </p>
              )}
              <p className={view.people.length ? undefined : "hint"}>
                {view.seesGifts ? (
                  <>
                    <b>You can now see who got you what.</b>{waiting}
                  </>
                ) : (
                  <>
                    <b>{view.revealOn ? `You won't see what's been bought until ${longDate(view.revealOn)}.` : "You won't see what's been bought."}</b> Everyone you share with can.{waiting}
                  </>
                )}
              </p>
              {view.people.length > 0 && <p className="hint">Shared with {joinNames(view.people)}</p>}
              <div>
                {/* Once there is something on the list, sharing is the next step, so it is the main button. */}
                <button className={`btn small${!view.people.length && listed.length > 0 ? " primary" : ""}`} onClick={() => setSheet({ kind: "share" })}>
                  {view.people.length ? "Change who sees it" : "Share my list"}
                </button>
              </div>
            </div>
          </div>
        ) : (
          <GifterNote name={ownerName} />
        )}

        {view.keeper && <KeeperBanner name={ownerName} onShare={() => setSheet({ kind: "share" })} onSettings={() => setSheet({ kind: "settings" })} />}

        {tabbed && <ListTabs tab={tab} onTab={showTab} toBuy={view.myGifts!.filter((g) => g.status === "getting").length} newComments={newComments} />}

        {/* Gifters see the person's sizes and likes first; whoever keeps the list fills them in under it. */}
        {!editor && onWishes && <AboutCard about={view.about} name={ownerName} own={false} editable={false} onEdit={() => {}} />}
        {/* Not filled in yet: asked for at the top, where it's seen, once there's a wish (until then, adding one comes
            first). Once it says something, it's under the list. */}
        {editor && !arranging && !revealing && onWishes && listed.length > 0 && !saysAnything(view.about) && <AboutCard about={view.about} name={ownerName} own={owner} editable onEdit={() => setSheet({ kind: "about" })} />}

        {/* What you're giving them: the same card as on Your shopping. */}
        {tabbed && tab === "gifts" && (
          <div className="stack">
            <div className="card">
              <GiftsFor
                person={view.owner}
                gifts={view.myGifts!}
                budget={view.budgetCents ?? null}
                run={run}
                onBudget={load}
                empty={`Nothing yet. Tap "I'll get this" on a wish in the Wishes tab, or add something that's not on the list.`}
                actions={
                  <button className="btn ghost small" onClick={() => setSheet({ kind: "offlist" })}>
                    Add a gift that's not on the list
                  </button>
                }
              />
            </div>
            <a className="btn ghost small start" href="#/shopping">
              See everyone on Your shopping
            </a>
          </div>
        )}

        {revealing && <Reveal view={view} meId={me.id} onPlain={() => setPlainView(true)} />}

        {editor && !arranging && !revealing && onWishes && listed.length > 0 && addButtons}
        {editor && arranging && (
          <div className="row">
            <span className="hint spacer">Use Drag, Up or Down to put what you want most at the top. Everyone sees this order.</span>
            <button className="btn primary" onClick={() => setArranging(false)}>
              Done
            </button>
          </div>
        )}

        {!editor && !revealing && onWishes && listed.length === 0 && (
          <div className="card">
            <Nothing icon="clock">{`${ownerName} hasn't added anything yet. Check back soon.`}</Nothing>
          </div>
        )}

        {showControls && onWishes && (
          <div className="stack">
            <ViewMenus narrowed={narrowing}>
              <ViewSelect
                label="Sort by"
                value={sort}
                onChange={(v) => setSort(v as ItemSort)}
                options={[{ value: "order", label: owner ? "My order" : `${ownerName}'s order` }, ...Object.entries(ITEM_SORT_LABEL).map(([value, label]) => ({ value, label }))]}
              />
              {occasions.length > 0 && <ViewSelect label="For" value={chosenOccasion} onChange={setOccasion} options={occasions} />}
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
            {narrowing && (
              <p className="hint viewnote">
                Showing {narrowed.length} of {listed.length}
                <button
                  className="btn small start"
                  onClick={() => {
                    setCategory("");
                    setOccasion("");
                    setShow("all");
                  }}
                >
                  Show everything
                </button>
              </p>
            )}
          </div>
        )}

        {!revealing && onWishes && listed.length > 0 && narrowed.length === 0 && (
          <div className="card">
            <Nothing icon="gift">Nothing here matches. Choose "Everything", "All categories" and "All occasions" to see the whole list.</Nothing>
          </div>
        )}

        {!revealing && onWishes && gifter && view.buying?.done && <DoneBuyingNote ownerName={ownerName} onStillBuying={() => run("PUT", `/api/lists/${view.id}/buying`, { done: false })} />}
        {!revealing && onWishes && shownOpen.length > 0 && (groupedNow && categories.length > 0 && !arranging ? <CategoryGroups scope={id} groups={groupByCategory(shownOpen)} card={(row) => card(row, true)} onAdd={editor ? (key) => setSheet({ kind: "item", category: key }) : undefined} /> : <div className={`items${arranging ? " arranging" : ""}`}>{shownOpen.map((row) => card(row))}</div>)}
        {!revealing && onWishes && stillOpen.length > 0 && (
          <Fold title="Still available" count={stillOpen.length}>
            <div className="items">{stillOpen.map((row) => card(row))}</div>
          </Fold>
        )}
      </div>

      {owner && !arranging && <ThankYous view={view} meId={me.id} run={run} />}

      {editor && !arranging && saysAnything(view.about) && (
        <div className="section">
          <AboutCard about={view.about} name={ownerName} own={owner} editable onEdit={() => setSheet({ kind: "about" })} />
        </div>
      )}

      {editor && !arranging && !revealing && onWishes && drafts.length > 0 && (
        <div className="section">
          <h2>Drafts</h2>
          <p className="hint">{owner ? "Only you can see these. Add one to your list when you've decided." : "Only the people who look after this list can see these."}</p>
          <div className="items">{drafts.map((it) => card({ it, i: -1 }))}</div>
        </div>
      )}

      {/* What someone else is giving is done: it's folded away under the wishes still to choose from. */}
      {!revealing && onWishes && (done.length > 0 || othersOff.length > 0) && (
        <div className="section">
          <Fold title="Someone is already getting these" count={done.length + othersOff.length}>
            {done.length > 0 && <div className="items">{done.map((row) => card(row))}</div>}
            {othersOff.length > 0 && (
              <div className="card">
                {othersOff.map((o) => (
                  <OffListRow key={o.id} gift={o} meId={me.id} owner={false} />
                ))}
              </div>
            )}
          </Fold>
        </div>
      )}

      {/* Gifts that weren't wishes, for the owner once the gifts show. A gifter has their own in Your gifts and everyone else's with what's taken. */}
      {owner && view.seesGifts && !revealing && (view.offList?.length ?? 0) > 0 && (
        <div className="section">
          <h2>Gifts not on the list</h2>
          <div className="card">
            {view.offList!.map((o) => (
              <OffListRow key={o.id} gift={o} meId={me.id} owner />
            ))}
          </div>
        </div>
      )}

      {/* Ideas, shared with the other gifters or kept just for you, together in one place. A gifter's are folded under the wishes. */}
      {view.seesGifts && !revealing && onWishes && (gifter || (view.ideas?.length ?? 0) > 0) && (
        <div className="section">
          {gifter ? (
            <Fold title="Ideas" count={(view.ideas?.length ?? 0) + (view.saved?.length ?? 0)}>
              {ideas}
            </Fold>
          ) : (
            <>
              <h2>Ideas</h2>
              {ideas}
            </>
          )}
        </div>
      )}

      {!owner && !revealing && onWishes && listed.length > 0 && <PrintButton />}

      {/* Under your gifts: it's a choice you make once, and the gifts are what you came for. */}
      {tabbed && tab === "gifts" && !view.keeper && view.buying && (
        <div className="section no-print">
          <h2>Buying for {ownerName}</h2>
          <BuyingCard buying={view.buying} ownerName={ownerName} gifts={view.myGifts ?? []} onChange={(change) => run("PUT", `/api/lists/${view.id}/buying`, change)} />
        </div>
      )}

      {tabbed && tab === "comments" && view.comments && <Comments comments={view.comments} newIds={newIds} ownerName={ownerName} run={run} listId={view.id} />}

      {sheet?.kind === "item" && <ItemSheet listId={view.id} listTitle={view.title} occasions={view.occasions} item={sheet.item} link={sheet.link} category={sheet.category} people={view.people} partner={view.partner} usedCategories={view.items.map((i) => i.category)} forName={view.keeper ? ownerName : undefined} onSaved={setView} onClose={() => setSheet(null)} />}
      {sheet?.kind === "about" && <AboutSheet personId={view.owner.id} name={ownerName} own={owner} about={view.about} pronouns={view.pronouns} onSaved={load} onClose={() => setSheet(null)} />}
      {sheet?.kind === "bulk" && <BulkSheet listId={view.id} onSaved={setView} onClose={() => setSheet(null)} />}
      {sheet?.kind === "share" && <ShareSheet view={view} onChanged={setView} onClose={() => setSheet(null)} />}
      {sheet?.kind === "settings" && <ListSettingsSheet view={view} onSaved={setView} onClose={() => setSheet(null)} />}
      {sheet?.kind === "offlist" && <OffListSheet view={view} onSaved={setView} onClose={() => setSheet(null)} />}
      {sheet?.kind === "idea" && <SavedIdeaSheet person={view.owner} list={view} onSaved={load} onClose={() => setSheet(null)} />}
      {sheet?.kind === "wish" && view.items.some((x) => x.id === sheet.itemId) && <WishSheet item={view.items.find((x) => x.id === sheet.itemId)!} ownerName={ownerName} onClose={() => setSheet(null)}>{card({ it: view.items.find((x) => x.id === sheet.itemId)!, i: -1 }, false, true)}</WishSheet>}
      {sheet?.kind === "editIdea" && <SavedIdeaSheet person={view.owner} idea={sheet.idea} onSaved={load} onClose={() => setSheet(null)} />}
    </div>
  );
}

/** A gift that isn't on the list, someone else's (to a gifter) or one given to the owner. */
function OffListRow({ gift: o, meId, owner }: { gift: OffListGift; meId: string; owner: boolean }) {
  return (
    <div className="offlist">
      <div className={owner ? "what" : "what gift-private"}>
        <div className="ideaname">{o.title}</div>
        <div className="fact">
          <Icon name="gift" size={16} />
          <span>{offListStatus(o, meId, owner)}</span>
        </div>
        {!owner && <div className="fact">Not on the list</div>}
        {o.alsoFor && (
          <div className="fact">
            <Icon name="users" size={16} />
            <span>Also for {joinNames(o.alsoFor)}</span>
          </div>
        )}
        {o.note && (
          <div className="fact">
            <Icon name="message" size={16} />
            <span>{o.note}</span>
          </div>
        )}
      </div>
    </div>
  );
}

/** Who is giving a gift that isn't on the list, and how far along it is, said for whoever is looking. */
function offListStatus(o: OffListGift, meId: string, owner: boolean): string {
  // The owner, once past the reveal date, was given it.
  if (owner) return `From ${joinNames(o.givers)}`;
  const others: Person[] = o.givers.filter((g) => g.id !== meId);
  if (o.mine) {
    const who = others.length ? `You and ${joinNames(others)}` : "You";
    if (o.status === "getting") return others.length ? `${who} are getting this` : "You're getting this";
    return o.how === "made" ? `${who} ${o.stage === "making" ? "are making" : "made"} this` : `${who} got this`;
  }
  return o.status === "getting" ? `${joinNames(o.givers)} ${o.givers.length > 1 ? "are" : "is"} getting this` : `${joinNames(o.givers)} got this`;
}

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

const taken = (it: Item) => (it.claims ?? []).reduce((n, c) => n + c.qty, 0);
const isTaken = (it: Item) => !it.openEnded && taken(it) >= it.qty;

/**
 * What's on an item's card. For the owner the whole card opens it to edit: the title is the button,
 * stretched over the card (styles.css, ".tappable"), so links inside still work on their own.
 */
function ItemBody({ item: it, showPriority, showCategory, secret, picture = true, occasion, onOpen }: { item: Item; showPriority: boolean; showCategory: boolean; secret?: boolean; picture?: boolean; occasion: string; onOpen?: () => void }) {
  // "Would like" is the usual amount, so only the other two are called out.
  const priority = showPriority && it.priority !== "like";
  const category = showCategory && !!it.category;
  const eyebrow = priority || it.openEnded || it.exact || category || !!occasion;
  // On someone else's list, what the item is can be hidden (account menu, "Hide gift details").
  const hide = secret ? "gift-private" : undefined;
  return (
    <div className="itembody">
      {picture && <Thumb src={it.image} secret={secret} />}
      <div className="itext">
        {eyebrow && (
          <span className="eyebrow">
            {priority && <PriorityBadge priority={it.priority} />}
            {occasion && <span className="pill">For {occasion}</span>}
            {category && <span className={hide ? `pill ${hide}` : "pill"}>{categoryLabel(it.category)}</span>}
            {it.openEnded && <span className="pill">More than one person can get this</span>}
            {it.exact && <span className="pill">Exact one only</span>}
          </span>
        )}
        {it.draft && (
          <span className="onlyfor">
            <Icon name="eye-off" size={13} /> Draft. Only you can see it.
          </span>
        )}
        {/* Only the owner is ever sent this: who the item is kept for. */}
        {it.onlyFor && (
          <span className="onlyfor">
            <Icon name="lock" size={13} /> Only {it.onlyFor.length === 0 ? "you" : it.onlyFor.length > 3 ? `${it.onlyFor.length} people` : joinNames(it.onlyFor)}
          </span>
        )}
        <div className="head">
          <h3 className={hide ? `title ${hide}` : "title"}>
            {onOpen ? (
              <button className="opener" onClick={onOpen} aria-label={`Edit ${it.title}`}>
                {it.title}
              </button>
            ) : (
              it.title
            )}
          </h3>
          <span className="price">
            {money(it.priceCents)}
            {it.qty > 1 && <span className="hint"> × {it.qty}</span>}
          </span>
        </div>
        {it.notes && <div className={hide ? `notes ${hide}` : "notes"}>{it.notes}</div>}
        {it.exact && !onOpen && <div className="hint">Please don't swap it for something similar.</div>}
        {it.shared && <div className="hint">Also on {it.shared.with.name}'s list</div>}
        {it.links.length > 0 && (
          <div className={hide ? `links ${hide}` : "links"}>
            {it.links.map((l, i) => (
              <a key={i} href={l.url} target="_blank" rel="noopener noreferrer">
                {l.label} <Icon name="arrow-up-right" size={14} />
              </a>
            ))}
          </div>
        )}
        {it.links.length > 0 && !onOpen && <PriceCheckButton itemId={it.id} priceCents={it.priceCents} secret={hide} />}
        {it.links.length === 0 && !onOpen && (
          <div className={hide ? `links ${hide}` : "links"}>
            <a className="search" href={`https://www.google.com/search?q=${encodeURIComponent(it.title)}`} target="_blank" rel="noopener noreferrer">
              Search online <Icon name="arrow-up-right" size={14} />
            </a>
          </div>
        )}
      </div>
      {onOpen && <Icon name="chevron-right" className="chev" size={18} />}
    </div>
  );
}

function ClaimTags({ item: it, meId, owner, days }: { item: Item; meId: string; owner: boolean; days: Day[] }) {
  const claims = it.claims ?? [];
  // The owner, once past the reveal date, was given these: "From Mom", not "Mom is getting this".
  if (owner) {
    const givers = [...new Map(claims.flatMap((c) => c.givers).map((g) => [g.id, g])).values()];
    return (
      <div className="tags">
        {givers.length ? <span className="status given">From {joinNames(givers, meId)}</span> : <span className="status none">Nobody got this one</span>}
        {it.qty > 1 && !it.openEnded && givers.length > 0 && (
          <span className="hint">
            {taken(it)} of the {it.qty} you wanted
          </span>
        )}
      </div>
    );
  }
  const several = it.qty > 1 && !it.openEnded;
  const tag = (c: Claim) => {
    // "one" for an open-ended item (anyone can get one), the number when they wanted several.
    const what = it.openEnded ? "one" : several ? String(c.qty) : "this";
    // For an item left for the giver to place, the day they chose.
    const day = it.occasion === "any" && dayLabel(days, c.occasionPick) ? ` for ${dayLabel(days, c.occasionPick)}` : "";
    if (c.mine) {
      const others = c.givers.filter((g) => g.id !== meId);
      const text = others.length ? `You're splitting ${what} with ${joinNames(others)}` : c.status === "bought" ? (c.how === "made" ? (c.stage === "making" ? `You're making ${what}` : `You made ${what}`) : `You bought ${what}`) : `You're getting ${what}`;
      return (
        <span key={c.id} className="tags">
          <span className="status mine gift-private">{text + day}</span>
           {c.status === "bought" && c.how && c.stage !== "making" && <span className="hint">{stepLabel(c.how, stepOf(c.status, c.stage, c.how))}</span>}
        </span>
      );
    }
    if (c.givers.length > 1)
      return <span key={c.id} className="status other gift-private">{`${joinNames(c.givers)} ${c.status === "bought" ? `got ${what} together` : `are splitting ${what}`}${day}`}</span>;
    return (
      <span key={c.id} className="status other gift-private">
        {(c.status === "bought" ? `${c.givers[0]?.name} got ${what}` : `${c.givers[0]?.name} is getting ${what}`) + day}
      </span>
    );
  };
  const left = it.qty - taken(it);
  return (
    <div className="tags">
      {claims.length ? claims.map(tag) : <span className="status open">Available</span>}
      {several && claims.length > 0 && left > 0 && (
        <span className="status open">
          {left} of {it.qty} still available
        </span>
      )}
    </div>
  );
}

/** A gifter's buttons for a wish. `main` is just the first of them, for a wish's row (WishRow): the rest are in its sheet. */
function GifterActions({ item: it, run, ownerName, days, gift, lastWrapped, main }: { item: Item; run: GiftRun; ownerName: string; days: Day[]; gift?: ShoppingGift; lastWrapped: (g: ShoppingGift) => string | undefined; main?: boolean }) {
  const mine = it.claims?.find((c) => c.mine);
  const full = isTaken(it);
  const buttons = [];
  // Confetti from where the button was, once the change is saved. The spot is taken before the
  // await, since the button is redrawn (or gone) by the time the answer comes back.
  const celebrate = (el: Element, change: () => Promise<boolean>) => {
    const r = el.getBoundingClientRect();
    change().then((ok) => ok && confetti(r.left + r.width / 2, r.top + r.height / 2));
  };
  const gettingMessage = () => `You're getting this. ${ownerName} can't see it.`;
  // A gift you're getting moves along from the wish too (its next step and Details, as in the Your gifts
  // tab), beside what belongs to the wish (another of it, the day it's for).
  if (mine) {
    if (main) return gift ? <GiftSteps gift={gift} run={run} lastWrapped={lastWrapped(gift)} details={false} /> : null;
    if (!full && !it.openEnded && it.qty > 1)
      buttons.push(
        <button key="more" className="btn ghost small" onClick={(e) => celebrate(e.currentTarget, () => run("POST", `/api/items/${it.id}/claim`, undefined, gettingMessage()))}>
          I'll get another
        </button>,
      );
    if (it.occasion === "any")
      buttons.push(<ChangeDayButton key="day" days={days} current={mine.occasionPick ?? ""} title={it.title} save={(occasion) => run("PATCH", `/api/claims/${mine.id}`, { occasion }, "Saved.")} />);
    if (gift)
      return (
        <GiftSteps gift={gift} run={run} lastWrapped={lastWrapped(gift)}>
          {buttons}
        </GiftSteps>
      );
    return buttons.length ? <div className="actions">{buttons}</div> : null;
  }
  const takeLabel = it.openEnded && it.claims?.length ? "I'll get one too" : it.qty > 1 && !it.openEnded ? "I'll get one" : "I'll get this";
  if (!full && it.occasion === "any")
    buttons.push(
      <TakeButton
        key="c"
        days={days}
        label={takeLabel}
        title={it.title}
        onPick={(occasion, at) => run("POST", `/api/items/${it.id}/claim`, { occasion }, gettingMessage()).then((ok) => ok && confetti(at.x, at.y))}
      />,
    );
  else if (!full)
    buttons.push(
      <button key="c" className="btn small soft" onClick={(e) => celebrate(e.currentTarget, () => run("POST", `/api/items/${it.id}/claim`, undefined, gettingMessage()))}>
        {takeLabel}
      </button>,
    );
  const group = it.claims?.find((c) => c.status === "getting");
  if (group && !it.openEnded)
    buttons.push(
      <button key="j" className="btn small" onClick={(e) => celebrate(e.currentTarget, () => run("POST", `/api/claims/${group.id}/join`, undefined, `You're splitting it with ${joinNames(group.givers)}.`))}>
        Split it with {joinNames(group.givers)}
      </button>,
    );
  return buttons.length ? <div className="actions">{main ? buttons[0] : buttons}</div> : null;
}

function Comments({ comments, newIds, ownerName, listId, run }: { comments: Comment[]; newIds: Set<string>; ownerName: string; listId: string; run: (m: string, p: string, b?: unknown, done?: string) => Promise<boolean> }) {
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const post = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!filledIn(body, "comment-body", "Type your comment first.", setError)) return;
    setError("");
    setSending(true);
    // Keep what they typed unless it was posted.
    if (await run("POST", `/api/lists/${listId}/comments`, { body }, "Comment posted")) setBody("");
    setSending(false);
  };
  return (
    <div className="section">
      <h2>Comments (hidden from {ownerName})</h2>
      {comments.length > 0 && (
        <div className="card">
          {comments.map((c) => (
            <div key={c.id} className="offlist">
              <div className="what">
                <div className="comment-body gift-private">{c.body}</div>
                <div className="by">
                  {newIds.has(c.id) && <span className="badge">New</span>}
                  {c.mine ? "You" : c.author.name} ·{" "}
                  {new Date(c.createdAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                </div>
              </div>
              {c.mine && (
                <button className="btn ghost small danger" onClick={() => run("DELETE", `/api/comments/${c.id}`, undefined, "Comment deleted")}>
                  Delete
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      <form className="field" onSubmit={post}>
        <label htmlFor="comment-body">Add a comment</label>
        {comments.length === 0 && <span className="hint">Plan with the others here, like who's splitting a gift.</span>}
        {error && <p className="error">{error}</p>}
        <textarea id="comment-body" value={body} onChange={(e) => setBody(e.target.value)} placeholder={`Everyone but ${ownerName} will see this`} />
        <button className="btn primary start" disabled={sending}>
          {sending ? "Posting…" : "Post"}
        </button>
      </form>
    </div>
  );
}

/**
 * Reveal day: every gift is a box to open, "From Mom" inside. The boxes are all the same size and
 * show nothing until opened, so none gives away what's in it. Items nobody got aren't boxes (nobody
 * should open a box to find nothing): they're listed underneath, to bring along to next year's list.
 * Which boxes are open is remembered on this phone only, as a convenience.
 */
function Reveal({ view, meId, onPlain }: { view: ListView; meId: string; onPlain: () => void }) {
  const key = `wishy-unwrapped-${view.id}`;
  const [open, setOpen] = useState<Set<string>>(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem(key) ?? "[]") as string[]);
    } catch {
      return new Set();
    }
  });
  const [opening, setOpening] = useState<string | null>(null);
  const save = (next: Set<string>) => {
    setOpen(next);
    try {
      localStorage.setItem(key, JSON.stringify([...next]));
    } catch {
      // Private browsing: the boxes just close again next time.
    }
  };
  const unwrap = (id: string, e: React.MouseEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    confetti(r.left + r.width / 2, r.top + r.height / 2);
    setOpening(id);
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setTimeout(() => {
      setOpening(null);
      save(new Set([...open, id]));
    }, still ? 0 : 550);
  };
  const giversOf = (it: Item) => [...new Map((it.claims ?? []).flatMap((c) => c.givers).map((g) => [g.id, g])).values()];
  const given = view.items.filter((it) => !it.draft).filter((it) => giversOf(it).length > 0);
  const notGiven = view.items.filter((it) => !it.draft).filter((it) => giversOf(it).length === 0);
  const boxes: { id: string; inside: React.ReactNode }[] = [
    ...given.map((it) => ({
      id: it.id,
      inside: (
        <div className="itembody">
          <Thumb src={it.image} />
          <div className="itext">
            <div className="from">From {joinNames(giversOf(it), meId)}</div>
            <h3>{it.title}</h3>
            {it.qty > 1 && !it.openEnded && <div className="hint">{taken(it)} of the {it.qty} you wanted</div>}
          </div>
        </div>
      ),
    })),
    ...(view.offList ?? []).map((o: OffListGift) => ({
      id: o.id,
      inside: (
        <div className="itext">
          <div className="from">From {joinNames(o.givers, meId)}</div>
          <h3>{o.title}</h3>
          <div className="hint">This wasn't on your list.</div>
        </div>
      ),
    })),
  ];
  const allOpen = boxes.every((b) => open.has(b.id));
  return (
    <>
      {boxes.length > 0 && !allOpen && (
        <button
          className="btn start"
          onClick={() => {
            confetti(innerWidth / 2, innerHeight / 3);
            save(new Set(boxes.map((b) => b.id)));
          }}
        >
          Open them all
        </button>
      )}
      {boxes.length > 0 && (
        <div className="boxes">
          {boxes.map((b, n) =>
            open.has(b.id) ? (
              <div key={b.id} className="unwrap opened">
                {b.inside}
              </div>
            ) : (
              <button key={b.id} className={`unwrap lid${opening === b.id ? " opening" : ""}`} onClick={(e) => unwrap(b.id, e)} aria-label={`Open gift ${n + 1} of ${boxes.length}`}>
                <Bow />
                <span className="lidlabel">Open</span>
              </button>
            ),
          )}
        </div>
      )}
      {notGiven.length > 0 && (
        <div className="section">
          <h2>Still on your list</h2>
          <div className="card">
            {notGiven.map((it) => (
              <div key={it.id} className="offlist">
                <div className="what">{it.title}</div>
                <span className="price">{money(it.priceCents)}</span>
              </div>
            ))}
          </div>
          <p className="hint">Nobody got these. To bring them along, use "Start next year's list" in Edit list.</p>
        </div>
      )}
      <button className="btn ghost start" onClick={onPlain}>
        Show my list as usual
      </button>
    </>
  );
}
