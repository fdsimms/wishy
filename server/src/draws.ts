import { addDays, nextAnnual, realDate } from "./occasions.ts";
import { randomInt } from "node:crypto";
import { type DB, newId, tx } from "./db.ts";
import { HttpError } from "./errors.ts";
import { text } from "./actions.ts";
import { giftableList, person } from "./views.ts";
import type { Draw, Person } from "../../shared/types.ts";

// Drawing names: in a group, each person gets one other person to buy a gift for. The group's owner
// runs it. Nobody is ever told anyone else's name, the owner included: every answer here carries only
// the asker's own row of draw_pairs.

/** Everyone in a group, its owner first. */
function membersOf(db: DB, groupId: string): string[] {
  const g = db.prepare("SELECT owner_id FROM groups WHERE id = ?").get(groupId) as { owner_id: string } | undefined;
  if (!g) return [];
  const rest = db.prepare("SELECT user_id FROM group_members WHERE group_id = ? ORDER BY rowid").all(groupId) as { user_id: string }[];
  return [g.owner_id, ...rest.map((r) => r.user_id).filter((id) => id !== g.owner_id)];
}

const pairKey = (a: string, b: string) => (a < b ? `${a}/${b}` : `${b}/${a}`);

/**
 * Who gives to whom: nobody draws themselves, nor someone they're paired with in `rules`. If it can be
 * done, nobody gets the same person as `last` time either. Null when the rules leave no way to do it.
 */
export function drawNames(people: string[], rules: Set<string>, last: Map<string, string> = new Map()): Map<string, string> | null {
  const tryWith = (avoidLast: boolean) => {
    for (let attempt = 0; attempt < 5000; attempt++) {
      const hat = shuffled(people);
      const ok = people.every((g, i) => hat[i] !== g && !rules.has(pairKey(g, hat[i])) && !(avoidLast && last.get(g) === hat[i]));
      if (ok) return new Map(people.map((g, i) => [g, hat[i]]));
    }
    return null;
  };
  return tryWith(true) ?? tryWith(false);
}

/**
 * Gives each of `givers` one of `receivers` (as many of each), or null when it can't be done. Shuffled first,
 * so the answer isn't predictable, and exact: a way that exists is found.
 */
function match(givers: string[], receivers: string[], allowed: (giver: string, receiver: string) => boolean): Map<string, string> | null {
  const giverOf = new Map<string, string>();
  const place = (giver: string, tried: Set<string>): boolean => {
    for (const r of shuffled(receivers)) {
      if (tried.has(r) || !allowed(giver, r)) continue;
      tried.add(r);
      const holder = giverOf.get(r);
      if (holder === undefined || place(holder, tried)) {
        giverOf.set(r, giver);
        return true;
      }
    }
    return false;
  };
  for (const g of shuffled(givers)) if (!place(g, new Set())) return null;
  return new Map([...giverOf].map(([r, g]) => [g, r]));
}

function shuffled<T>(list: T[]): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Every way to pick `n` of a list. */
function picks<T>(list: T[], n: number): T[][] {
  if (n === 0) return [[]];
  return list.flatMap((x, i) => picks(list.slice(i + 1), n - 1).map((rest) => [x, ...rest]));
}

/** The pairs of an earlier draw that still work: both people are taking part, and no rule keeps them apart. */
function stillGood(people: string[], rules: Set<string>, pairs: Map<string, string>): Map<string, string> {
  return new Map([...pairs].filter(([g, r]) => people.includes(g) && people.includes(r) && !rules.has(pairKey(g, r))));
}

/**
 * Mends a draw after people came or went, changing as few names as it can. Someone new can't draw themselves,
 * so now and then one or two people whose names were fine have to swap too. Null when the rules leave no way.
 */
export function mendNames(people: string[], rules: Set<string>, pairs: Map<string, string>, last: Map<string, string> = new Map()): Map<string, string> | null {
  const good = stillGood(people, rules, pairs);
  const allowed = (g: string, r: string) => g !== r && !rules.has(pairKey(g, r));
  const steps = [0, 1, 2, 3].filter((n) => n < good.size);
  for (const n of [...steps, good.size]) {
    for (const avoidLast of [true, false]) {
      for (const freed of shuffled(picks([...good.keys()], n))) {
        const keep = new Map([...good].filter(([g]) => !freed.includes(g)));
        const taken = new Set(keep.values());
        const found = match(people.filter((g) => !keep.has(g)), people.filter((r) => !taken.has(r)), (g, r) => allowed(g, r) && !(avoidLast && last.get(g) === r));
        if (found) return new Map([...keep, ...found]);
      }
    }
  }
  return null;
}

