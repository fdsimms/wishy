// The shapes the API returns, shared by the server and the web app.

import type { PaperId, RibbonId } from "./papers.ts";
import type { Pronouns } from "./pronouns.ts";

export type Priority = "really" | "like" | "idea";
export type ClaimStatus = "getting" | "bought";
/**
 * Where a bought gift is. Each way of getting a gift (`How`) has its own steps, in order, in `STAGES`:
 * "arrived" is a gift ordered online that came, "bought" one bought in a store, "making" and "made"
 * one the giver is making themselves.
 */
export type Stage = "ordered" | "arrived" | "bought" | "making" | "made" | "wrapped";
/** How the giver is getting a gift: ordering it online, buying it in a store, or making it themselves. */
export type How = "online" | "store" | "made";
export const HOWS: How[] = ["online", "store", "made"];
/** The steps a bought gift goes through, for each way of getting it. Every way ends at "wrapped". */
export const STAGES: Record<How, Stage[]> = {
  online: ["ordered", "arrived", "wrapped"],
  store: ["bought", "wrapped"],
  made: ["making", "made", "wrapped"],
};
/**
 * The step a gift moves to when the giver changes how they're getting it: wrapped stays wrapped, a gift
 * on its way or being made goes to the new way's first step, and one already in hand to the step
 * before wrapped.
 */
export function stageFor(how: How, stage: Stage): Stage {
  const steps = STAGES[how];
  if (steps.includes(stage)) return stage;
  if (stage === "ordered" || stage === "making") return steps[0];
  return stage === "wrapped" ? "wrapped" : steps[steps.length - 2];
}

/** What kind of thing an item is, so a list can be filtered ("just the books"). The label is what people read. */
export const CATEGORIES = [
  { id: "book", label: "Book" },
  { id: "clothing", label: "Clothing" },
  { id: "toy", label: "Toy or game" },
  { id: "electronics", label: "Electronics" },
  { id: "home", label: "Home" },
  { id: "kitchen", label: "Kitchen" },
  { id: "beauty", label: "Health and beauty" },
  { id: "outdoors", label: "Sports and outdoors" },
  { id: "giftcard", label: "Gift card" },
  { id: "experience", label: "Experience" },
  { id: "other", label: "Other" },
] as const;
export type Category = (typeof CATEGORIES)[number]["id"];
/** A category from the list above (its id), or one the person typed themselves (the words they used). "" is no category. */
export type MaybeCategory = string;
/** The longest a category someone types can be. */
export const CATEGORY_MAX = 30;
const CATEGORY_LABEL: Record<string, string> = Object.fromEntries(CATEGORIES.map((c) => [c.id, c.label]));
/** What people read for a category: the list's label, or the person's own words. */
export const categoryLabel = (category: MaybeCategory) => CATEGORY_LABEL[category] ?? category;

export interface Person {
  id: string;
  name: string;
  /** Their wrapping paper, and its ribbon when they've picked one. Read with `wrappingOf` (papers.ts), which covers an answer saved before there were any. */
  paper?: PaperId;
  ribbon?: RibbonId;
  /** Someone who doesn't use Wishy themselves; others look after their list. Only set in /api/people. */
  kept?: true;
}

export interface Me extends Person {
  email: string;
  /** False until they've picked a name on first sign-in. */
  named: boolean;
  /** What the person who invited them called them, to start the name prompt with. */
  suggestedName?: string;
  /** True once they've closed the tour of how Wishy works, which opens by itself until then. */
  tourSeen: boolean;
  /** They get reminder emails in November and December. */
  reminders: boolean;
  /** They've set a password, so they can sign in with it instead of an emailed link. */
  hasPassword: boolean;
  /** Their own list for this Christmas, for the tab bar's "My list". Absent when they have none yet, or several. */
  myList?: string;
}

export interface Link {
  url: string;
  label: string;
}

export interface Claim {
  id: string;
  givers: Person[];
  qty: number;
  status: ClaimStatus;
  /** Where a bought gift is. Only on your own gifts; null on everyone else's. */
  stage: Stage | null;
  /** How you're getting it. Only on your own gifts; null on everyone else's. */
  how: How | null;
  /** What you paid in total, if you said. Only on your own gifts; null on everyone else's. */
  paidCents: number | null;
  /** A tracking number or link. Only on your own gifts; empty on everyone else's. */
  tracking: string;
  mine: boolean;
  /** What it's for ("Birthday"), or "" for a day the giver picked. */
  forName: string;
  /** The first day the person it's for sees it, or null for never. */
  revealOn: string | null;
}

