import { createHash, randomBytes } from "node:crypto";
import { type DB, newId, tx } from "./db.ts";
import { HttpError } from "./errors.ts";
import { text } from "./actions.ts";
import { realDate } from "./occasions.ts";
import { PAPERS, isPaper, isRibbon } from "../../shared/papers.ts";
import { PLAN_MAX, STARTERS, type JoinAnswer, type PlanFace, type PlanInvitable, type PlanInvite, type PlanPerson, type PlanSummary, type PlanView } from "../../shared/plans.ts";

// Plans: a potluck, a trip, a moving day. Everyone on one sees everything on it but each other's packing.
//
// THE RULE: someone can be on a plan with only its link and a name, so nothing here reads a list, an item, a claim or
// anything else about gifts, and nobody on a plan is sent an account's id or email. A person is known by their place on
// the plan (plan_people.id). server/test/plans.test.ts checks what a guest is sent. Inviting people is the one place that
// deals in accounts: it's only for someone with one, about people they already know (`known`, worked out in app.ts).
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

export interface PlanRow {
  id: string;
  owner_id: string;
  title: string;
  starts_on: string;
  ends_on: string;
  starts_at: string;
  place: string;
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
  /** 'asked': invited, and hasn't said. */
  coming: "yes" | "asked" | "no";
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
interface AskRow {
  id: string;
  need_id: string;
  person_id: string;
  qty: number;
  state: "asked" | "no";
}

// ===== reading =====

/** Everyone on a plan, in the order they came. Never their email or account beyond this file. */
const PEOPLE = `SELECT p.id, p.plan_id, p.user_id, COALESCE(u.name, u.suggested_name, NULLIF(p.name, ''), 'Someone') AS name,
    COALESCE(u.paper, p.paper) AS paper, COALESCE(u.ribbon, '') AS ribbon, p.added_by, p.food, p.coming, COALESCE(u.kept, 0) AS kept,
    EXISTS (SELECT 1 FROM plan_keys k WHERE k.person_id = p.id) AS joined
  FROM plan_people p LEFT JOIN users u ON u.id = p.user_id`;
const peopleOn = (db: DB, planId: string) => db.prepare(`${PEOPLE} WHERE p.plan_id = ? ORDER BY p.created_at, p.rowid`).all(planId) as unknown as PersonRow[];

const needsOf = (db: DB, planId: string) => db.prepare("SELECT id, title, note, qty, asks, added_by FROM plan_needs WHERE plan_id = ? ORDER BY sort, rowid").all(planId) as unknown as NeedRow[];
function bringingOf(db: DB, planId: string): BringingRow[] {
  const rows = db.prepare("SELECT id, need_id, what, qty FROM plan_bringing WHERE plan_id = ? ORDER BY rowid").all(planId) as unknown as BringingRow[];
  const by = db.prepare("SELECT g.bringing_id, g.person_id FROM plan_bringers g JOIN plan_bringing b ON b.id = g.bringing_id WHERE b.plan_id = ? ORDER BY g.rowid").all(planId) as { bringing_id: string; person_id: string }[];
  return rows.map((r) => ({ ...r, by: by.filter((g) => g.bringing_id === r.id).map((g) => g.person_id) }));
}
/** What people have been asked to bring, the oldest first. */
const ownOf = (db: DB, planId: string) => db.prepare("SELECT id, title, for_id, added_by FROM plan_own WHERE plan_id = ? ORDER BY sort, rowid").all(planId) as { id: string; title: string; for_id: string | null; added_by: string | null }[];
const asksOf = (db: DB, planId: string) => db.prepare("SELECT a.id, a.need_id, a.person_id, a.qty, a.state FROM plan_asks a JOIN plan_needs n ON n.id = a.need_id WHERE n.plan_id = ? ORDER BY a.rowid").all(planId) as unknown as AskRow[];
/** How many nobody has said they're bringing. */
const leftOf = (need: NeedRow, bringing: BringingRow[]) => Math.max(0, need.qty - bringing.filter((b) => b.need_id === need.id).reduce((n, b) => n + b.qty, 0));
/** How many nobody is bringing, and nobody has been asked for and not answered yet either. This is what "still needed" counts. */
const openOf = (need: NeedRow, bringing: BringingRow[], asks: AskRow[]) => Math.max(0, leftOf(need, bringing) - asks.filter((a) => a.need_id === need.id && a.state === "asked").reduce((n, a) => n + a.qty, 0));
/** Everything a plan still needs, and how many of each. */
export function openNeeds(db: DB, planId: string): { id: string; title: string; open: number }[] {
  const [bringing, asks] = [bringingOf(db, planId), asksOf(db, planId)];
  return needsOf(db, planId).map((n) => ({ id: n.id, title: n.title, open: openOf(n, bringing, asks) })).filter((n) => n.open > 0);
}
const stillNeeded = (db: DB, planId: string) => openNeeds(db, planId).reduce((n, need) => n + need.open, 0);
/** What someone has said they're bringing, in their words or the list's. */
export const bringingBy = (db: DB, planId: string, personId: string): string[] =>
  (
    db
      .prepare("SELECT COALESCE(NULLIF(b.what, ''), n.title, 'Something') AS title FROM plan_bringing b JOIN plan_bringers g ON g.bringing_id = b.id LEFT JOIN plan_needs n ON n.id = b.need_id WHERE b.plan_id = ? AND g.person_id = ? ORDER BY b.rowid")
      .all(planId, personId) as { title: string }[]
  ).map((b) => b.title);
/** What the organizer has asked someone to bring, and they haven't answered. */
export const askedOf = (db: DB, planId: string, personId: string): string[] =>
  (db.prepare("SELECT n.title FROM plan_asks a JOIN plan_needs n ON n.id = a.need_id WHERE n.plan_id = ? AND a.person_id = ? AND a.state = 'asked' ORDER BY a.rowid").all(planId, personId) as { title: string }[]).map((a) => a.title);

const face = (p: PersonRow): PlanFace => ({
  id: p.id,
  name: p.name,
  ...(isPaper(p.paper) ? { paper: p.paper } : {}),
  ...(isRibbon(p.ribbon) ? { ribbon: p.ribbon } : {}),
});
const coming = (p: PersonRow) => p.coming === "yes";
/** Left out of what's sent when they're coming, like the other things most people on a plan aren't. */
const answerOf = (p: PersonRow) => (p.coming === "yes" ? {} : { coming: p.coming });
/** Who invited someone who hasn't said if they're coming. */
const invitedBy = (people: PersonRow[], p: PersonRow) => (p.coming === "asked" ? { invitedBy: people.find((x) => x.id === p.added_by)?.name ?? "Someone" } : {});
const isOver = (plan: Pick<PlanRow, "starts_on" | "ends_on">, today: string) => !!plan.starts_on && (plan.ends_on || plan.starts_on) < today;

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
  const asks = asksOf(db, planId);
  const nameOf = (id: string | null) => people.find((p) => p.id === id)?.name ?? "Someone who left";
  const canChange = (addedBy: string | null) => account || addedBy === me.id;
  const packed = db.prepare("SELECT k.own_id, k.person_id FROM plan_packed k JOIN plan_own o ON o.id = k.own_id WHERE o.plan_id = ?").all(planId) as { own_id: string; person_id: string }[];
  const packFor = new Set(people.filter(packs).map((p) => p.id));
  const own = ownOf(db, planId);
  const after = db.prepare("SELECT id, kind, what, by_id FROM plan_after WHERE plan_id = ? ORDER BY rowid").all(planId) as { id: string; kind: "forgot" | "extra"; what: string; by_id: string | null }[];
  return {
    id: plan.id,
    title: plan.title,
    startsOn: plan.starts_on,
    endsOn: plan.ends_on,
    startsAt: plan.starts_at,
    place: plan.place,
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
        ...answerOf(p),
        food: p.food,
      }),
    ),
    needs: needsOf(db, planId).map((n) => ({ id: n.id, title: n.title, note: n.note, qty: n.qty, left: openOf(n, bringing, asks), asks: !!n.asks, canChange: canChange(n.added_by) })),
    bringing: bringing.map((b) => ({ id: b.id, needId: b.need_id, what: b.what, qty: b.qty, by: b.by })),
    // Who said no is only for whoever asked them.
    asks: asks.filter((a) => a.state === "asked" || organizer).map((a) => ({ id: a.id, needId: a.need_id, personId: a.person_id, qty: a.qty, ...(a.state === "no" ? { no: true as const } : {}) })),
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
    ...invitedBy(people, me),
    calendar: (db.prepare("SELECT calendar FROM plan_people WHERE id = ?").get(me.id) as { calendar: string }).calendar,
  };
}