function ownedGroupRow(db: DB, userId: string, groupId: string) {
  const g = db.prepare("SELECT id, name, owner_id FROM groups WHERE id = ?").get(groupId) as { id: string; name: string; owner_id: string } | undefined;
  if (!g || g.owner_id !== userId) throw new HttpError(404, "That group doesn't exist anymore.");
  return g;
}

/** A day as the number a drawing is filed under (draws.season): "2026-12-25" is 20261225. */
const dayNumber = (ymd: string) => Number(ymd.replaceAll("-", ""));
const dayText = (n: number) => String(n).replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3");

/** The group's drawing that hasn't passed (`from` today), or the latest before a day (`before`). Pairs of people who have since left included. */
function drawRow(db: DB, groupId: string, when: { from: string } | { before: string }) {
  const from = "from" in when;
  const draw = db
    .prepare(`SELECT id, name, season, budget FROM draws WHERE group_id = ? AND season ${from ? ">=" : "<"} ? ORDER BY season DESC LIMIT 1`)
    .get(groupId, dayNumber("from" in when ? when.from : when.before)) as { id: string; name: string; season: number; budget: string } | undefined;
  if (!draw) return null;
  const rows = db.prepare("SELECT giver_id, receiver_id FROM draw_pairs WHERE draw_id = ?").all(draw.id) as { giver_id: string; receiver_id: string }[];
  return { ...draw, occasion: { name: draw.name, date: dayText(draw.season) }, pairs: new Map(rows.map((r) => [r.giver_id, r.receiver_id])) };
}

/** The people in the group who aren't taking part. */
function outOf(db: DB, groupId: string): Set<string> {
  return new Set((db.prepare("SELECT user_id FROM draw_out WHERE group_id = ?").all(groupId) as { user_id: string }[]).map((r) => r.user_id));
}

/** How many people taking part have nobody to buy for. As many again have nobody buying for them. */
function withoutName(people: string[], pairs: Map<string, string>): number {
  return people.length - stillGood(people, new Set(), pairs).size;
}

/** The drawings this person has a name in, in groups other people run: whoever runs one may need to mend it if they go. */
export function drawsWith(db: DB, userId: string, today: string): { groupId: string; group: string; owner: string; occasion: string }[] {
  return db
    .prepare(
      `SELECT g.id AS groupId, g.name AS "group", g.owner_id AS owner, d.name AS occasion FROM groups g JOIN draws d ON d.group_id = g.id AND d.season >= ?
       JOIN draw_pairs p ON p.draw_id = d.id AND p.giver_id = ? JOIN group_members m ON m.group_id = g.id AND m.user_id = p.giver_id
       WHERE g.owner_id != ?`,
    )
    .all(dayNumber(today), userId, userId) as { groupId: string; group: string; owner: string; occasion: string }[];
}

/** Whether a group's drawing has someone without a name. */
export function needsMending(db: DB, groupId: string, today: string): boolean {
  const draw = drawRow(db, groupId, { from: today });
  const out = outOf(db, groupId);
  return !!draw && withoutName(membersOf(db, groupId).filter((id) => !out.has(id)), draw.pairs) > 0;
}

/**
 * What a new drawing is for: `occasionName` and `date`, or Christmas when neither is said.
 */
function drawOccasion(body: Record<string, unknown>, today: string): { name: string; date: string } {
  if (body.date === undefined && body.occasionName === undefined) return { name: "Christmas", date: nextAnnual("12-25", today) };
  const name = text(body.occasionName, "The occasion's name", 40, true);
  const date = typeof body.date === "string" ? realDate(body.date) : null;
  if (!date || date < today || date > addDays(today, 366)) throw new HttpError(400, "Pick a date from today to a year from now.");
  return { name, date };
}

/**
 * Draws names in a group for an occasion. `mend` changes a drawing already made as little as possible;
 * otherwise everyone gets a new name. `rules` replaces the pairs who shouldn't draw each other, and `out`
 * the people not taking part (left as they were when it isn't sent). Returns, for the emails, everyone whose
 * name is new and everyone who had a name and isn't taking part anymore.
 */
