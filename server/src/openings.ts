import { type DB, tx } from "./db.ts";
import { HttpError } from "./errors.ts";
import { addOffList, claimRow, currentList, isGiver, text } from "./actions.ts";
import { cardFromGift, cleanLink, needKey as keyFor } from "./cards.ts";
import { seal, unseal } from "./codes.ts";
import { type Email, type Mailer, openingEmail, openingReminderEmail, sendOrLog, sentBy } from "./mail.ts";
import { addDays, pickFor } from "./occasions.ts";
import { type PushSender, notify } from "./push.ts";
import { getList, giversOf, openingOf, person, revealed, signsIn, todayIn } from "./views.ts";
import { AMOUNT_MAX, CODE_MAX, INSIDE_NOTE_MAX, type Inside, OPENING_KINDS, REMIND_AFTER, WHAT_MAX, amountCents, cleanAmount, insideTitle } from "../../shared/openings.ts";
import { USES_MAX } from "../../shared/cards.ts";

// Something to open: a gift card's code, a link or a note that its giver wraps, and its person opens in Wishy on the
// day. It belongs to an ordinary gift (a claim), so budgets, Shopping and "already taken" work as for any other. Two
// things are different. Its person sees it on the day itself (claims.reveal_on), not the day after, because this is
// the present. And what's inside goes to nobody but them:
//
// - It's encrypted before it's saved (codes.ts), and only the functions here take the key. Nothing in views.ts can
//   read it, so no list, no Shopping, no email and none of the MCP's tools can carry it.
// - `openIt` gives it to the person it was wrapped for, from its day on. `insideFor` gives it back to whoever wrapped
//   it, to change, until it's opened. Not to anyone splitting the gift with them.
// - Until its day, the person it's for is answered exactly as if there were no gift, and until they open it they're
//   told only who it's from.
//
// server/test/openings.test.ts checks all of it.

type Key = Buffer | null | undefined;
const needKey = (key: Key) => keyFor(key, "wrap or open anything");

const GONE = "That gift isn't there anymore.";

/** What someone typed to go inside, checked. */
function cleanInside(body: Record<string, unknown>): Inside {
  const kind = OPENING_KINDS.find((k) => k === body.kind);
  if (!kind) throw new HttpError(400, "Something went wrong. Close this and try again.");
  return {
    kind,
    what: text(body.what, kind === "card" ? "The store" : kind === "link" ? "What it is" : "What you're giving", WHAT_MAX, true),
    amount: kind === "card" ? cleanAmount(text(body.amount, "The amount", AMOUNT_MAX)) : "",
    code: kind === "card" ? text(body.code, "The code", CODE_MAX, true) : "",
    link: kind === "note" ? "" : cleanLink(body.link, kind === "link"),
    ...(kind === "card" ? {} : usesOf(body.uses)),
    note: text(body.note, "The note", INSIDE_NOTE_MAX),
  };
}

/** How many times it can be used. Nothing for once, which is what most are. */
function usesOf(v: unknown): { uses?: number } {
  if (v == null || v === "" || v === 1) return {};
  if (typeof v !== "number" || !Number.isInteger(v) || v < 1 || v > USES_MAX) throw new HttpError(400, `Say how many times it can be used, up to ${USES_MAX}.`);
  return { uses: v };
}

function read(db: DB, key: Key, claimId: string): Inside | null {
  const { inside } = db.prepare("SELECT inside FROM openings WHERE claim_id = ?").get(claimId) as { inside: string };
  const json = unseal(needKey(key), claimId, inside);
  return json == null ? null : (JSON.parse(json) as Inside);
}

/** Who something can be wrapped for: one person, who signs in. */
function checkRecipient(db: DB, personId: string) {
  if (!signsIn(db, personId)) throw new HttpError(400, `${person(db, personId).name} doesn't use Wishy themselves, so they couldn't open it here.`);
}

/** A new gift that's something to open, not on the list. Answers its claim id. */
export function wrapNew(db: DB, key: Key, userId: string, listId: string, body: Record<string, unknown>, today: string): string {
  const sealWith = needKey(key);
  const inside = cleanInside(body);
  return tx(db, () => {
    const gift = { title: insideTitle(inside), priceCents: amountCents(inside.amount), private: body.private, occasion: body.occasion, on: body.on };
    const id = addOffList(db, userId, listId, gift, today, "bought", "theDay");
    const to = getList(db, listId)!.owner_id;
    checkRecipient(db, to);
    db.prepare("UPDATE claims SET stage = 'wrapped' WHERE id = ?").run(id);
    db.prepare("INSERT INTO openings (claim_id, to_id, by_id, inside) VALUES (?, ?, ?, ?)").run(id, to, userId, seal(sealWith, id, JSON.stringify(inside)));
    return id;
  });
}