/** An occasion someone added besides their birthday and Christmas, like a wedding or an anniversary. */
export interface Occasion {
  id: string;
  name: string;
  /** YYYY-MM-DD. For a yearly one, only the month and day matter. */
  date: string;
  yearly: boolean;
}

/** Something coming up that a gift can be for: "birthday", "christmas" or an occasion's id, and its next date. */
export interface OccasionChoice {
  key: string;
  name: string;
  date: string;
}

/** A person's dates as they edit them. birthday is "MM-DD", or "" when they haven't said. */
export interface OccasionSettings {
  birthday: string;
  christmas: boolean;
  custom: Occasion[];
}

/** A gift the list's owner has been given, once its date has come. */
export interface ReceivedGift {
  claimId: string;
  title: string;
  /** From the wish it was, for its picture. Both "" for a gift that wasn't on the list. */
  category: MaybeCategory;
  image: string;
  givers: Person[];
  /** What it was for ("Birthday"), or "" for a day the giver picked. */
  forName: string;
  /** YYYY-MM-DD the owner could first see it. */
  revealOn: string;
  thanked: boolean;
  /**
   * Set when it's something to open in Wishy: a gift card's code, a link or a note (server/src/openings.ts). Until it's
   * opened, `title`, `category` and `image` are "": all they're told is who it's from. What's inside is never here.
   */
  opening?: { opened: boolean };
}

export interface Item {
  id: string;
  title: string;
  notes: string;
  priceCents: number | null;
  priority: Priority;
  /** What kind of thing it is, or "" when the owner didn't say. */
  category: MaybeCategory;
  qty: number;
  /** "Any book by this author": more than one person can get it, so it's never used up. */
  openEnded: boolean;
  /** The owner only wants this exact one (this model, color, size), so gifters shouldn't swap in something similar. */
  exact: boolean;
  links: Link[];
  /** A picture of it (an https address on the store's site), or "" for none. */
  image: string;
  /** An emoji icon from an earlier version of the app. Kept, but no longer shown. */
  emoji: string;
  /** For the owner only, when they've kept this item from some people: the people it's for, who are the only ones who see it. Absent when everyone does. */
  onlyFor?: Person[];
  /** For the owner only: an idea they're still working out. Nobody else sees it. Absent on everything else. */
  draft?: true;
  /**
   * Set when the item is on two people's lists (partners). `with` is the owner of the other list it's on,
   * and `hosted` is true when it began on this list, which is the one that can change who sees it.
   */
  shared?: { with: Person; hosted: boolean };
  /** Gifts for it that haven't reached their date. Never present for the list's owner. */
  claims?: Claim[];
}

export interface OffListGift {
  id: string;
  title: string;
  priceCents: number | null;
  /** What the viewer paid in total, only for a gift they are giving and have bought. */
  paidCents?: number | null;
  /** Where it is, how it's being got and its tracking: only for a gift the viewer is giving, like `Claim`'s. */
  stage?: Stage | null;
  how?: How | null;
  tracking?: string;
  note: string;
  givers: Person[];
  status: ClaimStatus;
  mine: boolean;
  /** For a gift for more than one person: the others it is for, besides this list's owner. */
  alsoFor?: Person[];
  /** Its givers keep it to themselves ("Only me"): nobody else giving to these people sees it. Only sent to its givers. */
  private?: true;
  /** What it's for ("Birthday"), or "" for a day the giver picked. */
  forName: string;
  /** The first day the person it's for sees it, or null for never. */
  revealOn: string | null;
}

export interface Idea {
  id: string;
  title: string;
  url: string;
  priceCents: number | null;
  note: string;
  suggestedBy: Person;
  mine: boolean;
}

export interface Comment {
  id: string;
  author: Person;
  body: string;
  /** ISO timestamp. */
  createdAt: string;
  mine: boolean;
  /** Someone else wrote it since this person last opened the list. */
  isNew: boolean;
}