export function runDraw(db: DB, userId: string, groupId: string, body: Record<string, unknown>, today: string, now: string, mend = false) {
  const g = ownedGroupRow(db, userId, groupId);
  const members = membersOf(db, groupId);
  const before = drawRow(db, groupId, { from: today });
  if (mend && !before) throw new HttpError(400, "Names haven't been drawn yet.");
  const out = Array.isArray(body.out) ? new Set(body.out.map(String)) : outOf(db, groupId);
  const people = members.filter((id) => !out.has(id));
  if (people.length < 3) throw new HttpError(400, "Drawing names needs at least 3 people taking part.");
  const budget = text(body.budget, "What to spend", 60);
  const rulesIn = Array.isArray(body.rules) ? body.rules : [];
  const rules: [string, string][] = [];
  for (const r of rulesIn) {
    const [a, b] = Array.isArray(r) ? r.map(String) : [];
    if (!a || !b || a === b || !members.includes(a) || !members.includes(b)) throw new HttpError(400, "Each pair should be two different people in the group.");
    rules.push(a < b ? [a, b] : [b, a]);
  }
  const apart = new Set(rules.map(([a, b]) => pairKey(a, b)));
  // Mending keeps what the drawing was for.
  const occasion = mend ? before!.occasion : drawOccasion(body, today);
  const last = drawRow(db, groupId, { before: before && before.occasion.date < occasion.date ? before.occasion.date : occasion.date })?.pairs;
  const pairs = mend ? mendNames(people, apart, before!.pairs, last) : drawNames(people, apart, last);
  if (!pairs) throw new HttpError(400, "There's no way to draw names with those pairs. Take one or two pairs off and try again.");
  return tx(db, () => {
    db.prepare("DELETE FROM draw_rules WHERE group_id = ?").run(groupId);
    for (const [a, b] of rules) db.prepare("INSERT OR IGNORE INTO draw_rules (group_id, a_id, b_id) VALUES (?, ?, ?)").run(groupId, a, b);
    db.prepare("DELETE FROM draw_out WHERE group_id = ?").run(groupId);
    for (const id of members) if (out.has(id)) db.prepare("INSERT INTO draw_out (group_id, user_id) VALUES (?, ?)").run(groupId, id);
    db.prepare("DELETE FROM draws WHERE group_id = ? AND season >= ?").run(groupId, dayNumber(today));
    const id = newId();
    db.prepare("INSERT INTO draws (id, group_id, season, name, budget, created_at) VALUES (?, ?, ?, ?, ?, ?)").run(id, groupId, dayNumber(occasion.date), occasion.name, budget, now);
    for (const [giver, receiver] of pairs) db.prepare("INSERT INTO draw_pairs (draw_id, giver_id, receiver_id) VALUES (?, ?, ?)").run(id, giver, receiver);
    return {
      group: g,
      occasion,
      budget,
      named: [...pairs].filter(([giver, receiver]) => !mend || before!.pairs.get(giver) !== receiver),
      dropped: [...(before?.pairs ?? [])].filter(([giver]) => !pairs.has(giver)),
      hadName: new Set(before?.pairs.keys()),
    };
  });
}

export function cancelDraw(db: DB, userId: string, groupId: string, today: string) {
  ownedGroupRow(db, userId, groupId);
  db.prepare("DELETE FROM draws WHERE group_id = ? AND season >= ?").run(groupId, dayNumber(today));
}

/** The drawings still to come in the groups this person is in, and in the ones they made (which they can run). */
export function drawsOf(db: DB, userId: string, today: string): Draw[] {
  const groups = db
    .prepare(
      `SELECT g.id, g.name, g.owner_id FROM groups g
       WHERE g.owner_id = ? OR g.id IN (SELECT group_id FROM group_members WHERE user_id = ?) ORDER BY g.name`,
    )
    .all(userId, userId) as { id: string; name: string; owner_id: string }[];
  const out: Draw[] = [];
  for (const g of groups) {
    const mine = g.owner_id === userId;
    const draw = drawRow(db, g.id, { from: today });
    if (!draw && !mine) continue;
    const members = membersOf(db, g.id);
    const sitting = outOf(db, g.id);
    const taking = members.filter((id) => !sitting.has(id));
    const d: Draw = { group: { id: g.id, name: g.name }, mine, runBy: person(db, g.owner_id), drawn: !!draw, ...(draw ? { occasion: draw.occasion } : {}), budget: draw?.budget ?? "", people: taking.map((id) => person(db, id)) };
    if (draw && taking.includes(userId)) {
      // Only the asker's own name, and only while that person is still taking part.
      const drew = draw.pairs.get(userId);
      if (drew && taking.includes(drew)) d.drew = { ...person(db, drew), listId: giftableList(db, userId, drew) };
      else d.noName = true;
    }
    if (mine) {
      if (draw) d.missing = withoutName(taking, draw.pairs);
      d.out = members.filter((id) => sitting.has(id));
      const rules = db.prepare("SELECT a_id, b_id FROM draw_rules WHERE group_id = ? ORDER BY rowid").all(g.id) as { a_id: string; b_id: string }[];
      // A pair with someone who has left the group is no use, and drawing with it would be refused.
      d.rules = rules.filter((r) => members.includes(r.a_id) && members.includes(r.b_id)).map((r): [Person, Person] => [person(db, r.a_id), person(db, r.b_id)]);
    }
    out.push(d);
  }
  return out;
}
