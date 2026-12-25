import { type DB, newId, tx } from "./db.ts";
import { HttpError } from "./errors.ts";
import { withoutTracking } from "./tracking.ts";
import { PICTURE_PATH } from "./pictures.ts";
import { type ListRow, alsoListsOf, canEdit, canView, getList, giftableList, isKeeper, itemShownTo, itemVisibleTo, openingOf, partnerOf, peopleOf, person, receivedQty, revealed, takenQty, isReceived, wasTheirs } from "./views.ts";
import { announceItem } from "./watching.ts";
import { setPutIn, dropPutIn } from "./settle.ts";
import { addDays, pickFor, realDate, upcomingOf } from "./occasions.ts";
import { nextPaper } from "./papers.ts";
import { leavePlans, movePlans } from "./plans.ts";
import { asPronouns } from "../../shared/pronouns.ts";
import { isPaper, isRibbon } from "../../shared/papers.ts";
import { ABOUT_FIELDS, CATEGORIES, CATEGORY_MAX, LIST_TITLE, type ClaimStatus, type How, type Link, type MaybeCategory, type Priority, type Stage, HOWS, STAGES, stageFor } from "../../shared/types.ts";

// ===== input checks =====

/** For a request the app itself would never send (the wrong kind of value). A person who sees it can only try again. */
const BAD_REQUEST = "Something went wrong. Close this and try again.";

export function text(v: unknown, field: string, max: number, required = false): string {
  const s = typeof v === "string" ? v.trim() : v == null ? "" : null;
  if (s == null) throw new HttpError(400, BAD_REQUEST);
  if (required && !s) throw new HttpError(400, `${field} can't be empty.`);
  if (s.length > max) throw new HttpError(400, `${field} is too long. Keep it under ${max} characters.`);
  return s;
}

function cents(v: unknown): number | null {
  if (v == null || v === "") return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0 || n > 100_000_00) throw new HttpError(400, "That doesn't look like a price. Try 30 or 29.99.");
  return n;
}

function count(v: unknown, field: string): number {
  const n = v == null ? 1 : Number(v);
  if (!Number.isInteger(n) || n < 1 || n > 99) throw new HttpError(400, `${field} should be a whole number from 1 to 99.`);
  return n;
}

function oneOf<T extends string>(v: unknown, allowed: readonly T[], field: string): T {
  if (!allowed.includes(v as T)) throw new HttpError(400, BAD_REQUEST);
  return v as T;
}

function dateOrNull(v: unknown): string | null {
  if (v == null || v === "") return null;
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new HttpError(400, "Pick the date from the calendar.");
  return v;
}

/** Only http(s) links, without their tracking (tracking.ts), labeled with the site ("amazon.com") unless the owner named it. */
export function cleanLinks(v: unknown): Link[] {
  if (v == null) return [];
  if (!Array.isArray(v) || v.length > 10) throw new HttpError(400, "Add up to 10 links.");
  return v
    .map((l) => (typeof l === "string" ? { url: l, label: "" } : (l as Partial<Link>)))
    .filter((l) => l != null && typeof l.url === "string" && l.url.trim())
    .map((l) => {
      let url: URL;
      try {
        url = new URL(l.url!.trim());
      } catch {
        throw new HttpError(400, `"${l.url}" isn't a link. It should start with https://`);
      }
      if (url.protocol !== "https:" && url.protocol !== "http:") throw new HttpError(400, `"${l.url}" isn't a web link. It should start with https://`);
      // Measured once the tracking is out, so a long link from an ad still fits.
      const clean = withoutTracking(url.toString());
      if (clean.length > 2000) throw new HttpError(400, "That link is too long. Use a shorter link to the same page.");
      const host = url.hostname.replace(/^www\./, "");
      const label = text(l.label, "A link's name", 60) || host;
      return { url: clean, label };
    });
}

// The app's clock, which createApp sets from its config, so a test that moves the clock moves it
// here too. Before this, actions read the real time while sign-in and reveal dates read the test's.
let clock = () => new Date();
export function useClock(fn: () => Date) {
  clock = fn;
}
const now = () => clock().toISOString();

// ===== loading with permission checks =====

function listFor(db: DB, listId: string, userId: string): ListRow {
  const list = getList(db, listId);
  if (!list || !canView(db, list, userId)) throw new HttpError(404, "This list doesn't exist, or it hasn't been shared with you.");
  return list;
}

/** A list the user may change: their own, or one they look after for someone (see the keepers table). */
export function ownedList(db: DB, listId: string, userId: string): ListRow {
  const list = listFor(db, listId, userId);
  if (!canEdit(db, list, userId)) throw new HttpError(403, "Only the list's owner can change it.");
  return list;
}

/** A list the user may give gifts from: shared with them, and not their own. */
function giftingList(db: DB, listId: string, userId: string): ListRow {
  const list = listFor(db, listId, userId);
  if (list.owner_id === userId) throw new HttpError(403, "You can't mark gifts on your own list.");
  return list;
}

/**
 * The list someone gives a gift through when it's on two lists (an item both partners have, or a gift for two
 * people): the first one they can see. Neither may be their own, since neither owner marks gifts on their own list.
 */
function giftingListOf(db: DB, listIds: (string | null)[], userId: string): ListRow {
  const lists = listIds.filter((id): id is string => !!id).map((id) => getList(db, id)!);
  if (lists.some((l) => l.owner_id === userId)) throw new HttpError(403, "You can't mark gifts on your own list.");
  const list = lists.find((l) => canView(db, l, userId));
  if (!list) throw new HttpError(404, "This list doesn't exist, or it hasn't been shared with you.");
  return list;
}

interface ItemRow {
  id: string;
  list_id: string;
  also_list_id: string | null;
  title: string;
  qty: number;
  open_ended: number;
  removed_at: string | null;
}

function itemRow(db: DB, itemId: string): ItemRow {
  const item = db.prepare("SELECT id, list_id, also_list_id, title, qty, open_ended, removed_at FROM items WHERE id = ?").get(itemId) as ItemRow | undefined;
  if (!item || item.removed_at) throw new HttpError(404, "That wish isn't on the list anymore.");
  return item;
}

interface ClaimRow {
  id: string;
  list_id: string;
  /** The other lists a gift for several people, or an item on two lists, is also for (alsoListsOf). */
  also: string[];
  item_id: string | null;
  status: ClaimStatus;
  private: number;
  reveal_on: string | null;
}

export function claimRow(db: DB, claimId: string): ClaimRow {
  const c = db.prepare("SELECT id, list_id, item_id, status, private, reveal_on FROM claims WHERE id = ?").get(claimId) as Omit<ClaimRow, "also"> | undefined;
  if (!c) throw new HttpError(404, "That gift isn't there anymore. Someone may have just removed it.");
  return { ...c, also: alsoListsOf(db, claimId) };
}

export const isGiver = (db: DB, claimId: string, userId: string) => !!db.prepare("SELECT 1 FROM claim_givers WHERE claim_id = ? AND user_id = ?").get(claimId, userId);

// ===== lists =====

export function createList(db: DB, userId: string, body: Record<string, unknown>) {
  const id = newId();
  db.prepare("INSERT INTO lists (id, owner_id, title, created_at) VALUES (?, ?, ?, ?)").run(id, userId, text(body.title, "The list's name", 80, true), now());
  // Whoever looks after the person's lists sees each new one.
  addKeepersAsViewers(db, id, userId);
  // A new list goes straight to anyone in an auto-sharing group with its owner.
  syncGroups(db);
  return id;
}

function addKeepersAsViewers(db: DB, listId: string, ownerId: string) {
  db.prepare("INSERT OR IGNORE INTO list_viewers (list_id, user_id, added_at) SELECT ?, keeper_id, ? FROM keepers WHERE person_id = ?").run(listId, now(), ownerId);
}

/**
 * A list's name, and its person's dates: birthday ("MM-DD" or ""), whether they keep Christmas, and their other
 * occasions. Anything left out stays as it was. A gift already taken keeps its own day whatever changes here.
 */
export function updateList(db: DB, userId: string, listId: string, body: Record<string, unknown>) {
  const list = ownedList(db, listId, userId);
  const title = body.title !== undefined ? text(body.title, "The list's name", 80, true) : list.title;
  const occasions = occasionsFrom(db, listId, body);
  const birthday = body.birthday === undefined ? undefined : birthdayFrom(body.birthday);
  if (body.christmas !== undefined && typeof body.christmas !== "boolean") throw new HttpError(400, BAD_REQUEST);
  tx(db, () => {
    db.prepare("UPDATE lists SET title = ? WHERE id = ?").run(title, listId);
    if (birthday !== undefined) db.prepare("UPDATE users SET birthday = ? WHERE id = ?").run(birthday, list.owner_id);
    if (body.christmas !== undefined) db.prepare("UPDATE users SET christmas = ? WHERE id = ?").run(body.christmas ? 1 : 0, list.owner_id);
    if (occasions) saveOccasions(db, listId, occasions);
    // One added by hand before birthdays had a place of their own would show up twice.
    if (birthday) db.prepare("DELETE FROM occasions WHERE list_id = ? AND lower(trim(name)) = 'birthday'").run(listId);
  });
}

function birthdayFrom(v: unknown): string {
  if (v === "" || v === null) return "";
  // 2000 was a leap year, so February 29 is a birthday.
  if (typeof v !== "string" || !/^\d{2}-\d{2}$/.test(v) || !realDate(`2000-${v}`)) throw new HttpError(400, "Pick your birthday's month and day.");
  return v;
}

export const MAX_OCCASIONS = 10;

type OccasionInput = { id: string | null; name: string; date: string; yearly: number };

/**
 * The occasions besides birthday and Christmas, as an edit sends them: the whole set, each with a name and a
 * date. One that has an id is changed, one without is new, and any left out is removed. Left out of the body,
 * nothing changes.
 */
function occasionsFrom(db: DB, listId: string, body: Record<string, unknown>): OccasionInput[] | undefined {
  if (body.occasions === undefined) return undefined;
  if (!Array.isArray(body.occasions)) throw new HttpError(400, BAD_REQUEST);
  if (body.occasions.length > MAX_OCCASIONS) throw new HttpError(400, `You can add up to ${MAX_OCCASIONS} occasions.`);
  const known = new Set((db.prepare("SELECT id FROM occasions WHERE list_id = ?").all(listId) as { id: string }[]).map((r) => r.id));
  return body.occasions.map((raw) => {
    const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
    const id = typeof o.id === "string" && o.id ? o.id : null;
    if (id && !known.has(id)) throw new HttpError(400, "One of those occasions isn't there anymore. Close this and open it again.");
    const date = dateOrNull(o.date);
    if (!date || !realDate(date)) throw new HttpError(400, "Pick a date for each occasion.");
    return { id, name: text(o.name, "The occasion's name", 40, true), date, yearly: o.yearly ? 1 : 0 };
  });
}

