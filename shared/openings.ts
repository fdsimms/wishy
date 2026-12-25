// Something wrapped in Wishy for its person to open there on the day: a gift card's code, a link, or a note.
// The gift itself is an ordinary one (a claim); this is what's inside it. Used by the server and the app.

export type OpeningKind = "card" | "link" | "note";
export const OPENING_KINDS: readonly OpeningKind[] = ["card", "link", "note"];

export interface Inside {
  kind: OpeningKind;
  /** The store a gift card is for, or what the link or the note is giving. */
  what: string;
  /** A gift card's amount as its giver typed it ("$50"), or "". */
  amount: string;
  /** A gift card's code. "" for the others. */
  code: string;
  /** Where a link goes, or where to use a gift card ("" when its giver didn't say). "" for a note. */
  link: string;
  /** How many times a link or a note can be used (a book of 10 vouchers). Left out when it's once. */
  uses?: number;
  /** A few words from the giver, or "". */
  note: string;
}

export const WHAT_MAX = 60;
export const AMOUNT_MAX = 12;
export const CODE_MAX = 100;
export const LINK_MAX = 2000;
export const INSIDE_NOTE_MAX = 300;

/** Days after a gift's day before its giver can remind its person to open it, and between two reminders. */
export const REMIND_AFTER = 7;

/** An amount typed as a bare number is dollars, like every other price in Wishy. */
export const cleanAmount = (s: string) => (/^\d[\d,]*(\.\d{1,2})?$/.test(s) ? `$${s}` : s);

/** What an amount is in cents, or null when it isn't dollars ("20 €", "3 months"). */
export function amountCents(amount: string): number | null {
  const m = /^\$\s?(\d[\d,]*)(?:\.(\d{1,2}))?$/.exec(amount);
  if (!m) return null;
  const cents = Number(m[1].replace(/,/g, "")) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
  return cents <= 100_000_00 ? cents : null;
}

/** What the gift is called in its giver's shopping: "$50 Garden Barn gift card", or what the link or the note is. */
export function insideTitle(i: Pick<Inside, "kind" | "what" | "amount">): string {
  if (i.kind !== "card") return i.what;
  const card = /\b(gift ?card|voucher|certificate)$/i.test(i.what) ? i.what : `${i.what} gift card`;
  return `${i.amount} ${card}`.trim();
}