/** The plans someone with an account is on: what's coming up first, then the ones with no day, then the past ones, newest first. */
export function plansOf(db: DB, userId: string, today: string): PlanSummary[] {
  const rows = db.prepare("SELECT p.*, me.id AS my_id FROM plans p JOIN plan_people me ON me.plan_id = p.id WHERE me.user_id = ? ORDER BY p.created_at DESC, p.rowid DESC").all(userId) as unknown as (PlanRow & { my_id: string })[];
  const out = rows.map((plan): PlanSummary => {
    const people = peopleOn(db, plan.id);
    const me = people.find((p) => p.id === plan.my_id)!;
    const asked = askedOf(db, plan.id, me.id);
    const count = (sql: string, ...args: string[]) => (db.prepare(sql).get(plan.id, ...args) as { n: number }).n;
    return {
      id: plan.id,
      title: plan.title,
      startsOn: plan.starts_on,
      endsOn: plan.ends_on,
      startsAt: plan.starts_at,
      place: plan.place,
      over: isOver(plan, today),
      people: people.filter(coming).map(face),
      stillNeeded: stillNeeded(db, plan.id),
      bringing: bringingBy(db, plan.id, me.id),
      ...answerOf(me),
      ...invitedBy(people, me),
      ...(asked.length ? { asked: { by: people.find((p) => p.user_id === plan.owner_id)?.name ?? "Someone", what: asked } } : {}),
      copies: {
        needs: count("SELECT COUNT(*) AS n FROM plan_needs WHERE plan_id = ?"),
        own: count("SELECT COUNT(*) AS n FROM plan_own WHERE plan_id = ? AND (for_id IS NULL OR for_id = ?)", plan.my_id),
        forgot: count("SELECT COUNT(*) AS n FROM plan_after WHERE plan_id = ? AND kind = 'forgot'"),
      },
    };
  });
  const rank = (p: PlanSummary) => (p.over ? 2 : p.startsOn ? 0 : 1);
  return out.sort((a, b) => rank(a) - rank(b) || (a.over ? b.startsOn.localeCompare(a.startsOn) : a.startsOn.localeCompare(b.startsOn)));
}

