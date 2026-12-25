import { type DB, newId, tx } from "./db.ts";
import { HttpError } from "./errors.ts";
import { connected, sweepCards, text } from "./actions.ts";
import { seal, sealBytes, unseal, unsealBytes } from "./codes.ts";
import { type Mailer, cardAddedEmail, sendOrLog } from "./mail.ts";
import { realDate } from "./occasions.ts";
import { needJpeg } from "./pictures.ts";
import { type PushSender, notify } from "./push.ts";
import { person } from "./views.ts";
import { type AddedCard, type Card, CARD_FROM_MAX, CARD_KINDS, CARD_NOTE_MAX, CARD_TITLE_MAX, type CardInside, type CardKind, type CardOpened, type CardsView, MONEY_MAX, PHOTOS_MAX, USES_MAX } from "../../shared/cards.ts";
import { CODE_MAX, type Inside, LINK_MAX, amountCents, insideTitle } from "../../shared/openings.ts";

// Gift cards and vouchers: what someone has been given to use later, how to use each one and what's left on it. One
// goes here by itself when its person opens it in Wishy (openings.ts), and anyone can add one they got another way, or
// add one straight to someone they gave it to.
//
// - Several people can have the same one (Mom and Dad's book of vouchers). They all see it, use it up and change it.
// - The code, the link and the note are encrypted like what's inside a gift to open, and only `insideOf` hands them
//   out: never a list of them, Home, an email, a notification or an MCP tool. Its photos are the same (`photoOf`), since
//   a photo of a card shows its code. That's why they aren't kept with the pictures on wishes (pictures.ts).
// - Whoever added one for someone else can correct what they put in it (`added_by`), until one of the people it's for
//   changes that themselves. From then on it's only theirs. They're never told how much of it has been used.
//
// server/test/cards.test.ts checks all of it.

type Key = Buffer | null | undefined;
/** The key that encrypts codes and links, or a refusal saying what can't be done without it. */
export const needKey = (key: Key, doing: string): Buffer => {
  if (!key) throw new HttpError(502, `Wishy can't ${doing} right now. Try again later.`);
  return key;
};

const GONE = "That isn't there anymore.";
const BAD = "Something went wrong. Close this and try again.";

/** Kept as it was pasted: taking anything out of a link that redeems a gift could stop it working. */
export function cleanLink(v: unknown, required = false): string {
  const s = text(v, "The link", LINK_MAX, required);
  if (!s) return "";
  const url = URL.canParse(s) ? new URL(s) : null;
  if (url?.protocol !== "https:" && url?.protocol !== "http:") throw new HttpError(400, "That isn't a link. It should start with https://");
  return s;
}

interface CardRow {
  id: string;
  title: string;
  kind: CardKind;
  remaining: number;
  use_by: string | null;
  from_name: string;
  inside: string;
  added_by: string | null;
  used_up_on: string | null;
}

const rowId = (id: string) => `card:${id}`;
const sealed = (key: Key, id: string, inside: CardInside) => seal(needKey(key, "save this"), rowId(id), JSON.stringify(inside));
const peopleOn = (db: DB, id: string) => (db.prepare("SELECT user_id FROM card_people WHERE card_id = ? ORDER BY rowid").all(id) as { user_id: string }[]).map((r) => r.user_id);

/** The one asked for, if this person has it (`has`) or added it for someone and can still correct it. */
function cardFor(db: DB, id: string, userId: string): CardRow & { has: boolean } {
  const c = db.prepare("SELECT * FROM cards WHERE id = ?").get(id) as unknown as CardRow | undefined;
  const has = !!c && peopleOn(db, id).includes(userId);
  if (!c || (!has && c.added_by !== userId)) throw new HttpError(404, GONE);
  return { ...c, has };
}
/** The same, for what only the people who have it can do. */
function ownCard(db: DB, id: string, userId: string): CardRow {
  const c = cardFor(db, id, userId);
  if (!c.has) throw new HttpError(403, "Only the people it's for can do that.");
  return c;
}

