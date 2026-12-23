import type { DB } from "./db.ts";
import { PAPERS } from "../../shared/papers.ts";

/** The paper for someone new: one the fewest people have, the first of those in the picker's order. */
export function nextPaper(db: DB): string {
  const rows = db.prepare("SELECT paper, COUNT(*) AS n FROM users GROUP BY paper").all() as { paper: string; n: number }[];
  const used = new Map(rows.map((r) => [r.paper, r.n]));
  return [...PAPERS].sort((a, b) => (used.get(a.id) ?? 0) - (used.get(b.id) ?? 0))[0].id;
}
