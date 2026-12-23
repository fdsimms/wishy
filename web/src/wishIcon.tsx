import type { MaybeCategory } from "../../shared/types.ts";
import { ICON_PATHS } from "./icons.ts";

// The line icon a wish without a photo has: what its name says it is ("Wool socks"), else its category,
// else a gift. It's a guess from common words, so it's only ever decoration beside the name.

const WISH_PATHS = {
  gift: "M4 12h16v8H4zM3 8h18v4H3zM12 8v12M12 8C9 8 7 7 7 5.5S9.5 3 12 8c2.5-5 5-4 5-2.5S15 8 12 8z",
  book: "M12 6.5C10 5 7 4.5 4 5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V5c-3-.5-6 0-8 1.5zM12 6.5v13",
  shirt: "M9 4 4 7l2 4 2-1v10h8V10l2 1 2-4-5-3c-.5 1.5-1.5 2.2-3 2.2S9.5 5.5 9 4z",
  hat: "M2.5 17c3 1.7 16 1.7 19 0-1-1.7-3-2.2-4.5-2.5C16.5 9 15 6 12 6s-4.5 3-5 8.5c-1.5.3-3.5.8-4.5 2.5z",
  scarf: "M12 4c-3.5 0-5.5 1.2-5.5 3s2 3 5.5 3 5.5-1.2 5.5-3-2-3-5.5-3zM8.5 9.6V20H13V10M8.5 17H13M15.5 9.3 18 15",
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
  ["ticket", "tickets?|concerts?|memberships?|lessons?|class|classes|museum|passes|show"],
  ["phones", "headphones?|earbuds?|airpods?|speakers?|earphones?"],
  ["gamepad", "video games?|nintendo|playstation|xbox|controllers?"],
  ["puzzle", "puzzles?|jigsaws?|legos?"],
  ["dice", "games?|dice|dominoes|playing cards"],
  ["sock", "socks?|stockings?|tights|leggings"],
  ["shoe", "shoes?|slippers?|boots?|sneakers?|sandals?|clogs"],
  ["hat", "hats?|beanies?|caps?"],
  ["scarf", "scarf|scarves|shawls?"],
  ["apron", "aprons?"],
  ["shirt", "shirts?|t-?shirts?|tees?|sweaters?|sweatshirts?|hoodies?|jackets?|coats?|pajamas|pyjamas|robes?|dress|dresses|cardigans?|vests?|pullovers?|jerseys?|pants|jeans|shorts|gloves?|mittens?"],
  ["book", "books?|cookbooks?|novels?|memoirs?|journals?|notebooks?|atlas|biography|comics?"],
  ["coffee", "coffee|espresso|tea|cocoa|aeropress"],
  ["mug", "mugs?|cups?|tumblers?|thermos|water bottles?|teacups?|glasses"],
  ["pan", "pans?|skillets?|woks?|griddles?"],
  ["pot", "pots?|dutch ovens?|saucepans?|kettles?|casseroles?|slow cookers?|rice cookers?|stockpots?"],
  ["utensils", "knife|knives|forks?|spoons?|spatulas?|whisks?|cutlery|silverware|utensils?|chopsticks"],
  ["leaf", "plants?|monstera|seeds?|flowers?|bulbs|planters?|bonsai|orchids?|garden|gardening|herbs?"],
  ["blanket", "blankets?|throws?|quilts?|towels?|sheets|duvets?|pillows?|comforters?|rugs?"],
  ["brush", "paints?|brushes|watercolors?|markers?|colored pencils|crayons?|easels?|sketchbooks?|art supplies"],
  ["drop", "creams?|lotions?|soaps?|perfumes?|colognes?|shampoos?|candles?|bath|balms?|serums?|diffusers?|moisturizers?"],
  ["gem", "necklaces?|rings?|earrings?|bracelets?|jewelry|pendants?|brooch"],
  ["lightbulb", "lamps?|lights?|lanterns?|flashlights?|headlamps?"],
  ["armchair", "chairs?|stools?|couch|sofas?|recliners?|ottomans?|cushions?|bench"],
  ["bag", "bags?|backpacks?|purses?|totes?|suitcases?|luggage|wallets?|duffels?"],
  ["music", "records?|vinyl|guitars?|ukuleles?|pianos?|keyboards?|violins?|albums?|harmonicas?"],
  ["mountain", "tents?|hiking|camping|skis?|snowboards?|sleeping bags?|kayaks?|climbing"],
  ["ball", "balls?|basketballs?|footballs?|soccer|baseballs?|pickleball|golf|tennis"],
  ["phone", "phones?|iphones?|ipads?|tablets?|kindles?|chargers?|power banks?"],
  ["clock", "watch|watches|clocks?|timers?"],
];
const MATCHERS = WORDS.map(([icon, words]) => [icon, new RegExp(`\\b(?:${words})\\b`, "gi")] as const);

const BY_CATEGORY: Record<string, WishIconName> = {
  book: "book",
  clothing: "shirt",
  toy: "dice",
  electronics: "phones",
  home: "armchair",
  kitchen: "pot",
  beauty: "drop",
  outdoors: "mountain",
  giftcard: "card",
  experience: "ticket",
};

/** The icon for something with this name. The word nearest the end names the thing ("book light" is a light), leaving out what follows "with", "for" or a comma. */
export function iconFor(title: string, category: MaybeCategory = ""): WishIconName {
  const name = title.split(/[,(:;]|\s[-–]\s|\b(?:with|for|from|by|in|to)\b/i)[0];
  let best: { icon: WishIconName; end: number; length: number } | null = null;
  for (const [icon, words] of MATCHERS)
    for (const m of name.matchAll(words)) {
      const end = m.index + m[0].length;
      if (!best || end > best.end || (end === best.end && m[0].length > best.length)) best = { icon, end, length: m[0].length };
    }
  return best?.icon ?? BY_CATEGORY[category] ?? "gift";
}
