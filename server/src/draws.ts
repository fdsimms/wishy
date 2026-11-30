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
      const hat = [...people];
      for (let i = hat.length - 1; i > 0; i--) {
        const j = randomInt(i + 1);
        [hat[i], hat[j]] = [hat[j], hat[i]];
      }
      const ok = people.every((g, i) => hat[i] !== g && !rules.has(pairKey(g, hat[i])) && !(avoidLast && last.get(g) === hat[i]));
      if (ok) return new Map(people.map((g, i) => [g, hat[i]]));
    }
    return null;
  };
  return tryWith(true) ?? tryWith(false);
}

function ownedGroupRow(db: DB, userId: string, groupId: string) {
  const g = db.prepare("SELECT id, name, owner_id FROM groups WHERE id = ?").get(groupId) as { id: string; name: string; owner_id: string } | undefined;
  if (!g || g.owner_id !== userId) throw new HttpError(404, "That group doesn't exist anymore.");
  return g;
}

/**
 * Draws names in a group for this Christmas, or draws again. `rules` replaces the pairs who shouldn't
 * draw each other. Returns, for each person, whom they drew, for the emails.
 */
export function runDraw(db: DB, userId: string, groupId: string, body: Record<string, unknown>, season: number, now: string) {
  const g = ownedGroupRow(db, userId, groupId);
  const people = membersOf(db, groupId);
  if (people.length < 3) throw new HttpError(400, "Drawing names needs at least 3 people in the group.");
  const budget = text(body.budget, "What to spend", 60);
  const rulesIn = Array.isArray(body.rules) ? body.rules : [];
  const rules: [string, string][] = [];
  for (const r of rulesIn) {
    const [a, b] = Array.isArray(r) ? r.map(String) : [];
    if (!a || !b || a === b || !people.includes(a) || !people.includes(b)) throw new HttpError(400, "Each pair should be two different people in the group.");
    rules.push(a < b ? [a, b] : [b, a]);
  }
  const last = db
    .prepare("SELECT p.giver_id, p.receiver_id FROM draw_pairs p JOIN draws d ON d.id = p.draw_id WHERE d.group_id = ? AND d.season = ?")
    .all(groupId, season - 1) as { giver_id: string; receiver_id: string }[];
  const pairs = drawNames(people, new Set(rules.map(([a, b]) => pairKey(a, b))), new Map(last.map((r) => [r.giver_id, r.receiver_id])));
  if (!pairs) throw new HttpError(400, "There's no way to draw names with those pairs. Take one or two pairs off and try again.");
  return tx(db, () => {
    db.prepare("DELETE FROM draw_rules WHERE group_id = ?").run(groupId);
    for (const [a, b] of rules) db.prepare("INSERT OR IGNORE INTO draw_rules (group_id, a_id, b_id) VALUES (?, ?, ?)").run(groupId, a, b);
    db.prepare("DELETE FROM draws WHERE group_id = ? AND season = ?").run(groupId, season);
    const id = newId();
    db.prepare("INSERT INTO draws (id, group_id, season, budget, created_at) VALUES (?, ?, ?, ?, ?)").run(id, groupId, season, budget, now);
    for (const [giver, receiver] of pairs) db.prepare("INSERT INTO draw_pairs (draw_id, giver_id, receiver_id) VALUES (?, ?, ?)").run(id, giver, receiver);
    return { group: g, budget, pairs };
  });
}

export function cancelDraw(db: DB, userId: string, groupId: string, season: number) {
  ownedGroupRow(db, userId, groupId);
  db.prepare("DELETE FROM draws WHERE group_id = ? AND season = ?").run(groupId, season);
}

/** This Christmas's drawings in the groups this person is in, and in the ones they made (which they can run). */
export function drawsOf(db: DB, userId: string, season: number): Draw[] {
  const groups = db
    .prepare(
      `SELECT g.id, g.name, g.owner_id FROM groups g
       WHERE g.owner_id = ? OR g.id IN (SELECT group_id FROM group_members WHERE user_id = ?) ORDER BY g.name`,
    )
    .all(userId, userId) as { id: string; name: string; owner_id: string }[];
  const out: Draw[] = [];
  for (const g of groups) {
    const mine = g.owner_id === userId;
    const draw = db.prepare("SELECT id, budget FROM draws WHERE group_id = ? AND season = ?").get(g.id, season) as { id: string; budget: string } | undefined;
    if (!draw && !mine) continue;
    const people = membersOf(db, g.id).map((id) => person(db, id));
    const d: Draw = { group: { id: g.id, name: g.name }, mine, drawn: !!draw, budget: draw?.budget ?? "", people };
    if (draw) {
      // Only the asker's own row.
      const row = db.prepare("SELECT receiver_id FROM draw_pairs WHERE draw_id = ? AND giver_id = ?").get(draw.id, userId) as { receiver_id: string } | undefined;
      if (row) d.drew = { ...person(db, row.receiver_id), listId: giftableList(db, userId, row.receiver_id) };
    }
    if (mine) {
      const rules = db.prepare("SELECT a_id, b_id FROM draw_rules WHERE group_id = ? ORDER BY rowid").all(g.id) as { a_id: string; b_id: string }[];
      d.rules = rules.map((r): [Person, Person] => [person(db, r.a_id), person(db, r.b_id)]);
    }
    out.push(d);
  }
  return out;
}
