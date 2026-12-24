import { CATEGORIES, type MaybeCategory } from "../../shared/types.ts";
import { ICON_PATHS } from "./icons.ts";

// The line icon a wish without a photo has: what its name says it is ("Wool socks"), else its category when that
// says what the thing is (a book, a gift card), else a gift. It's a guess from common words, so it's only ever
// decoration beside the name, and a plain gift is better than the wrong thing: a category as wide as Kitchen or
// Clothing has no icon of its own.

const WISH_PATHS = {
  gift: "M4 12h16v8H4zM3 8h18v4H3zM12 8v12M12 8C9 8 7 7 7 5.5S9.5 3 12 8c2.5-5 5-4 5-2.5S15 8 12 8z",
  book: "M12 6.5C10 5 7 4.5 4 5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V5c-3-.5-6 0-8 1.5zM12 6.5v13",
  shirt: "M9 4 4 7l2 4 2-1v10h8V10l2 1 2-4-5-3c-.5 1.5-1.5 2.2-3 2.2S9.5 5.5 9 4z",
  hat: "M2.5 17c3 1.7 16 1.7 19 0-1-1.7-3-2.2-4.5-2.5C16.5 9 15 6 12 6s-4.5 3-5 8.5c-1.5.3-3.5.8-4.5 2.5z",
  scarf: "M6.5 4c0 5 2.2 8 5.5 8s5.5-3 5.5-8M10 4c0 2.8.7 4.3 2 4.3S14 6.8 14 4M6.5 4H10M14 4h3.5M10 11.6 7.5 20h4l1.3-8M13 13.5 15 19h3.5l-3-8.3",
  shoe: "M3 7.5c1.5 1.5 3.5 1.5 5 0l4.5 4 5 1.2c2.3.5 3.5 1.6 3.5 3.3v1.5H3zM3 14.5h18M10 9.5l-1.5 1.5M12 11.2l-1.3 1.3",
  apron: "M9 8.5V5.5a3 3 0 0 1 6 0v3M9 8.5h6c0 2.5 1.2 4 3.5 4.5v8h-13v-8C7.8 12.5 9 11 9 8.5zM5.5 13.5l-3 1.5M18.5 13.5l3 1.5M9 15.5h6V18H9z",
  pot: "M5 10h14v6a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4zM2.5 12H5M19 12h2.5M4 10c1-3 4-4.5 8-4.5s7 1.5 8 4.5M12 5.5V3.5",
  pan: "M16 14a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0zM14.5 10 21 3.5",
  mug: "M5 7h11v9a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4zM16 9h2a2.5 2.5 0 0 1 0 6h-2",
  blanket: "M20 6H7a3 3 0 0 0 0 6h13zM20 12H7a3 3 0 0 0 0 6h13zM8 9h8M8 15h8",
  leaf: "M12 20v-8M12 14c-5 0-7-3-7-7 5 0 7 3 7 7zM12 12c0-5 2.5-7.5 7-8 0 5-2.5 8-7 8z",
  brush: "M20 4c-5 2-8 5-10 9l2 2c4-2 6-5 8-11zM10 13c-3 0-4 2-4 4 0 1-1 2-2.5 2C5 20.5 12 21 12 15",
  drop: "M8 9h8l1 11H7zM9.5 9V6h5v3M10.5 6V3.5h3V6",
  card: "M3 6.5h18v11H3zM3 10.5h18M8 6.5v11",
  phones: "M4 14a8 8 0 0 1 16 0v5h-4v-6h4M4 14v5h4v-6H4",
  puzzle: "M4 8h4.5a2.2 2.2 0 1 1 4 0H17v4.5a2.2 2.2 0 1 1 0 4V20H4z",
  dice: "M5 5h14v14H5zM9 9h.01M15 9h.01M12 12h.01M9 15h.01M15 15h.01",
  ticket: "M3 7h18v3.5a1.8 1.8 0 0 0 0 3.5v3.5H3V14a1.8 1.8 0 0 0 0-3.5zM14 7v10.5",
  bag: "M5 8h14l1 12H4zM9 8V7a3 3 0 0 1 6 0v1",
  mitten: "M7 17V9.5a4 4 0 0 1 8 0V12l1.2-1.4a1.9 1.9 0 0 1 2.9 2.4L15.5 17M6.5 17h9.5v4H6.5z",
  pants: "M7 3.5h10L18.5 20h-4.7L12 9.5 10.2 20H5.5zM6.8 6.5h10.4",
  briefs: "M3.5 6.5h17v4.2c-4 .3-6.3 2.8-6.5 6.8h-4c-.2-4-2.5-6.5-6.5-6.8zM3.5 9h17",
  belt: "M9.5 9.5h12v5h-12M2.5 7.5h7v9h-7zM6 12h5.5M15 12h.01M18 12h.01",
  watch: "M8.5 7h7A1.5 1.5 0 0 1 17 8.5v7a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 7 15.5v-7A1.5 1.5 0 0 1 8.5 7zM9 7l.7-4h4.6l.7 4M9 17l.7 4h4.6l.7-4M12 9.8V12l1.6 1",
  wallet: "M3.5 7.5H18a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5.5a2 2 0 0 1-2-2zM3.5 7.5 16 4v3.5M20 12h-4.5v3.5H20",
  bottle: "M9.5 3h5v3.5h-5zM9.5 6.5C7.8 7.5 7 8.7 7 10.5V19a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2v-8.5c0-1.8-.8-3-2.5-4M7 12h10M7 17h10",
  basket: "M3 10.5h18L19 20H5zM7 10.5l3.5-6M17 10.5l-3.5-6M9 13.5v3.5M12 13.5v3.5M15 13.5v3.5",
  bed: "M3 5.5V19M3 16h18v3M21 16v-3a2.5 2.5 0 0 0-2.5-2.5H11V16M8.8 12.2a1.7 1.7 0 1 1-3.4 0 1.7 1.7 0 0 1 3.4 0z",
  scale: "M4 5h16M12 5v3.5M6.5 8.5h11l2 11.5h-15zM15 14a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM12 14l1-1.2",
  scissors: "M9 17.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM20 17.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM8 15.5 16.5 3.5M16 15.5 7.5 3.5",
  razor: "M5 4h14v3.5H5zM10.5 7.5h3V21h-3zM10.5 12h3M10.5 15h3",
  toothbrush: "M2.5 13h19v3h-19zM4 13V8.5h6V13M6 8.5V13M8 8.5V13",
  microphone: "M12 3a3.2 3.2 0 0 1 3.2 3.2v4.6a3.2 3.2 0 0 1-6.4 0V6.2A3.2 3.2 0 0 1 12 3zM5.8 11a6.2 6.2 0 0 0 12.4 0M12 17.2V21M8.5 21h7M8.8 8h6.4",
  plug: "M9 3v5M15 3v5M6 8h12v3.5a6 6 0 0 1-12 0zM12 17.5V21",
  disc: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0zM14.5 12a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM6.2 12A5.8 5.8 0 0 1 12 6.2",
  ornament: "M18.5 14.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0zM10 8V5.8h4V8M12 5.8a1.4 1.4 0 1 1 .01 0M5.8 12.7c3.2 1.8 9.2 1.8 12.4 0M5.8 16.3c3.2 1.8 9.2 1.8 12.4 0",
  yarn: "M16.5 14.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0zM5 10.5c3.5 0 7.5 3.5 8.5 9M8 8.3c3.5.5 7 3.5 8.3 7.5M16.5 15c1.5 3 3 4.5 5 4.5M13 9.5 20 3M15 11.5 21.5 6",
  spool: "M6 3.5h9v3H6zM6 17.5h9v3H6zM7.5 6.5v11M13.5 6.5v11M7.5 10l6-1.5M7.5 13l6-1.5M7.5 16l6-1.5M13.5 15.5c3 0 3.2-3 5-3M19 20.5v-14",
  pen: "M4 20l1.2-4.8L16 4.4a2 2 0 0 1 2.8 0l.8.8a2 2 0 0 1 0 2.8L8.8 18.8zM14 6.4l3.6 3.6",
} as const;
/** The rest are the app's own icons (icons.ts). */
type Shared = "sock" | "phone" | "coffee" | "utensils" | "gem" | "music" | "armchair" | "mountain" | "ball" | "gamepad" | "clock" | "lightbulb";
export type WishIconName = keyof typeof WISH_PATHS | Shared;

