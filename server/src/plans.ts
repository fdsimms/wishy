import { createHash, randomBytes } from "node:crypto";
import { type DB, newId, tx } from "./db.ts";
import { HttpError } from "./errors.ts";
import { text } from "./actions.ts";
import { realDate } from "./occasions.ts";
import { PAPERS, isPaper, isRibbon } from "../../shared/papers.ts";
import { PLAN_MAX, STARTERS, type JoinAnswer, type PlanFace, type PlanInvite, type PlanPerson, type PlanSummary, type PlanView } from "../../shared/plans.ts";

// Plans: a potluck, a trip, a moving day. Everyone on one sees everything on it but each other's packing.
//
// THE RULE: someone can be on a plan with only its link and a name, so nothing here reads a list, an item, a claim or
// anything else about gifts, and nobody on a plan is sent an account's id or email. A person is known by their place on
// the plan (plan_people.id). server/test/plans.test.ts checks what a guest is sent.
//
// Every change checks permission here, not in the web app: `onPlan` finds who's asking, and `yours` who they can speak for.

/** Whoever is asking: a signed-in account, the key a browser got when it joined with a link, or both. */
export interface Visitor {
  userId?: string;
  key?: string;
}

const MAX = { people: 100, needs: 200, bringing: 400, own: 200, after: 100, plans: 200 };
const NOT_ON_IT = "This plan doesn't exist, or you're not on it. Ask whoever is organizing it for the link.";
const BAD_LINK = "This link doesn't work anymore. Ask whoever sent it to you for a new one.";
const BAD_REQUEST = "Something went wrong. Close this and try again.";

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const secret = (bytes: number) => randomBytes(bytes).toString("base64url");
/** A new key for a browser that joins without an account. */
export const newGuestKey = () => secret(32);

interface PlanRow {
  id: string;
  owner_id: string;
  title: string;
  starts_on: string;
  ends_on: string;
  details: string;
  link: string;
  too_much_last_time: string;
}
interface PersonRow {
  id: string;
  plan_id: string;
  user_id: string | null;
  name: string;
  paper: string;
  ribbon: string;
  added_by: string | null;
  food: string;
  /** Someone on Wishy whose list others look after. They never sign in. */
  kept: number;
  /** They joined with the link themselves, without an account. */
  joined: number;
}
interface NeedRow {
  id: string;
  title: string;
  note: string;
  qty: number;
  asks: number;
  added_by: string | null;
}
interface BringingRow {
  id: string;
  need_id: string | null;
  what: string;
  qty: number;
  by: string[];
}

// ===== reading =====

/** Everyone on a plan, in the order they came. Never their email or account beyond this file. */
const PEOPLE = `SELECT p.id, p.plan_id, p.user_id, COALESCE(u.name, u.suggested_name, NULLIF(p.name, ''), 'Someone') AS name,
    COALESCE(u.paper, p.paper) AS paper, COALESCE(u.ribbon, '') AS ribbon, p.added_by, p.food, COALESCE(u.kept, 0) AS kept,
    EXISTS (SELECT 1 FROM plan_keys k WHERE k.person_id = p.id) AS joined
  FROM plan_people p LEFT JOIN users u ON u.id = p.user_id`;
const peopleOn = (db: DB, planId: string) => db.prepare(`${PEOPLE} WHERE p.plan_id = ? ORDER BY p.created_at, p.rowid`).all(planId) as unknown as PersonRow[];

const needsOf = (db: DB, planId: string) => db.prepare("SELECT id, title, note, qty, asks, added_by FROM plan_needs WHERE plan_id = ? ORDER BY rowid").all(planId) as unknown as NeedRow[];
function bringingOf(db: DB, planId: string): BringingRow[] {
  const rows = db.prepare("SELECT id, need_id, what, qty FROM plan_bringing WHERE plan_id = ? ORDER BY rowid").all(planId) as unknown as BringingRow[];
  const by = db.prepare("SELECT g.bringing_id, g.person_id FROM plan_bringers g JOIN plan_bringing b ON b.id = g.bringing_id WHERE b.plan_id = ? ORDER BY g.rowid").all(planId) as { bringing_id: string; person_id: string }[];
  return rows.map((r) => ({ ...r, by: by.filter((g) => g.bringing_id === r.id).map((g) => g.person_id) }));
}
const leftOf = (need: NeedRow, bringing: BringingRow[]) => Math.max(0, need.qty - bringing.filter((b) => b.need_id === need.id).reduce((n, b) => n + b.qty, 0));
const stillNeeded = (db: DB, planId: string) => {
  const bringing = bringingOf(db, planId);
  return needsOf(db, planId).reduce((n, need) => n + leftOf(need, bringing), 0);
};

const face = (p: PersonRow): PlanFace => ({
  id: p.id,
  name: p.name,
  ...(isPaper(p.paper) ? { paper: p.paper } : {}),
  ...(isRibbon(p.ribbon) ? { ribbon: p.ribbon } : {}),
});
const isOver = (plan: PlanRow, today: string) => !!plan.starts_on && (plan.ends_on || plan.starts_on) < today;

