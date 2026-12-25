// Gift cards, vouchers and anything else someone was given to use later, kept together with how to use each one.
// Used by the server and the app.
import type { Person } from "./types.ts";

/** What's left to use: dollars ("money"), a number of uses (a book of 10 vouchers), or one use ("once"). */
export type CardKind = "money" | "uses" | "once";
export const CARD_KINDS: readonly CardKind[] = ["money", "uses", "once"];

export interface Card {
  id: string;
  title: string;
  kind: CardKind;
  /** Cents for "money", how many for "uses", and 1 or 0 for "once". 0 is used up. */
  left: number;
  /** The last day it can be used, or null when it doesn't say. */
  useBy: string | null;
  /** Who gave it, or "". */
  from: string;
  /** The day the last of it was used. */
  usedUpOn: string | null;
  /** Everyone else who has it too: they all see the same one, and what's left on it. */
  others: Person[];
}

/** One you added for someone else. You can correct what you put in it, and aren't told how much of it they've used. */
export interface AddedCard {
  id: string;
  title: string;
  useBy: string | null;
  for: Person[];
}

export interface CardsView {
  cards: Card[];
  added: AddedCard[];
}

/** How to use it. Encrypted in the database, and only ever sent when someone who has it opens it (server/src/cards.ts). */
export interface CardInside {
  code: string;
  link: string;
  note: string;
}

/** What opening one answers with: how to use it, and the ids of its photos, each asked for by itself. */
export interface CardOpened {
  inside: CardInside;
  photos: string[];
}

/** Photos of one card or voucher: the front, the back, and a few of what's in a book. */
export const PHOTOS_MAX = 6;
export const CARD_TITLE_MAX = 100;
export const CARD_FROM_MAX = 60;
export const CARD_NOTE_MAX = 1000;
export const USES_MAX = 999;
export const MONEY_MAX = 100_000_00;