export function WishIcon({ name }: { name: WishIconName }) {
  const paths = name in WISH_PATHS ? [WISH_PATHS[name as keyof typeof WISH_PATHS]] : ICON_PATHS[name as Shared];
  return (
    <svg className="wishicon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {paths.map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}

const WORDS: [WishIconName, string][] = [
  ["card", "gift ?cards?|gift certificates?|certificates?"],
  ["ticket", "tickets?|concerts?|memberships?|subscriptions?|lessons?|class|classes|museum|passes|show"],
  ["phones", "headphones?|earbuds?|airpods?|speakers?|earphones?"],
  ["microphone", "microphones?|mics?"],
  ["plug", "chargers?|power banks?|charging cables?|usb cables?|adapters?|extension cords?"],
  ["gamepad", "video ?games?|(?:nintendo )?switch [12](?: games?)?|switch games?|nintendo(?: switch)?(?: games?)?|playstation(?: \\d)?(?: games?)?|ps[45](?: games?)?|xbox(?: games?)?|controllers?"],
  ["puzzle", "puzzles?|jigsaws?|legos?"],
  ["dice", "games?|dice|dominoes|playing cards"],
  ["sock", "socks?|stockings?|tights"],
  ["shoe", "shoes?|slippers?|boots?|sneakers?|sandals?|clogs"],
  ["hat", "hats?|beanies?|caps?"],
  ["scarf", "scarf|scarves|shawls?"],
  ["mitten", "gloves?|mittens?|mitts?"],
  ["apron", "aprons?"],
  ["pants", "pants?|jeans|trousers|leggings|shorts|sweatpants|joggers"],
  ["briefs", "underwear|boxers?|boxer briefs|briefs|underpants"],
  ["belt", "belts?"],
  ["shirt", "shirts?|t-?shirts?|tees?|sweaters?|sweatshirts?|hoodies?|jackets?|coats?|pajamas|pyjamas|robes?|dress|dresses|cardigans?|vests?|pullovers?|jerseys?"],
  ["book", "books?|cookbooks?|novels?|memoirs?|journals?|notebooks?|atlas|biography|comics?"],
  ["coffee", "coffee|espresso|tea|cocoa|aeropress"],
  ["bottle", "bottles?|thermos|flasks?|canteens?"],
  ["mug", "mugs?|cups?|tumblers?|teacups?|glasses"],
  ["pan", "pans?|skillets?|woks?|griddles?"],
  ["pot", "pots?|dutch ovens?|saucepans?|kettles?|casseroles?|slow cookers?|rice cookers?|stockpots?"],
  ["utensils", "knife|knives|forks?|spoons?|spatulas?|whisks?|cutlery|silverware|utensils?|chopsticks|tongs|ladles?|pizza cutters?"],
  ["scale", "scales?"],
  ["scissors", "scissors|shears"],
  ["basket", "baskets?|hampers?"],
  ["leaf", "plants?|monstera|seeds?|flowers?|bulbs|planters?|bonsai|orchids?|garden|gardening|herbs?|aerogardens?"],
  ["bed", "sheets?|sheet sets?|duvets?|duvet covers?|pillows?|pillowcases?|comforters?|bedding|mattress(?: toppers?)?"],
  ["blanket", "blankets?|throws?|quilts?|towels?|rugs?"],
  ["brush", "paints?|brushes|watercolors?|markers?|colored pencils|crayons?|easels?|sketchbooks?|art supplies"],
  ["pen", "pens?|pencils?"],
  ["yarn", "yarns?|knitting|crochet"],
  ["spool", "needles?|needlepoint|embroidery|sewing|cross[ -]stitch|thread"],
  ["drop", "creams?|lotions?|soaps?|perfumes?|colognes?|shampoos?|candles?|bath|balms?|serums?|diffusers?|moisturizers?"],
  ["razor", "razors?|shaving"],
  ["toothbrush", "toothbrush|toothbrushes"],
  ["gem", "necklaces?|rings?|earrings?|bracelets?|jewelry|pendants?|brooch"],
  ["lightbulb", "lamps?|lights?|lanterns?|flashlights?|headlamps?"],
  ["armchair", "chairs?|stools?|couch|sofas?|recliners?|ottomans?|cushions?|bench"],
  ["wallet", "wallets?|card ?holders?|card cases?"],
  ["bag", "bags?|backpacks?|purses?|totes?|suitcases?|luggage|duffels?"],
  ["disc", "blu-?rays?|dvds?|cds?|4k uhd"],
  ["music", "records?|vinyl|guitars?|ukuleles?|pianos?|keyboards?|violins?|albums?|harmonicas?"],
  ["ornament", "ornaments?|baubles?"],
  ["mountain", "tents?|hiking|camping|skis?|snowboards?|sleeping bags?|kayaks?|climbing"],
  ["ball", "balls?|basketballs?|footballs?|soccer|baseballs?|pickleball|golf|tennis"],
  ["phone", "phones?|iphones?|ipads?|tablets?|kindles?"],
  ["watch", "watch|watches|watch ?bands?"],
  ["clock", "clocks?|timers?"],
];
/** Turns a table of icons and the words for them into what `named` looks through. planIcon.tsx has its own table. */
export const matchers = <T extends string>(words: [T, string][]) => words.map(([icon, w]) => [icon, new RegExp(`\\b(?:${w})\\b`, "gi")] as const);
const MATCHERS = matchers(WORDS);

/** The categories that name one kind of thing. A book is a book whatever its title says ("The Hat"), and so is a gift card. */
const BY_CATEGORY: Record<string, WishIconName> = { book: "book", giftcard: "card" };

/** The icon for the last thing these words name ("book light" is a light), if they name any. */
export function named<T extends string>(words: string, table: readonly (readonly [T, RegExp])[]): T | undefined {
  let best: { icon: T; end: number; length: number } | undefined;
  for (const [icon, matcher] of table)
    for (const m of words.matchAll(matcher)) {
      const end = m.index + m[0].length;
      if (!best || end > best.end || (end === best.end && m[0].length > best.length)) best = { icon, end, length: m[0].length };
    }
  return best?.icon;
}

/** The part of a name that says what it is: "Tent for 4" is a tent. */
export const mainWords = (name: string) => name.split(/[,(:;]|\s[-–]\s|\b(?:with|for|from|by|in|to)\b/i)[0];

/**
 * The icon for something with this name: its category if that settles it, else what the name says, up to a "with", "for"
 * or comma, else what it says in parentheses ("Zelda (Switch 2 game)"), else a category the person typed ("Jewelry").
 */
export function iconFor(title: string, category: MaybeCategory = ""): WishIconName {
  // Amazon starts its pages' names with its own.
  const name = title.replace(/^amazon\.com\s*:\s*/i, "");
  return (
    BY_CATEGORY[category] ??
    named(mainWords(name), MATCHERS) ??
    named(/\(([^)]*)\)/.exec(name)?.[1] ?? "", MATCHERS) ??
    (category === "experience" ? "ticket" : CATEGORIES.some((c) => c.id === category) ? undefined : named(category, MATCHERS)) ??
    "gift"
  );
}