/** Puts something to open in a gift you're giving, or changes what you put in it. */
export function wrapGift(db: DB, key: Key, userId: string, claimId: string, body: Record<string, unknown>, today: string) {
  const sealWith = needKey(key);
  const inside = cleanInside(body);
  tx(db, () => {
    const c = claimRow(db, claimId);
    if (!isGiver(db, claimId, userId)) throw new HttpError(403, "This isn't one of your gifts.");
    const had = openingOf(db, claimId);
    const seen = revealed(c.reveal_on, today);
    const sealed = seal(sealWith, claimId, JSON.stringify(inside));
    if (had) {
      if (had.by_id !== userId) throw new HttpError(403, "Only the person who wrapped this can change what's inside.");
      if (had.opened_on) throw new HttpError(400, `${person(db, had.to_id).name} already opened this, so what's inside can't change.`);
      const before = read(db, key, claimId);
      db.prepare("UPDATE openings SET inside = ? WHERE claim_id = ?").run(sealed, claimId);
      // The gift's name and price came from what was inside. They follow it, unless they've been changed since.
      if (before) {
        db.prepare("UPDATE claims SET title = ? WHERE id = ? AND item_id IS NULL AND title = ?").run(insideTitle(inside), claimId, insideTitle(before));
        db.prepare("UPDATE claims SET price_cents = ? WHERE id = ? AND item_id IS NULL AND price_cents IS ?").run(amountCents(inside.amount), claimId, amountCents(before.amount));
      }
    } else {
      if (seen) throw new HttpError(400, "They can already see this gift, so nothing can be added to it.");
      if (c.also.length) throw new HttpError(400, "This gift is for more than one person. Something to open can only be for one.");
      const to = getList(db, c.list_id)!.owner_id;
      checkRecipient(db, to);
      db.prepare("INSERT INTO openings (claim_id, to_id, by_id, inside) VALUES (?, ?, ?, ?)").run(claimId, to, userId, sealed);
      db.prepare("UPDATE claims SET status = 'bought', stage = 'wrapped' WHERE id = ?").run(claimId);
    }
    if (body.occasion !== undefined && !seen) {
      const pick = pickFor(db, getList(db, c.list_id)!.owner_id, c.list_id, body, today, "theDay");
      db.prepare("UPDATE claims SET for_name = ?, reveal_on = ? WHERE id = ?").run(pick.forName, pick.revealOn, claimId);
    } else if (!had) {
      // Taken before it was something to open, so it was going to show the day after its occasion.
      const { for_name } = db.prepare("SELECT for_name FROM claims WHERE id = ?").get(claimId) as { for_name: string };
      if (for_name && c.reveal_on) db.prepare("UPDATE claims SET reveal_on = ? WHERE id = ?").run(addDays(c.reveal_on, -1), claimId);
    }
  });
}

/** What's inside a gift you wrapped, to change it. Nobody else's, and not once it's been opened. */
export function insideFor(db: DB, key: Key, userId: string, claimId: string): Inside | null {
  const o = openingOf(db, claimId);
  if (!o || o.by_id !== userId || !isGiver(db, claimId, userId)) throw new HttpError(404, GONE);
  if (o.opened_on) throw new HttpError(400, `${person(db, o.to_id).name} already opened this, so what's inside can't change.`);
  return read(db, key, claimId);
}

export interface Opened {
  inside: Inside;
  /** True the first time, when whoever wrapped it is told. */
  first: boolean;
  byId: string | null;
}

/**
 * Opens a gift, for the person it was wrapped for, from its day on. It can be opened again whenever they need the
 * code. Anyone else, and any time before that, gets the answer for a gift that doesn't exist.
 */
export function openIt(db: DB, key: Key, userId: string, claimId: string, today: string): Opened {
  const o = openingOf(db, claimId);
  if (!o || o.to_id !== userId || !revealed(o.reveal_on, today)) throw new HttpError(404, GONE);
  const inside = read(db, key, claimId);
  if (!inside) {
    const from = giversOf(db, claimId)[0]?.name;
    throw new HttpError(502, `Wishy can't read what's inside this one. ${from ? `Ask ${from}` : "Ask whoever gave it to you"} to send it to you another way.`);
  }
  if (!o.opened_on)
    tx(db, () => {
      db.prepare("UPDATE openings SET opened_on = ? WHERE claim_id = ?").run(today, claimId);
      keep(db, key, claimId, userId, inside);
    });
  return { inside, first: !o.opened_on, byId: o.by_id };
}