const kindOf = (v: unknown): CardKind => {
  const kind = CARD_KINDS.find((k) => k === v);
  if (!kind) throw new HttpError(400, BAD);
  return kind;
};
/** What's left, checked. A new one has something left on it. */
function leftOf(kind: CardKind, v: unknown, least: 0 | 1): number {
  if (kind === "once") return v === 0 ? 0 : 1;
  const max = kind === "money" ? MONEY_MAX : USES_MAX;
  if (typeof v !== "number" || !Number.isInteger(v) || v < least || v > max) throw new HttpError(400, kind === "money" ? "Say how much is left on it, up to $100,000." : `Say how many are left, up to ${USES_MAX}.`);
  return v;
}
function useByOf(v: unknown): string | null {
  if (v == null || v === "") return null;
  if (typeof v !== "string" || !realDate(v)) throw new HttpError(400, "Pick the date again.");
  return v;
}
function insideFrom(v: unknown): CardInside {
  const b = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  return { code: text(b.code, "The code", CODE_MAX), link: cleanLink(b.link), note: text(b.note, "How to use it", CARD_NOTE_MAX) };
}

// ===== photos =====

const photoRow = (id: string) => `cardphoto:${id}`;
const photosOn = (db: DB, cardId: string) => (db.prepare("SELECT id FROM card_photos WHERE card_id = ? ORDER BY created_at, rowid").all(cardId) as { id: string }[]).map((r) => r.id);

/** Keeps a photo someone just took. It's only theirs, and on nothing, until the form they added it in is saved. */
export function addPhoto(db: DB, key: Key, userId: string, bytes: Uint8Array, now: Date): string {
  needJpeg(bytes);
  const id = newId();
  db.prepare("INSERT INTO card_photos (id, added_by, data, created_at) VALUES (?, ?, ?, ?)").run(id, userId, sealBytes(needKey(key, "save this"), photoRow(id), bytes), now.toISOString());
  return id;
}

/** Takes off and puts on the photos a form says to, by id, so one someone else added meanwhile stays. Answers whether anything changed. */
function changePhotos(db: DB, userId: string, cardId: string, add: unknown, drop: unknown): boolean {
  const ids = (v: unknown) => (Array.isArray(v) ? [...new Set(v.map(String))] : []);
  let changes = 0;
  for (const id of ids(drop)) changes += Number(db.prepare("DELETE FROM card_photos WHERE id = ? AND card_id = ?").run(id, cardId).changes);
  const has = photosOn(db, cardId);
  // One that's on it already is from a save whose answer didn't get back.
  for (const id of ids(add).filter((p) => !has.includes(p))) {
    const put = db.prepare("UPDATE card_photos SET card_id = ? WHERE id = ? AND card_id IS NULL AND added_by = ?").run(cardId, id, userId);
    if (!put.changes) throw new HttpError(400, "One of the photos didn't save. Remove it and add it again.");
    changes++;
  }
  if (photosOn(db, cardId).length > PHOTOS_MAX) throw new HttpError(400, `It can have up to ${PHOTOS_MAX} photos. Remove one first.`);
  return changes > 0;
}

/** One photo's bytes, for whoever `insideOf` answers. */
export function photoOf(db: DB, key: Key, userId: string, cardId: string, id: string): Uint8Array {
  cardFor(db, cardId, userId);
  const row = db.prepare("SELECT data FROM card_photos WHERE id = ? AND card_id = ?").get(id, cardId) as { data: Uint8Array } | undefined;
  if (!row) throw new HttpError(404, "That photo isn't there anymore.");
  const bytes = unsealBytes(needKey(key, "show this"), photoRow(id), row.data);
  if (!bytes) throw new HttpError(502, "Wishy can't read this photo.");
  return new Uint8Array(bytes);
}

/** Deletes photos on no card once they're a day old: the form they were added in was closed without saving. */
export const sweepCardPhotos = (db: DB, now: Date) => void db.prepare("DELETE FROM card_photos WHERE card_id IS NULL AND created_at < ?").run(new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString());