function saveOccasions(db: DB, listId: string, occasions: OccasionInput[]) {
  const kept = new Set<string>();
  for (const o of occasions) {
    const id = o.id ?? newId();
    kept.add(id);
    // reveal_on is a column from when a list's occasions were all there was; nothing reads it now.
    if (o.id) db.prepare("UPDATE occasions SET name = ?, on_date = ?, yearly = ? WHERE id = ?").run(o.name, o.date, o.yearly, id);
    else db.prepare("INSERT INTO occasions (id, list_id, name, reveal_on, on_date, yearly, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)").run(id, listId, o.name, o.date, o.date, o.yearly, now());
  }
  for (const { id } of db.prepare("SELECT id FROM occasions WHERE list_id = ?").all(listId) as { id: string }[]) {
    if (!kept.has(id)) db.prepare("DELETE FROM occasions WHERE id = ?").run(id);
  }
}

/**
 * Replaces who the list is shared with. Only people already connected to the owner (see peopleOf).
 * People it's shared with through a group stay: take them off by changing the group.
 */
export function setViewers(db: DB, userId: string, listId: string, ids: unknown) {
  const list = ownedList(db, listId, userId);
  // The list's own person isn't someone to share it with (a keeper's people include them).
  const wanted = connected(db, userId, ids, "to share with", true).filter((id) => id !== list.owner_id);
  tx(db, () => {
    const rows = db.prepare("SELECT user_id, via_group FROM list_viewers WHERE list_id = ?").all(listId) as { user_id: string; via_group: string | null }[];
    const current = rows.map((r) => r.user_id);
    // People who look after the list stay on it: they're taken off by changing who looks after it.
    for (const r of rows)
      if (!r.via_group && !wanted.includes(r.user_id) && !isKeeper(db, list.owner_id, r.user_id)) db.prepare("DELETE FROM list_viewers WHERE list_id = ? AND user_id = ?").run(listId, r.user_id);
    for (const id of wanted) if (!current.includes(id)) db.prepare("INSERT INTO list_viewers (list_id, user_id, added_at) VALUES (?, ?, ?)").run(listId, id, now());
    // Someone taken off by hand who a group still covers goes back on, as the group's.
    syncGroups(db);
  });
}

export function addViewer(db: DB, listId: string, userId: string) {
  db.prepare("INSERT OR IGNORE INTO list_viewers (list_id, user_id, added_at) VALUES (?, ?, ?)").run(listId, userId, now());
}

// ===== items (the owner's) =====

export const MAX_BULK = 50;

function itemFields(body: Record<string, unknown>) {
  return {
    title: text(body.title, "The wish's name", 120, true),
    notes: text(body.notes, "Notes", 1000),
    priceCents: cents(body.priceCents),
    priority: oneOf<Priority>(body.priority ?? "like", ["really", "like", "idea"], "How much you want it"),
    category: category(body.category),
    qty: count(body.qty, "How many"),
    openEnded: body.openEnded ? 1 : 0,
    exact: exact(body),
    links: JSON.stringify(cleanLinks(body.links)),
    image: cleanImage(body.image),
    emoji: cleanEmoji(body.emoji),
  };
}

/**
 * Whether the owner only wants this exact one. Left out of the body it's undefined, so an edit from an
 * out-of-date copy of the app keeps what the item has. "Any book by this author" and "this exact one" say opposite things.
 */
function exact(body: Record<string, unknown>): 0 | 1 | undefined {
  if (body.openEnded) {
    if (body.exact) throw new HttpError(400, "A wish can't be both an exact one and something more than one person can get. Pick one.");
    return 0;
  }
  if (body.exact === undefined) return undefined;
  return body.exact ? 1 : 0;
}

/**
 * An item's category: one from the list (stored as its id), the owner's own short name for it, or "" for none.
 * Typing a name the list already has ("book", "Toy or game") gives that category, so there's one of each.
 * Left out of the body it's undefined, so an edit from an out-of-date copy of the app keeps the category the
 * item has instead of wiping it.
 */