/** Someone who's on the plan without having joined themselves, so somebody else speaks for them. */
const spokenFor = (p: PersonRow) => !p.joined && (!p.user_id || !!p.kept);

interface OnPlan {
  plan: PlanRow;
  me: PersonRow;
  organizer: boolean;
  /** Here through an account rather than a link: they can change anything on the list, not only what they added. */
  account: boolean;
  people: PersonRow[];
  /** Whether you can check off what this person has packed: you, or someone who can't themselves and is with you. */
  packs: (p: PersonRow) => boolean;
  /** Whether you can say what this person is bringing. The organizer can for anyone who hasn't joined themselves. */
  yours: (p: PersonRow) => boolean;
}

/** The plan and your place on it, or an error that says no more than that you aren't on it. */
function onPlan(db: DB, who: Visitor, planId: string): OnPlan {
  const plan = db.prepare("SELECT * FROM plans WHERE id = ?").get(planId) as PlanRow | undefined;
  const myId = plan && placeOf(db, who, planId);
  if (!plan || !myId) throw new HttpError(who.userId ? 404 : 401, NOT_ON_IT);
  const people = peopleOn(db, planId);
  const me = people.find((p) => p.id === myId)!;
  const account = !!who.userId && me.user_id === who.userId;
  const organizer = account && plan.owner_id === who.userId;
  const keeps = new Set(account ? (db.prepare("SELECT person_id FROM keepers WHERE keeper_id = ?").all(who.userId!) as { person_id: string }[]).map((r) => r.person_id) : []);
  const packs = (p: PersonRow) => p.id === me.id || (spokenFor(p) && (p.user_id ? keeps.has(p.user_id) : p.added_by === me.id));
  return { plan, me, organizer, account, people, packs, yours: (p) => packs(p) || (organizer && spokenFor(p)) };
}

/** Which place on the plan is this visitor's, if any. An account comes before a key left in the browser. */
function placeOf(db: DB, who: Visitor, planId: string): string | undefined {
  const mine = who.userId ? (db.prepare("SELECT id FROM plan_people WHERE plan_id = ? AND user_id = ?").get(planId, who.userId) as { id: string } | undefined) : undefined;
  return mine?.id ?? keyPlace(db, who, planId)?.id;
}
const keyPlace = (db: DB, who: Visitor, planId: string) =>
  who.key ? (db.prepare("SELECT p.id, p.name FROM plan_keys k JOIN plan_people p ON p.id = k.person_id WHERE k.key_hash = ? AND p.plan_id = ?").get(sha256(who.key), planId) as { id: string; name: string } | undefined) : undefined;

export function planView(db: DB, who: Visitor, planId: string, today: string): PlanView {
  const { plan, me, organizer, account, people, packs, yours } = onPlan(db, who, planId);
  const bringing = bringingOf(db, planId);
  const nameOf = (id: string | null) => people.find((p) => p.id === id)?.name ?? "Someone who left";
  const canChange = (addedBy: string | null) => account || addedBy === me.id;
  const packed = db.prepare("SELECT k.own_id, k.person_id FROM plan_packed k JOIN plan_own o ON o.id = k.own_id WHERE o.plan_id = ?").all(planId) as { own_id: string; person_id: string }[];
  const packFor = new Set(people.filter(packs).map((p) => p.id));
  const own = db.prepare("SELECT id, title, for_id, added_by FROM plan_own WHERE plan_id = ? ORDER BY rowid").all(planId) as { id: string; title: string; for_id: string | null; added_by: string | null }[];
  const after = db.prepare("SELECT id, kind, what, by_id FROM plan_after WHERE plan_id = ? ORDER BY rowid").all(planId) as { id: string; kind: "forgot" | "extra"; what: string; by_id: string | null }[];
  return {
    id: plan.id,
    title: plan.title,
    startsOn: plan.starts_on,
    endsOn: plan.ends_on,
    details: plan.details,
    over: isOver(plan, today),
    me: me.id,
    organizer,
    guest: !account,
    people: people.map(
      (p): PlanPerson => ({
        ...face(p),
        ...(p.user_id === plan.owner_id ? { organizer: true } : {}),
        ...(p.joined ? { byLink: true } : {}),
        ...(spokenFor(p) ? { added: true } : {}),
        ...(yours(p) ? { yours: true } : {}),
        ...(packs(p) ? { packs: true } : {}),
        ...(canRemove({ plan, me, organizer, yours }, p) ? { removable: true } : {}),
        ...(yours(p) && !p.user_id ? { renamable: true } : {}),
        food: p.food,
      }),
    ),
    needs: needsOf(db, planId).map((n) => ({ id: n.id, title: n.title, note: n.note, qty: n.qty, left: leftOf(n, bringing), asks: !!n.asks, canChange: canChange(n.added_by) })),
    bringing: bringing.map((b) => ({ id: b.id, needId: b.need_id, what: b.what, qty: b.qty, by: b.by })),
    // Something for one person, and what anyone has packed, is only for whoever packs for them.
    own: own
      .filter((o) => !o.for_id || packFor.has(o.for_id))
      .map((o) => ({ id: o.id, title: o.title, forId: o.for_id, packed: packed.filter((k) => k.own_id === o.id && packFor.has(k.person_id)).map((k) => k.person_id), canChange: !!o.for_id || canChange(o.added_by) })),
    after: after.map((a) => ({ id: a.id, kind: a.kind, what: a.what, by: a.by_id === me.id ? "you" : nameOf(a.by_id), canRemove: canChange(a.by_id) })),
    tooMuchLastTime: JSON.parse(plan.too_much_last_time) as string[],
    link: plan.link || null,
    canAdd: account
      ? (
          db
            .prepare(`SELECT u.id, COALESCE(u.name, u.suggested_name, 'Someone') AS name, u.paper, u.ribbon FROM keepers k JOIN users u ON u.id = k.person_id WHERE k.keeper_id = ? AND u.id NOT IN (SELECT user_id FROM plan_people WHERE plan_id = ? AND user_id IS NOT NULL) ORDER BY name`)
            .all(who.userId!, planId) as unknown as PersonRow[]
        ).map(face)
      : [],
  };
}