function insert(db: DB, key: Key, c: { title: string; kind: CardKind; left: number; useBy: string | null; from: string; inside: CardInside; addedBy: string | null; people: string[] }): string {
  const id = newId();
  db.prepare("INSERT INTO cards (id, title, kind, remaining, use_by, from_name, inside, added_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)").run(
    id,
    c.title,
    c.kind,
    c.left,
    c.useBy,
    c.from,
    sealed(key, id, c.inside),
    c.addedBy,
    new Date().toISOString(),
  );
  for (const u of c.people) db.prepare("INSERT INTO card_people (card_id, user_id) VALUES (?, ?)").run(id, u);
  return id;
}

/** Everything this person has, and what they added for others. Nothing here says how to use one. */
export function cardsOf(db: DB, userId: string): CardsView {
  const mine = db.prepare("SELECT c.* FROM cards c JOIN card_people p ON p.card_id = c.id WHERE p.user_id = ? ORDER BY c.created_at DESC, c.rowid DESC").all(userId) as unknown as CardRow[];
  const added = db
    .prepare("SELECT c.* FROM cards c WHERE c.added_by = ? AND NOT EXISTS (SELECT 1 FROM card_people p WHERE p.card_id = c.id AND p.user_id = ?) ORDER BY c.created_at DESC, c.rowid DESC")
    .all(userId, userId) as unknown as CardRow[];
  return {
    cards: mine.map((c): Card => ({
      id: c.id,
      title: c.title,
      kind: c.kind,
      left: c.remaining,
      useBy: c.use_by,
      from: c.from_name,
      usedUpOn: c.used_up_on,
      others: peopleOn(db, c.id).filter((id) => id !== userId).map((id) => person(db, id)),
    })),
    added: added.map((c): AddedCard => ({ id: c.id, title: c.title, useBy: c.use_by, for: peopleOn(db, c.id).map((id) => person(db, id)) })),
  };
}

/** A new one, for yourself, for people you know on Wishy, or both. Answers the others who have it now, to tell them. */
export function addCard(db: DB, key: Key, userId: string, body: Record<string, unknown>): { title: string; told: string[] } {
  const wanted = Array.isArray(body.forIds) ? body.forIds.map(String) : [userId];
  const others = connected(db, userId, wanted.filter((id) => id !== userId), "here", true);
  const mine = wanted.includes(userId);
  if (!mine && !others.length) throw new HttpError(400, "Pick who it's for.");
  const title = text(body.title, "What it is", CARD_TITLE_MAX, true);
  const kind = kindOf(body.kind);
  const card = { title, kind, left: leftOf(kind, body.left, 1), useBy: useByOf(body.useBy), from: mine ? text(body.from, "Who it's from", CARD_FROM_MAX) : person(db, userId).name, inside: insideFrom(body.inside) };
  tx(db, () => {
    const id = insert(db, key, { ...card, addedBy: mine ? null : userId, people: [...(mine ? [userId] : []), ...others] });
    changePhotos(db, userId, id, body.addPhotos, undefined);
  });
  return { title, told: others };
}

/** Changes what's sent and leaves the rest, so what's left isn't put back to what it was when the form opened. Answers whoever has it now and didn't before. */
export function updateCard(db: DB, key: Key, userId: string, id: string, body: Record<string, unknown>, today: string): { title: string; told: string[] } {
  return tx(db, () => {
    const c = cardFor(db, id, userId);
    if (!c.has && ["kind", "left", "from", "addIds"].some((k) => body[k] !== undefined)) throw new HttpError(403, "Only the people it's for can change that.");
    const title = body.title === undefined ? c.title : text(body.title, "What it is", CARD_TITLE_MAX, true);
    const kind = body.kind === undefined ? c.kind : kindOf(body.kind);
    if (kind !== c.kind && kind !== "once" && body.left === undefined) throw new HttpError(400, BAD);
    const left = body.left === undefined && kind === c.kind ? c.remaining : leftOf(kind, body.left, 0);
    const useBy = body.useBy === undefined ? c.use_by : useByOf(body.useBy);
    const from = body.from === undefined ? c.from_name : text(body.from, "Who it's from", CARD_FROM_MAX);
    const inside = body.inside === undefined ? c.inside : sealed(key, id, insideFrom(body.inside));
    const photos = changePhotos(db, userId, id, body.addPhotos, body.dropPhotos);
    // Theirs from here on: whoever added it would otherwise read what they've written in it, or see their photos.
    const theirs = c.has && (title !== c.title || body.useBy !== undefined || body.inside !== undefined || photos);
    db.prepare("UPDATE cards SET title = ?, kind = ?, remaining = ?, use_by = ?, from_name = ?, inside = ?, added_by = ?, used_up_on = ? WHERE id = ?").run(title, kind, left, useBy, from, inside, theirs ? null : c.added_by, left ? null : (c.used_up_on ?? today), id);
    const before = peopleOn(db, id);
    const told = body.addIds === undefined ? [] : connected(db, userId, body.addIds, "here", true).filter((u) => !before.includes(u));
    for (const u of told) db.prepare("INSERT INTO card_people (card_id, user_id) VALUES (?, ?)").run(id, u);
    return { title, told };
  });
}