/**
 * What a person can say about their sizes and likes, in the order the sheet and the list show them. A key is
 * also its column on `users` (`about_<key>`), so a new field needs a migration and an entry here, nothing else.
 * "sizes" and "likes" are the free text this started as, kept as "Other sizes" and "Other likes".
 */
export const ABOUT_FIELDS = [
  { key: "shirt", group: "sizes", label: "Shirt", hint: "e.g. M", max: 40 },
  { key: "pants", group: "sizes", label: "Pants", hint: "e.g. 32 x 30", max: 40 },
  { key: "shoes", group: "sizes", label: "Shoes", hint: "e.g. 9", max: 40 },
  { key: "jacket", group: "sizes", label: "Jacket or coat", hint: "e.g. L", max: 40 },
  { key: "ring", group: "sizes", label: "Ring", hint: "e.g. 7", max: 40 },
  { key: "sizes", group: "sizes", label: "Other sizes", hint: "e.g. Hat 7 1/4, gloves S", max: 300, long: true },
  { key: "colors", group: "likes", label: "Favorite colors", hint: "e.g. Green, blue", max: 100 },
  { key: "interests", group: "likes", label: "Hobbies and interests", hint: "e.g. Birds, mystery novels", max: 200 },
  { key: "stores", group: "likes", label: "Favorite stores", hint: "e.g. Target, Barnes & Noble", max: 200 },
  { key: "likes", group: "likes", label: "Other likes", hint: "", max: 300, long: true },
  { key: "avoid", group: "avoid", label: "Please don't get", hint: "e.g. Mugs, candles. I'm allergic to wool.", max: 300, long: true },
] as const;

export type AboutKey = (typeof ABOUT_FIELDS)[number]["key"];

/** A person's sizes and what they like and don't. Each is "" when they haven't said. */
export type About = Record<AboutKey, string>;

/** What you've said about buying for a list. Only you ever see it: never the list's owner or the other gifters. */
export interface BuyingStatus {
  /** You asked to be emailed when new things go on the list. */
  watching: boolean;
  /** You said you're done buying for them. No emails while this is on. */
  done: boolean;
}

export interface ListView {
  id: string;
  title: string;
  owner: Person;
  isOwner: boolean;
  /** True for anyone but the list's owner: they see who's getting what, the gifts not on the list and the ideas. */
  seesGifts: boolean;
  /** What's coming up for the list's person, soonest first: what a gift can be for. */
  occasions: OccasionChoice[];
  /** For whoever changes the list: its person's birthday, Christmas and other occasions. */
  dates?: OccasionSettings;
  /** Something can be wrapped for its person to open in Wishy: they use it themselves, and it isn't your own list. */
  canWrap?: true;
  /** For the owner only: what they've been given, once each gift's day has come. Newest first. */
  received?: ReceivedGift[];
  /** The list's person's sizes and likes, for anyone getting them a gift. */
  about: About;
  /** The list's person's pronouns. Shown in their sizes and likes sheet. */
  pronouns: Pronouns;
  /**
   * The owner sees everyone it's shared with; a gifter sees the other gifters. Someone who looks after the
   * list sees everyone else it's shared with, and `keeper` marks the others who look after it too.
   */
  people: (Person & { viaGroup?: string; keeper?: true })[];
  /**
   * You look after this list for its owner, who doesn't use Wishy themselves: you can change it and share it
   * like an owner, and you see what's been bought like everyone else. Absent otherwise.
   */
  keeper?: true;
  /** On a list you look after: the address you offered it to, if it's waiting to be accepted. */
  offeredTo?: string;
  /** The groups you and the list's owner are both in. Always empty on your own list. */
  ownerGroups: string[];
  /** For whoever changes the list: the partner whose list an item here can also go on. Absent without one. */
  partner?: Person;
  /** Your own watching and done-buying choices. Absent on your own list. */
  buying?: BuyingStatus;
  items: Item[];
  offList?: OffListGift[];
  ideas?: Idea[];
  /** The ideas you're keeping just for yourself about this list's owner. Absent on your own list. */
  saved?: SavedIdea[];
  /** The gifts you're giving from this list (wishes and gifts not on it), as Your shopping shows them. Absent on your own list. */
  myGifts?: ShoppingGift[];
  /** Your own budget for this list's person, null for none. Only you see it. Absent on your own list. */
  budgetCents?: number | null;
  /** Comments between gifters. Never present for the list's owner, even after the reveal date. */
  comments?: Comment[];
}

