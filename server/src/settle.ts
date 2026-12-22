import { type DB, newId, tx } from "./db.ts";
import { HttpError } from "./errors.ts";
import { giversOf, person } from "./views.ts";
import type { Owed, Person } from "../../shared/types.ts";

// Settling up a gift several people split. Each giver says what they put in (claim_put_in); whoever said
// nothing put in nothing. Everyone's fair share is an equal part of what was put in altogether, so whoever put
// in more than theirs is owed the difference by whoever put in less. Only the givers of a gift ever see any of
// this: it's on Your shopping and in the gift's Details, never on a list, so the person it's for can't.

/** What each giver of a split gift said they put in, in the givers' order. Empty for a gift nobody is splitting. */
export function putInOf(db: DB, claimId: string): { person: Person; cents: number | null }[] {
  const givers = giversOf(db, claimId);
  if (givers.length < 2) return [];
  const said = new Map((db.prepare("SELECT user_id, cents FROM claim_put_in WHERE claim_id = ?").all(claimId) as { user_id: string; cents: number }[]).map((r) => [r.user_id, r.cents]));
  return givers.map((p) => ({ person: p, cents: said.get(p.id) ?? null }));
}

/**
 * Says what this giver put into a split gift (null takes it back), then makes the gift's total paid the sum of
 * what everyone has said, or nothing when nobody has. Called inside updateClaim, which has already checked
 * that they're a giver and that the gift is bought.
 */
export function setPutIn(db: DB, userId: string, claimId: string, cents: number | null) {
  if (giversOf(db, claimId).length < 2) throw new HttpError(400, "Only a gift you're splitting with someone has amounts to settle up.");
  if (cents == null) db.prepare("DELETE FROM claim_put_in WHERE claim_id = ? AND user_id = ?").run(claimId, userId);
  else db.prepare("INSERT INTO claim_put_in (claim_id, user_id, cents) VALUES (?, ?, ?) ON CONFLICT (claim_id, user_id) DO UPDATE SET cents = excluded.cents").run(claimId, userId, cents);
  totalFromPutIn(db, claimId);
}

/** Takes someone who's off a gift out of what was put in. The gift's total is then what the others said, or nothing when nobody did. */
export function dropPutIn(db: DB, userId: string, claimId: string) {
  const { changes } = db.prepare("DELETE FROM claim_put_in WHERE claim_id = ? AND user_id = ?").run(claimId, userId);
  if (!changes) return;
  db.prepare("UPDATE claims SET paid_cents = NULL WHERE id = ?").run(claimId);
  totalFromPutIn(db, claimId);
}

/** Makes paid_cents the sum of what the givers said they put in. Leaves it alone when nobody has said. */
function totalFromPutIn(db: DB, claimId: string) {
  const { n, total } = db.prepare("SELECT COUNT(*) AS n, SUM(cents) AS total FROM claim_put_in WHERE claim_id = ?").get(claimId) as { n: number; total: number | null };
  if (n > 0) db.prepare("UPDATE claims SET paid_cents = ? WHERE id = ?").run(total, claimId);
}

/**
 * Who owes this person, and whom they owe, across every gift they split, after what's been paid back.
 * cents > 0: they owe you; cents < 0: you owe them. People you're even with aren't listed.
 *
 * Within one gift, each person who put in less than their share owes each person who put in more, in
 * proportion to how far over their share each of those is. That's the same answer as "pay whoever's out of
 * pocket" when two people split, and spreads it fairly when three or more did.
 */
export function owedOf(db: DB, userId: string): Owed[] {
  const owed = new Map<string, number>(); // other person's id -> cents they owe you (negative: you owe them)
  const add = (other: string, c: number) => owed.set(other, (owed.get(other) ?? 0) + c);
  const claims = db
    .prepare(
      `SELECT DISTINCT g.claim_id FROM claim_givers g
       WHERE g.user_id = ? AND EXISTS (SELECT 1 FROM claim_put_in p WHERE p.claim_id = g.claim_id)
         AND (SELECT COUNT(*) FROM claim_givers g2 WHERE g2.claim_id = g.claim_id) > 1`,
    )
    .all(userId) as { claim_id: string }[];
  for (const { claim_id } of claims) {
    const people = putInOf(db, claim_id);
    const total = people.reduce((n, p) => n + (p.cents ?? 0), 0);
    const share = total / people.length;
    const over = people.map((p) => ({ id: p.person.id, by: (p.cents ?? 0) - share }));
    const ahead = over.filter((o) => o.by > 0).reduce((n, o) => n + o.by, 0);
    if (ahead <= 0) continue;
    const me = over.find((o) => o.id === userId)!;
    for (const o of over) {
      if (o.id === userId) continue;
      // They're behind and I'm ahead: they owe me my part of their shortfall. And the other way round.
      if (o.by < 0 && me.by > 0) add(o.id, (-o.by * me.by) / ahead);
      if (me.by < 0 && o.by > 0) add(o.id, -((-me.by * o.by) / ahead));
    }
  }
  for (const s of db.prepare("SELECT from_id, to_id, cents FROM settlements WHERE from_id = ? OR to_id = ?").all(userId, userId) as { from_id: string; to_id: string; cents: number }[]) {
    // Paid back to me: they owe me that much less. Paid back by me: I owe them that much less.
    if (s.to_id === userId) add(s.from_id, -s.cents);
    else add(s.to_id, s.cents);
  }
  return [...owed]
    // Rounded by size, so both people see the same number of cents (Math.round takes -0.5 up, not away from 0).
    .map(([id, c]) => ({ id, cents: Math.sign(c) * Math.round(Math.abs(c)) }))
    .filter((o) => o.cents !== 0)
    .map((o) => ({ person: person(db, o.id), cents: o.cents }))
    .sort((a, b) => a.person.name.localeCompare(b.person.name, undefined, { sensitivity: "base" }));
}

/** Records that whatever is owed between this person and another has been paid back. Either of them can say so. */
export function settleUp(db: DB, userId: string, otherId: string, at: Date) {
  tx(db, () => {
    const o = owedOf(db, userId).find((x) => x.person.id === otherId);
    if (!o) throw new HttpError(400, "Nothing is owed between you two. Someone may have just marked it as paid back.");
    const [from, to] = o.cents > 0 ? [otherId, userId] : [userId, otherId];
    db.prepare("INSERT INTO settlements (id, from_id, to_id, cents, at) VALUES (?, ?, ?, ?, ?)").run(newId(), from, to, Math.abs(o.cents), at.toISOString());
  });
}
