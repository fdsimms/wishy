import type { Person } from "./types.ts";

// Plans: a potluck, a trip, a moving day. A plan is the people who are coming, a day, and what everyone brings.
// It's a separate thing from wishlists on purpose: nothing on a plan is a surprise, and people can be on one with
// only its link, so it never carries anything about anyone's wishes or gifts (server/src/plans.ts).

/** Someone on a plan. `id` is their place on this plan, not their account, so nothing else can be looked up with it. */
export type PlanFace = Pick<Person, "id" | "name" | "paper" | "ribbon">;
export interface PlanPerson extends PlanFace {
  /** They started the plan. */
  organizer?: true;
  /** They joined with the link and have no account. */
  byLink?: true;
  /** They're on it without joining themselves: whoever added them says what they bring. */
  added?: true;
  /** You can say what they're bringing: yourself, or someone you added or look after. */
  yours?: true;
  /** You can check off what they've packed. */
  packs?: true;
  /** You can take them off the plan. */
  removable?: true;
  /** You can change their name here: they have no account, where it would come from. */
  renamable?: true;
  /** Left out when they're coming. "asked": they've been invited and haven't said. "no": they can't come. */
  coming?: "asked" | "no";
  /** What they've said they can't eat. "" when they haven't. */
  food: string;
}

/** Something the plan needs, and how many of it nobody is bringing or has been asked to bring. */
export interface PlanNeed {
  id: string;
  title: string;
  note: string;
  qty: number;
  left: number;
  /** A side dish, say: each person says what theirs is. */
  asks: boolean;
  canChange: boolean;
}

/** Something someone is bringing. `needId` is null for one that wasn't on the list (an extra). */
export interface PlanBringing {
  id: string;
  needId: string | null;
  /** What it is, in their words ("Lasagna"). "" when they've only said they're bringing the thing on the list. */
  what: string;
  qty: number;
  /** Who's bringing it, by their place on the plan. Never empty. */
  by: string[];
}

/** Someone the organizer has asked to bring something. Once they say yes, it's a PlanBringing like any other. */
export interface PlanAsk {
  id: string;
  needId: string;
  personId: string;
  qty: number;
  /** They said they can't. Only the organizer is sent these. */
  no?: true;
}

/** Something each person brings for themselves. */
export interface PlanOwn {
  id: string;
  title: string;
  /** Null when it's for everyone, else the one person it's for. Only they (or whoever looks after them) are sent it. */
  forId: string | null;
  /** Which of the people you pack for have it checked off. Nobody is sent anyone else's. */
  packed: string[];
  canChange: boolean;
}

export type AfterKind = "forgot" | "extra";
/** Something that was missing, or that there was too much of, for the next time. */
export interface PlanAfter {
  id: string;
  kind: AfterKind;
  what: string;
  by: string;
  canRemove: boolean;
}

export interface PlanView {
  id: string;
  title: string;
  /** "2027-06-11", or "" when there's no day yet. */
  startsOn: string;
  /** The last day, or "" when it's one day. */
  endsOn: string;
  /** "15:00", or "" when there's no time. Only ever with a day. */
  startsAt: string;
  /** An address, or what the place is called. */
  place: string;
  details: string;
  /** Its last day has passed. */
  over: boolean;
  /** Your own place on it. */
  me: string;
  organizer: boolean;
  /** You're here with only the link, so there's nothing of Wishy around the plan. */
  guest: boolean;
  people: PlanPerson[];
  needs: PlanNeed[];
  bringing: PlanBringing[];
  /** Left out by a server or a saved answer from before this was here. */
  asks?: PlanAsk[];
  own: PlanOwn[];
  after: PlanAfter[];
  /** What there was too much of last time, on a plan started from an earlier one. */
  tooMuchLastTime: string[];
  /** The secret part of the plan's link, or null while the link is off. */
  link: string | null;
  /** People you look after on Wishy who aren't on it yet, by account, to add in a tap. */
  canAdd: PlanFace[];
  /** Who invited you, while you haven't said if you're coming. */
  invitedBy?: string;
  /** The secret part of the address of your copy for a calendar app (server/src/planCalendar.ts). */
  calendar?: string;
}

