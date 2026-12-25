import type { OccasionChoice } from "./types.ts";

/**
 * How many days off the next occasion can be and still be what a gift is taken to be for. On December 26 the next Christmas is
 * 364 days away, and a gift taken to be for it would stay a secret for a year.
 */
export const SOON_DAYS = 183;

/** The occasion a gift is for unless someone says otherwise: the next one (`choices` is soonest first), or none when it's too far off. */
export function comingUp(choices: OccasionChoice[], today: string): OccasionChoice | undefined {
  const next = choices[0];
  return next && Date.parse(next.date) - Date.parse(today) <= SOON_DAYS * 86400000 ? next : undefined;
}