export interface HomeView {
  /** itemCount is what's on the list for others to see; draftCount is the owner's own drafts. */
  mine: { id: string; title: string; itemCount: number; draftCount: number; viewerCount: number }[];
  shared: {
    id: string;
    title: string;
    owner: Person;
    itemCount: number;
    availableCount: number;
    newComments: number;
    /** Their next occasion, if any. */
    next?: OccasionChoice;
    /** You said you're done buying for them. */
    done: boolean;
    /** The names of the groups you and the list's owner are both in. Empty when there are none. */
    groups: string[];
    /** You look after this list for its owner. */
    keeper: boolean;
    /** How many gifts you're giving from this list. */
    myGifts: number;
    /** How many of those gifts you haven't bought yet. */
    notBought: number;
    /** Your own budget for this list's person, null for none (and for a list from an earlier Christmas). Only you see it. */
    budgetCents: number | null;
    /** What this Christmas's gifts for this person come to, your share only. */
    spentCents: number;
  }[];
  /** Your own gifts. `parcels` is each of them: who it's for and how far along it is. */
  shopping: { gifts: number; people: number; notBought: number; saved: number; parcels: { for: Person; step: "picked" | "bought" | "wrapped" }[] };
  /** How many gift cards and vouchers you have with something left on them (server/src/cards.ts). */
  cardsToUse: number;
  /** What's coming up for you and the people whose lists you can see, soonest first. */
  upcoming: (OccasionChoice & { person: Person; listId: string; mine: boolean; myGifts: number })[];
  /** Lists someone has been keeping for you, waiting for you to take them over. */
  offers: { personId: string; name: string; from: string }[];
  /** The person whose lists share items with yours, or a request waiting on either of you. Absent when there is none. */
  partner?: Partner;
  /** Gifts waiting for you to open them in Wishy, from their day on. Absent when there are none. */
  toOpen?: ReceivedGift[];
}

/** Two people who can put an item on both their lists. `asked`: you asked and they haven't answered. `invited`: they asked you. */
export interface Partner {
  person: Person;
  state: "linked" | "asked" | "invited";
}

export interface ShoppingGift {
  claimId: string;
  listId: string;
  /** The wish it's for. Absent for a gift not on the list, and for a wish that isn't on it (or isn't shown to you) anymore. */
  itemId?: string;
  for: Person;
  /** For a gift for more than one person (a gift for both Mom and Dad, or the whole family): the others, besides `for`. */
  alsoFor?: Person[];
  title: string;
  /** The category the owner gave the item. "" for a gift that wasn't on the list. */
  category: MaybeCategory;
  /** The wish's picture, or "" for none. */
  image: string;
  /** What it's for ("Birthday"), or "" for a day the giver picked. */
  forName: string;
  /** The first day the person it's for sees it, or null for never. */
  revealOn: string | null;
  /** What you paid if you said, otherwise the price on the list. */
  priceCents: number | null;
  /** The price before anything was paid: the wish's price for as many as you're getting, or the price given for a gift not on the list. */
  listPriceCents: number | null;
  /** What you paid in total, if you said. */
  paidCents: number | null;
  /** The price split evenly between everyone splitting it. */
  myShareCents: number | null;
  /** For a gift you're splitting: what each of you said you put in (null: hasn't said), you included. Absent otherwise. */
  putIn?: { person: Person; cents: number | null }[];
  with: Person[];
  status: ClaimStatus;
  stage: Stage | null;
  how: How;
  /** A tracking number or link, or empty. */
  tracking: string;
  offList: boolean;
  /** For a gift not on the list, the note the other gifters see. "" otherwise. */
  note: string;
  /** A gift not on the list that its givers keep to themselves ("Only me"): nobody else giving to these people sees it. */
  private: boolean;
  /** The owner took it off their list after this was claimed. */
  removed: boolean;
  /**
   * Set when it's something for its person to open in Wishy on `revealOn` (server/src/openings.ts). `mine`: you wrapped it,
   * so you can change what's inside until it's opened. What's inside is never here.
   */
  opening?: { mine: boolean; openedOn: string | null; remindedOn: string | null };
  /** Something to open could be put in it: it's for one person, who uses Wishy themselves. */
  canWrap?: true;
}