// ===== starting and changing a plan =====

/** The day or days a plan is on, and the time it starts. All can be blank, and a last day that isn't after the first is one day. */
function days(body: Record<string, unknown>, before = ""): { startsOn: string; endsOn: string; startsAt: string } {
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
  // The web app from before plans had a time doesn't send one, so what's there stays.
  const at = body.startsAt === undefined ? before : body.startsAt;
  if (at !== "" && at !== null && !(typeof at === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(at))) throw new HttpError(400, "That time isn't right. Pick it again, or leave it blank.");
  if (at && !startsOn && body.startsAt !== undefined) throw new HttpError(400, "Pick the day too, so people know when to come.");
  return { startsOn, endsOn: endsOn === startsOn ? "" : endsOn, startsAt: startsOn && at ? at : "" };
}

const same = (a: string, b: string) => a.trim().replace(/\s+/g, " ").toLowerCase() === b.trim().replace(/\s+/g, " ").toLowerCase();

function insertPerson(db: DB, planId: string, at: string, p: { userId?: string; name?: string; paper?: string; addedBy?: string; food?: string; coming?: PersonRow["coming"] }): string {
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
  db.prepare("INSERT INTO plan_people (id, plan_id, user_id, name, paper, added_by, food, coming, calendar, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").run(id, planId, p.userId ?? null, p.userId ? "" : (p.name ?? ""), paper, p.addedBy ?? null, p.food ?? "", p.coming ?? "yes", secret(18), at);
  return id;
}
/** Adds to the end of what's needed, and answers its id. */
function insertNeed(db: DB, planId: string, at: string, addedBy: string, n: { title: string; note?: string; qty?: number; asks?: boolean }): string {
  const id = newId();
  db.prepare("INSERT INTO plan_needs (id, plan_id, title, note, qty, asks, added_by, created_at, sort) VALUES (?, ?, ?, ?, ?, ?, ?, ?, (SELECT COALESCE(MAX(sort), 0) + 1 FROM plan_needs WHERE plan_id = ?))").run(id, planId, n.title, n.note ?? "", n.qty ?? 1, n.asks ? 1 : 0, addedBy, at, planId);
  return id;
}
function insertOwn(db: DB, planId: string, at: string, addedBy: string, title: string, forId: string | null = null): string {
  const id = newId();
  db.prepare("INSERT INTO plan_own (id, plan_id, for_id, title, added_by, created_at, sort) VALUES (?, ?, ?, ?, ?, ?, (SELECT COALESCE(MAX(sort), 0) + 1 FROM plan_own WHERE plan_id = ?))").run(id, planId, forId, title, addedBy, at, planId);
  return id;
}

/**
 * Starts a plan with nothing on it, a starter list (`starter`), or the same as an earlier one (`again`): what that one
 * needed and what everyone packed, what people said was forgotten, and whoever you look after with their own packing.
 * Not what anyone brought, and not who came: they join again with the new link.
 */
