import type { Person } from "./types.ts";

// Everyone has a wrapping paper: it's on their list, and on the gifts people get them, so a person is
// recognized by it before their name is read. The server gives a new person the paper fewest people have, so
// two people in a family rarely get the same one, and anyone can pick another. The patterns are drawn in
// web/src/papers.tsx, by these ids.

export type RibbonId = "green" | "yellow" | "orange" | "navy" | "red" | "white";

/** Every paper, in the order the picker shows them, with the ribbon it comes with. An id is stored in the database, so one is never renamed. */
export const PAPERS = [
  { id: "stars", label: "Pink stars", ribbon: "green" },
  { id: "sprigs", label: "Green sprigs", ribbon: "yellow" },
  { id: "stripes", label: "Navy stripes", ribbon: "orange" },
  { id: "dots", label: "Orange dots", ribbon: "navy" },
  { id: "gingham", label: "Red gingham", ribbon: "green" },
  { id: "scallops", label: "Lilac scallops", ribbon: "yellow" },
  { id: "zigzag", label: "Blue zigzag", ribbon: "orange" },
  { id: "trees", label: "Fir trees", ribbon: "red" },
  { id: "moons", label: "Moons", ribbon: "orange" },
  { id: "check", label: "Black and white check", ribbon: "red" },
  { id: "lemons", label: "Lemons", ribbon: "navy" },
  { id: "waves", label: "Coral waves", ribbon: "white" },
] as const satisfies readonly { id: string; label: string; ribbon: RibbonId }[];
export type PaperId = (typeof PAPERS)[number]["id"];

export const RIBBONS: { id: RibbonId; label: string }[] = [
  { id: "green", label: "Green" },
  { id: "yellow", label: "Yellow" },
  { id: "orange", label: "Orange" },
  { id: "navy", label: "Navy" },
  { id: "red", label: "Red" },
  { id: "white", label: "White" },
];

export const isPaper = (v: unknown): v is PaperId => PAPERS.some((p) => p.id === v);
export const isRibbon = (v: unknown): v is RibbonId => RIBBONS.some((r) => r.id === v);

/**
 * A person's paper and ribbon. Falls back to a paper picked by their id for someone without one: an answer
 * the app kept from before papers, or a made-up person in the tour.
 */
export function wrappingOf(person: Pick<Person, "id" | "paper" | "ribbon">): { paper: PaperId; ribbon: RibbonId } {
  let h = 2166136261;
  for (const c of person.id) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  const paper = PAPERS.find((p) => p.id === person.paper) ?? PAPERS[(h >>> 0) % PAPERS.length];
  return { paper: paper.id, ribbon: isRibbon(person.ribbon) ? person.ribbon : paper.ribbon };
}