/** The plans someone with an account is on: what's coming up first, then the ones with no day, then the past ones, newest first. */
export function plansOf(db: DB, userId: string, today: string): PlanSummary[] {
  const rows = db.prepare("SELECT p.*, me.id AS my_id FROM plans p JOIN plan_people me ON me.plan_id = p.id WHERE me.user_id = ? ORDER BY p.created_at DESC, p.rowid DESC").all(userId) as unknown as (PlanRow & { my_id: string })[];
  const out = rows.map((plan): PlanSummary => {
    const needs = needsOf(db, plan.id);
    const bringing = bringingOf(db, plan.id);
    const count = (sql: string, ...args: string[]) => (db.prepare(sql).get(plan.id, ...args) as { n: number }).n;
    return {
      id: plan.id,
      title: plan.title,
      startsOn: plan.starts_on,
      endsOn: plan.ends_on,
      over: isOver(plan, today),
      people: peopleOn(db, plan.id).map(face),
      stillNeeded: needs.reduce((n, need) => n + leftOf(need, bringing), 0),
      bringing: bringing.filter((b) => b.by.includes(plan.my_id)).map((b) => b.what || needs.find((n) => n.id === b.need_id)?.title || "Something"),
      copies: {
        needs: needs.length,
        own: count("SELECT COUNT(*) AS n FROM plan_own WHERE plan_id = ? AND (for_id IS NULL OR for_id = ?)", plan.my_id),
        forgot: count("SELECT COUNT(*) AS n FROM plan_after WHERE plan_id = ? AND kind = 'forgot'"),
      },
    };
  });
  const rank = (p: PlanSummary) => (p.over ? 2 : p.startsOn ? 0 : 1);
  return out.sort((a, b) => rank(a) - rank(b) || (a.over ? b.startsOn.localeCompare(a.startsOn) : a.startsOn.localeCompare(b.startsOn)));
}

// ===== starting and changing a plan =====

/** The day or days a plan is on. Both can be blank, and a last day that isn't after the first is one day. */
function days(body: Record<string, unknown>): { startsOn: string; endsOn: string } {
  const read = (v: unknown) => {
    if (v == null || v === "") return "";
    const d = typeof v === "string" ? realDate(v) : null;
    if (!d) throw new HttpError(400, "Pick the date from the calendar.");
    return d;
  };
  const startsOn = read(body.startsOn);
  const endsOn = read(body.endsOn);
  if (endsOn && !startsOn) throw new HttpError(400, "Pick the first day too.");
  if (endsOn && endsOn < startsOn) throw new HttpError(400, "The last day is before the first day. Change one of them.");
  return { startsOn, endsOn: endsOn === startsOn ? "" : endsOn };
}

const same = (a: string, b: string) => a.trim().replace(/\s+/g, " ").toLowerCase() === b.trim().replace(/\s+/g, " ").toLowerCase();

