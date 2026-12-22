import type { DB } from "./db.ts";
import { putInOf } from "./settle.ts";
import { currentSeason, listSeason } from "./seasons.ts";
import { recipientsOf, shareOn } from "../../shared/shares.ts";
import { asPronouns, type Pronouns } from "../../shared/pronouns.ts";
import { ABOUT_FIELDS, type About, type Partner, type BuyingStatus, type Budget, type Claim, type Comment, type Group, type HomeView, type Idea, type Item, type Link, type ListView, type OffListGift, type Occasion, type Person, type Priority, type SavedIdea, type ShoppingGift, type Stage, type How, type ClaimStatus, type MaybeCategory } from "../../shared/types.ts";

export interface ListRow {
  id: string;
  owner_id: string;
  title: string;
  reveal_on: string | null;
}

/** Today's date (YYYY-MM-DD) in the app's time zone, for comparing against a list's reveal date. */
export function todayIn(tz: string, now: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/**
 * THE RULE: a list's owner never sees who's getting what, the gifts not on the list, or other
 * people's ideas, until the list's reveal date. Everyone else who can see the list sees all of it.
 * Every response that carries gift information goes through this; tests/visibility.test.ts checks
 * that an owner's responses don't contain any of it.
 */
export function seesGifts(list: ListRow, viewerId: string, today: string): boolean {
  if (list.owner_id !== viewerId) return true;
  return list.reveal_on != null && today >= list.reveal_on;
}

/**
 * The same rule for one item. An item for another occasion on the list ("Birthday") reveals on that
 * occasion's date; every other item goes by the list's own reveal date. Gifters always see.
 */
export function itemSeesGifts(list: ListRow, occasionRevealOn: string | null, viewerId: string, today: string): boolean {
  if (list.owner_id !== viewerId) return true;
  const on = occasionRevealOn ?? list.reveal_on;
  return on != null && today >= on;
}

/** What an item's occasion is when the owner leaves it to whoever gives it: Christmas or the birthday, the giver's choice. */
export const ANY_OCCASION = "any";

/**
 * The date from which a list's owner sees a gift that was left for the giver to place, going by the day the giver
 * picked ("" is the list's own occasion). Before they've picked, it waits for the last date, so nothing is told early.
 * Null means never: the list has no date set.
 */
export function pickedRevealOn(list: ListRow, occasions: Occasion[], pick: string | null): string | null {
  if (pick === "") return list.reveal_on;
  const chosen = pick ? occasions.find((o) => o.id === pick) : undefined;
  if (chosen) return chosen.revealOn;
  const dates = [list.reveal_on, ...occasions.map((o) => o.revealOn)];
  return dates.some((d) => d == null) ? null : (dates as string[]).sort().at(-1)!;
}

/** The same rule as `itemSeesGifts`, for one gift on an item that was left for the giver to place. */
export function pickSeesGifts(list: ListRow, occasions: Occasion[], pick: string | null, viewerId: string, today: string): boolean {
  if (list.owner_id !== viewerId) return true;
  const on = pickedRevealOn(list, occasions, pick);
  return on != null && today >= on;
}

/** What this person has said about buying for this list. */
export function buyingOf(db: DB, listId: string, userId: string): BuyingStatus {
  const row = db.prepare("SELECT watching_since, done_at FROM buying_status WHERE list_id = ? AND user_id = ?").get(listId, userId) as
    | { watching_since: string | null; done_at: string | null }
    | undefined;
  return { watching: !!row?.watching_since, done: !!row?.done_at };
}

export function occasionsOf(db: DB, listId: string): Occasion[] {
  const rows = db.prepare("SELECT id, name, reveal_on FROM occasions WHERE list_id = ? ORDER BY reveal_on, created_at, rowid").all(listId) as { id: string; name: string; reveal_on: string }[];
  return rows.map((r) => ({ id: r.id, name: r.name, revealOn: r.reveal_on }));
}

export function getList(db: DB, id: string): ListRow | undefined {
  return db.prepare("SELECT id, owner_id, title, reveal_on FROM lists WHERE id = ?").get(id) as ListRow | undefined;
}

/** A person's pronouns, for the words Wishy writes about them (shared/pronouns.ts). */
export function pronounsOf(db: DB, userId: string): Pronouns {
  const r = db.prepare("SELECT pronouns FROM users WHERE id = ?").get(userId) as { pronouns: string } | undefined;
  return asPronouns(r?.pronouns);
}

/** A person's sizes and likes. */
export function aboutOf(db: DB, userId: string): About {
  const r = db.prepare(`SELECT ${ABOUT_FIELDS.map((f) => `about_${f.key}`).join(", ")} FROM users WHERE id = ?`).get(userId) as Record<string, string> | undefined;
  return Object.fromEntries(ABOUT_FIELDS.map((f) => [f.key, r?.[`about_${f.key}`] ?? ""])) as About;
}

/** The sizes and likes of everyone this person knows on Wishy who has said anything. */
export function aboutsFor(db: DB, userId: string): Record<string, About> {
  const out: Record<string, About> = {};
  for (const p of peopleOf(db, userId)) {
    const a = aboutOf(db, p.id);
    if (ABOUT_FIELDS.some((f) => a[f.key])) out[p.id] = a;
  }
  return out;
}

/** Whether userId looks after personId's lists (see the keepers table). */
export function isKeeper(db: DB, personId: string, userId: string): boolean {
  return !!db.prepare("SELECT 1 FROM keepers WHERE person_id = ? AND keeper_id = ?").get(personId, userId);
}

/** Whether this person may change the list: its owner, or someone who looks after it for its owner. */
export function canEdit(db: DB, list: ListRow, userId: string): boolean {
  return list.owner_id === userId || isKeeper(db, list.owner_id, userId);
}

export function canView(db: DB, list: ListRow, userId: string): boolean {
  if (list.owner_id === userId) return true;
  return !!db.prepare("SELECT 1 FROM list_viewers WHERE list_id = ? AND user_id = ?").get(list.id, userId);
}

const displayName = (row: { name: string | null; email: string }) => row.name || row.email.split("@")[0];

export function person(db: DB, id: string): Person {
  const row = db.prepare("SELECT id, COALESCE(name, suggested_name) AS name, email FROM users WHERE id = ?").get(id) as { id: string; name: string | null; email: string };
  return { id: row.id, name: displayName(row) };
}

export function giversOf(db: DB, claimId: string): Person[] {
  const rows = db
    .prepare("SELECT u.id, COALESCE(u.name, u.suggested_name) AS name, u.email FROM claim_givers g JOIN users u ON u.id = g.user_id WHERE g.claim_id = ? ORDER BY name")
    .all(claimId) as { id: string; name: string | null; email: string }[];
  return rows.map((r) => ({ id: r.id, name: displayName(r) }));
}

interface ItemRow {
  id: string;
  title: string;
  notes: string;
  price_cents: number | null;
  priority: Priority;
  category: MaybeCategory;
  qty: number;
  open_ended: number;
  exact: number;
  links: string;
  image: string;
  emoji: string;
  restricted: number;
  occasion_id: string | null;
  either: number;
  draft: number;
  list_id: string;
  also_list_id: string | null;
  was_also_list_id: string | null;
}

interface ClaimRow {
  id: string;
  item_id: string | null;
  list_id: string;
  private: number;
  title: string | null;
  price_cents: number | null;
  paid_cents: number | null;
  note: string;
  qty: number;
  status: ClaimStatus;
  stage: Stage | null;
  how: How;
  tracking: string;
  thanked_at: string | null;
  occasion_pick: string | null;
}

/**
 * A gift for more than one person, and an item on two lists, have several owners, and one of them is often looking at
 * another's list. True when the viewer owns that other list and its reveal date hasn't come: they see nothing of the gift.
 */
export function ownGiftHidden(db: DB, otherListId: string | null, viewerId: string, today: string): boolean {
  if (!otherListId) return false;
  const other = getList(db, otherListId);
  return !!other && !seesGifts(other, viewerId, today);
}

/**
 * The other lists a gift is for, besides the one it was marked on (claims.list_id): everyone a gift not on the list was
 * also picked for (claim_also), in the order they were picked, or the partner's list for a gift on an item that's on
 * two lists. Empty for a gift for one person.
 */
export function alsoListsOf(db: DB, claimId: string): string[] {
  const rows = db.prepare("SELECT list_id FROM claim_also WHERE claim_id = ? ORDER BY rowid").all(claimId) as { list_id: string }[];
  if (rows.length) return rows.map((r) => r.list_id);
  const item = db.prepare("SELECT i.also_list_id FROM claims c JOIN items i ON i.id = c.item_id WHERE c.id = ?").get(claimId) as { also_list_id: string | null } | undefined;
  return item?.also_list_id ? [item.also_list_id] : [];
}

/**
 * A gift its givers keep to themselves ("Only me"): only they see it, and the people it's for, once their own list
 * shows them what they were given (the usual rule, which still applies on top of this). Nobody else giving to them
 * does, not even whoever looks after a list. `listIds` is every list the gift is for.
 */
export function privateHiddenFrom(db: DB, claim: { id: string; private: number }, listIds: string[], viewerId: string): boolean {
  if (!claim.private) return false;
  if (db.prepare("SELECT 1 FROM claim_givers WHERE claim_id = ? AND user_id = ?").get(claim.id, viewerId)) return false;
  return !listIds.some((id) => getList(db, id)?.owner_id === viewerId);
}

export function viewersOf(db: DB, listId: string) {
  return db
    .prepare(
      `SELECT u.id, COALESCE(u.name, u.suggested_name) AS name, u.email, u.kept, g.name AS via_group,
         EXISTS (SELECT 1 FROM keepers k JOIN lists l ON l.owner_id = k.person_id WHERE l.id = v.list_id AND k.keeper_id = u.id) AS keeper
       FROM list_viewers v
       JOIN users u ON u.id = v.user_id LEFT JOIN groups g ON g.id = v.via_group WHERE v.list_id = ? ORDER BY v.added_at, name`,
    )
    .all(listId) as { id: string; name: string | null; email: string; kept: number; via_group: string | null; keeper: number }[];
}

export function listView(db: DB, list: ListRow, viewerId: string, today: string): ListView {
  const isOwner = list.owner_id === viewerId;
  // Someone who looks after the list for its owner changes it like an owner, and sees gifts like a gifter.
  const keeper = !isOwner && isKeeper(db, list.owner_id, viewerId);
  const edits = isOwner || keeper;
  const gifts = seesGifts(list, viewerId, today);
  const occasions = occasionsOf(db, list.id);
  const viewers = viewersOf(db, list.id);
  const people = edits
    ? viewers
        .filter((v) => v.id !== viewerId)
        .map((v) => ({ id: v.id, name: displayName(v), ...(v.kept ? {} : { email: v.email }), ...(v.via_group ? { viaGroup: v.via_group } : {}), ...(v.keeper ? { keeper: true as const } : {}) }))
    : viewers.filter((v) => v.id !== viewerId).map((v) => ({ id: v.id, name: displayName(v) }));

  // An item kept from some people is simply not there for anyone who isn't one of them: not in the list, not in any count.
  const itemRows = db
    .prepare(
      `SELECT id, title, notes, price_cents, priority, category, qty, open_ended, exact, links, image, emoji, restricted, draft, occasion_id, either, list_id, also_list_id, was_also_list_id FROM items
       WHERE (list_id = ? OR also_list_id = ?) AND removed_at IS NULL ${edits ? "" : "AND draft = 0 AND (restricted = 0 OR id IN (SELECT item_id FROM item_audience WHERE user_id = ?))"}
       ORDER BY CASE WHEN list_id = ? THEN position ELSE also_position END, created_at, rowid`,
    )
    .all(list.id, list.id, ...(edits ? [] : [viewerId]), list.id) as unknown as ItemRow[];

  // Claims are read whenever any item might show them; each item (and the gifts not on the list) still checks its own rule below.
  // That includes gifts for several people and items on two lists, whose gifts are kept with the list they began on.
  const claimRows = db
    .prepare(
      `SELECT id, item_id, list_id, private, title, price_cents, paid_cents, note, qty, status, stage, how, tracking, thanked_at, occasion_pick FROM claims
       WHERE list_id = ? OR id IN (SELECT claim_id FROM claim_also WHERE list_id = ?) OR item_id IN (SELECT id FROM items WHERE also_list_id = ?) ORDER BY created_at, rowid`,
    )
    .all(list.id, list.id, list.id) as unknown as ClaimRow[];
  // An item that began on the other list has no occasion here: sharing is only for a list's own occasion.
  const eitherItems = new Set(itemRows.filter((r) => r.either && r.list_id === list.id).map((r) => r.id));
  const toClaim = (c: ClaimRow): Claim => {
    const givers = giversOf(db, c.id);
    const mine = givers.some((g) => g.id === viewerId);
    // Where a gift is (ordered, arrived, wrapped), and how it's being got, is the giver's own business.
    // What was paid is the same: only the people giving it see it, not the others on the list.
    // So is the tracking number.
    // Whether it's been thanked for is the owner's own note. This only runs for a claim they can see.
    return {
      id: c.id,
      givers,
      qty: c.qty,
      status: c.status,
      stage: mine ? c.stage : null,
      how: mine ? c.how : null,
      paidCents: mine ? c.paid_cents : null,
      tracking: mine ? c.tracking : "",
      mine,
      ...(isOwner ? { thanked: !!c.thanked_at } : {}),
      // The day the giver chose, for an item left for them to place. Only claims the viewer may see get here.
      ...(c.item_id && eitherItems.has(c.item_id) && c.occasion_pick != null ? { occasionPick: c.occasion_pick } : {}),
    };
  };

  const items: Item[] = itemRows.map((r) => {
    const item: Item = {
      id: r.id,
      title: r.title,
      notes: r.notes,
      priceCents: r.price_cents,
      priority: r.priority,
      category: r.category,
      occasion: r.list_id !== list.id ? "" : r.either ? ANY_OCCASION : (r.occasion_id ?? ""),
      qty: r.qty,
      openEnded: !!r.open_ended,
      exact: !!r.exact,
      links: JSON.parse(r.links) as Link[],
      image: r.image,
      emoji: r.emoji,
    };
    // Drafts are only ever sent to whoever edits the list (the query above leaves them out for everyone else).
    if (r.draft) item.draft = true;
    // An item on two lists says whose the other one is. Both owners and everyone who sees either list can see that.
    const hosted = r.list_id === list.id;
    const otherList = hosted ? r.also_list_id : r.list_id;
    if (otherList) item.shared = { with: person(db, getList(db, otherList)!.owner_id), hosted };
    // Only they are told who an item is kept for, and only people who still see the list count.
    if (edits && r.restricted) {
      const ids = db
        .prepare("SELECT a.user_id AS id FROM item_audience a JOIN list_viewers v ON v.list_id = ? AND v.user_id = a.user_id WHERE a.item_id = ?")
        .all(list.id, r.id) as { id: string }[];
      item.onlyFor = ids.map((x) => person(db, x.id));
    }
    // The viewer's own list holds this item too: it's theirs, so they see no gifts on it here either.
    // The same goes for one that was on their list until they, or their partner, took it off one of the two.
    if (ownGiftHidden(db, otherList ?? r.was_also_list_id, viewerId, today)) return item;
    if (r.either && hosted) {
      // Each gift on it reveals on the day its giver picked, so the owner sees some and not others.
      const all = claimRows.filter((c) => c.item_id === r.id);
      const seen = all.filter((c) => pickSeesGifts(list, occasions, c.occasion_pick, viewerId, today));
      // Absent, not empty, until something is shown (or every date has come), so the owner can't tell a hidden gift from none.
      if (seen.length || pickSeesGifts(list, occasions, null, viewerId, today)) item.claims = seen.map(toClaim);
      return item;
    }
    const occasionRevealOn = hosted ? (occasions.find((o) => o.id === r.occasion_id)?.revealOn ?? null) : null;
    if (itemSeesGifts(list, occasionRevealOn, viewerId, today)) item.claims = claimRows.filter((c) => c.item_id === r.id).map(toClaim);
    return item;
  });

  const view: ListView = {
    id: list.id,
    title: list.title,
    revealOn: list.reveal_on,
    owner: person(db, list.owner_id),
    isOwner,
    seesGifts: gifts,
    occasions,
    people,
    ownerGroups: isOwner ? [] : sharedGroupNames(db, viewerId, list.owner_id),
    items,
    about: aboutOf(db, list.owner_id),
    pronouns: pronounsOf(db, list.owner_id),
  };
  if (edits) {
    const pair = partnerOf(db, list.owner_id);
    if (pair?.state === "linked") view.partner = pair.person;
  }
  if (keeper) {
    view.keeper = true;
    const offer = db.prepare("SELECT email FROM kept_invites WHERE person_id = ?").get(list.owner_id) as { email: string } | undefined;
    if (offer) view.offeredTo = offer.email;
  }
  // Comments are the gifters' own: the owner never gets them, not even after the reveal date.
  if (!isOwner) {
    view.buying = buyingOf(db, list.id, viewerId);
    const rows = db
      .prepare("SELECT id, user_id, body, created_at FROM comments WHERE list_id = ? ORDER BY created_at, rowid")
      .all(list.id) as { id: string; user_id: string; body: string; created_at: string }[];
    // New: written by someone else since this person last opened the list (the home screen's count).
    const seen = (db.prepare("SELECT seen_at FROM list_reads WHERE list_id = ? AND user_id = ?").get(list.id, viewerId) as { seen_at: string } | undefined)?.seen_at ?? "";
    view.comments = rows.map((r): Comment => ({
      id: r.id,
      author: person(db, r.user_id),
      body: r.body,
      createdAt: r.created_at,
      mine: r.user_id === viewerId,
      isNew: r.user_id !== viewerId && r.created_at > seen,
    }));
  }
  if (gifts) {
    view.offList = claimRows
      .filter((c) => c.item_id == null)
      .flatMap((c): OffListGift[] => {
        // Everyone else a gift for several people is for. It's hidden from any of them who may be looking at this
        // list, until their own list shows them what they were given.
        const others = [c.list_id, ...alsoListsOf(db, c.id)].filter((id) => id !== list.id);
        if (others.some((id) => ownGiftHidden(db, id, viewerId, today))) return [];
        if (privateHiddenFrom(db, c, [list.id, ...others], viewerId)) return [];
        const claim = toClaim(c);
        const alsoFor = others.map((id) => person(db, getList(db, id)!.owner_id));
        // What a gift cost is for the people giving it. Nobody else gets it: not the owner (not even after
        // the reveal date) and not the other people on the list.
        return [
          {
            id: c.id,
            title: c.title ?? "",
            priceCents: claim.mine ? c.price_cents : null,
            ...(claim.mine ? { paidCents: c.paid_cents, stage: claim.stage, how: claim.how, tracking: claim.tracking } : {}),
            note: c.note,
            givers: claim.givers,
            status: c.status,
            mine: claim.mine,
            ...(alsoFor.length ? { alsoFor } : {}),
            ...(claim.mine && c.private ? { private: true as const } : {}),
            ...(isOwner ? { thanked: !!c.thanked_at } : {}),
          },
        ];
      });
    const ideaRows = db.prepare("SELECT id, title, url, price_cents, note, suggested_by FROM ideas WHERE list_id = ? ORDER BY created_at, rowid").all(list.id) as {
      id: string;
      title: string;
      url: string;
      price_cents: number | null;
      note: string;
      suggested_by: string;
    }[];
    view.ideas = ideaRows.map((d): Idea => ({ id: d.id, title: d.title, url: d.url, priceCents: d.price_cents, note: d.note, suggestedBy: person(db, d.suggested_by), mine: d.suggested_by === viewerId }));
  }
  // What this viewer keeps for themselves about the owner. Never the owner's own view: the query is the viewer's ideas about the owner.
  if (!isOwner) {
    view.saved = savedIdeasOf(db, viewerId, list.owner_id);
    // What you're giving this person from this list, in Your shopping's own shape, so the list shows the same
    // gifts the same way (and a gift for several people, or an item on two lists, wherever it shows). Only your own
    // claims: shoppingView reads nothing but the gifts you give. Its season isn't used here.
    const here = new Set(claimRows.map((c) => c.id));
    // A wish taken off the list, or since kept from you, isn't there for you (Your shopping says it came off).
    view.myGifts = shoppingView(db, viewerId, () => today).filter((g) => here.has(g.claimId) && !g.removed);
    view.budgetCents = budgetsOf(db, viewerId).find((b) => b.for.id === list.owner_id)?.cents ?? null;
  }
  return view;
}

/** The pair this person is in, with how far along it is for them. Absent when they're in none. */
export function partnerOf(db: DB, userId: string): Partner | undefined {
  const row = db.prepare("SELECT requester_id, other_id, accepted_at FROM partners WHERE requester_id = ? OR other_id = ?").get(userId, userId) as
    | { requester_id: string; other_id: string; accepted_at: string | null }
    | undefined;
  if (!row) return undefined;
  const asked = row.requester_id === userId;
  return { person: person(db, asked ? row.other_id : row.requester_id), state: row.accepted_at ? "linked" : asked ? "asked" : "invited" };
}

/** How many of an item are spoken for. An open-ended item is never used up. */
export function takenQty(db: DB, itemId: string): number {
  const row = db.prepare("SELECT COALESCE(SUM(qty), 0) AS n FROM claims WHERE item_id = ?").get(itemId) as { n: number };
  return row.n;
}

/** The groups two people are both in (as owner or member), by name. Only ever groups the viewer is in, so it shows them nothing new. */
export function sharedGroupNames(db: DB, viewerId: string, otherId: string): string[] {
  const rows = db
    .prepare(
      `SELECT g.name FROM groups g
       WHERE (g.owner_id = ? OR g.id IN (SELECT group_id FROM group_members WHERE user_id = ?))
         AND (g.owner_id = ? OR g.id IN (SELECT group_id FROM group_members WHERE user_id = ?))
       ORDER BY g.name`,
    )
    .all(viewerId, viewerId, otherId, otherId) as { name: string }[];
  return rows.map((r) => r.name);
}

/** The lists offered to this person, by the address they signed in with. */
export function keptOffers(db: DB, userId: string): { personId: string; name: string; from: string }[] {
  const rows = db
    .prepare(
      `SELECT k.person_id, p.name AS name, f.name AS from_name, f.email AS from_email FROM kept_invites k
       JOIN users u ON u.email = k.email JOIN users p ON p.id = k.person_id JOIN users f ON f.id = k.invited_by
       WHERE u.id = ? AND u.kept = 0 ORDER BY k.created_at, k.rowid`,
    )
    .all(userId) as { person_id: string; name: string | null; from_name: string | null; from_email: string }[];
  return rows.map((r) => ({ personId: r.person_id, name: r.name ?? "", from: r.from_name || r.from_email }));
}

/**
 * The people whose list for this Christmas you said you're done buying for, by their id. Your shopping
 * folds them away. Only ever your own choice: nobody else's, and never shown to the people themselves.
 */
export function doneBuyingFor(db: DB, userId: string, today: string, ymdOf: (d: Date) => string): string[] {
  const rows = db
    .prepare(
      `SELECT l.owner_id, l.reveal_on, l.created_at FROM buying_status b JOIN lists l ON l.id = b.list_id
       JOIN list_viewers v ON v.list_id = l.id AND v.user_id = b.user_id
       WHERE b.user_id = ? AND b.done_at IS NOT NULL`,
    )
    .all(userId) as { owner_id: string; reveal_on: string | null; created_at: string }[];
  const season = currentSeason(today);
  return [...new Set(rows.filter((r) => listSeason(r.reveal_on, ymdOf(new Date(r.created_at))) >= season).map((r) => r.owner_id))];
}

export function homeView(db: DB, userId: string, today: string, ymdOf: (d: Date) => string): HomeView {
  const mine = db
    .prepare(
      `SELECT l.id, l.title,
         (SELECT COUNT(*) FROM items i WHERE (i.list_id = l.id OR i.also_list_id = l.id) AND i.removed_at IS NULL AND i.draft = 0) AS itemCount,
         (SELECT COUNT(*) FROM items i WHERE i.list_id = l.id AND i.removed_at IS NULL AND i.draft = 1) AS draftCount,
         (SELECT COUNT(*) FROM list_viewers v WHERE v.list_id = l.id) AS viewerCount
       FROM lists l WHERE l.owner_id = ? ORDER BY l.created_at DESC, l.rowid DESC`,
    )
    .all(userId) as HomeView["mine"];

  const sharedRows = db
    .prepare(
      `SELECT l.id, l.title, l.owner_id, l.reveal_on, l.created_at FROM lists l JOIN list_viewers v ON v.list_id = l.id
       WHERE v.user_id = ? ORDER BY l.created_at DESC, l.rowid DESC`,
    )
    .all(userId) as { id: string; title: string; owner_id: string; reveal_on: string | null; created_at: string }[];
  // Only this Christmas's: gifts given in earlier years are done.
  const gifts = shoppingView(db, userId, ymdOf).filter((g) => isCurrentGift(g, today));
  const budgets = budgetsOf(db, userId);
  const shared = sharedRows.map((l) => {
    const keeper = isKeeper(db, l.owner_id, userId);
    const season = listSeason(l.reveal_on, ymdOf(new Date(l.created_at)));
    const items = db
      .prepare("SELECT id, qty, open_ended, list_id, also_list_id, was_also_list_id FROM items WHERE (list_id = ? OR also_list_id = ?) AND removed_at IS NULL AND draft = 0 AND (restricted = 0 OR ? OR id IN (SELECT item_id FROM item_audience WHERE user_id = ?))")
      .all(l.id, l.id, keeper ? 1 : 0, userId) as {
      list_id: string;
      also_list_id: string | null;
      was_also_list_id: string | null;
      id: string;
      qty: number;
      open_ended: number;
    }[];
    // An item that's also on this person's own list always counts, so the number can't tell them it was taken.
    const availableCount = items.filter((i) => i.open_ended || takenQty(db, i.id) < i.qty || ownGiftHidden(db, (i.list_id === l.id ? i.also_list_id : i.list_id) ?? i.was_also_list_id, userId, today)).length;
    const { n: newComments } = db
      .prepare(
        `SELECT COUNT(*) AS n FROM comments c WHERE c.list_id = ? AND c.user_id != ?
           AND c.created_at > COALESCE((SELECT seen_at FROM list_reads WHERE list_id = ? AND user_id = ?), '')`,
      )
      .get(l.id, userId, l.id, userId) as { n: number };
    return {
      id: l.id,
      title: l.title,
      owner: person(db, l.owner_id),
      itemCount: items.length,
      availableCount,
      newComments,
      season,
      groups: sharedGroupNames(db, userId, l.owner_id),
      done: buyingOf(db, l.id, userId).done,
      keeper,
      myGifts: (
        db
          .prepare(
            `SELECT COUNT(*) AS n FROM claims c JOIN claim_givers g ON g.claim_id = c.id LEFT JOIN items i ON i.id = c.item_id
             WHERE g.user_id = ? AND (c.list_id = ? OR c.id IN (SELECT claim_id FROM claim_also WHERE list_id = ?) OR i.also_list_id = ?)`,
          )
          .get(userId, l.id, l.id, l.id) as { n: number }
      ).n,
      // A budget is per person, so it only means something on this Christmas's list.
      budgetCents: season >= currentSeason(today) ? (budgets.find((b) => b.for.id === l.owner_id)?.cents ?? null) : null,
      spentCents: gifts.reduce((n, g) => n + shareOn(g, l.owner_id), 0),
    };
  });

  return {
    mine,
    shared,
    shopping: {
      gifts: gifts.length,
      people: new Set(gifts.flatMap((g) => recipientsOf(g).map((p) => p.id))).size,
      notBought: gifts.filter((g) => g.status === "getting").length,
      saved: (db.prepare("SELECT COUNT(*) AS n FROM saved_ideas WHERE user_id = ?").get(userId) as { n: number }).n,
    },
    offers: keptOffers(db, userId),
    ...(partnerOf(db, userId) ? { partner: partnerOf(db, userId) } : {}),
  };
}

/**
 * Whether a gift belongs with this Christmas's on Your shopping, or with the ones given before. A gift for another
 * occasion stays until its day, so one for a birthday in January isn't put away on December 26.
 */
export const isCurrentGift = (g: ShoppingGift, today: string) => g.season >= currentSeason(today) || (g.occasionOn != null && g.occasionOn >= today);

/** Everything this person is getting or has bought, for everyone. Only ever their own claims. */
export function shoppingView(db: DB, userId: string, ymdOf: (d: Date) => string): ShoppingGift[] {
  const rows = db
    .prepare(
      `SELECT c.id, c.list_id, c.item_id, c.qty, c.status, c.stage, c.how, c.tracking, c.note, c.private,
         COALESCE(i.title, c.title) AS title, COALESCE(i.category, '') AS category, COALESCE(o.name, '') AS occasion, o.reveal_on AS occasion_on,
         CASE WHEN c.item_id IS NULL THEN c.price_cents ELSE i.price_cents * c.qty END AS price_cents, c.paid_cents,
         i.removed_at, i.restricted, i.draft,
         EXISTS (SELECT 1 FROM item_audience a WHERE a.item_id = i.id AND a.user_id = g.user_id)
           OR EXISTS (SELECT 1 FROM keepers k WHERE k.person_id = l.owner_id AND k.keeper_id = g.user_id) AS in_audience
       FROM claim_givers g
       JOIN claims c ON c.id = g.claim_id
       JOIN lists l ON l.id = c.list_id
       LEFT JOIN items i ON i.id = c.item_id
       LEFT JOIN occasions o ON o.id = CASE WHEN i.either = 1 THEN c.occasion_pick ELSE i.occasion_id END
       WHERE g.user_id = ?
       ORDER BY c.created_at, c.rowid`,
    )
    .all(userId) as {
    id: string;
    list_id: string;
    item_id: string | null;
    status: ClaimStatus;
    stage: Stage | null;
    how: How;
    tracking: string;
    note: string;
    private: number;
    title: string;
    category: MaybeCategory;
    occasion: string;
    occasion_on: string | null;
    price_cents: number | null;
    paid_cents: number | null;
    removed_at: string | null;
    restricted: number | null;
    draft: number | null;
    in_audience: number;
  }[];
  return rows.map((r) => {
    // A gift on several lists is kept with the one it began on. Someone who doesn't see that one gets the first of
    // the others they do see as its list, its person and its Christmas, so the link opens and a budget can be set.
    const lists = [r.list_id, ...alsoListsOf(db, r.id)].map((id) => getList(db, id)!);
    const main = canView(db, lists[0], userId) ? lists[0] : (lists.find((l) => canView(db, l, userId)) ?? lists[0]);
    const others = lists.filter((l) => l !== main);
    const { created_at } = db.prepare("SELECT created_at FROM lists WHERE id = ?").get(main.id) as { created_at: string };
    const givers = giversOf(db, r.id);
    // What was paid wins over the price on the list once it's been said.
    const total = r.paid_cents ?? r.price_cents;
    return {
      claimId: r.id,
      listId: main.id,
      season: listSeason(main.reveal_on, ymdOf(new Date(created_at))),
      for: person(db, main.owner_id),
      ...(others.length ? { alsoFor: others.map((l) => person(db, l.owner_id)) } : {}),
      title: r.title,
      category: r.category,
      occasion: r.occasion,
      occasionOn: r.occasion_on,
      priceCents: total,
      listPriceCents: r.price_cents,
      paidCents: r.paid_cents,
      myShareCents: total == null ? null : Math.round(total / Math.max(1, givers.length)),
      ...(givers.length > 1 ? { putIn: putInOf(db, r.id) } : {}),
      with: givers.filter((g) => g.id !== userId),
      status: r.status,
      stage: r.stage,
      how: r.how,
      tracking: r.tracking,
      offList: r.item_id == null,
      note: r.item_id == null ? r.note : "",
      private: !!r.private,
      // An item the owner has since kept from you looks, to you, just like one they took off their list.
      removed: r.removed_at != null || !!r.draft || (!!r.restricted && !r.in_audience),
    };
  });
}

/**
 * Everyone this person is connected to through a list: people they've shared with, owners of
 * lists shared with them, and the other people on those lists. Sharing is limited to these and to
 * new invites by email, so nobody can add a stranger by id.
 */
export function peopleOf(db: DB, userId: string): Person[] {
  const rows = db
    .prepare(
      `SELECT DISTINCT u.id, COALESCE(u.name, u.suggested_name) AS name, u.email, u.kept FROM users u WHERE u.id != ? AND u.id IN (
         SELECT v.user_id FROM list_viewers v JOIN lists l ON l.id = v.list_id WHERE l.owner_id = ?
         UNION SELECT l.owner_id FROM lists l JOIN list_viewers v ON v.list_id = l.id WHERE v.user_id = ?
         UNION SELECT v2.user_id FROM list_viewers v JOIN list_viewers v2 ON v2.list_id = v.list_id WHERE v.user_id = ?
         UNION SELECT id FROM users WHERE invited_by = ?
         UNION SELECT person_id FROM keepers WHERE keeper_id = ?
       ) ORDER BY name`,
    )
    .all(userId, userId, userId, userId, userId, userId) as { id: string; name: string | null; email: string; kept: number }[];
  // Someone whose list is looked after for them can be planned for, but never shared with or put in a group.
  return rows.map((r) => ({ id: r.id, name: displayName(r), ...(r.kept ? { kept: true as const } : {}) }));
}

/** The groups this person made, and the ones they're in. */
export function groupsOf(db: DB, userId: string): Group[] {
  const groups = db
    .prepare(
      `SELECT g.id, g.name, g.auto_share, g.owner_id FROM groups g
       WHERE g.owner_id = ? OR g.id IN (SELECT group_id FROM group_members WHERE user_id = ?) ORDER BY g.name`,
    )
    .all(userId, userId) as { id: string; name: string; auto_share: number; owner_id: string }[];
  return groups.map((g) => {
    const members = db
      .prepare("SELECT u.id, COALESCE(u.name, u.suggested_name) AS name, u.email, m.accepted FROM group_members m JOIN users u ON u.id = m.user_id WHERE m.group_id = ? ORDER BY name")
      .all(g.id) as { id: string; name: string | null; email: string; accepted: number }[];
    const asked = !!g.auto_share && members.some((m) => m.id === userId && !m.accepted);
    return { id: g.id, name: g.name, members: members.map((m) => ({ id: m.id, name: displayName(m) })), owner: person(db, g.owner_id), mine: g.owner_id === userId, autoShare: !!g.auto_share, ...(asked ? { asked: true as const } : {}) };
  });
}

/** Only the budgets this person set. Nobody else ever sees them. */
/** A list of this person's that the viewer can see, the newest first: where a gift for them can go. */
export function giftableList(db: DB, viewerId: string, ownerId: string): string | null {
  const lists = db.prepare("SELECT id, owner_id, title, reveal_on FROM lists WHERE owner_id = ? ORDER BY created_at DESC, rowid DESC").all(ownerId) as unknown as ListRow[];
  return lists.find((l) => canView(db, l, viewerId))?.id ?? null;
}

/** The ideas this person is keeping for themselves. Never anyone else's, and never about them. */
export function savedIdeasOf(db: DB, userId: string, aboutId?: string): SavedIdea[] {
  const rows = db
    .prepare(`SELECT id, for_user_id, title, url, price_cents, note FROM saved_ideas WHERE user_id = ? ${aboutId ? "AND for_user_id = ?" : ""} ORDER BY created_at, rowid`)
    .all(...(aboutId ? [userId, aboutId] : [userId])) as { id: string; for_user_id: string; title: string; url: string; price_cents: number | null; note: string }[];
  return rows.map((r) => ({ id: r.id, for: person(db, r.for_user_id), title: r.title, url: r.url, priceCents: r.price_cents, note: r.note, listId: giftableList(db, userId, r.for_user_id) }));
}

/** Whether this person may see an item at all: its list's owner and anyone an owner has kept it for, or anyone, if it's for everyone. */
export function itemVisibleTo(db: DB, itemId: string, viewerId: string, ownerId: string): boolean {
  if (viewerId === ownerId) return true;
  const item = db.prepare("SELECT restricted, draft FROM items WHERE id = ?").get(itemId) as { restricted: number; draft: number } | undefined;
  if (item?.draft) return false;
  if (!item || !item.restricted) return true;
  // Whoever looks after the list sees everything on it.
  if (isKeeper(db, ownerId, viewerId)) return true;
  return !!db.prepare("SELECT 1 FROM item_audience WHERE item_id = ? AND user_id = ?").get(itemId, viewerId);
}

/**
 * Whether an item is on this person's screen at all. Like `itemVisibleTo`, plus drafts for whoever looks after the
 * list, who can change a draft but, as with everyone else, can't be getting it.
 */
export const itemShownTo = (db: DB, itemId: string, viewerId: string, list: ListRow): boolean => canEdit(db, list, viewerId) || itemVisibleTo(db, itemId, viewerId, list.owner_id);

export function budgetsOf(db: DB, userId: string): Budget[] {
  const rows = db.prepare("SELECT for_user_id, cents FROM budgets WHERE user_id = ?").all(userId) as { for_user_id: string; cents: number }[];
  return rows.map((r) => ({ for: person(db, r.for_user_id), cents: r.cents }));
}