/** Takes some of it off, or puts it back (`amount` below 0) after a mistake. By how much, so two people using it at once both count. */
export function useCard(db: DB, userId: string, id: string, amount: unknown, today: string) {
  tx(db, () => {
    const c = ownCard(db, id, userId);
    const max = c.kind === "money" ? MONEY_MAX : c.kind === "uses" ? USES_MAX : 1;
    if (typeof amount !== "number" || !Number.isInteger(amount) || amount === 0) throw new HttpError(400, "Say how much you used.");
    const left = c.remaining - amount;
    if (left < 0) throw new HttpError(400, c.remaining === 0 ? "This is already used up." : c.kind === "money" ? `There's only $${(c.remaining / 100).toFixed(2)} left on it.` : `There's only ${c.remaining} left.`);
    if (left > max) throw new HttpError(400, BAD);
    db.prepare("UPDATE cards SET remaining = ?, used_up_on = ? WHERE id = ?").run(left, left ? null : today, id);
  });
}

/** How to use it, for the people who have it, and for whoever added it while they can still correct it. */
export function insideOf(db: DB, key: Key, userId: string, id: string): CardOpened {
  const c = cardFor(db, id, userId);
  const json = unseal(needKey(key, "show this"), rowId(id), c.inside);
  if (json == null) throw new HttpError(502, `Wishy can't read this one.${c.from_name ? ` Ask ${c.from_name} to send it to you another way.` : ""}`);
  return { inside: JSON.parse(json) as CardInside, photos: photosOn(db, id) };
}

/** Takes it off this person's own. Anyone else who has it keeps it, and with nobody left it's deleted. */
export function dropCard(db: DB, userId: string, id: string) {
  tx(db, () => {
    ownCard(db, id, userId);
    db.prepare("DELETE FROM card_people WHERE card_id = ? AND user_id = ?").run(id, userId);
    sweepCards(db);
  });
}

/** What someone just opened in Wishy (openings.ts), kept with their others from then on. */
export function cardFromGift(db: DB, key: Key, toId: string, inside: Inside, from: string) {
  const cents = inside.kind === "card" ? amountCents(inside.amount) : null;
  const uses = inside.uses ?? 1;
  insert(db, key, {
    // Dollars are what's left on it, so they aren't in its name as well.
    title: insideTitle(cents ? { ...inside, amount: "" } : inside),
    ...(cents ? { kind: "money", left: cents } : uses > 1 ? { kind: "uses", left: uses } : { kind: "once", left: 1 }),
    useBy: null,
    from: from.slice(0, CARD_FROM_MAX),
    inside: { code: inside.code, link: inside.link, note: inside.note },
    addedBy: null,
    people: [toId],
  });
}

/** Tells people that someone put one with theirs. Says what it is, and never how to use it. */
export function tellCardAdded(db: DB, mailer: Mailer, push: PushSender, webUrl: string, byId: string, { title, told }: { title: string; told: string[] }) {
  const by = person(db, byId).name;
  const url = `${webUrl}#/cards`;
  for (const id of told) {
    const { email } = db.prepare("SELECT email FROM users WHERE id = ?").get(id) as { email: string };
    void sendOrLog(mailer, cardAddedEmail(email, by, title, url));
    void notify(db, push, id, { title: "Gift cards and vouchers", body: `${by} added "${title}" to yours.`, url });
  }
}