function insertPerson(db: DB, planId: string, at: string, p: { userId?: string; name?: string; paper?: string; addedBy?: string; food?: string }): string {
  const { n } = db.prepare("SELECT COUNT(*) AS n FROM plan_people WHERE plan_id = ?").get(planId) as { n: number };
  if (n >= MAX.people) throw new HttpError(400, `A plan can have up to ${MAX.people} people, and this one is full.`);
  const id = newId();
  // Someone with an account has their own paper. Anyone else gets one the fewest people on this plan have.
  let paper = "";
  if (!p.userId) {
    const used = peopleOn(db, planId).map((o) => o.paper);
    const times = (x: string) => used.filter((u) => u === x).length;
    paper = p.paper ?? [...PAPERS].sort((a, b) => times(a.id) - times(b.id))[0].id;
  }
  db.prepare("INSERT INTO plan_people (id, plan_id, user_id, name, paper, added_by, food, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(id, planId, p.userId ?? null, p.userId ? "" : (p.name ?? ""), paper, p.addedBy ?? null, p.food ?? "", at);
  return id;
}
const insertNeed = (db: DB, planId: string, at: string, addedBy: string, n: { title: string; note?: string; qty?: number; asks?: boolean }) =>
  db.prepare("INSERT INTO plan_needs (id, plan_id, title, note, qty, asks, added_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(newId(), planId, n.title, n.note ?? "", n.qty ?? 1, n.asks ? 1 : 0, addedBy, at);
const insertOwn = (db: DB, planId: string, at: string, addedBy: string, title: string, forId: string | null = null) =>
  db.prepare("INSERT INTO plan_own (id, plan_id, for_id, title, added_by, created_at) VALUES (?, ?, ?, ?, ?, ?)").run(newId(), planId, forId, title, addedBy, at);

/**
 * Starts a plan with nothing on it, a starter list (`starter`), or the same as an earlier one (`again`): what that one
 * needed and what everyone packed, what people said was forgotten, and whoever you look after with their own packing.
 * Not what anyone brought, and not who came: they join again with the new link.
 */
export function startPlan(db: DB, userId: string, body: Record<string, unknown>, at: string): string {
  const title = text(body.title, "The plan's name", PLAN_MAX.title, true);
  const { startsOn, endsOn } = days(body);
  const details = text(body.details, "The details", PLAN_MAX.details);
  const starter = body.starter ? STARTERS.find((s) => s.id === body.starter) : undefined;
  if (body.starter && !starter) throw new HttpError(400, BAD_REQUEST);
  return tx(db, () => {
    const { n } = db.prepare("SELECT COUNT(*) AS n FROM plans WHERE owner_id = ?").get(userId) as { n: number };
    if (n >= MAX.plans) throw new HttpError(400, "You have a lot of plans already. Delete an old one, then start this one.");
    const last = body.again ? onPlan(db, { userId }, String(body.again)) : undefined;
    const id = newId();
    db.prepare("INSERT INTO plans (id, owner_id, title, starts_on, ends_on, details, link, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(id, userId, title, startsOn, endsOn, details, secret(18), at);
    const me = insertPerson(db, id, at, { userId, food: last?.me.food });
    if (starter) {
      for (const n of starter.needs) insertNeed(db, id, at, me, n);
      for (const o of starter.own) insertOwn(db, id, at, me, o);
    }
    if (last) copyInto(db, id, me, last, at);
    return id;
  });
}

function copyInto(db: DB, planId: string, me: string, last: OnPlan, at: string) {
  const needs = needsOf(db, last.plan.id);
  for (const n of needs) insertNeed(db, planId, at, me, { ...n, asks: !!n.asks });
  const after = db.prepare("SELECT kind, what FROM plan_after WHERE plan_id = ? ORDER BY rowid").all(last.plan.id) as { kind: string; what: string }[];
  const have = needs.map((n) => n.title);
  for (const { what } of after.filter((a) => a.kind === "forgot")) {
    if (have.some((h) => same(h, what))) continue;
    have.push(what);
    insertNeed(db, planId, at, me, { title: what, note: "Forgotten last time" });
  }
  db.prepare("UPDATE plans SET too_much_last_time = ? WHERE id = ?").run(JSON.stringify(after.filter((a) => a.kind === "extra").map((a) => a.what)), planId);
  // Whoever you packed for is coming with you again.
  const places = new Map([[last.me.id, me]]);
  for (const p of last.people) {
    if (p.id === last.me.id || !last.packs(p)) continue;
    places.set(p.id, insertPerson(db, planId, at, p.user_id ? { userId: p.user_id, addedBy: me, food: p.food } : { name: p.name, paper: p.paper, addedBy: me, food: p.food }));
  }
  const own = db.prepare("SELECT title, for_id FROM plan_own WHERE plan_id = ? ORDER BY rowid").all(last.plan.id) as { title: string; for_id: string | null }[];
  for (const o of own) {
    const forId = o.for_id && places.get(o.for_id);
    if (!o.for_id || forId) insertOwn(db, planId, at, me, o.title, forId || null);
  }
}

function organized(db: DB, who: Visitor, planId: string): OnPlan {
  const on = onPlan(db, who, planId);
  if (!on.organizer) throw new HttpError(403, "Only whoever is organizing the plan can change that.");
  return on;
}

export function updatePlan(db: DB, who: Visitor, planId: string, body: Record<string, unknown>) {
  organized(db, who, planId);
  const title = text(body.title, "The plan's name", PLAN_MAX.title, true);
  const { startsOn, endsOn } = days(body);
  db.prepare("UPDATE plans SET title = ?, starts_on = ?, ends_on = ?, details = ? WHERE id = ?").run(title, startsOn, endsOn, text(body.details, "The details", PLAN_MAX.details), planId);
}

export function deletePlan(db: DB, who: Visitor, planId: string) {
  organized(db, who, planId);
  db.prepare("DELETE FROM plans WHERE id = ?").run(planId);
}

/** Turns the link off, or makes a new one. Either way the old one stops working, and everyone who has joined stays on. */
export function setLink(db: DB, who: Visitor, planId: string, on: boolean) {
  organized(db, who, planId);
  db.prepare("UPDATE plans SET link = ? WHERE id = ?").run(on ? secret(18) : "", planId);
}

// ===== joining, and who's coming =====

const byLink = (db: DB, link: string): PlanRow => {
  const plan = link ? (db.prepare("SELECT * FROM plans WHERE link = ?").get(link) as PlanRow | undefined) : undefined;
  if (!plan) throw new HttpError(404, BAD_LINK);
  return plan;
};

/** What a plan's link shows someone before they join: what it is and how it's going, and nobody's name but the organizer's. */
export function planInvite(db: DB, who: Visitor, link: string, today: string): PlanInvite {
  const plan = byLink(db, link);
  const people = peopleOn(db, plan.id);
  return {
    id: plan.id,
    title: plan.title,
    startsOn: plan.starts_on,
    endsOn: plan.ends_on,
    organizer: people.find((p) => p.user_id === plan.owner_id)?.name ?? "Someone",
    papers: people.map(face).map(({ name: _, ...paper }) => paper),
    coming: people.length,
    stillNeeded: stillNeeded(db, plan.id),
    over: isOver(plan, today),
    // Signed in, only your own place counts: the key in a shared tablet's browser can be somebody else's.
    joined: who.userId ? people.some((p) => p.user_id === who.userId) : !!keyPlace(db, who, plan.id),
  };
}

/** Someone who joined from this browser with their name and has signed in since: their place becomes their account's. */
export function claimPlace(db: DB, who: Visitor, planId: string) {
  if (!who.userId || db.prepare("SELECT 1 FROM plan_people WHERE plan_id = ? AND user_id = ?").get(planId, who.userId)) return;
  const place = keyPlace(db, who, planId);
  const user = db.prepare("SELECT name FROM users WHERE id = ?").get(who.userId) as { name: string | null };
  // A different name is someone else who used this browser, on a shared tablet, say.
  if (place && same(place.name, user.name ?? "")) giveTo(db, place.id, who.userId);
}

/** Gives someone's place on a plan to an account: they'd joined (or been added) by name, and it's them. */
function giveTo(db: DB, placeId: string, userId: string) {
  db.prepare("UPDATE plan_people SET user_id = ?, name = '', paper = '' WHERE id = ?").run(userId, placeId);
  db.prepare("DELETE FROM plan_keys WHERE person_id = ?").run(placeId);
}

/**
 * Joins with the link. Someone signed in joins as themselves; anyone else types a name, and `key` lets their browser
 * back in. A name that's on the plan already is asked about rather than added twice (`same`), since it's usually the
 * same person on another device, or someone the organizer added before sending the link.
 */
export function joinPlan(db: DB, who: Visitor, link: string, body: Record<string, unknown>, at: string): JoinAnswer {
  const plan = byLink(db, link);
  return tx(db, () => {
    claimPlace(db, who, plan.id);
    const people = peopleOn(db, plan.id);
    const user = who.userId ? (db.prepare("SELECT id, name FROM users WHERE id = ?").get(who.userId) as { id: string; name: string | null }) : undefined;
    if (user && people.some((p) => p.user_id === user.id)) return { id: plan.id };
    if (!user && keyPlace(db, who, plan.id)) return { id: plan.id };
    const name = user ? (user.name ?? "") : text(body.name, "Your name", PLAN_MAX.name, true);
    const twin = people.find((p) => !p.user_id && same(p.name, name));
    const taken = twin ?? (user ? undefined : people.find((p) => same(p.name, name)));
    if (twin && body.same === true) {
      if (user) giveTo(db, twin.id, user.id);
      else db.prepare("INSERT INTO plan_keys (person_id, key_hash) VALUES (?, ?)").run(twin.id, sha256(who.key!));
      return { id: plan.id };
    }
    // Two people with accounts can share a name, since it's what they're called everywhere. Someone typing one can add to it.
    if (taken && !(user && body.same === false)) return { sameName: taken.name, canBe: !!twin };
    const id = insertPerson(db, plan.id, at, user ? { userId: user.id } : { name });
    if (!user) db.prepare("INSERT INTO plan_keys (person_id, key_hash) VALUES (?, ?)").run(id, sha256(who.key!));
    return { id: plan.id };
  });
}

/** Puts someone on the plan who won't join themselves: a name, or someone you look after on Wishy (`keptId`). */
export function addPerson(db: DB, who: Visitor, planId: string, body: Record<string, unknown>, at: string) {
  const { me, account, people } = onPlan(db, who, planId);
  if (body.keptId) {
    const keptId = String(body.keptId);
    if (!account || !db.prepare("SELECT 1 FROM keepers WHERE person_id = ? AND keeper_id = ?").get(keptId, who.userId!)) throw new HttpError(403, "You can only add someone whose list you look after.");
    if (people.some((p) => p.user_id === keptId)) return;
    insertPerson(db, planId, at, { userId: keptId, addedBy: me.id });
    return;
  }
  const name = text(body.name, "Their name", PLAN_MAX.name, true);
  if (people.some((p) => same(p.name, name))) throw new HttpError(409, `Someone named ${name} is already on this plan. If it's someone else, add something to the name, e.g. ${name} B.`);
  insertPerson(db, planId, at, { name, addedBy: me.id });
}

function personOn(on: OnPlan, personId: unknown): PersonRow {
  const p = on.people.find((x) => x.id === personId);
  if (!p) throw new HttpError(404, "They aren't on this plan anymore.");
  return p;
}
/** The person you're speaking for: yourself unless you say someone else, who has to be `yours`. */
function speakingFor(on: OnPlan, personId: unknown): PersonRow {
  const p = personId == null ? on.me : personOn(on, personId);
  if (!on.yours(p)) throw new HttpError(403, `Only ${p.name} can say what they're bringing.`);
  return p;
}

/** What you can't eat, and your name when you have no account (or that of someone you added). */
export function updatePerson(db: DB, who: Visitor, planId: string, personId: string, body: Record<string, unknown>) {
  const on = onPlan(db, who, planId);
  const p = personOn(on, personId);
  if (!on.yours(p)) throw new HttpError(403, "You can only change what it says about you.");
  if (body.food !== undefined) db.prepare("UPDATE plan_people SET food = ? WHERE id = ?").run(text(body.food, "What you can't eat", PLAN_MAX.food), p.id);
  if (body.name !== undefined && !p.user_id) {
    const name = text(body.name, "The name", PLAN_MAX.name, true);
    if (on.people.some((x) => x.id !== p.id && same(x.name, name))) throw new HttpError(409, `Someone named ${name} is already on this plan. Add something to the name, e.g. ${name} B.`);
    db.prepare("UPDATE plan_people SET name = ? WHERE id = ?").run(name, p.id);
  }
}

/** You can take off anyone if you're organizing, and anyone can leave or take off someone they speak for. Never the organizer. */
const canRemove = (on: Pick<OnPlan, "plan" | "me" | "organizer" | "yours">, p: PersonRow) => p.user_id !== on.plan.owner_id && (on.organizer || p.id === on.me.id || on.yours(p));

/** Takes someone off a plan with whoever they'd added who hasn't joined themselves. What only they were bringing is needed again. */
export function removePerson(db: DB, who: Visitor, planId: string, personId: string) {
  const on = onPlan(db, who, planId);
  const p = personOn(on, personId);
  if (!canRemove(on, p)) throw new HttpError(403, p.user_id === on.plan.owner_id ? "Whoever is organizing the plan stays on it. They can delete the plan instead." : "Only whoever is organizing the plan can take someone off it.");
  takeOff(db, on.people, p);
}

function takeOff(db: DB, people: PersonRow[], p: PersonRow) {
  tx(db, () => {
    for (const gone of [p, ...people.filter((x) => x.added_by === p.id && spokenFor(x))]) db.prepare("DELETE FROM plan_people WHERE id = ?").run(gone.id);
    tidy(db);
  });
}
/** Things nobody is bringing anymore, once the last person bringing them has gone. */
const tidy = (db: DB) => db.prepare("DELETE FROM plan_bringing WHERE id NOT IN (SELECT bringing_id FROM plan_bringers)").run();

// ===== what we need, and who's bringing it =====

function cap(db: DB, table: "plan_needs" | "plan_bringing" | "plan_own" | "plan_after", planId: string, max: number) {
  const { n } = db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE plan_id = ?`).get(planId) as { n: number };
  if (n >= max) throw new HttpError(400, "This plan's list is full. Take something off it first.");
}
function howMany(v: unknown): number {
  const n = v == null || v === "" ? 1 : Number(v);
  if (!Number.isInteger(n) || n < 1 || n > 99) throw new HttpError(400, "How many should be a whole number from 1 to 99.");
  return n;
}
const needInput = (body: Record<string, unknown>) => ({
  title: text(body.title, "What you need", PLAN_MAX.need, true),
  note: text(body.note, "The note", PLAN_MAX.note),
  qty: howMany(body.qty),
  asks: body.asks === true,
});

export function addNeed(db: DB, who: Visitor, planId: string, body: Record<string, unknown>, at: string) {
  const { me } = onPlan(db, who, planId);
  cap(db, "plan_needs", planId, MAX.needs);
  insertNeed(db, planId, at, me.id, needInput(body));
}

function needOn(db: DB, on: OnPlan, needId: unknown): NeedRow {
  const need = needsOf(db, on.plan.id).find((n) => n.id === needId);
  if (!need) throw new HttpError(404, "That isn't on the list anymore. Someone may have just taken it off.");
  return need;
}
/** People with accounts look after the list together. Someone here with only the link can change what they added. */
function changeable(on: OnPlan, addedBy: string | null) {
  if (!on.account && addedBy !== on.me.id) throw new HttpError(403, "You can only change what you added. Ask whoever is organizing the plan.");
}

export function updateNeed(db: DB, who: Visitor, planId: string, needId: string, body: Record<string, unknown>) {
  const on = onPlan(db, who, planId);
  const need = needOn(db, on, needId);
  changeable(on, need.added_by);
  const n = needInput(body);
  db.prepare("UPDATE plan_needs SET title = ?, note = ?, qty = ?, asks = ? WHERE id = ?").run(n.title, n.note, n.qty, n.asks ? 1 : 0, need.id);
}

/** Takes something off the list. Whoever had said they're bringing it still is: it moves to the extras under its own name. */
export function removeNeed(db: DB, who: Visitor, planId: string, needId: string) {
  const on = onPlan(db, who, planId);
  const need = needOn(db, on, needId);
  changeable(on, need.added_by);
  tx(db, () => {
    db.prepare("UPDATE plan_bringing SET what = ? WHERE need_id = ? AND what = ''").run(need.title, need.id);
    db.prepare("DELETE FROM plan_needs WHERE id = ?").run(need.id);
  });
}

/** "I'll bring it", or with no `needId`, something that wasn't on the list. */
export function bring(db: DB, who: Visitor, planId: string, body: Record<string, unknown>, at: string) {
  const on = onPlan(db, who, planId);
  const p = speakingFor(on, body.personId);
  const need = body.needId == null ? null : needOn(db, on, body.needId);
  const what = text(body.what, "What you're bringing", PLAN_MAX.what, !need);
  const qty = howMany(body.qty);
  tx(db, () => {
    const bringing = bringingOf(db, planId);
    if (need) {
      const left = leftOf(need, bringing);
      if (!left) throw new HttpError(409, "Someone else just said they're bringing this. You can still bring something else.");
      if (qty > left) throw new HttpError(409, `Only ${left} more ${left === 1 ? "is" : "are"} needed. Change the number and try again.`);
      // More of what they're already bringing by themselves is one line that says how many.
      const already = bringing.find((b) => b.need_id === need.id && b.by.length === 1 && b.by[0] === p.id && same(b.what, what));
      if (already && !need.asks) {
        db.prepare("UPDATE plan_bringing SET qty = qty + ? WHERE id = ?").run(qty, already.id);
        return;
      }
    }
    cap(db, "plan_bringing", planId, MAX.bringing);
    const id = newId();
    db.prepare("INSERT INTO plan_bringing (id, plan_id, need_id, what, qty, created_at) VALUES (?, ?, ?, ?, ?, ?)").run(id, planId, need?.id ?? null, what, qty, at);
    db.prepare("INSERT INTO plan_bringers (bringing_id, person_id) VALUES (?, ?)").run(id, p.id);
  });
}

function bringingOn(db: DB, on: OnPlan, id: string): BringingRow {
  const b = bringingOf(db, on.plan.id).find((x) => x.id === id);
  if (!b) throw new HttpError(404, "Nobody is bringing that anymore.");
  return b;
}

/** What it is or how many, by anyone who's bringing it. */
export function updateBringing(db: DB, who: Visitor, planId: string, id: string, body: Record<string, unknown>) {
  const on = onPlan(db, who, planId);
  const b = bringingOn(db, on, id);
  if (!on.people.some((p) => b.by.includes(p.id) && on.yours(p))) throw new HttpError(403, "Only the person bringing it can change it.");
  const need = b.need_id ? needOn(db, on, b.need_id) : null;
  const what = text(body.what, "What you're bringing", PLAN_MAX.what, !need);
  const qty = howMany(body.qty);
  const room = need ? leftOf(need, bringingOf(db, planId)) + b.qty : 99;
  if (qty > room) throw new HttpError(409, `Only ${room} ${room === 1 ? "is" : "are"} needed. Change the number and try again.`);
  db.prepare("UPDATE plan_bringing SET what = ?, qty = ? WHERE id = ?").run(what, qty, b.id);
}

/** "I'm bringing it too": two people make dinner together. */
export function bringToo(db: DB, who: Visitor, planId: string, id: string, body: Record<string, unknown>) {
  const on = onPlan(db, who, planId);
  const b = bringingOn(db, on, id);
  db.prepare("INSERT OR IGNORE INTO plan_bringers (bringing_id, person_id) VALUES (?, ?)").run(b.id, speakingFor(on, body.personId).id);
}

/** "I'm not bringing it". Anyone else bringing it still is. */
export function dontBring(db: DB, who: Visitor, planId: string, id: string, personId: unknown) {
  const on = onPlan(db, who, planId);
  const b = bringingOn(db, on, id);
  const p = speakingFor(on, personId);
  tx(db, () => {
    db.prepare("DELETE FROM plan_bringers WHERE bringing_id = ? AND person_id = ?").run(b.id, p.id);
    tidy(db);
  });
}

// ===== bring your own =====

/** Adds something everyone brings for themselves, or with `forId`, something for one person that only they see. */
export function addOwn(db: DB, who: Visitor, planId: string, body: Record<string, unknown>, at: string) {
  const on = onPlan(db, who, planId);
  const forWhom = body.forId == null ? null : personOn(on, body.forId);
  if (forWhom && !on.packs(forWhom)) throw new HttpError(403, `Only ${forWhom.name} can add to their own packing.`);
  cap(db, "plan_own", planId, MAX.own);
  insertOwn(db, planId, at, on.me.id, text(body.title, "What to bring", PLAN_MAX.own, true), forWhom?.id ?? null);
}

function ownOn(db: DB, on: OnPlan, id: string) {
  const o = db.prepare("SELECT id, for_id, added_by FROM plan_own WHERE id = ? AND plan_id = ?").get(id, on.plan.id) as { id: string; for_id: string | null; added_by: string | null } | undefined;
  // One person's own thing is "not there" for everyone else, like anything they can't see.
  if (!o || (o.for_id && !on.people.some((p) => p.id === o.for_id && on.packs(p)))) throw new HttpError(404, "That isn't on the list anymore.");
  return o;
}

export function removeOwn(db: DB, who: Visitor, planId: string, id: string) {
  const on = onPlan(db, who, planId);
  const o = ownOn(db, on, id);
  if (!o.for_id) changeable(on, o.added_by);
  db.prepare("DELETE FROM plan_own WHERE id = ?").run(o.id);
}

export function setPacked(db: DB, who: Visitor, planId: string, id: string, body: Record<string, unknown>) {
  const on = onPlan(db, who, planId);
  const o = ownOn(db, on, id);
  const p = body.personId == null ? on.me : personOn(on, body.personId);
  if (!on.packs(p) || (o.for_id && o.for_id !== p.id)) throw new HttpError(403, `Only ${p.name} can check that off.`);
  if (body.packed === true) db.prepare("INSERT OR IGNORE INTO plan_packed (own_id, person_id) VALUES (?, ?)").run(o.id, p.id);
  else db.prepare("DELETE FROM plan_packed WHERE own_id = ? AND person_id = ?").run(o.id, p.id);
}

// ===== for next time =====

export function addAfter(db: DB, who: Visitor, planId: string, body: Record<string, unknown>, at: string) {
  const { me } = onPlan(db, who, planId);
  if (body.kind !== "forgot" && body.kind !== "extra") throw new HttpError(400, BAD_REQUEST);
  cap(db, "plan_after", planId, MAX.after);
  db.prepare("INSERT INTO plan_after (id, plan_id, kind, what, by_id, created_at) VALUES (?, ?, ?, ?, ?, ?)").run(newId(), planId, body.kind, text(body.what, "This", PLAN_MAX.after, true), me.id, at);
}

export function removeAfter(db: DB, who: Visitor, planId: string, id: string) {
  const on = onPlan(db, who, planId);
  const a = db.prepare("SELECT id, by_id FROM plan_after WHERE id = ? AND plan_id = ?").get(id, planId) as { id: string; by_id: string | null } | undefined;
  if (!a) return;
  changeable(on, a.by_id);
  db.prepare("DELETE FROM plan_after WHERE id = ?").run(a.id);
}

// ===== when an account goes, or a kept list is taken over =====

/**
 * Before an account is deleted (deleteAccount): plans it was organizing go to whoever with an account has been on them
 * longest, so nobody else loses theirs, and it comes off every plan. One with nobody else to organize it goes with it.
 */
export function leavePlans(db: DB, userId: string) {
  const mine = db.prepare("SELECT id FROM plans WHERE owner_id = ?").all(userId) as { id: string }[];
  for (const { id } of mine) {
    const next = peopleOn(db, id).find((p) => p.user_id && p.user_id !== userId && !p.kept);
    if (next) db.prepare("UPDATE plans SET owner_id = ? WHERE id = ?").run(next.user_id, id);
    else db.prepare("DELETE FROM plans WHERE id = ?").run(id);
  }
  const places = db.prepare("SELECT id, plan_id FROM plan_people WHERE user_id = ?").all(userId) as { id: string; plan_id: string }[];
  for (const place of places) {
    const people = peopleOn(db, place.plan_id);
    takeOff(db, people, people.find((p) => p.id === place.id)!);
  }
}

/** When someone takes over the list kept for them (acceptKept), their places on plans become theirs too. */
export function movePlans(db: DB, fromId: string, toId: string) {
  for (const { id, plan_id } of db.prepare("SELECT id, plan_id FROM plan_people WHERE user_id = ?").all(fromId) as { id: string; plan_id: string }[]) {
    const mine = db.prepare("SELECT id FROM plan_people WHERE plan_id = ? AND user_id = ?").get(plan_id, toId) as { id: string } | undefined;
    if (!mine) {
      db.prepare("UPDATE plan_people SET user_id = ? WHERE id = ?").run(toId, id);
      continue;
    }
    // On it twice: what they were bringing and packing goes to the place they made themselves.
    db.prepare("UPDATE OR IGNORE plan_bringers SET person_id = ? WHERE person_id = ?").run(mine.id, id);
    db.prepare("UPDATE OR IGNORE plan_packed SET person_id = ? WHERE person_id = ?").run(mine.id, id);
    db.prepare("UPDATE plan_own SET for_id = ? WHERE for_id = ?").run(mine.id, id);
    db.prepare("DELETE FROM plan_people WHERE id = ?").run(id);
  }
}