/** Puts what someone opened with their gift cards and vouchers (cards.ts), once. It stays theirs there whatever happens to the gift. */
function keep(db: DB, key: Key, claimId: string, toId: string, inside: Inside) {
  cardFromGift(db, key, toId, inside, giversOf(db, claimId).map((p) => p.name).join(" and "));
  db.prepare("UPDATE openings SET kept = 1 WHERE claim_id = ?").run(claimId);
}

/** The same for what was opened before there was anywhere to keep it. Run when the server starts, since a migration doesn't have the key. */
export function keepOpened(db: DB, key: Key) {
  if (!key) return;
  const rows = db.prepare("SELECT claim_id, to_id FROM openings WHERE opened_on IS NOT NULL AND kept = 0").all() as { claim_id: string; to_id: string }[];
  for (const r of rows) {
    const inside = read(db, key, r.claim_id);
    if (inside) tx(db, () => keep(db, key, r.claim_id, r.to_id, inside));
  }
}

// ===== telling people =====

export interface Telling {
  webUrl: string;
  tz: string;
}

/** Where a gift to open is: its person's list. */
const linkFor = (db: DB, webUrl: string, toId: string) => `${webUrl}#/list/${currentList(db, toId) ?? ""}`;
const emailOf = (db: DB, id: string) => (db.prepare("SELECT email FROM users WHERE id = ?").get(id) as { email: string }).email;

/**
 * The gifts whose day has come and whose person hasn't been told, from 9 in the morning like the reminders. One
 * email for everything that arrived together, saying only who it's from. Each is told about once.
 */
export function newlyArrived(db: DB, config: Telling, now: Date): { userId: string; email: Email; from: string[]; url: string }[] {
  if (Number(new Intl.DateTimeFormat("en-US", { timeZone: config.tz, hour: "numeric", hourCycle: "h23" }).format(now)) < 9) return [];
  const rows = db
    .prepare("SELECT o.claim_id, o.to_id FROM openings o JOIN claims c ON c.id = o.claim_id WHERE o.told_at IS NULL AND o.opened_on IS NULL AND c.reveal_on <= ? ORDER BY c.created_at, c.rowid")
    .all(todayIn(config.tz, now)) as { claim_id: string; to_id: string }[];
  const byPerson = new Map<string, string[]>();
  for (const r of rows) {
    db.prepare("UPDATE openings SET told_at = ? WHERE claim_id = ?").run(now.toISOString(), r.claim_id);
    byPerson.set(r.to_id, [...(byPerson.get(r.to_id) ?? []), ...giversOf(db, r.claim_id).map((p) => p.name)]);
  }
  return [...byPerson].map(([userId, names]) => {
    const from = [...new Set(names)];
    const url = linkFor(db, config.webUrl, userId);
    return { userId, from, url, email: openingEmail(emailOf(db, userId), from, url) };
  });
}

/** Emails and notifies the people `newlyArrived` finds. */
export function tellNewlyArrived(db: DB, mailer: Mailer, push: PushSender, config: Telling, now: Date) {
  for (const a of newlyArrived(db, config, now)) {
    void sendOrLog(mailer, a.email);
    void notify(db, push, a.userId, { title: "Something to open", body: `${sentBy(a.from)} sent you something to open.`, url: a.url });
  }
}

/** Whoever wrapped a gift can remind its person to open it, a week after its day and a week after the last reminder. */
export async function remindToOpen(db: DB, mailer: Mailer, push: PushSender, config: Telling, userId: string, claimId: string, today: string) {
  const o = openingOf(db, claimId);
  if (!o || o.by_id !== userId || !isGiver(db, claimId, userId)) throw new HttpError(404, GONE);
  const name = person(db, o.to_id).name;
  if (o.opened_on) throw new HttpError(400, `${name} already opened it.`);
  if (!canRemind(o, today)) throw new HttpError(400, `You can remind ${name} a week after the day, and once a week after that.`);
  const from = person(db, userId).name;
  const url = linkFor(db, config.webUrl, o.to_id);
  if (!(await sendOrLog(mailer, openingReminderEmail(emailOf(db, o.to_id), from, url)))) throw new HttpError(502, "Couldn't send the email. Try again in a minute.");
  db.prepare("UPDATE openings SET reminded_on = ? WHERE claim_id = ?").run(today, claimId);
  await notify(db, push, o.to_id, { title: "Something to open", body: `You still have something to open from ${from}.`, url });
}

const canRemind = (o: { reveal_on: string | null; reminded_on: string | null }, today: string) => o.reveal_on != null && addDays(o.reminded_on ?? o.reveal_on, REMIND_AFTER) <= today;