export interface LinkPreview {
  title: string;
  priceCents: number | null;
  /** The page's main picture, an https address, or null. */
  image: string | null;
  /** Whether the store says it's in stock. Absent when the page doesn't say. */
  available?: boolean;
}

/** What "Check price now" finds on an item's link, without changing the item. */
export interface PriceCheck {
  priceCents: number | null;
  available?: boolean;
}

export interface Group {
  id: string;
  name: string;
  /** Everyone in it except its owner. */
  members: Person[];
  owner: Person;
  /** True when you made it, and so can change or delete it. Otherwise you can only leave it. */
  mine: boolean;
  /** Everyone in it, owner included, sees each other's lists (and new ones) without being asked. */
  autoShare: boolean;
  /** You were put in this group and haven't said yes: you see its lists, and yours aren't shared with it yet. */
  asked?: true;
}

/**
 * Drawing names in a group, for an occasion. Everyone in the group sees whom they drew and nobody
 * else's, not even whoever runs it.
 */
export interface Draw {
  group: { id: string; name: string };
  /** You made the group, so you run the drawing. */
  mine: boolean;
  /** Whoever made the group. */
  runBy: Person;
  /** Names are drawn for an occasion that hasn't passed. */
  drawn: boolean;
  /** What it's for ("Christmas") and its date. Absent before the drawing. */
  occasion?: { name: string; date: string };
  /** What to spend, in the drawer's own words ("About $50"). "" for nothing said. */
  budget: string;
  /** Who you're getting a gift for, and their newest list you can see (null if none). Absent before the drawing. */
  drew?: Person & { listId: string | null };
  /** Names are drawn and you're taking part, but you have nobody: you joined since, or the person you drew isn't taking part anymore. */
  noName?: true;
  /** Everyone taking part: the group, its owner included, without anyone left out. */
  people: Person[];
  /** For whoever runs it, once drawn: how many people taking part have nobody to buy for. As many have nobody buying for them. */
  missing?: number;
  /** For whoever runs it: the ids of people in the group who aren't taking part. */
  out?: string[];
  /** For whoever runs it: pairs who shouldn't draw each other. */
  rules?: [Person, Person][];
}

export interface Budget {
  for: Person;
  cents: number;
}

/** A gift idea you're keeping for yourself about someone. Only you ever see it. */
export interface SavedIdea {
  id: string;
  for: Person;
  title: string;
  url: string;
  priceCents: number | null;
  note: string;
  /** A list of theirs you can see, where "I'll get this" puts it as a gift you're getting. Null when they haven't shared one with you. */
  listId: string | null;
}

export interface ShoppingView {
  /** Gifts whose day hasn't come. */
  gifts: ShoppingGift[];
  /** What you gave whose day has passed, newest first: so you don't give the same thing twice. */
  past: ShoppingGift[];
  budgets: Budget[];
  /** Ideas to buy, kept just for you. */
  saved: SavedIdea[];
  /** Sizes and likes of the people you know, by their id. Only people who've said something. */
  about: Record<string, About>;
  /** Settling up the gifts you split: who owes you and whom you owe. */
  owed: Owed[];
  /** The people whose list for this Christmas you said you're done buying for, by their id. */
  doneFor: string[];
}

/** Money between you and someone you split gifts with. cents > 0: they owe you; cents < 0: you owe them. */
export interface Owed {
  person: Person;
  cents: number;
}

export interface ApiError {
  error: string;
}

/** An app (Claude) someone let use their Wishy, from Settings, Advanced. */
export interface Connection {
  id: string;
  /** The name the app gave itself when it registered. */
  name: string;
  /** ISO timestamps. lastUsedAt is null until it's used, and updated at most once an hour. */
  connectedAt: string;
  lastUsedAt: string | null;
}

/** What a person's list is called until they rename it. A card doesn't say a list's name when it's this. */
export const LIST_TITLE = "Wishlist";
