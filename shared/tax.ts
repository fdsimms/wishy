// Adding sales tax to a price, for the gift sheet's tax calculator. No dependencies, so the app and the tests share it.

/** The most a tax rate box takes, in percent. Anything higher is a typo. */
export const MAX_TAX_RATE = 30;

/** "8.25" or "8.25%" to a percent; null for blank; undefined when it isn't a rate. */
export function parseRate(s: string): number | null | undefined {
  const t = s.trim().replace(/%$/, "").trim();
  if (!t) return null;
  if (!/^\d+(\.\d{1,3})?$/.test(t)) return undefined;
  const rate = parseFloat(t);
  return rate > MAX_TAX_RATE ? undefined : rate;
}

/** A price in cents with a rate in percent added on, the tax rounded to the nearest cent. */
export function addTax(cents: number, ratePercent: number): { taxCents: number; totalCents: number } {
  const taxCents = Math.round((cents * ratePercent) / 100);
  return { taxCents, totalCents: cents + taxCents };
}