function category(v: unknown): MaybeCategory | undefined {
  if (v === undefined) return undefined;
  if (v === null) return "";
  if (typeof v !== "string") throw new HttpError(400, "Pick a category from the list, type your own, or choose none.");
  const name = v.replace(/\s+/g, " ").trim();
  if (!name) return "";
  const lower = name.toLowerCase();
  const preset = CATEGORIES.find((c) => c.id === lower || c.label.toLowerCase() === lower);
  if (preset) return preset.id;
  if (name.length > CATEGORY_MAX) throw new HttpError(400, `Make the category ${CATEGORY_MAX} letters or fewer.`);
  if (/[<>&"]/.test(name)) throw new HttpError(400, "A category can't have < > & or quotation marks in it.");
  return name;
}

/** One emoji, or nothing. Short, starts with a pictograph, and has no letters or markup in it. */
export function cleanEmoji(v: unknown): string {
  if (typeof v !== "string") return "";
  const t = v.trim();
  return t && t.length <= 16 && /^\p{Extended_Pictographic}/u.test(t) && !/[A-Za-z0-9<>&"']/.test(t) ? t : "";
}

/** A picture's address: an https link of a sensible length, or nothing. It's only ever shown, never fetched by the server. */
export function cleanImage(v: unknown): string {
  if (typeof v !== "string") return "";
  const t = v.trim();
  if (!t || t.length > 600) return "";
  if (PICTURE_PATH.test(t)) return t;
  try {
    return new URL(t).protocol === "https:" ? t : "";
  } catch {
    return "";
  }
}

/**
 * Who an item is for. Left out of the body, an add means everyone and an edit leaves it as it was (so an
 * out-of-date copy of the app can never turn a hidden item back into a visible one). null means everyone.
 * A list of people means only them, and every one must be someone the list is shared with.
 */
function audienceFrom(db: DB, listId: string, body: Record<string, unknown>): { restricted: 0 | 1; users: string[] } | undefined {
  if (body.audience === undefined) return undefined;
  if (body.audience === null) return { restricted: 0, users: [] };
  if (!Array.isArray(body.audience)) throw new HttpError(400, BAD_REQUEST);
  const users = [...new Set(body.audience.map(String))];
  if (!users.length) throw new HttpError(400, "Pick at least one person, or choose everyone.");
  for (const id of users) {
    if (!db.prepare("SELECT 1 FROM list_viewers WHERE list_id = ? AND user_id = ?").get(listId, id)) throw new HttpError(400, "You can only pick people this list is shared with.");
  }
  return { restricted: 1, users };
}

/** Whether the item is a draft. Left out of the body, an add means published and an edit leaves it as it was. */
function draftFrom(body: Record<string, unknown>): 0 | 1 | undefined {
  return body.draft === undefined ? undefined : body.draft ? 1 : 0;
}

function setAudience(db: DB, itemId: string, a: { restricted: 0 | 1; users: string[] }) {
  db.prepare("UPDATE items SET restricted = ? WHERE id = ?").run(a.restricted, itemId);
  db.prepare("DELETE FROM item_audience WHERE item_id = ?").run(itemId);
  for (const u of a.users) db.prepare("INSERT INTO item_audience (item_id, user_id) VALUES (?, ?)").run(itemId, u);
}

export function addItem(db: DB, userId: string, listId: string, body: Record<string, unknown>) {
  const list = ownedList(db, listId, userId);
  const f = itemFields(body);
  const audience = audienceFrom(db, listId, body);
  const draft = draftFrom(body) ?? 0;
  const id = newId();
  return tx(db, () => {
    // New items go on top.
    const { min } = db.prepare("SELECT COALESCE(MIN(position), 0) AS min FROM items WHERE list_id = ?").get(listId) as { min: number };
    db.prepare(
      `INSERT INTO items (id, list_id, title, notes, price_cents, priority, category, qty, open_ended, exact, links, image, emoji, draft, position, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, listId, f.title, f.notes, f.priceCents, f.priority, f.category ?? "", f.qty, f.openEnded, f.exact ?? 0, f.links, f.image, f.emoji, draft, min - 1, now(), now());
    if (audience) setAudience(db, id, audience);
    if (body.sharedWithPartner === true) shareWithPartner(db, list, id);
    if (!draft) announceItem(db, listId, id, now());
    return id;
  });
}

/** Adds several items at once, in the order given, at the top of the list. All or none. */
export function addItems(db: DB, userId: string, listId: string, items: unknown) {
  ownedList(db, listId, userId);
  if (!Array.isArray(items) || !items.length) throw new HttpError(400, "Add at least one wish.");
  if (items.length > MAX_BULK) throw new HttpError(400, `Add up to ${MAX_BULK} wishes at a time.`);
  const audiences: ({ restricted: 0 | 1; users: string[] } | undefined)[] = [];
  const fields = items.map((b, i) => {
    try {
      const one = b && typeof b === "object" ? (b as Record<string, unknown>) : {};
      audiences.push(audienceFrom(db, listId, one));
      return itemFields(one);
    } catch (e) {
      if (e instanceof HttpError) throw new HttpError(e.status, `Item ${i + 1}: ${e.message}`);
      throw e;
    }
  });
  tx(db, () => {
    const { min } = db.prepare("SELECT COALESCE(MIN(position), 0) AS min FROM items WHERE list_id = ?").get(listId) as { min: number };
    fields.forEach((f, i) => {
      const id = newId();
      db.prepare(
        `INSERT INTO items (id, list_id, title, notes, price_cents, priority, category, qty, open_ended, exact, links, image, emoji, position, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(id, listId, f.title, f.notes, f.priceCents, f.priority, f.category ?? "", f.qty, f.openEnded, f.exact ?? 0, f.links, f.image, f.emoji, min - fields.length + i, now(), now());
      const a = audiences[i];
      if (a) setAudience(db, id, a);
      announceItem(db, listId, id, now());
    });
  });
  return fields.length;
}

/**
 * Who to tell that an item changed: everyone getting it, apart from whoever made the change (someone who looks
 * after a list can be getting things on it) and gifts whose day has come, where "check the size" and "you may want
 * to return it" would only alarm people.
 */
function claimersToTell(db: DB, itemId: string, editorId: string, today: string) {
  const rows = db
    .prepare(
      `SELECT u.id, u.email FROM claims c JOIN claim_givers g ON g.claim_id = c.id JOIN users u ON u.id = g.user_id
       WHERE c.item_id = ? AND u.id != ? AND (c.reveal_on IS NULL OR c.reveal_on > ?) ORDER BY c.created_at, c.rowid`,
    )
    .all(itemId, editorId, today) as { id: string; email: string }[];
  return [...new Map(rows.map((r) => [r.id, { id: r.id, email: r.email }])).values()];
}

/** The link a wish's price is read from, out of `items.links`. */
const firstUrl = (links: string) => (JSON.parse(links) as Link[])[0]?.url;

export function updateItem(db: DB, userId: string, itemId: string, body: Record<string, unknown>, today: string) {
  const item = itemRow(db, itemId);
  const { list, hosted } = editorList(db, item, userId);
  // Accepted even when it leaves more claimed than wanted: refusing would tell the owner that
  // something's been bought. Whoever is getting it hears about the change by email.
  const f = itemFields(body);
  // Who sees an item and whether it's a draft belong to the list it began on. The other list's
  // owner changes only what the item is.
  const own = hosted ? body : {};
  const audience = audienceFrom(db, item.list_id, own);
  const draft = draftFrom(own);
  const sharing = hosted && body.sharedWithPartner !== undefined ? body.sharedWithPartner === true : !!item.also_list_id;
  if (sharing && (draft === 1 || audience?.restricted === 1)) {
    throw new HttpError(400, "A wish that's also on a partner's list can't be a draft or be kept for only some people. Take it off their list first.");
  }
  // The screen shows how many are still wanted: the ones already given are added back to what's kept.
  const qty = f.openEnded ? f.qty : f.qty + receivedQty(db, itemId, today, userId);
  tx(db, () => {
    // Only an item that's on the other list comes off it: one still waiting for the partner's new list keeps waiting.
    if (hosted && body.sharedWithPartner === false && item.also_list_id) unshare(db, itemId, today);
    const was = db.prepare("SELECT draft, links, price_cents FROM items WHERE id = ?").get(itemId) as { draft: number; links: string; price_cents: number | null };
    db.prepare(
      "UPDATE items SET title = ?, notes = ?, price_cents = ?, priority = ?, category = COALESCE(?, category), qty = ?, open_ended = ?, exact = COALESCE(?, exact), links = ?, image = ?, emoji = ?, updated_at = ? WHERE id = ?",
    ).run(f.title, f.notes, f.priceCents, f.priority, f.category ?? null, qty, f.openEnded, f.exact ?? null, f.links, f.image, f.emoji, now(), itemId);
    if (draft !== undefined) db.prepare("UPDATE items SET draft = ? WHERE id = ?").run(draft, itemId);
    if (audience) setAudience(db, itemId, audience);
    // After the draft and audience above, so a draft can go on the list and onto the partner's in one save.
    if (hosted && body.sharedWithPartner === true && !item.also_list_id) shareWithPartner(db, list, itemId);
    // Watching its price (prices.ts) starts over from the new price, and what the old link's page said doesn't count for a new one.
    const newLink = firstUrl(was.links) !== firstUrl(f.links);
    if (newLink) db.prepare("DELETE FROM price_checks WHERE item_id = ?").run(itemId);
    if (newLink || was.price_cents !== f.priceCents) db.prepare("DELETE FROM price_drops_told WHERE item_id = ?").run(itemId);
    // An idea put on the list is a new thing for anyone watching it.
    if (was.draft && draft === 0) announceItem(db, item.list_id, itemId, now());
  });
  const claimers = claimersToTell(db, itemId, userId, today);
  // Taking it off a partner's list doesn't change it for anyone who is getting it.
  // Anyone who'd said they're getting it and is no longer someone it's for hears that it came off the list for them,
  // the same as if the owner had removed it. The owner's own answer is the same either way.
  // The same goes for a gift the owner turns back into a draft: for whoever was getting it, it came off the list.
  const dropped = draft ? claimers : audience && audience.restricted ? claimers.filter((u) => !audience.users.includes(u.id)) : [];
  return { item, claimers, dropped, listId: list.id };
}

/** Hides the item but keeps it, so whoever bought it still sees it in their shopping. */
export function removeItem(db: DB, userId: string, itemId: string, today: string) {
  const item = itemRow(db, itemId);
  const { list, hosted } = editorList(db, item, userId);
  // On two lists, taking it off yours leaves it on the other one, so nobody who is getting it is told it went.
  if (item.also_list_id) {
    tx(db, () => {
      if (!hosted) return unshare(db, itemId, today);
      handOver(db, itemId);
      keepGiven(db, itemId, item.list_id, today);
    });
    return { item, claimers: [] as { id: string; email: string }[], listId: list.id };
  }
  db.prepare("UPDATE items SET removed_at = ? WHERE id = ?").run(now(), itemId);
  return { item, claimers: claimersToTell(db, itemId, userId, today), listId: list.id };
}

// ===== items on two lists (partners) =====

/** The list an item is changed through: the one it began on, or the other list it's also on. */
function editorList(db: DB, item: ItemRow, userId: string): { list: ListRow; hosted: boolean } {
  const list = listFor(db, item.list_id, userId);
  if (canEdit(db, list, userId)) return { list, hosted: true };
  const also = item.also_list_id ? getList(db, item.also_list_id) : undefined;
  if (also && canView(db, also, userId) && canEdit(db, also, userId)) return { list: also, hosted: false };
  throw new HttpError(403, "Only the list's owner can change it.");
}

/** Puts an item on the partner's list, in a place of its own at the top of it. */
function shareWithPartner(db: DB, list: ListRow, itemId: string) {
  const pair = partnerOf(db, list.owner_id);
  if (pair?.state !== "linked") throw new HttpError(400, "Choose your partner first, in Groups and sharing. Then you can put wishes on both your lists.");
  const theirs = currentList(db, pair.person.id);
  if (!theirs) throw new HttpError(400, `${pair.person.name} doesn't have a list yet. Ask them to open Wishy, then try again.`);
  const item = db.prepare("SELECT draft, restricted FROM items WHERE id = ?").get(itemId) as { draft: number; restricted: number };
  if (item.draft || item.restricted) throw new HttpError(400, "A wish that's a draft or kept for only some people can't go on a partner's list.");
  const { top } = db
    .prepare("SELECT COALESCE(MIN(CASE WHEN list_id = ? THEN position ELSE also_position END), 0) AS top FROM items WHERE (list_id = ? OR also_list_id = ?) AND removed_at IS NULL")
    .get(theirs, theirs, theirs) as { top: number };
  db.prepare("UPDATE items SET also_list_id = ?, also_position = ? WHERE id = ?").run(theirs, top - 1, itemId);
  // It's both of theirs from now on, even once it's off one of the lists, so neither ever sees who is getting it (wasTheirs).
  for (const owner of [list.owner_id, pair.person.id]) db.prepare("INSERT OR IGNORE INTO item_owners (item_id, user_id) VALUES (?, ?)").run(itemId, owner);
  // It's new on their list, so whoever watches that list is told too.
  announceItem(db, theirs, itemId, now());
}

/**
 * For a wish that has just come off `listId`, one of the two lists it was on, or is about to: gifts already given stay in that
 * person's "Gifts you got", because they were for both. A gift whose day is still to come goes with the wish.
 */
function keepGiven(db: DB, itemId: string, listId: string, today: string) {
  db.prepare("INSERT OR IGNORE INTO claim_also (claim_id, list_id) SELECT id, ? FROM claims WHERE item_id = ? AND reveal_on IS NOT NULL AND reveal_on <= ?").run(listId, itemId, today);
}

/** Takes an item off the other list it was on. It stays on the list it began on, with everything claimed on it. */
function unshare(db: DB, itemId: string, today: string) {
  const { also_list_id: other } = db.prepare("SELECT also_list_id FROM items WHERE id = ?").get(itemId) as { also_list_id: string | null };
  if (other) keepGiven(db, itemId, other, today);
  db.prepare("DELETE FROM item_news WHERE item_id = ? AND list_id = (SELECT also_list_id FROM items WHERE id = ?)").run(itemId, itemId);
  db.prepare("UPDATE items SET also_list_id = NULL, also_position = 0 WHERE id = ?").run(itemId);
}

/** The list that began an item takes it off: it moves to the other list for good, and its gifts move with it. */
function handOver(db: DB, itemId: string) {
  db.prepare("UPDATE claims SET list_id = (SELECT also_list_id FROM items WHERE id = ?) WHERE item_id = ?").run(itemId, itemId);
  db.prepare("UPDATE items SET list_id = also_list_id, position = also_position, also_list_id = NULL, also_position = 0 WHERE id = ?").run(itemId);
  // It was already on that list, so it's not new there.
  db.prepare("DELETE FROM item_news WHERE item_id = ?").run(itemId);
}

/** Asks someone to be your partner: once they accept, either of you can put an item on both your lists. */
export function requestPartner(db: DB, userId: string, personId: string) {
  if (personId === userId) throw new HttpError(400, "Pick someone else.");
  if (!peopleOf(db, userId).some((p) => p.id === personId && !p.kept)) throw new HttpError(404, "You can only pick people you share lists with.");
  tx(db, () => {
    const asked = db.prepare("SELECT requester_id FROM partners WHERE requester_id = ? AND other_id = ?").get(personId, userId);
    if (asked) {
      db.prepare("UPDATE partners SET accepted_at = ? WHERE requester_id = ?").run(now(), personId);
      return;
    }
    if (partnerOf(db, userId)) throw new HttpError(409, "You already have a partner. Remove them first.");
    if (partnerOf(db, personId)) throw new HttpError(409, "They're already partners with someone else.");
    db.prepare("INSERT INTO partners (requester_id, other_id, created_at) VALUES (?, ?, ?)").run(userId, personId, now());
  });
}

/** Says yes to a request. Only the person who was asked can. */
export function acceptPartner(db: DB, userId: string) {
  const r = db.prepare("UPDATE partners SET accepted_at = ? WHERE other_id = ? AND accepted_at IS NULL").run(now(), userId);
  if (!r.changes) throw new HttpError(404, "There's no request to accept anymore.");
}

/**
 * Ends a request or a partnership, from either side (turning one down, taking one back, or removing one). Items that
 * were on both lists go back to the list they began on, and nobody who is getting them is told. What was already given
 * stays in both people's "Gifts you got" (keepGiven).
 */
export function endPartner(db: DB, userId: string, today: string) {
  tx(db, () => {
    const row = db.prepare("SELECT requester_id, other_id FROM partners WHERE requester_id = ? OR other_id = ?").get(userId, userId) as { requester_id: string; other_id: string } | undefined;
    if (!row) return;
    const owners = [row.requester_id, row.other_id];
    db.prepare("DELETE FROM item_news WHERE item_id IN (SELECT id FROM items WHERE also_list_id IN (SELECT id FROM lists WHERE owner_id IN (?, ?)) AND list_id IN (SELECT id FROM lists WHERE owner_id IN (?, ?))) AND list_id IN (SELECT id FROM lists WHERE owner_id IN (?, ?)) AND list_id != (SELECT list_id FROM items WHERE id = item_news.item_id)").run(...owners, ...owners, ...owners);
    const both = db.prepare("SELECT id, also_list_id FROM items WHERE also_list_id IN (SELECT id FROM lists WHERE owner_id IN (?, ?)) AND list_id IN (SELECT id FROM lists WHERE owner_id IN (?, ?))").all(...owners, ...owners) as { id: string; also_list_id: string }[];
    for (const item of both) keepGiven(db, item.id, item.also_list_id, today);
    db.prepare("UPDATE items SET also_list_id = NULL, also_position = 0 WHERE also_list_id IN (SELECT id FROM lists WHERE owner_id IN (?, ?)) AND list_id IN (SELECT id FROM lists WHERE owner_id IN (?, ?))").run(...owners, ...owners);
    db.prepare("DELETE FROM partners WHERE requester_id = ?").run(row.requester_id);
  });
}

// ===== gifts (everyone but the owner) =====

export function claimItem(db: DB, userId: string, itemId: string, body: Record<string, unknown>, today: string) {
  return tx(db, () => {
    const item = itemRow(db, itemId);
    const list = giftingListOf(db, [item.list_id, item.also_list_id], userId);
    // An item kept from you is, to you, exactly an item that isn't there: no different error, nothing about who has it.
    if (!itemVisibleTo(db, itemId, userId, list.owner_id)) throw new HttpError(404, "That wish isn't on the list anymore.");
    // It was on their own list too. Refused whatever has been taken, so the refusal says nothing about that.
    if (wasTheirs(db, itemId, userId)) throw new HttpError(403, "This was on your list too, so you can't mark it as a gift.");
    if (!item.open_ended && takenQty(db, itemId) >= item.qty) {
      if (receivedQty(db, itemId, today, userId) >= item.qty) throw new HttpError(404, "That wish isn't on the list anymore.");
      const last = db
        .prepare("SELECT g.user_id AS id FROM claims c JOIN claim_givers g ON g.claim_id = c.id WHERE c.item_id = ? ORDER BY c.created_at DESC, c.rowid DESC LIMIT 1")
        .get(itemId) as { id: string } | undefined;
      throw new HttpError(409, `${last ? person(db, last.id).name : "Someone"} is already getting ${item.qty > 1 ? "the last one" : "this one"}, so we've updated the list.`);
    }
    // Only a gift still to come is added to: one given before stays as it was.
    const mine = db
      .prepare("SELECT c.id FROM claims c JOIN claim_givers g ON g.claim_id = c.id WHERE c.item_id = ? AND g.user_id = ? AND (c.reveal_on IS NULL OR c.reveal_on > ?)")
      .get(itemId, userId, today) as { id: string } | undefined;
    if (mine) {
      if (item.open_ended) throw new HttpError(409, "You're already getting this.");
      db.prepare("UPDATE claims SET qty = qty + 1 WHERE id = ?").run(mine.id);
      return mine.id;
    }
    const pick = pickFor(db, list.owner_id, list.id, body, today);
    const id = newId();
    db.prepare("INSERT INTO claims (id, list_id, item_id, qty, status, for_name, reveal_on, created_at) VALUES (?, ?, ?, 1, 'getting', ?, ?, ?)").run(id, item.list_id, itemId, pick.forName, pick.revealOn, now());
    db.prepare("INSERT INTO claim_givers (claim_id, user_id) VALUES (?, ?)").run(id, userId);
    return id;
  });
}

/**
 * The first link of an item the person can see, for "Check price now". Refuses an item they can't see in the same
 * words as one that isn't there, so a kept item or a draft isn't given away.
 */
export function checkableLink(db: DB, userId: string, itemId: string): string {
  const item = itemRow(db, itemId);
  const lists = [item.list_id, item.also_list_id].filter((id): id is string => !!id).map((id) => getList(db, id)!);
  const list = lists.find((l) => canView(db, l, userId));
  if (!list || !itemShownTo(db, itemId, userId, list)) throw new HttpError(404, "That wish isn't on the list anymore.");
  const { links } = db.prepare("SELECT links FROM items WHERE id = ?").get(itemId) as { links: string };
  const url = (JSON.parse(links) as { url: string }[])[0]?.url;
  if (!url) throw new HttpError(400, "This wish doesn't have a link to check.");
  return url;
}

/**
 * Says whether you want emails about new things on a list (`watching`) and whether you're done
 * buying for it (`done`). Either can be left out to stay as it was. Marking yourself not done
 * starts the emails from that moment, so nothing that went on while you were done turns up later.
 * Saying you're done can also mark gifts of yours from this list as bought (`bought`, claim ids),
 * the ones the app showed as not bought yet, in the same step.
 */
export function setBuying(db: DB, userId: string, listId: string, body: Record<string, unknown>, today: string) {
  const list = giftingList(db, listId, userId);
  for (const k of ["watching", "done"]) if (body[k] !== undefined && typeof body[k] !== "boolean") throw new HttpError(400, BAD_REQUEST);
  const bought = body.bought ?? [];
  if (!Array.isArray(bought) || bought.some((id) => typeof id !== "string")) throw new HttpError(400, BAD_REQUEST);
  if (bought.length && body.done !== true) throw new HttpError(400, BAD_REQUEST);
  tx(db, () => {
    for (const claimId of bought as string[]) {
      const c = claimRow(db, claimId);
      if (c.list_id !== listId && !c.also.includes(listId)) throw new HttpError(400, "That gift isn't on this list.");
      if (c.status === "getting") updateClaim(db, userId, claimId, { status: "bought" }, today);
    }
    const was = db.prepare("SELECT watching_since, done_at, done_until FROM buying_status WHERE list_id = ? AND user_id = ?").get(listId, userId) as
      | { watching_since: string | null; done_at: string | null; done_until: string | null }
      | undefined;
    let watching = was?.watching_since ?? null;
    // "Done buying" is for the occasion coming up: the day after it, you're buying for them again.
    const over = !!was?.done_until && today >= was.done_until;
    let done = over ? null : (was?.done_at ?? null);
    let until = over ? null : (was?.done_until ?? null);
    if (body.watching === true && !watching) watching = now();
    if (body.watching === false) watching = null;
    if (body.done === true && !done) {
      done = now();
      const next = upcomingOf(db, list.owner_id, list.id, today)[0];
      until = next ? addDays(next.date, 1) : null;
    }
    if (body.done === false && done) {
      done = null;
      until = null;
      if (watching) watching = now();
    }
    if (!watching && !done) db.prepare("DELETE FROM buying_status WHERE list_id = ? AND user_id = ?").run(listId, userId);
    else
      db.prepare(
        `INSERT INTO buying_status (list_id, user_id, watching_since, done_at, done_until) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (list_id, user_id) DO UPDATE SET watching_since = excluded.watching_since, done_at = excluded.done_at, done_until = excluded.done_until`,
      ).run(listId, userId, watching, done, until);
  });
}

export function joinClaim(db: DB, userId: string, claimId: string) {
  const c = claimRow(db, claimId);
  const list = giftingListOf(db, [c.list_id, ...c.also], userId);
  // A gift its givers keep to themselves isn't there for anyone else, so nobody can join it.
  if ((c.item_id && !itemVisibleTo(db, c.item_id, userId, list.owner_id)) || (c.private && !isGiver(db, claimId, userId))) throw new HttpError(404, "That gift isn't there anymore. Someone may have just removed it.");
  if (isGiver(db, claimId, userId)) throw new HttpError(409, "You're already splitting this.");
  if (c.item_id && wasTheirs(db, c.item_id, userId)) throw new HttpError(403, "This was on your list too, so you can't mark it as a gift.");
  db.prepare("INSERT INTO claim_givers (claim_id, user_id) VALUES (?, ?)").run(claimId, userId);
}

/** Takes the user off a gift. The gift goes away when nobody is left on it. */
export function leaveClaim(db: DB, userId: string, claimId: string, today: string) {
  tx(db, () => {
    claimRow(db, claimId);
    if (!isGiver(db, claimId, userId)) throw new HttpError(403, "This isn't one of your gifts.");
    const opening = openingOf(db, claimId);
    // Someone may be counting on the code inside, so it's theirs once its day has come.
    if (opening && revealed(opening.reveal_on, today)) throw new HttpError(400, `This is ${person(db, opening.to_id).name}'s now, so it can't be taken back.`);
    if (opening?.by_id === userId) unwrap(db, claimId);
    db.prepare("DELETE FROM claim_givers WHERE claim_id = ? AND user_id = ?").run(claimId, userId);
    dropPutIn(db, userId, claimId);
    const { n } = db.prepare("SELECT COUNT(*) AS n FROM claim_givers WHERE claim_id = ?").get(claimId) as { n: number };
    if (n === 0) db.prepare("DELETE FROM claims WHERE id = ?").run(claimId);
  });
}

/** Takes what's to open back out of a gift, which is then an ordinary one again: seen the day after its occasion. */
function unwrap(db: DB, claimId: string) {
  db.prepare("DELETE FROM openings WHERE claim_id = ?").run(claimId);
  db.prepare("UPDATE claims SET reveal_on = date(reveal_on, '+1 day') WHERE id = ? AND for_name != ''").run(claimId);
}

/** Changes a gift. All of it or none: a later field that's refused undoes the ones before it. */
export function updateClaim(db: DB, userId: string, claimId: string, body: Record<string, unknown>, today: string) {
  tx(db, () => changeClaim(db, userId, claimId, body, today));
}

function changeClaim(db: DB, userId: string, claimId: string, body: Record<string, unknown>, today: string) {
  const c = claimRow(db, claimId);
  if (!isGiver(db, claimId, userId)) throw new HttpError(403, "This isn't one of your gifts.");
  const opening = openingOf(db, claimId);
  if (opening && [body.status, body.stage, body.how].some((v) => v !== undefined)) throw new HttpError(400, `This is already wrapped for ${person(db, opening.to_id).name} to open in Wishy.`);
  const status = body.status !== undefined ? oneOf<ClaimStatus>(body.status, ["getting", "bought"], "Status") : c.status;
  const current = db.prepare("SELECT stage, how FROM claims WHERE id = ?").get(claimId) as { stage: Stage | null; how: How };
  const how = body.how !== undefined ? oneOf<How>(body.how, HOWS, "How you're getting it") : current.how;
  // Each way of getting a gift has its own steps (STAGES). A step that isn't one of them is refused;
  // changing the way moves a gift to the matching step of the new one (stageFor).
  let stage: Stage | null = null;
  if (status === "bought") {
    if (body.stage !== undefined && body.stage !== null) {
      stage = oneOf<Stage>(body.stage, STAGES[how], "Stage");
    } else {
      stage = body.stage === undefined && current.stage ? stageFor(how, current.stage) : STAGES[how][0];
    }
  }
  // What was paid is the total for the whole gift, however many are splitting it. It only means
  // something once the gift is bought, so moving it back to "getting" clears it.
  let paid: number | null = (db.prepare("SELECT paid_cents FROM claims WHERE id = ?").get(claimId) as { paid_cents: number | null }).paid_cents;
  if (body.paidCents !== undefined) {
    paid = cents(body.paidCents);
    if (paid != null && status === "getting") throw new HttpError(400, "Mark it as bought before saying what you paid.");
  }
  if (status === "getting" && body.putInCents != null) throw new HttpError(400, "Mark it as bought before saying what you put in.");
  if (status === "getting") paid = null;
  // A tracking number only means something once a gift is ordered online, so moving it back, or
  // changing how it's being got, clears it.
  let tracking = (db.prepare("SELECT tracking FROM claims WHERE id = ?").get(claimId) as { tracking: string }).tracking;
  if (body.tracking !== undefined) {
    tracking = cleanTracking(body.tracking);
    if (tracking && how !== "online") throw new HttpError(400, "Only a gift ordered online has a tracking number.");
    if (tracking && status === "getting") throw new HttpError(400, "Mark it as bought before adding a tracking number.");
  }
  if (status === "getting" || how !== "online") tracking = "";
  // Keeping a gift to its givers ("Only me") is only for a gift not on the list: a wish's gifts have to show, or
  // someone else would get the same thing.
  if (body.private !== undefined && c.item_id) throw new HttpError(400, "Only a gift that isn't on the list can be kept to yourself.");
  const priv = body.private !== undefined ? (body.private === true ? 1 : 0) : c.private;
  db.prepare("UPDATE claims SET status = ?, stage = ?, how = ?, paid_cents = ?, tracking = ?, private = ? WHERE id = ?").run(status, stage, how, paid, tracking, priv, claimId);
  // On a gift being split, each giver says what they put in, and the total is what they said (settle.ts). Like what
  // was paid, it only means something once the gift is bought.
  if (status === "getting") db.prepare("DELETE FROM claim_put_in WHERE claim_id = ?").run(claimId);
  else if (body.putInCents !== undefined) setPutIn(db, userId, claimId, cents(body.putInCents));
  // A gift that isn't on the list has no item to take these from, so the givers can change them here.
  if (body.title !== undefined || body.note !== undefined || body.priceCents !== undefined) {
    if (c.item_id) throw new HttpError(400, "The name, note and price of a gift on the list come from the list itself.");
    const title = body.title !== undefined ? text(body.title, "What you got", 120, true) : undefined;
    const note = body.note !== undefined ? text(body.note, "The note", 300) : undefined;
    const price = body.priceCents !== undefined ? cents(body.priceCents) : undefined;
    db.prepare("UPDATE claims SET title = COALESCE(?, title), note = COALESCE(?, note), price_cents = CASE WHEN ? THEN ? ELSE price_cents END WHERE id = ?").run(
      title ?? null,
      note ?? null,
      price === undefined ? 0 : 1,
      price ?? null,
      claimId,
    );
  }
  // Changing what it's for. Once its day has come the person has seen it, and it stays as it was.
  if (body.occasion !== undefined) {
    if (revealed(c.reveal_on, today)) throw new HttpError(400, "They can already see this gift, so what it's for can't change.");
    const list = giftingListOf(db, [c.list_id, ...c.also], userId);
    const pick = pickFor(db, list.owner_id, list.id, body, today, opening ? "theDay" : "dayAfter");
    db.prepare("UPDATE claims SET for_name = ?, reveal_on = ? WHERE id = ?").run(pick.forName, pick.revealOn, claimId);
  }
}

/**
 * A tracking number or the store's tracking link, kept as typed apart from stray spaces. It is only
 * ever stored and shown back to the people giving the gift: the server never fetches it.
 */
function cleanTracking(v: unknown): string {
  const s = text(v, "The tracking number", 300);
  if (!s) return "";
  if (/^https?:\/\//i.test(s)) {
    try {
      new URL(s);
    } catch {
      throw new HttpError(400, "That link doesn't work. Paste the whole link from your shipping email, or just the tracking number.");
    }
    return s;
  }
  const number = s.replace(/[\s-]/g, "");
  if (!/^[A-Za-z0-9]{6,40}$/.test(number)) throw new HttpError(400, "That doesn't look like a tracking number. Paste the number or the link from your shipping email.");
  return number;
}

/**
 * A gift that isn't on the list. A gift for several people (both Mom and Dad, or the whole family) is marked on one
 * list and says which other lists it's also for (`alsoListIds`; `alsoListId`, a single one, is what the app sent
 * before). `private` keeps it to its givers: nobody else giving to these people sees it. `seen` is when the person
 * it's for first sees it (pickFor).
 */
export function addOffList(db: DB, userId: string, listId: string, body: Record<string, unknown>, today: string, status: ClaimStatus = "bought", seen: "dayAfter" | "theDay" = "dayAfter") {
  const list = giftingList(db, listId, userId);
  const alsoIds = [...(Array.isArray(body.alsoListIds) ? body.alsoListIds : []), body.alsoListId].filter((id): id is string => typeof id === "string" && !!id);
  const also = [...new Set(alsoIds)].map((id) => giftingList(db, id, userId));
  const lists = [list, ...also];
  const owners = lists.map((l) => l.owner_id);
  if (new Set(owners).size < owners.length) throw new HttpError(400, "Pick each person it's for only once.");
  const title = text(body.title, "What you got", 120, true);
  const how = body.how !== undefined ? oneOf<How>(body.how, HOWS, "How you're getting it") : "online";
  const others = Array.isArray(body.withUserIds) ? [...new Set(body.withUserIds.map(String))].filter((id) => id !== userId) : [];
  for (const id of others) {
    const sees = lists.every((l) => db.prepare("SELECT 1 FROM list_viewers WHERE list_id = ? AND user_id = ?").get(l.id, id));
    if (owners.includes(id) || !sees) {
      throw new HttpError(400, `You can only split a gift with people ${also.length ? "all these lists are" : "this list is"} shared with.`);
    }
  }
  return tx(db, () => {
    const id = newId();
    // What it's for goes by the person on the list it's marked on.
    const pick = pickFor(db, list.owner_id, list.id, body, today, seen);
    db.prepare("INSERT INTO claims (id, list_id, private, title, price_cents, note, qty, status, stage, how, for_name, reveal_on, created_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?)").run(
      id,
      listId,
      body.private === true ? 1 : 0,
      title,
      cents(body.priceCents),
      text(body.note, "The note", 300),
      status,
      status === "bought" ? STAGES[how][0] : null,
      how,
      pick.forName,
      pick.revealOn,
      now(),
    );
    for (const l of also) db.prepare("INSERT INTO claim_also (claim_id, list_id) VALUES (?, ?)").run(id, l.id);
    for (const u of [userId, ...others]) db.prepare("INSERT INTO claim_givers (claim_id, user_id) VALUES (?, ?)").run(id, u);
    return id;
  });
}

export function addIdea(db: DB, userId: string, listId: string, body: Record<string, unknown>) {
  giftingList(db, listId, userId);
  const [link] = cleanLinks(body.url ? [body.url] : []);
  const id = newId();
  db.prepare("INSERT INTO ideas (id, list_id, title, url, price_cents, note, suggested_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(
    id,
    listId,
    text(body.title, "The idea", 120, true),
    link?.url ?? "",
    cents(body.priceCents),
    text(body.note, "The note", 300),
    userId,
    now(),
  );
  return id;
}

function ideaRow(db: DB, ideaId: string) {
  const d = db.prepare("SELECT id, list_id, title, url, price_cents, note, suggested_by FROM ideas WHERE id = ?").get(ideaId) as
    | { id: string; list_id: string; title: string; url: string; price_cents: number | null; note: string; suggested_by: string }
    | undefined;
  if (!d) throw new HttpError(404, "That idea isn't there anymore. Someone may have just taken it.");
  return d;
}

export function removeIdea(db: DB, userId: string, ideaId: string) {
  const d = ideaRow(db, ideaId);
  giftingList(db, d.list_id, userId);
  if (d.suggested_by !== userId) throw new HttpError(403, "Only the person who suggested an idea can remove it.");
  db.prepare("DELETE FROM ideas WHERE id = ?").run(ideaId);
}

/** "I'll get this" on an idea: it becomes a gift not on the list, which the taker is getting. */
export function takeIdea(db: DB, userId: string, ideaId: string, today: string, body: Record<string, unknown> = {}) {
  return tx(db, () => {
    const d = ideaRow(db, ideaId);
    const id = addOffList(db, userId, d.list_id, { title: d.title, priceCents: d.price_cents, note: d.note, occasion: body.occasion, on: body.on }, today, "getting");
    db.prepare("DELETE FROM ideas WHERE id = ?").run(ideaId);
    return id;
  });
}

// ===== groups (a person's own sets of people, for sharing in one tap) =====

/**
 * The people asked for, if every one is someone this person knows on Wishy. `signsIn`: only people who use
 * Wishy themselves, not someone whose list others look after (they can't be shared with or be in a group).
 */
export function connected(db: DB, userId: string, ids: unknown, what: string, signsIn = false): string[] {
  if (!Array.isArray(ids)) throw new HttpError(400, BAD_REQUEST);
  const people = peopleOf(db, userId);
  const known = new Set(people.map((p) => p.id));
  const kept = new Set(people.filter((p) => p.kept).map((p) => p.id));
  const wanted = [...new Set(ids.map(String))];
  for (const id of wanted) if (!known.has(id)) throw new HttpError(400, "You can only add people you've shared a list with, or who've shared one with you.");
  if (signsIn && wanted.some((id) => kept.has(id))) throw new HttpError(400, `${person(db, wanted.find((id) => kept.has(id))!).name} doesn't use Wishy themselves, so you can't add them here.`);
  return wanted;
}

export function saveGroup(db: DB, userId: string, groupId: string | null, body: Record<string, unknown>) {
  const name = text(body.name, "The group's name", 40, true);
  const members = connected(db, userId, body.userIds, "in the group", true);
  return tx(db, () => {
    let id = groupId;
    // Whoever already joined stays joined. Anyone new has to say yes before their lists go to the group.
    const joined = new Set<string>();
    if (id) {
      const g = db.prepare("SELECT owner_id, auto_share FROM groups WHERE id = ?").get(id) as { owner_id: string; auto_share: number } | undefined;
      if (!g || g.owner_id !== userId) throw new HttpError(404, "That group doesn't exist anymore.");
      db.prepare("UPDATE groups SET name = ?, auto_share = ? WHERE id = ?").run(name, body.autoShare === undefined ? g.auto_share : body.autoShare ? 1 : 0, id);
      for (const m of db.prepare("SELECT user_id FROM group_members WHERE group_id = ? AND accepted = 1").all(id) as { user_id: string }[]) joined.add(m.user_id);
      db.prepare("DELETE FROM group_members WHERE group_id = ?").run(id);
    } else {
      id = newId();
      db.prepare("INSERT INTO groups (id, owner_id, name, auto_share, created_at) VALUES (?, ?, ?, ?, ?)").run(id, userId, name, body.autoShare ? 1 : 0, now());
    }
    for (const u of members) db.prepare("INSERT INTO group_members (group_id, user_id, accepted) VALUES (?, ?, ?)").run(id, u, joined.has(u) ? 1 : 0);
    syncGroups(db);
    return id;
  });
}

export function deleteGroup(db: DB, userId: string, groupId: string) {
  tx(db, () => {
    const { changes } = db.prepare("DELETE FROM groups WHERE id = ? AND owner_id = ?").run(groupId, userId);
    if (!changes) throw new HttpError(404, "That group doesn't exist anymore.");
    // Its shared lists went with it (via_group cascades); another group may still cover some.
    syncGroups(db);
  });
}

/** The group, if this person made it. Only its owner can change who's in it. */
export function ownedGroup(db: DB, userId: string, groupId: string) {
  const g = db.prepare("SELECT id, name, auto_share FROM groups WHERE id = ? AND owner_id = ?").get(groupId, userId) as { id: string; name: string; auto_share: number } | undefined;
  if (!g) throw new HttpError(404, "That group doesn't exist anymore.");
  return g;
}

/** Puts someone in a group the user made, and shares lists if the group does that. */
export function addGroupMember(db: DB, userId: string, groupId: string, memberId: string) {
  tx(db, () => {
    ownedGroup(db, userId, groupId);
    if (memberId === userId) throw new HttpError(400, "That's your own email address. Type someone else's.");
    db.prepare("INSERT OR IGNORE INTO group_members (group_id, user_id, accepted) VALUES (?, ?, 0)").run(groupId, memberId);
    syncGroups(db);
  });
}

/**
 * A member says yes to a group someone put them in. Until then they see the group's lists, but their own lists
 * go to nobody: otherwise anyone could read a person's lists by adding them to a group.
 */
export function joinGroup(db: DB, userId: string, groupId: string) {
  tx(db, () => {
    const { changes } = db.prepare("UPDATE group_members SET accepted = 1 WHERE group_id = ? AND user_id = ?").run(groupId, userId);
    if (!changes) throw new HttpError(404, "You're not in that group.");
    syncGroups(db);
  });
}

/** A member leaves a group someone else made. Their lists stop going to it, and its lists stop coming to them. */
export function leaveGroup(db: DB, userId: string, groupId: string) {
  tx(db, () => {
    const { changes } = db.prepare("DELETE FROM group_members WHERE group_id = ? AND user_id = ?").run(groupId, userId);
    if (!changes) throw new HttpError(404, "You're not in that group.");
    syncGroups(db);
  });
}

/**
 * Makes list_viewers match the auto-sharing groups: everyone in one (its owner and members) sees
 * every list the others own, except the lists of a member who hasn't said yes to the group yet. Rows a group made are removed when nothing wants them anymore; rows
 * someone shared by hand are never touched.
 */
export function syncGroups(db: DB) {
  tx(db, () => {
    const wanted = new Map<string, { listId: string; userId: string; groupId: string }>();
    const rows = db
      .prepare(
        `WITH people AS (SELECT group_id, user_id, accepted FROM group_members UNION SELECT id, owner_id, 1 FROM groups)
         SELECT l.id AS list_id, q.user_id, g.id AS group_id FROM groups g
         JOIN people p ON p.group_id = g.id AND p.accepted = 1 JOIN lists l ON l.owner_id = p.user_id
         JOIN people q ON q.group_id = g.id AND q.user_id != l.owner_id
         WHERE g.auto_share = 1 ORDER BY g.created_at, g.id`,
      )
      .all() as { list_id: string; user_id: string; group_id: string }[];
    for (const r of rows) if (!wanted.has(`${r.list_id}/${r.user_id}`)) wanted.set(`${r.list_id}/${r.user_id}`, { listId: r.list_id, userId: r.user_id, groupId: r.group_id });

    const have = db.prepare("SELECT list_id, user_id, via_group FROM list_viewers").all() as { list_id: string; user_id: string; via_group: string | null }[];
    const existing = new Set<string>();
    for (const h of have) {
      const key = `${h.list_id}/${h.user_id}`;
      existing.add(key);
      const w = wanted.get(key);
      if (h.via_group && (!w || w.groupId !== h.via_group)) {
        db.prepare("DELETE FROM list_viewers WHERE list_id = ? AND user_id = ?").run(h.list_id, h.user_id);
        existing.delete(key);
      }
    }
    for (const [key, w] of wanted) if (!existing.has(key)) db.prepare("INSERT INTO list_viewers (list_id, user_id, added_at, via_group) VALUES (?, ?, ?, ?)").run(w.listId, w.userId, now(), w.groupId);
  });
}

// ===== budgets =====

export function setBudget(db: DB, userId: string, forId: string, body: Record<string, unknown>) {
  connected(db, userId, [forId], "to budget for");
  const value = cents(body.cents);
  if (value == null || value === 0) db.prepare("DELETE FROM budgets WHERE user_id = ? AND for_user_id = ?").run(userId, forId);
  else
    db.prepare("INSERT INTO budgets (user_id, for_user_id, cents) VALUES (?, ?, ?) ON CONFLICT (user_id, for_user_id) DO UPDATE SET cents = excluded.cents").run(
      userId,
      forId,
      value,
    );
}

// ===== ideas you're keeping for yourself =====

interface SavedRow {
  id: string;
  for_user_id: string;
  title: string;
  url: string;
  price_cents: number | null;
  note: string;
}

/** One of your own saved ideas. Someone else's is "not here", exactly like one that doesn't exist. */
function savedRow(db: DB, userId: string, id: string): SavedRow {
  const row = db.prepare("SELECT id, for_user_id, title, url, price_cents, note FROM saved_ideas WHERE id = ? AND user_id = ?").get(id, userId) as SavedRow | undefined;
  if (!row) throw new HttpError(404, "That idea isn't here.");
  return row;
}

function savedFields(body: Record<string, unknown>) {
  const [link] = cleanLinks(body.url ? [body.url] : []);
  return { title: text(body.title, "The idea", 120, true), url: link?.url ?? "", priceCents: cents(body.priceCents), note: text(body.note, "The note", 300) };
}

/** Keeps an idea for someone you know on Wishy. Only you will ever see it. */
export function addSaved(db: DB, userId: string, body: Record<string, unknown>) {
  const [forId] = connected(db, userId, [body.forId], "to save an idea for");
  const f = savedFields(body);
  const id = newId();
  db.prepare("INSERT INTO saved_ideas (id, user_id, for_user_id, title, url, price_cents, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(id, userId, forId, f.title, f.url, f.priceCents, f.note, now());
  return id;
}

export function updateSaved(db: DB, userId: string, id: string, body: Record<string, unknown>) {
  savedRow(db, userId, id);
  const f = savedFields(body);
  db.prepare("UPDATE saved_ideas SET title = ?, url = ?, price_cents = ?, note = ? WHERE id = ? AND user_id = ?").run(f.title, f.url, f.priceCents, f.note, id, userId);
}

export function removeSaved(db: DB, userId: string, id: string) {
  savedRow(db, userId, id);
  db.prepare("DELETE FROM saved_ideas WHERE id = ? AND user_id = ?").run(id, userId);
}

/**
 * "I'll get this": the idea becomes a gift you're getting, on their newest list that you can see, the
 * same as adding a gift that wasn't on their list (so the others giving to them see it under "Also
 * bought", and they don't). The idea is then gone.
 */
export function getSaved(db: DB, userId: string, id: string, today: string, body: Record<string, unknown> = {}) {
  const row = savedRow(db, userId, id);
  const listId = giftableList(db, userId, row.for_user_id);
  if (!listId) throw new HttpError(409, `${person(db, row.for_user_id).name} hasn't shared a list with you, so there's nowhere to put this gift. You can keep it as an idea.`);
  return tx(db, () => {
    const claimId = addOffList(db, userId, listId, { title: row.title, priceCents: row.price_cents, note: row.note, alsoListIds: body.alsoListIds, withUserIds: body.withUserIds, private: body.private, occasion: body.occasion, on: body.on }, today, "getting");
    db.prepare("DELETE FROM saved_ideas WHERE id = ? AND user_id = ?").run(id, userId);
    return claimId;
  });
}

// ===== everyone has a list =====

/** The person's list: the newest one that isn't put away. */
export function currentList(db: DB, userId: string): string | undefined {
  return (db.prepare("SELECT id FROM lists WHERE owner_id = ? AND archived = 0 ORDER BY created_at DESC, rowid DESC").get(userId) as { id: string } | undefined)?.id;
}

/** The person's own list when they have exactly one (the tab bar's "My list"). */
export function onlyListOf(db: DB, userId: string): string | undefined {
  const lists = db.prepare("SELECT id FROM lists WHERE owner_id = ? AND archived = 0").all(userId) as { id: string }[];
  return lists.length === 1 ? lists[0].id : undefined;
}


/** Makes sure this person has a list. Returns the new list's id, or null when they already had one. */
export function ensureList(db: DB, userId: string): string | null {
  return currentList(db, userId) ? null : createList(db, userId, { title: LIST_TITLE });
}

/** Everyone who has finished signing up has a list, even if they haven't opened the app. Returns how many were made. */
export function ensureAllLists(db: DB): number {
  const users = db.prepare("SELECT id FROM users WHERE name IS NOT NULL").all() as { id: string }[];
  let made = 0;
  for (const u of users) {
    // One person's list that can't be made mustn't stop everyone else's.
    try {
      if (ensureList(db, u.id)) made++;
    } catch (e) {
      console.error(`Couldn't make a list for ${u.id}:`, e);
    }
  }
  return made;
}

/**
 * Deletes a list and everything on it. Returns, for each person who'd marked gifts on it, what they
 * were, so they can be told by email. Never returned to the owner.
 */
export function deleteList(db: DB, userId: string, listId: string) {
  const list = ownedList(db, listId, userId);
  return tx(db, () => {
    // An item that's also on a partner's list stays there, with its gifts, like when it's taken off this one.
    for (const { id } of db.prepare("SELECT id FROM items WHERE list_id = ? AND also_list_id IS NOT NULL AND removed_at IS NULL").all(listId) as { id: string }[]) handOver(db, id);
    // So does a gift not on the list that's for other people too: it moves to the first of their lists.
    const shared = db
      .prepare("SELECT id, (SELECT list_id FROM claim_also WHERE claim_id = c.id ORDER BY rowid LIMIT 1) AS next FROM claims c WHERE list_id = ? AND id IN (SELECT claim_id FROM claim_also)")
      .all(listId) as { id: string; next: string }[];
    for (const c of shared) {
      db.prepare("UPDATE claims SET list_id = ? WHERE id = ?").run(c.next, c.id);
      db.prepare("DELETE FROM claim_also WHERE claim_id = ? AND list_id = ?").run(c.id, c.next);
    }
    const rows = db
      .prepare(
        `SELECT u.email, COALESCE(i.title, c.title) AS title FROM claims c
         JOIN claim_givers g ON g.claim_id = c.id JOIN users u ON u.id = g.user_id
         LEFT JOIN items i ON i.id = c.item_id WHERE c.list_id = ? ORDER BY c.created_at, c.rowid`,
      )
      .all(listId) as { email: string; title: string }[];
    const giftsByEmail = new Map<string, string[]>();
    for (const r of rows) giftsByEmail.set(r.email, [...(giftsByEmail.get(r.email) ?? []), r.title]);
    db.prepare("DELETE FROM lists WHERE id = ?").run(listId);
    return { list, giftsByEmail };
  });
}

// ===== deleting an account =====

/**
 * Deletes a person and everything that's theirs: their lists, the groups they made, their place on
 * everyone else's lists and in their groups, their comments, ideas and budgets, and the ideas others
 * kept about them. A gift they were splitting stays with the others; one only they were giving goes,
 * so it's available again (and its list's owner is told nothing, as when anyone stops getting one). The
 * exception is something to open in Wishy whose day has come: it's the other person's now, and stays with them.
 * Returns, for each person who'd marked gifts on their lists, what those were, to tell them by email.
 */
export function deleteAccount(db: DB, userId: string, today: string, at = new Date().toISOString()) {
  return tx(db, () => {
    const told = new Map<string, { list: string; gifts: string[] }[]>();
    // Anyone whose list only they looked after goes too, since nobody else could look after it.
    const orphans = db
      .prepare("SELECT person_id FROM keepers k WHERE keeper_id = ? AND NOT EXISTS (SELECT 1 FROM keepers o WHERE o.person_id = k.person_id AND o.keeper_id != ?)")
      .all(userId, userId) as { person_id: string }[];
    for (const o of orphans) {
      for (const [email, lists] of deleteAccount(db, o.person_id, today, at)) told.set(email, [...(told.get(email) ?? []), ...lists]);
    }
    const lists = db.prepare("SELECT id FROM lists WHERE owner_id = ? ORDER BY created_at, rowid").all(userId) as { id: string }[];
    for (const { id } of lists) {
      const { list, giftsByEmail } = deleteList(db, userId, id);
      for (const [email, gifts] of giftsByEmail) told.set(email, [...(told.get(email) ?? []), { list: list.title, gifts }]);
    }
    db.prepare("DELETE FROM groups WHERE owner_id = ?").run(userId);
    leavePlans(db, userId, at);
    // Gifts only they were giving. Shared ones lose just them (claim_givers cascades), and whatever they had put in one.
    db.prepare(
      `DELETE FROM claims WHERE id IN (SELECT claim_id FROM claim_givers WHERE user_id = ?)
         AND NOT EXISTS (SELECT 1 FROM claim_givers g WHERE g.claim_id = claims.id AND g.user_id != ?)
         AND NOT EXISTS (SELECT 1 FROM openings o WHERE o.claim_id = claims.id AND claims.reveal_on <= ?)`,
    ).run(userId, userId, today);
    const wrapped = db.prepare("SELECT o.claim_id FROM openings o JOIN claims c ON c.id = o.claim_id WHERE o.by_id = ? AND c.reveal_on > ?").all(userId, today) as { claim_id: string }[];
    for (const { claim_id } of wrapped) unwrap(db, claim_id);
    for (const { claim_id } of db.prepare("SELECT claim_id FROM claim_put_in WHERE user_id = ?").all(userId) as { claim_id: string }[]) dropPutIn(db, userId, claim_id);
    db.prepare("UPDATE users SET invited_by = NULL WHERE invited_by = ?").run(userId);
    db.prepare("DELETE FROM users WHERE id = ?").run(userId);
    sweepCards(db);
    syncGroups(db);
    return told;
  });
}

/** Deletes the gift cards and vouchers (cards.ts) nobody has: the last person took it off theirs, or deleted their account. So are photos on no card from an account that's gone. */
export const sweepCards = (db: DB) =>
  db.exec(`DELETE FROM cards WHERE NOT EXISTS (SELECT 1 FROM card_people p WHERE p.card_id = cards.id);
    DELETE FROM card_photos WHERE card_id IS NULL AND added_by IS NULL;`);

// ===== order of items (the owner's) =====

/** Puts the list's items in the order given. Every item on the list, once each. */
export function reorderItems(db: DB, userId: string, listId: string, ids: unknown, today: string) {
  ownedList(db, listId, userId);
  const current = (db.prepare("SELECT id, qty, open_ended FROM items WHERE (list_id = ? OR also_list_id = ?) AND removed_at IS NULL").all(listId, listId) as { id: string; qty: number; open_ended: number }[])
    .filter((r) => !isReceived(db, r, today, userId))
    .map((r) => r.id);
  const wanted = Array.isArray(ids) ? ids.map(String) : [];
  if (wanted.length !== current.length || new Set(wanted).size !== wanted.length || wanted.some((id) => !current.includes(id))) {
    throw new HttpError(409, "Your list changed while you were moving things. Try again.");
  }
  // An item that began on the other list keeps its place there and gets one of its own here.
  tx(db, () =>
    wanted.forEach((id, i) =>
      db.prepare("UPDATE items SET position = CASE WHEN list_id = ? THEN ? ELSE position END, also_position = CASE WHEN list_id = ? THEN also_position ELSE ? END WHERE id = ?").run(listId, i, listId, i, id),
    ),
  );
}

// ===== comments between gifters (never the owner's) =====

export function addComment(db: DB, userId: string, listId: string, body: Record<string, unknown>) {
  giftingList(db, listId, userId);
  const id = newId();
  db.prepare("INSERT INTO comments (id, list_id, user_id, body, created_at) VALUES (?, ?, ?, ?, ?)").run(
    id,
    listId,
    userId,
    text(body.body, "The comment", 1000, true),
    now(),
  );
  markRead(db, listId, userId);
  return id;
}

export function deleteComment(db: DB, userId: string, commentId: string) {
  const c = db.prepare("SELECT list_id, user_id FROM comments WHERE id = ?").get(commentId) as { list_id: string; user_id: string } | undefined;
  if (!c) throw new HttpError(404, "That comment isn't there anymore.");
  giftingList(db, c.list_id, userId);
  if (c.user_id !== userId) throw new HttpError(403, "You can only delete your own comments.");
  db.prepare("DELETE FROM comments WHERE id = ?").run(commentId);
  return c.list_id;
}

/** Records that the person has seen the list as it is now, for the home screen's "new comments". */
export function markRead(db: DB, listId: string, userId: string) {
  db.prepare("INSERT INTO list_reads (list_id, user_id, seen_at) VALUES (?, ?, ?) ON CONFLICT (list_id, user_id) DO UPDATE SET seen_at = excluded.seen_at").run(
    listId,
    userId,
    now(),
  );
}

// ===== thank-you notes (the owner's, after the reveal) =====

/**
 * Ticks off (or un-ticks) thanking whoever gave a gift. Only the list's owner, and only for a gift they can
 * already see: anything else is "not there", exactly like a gift that doesn't exist.
 */
export function setThanked(db: DB, userId: string, claimId: string, thanked: unknown, today: string) {
  const c = db.prepare("SELECT id FROM claims WHERE id = ?").get(claimId) && claimRow(db, claimId);
  // A gift for several people is thanked once, by whichever of them does it.
  const list = c ? [c.list_id, ...c.also].map((id) => getList(db, id)).find((l) => l?.owner_id === userId) : undefined;
  if (!list || !revealed(c ? c.reveal_on : null, today)) throw new HttpError(404, "That gift isn't there anymore.");
  db.prepare("UPDATE claims SET thanked_at = ? WHERE id = ?").run(thanked ? now() : null, claimId);
  return list.id;
}

// ===== sizes and likes =====

/** Saves a person's sizes and likes: your own, or those of someone whose list you look after. */
export function setAbout(db: DB, userId: string, personId: string, body: Record<string, unknown>) {
  if (personId !== userId && !isKeeper(db, personId, userId)) throw new HttpError(403, "You can only change what it says about you.");
  const values = ABOUT_FIELDS.map((f) => text(body[f.key], f.label, f.max));
  db.prepare(`UPDATE users SET ${ABOUT_FIELDS.map((f) => `about_${f.key} = ?`).join(", ")} WHERE id = ?`).run(...values, personId);
  // Left alone when the caller doesn't send it (the MCP's sizes and likes tool), so saving sizes never resets it.
  if (body.pronouns !== undefined) db.prepare("UPDATE users SET pronouns = ? WHERE id = ?").run(asPronouns(body.pronouns), personId);
}

/** Saves a person's wrapping paper and ribbon: your own, or those of someone whose list you look after. */
export function setPaper(db: DB, userId: string, personId: string, body: Record<string, unknown>) {
  if (personId !== userId && !isKeeper(db, personId, userId)) throw new HttpError(403, "You can only change your own wrapping paper.");
  if (!isPaper(body.paper) || !isRibbon(body.ribbon)) throw new HttpError(400, "Pick a paper and a ribbon.");
  db.prepare("UPDATE users SET paper = ?, ribbon = ? WHERE id = ?").run(body.paper, body.ribbon, personId);
}

// ===== people whose lists others look after =====

/**
 * Adds someone who won't use Wishy themselves (a young child, a grandparent), looked after by this person.
 * They get a list, shared with whoever looks after it. Returns its id.
 */
export function addKept(db: DB, keeperId: string, body: Record<string, unknown>) {
  const name = text(body.name, "Their name", 40, true);
  return tx(db, () => {
    const id = newId();
    // A placeholder address nobody can receive at. Sign-in emails are never sent to a kept person.
    db.prepare("INSERT INTO users (id, email, name, kept, invited_by, created_at, paper) VALUES (?, ?, ?, 1, ?, ?, ?)").run(id, `${id}@kept.wishy.invalid`, name, keeperId, now(), nextPaper(db));
    db.prepare("INSERT INTO keepers (person_id, keeper_id) VALUES (?, ?)").run(id, keeperId);
    return { personId: id, listId: ensureList(db, id)! };
  });
}

/** Someone this person looks after. Anyone else is "not here". */
export function keptPerson(db: DB, userId: string, personId: string) {
  if (!isKeeper(db, personId, userId)) throw new HttpError(404, "You don't look after this person's list.");
  return person(db, personId);
}

export function renameKept(db: DB, userId: string, personId: string, body: Record<string, unknown>) {
  keptPerson(db, userId, personId);
  db.prepare("UPDATE users SET name = ? WHERE id = ?").run(text(body.name, "Their name", 40, true), personId);
}

/**
 * Replaces who looks after someone's lists. There's always at least one, and each must be someone who uses
 * Wishy and whom the person changing it knows. New ones are put on every one of their lists.
 */
export function setKeepers(db: DB, userId: string, personId: string, ids: unknown) {
  keptPerson(db, userId, personId);
  if (!Array.isArray(ids)) throw new HttpError(400, BAD_REQUEST);
  // You can keep yourself on it; everyone else must be someone you know.
  const others = connected(db, userId, ids.map(String).filter((id) => id !== userId && id !== personId), "to look after the list", true);
  const wanted = ids.map(String).includes(userId) ? [userId, ...others] : others;
  if (!wanted.length) throw new HttpError(400, "Someone has to look after the list. Pick at least one person.");
  tx(db, () => {
    db.prepare("DELETE FROM keepers WHERE person_id = ?").run(personId);
    for (const id of wanted) db.prepare("INSERT INTO keepers (person_id, keeper_id) VALUES (?, ?)").run(personId, id);
    const lists = db.prepare("SELECT id FROM lists WHERE owner_id = ?").all(personId) as { id: string }[];
    for (const l of lists) addKeepersAsViewers(db, l.id, personId);
  });
}

/**
 * Offers the list you look after to the person it's for, at their own email address. Nothing changes until they
 * accept it (acceptKept), so a mistyped address gives a stranger nothing. A second offer replaces the first.
 */
export function offerKept(db: DB, userId: string, personId: string, email: string) {
  const who = keptPerson(db, userId, personId);
  const me = db.prepare("SELECT email FROM users WHERE id = ?").get(userId) as { email: string };
  if (email === me.email.toLowerCase()) throw new HttpError(400, "That's your own email address. Type the address of the person the list is for.");
  const other = db.prepare("SELECT kept FROM users WHERE email = ?").get(email) as { kept: number } | undefined;
  if (other?.kept) throw new HttpError(400, "That address can't be invited.");
  db.prepare("INSERT OR REPLACE INTO kept_invites (person_id, email, invited_by, created_at) VALUES (?, ?, ?, ?)").run(personId, email, userId, now());
  return who;
}

/** Withdraws an offer you made. */
export function cancelKeptOffer(db: DB, userId: string, personId: string) {
  keptPerson(db, userId, personId);
  db.prepare("DELETE FROM kept_invites WHERE person_id = ?").run(personId);
}

function offeredTo(db: DB, userId: string, personId: string) {
  const row = db
    .prepare("SELECT k.invited_by FROM kept_invites k JOIN users u ON u.email = k.email WHERE k.person_id = ? AND u.id = ? AND u.kept = 0")
    .get(personId, userId) as { invited_by: string } | undefined;
  if (!row) throw new HttpError(404, "That list isn't offered to you anymore.");
  return row;
}

/** Says no thanks. The list stays with whoever looks after it. */
export function declineKept(db: DB, userId: string, personId: string) {
  offeredTo(db, userId, personId);
  db.prepare("DELETE FROM kept_invites WHERE person_id = ?").run(personId);
}

/**
 * Takes over a list that was kept for you. Everything on it becomes yours, as if you'd made it: a list still in
 * use is folded into yours. Those who looked after it stay on as people it's shared
 * with, so they keep seeing it and keep their gifts, but they stop seeing what's been bought for you. What they
 * saved as ideas stays theirs alone. Returns the lists that are now yours.
 */
export function acceptKept(db: DB, userId: string, personId: string) {
  offeredTo(db, userId, personId);
  return tx(db, () => {
    // Their own list, so there's one to fold into even for someone who hasn't opened the app yet.
    if (db.prepare("SELECT name FROM users WHERE id = ?").get(userId)) ensureList(db, userId);
    const keepers = (db.prepare("SELECT keeper_id FROM keepers WHERE person_id = ?").all(personId) as { keeper_id: string }[]).map((r) => r.keeper_id);
    const mine = currentList(db, userId);
    const moved: string[] = [];
    for (const k of db.prepare("SELECT id, archived FROM lists WHERE owner_id = ? ORDER BY created_at, rowid").all(personId) as { id: string; archived: number }[]) {
      const t = k.archived || !mine ? undefined : { id: mine };
      if (!t) {
        db.prepare("UPDATE lists SET owner_id = ? WHERE id = ?").run(userId, k.id);
        moved.push(k.id);
        continue;
      }
      const room = (db.prepare("SELECT COALESCE(MAX(position) + 1, 0) AS n FROM items WHERE list_id = ?").get(t.id) as { n: number }).n;
      db.prepare("UPDATE items SET list_id = ?, position = position + ? WHERE list_id = ?").run(t.id, room, k.id);
      for (const table of ["claims", "ideas", "comments", "occasions", "item_news", "item_listed"]) db.prepare(`UPDATE ${table} SET list_id = ? WHERE list_id = ?`).run(t.id, k.id);
      // A gift for several people, one of whom was this list: deleting the list below would drop them from it. A gift
      // that was already for both lists, or that was just moved onto t, keeps the one place.
      db.prepare("UPDATE OR IGNORE claim_also SET list_id = ? WHERE list_id = ?").run(t.id, k.id);
      db.prepare("DELETE FROM claim_also WHERE list_id = ? AND claim_id IN (SELECT id FROM claims WHERE list_id = ?)").run(t.id, t.id);
      db.prepare("INSERT OR IGNORE INTO list_viewers (list_id, user_id, added_at) SELECT ?, user_id, added_at FROM list_viewers WHERE list_id = ?").run(t.id, k.id);
      db.prepare("INSERT OR IGNORE INTO list_reads (list_id, user_id, seen_at) SELECT ?, user_id, seen_at FROM list_reads WHERE list_id = ?").run(t.id, k.id);
      db.prepare("INSERT OR IGNORE INTO buying_status (list_id, user_id, watching_since, done_at, done_until) SELECT ?, user_id, watching_since, done_at, done_until FROM buying_status WHERE list_id = ?").run(t.id, k.id);
      db.prepare("DELETE FROM lists WHERE id = ?").run(k.id);
      moved.push(t.id);
    }
    // Whoever looked after it is now someone it's shared with, on every list. Nobody shares or reads their own list.
    for (const id of moved) for (const keeper of keepers) if (keeper !== userId) db.prepare("INSERT OR IGNORE INTO list_viewers (list_id, user_id, added_at) VALUES (?, ?, ?)").run(id, keeper, now());
    for (const table of ["list_viewers", "list_reads", "buying_status"]) {
      db.prepare(`DELETE FROM ${table} WHERE user_id = ? AND list_id IN (SELECT id FROM lists WHERE owner_id = ?)`).run(userId, userId);
    }
    // Ideas and budgets people kept about them carry on, and stay private to whoever made them.
    db.prepare("UPDATE saved_ideas SET for_user_id = ? WHERE for_user_id = ?").run(userId, personId);
    db.prepare("UPDATE OR IGNORE budgets SET for_user_id = ? WHERE for_user_id = ?").run(userId, personId);
    db.prepare("DELETE FROM budgets WHERE user_id = for_user_id").run();
    // Their dates, where they haven't said their own.
    db.prepare(
      "UPDATE users SET birthday = k.birthday, christmas = MIN(users.christmas, k.christmas) FROM (SELECT birthday, christmas FROM users WHERE id = ?) AS k WHERE users.id = ? AND users.birthday = ''",
    ).run(personId, userId);
    // Sizes and likes filled in for them, where they haven't said anything themselves.
    const cols = ABOUT_FIELDS.map((f) => `about_${f.key}`);
    const theirs = db.prepare(`SELECT ${cols.join(", ")} FROM users WHERE id = ?`).get(personId) as Record<string, string>;
    for (const c of cols) if (theirs[c]) db.prepare(`UPDATE users SET ${c} = ? WHERE id = ? AND ${c} = ''`).run(theirs[c], userId);
    movePlans(db, personId, userId);
    db.prepare("UPDATE users SET invited_by = NULL WHERE invited_by = ?").run(personId);
    db.prepare("DELETE FROM users WHERE id = ?").run(personId);
    return moved;
  });
}

/** Takes someone whose list you look after off Wishy: everything of theirs goes, as when anyone deletes their account. */
export function removeKept(db: DB, userId: string, personId: string, today: string) {
  const who = keptPerson(db, userId, personId);
  return { name: who.name, told: deleteAccount(db, personId, today) };
}