export function startPlan(db: DB, userId: string, body: Record<string, unknown>, at: string): string {
  const title = text(body.title, "The plan's name", PLAN_MAX.title, true);
  const { startsOn, endsOn, startsAt } = days(body);
  const place = text(body.place, "The place", PLAN_MAX.place);
  const details = text(body.details, "The details", PLAN_MAX.details);
  const starter = body.starter ? STARTERS.find((s) => s.id === body.starter) : undefined;
  if (body.starter && !starter) throw new HttpError(400, BAD_REQUEST);
  return tx(db, () => {
    const { n } = db.prepare("SELECT COUNT(*) AS n FROM plans WHERE owner_id = ?").get(userId) as { n: number };
    if (n >= MAX.plans) throw new HttpError(400, "You have a lot of plans already. Delete an old one, then start this one.");
    const last = body.again ? onPlan(db, { userId }, String(body.again)) : undefined;
    const id = newId();
    db.prepare("INSERT INTO plans (id, owner_id, title, starts_on, ends_on, starts_at, place, details, link, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").run(id, userId, title, startsOn, endsOn, startsAt, place, details, secret(18), at);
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
  for (const o of ownOf(db, last.plan.id)) {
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
  const { plan } = organized(db, who, planId);
  const title = text(body.title, "The plan's name", PLAN_MAX.title, true);
  const { startsOn, endsOn, startsAt } = days(body, plan.starts_at);
  const place = body.place === undefined ? plan.place : text(body.place, "The place", PLAN_MAX.place);
  db.prepare("UPDATE plans SET title = ?, starts_on = ?, ends_on = ?, starts_at = ?, place = ?, details = ? WHERE id = ?").run(title, startsOn, endsOn, startsAt, place, text(body.details, "The details", PLAN_MAX.details), planId);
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
  const here = people.filter(coming);
  return {
    id: plan.id,
    title: plan.title,
    startsOn: plan.starts_on,
    endsOn: plan.ends_on,
    startsAt: plan.starts_at,
    place: plan.place,
    organizer: people.find((p) => p.user_id === plan.owner_id)?.name ?? "Someone",
    papers: here.map(face).map(({ name: _, ...paper }) => paper),
    coming: here.length,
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
    // On it already, so all that's left is that they're coming: they may have been invited, or said they couldn't.
    const place = user ? people.find((p) => p.user_id === user.id) : keyPlace(db, who, plan.id);
    if (place) {
      isComing(db, people, place.id);
      return { id: plan.id };
    }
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

/**
 * Asks people already on Wishy if they're coming. `known` is who the asker knows there (app.ts), so nobody can put a
 * stranger on a plan by their account. Anyone who's on it already is left as they are. Answers who to email.
 */
export function invitePeople(db: DB, who: Visitor, planId: string, body: Record<string, unknown>, known: ReadonlySet<string>, at: string): { plan: PlanRow; inviter: string; userIds: string[] } {
  const { plan, me, account, people } = onPlan(db, who, planId);
  if (!account) throw new HttpError(403, "Sign in to invite people on Wishy. You can also send them the link.");
  const ids = Array.isArray(body.userIds) ? [...new Set(body.userIds.map(String))] : [];
  if (!ids.length) throw new HttpError(400, "Pick who to invite.");
  if (ids.some((id) => !known.has(id))) throw new HttpError(403, "You can only invite people you know on Wishy. Send anyone else the link.");
  const fresh = ids.filter((id) => !people.some((p) => p.user_id === id));
  for (const userId of fresh) insertPerson(db, planId, at, { userId, addedBy: me.id, coming: "asked" });
  return { plan, inviter: me.name, userIds: fresh };
}

/** Who someone with an account could invite, out of the people and groups they know, and where each is on the plan already. */
export function invitable(db: DB, who: Visitor, planId: string, known: PlanInvitable): PlanInvitable {
  const { account, people } = onPlan(db, who, planId);
  if (!account) throw new HttpError(403, "Sign in to invite people on Wishy. You can also send them the link.");
  return {
    people: known.people.map((k) => {
      const on = people.find((p) => p.user_id === k.id)?.coming;
      return { ...k, ...(on ? { on } : {}) };
    }),
    groups: known.groups,
  };
}

/** Someone, and whoever they'd added who hasn't joined themselves: they come and go together. */
const withAdded = (people: PersonRow[], p: PersonRow) => [p, ...people.filter((x) => x.added_by === p.id && spokenFor(x))];

/** They're coming, and so is anyone they'd added who went with them when they said they couldn't. */
function isComing(db: DB, people: PersonRow[], personId: string) {
  const p = people.find((x) => x.id === personId)!;
  if (p.coming === "yes") return;
  for (const x of withAdded(people, p)) db.prepare("UPDATE plan_people SET coming = 'yes' WHERE id = ?").run(x.id);
  // Changed their mind before the organizer was told, so there's nothing to tell.
  db.prepare("DELETE FROM plan_news WHERE person_id = ? AND kind = 'cant'").run(p.id);
}

/**
 * "I'm coming" or "I can't come". Someone who can't stays on the plan, so the organizer can tell a no from no answer,
 * with whoever they'd added. What only they were bringing is needed again, and what they were asked for is too.
 */
export function setComing(db: DB, who: Visitor, planId: string, body: Record<string, unknown>, at: string) {
  const on = onPlan(db, who, planId);
  if (typeof body.coming !== "boolean") throw new HttpError(400, BAD_REQUEST);
  if (body.coming) return tx(db, () => isComing(db, on.people, on.me.id));
  if (on.organizer) throw new HttpError(403, "You're organizing this plan, so you stay on it. You can delete the plan instead.");
  const gone = withAdded(on.people, on.me);
  tx(db, () => {
    if (on.me.coming !== "no") tellCant(db, gone, at);
    for (const p of gone) {
      db.prepare("UPDATE plan_people SET coming = 'no' WHERE id = ?").run(p.id);
      db.prepare("DELETE FROM plan_bringers WHERE person_id = ?").run(p.id);
      db.prepare("DELETE FROM plan_asks WHERE person_id = ?").run(p.id);
    }
    tidy(db);
  });
}

/** Notes something for the organizer's next email (planNotices.ts). It's left out if it's put right before then. */
const tell = (db: DB, kind: "cant" | "drop" | "no", p: PersonRow, needId: string | null, at: string) =>
  db.prepare("INSERT INTO plan_news (id, plan_id, kind, person_id, who, need_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)").run(newId(), p.plan_id, kind, p.id, p.name, needId, at);
/** Someone can't come (the first of `gone`, then whoever they'd added), and each thing on the list they were bringing. */
function tellCant(db: DB, gone: PersonRow[], at: string) {
  tell(db, "cant", gone[0], null, at);
  for (const b of bringingOf(db, gone[0].plan_id)) for (const p of gone) if (b.need_id && b.by.includes(p.id)) tell(db, "drop", p, b.need_id, at);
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
export function removePerson(db: DB, who: Visitor, planId: string, personId: string, at: string) {
  const on = onPlan(db, who, planId);
  const p = personOn(on, personId);
  if (!canRemove(on, p)) throw new HttpError(403, p.user_id === on.plan.owner_id ? "Whoever is organizing the plan stays on it. They can delete the plan instead." : "Only whoever is organizing the plan can take someone off it.");
  // The organizer doesn't need telling what they did themselves, or that someone who'd said no is off it.
  takeOff(db, on.people, p, on.organizer || p.coming === "no" ? undefined : at);
}

/** `tellAt`: the organizer should hear about it. */
function takeOff(db: DB, people: PersonRow[], p: PersonRow, tellAt?: string) {
  const gone = withAdded(people, p);
  tx(db, () => {
    if (tellAt) tellCant(db, gone, tellAt);
    for (const { id } of gone) db.prepare("DELETE FROM plan_people WHERE id = ?").run(id);
    tidy(db);
  });
}
/** Things nobody is bringing anymore, once the last person bringing them has gone. */
const tidy = (db: DB) => db.prepare("DELETE FROM plan_bringing WHERE id NOT IN (SELECT bringing_id FROM plan_bringers)").run();

/** Nobody stays asked for more than is needed: someone else brought it, or the organizer changed how many. The first asked keep theirs. */
function fitAsks(db: DB, planId: string, need: NeedRow) {
  let room = leftOf(need, bringingOf(db, planId));
  for (const a of asksOf(db, planId).filter((x) => x.need_id === need.id && x.state === "asked")) {
    const qty = Math.min(a.qty, room);
    if (!qty) db.prepare("DELETE FROM plan_asks WHERE id = ?").run(a.id);
    else if (qty < a.qty) db.prepare("UPDATE plan_asks SET qty = ? WHERE id = ?").run(qty, a.id);
    room -= qty;
  }
}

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

/** Adds something the plan needs, or several (`needs`): all of them, or none when one isn't right. */
export function addNeed(db: DB, who: Visitor, planId: string, body: Record<string, unknown>, at: string) {
  const { me } = onPlan(db, who, planId);
  const needs = several(body.needs, body).map(needInput);
  tx(db, () => {
    for (const n of needs) {
      cap(db, "plan_needs", planId, MAX.needs);
      insertNeed(db, planId, at, me.id, n);
    }
  });
}
/** The things in a pasted list, or just the one. */
function several(list: unknown, one: Record<string, unknown>): Record<string, unknown>[] {
  if (list === undefined) return [one];
  if (!Array.isArray(list) || !list.length) throw new HttpError(400, BAD_REQUEST);
  if (list.length > MAX.needs) throw new HttpError(400, `That's ${list.length} things. A plan's list holds up to ${MAX.needs}.`);
  return list.map((x) => (x && typeof x === "object" ? (x as Record<string, unknown>) : {}));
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
  tx(db, () => {
    db.prepare("UPDATE plan_needs SET title = ?, note = ?, qty = ?, asks = ? WHERE id = ?").run(n.title, n.note, n.qty, n.asks ? 1 : 0, need.id);
    fitAsks(db, planId, { ...need, qty: n.qty });
  });
}

/** Takes something off the list. Whoever had said they're bringing it still is: it moves to the extras under its own name. */
export function removeNeed(db: DB, who: Visitor, planId: string, needId: string) {
  const on = onPlan(db, who, planId);
  const need = needOn(db, on, needId);
  changeable(on, need.added_by);
  tx(db, () => dropNeed(db, need));
}
function dropNeed(db: DB, need: NeedRow) {
  db.prepare("UPDATE plan_bringing SET what = ? WHERE need_id = ? AND what = ''").run(need.title, need.id);
  db.prepare("DELETE FROM plan_needs WHERE id = ?").run(need.id);
}

/** "I'll bring it", or with no `needId`, something that wasn't on the list. */
export function bring(db: DB, who: Visitor, planId: string, body: Record<string, unknown>, at: string) {
  const on = onPlan(db, who, planId);
  const p = speakingFor(on, body.personId);
  const need = body.needId == null ? null : needOn(db, on, body.needId);
  bringIt(db, on, p, need, text(body.what, "What you're bringing", PLAN_MAX.what, !need), howMany(body.qty), at);
}

function bringIt(db: DB, on: OnPlan, p: PersonRow, need: NeedRow | null, what: string, qty: number, at: string) {
  const planId = on.plan.id;
  tx(db, () => {
    // Bringing something says they're coming, whatever they'd said before, and answers being asked for it.
    isComing(db, on.people, p.id);
    if (need) for (const table of ["plan_asks", "plan_news"]) db.prepare(`DELETE FROM ${table} WHERE need_id = ? AND person_id = ?`).run(need.id, p.id);
    const bringing = bringingOf(db, planId);
    if (need) {
      const left = leftOf(need, bringing);
      if (!left) throw new HttpError(409, "Someone else just said they're bringing this. You can still bring something else.");
      if (qty > left) throw new HttpError(409, `Only ${left} more ${left === 1 ? "is" : "are"} needed. Change the number and try again.`);
      // More of what they're already bringing by themselves is one line that says how many.
      const already = bringing.find((b) => b.need_id === need.id && b.by.length === 1 && b.by[0] === p.id && same(b.what, what));
      if (already && !need.asks) {
        db.prepare("UPDATE plan_bringing SET qty = qty + ? WHERE id = ?").run(qty, already.id);
        return fitAsks(db, planId, need);
      }
    }
    cap(db, "plan_bringing", planId, MAX.bringing);
    const id = newId();
    db.prepare("INSERT INTO plan_bringing (id, plan_id, need_id, what, qty, created_at) VALUES (?, ?, ?, ?, ?, ?)").run(id, planId, need?.id ?? null, what, qty, at);
    db.prepare("INSERT INTO plan_bringers (bringing_id, person_id) VALUES (?, ?)").run(id, p.id);
    if (need) fitAsks(db, planId, need);
  });
}

// ----- asking someone to bring something -----

/**
 * The organizer asks people to bring things (`asks`: a need, who, and how many). They answer in the app, and until they
 * do it's neither still needed nor being brought. Someone the organizer speaks for is just bringing it.
 */
export function askToBring(db: DB, who: Visitor, planId: string, body: Record<string, unknown>, at: string) {
  const on = onPlan(db, who, planId);
  if (!on.organizer) throw new HttpError(403, "Only whoever is organizing the plan can ask people to bring things.");
  tx(db, () => {
    for (const a of several(body.asks, body)) {
      const [p, need] = [personOn(on, a.personId), needOn(db, on, a.needId)];
      const open = openOf(need, bringingOf(db, planId), asksOf(db, planId));
      const qty = howMany(a.qty);
      if (qty > open) throw new HttpError(409, open ? `Only ${open} more ${open === 1 ? "is" : "are"} needed: ${need.title}. Change the number and try again.` : `Someone is already bringing ${need.title}, or has been asked to. Close this and look at the list again.`);
      if (on.yours(p)) {
        bringIt(db, on, p, need, "", qty, at);
        continue;
      }
      if (p.coming === "no") throw new HttpError(409, `${p.name} can't come. Ask someone else.`);
      if (asksOf(db, planId).some((x) => x.need_id === need.id && x.person_id === p.id && x.state === "asked")) throw new HttpError(409, `You've already asked ${p.name} to bring ${need.title}.`);
      db.prepare("DELETE FROM plan_asks WHERE need_id = ? AND person_id = ? AND state = 'no'").run(need.id, p.id);
      db.prepare("INSERT INTO plan_asks (id, need_id, person_id, qty, created_at) VALUES (?, ?, ?, ?, ?)").run(newId(), need.id, p.id, qty, at);
    }
  });
}

function askOn(db: DB, on: OnPlan, askId: string): AskRow {
  const a = asksOf(db, on.plan.id).find((x) => x.id === askId);
  if (!a) throw new HttpError(404, "That's been taken care of. Someone else may be bringing it.");
  return a;
}

/** "I'll bring it" (and what it is, or fewer of them), or "I can't". */
export function answerAsk(db: DB, who: Visitor, planId: string, askId: string, body: Record<string, unknown>, at: string) {
  const on = onPlan(db, who, planId);
  const a = askOn(db, on, askId);
  if (a.person_id !== on.me.id) throw new HttpError(403, `Only ${personOn(on, a.person_id).name} can answer that.`);
  if (body.yes === true) return bringIt(db, on, on.me, needOn(db, on, a.need_id), text(body.what, "What you're bringing", PLAN_MAX.what), body.qty == null ? a.qty : howMany(body.qty), at);
  if (a.state === "no") return;
  tx(db, () => {
    db.prepare("UPDATE plan_asks SET state = 'no' WHERE id = ?").run(a.id);
    if (!on.organizer) tell(db, "no", on.me, a.need_id, at);
  });
}

/** The organizer stops asking, or has seen that they can't. */
export function dropAsk(db: DB, who: Visitor, planId: string, askId: string) {
  const on = onPlan(db, who, planId);
  if (!on.organizer) throw new HttpError(403, "Only whoever is organizing the plan can change that.");
  db.prepare("DELETE FROM plan_asks WHERE id = ?").run(askOn(db, on, askId).id);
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
  tx(db, () => {
    db.prepare("UPDATE plan_bringing SET what = ?, qty = ? WHERE id = ?").run(what, qty, b.id);
    if (need) fitAsks(db, planId, need);
  });
}

/** "I'm bringing it too": two people make dinner together. */
export function bringToo(db: DB, who: Visitor, planId: string, id: string, body: Record<string, unknown>) {
  const on = onPlan(db, who, planId);
  const b = bringingOn(db, on, id);
  const p = speakingFor(on, body.personId);
  tx(db, () => {
    isComing(db, on.people, p.id);
    db.prepare("INSERT OR IGNORE INTO plan_bringers (bringing_id, person_id) VALUES (?, ?)").run(b.id, p.id);
  });
}

/** "I'm not bringing it". Anyone else bringing it still is. */
export function dontBring(db: DB, who: Visitor, planId: string, id: string, personId: unknown, at: string) {
  const on = onPlan(db, who, planId);
  const b = bringingOn(db, on, id);
  const p = speakingFor(on, personId);
  tx(db, () => {
    db.prepare("DELETE FROM plan_bringers WHERE bringing_id = ? AND person_id = ?").run(b.id, p.id);
    tidy(db);
    if (b.need_id && b.by.includes(p.id) && !on.organizer) tell(db, "drop", p, b.need_id, at);
  });
}

// ===== bring your own =====

/** Adds something everyone brings for themselves, or several (`things`), or with `forId`, something for one person that only they see. */
export function addOwn(db: DB, who: Visitor, planId: string, body: Record<string, unknown>, at: string) {
  const on = onPlan(db, who, planId);
  const forWhom = body.forId == null ? null : personOn(on, body.forId);
  if (forWhom && !on.packs(forWhom)) throw new HttpError(403, `Only ${forWhom.name} can add to their own packing.`);
  const titles = several(body.things, body).map((o) => text(o.title, "What to bring", PLAN_MAX.own, true));
  tx(db, () => {
    for (const title of titles) {
      cap(db, "plan_own", planId, MAX.own);
      insertOwn(db, planId, at, on.me.id, title, forWhom?.id ?? null);
    }
  });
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

// ===== editing the whole list =====

/**
 * Saves both lists as someone edited them, all at once: what each thing says, how many, any note, the order, what's new and what's been
 * taken off (`offNeeds`, `offOwn`). A thing with an `id` is one that was there, and has a `title` only when they changed it. The
 * others on the plan carry on meanwhile, so nothing is taken off for not being mentioned (someone just added it: it goes at the
 * end), and one they changed that someone else has taken off goes back on.
 */
export function editList(db: DB, who: Visitor, planId: string, body: Record<string, unknown>, at: string) {
  const on = onPlan(db, who, planId);
  if (!on.account) throw new HttpError(403, "Only people with a Wishy account can edit the whole list. Tap something you added to change it.");
  const rows = (v: unknown) => (v === undefined || (Array.isArray(v) && !v.length) ? [] : several(v, {}));
  const ids = (v: unknown) => new Set(Array.isArray(v) ? v : []);
  tx(db, () => {
    const off = ids(body.offNeeds);
    for (const need of needsOf(db, planId)) if (off.has(need.id)) dropNeed(db, need);
    const needs = new Map(needsOf(db, planId).map((n) => [n.id, n]));
    inOrder(db, "plan_needs", planId, rows(body.needs).map((row) => {
      const need = needs.get(String(row.id));
      if (row.title === undefined) return need?.id;
      const n = { title: text(row.title, "What you need", PLAN_MAX.need, true), qty: howMany(row.qty), note: row.note === undefined ? (need?.note ?? "") : text(row.note, "The note", PLAN_MAX.note) };
      if (!need) {
        cap(db, "plan_needs", planId, MAX.needs);
        return insertNeed(db, planId, at, on.me.id, n);
      }
      db.prepare("UPDATE plan_needs SET title = ?, qty = ?, note = ? WHERE id = ?").run(n.title, n.qty, n.note, need.id);
      fitAsks(db, planId, { ...need, qty: n.qty });
      return need.id;
    }));

    // Only what they can see: someone's own packing is theirs.
    const packs = new Set(on.people.filter((p) => on.packs(p)).map((p) => p.id));
    const mine = () => ownOf(db, planId).filter((o) => !o.for_id || packs.has(o.for_id)).map((o) => o.id);
    const offOwn = ids(body.offOwn);
    for (const id of mine()) if (offOwn.has(id)) db.prepare("DELETE FROM plan_own WHERE id = ?").run(id);
    const own = new Set(mine());
    inOrder(db, "plan_own", planId, rows(body.own).map((row) => {
      const id = own.has(String(row.id)) ? String(row.id) : undefined;
      if (row.title === undefined) return id;
      const title = text(row.title, "What to bring", PLAN_MAX.own, true);
      if (!id) {
        cap(db, "plan_own", planId, MAX.own);
        return insertOwn(db, planId, at, on.me.id, title, packs.has(String(row.forId)) ? String(row.forId) : null);
      }
      db.prepare("UPDATE plan_own SET title = ? WHERE id = ?").run(title, id);
      return id;
    }));
  });
}
/** Puts these first, in this order, and whatever else is on the plan after them as it was. */
function inOrder(db: DB, table: "plan_needs" | "plan_own", planId: string, ids: (string | undefined)[]) {
  const all = (db.prepare(`SELECT id FROM ${table} WHERE plan_id = ? ORDER BY sort, rowid`).all(planId) as { id: string }[]).map((r) => r.id);
  const set = db.prepare(`UPDATE ${table} SET sort = ? WHERE id = ?`);
  [...new Set([...ids.filter((id) => id !== undefined), ...all])].forEach((id, i) => set.run(i + 1, id));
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
export function leavePlans(db: DB, userId: string, at: string) {
  const mine = db.prepare("SELECT id FROM plans WHERE owner_id = ?").all(userId) as { id: string }[];
  for (const { id } of mine) {
    const next = peopleOn(db, id).find((p) => p.user_id && p.user_id !== userId && !p.kept);
    if (next) db.prepare("UPDATE plans SET owner_id = ? WHERE id = ?").run(next.user_id, id);
    else db.prepare("DELETE FROM plans WHERE id = ?").run(id);
  }
  const places = db.prepare("SELECT id, plan_id FROM plan_people WHERE user_id = ?").all(userId) as { id: string; plan_id: string }[];
  for (const place of places) {
    const people = peopleOn(db, place.plan_id);
    const me = people.find((p) => p.id === place.id)!;
    takeOff(db, people, me, me.coming === "no" ? undefined : at);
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
    db.prepare("UPDATE plan_asks SET person_id = ? WHERE person_id = ?").run(mine.id, id);
    db.prepare("UPDATE OR IGNORE plan_packed SET person_id = ? WHERE person_id = ?").run(mine.id, id);
    db.prepare("UPDATE plan_own SET for_id = ? WHERE for_id = ?").run(mine.id, id);
    db.prepare("DELETE FROM plan_people WHERE id = ?").run(id);
  }
}
