// Every person has a list for the current Christmas, and it rolls over to the next one afterward.
// A "season" is the Christmas a list is for, named by its year: Christmas 2026 runs until the
// reveal date, December 26, and the day after starts 2027's.

/** The Christmas a date belongs to: December 26 starts the next one. `ymd` is a date like "2026-12-01". */
export function currentSeason(ymd: string): number {
  const year = Number(ymd.slice(0, 4));
  return ymd >= `${year}-12-26` ? year + 1 : year;
}

/**
 * Which Christmas a list is for. A reveal date in December belongs to that year's Christmas and one
 * from January to November to the Christmas before it. A list that never reveals goes by the day it
 * was made.
 */
export function listSeason(revealOn: string | null, createdYmd: string): number {
  if (!revealOn) return currentSeason(createdYmd);
  const year = Number(revealOn.slice(0, 4));
  return Number(revealOn.slice(5, 7)) === 12 ? year : year - 1;
}

export const seasonTitle = (season: number) => `Christmas ${season}`;
export const seasonRevealOn = (season: number) => `${season}-12-26`;

/** A list's name for a later Christmas: "Christmas 2026" becomes "Christmas 2027"; a name with no year gets one. */
export function titleForSeason(title: string, season: number): string {
  const m = /\b(20\d\d)\b/.exec(title);
  return (m ? title.replace(m[1], String(season)) : `${title} ${season}`).slice(0, 80);
}

/** A reveal date moved forward by some years, keeping its month and day. */
export const revealOnForSeason = (revealOn: string | null, years: number) =>
  revealOn ? `${Number(revealOn.slice(0, 4)) + years}${revealOn.slice(4)}` : null;