/** Who you could invite: the people you know on Wishy, by account, and your groups. Only ever sent to someone with an account. */
export interface PlanInvitable {
  /** `on` says where they are when they're on the plan already. */
  people: (PlanFace & { on?: "yes" | "asked" | "no" })[];
  groups: { id: string; name: string; people: string[] }[];
}

/** One plan on the Plans page. */
export interface PlanSummary {
  id: string;
  title: string;
  startsOn: string;
  endsOn: string;
  startsAt: string;
  place: string;
  over: boolean;
  /** Everyone who's coming. */
  people: PlanFace[];
  stillNeeded: number;
  /** What you're bringing. */
  bringing: string[];
  /** Left out when you're coming. */
  coming?: "asked" | "no";
  /** Who invited you, while you haven't said if you're coming. */
  invitedBy?: string;
  /** What the organizer has asked you to bring, while you haven't answered. */
  asked?: { by: string; what: string[] };
  /** What starting the same again would copy. */
  copies: { needs: number; own: number; forgot: number };
}

/** What someone who opened a plan's link sees before they join. */
export interface PlanInvite {
  id: string;
  title: string;
  startsOn: string;
  endsOn: string;
  startsAt: string;
  place: string;
  organizer: string;
  /** Everyone's paper. Not their names, which are only for people on the plan. */
  papers: Omit<PlanFace, "name">[];
  coming: number;
  stillNeeded: number;
  over: boolean;
  /** You're already on it, so there's nothing to ask. */
  joined: boolean;
}

/** Joining: the plan's id, or a question when someone with that name is on it already (`canBe`: it could be you). */
export type JoinAnswer = { id: string } | { sameName: string; canBe: boolean };

export const PLAN_MAX = { title: 60, place: 120, details: 500, need: 80, note: 120, what: 80, own: 80, food: 120, name: 40, after: 80 } as const;

/** What a list starts with. */
export interface Starter {
  id: "camping" | "potluck" | "moving";
  title: string;
  sub: string;
  /** An example of the plan's name, for its box. */
  name: string;
  needs: { title: string; qty?: number; asks?: true }[];
  own: string[];
}

export const STARTERS: Starter[] = [
  {
    id: "camping",
    title: "Camping trip",
    sub: "Gear, meals and what to pack",
    name: "e.g. Lake trip",
    needs: [
      { title: "Tent" },
      { title: "Bundle of firewood", qty: 3 },
      { title: "Cooler" },
      { title: "Camp stove" },
      { title: "First aid kit" },
      { title: "Saturday breakfast", asks: true },
      { title: "Saturday dinner", asks: true },
    ],
    own: ["Sleeping bag", "Headlamp", "Rain jacket", "Cup, plate and fork", "Water bottle"],
  },
  {
    id: "potluck",
    title: "Potluck",
    sub: "Dishes, drinks and chairs",
    name: "e.g. Potluck at Mom's",
    needs: [
      { title: "Main dish", asks: true },
      { title: "Side dish", qty: 3, asks: true },
      { title: "Dessert", asks: true },
      { title: "Drinks", asks: true },
      { title: "Bag of ice" },
      { title: "Extra chairs" },
    ],
    own: ["A spoon to serve your dish", "A container for leftovers"],
  },
  {
    id: "moving",
    title: "Moving day",
    sub: "A truck, boxes and lunch",
    name: "e.g. Helping Sam move",
    needs: [
      { title: "Truck or van" },
      { title: "Hand truck" },
      { title: "Moving blankets" },
      { title: "Boxes and tape" },
      { title: "Toolbox" },
      { title: "Lunch for everyone", asks: true },
      { title: "Cold drinks" },
    ],
    own: ["Work gloves", "Closed-toe shoes", "Water bottle"],
  },
];
