import type { DB } from "./db.ts";
import { putInOf } from "./settle.ts";
import { addDays, settingsOf, upcomingOf } from "./occasions.ts";
import { recipientsOf, shareOn } from "../../shared/shares.ts";
import { asPronouns, type Pronouns } from "../../shared/pronouns.ts";
import { isPaper, isRibbon } from "../../shared/papers.ts";
import { ABOUT_FIELDS, type About, type Partner, type BuyingStatus, type Budget, type Claim, type Comment, type Group, type HomeView, type Idea, type Item, type Link, type ListView, type OffListGift, type OccasionChoice, type ReceivedGift, type Person, type Priority, type SavedIdea, type ShoppingGift, type Stage, type How, type ClaimStatus, type MaybeCategory } from "../../shared/types.ts";

export interface ListRow {
  id: string;
  owner_id: string;
  title: string;
}

/** Today's date (YYYY-MM-DD) in the app's time zone, for comparing against a list's reveal date. */
export function todayIn(tz: string, now: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/**
 * THE RULE: nobody sees who is getting them something until that gift's day. Each gift keeps its own
 * day (claims.reveal_on, null for never). The owner of a list is never sent a claim, an idea, a comment
 * or a gift not on the list on it; once a gift's day comes it's in their "Gifts you got" (receivedOf)
 * and its wish comes off the list. Everyone else who can see the list sees all of it.
 * tests/visibility.test.ts checks that an owner's responses don't contain any of it.
 */
export const revealed = (revealOn: string | null, today: string) => revealOn != null && today >= revealOn;

/**
 * How many of a wish have been given: claims whose day has come. One that's wrapped to open in Wishy doesn't count for the
 * people whose wish it is (its list's owner, a partner's) until it's opened: a wish that left their list on Christmas
 * morning would tell them what's inside. Everyone giving to them has it counted from the day.
 */
export function receivedQty(db: DB, itemId: string, today: string, viewerId: string): number {
  const row = db
    .prepare(
      `SELECT COALESCE(SUM(c.qty), 0) AS n FROM claims c LEFT JOIN openings o ON o.claim_id = c.id
       WHERE c.item_id = ? AND c.reveal_on IS NOT NULL AND c.reveal_on <= ? AND (o.claim_id IS NULL OR o.opened_on IS NOT NULL OR NOT (
         EXISTS (SELECT 1 FROM items i JOIN lists l ON l.id IN (i.list_id, i.also_list_id) WHERE i.id = c.item_id AND l.owner_id = ?)
         OR EXISTS (SELECT 1 FROM item_owners w WHERE w.item_id = c.item_id AND w.user_id = ?)))`,
    )
    .get(itemId, today, viewerId, viewerId) as { n: number };
  return row.n;
}

/** True for a wish that's been given in full, which is no longer on the list. One more than one person can get never is. */
export const isReceived = (db: DB, item: { id: string; qty: number; open_ended: number }, today: string, viewerId: string) =>
  !item.open_ended && receivedQty(db, item.id, today, viewerId) >= item.qty;

/**
 * SQL for "done buying" on a `buying_status b` row, with today as its one parameter. It's for the occasion that was
 * coming up, so it's over once `done_until` comes: anything that asks who is done buying goes through this or `buyingOf`.
 */
export const DONE_BUYING = "(b.done_at IS NOT NULL AND (b.done_until IS NULL OR b.done_until > ?))";

/** What this person has said about buying for this list. */
export function buyingOf(db: DB, listId: string, userId: string, today: string): BuyingStatus {
  const row = db.prepare("SELECT watching_since, done_at, done_until FROM buying_status WHERE list_id = ? AND user_id = ?").get(listId, userId) as
    | { watching_since: string | null; done_at: string | null; done_until: string | null }
    | undefined;
  return { watching: !!row?.watching_since, done: !!row?.done_at && (!row.done_until || today < row.done_until) };
}

export function getList(db: DB, id: string): ListRow | undefined {
  return db.prepare("SELECT id, owner_id, title FROM lists WHERE id = ?").get(id) as ListRow | undefined;
}

/** Of a gift's or a wish's lists, the first this person can see, or the first of all when they can see none. */
export function viewableList(db: DB, userId: string, ...ids: (string | null | undefined)[]): string {
  const lists = ids.filter((id): id is string => !!id);
  return lists.find((id) => canView(db, getList(db, id)!, userId)) ?? lists[0];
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

/** The sizes and likes of everyone whose list this person can see, and of anyone they look after, who has said anything. */
export function aboutsFor(db: DB, userId: string): Record<string, About> {
  const people = db
    .prepare(
      `SELECT l.owner_id AS id FROM lists l JOIN list_viewers v ON v.list_id = l.id WHERE v.user_id = ?
       UNION SELECT person_id FROM keepers WHERE keeper_id = ?`,
    )
    .all(userId, userId) as { id: string }[];
  const out: Record<string, About> = {};
  for (const { id } of people) {
    const a = aboutOf(db, id);
    if (ABOUT_FIELDS.some((f) => a[f.key])) out[id] = a;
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

/** The columns of `users u` that `toPerson` needs. */
const PERSON = "u.id, COALESCE(u.name, u.suggested_name) AS name, u.email, u.paper, u.ribbon";
interface PersonRow {
  id: string;
  name: string | null;
  email: string;
  paper: string;
  ribbon: string;
}
/** A person as everyone sees them: their name and their wrapping paper. Never their email. */
const toPerson = (row: PersonRow): Person => ({
  id: row.id,
  name: row.name || row.email.split("@")[0],
  ...(isPaper(row.paper) ? { paper: row.paper } : {}),
  ...(isRibbon(row.ribbon) ? { ribbon: row.ribbon } : {}),
});

export function person(db: DB, id: string): Person {
  return toPerson(db.prepare(`SELECT ${PERSON} FROM users u WHERE u.id = ?`).get(id) as unknown as PersonRow);
}

export function giversOf(db: DB, claimId: string): Person[] {
  const rows = db
    .prepare(`SELECT ${PERSON} FROM claim_givers g JOIN users u ON u.id = g.user_id WHERE g.claim_id = ? ORDER BY name`)
    .all(claimId) as unknown as PersonRow[];
  return rows.map(toPerson);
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
  draft: number;
  list_id: string;
  also_list_id: string | null;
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
  reveal_on: string | null;
  for_name: string;
}

/**
 * A gift for more than one person, and an item on two lists, have several owners, and one of them is often looking at
 * another's list. True when the viewer owns that other list: they're told nothing about the gift there.
 */
export function ownsList(db: DB, listId: string | null, viewerId: string): boolean {
  return !!listId && getList(db, listId)?.owner_id === viewerId;
}

/**
 * True when a wish is on two lists, or has been, and one of them is the viewer's. It was theirs too, so they're told nothing about
 * who is getting it, however long ago it came off their list and whoever's list it's on now.
 */
export function wasTheirs(db: DB, itemId: string, viewerId: string): boolean {
  return !!db.prepare("SELECT 1 FROM item_owners WHERE item_id = ? AND user_id = ?").get(itemId, viewerId);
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
 * A gift its givers keep to themselves ("Only me"): only they see it, and the people it's for, once its day has
 * come. Nobody else giving to them
 * does, not even whoever looks after a list. `listIds` is every list the gift is for.
 */
export function privateHiddenFrom(db: DB, claim: { id: string; private: number }, listIds: string[], viewerId: string): boolean {
  if (!claim.private) return false;
  if (db.prepare("SELECT 1 FROM claim_givers WHERE claim_id = ? AND user_id = ?").get(claim.id, viewerId)) return false;
  return !listIds.some((id) => getList(db, id)?.owner_id === viewerId);
}

/** Whether this person uses Wishy themselves, rather than having their list looked after for them. */
export const signsIn = (db: DB, personId: string): boolean => (db.prepare("SELECT kept FROM users WHERE id = ?").get(personId) as { kept: number } | undefined)?.kept === 0;

/** What's known about a gift that's something to open in Wishy (openings.ts), apart from what's inside it. */
export interface OpeningRow {
  to_id: string;
  by_id: string | null;
  opened_on: string | null;
  reminded_on: string | null;
  reveal_on: string | null;
}

export function openingOf(db: DB, claimId: string): OpeningRow | undefined {
  return db.prepare("SELECT o.to_id, o.by_id, o.opened_on, o.reminded_on, c.reveal_on FROM openings o JOIN claims c ON c.id = o.claim_id WHERE o.claim_id = ?").get(claimId) as OpeningRow | undefined;
}

export function viewersOf(db: DB, listId: string) {
  return db
    .prepare(
      `SELECT ${PERSON}, u.kept, g.name AS via_group,
         EXISTS (SELECT 1 FROM keepers k JOIN lists l ON l.owner_id = k.person_id WHERE l.id = v.list_id AND k.keeper_id = u.id) AS keeper
       FROM list_viewers v
       JOIN users u ON u.id = v.user_id LEFT JOIN groups g ON g.id = v.via_group WHERE v.list_id = ? ORDER BY v.added_at, name`,
    )
    .all(listId) as unknown as (PersonRow & { kept: number; via_group: string | null; keeper: number })[];
}

export function listView(db: DB, list: ListRow, viewerId: string, today: string): ListView {
  const isOwner = list.owner_id === viewerId;
  // Someone who looks after the list for its owner changes it like an owner, and sees gifts like a gifter.
  const keeper = !isOwner && isKeeper(db, list.owner_id, viewerId);
  const edits = isOwner || keeper;
  const gifts = !isOwner;
  const viewers = viewersOf(db, list.id);
  const people = edits
    ? viewers
        .filter((v) => v.id !== viewerId)
        .map((v) => ({ ...toPerson(v), ...(v.via_group ? { viaGroup: v.via_group } : {}), ...(v.keeper ? { keeper: true as const } : {}) }))
    : viewers.filter((v) => v.id !== viewerId).map(toPerson);

  // An item kept from some people is simply not there for anyone who isn't one of them: not in the list, not in any count.
  const itemRows = db
    .prepare(
      `SELECT id, title, notes, price_cents, priority, category, qty, open_ended, exact, links, image, emoji, restricted, draft, list_id, also_list_id FROM items
       WHERE (list_id = ? OR also_list_id = ?) AND removed_at IS NULL ${edits ? "" : "AND draft = 0 AND (restricted = 0 OR id IN (SELECT item_id FROM item_audience WHERE user_id = ?))"}
       ORDER BY CASE WHEN list_id = ? THEN position ELSE also_position END, created_at, rowid`,
    )
    .all(list.id, list.id, ...(edits ? [] : [viewerId]), list.id) as unknown as ItemRow[];

  // Claims are read whenever any item might show them; each item (and the gifts not on the list) still checks its own rule below.
  // That includes gifts for several people and items on two lists, whose gifts are kept with the list they began on.
  const claimRows = db
    .prepare(
      `SELECT id, item_id, list_id, private, title, price_cents, paid_cents, note, qty, status, stage, how, tracking, thanked_at, reveal_on, for_name FROM claims
       WHERE list_id = ? OR id IN (SELECT claim_id FROM claim_also WHERE list_id = ?) OR item_id IN (SELECT id FROM items WHERE also_list_id = ?) ORDER BY created_at, rowid`,
    )
    .all(list.id, list.id, list.id) as unknown as ClaimRow[];
  const toClaim = (c: ClaimRow): Claim => {
    const givers = giversOf(db, c.id);
    const mine = givers.some((g) => g.id === viewerId);
    // Where a gift is (ordered, arrived, wrapped), and how it's being got, is the giver's own business.
    // What was paid is the same: only the people giving it see it, not the others on the list.
    // So is the tracking number.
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
      forName: c.for_name,
      revealOn: c.reveal_on,
    };
  };

  // Gifts whose day has come are done with: they're counted out of the wish, and a wish given in full is gone.
  const current = claimRows.filter((c) => !revealed(c.reveal_on, today));
  const items: Item[] = itemRows.filter((r) => !isReceived(db, r, today, viewerId)).map((r) => {
    const item: Item = {
      id: r.id,
      title: r.title,
      notes: r.notes,
      priceCents: r.price_cents,
      priority: r.priority,
      category: r.category,
      qty: r.open_ended ? r.qty : r.qty - receivedQty(db, r.id, today, viewerId),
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
    // Never for the owner, nor for the owner of another list it's on, or was on: it's theirs too.
    if (!isOwner && !wasTheirs(db, r.id, viewerId)) item.claims = current.filter((c) => c.item_id === r.id).map(toClaim);
    return item;
  });

  const view: ListView = {
    id: list.id,
    title: list.title,
    owner: person(db, list.owner_id),
    isOwner,
    seesGifts: gifts,
    occasions: upcomingOf(db, list.owner_id, list.id, today),
    people,
    ownerGroups: isOwner ? [] : sharedGroupNames(db, viewerId, list.owner_id),
    items,
    about: aboutOf(db, list.owner_id),
    pronouns: pronounsOf(db, list.owner_id),
  };
  if (edits) {
    view.dates = settingsOf(db, list.owner_id, list.id);
    const pair = partnerOf(db, list.owner_id);
    if (pair?.state === "linked") view.partner = pair.person;
  }
  if (keeper) {
    view.keeper = true;
    const offer = db.prepare("SELECT email FROM kept_invites WHERE person_id = ?").get(list.owner_id) as { email: string } | undefined;
    if (offer) view.offeredTo = offer.email;
  }
  if (isOwner) view.received = receivedOf(db, viewerId, today);
  // Comments are the gifters' own: the owner never gets them.
  if (!isOwner) {
    view.buying = buyingOf(db, list.id, viewerId, today);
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
    if (signsIn(db, list.owner_id)) view.canWrap = true;
    view.offList = current
      .filter((c) => c.item_id == null)
      .flatMap((c): OffListGift[] => {
        // Everyone else a gift for several people is for. It's hidden from any of them who may be looking at this
        // list, until their own list shows them what they were given.
        const others = [c.list_id, ...alsoListsOf(db, c.id)].filter((id) => id !== list.id);
        if (others.some((id) => ownsList(db, id, viewerId))) return [];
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
            forName: claim.forName,
            revealOn: claim.revealOn,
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
    // What you're giving this person from this list, in Shopping's own shape, so the list shows the same
    // gifts the same way (and a gift for several people, or an item on two lists, wherever it shows). Only your own
    // claims: shoppingView reads nothing but the gifts you give.
    const here = new Set(claimRows.map((c) => c.id));
    // A wish taken off the list, or since kept from you, isn't there for you (Shopping says it came off).
    view.myGifts = shoppingView(db, viewerId).filter((g) => here.has(g.claimId) && !g.removed && isCurrentGift(g, today));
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
 * The people you said you're done buying for, by their id, until their occasion has passed. Shopping
 * folds them away. Only ever your own choice: nobody else's, and never shown to the people themselves.
 */
export function doneBuyingFor(db: DB, userId: string, today: string): string[] {
  const rows = db
    .prepare(
      `SELECT l.owner_id FROM buying_status b JOIN lists l ON l.id = b.list_id
       JOIN list_viewers v ON v.list_id = l.id AND v.user_id = b.user_id
       WHERE b.user_id = ? AND l.archived = 0 AND ${DONE_BUYING}`,
    )
    .all(userId, today) as { owner_id: string }[];
  return [...new Set(rows.map((r) => r.owner_id))];
}

/**
 * The owner's gifts whose day has come, newest first. Gifts for several people, or on two lists, show for each of them.
 * One that's something to open in Wishy is only for the person it was wrapped for, and says nothing but who it's from,
 * until they've opened it (openings.ts).
 */
export function receivedOf(db: DB, userId: string, today: string): ReceivedGift[] {
  const rows = db
    .prepare(
      `SELECT c.id, COALESCE(i.title, c.title) AS title, COALESCE(i.category, '') AS category, COALESCE(i.image, '') AS image, c.for_name, c.reveal_on, c.thanked_at, o.claim_id AS opening, o.opened_on
       FROM claims c LEFT JOIN items i ON i.id = c.item_id LEFT JOIN openings o ON o.claim_id = c.id
       WHERE c.reveal_on IS NOT NULL AND c.reveal_on <= ? AND (o.claim_id IS NULL OR o.opened_on IS NOT NULL OR o.to_id = ?) AND (
         o.to_id = ?
         OR c.list_id IN (SELECT id FROM lists WHERE owner_id = ?)
         OR c.id IN (SELECT claim_id FROM claim_also WHERE list_id IN (SELECT id FROM lists WHERE owner_id = ?))
         OR i.also_list_id IN (SELECT id FROM lists WHERE owner_id = ?))
       ORDER BY c.reveal_on DESC, c.created_at, c.rowid`,
    )
    .all(today, userId, userId, userId, userId, userId) as { id: string; title: string; category: MaybeCategory; image: string; for_name: string; reveal_on: string; thanked_at: string | null; opening: string | null; opened_on: string | null }[];
  return rows.map((r) => {
    const closed = !!r.opening && !r.opened_on;
    return {
      claimId: r.id,
      title: closed ? "" : r.title,
      category: closed ? "" : r.category,
      image: closed ? "" : r.image,
      givers: giversOf(db, r.id),
      forName: r.for_name,
      revealOn: r.reveal_on,
      thanked: !!r.thanked_at,
      ...(r.opening ? { opening: { opened: !closed } } : {}),
    };
  });
}

export function homeView(db: DB, userId: string, today: string): HomeView {
  const mineRows = db
    .prepare(
      `SELECT l.id, l.title,
         (SELECT COUNT(*) FROM items i WHERE (i.list_id = l.id OR i.also_list_id = l.id) AND i.removed_at IS NULL AND i.draft = 0) AS itemCount,
         (SELECT COUNT(*) FROM items i WHERE i.list_id = l.id AND i.removed_at IS NULL AND i.draft = 1) AS draftCount,
         (SELECT COUNT(*) FROM list_viewers v WHERE v.list_id = l.id) AS viewerCount
       FROM lists l WHERE l.owner_id = ? AND l.archived = 0 ORDER BY l.created_at DESC, l.rowid DESC`,
    )
    .all(userId) as HomeView["mine"];
  // A wish given in full is off the list, so it isn't counted.
  const mine = mineRows.map((l) => {
    const rows = db.prepare("SELECT id, qty, open_ended FROM items WHERE (list_id = ? OR also_list_id = ?) AND removed_at IS NULL AND draft = 0").all(l.id, l.id) as { id: string; qty: number; open_ended: number }[];
    return { ...l, itemCount: rows.filter((r) => !isReceived(db, r, today, userId)).length };
  });

  const sharedRows = db
    .prepare(
      `SELECT l.id, l.title, l.owner_id FROM lists l JOIN list_viewers v ON v.list_id = l.id
       WHERE v.user_id = ? AND l.archived = 0 ORDER BY l.created_at DESC, l.rowid DESC`,
    )
    .all(userId) as { id: string; title: string; owner_id: string }[];
  // Gifts whose day has passed are done.
  const gifts = shoppingView(db, userId).filter((g) => isCurrentGift(g, today));
  const budgets = budgetsOf(db, userId);
  const shared = sharedRows.map((l) => {
    const keeper = isKeeper(db, l.owner_id, userId);
    const items = db
      .prepare("SELECT id, qty, open_ended FROM items WHERE (list_id = ? OR also_list_id = ?) AND removed_at IS NULL AND draft = 0 AND (restricted = 0 OR ? OR id IN (SELECT item_id FROM item_audience WHERE user_id = ?))")
      .all(l.id, l.id, keeper ? 1 : 0, userId) as {
      id: string;
      qty: number;
      open_ended: number;
    }[];
    // An item that's also on this person's own list, or was, always counts, so the number can't tell them it was taken.
    const wanted = items.filter((i) => !isReceived(db, i, today, userId));
    const availableCount = wanted.filter((i) => i.open_ended || takenQty(db, i.id) < i.qty || wasTheirs(db, i.id, userId)).length;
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
      itemCount: wanted.length,
      availableCount,
      newComments,
      ...(nextOf(db, l.owner_id, l.id, today) ? { next: nextOf(db, l.owner_id, l.id, today) } : {}),
      groups: sharedGroupNames(db, userId, l.owner_id),
      done: buyingOf(db, l.id, userId, today).done,
      keeper,
      myGifts: (
        db
          .prepare(
            `SELECT COUNT(*) AS n FROM claims c JOIN claim_givers g ON g.claim_id = c.id LEFT JOIN items i ON i.id = c.item_id
             WHERE g.user_id = ? AND (c.list_id = ? OR c.id IN (SELECT claim_id FROM claim_also WHERE list_id = ?) OR i.also_list_id = ?)
               AND (c.reveal_on IS NULL OR c.reveal_on > ?)`,
          )
          .get(userId, l.id, l.id, l.id, today) as { n: number }
      ).n,
      notBought: gifts.filter((g) => g.status === "getting" && recipientsOf(g).some((p) => p.id === l.owner_id)).length,
      budgetCents: budgets.find((b) => b.for.id === l.owner_id)?.cents ?? null,
      spentCents: gifts.reduce((n, g) => n + shareOn(g, l.owner_id), 0),
    };
  });

  // Everything coming up for you and the people whose lists you see, once per person and occasion.
  const upcoming: HomeView["upcoming"] = [];
  const seen = new Set<string>();
  for (const l of [...mine.map((m) => ({ id: m.id, owner: userId, myGifts: 0 })), ...shared.map((m) => ({ id: m.id, owner: m.owner.id, myGifts: m.myGifts }))]) {
    if (seen.has(l.owner)) continue;
    seen.add(l.owner);
    for (const o of upcomingOf(db, l.owner, l.id, today)) {
      // Christmas is everyone's on the same day, so it's said once, as your own.
      if (o.key === "christmas" && l.owner !== userId && upcoming.some((u) => u.key === "christmas")) continue;
      upcoming.push({ ...o, person: person(db, l.owner), listId: l.id, mine: l.owner === userId, myGifts: l.myGifts });
    }
  }
  const toOpen = receivedOf(db, userId, today).filter((g) => g.opening && !g.opening.opened);
  upcoming.sort((a, b) => a.date.localeCompare(b.date) || Number(b.mine) - Number(a.mine) || a.person.name.localeCompare(b.person.name));

  return {
    mine,
    shared,
    upcoming: upcoming.filter((o) => o.date <= addDays(today, 366)),
    shopping: {
      gifts: gifts.length,
      people: new Set(gifts.flatMap((g) => recipientsOf(g).map((p) => p.id))).size,
      notBought: gifts.filter((g) => g.status === "getting").length,
      saved: (db.prepare("SELECT COUNT(*) AS n FROM saved_ideas WHERE user_id = ?").get(userId) as { n: number }).n,
      parcels: gifts.map((g) => ({ for: g.for, step: g.status === "getting" ? ("picked" as const) : g.stage === "wrapped" ? ("wrapped" as const) : ("bought" as const) })),
    },
    cardsToUse: (db.prepare("SELECT COUNT(*) AS n FROM cards c JOIN card_people p ON p.card_id = c.id WHERE p.user_id = ? AND c.remaining > 0").get(userId) as { n: number }).n,
    offers: keptOffers(db, userId),
    ...(toOpen.length ? { toOpen } : {}),
    ...(partnerOf(db, userId) ? { partner: partnerOf(db, userId) } : {}),
  };
}

function nextOf(db: DB, personId: string, listId: string, today: string): OccasionChoice | undefined {
  return upcomingOf(db, personId, listId, today)[0];
}

/** Whether a gift is still to be given, or belongs with the ones given before. */
export const isCurrentGift = (g: ShoppingGift, today: string) => !revealed(g.revealOn, today);

/** Everything this person is getting or has bought, for everyone. Only ever their own claims. */
export function shoppingView(db: DB, userId: string): ShoppingGift[] {
  const rows = db
    .prepare(
      `SELECT c.id, c.list_id, c.item_id, c.qty, c.status, c.stage, c.how, c.tracking, c.note, c.private,
         COALESCE(i.title, c.title) AS title, COALESCE(i.category, '') AS category, COALESCE(i.image, '') AS image, c.for_name, c.reveal_on,
         CASE WHEN c.item_id IS NULL THEN c.price_cents ELSE i.price_cents * c.qty END AS price_cents, c.paid_cents,
         i.removed_at, i.restricted, i.draft, o.claim_id AS opening, o.by_id, o.opened_on, o.reminded_on,
         EXISTS (SELECT 1 FROM item_audience a WHERE a.item_id = i.id AND a.user_id = g.user_id)
           OR EXISTS (SELECT 1 FROM keepers k WHERE k.person_id = l.owner_id AND k.keeper_id = g.user_id) AS in_audience
       FROM claim_givers g
       JOIN claims c ON c.id = g.claim_id
       JOIN lists l ON l.id = c.list_id
       LEFT JOIN items i ON i.id = c.item_id
       LEFT JOIN openings o ON o.claim_id = c.id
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
    image: string;
    for_name: string;
    reveal_on: string | null;
    price_cents: number | null;
    paid_cents: number | null;
    removed_at: string | null;
    restricted: number | null;
    draft: number | null;
    opening: string | null;
    by_id: string | null;
    opened_on: string | null;
    reminded_on: string | null;
    in_audience: number;
  }[];
  return rows.map((r) => {
    // A gift on several lists is kept with the one it began on. Someone who doesn't see that one gets the first of
    // the others they do see as its list and its person, so the link opens and a budget can be set.
    const lists = [r.list_id, ...alsoListsOf(db, r.id)].map((id) => getList(db, id)!);
    const main = canView(db, lists[0], userId) ? lists[0] : (lists.find((l) => canView(db, l, userId)) ?? lists[0]);
    const others = lists.filter((l) => l !== main);
    const givers = giversOf(db, r.id);
    // What was paid wins over the price on the list once it's been said.
    const total = r.paid_cents ?? r.price_cents;
    // An item the owner has since kept from you looks, to you, just like one they took off their list.
    const removed = r.removed_at != null || !!r.draft || (!!r.restricted && !r.in_audience);
    return {
      claimId: r.id,
      listId: main.id,
      for: person(db, main.owner_id),
      ...(others.length ? { alsoFor: others.map((l) => person(db, l.owner_id)) } : {}),
      title: r.title,
      category: r.category,
      image: removed ? "" : r.image,
      ...(r.item_id && !removed ? { itemId: r.item_id } : {}),
      forName: r.for_name,
      revealOn: r.reveal_on,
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
      removed,
      ...(r.opening
        ? { opening: { mine: r.by_id === userId, openedOn: r.opened_on, remindedOn: r.reminded_on } }
        : !others.length && signsIn(db, main.owner_id)
          ? { canWrap: true as const }
          : {}),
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
      `SELECT DISTINCT ${PERSON}, u.kept FROM users u WHERE u.id != ? AND u.id IN (
         SELECT v.user_id FROM list_viewers v JOIN lists l ON l.id = v.list_id WHERE l.owner_id = ?
         UNION SELECT l.owner_id FROM lists l JOIN list_viewers v ON v.list_id = l.id WHERE v.user_id = ?
         UNION SELECT v2.user_id FROM list_viewers v JOIN list_viewers v2 ON v2.list_id = v.list_id WHERE v.user_id = ?
         UNION SELECT id FROM users WHERE invited_by = ?
         UNION SELECT person_id FROM keepers WHERE keeper_id = ?
       ) ORDER BY name`,
    )
    .all(userId, userId, userId, userId, userId, userId) as unknown as (PersonRow & { kept: number })[];
  // Someone whose list is looked after for them can be planned for, but never shared with or put in a group.
  return rows.map((r) => ({ ...toPerson(r), ...(r.kept ? { kept: true as const } : {}) }));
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
      .prepare(`SELECT ${PERSON}, m.accepted FROM group_members m JOIN users u ON u.id = m.user_id WHERE m.group_id = ? ORDER BY name`)
      .all(g.id) as unknown as (PersonRow & { accepted: number })[];
    const asked = !!g.auto_share && members.some((m) => m.id === userId && !m.accepted);
    return { id: g.id, name: g.name, members: members.map(toPerson), owner: person(db, g.owner_id), mine: g.owner_id === userId, autoShare: !!g.auto_share, ...(asked ? { asked: true as const } : {}) };
  });
}

/** Only the budgets this person set. Nobody else ever sees them. */
/** A list of this person's that the viewer can see, the newest first: where a gift for them can go. */
export function giftableList(db: DB, viewerId: string, ownerId: string): string | null {
  const lists = db.prepare("SELECT id, owner_id, title FROM lists WHERE owner_id = ? AND archived = 0 ORDER BY created_at DESC, rowid DESC").all(ownerId) as unknown as ListRow[];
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
