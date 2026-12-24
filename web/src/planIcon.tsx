import { WishIcon, iconFor, mainWords, matchers, named, type WishIconName } from "./wishIcon.tsx";

// The line icon beside something on a plan, guessed from its name like a wish's (wishIcon.tsx): food and gear that
// nobody asks for as a gift, then a wish's icons, then a basket. Only ever decoration beside the name.

const PLAN_PATHS = {
  bowl: "M3 11h18a9 9 0 0 1-18 0zM7 11c0-3 2-5 5-5s5 2 5 5M9.5 8.5l2.5 2.5",
  cake: "M4.5 20v-7h15v7M2.5 20h19M4.5 16c1.9 0 1.9 1.4 3.75 1.4S10.1 16 12 16s1.9 1.4 3.75 1.4S17.6 16 19.5 16M12 13V8.5M12 5.6v.01",
  ice: "M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9M12 6.5 9.8 4.5M12 6.5l2.2-2M12 17.5l-2.2 2M12 17.5l2.2 2",
  seat: "M7 3.5v17M7 12h10v8.5M7 5h7v7",
  table: "M2.5 8h19M5 8v11M19 8v11M5 12.5h14",
  bread: "M4 12.5C2.8 11.8 2.5 10.7 2.5 10 2.5 7.5 5 6 8 6h8c3 0 5.5 1.5 5.5 4 0 .7-.3 1.8-1.5 2.5V19H4zM9 9.5v2.5M13 9.5v2.5",
  flame: "M12 3c.8 4.2 5.5 5.6 5.5 10.6a5.5 5.5 0 0 1-11 0c0-1.9.9-3.3 2-4.3.2 1.6 1 2.3 1.9 2.4C11.6 9 10.6 6 12 3z",
  cooler: "M4 9.5h16V20H4zM3 6h18v3.5H3zM8 6V3.5h8V6M9.5 13.5h5",
  aid: "M4 8h16v11H4zM9 8V5h6v3M12 11v5M9.5 13.5h5",
  tent: "M12 4 2.5 20h19zM12 11.5 7.5 20M12 11.5l4.5 8.5M12 4l1.5-1.5M12 4l-1.5-1.5",
  stove: "M4 13h16v6H4zM7.5 16h.01M11 16h5.5M6 13l1.5-3h9L18 13M8 10V7.5h8V10M12 7.5V5",
  truck: "M2.5 6h11v11h-11zM13.5 10h4.2l3.8 3.8V17h-8zM8.5 17.5a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM19 17.5a2 2 0 1 1-4 0 2 2 0 0 1 4 0z",
  box: "M4 8l8-4 8 4v9l-8 4-8-4zM4 8l8 4 8-4M12 12v9",
  tools: "M3.5 9.5h17V19h-17zM8.5 9.5V6h7v3.5M3.5 13.5h17M10 12v3M14 12v3",
} as const;
type PlanOnly = keyof typeof PLAN_PATHS;
export type PlanIconName = PlanOnly | WishIconName;

const MATCHERS = matchers<PlanIconName>([
  ["bowl", "salads?|sides?|side dish(?:es)?|beans|vegetables?|veggies|slaw|coleslaw|corn|potatoes|dips?|hummus|guacamole|salsa|chips|fruit|snacks?|appetizers?|starters?|pasta|rice|noodles"],
  ["cake", "desserts?|cakes?|pies?|cookies?|brownies|cupcakes?|cobblers?|tarts?|pudding|sweets"],
  ["ice", "ice(?: packs?)?"],
  ["seat", "(?:folding |camp(?:ing)? |lawn )?chairs?"],
  ["table", "tables?"],
  ["bread", "bread|rolls|buns?|baguettes?|biscuits|sandwich(?:es)?|bagels"],
  ["mug", "drinks?|sodas?|juices?|lemonade|wine|beers?|cider|punch|water"],
  ["pot", "main dish(?:es)?|mains?|dinners?|lunch|stew|chili|soup|lasagna|casseroles?|curry|ham|turkey|chicken|meat"],
  ["pan", "breakfasts?|brunch|pancakes|eggs|bacon"],
  ["flame", "firewood|wood|charcoal|matches|lighters?|kindling|fire"],
  ["cooler", "coolers?|ice chests?"],
  ["aid", "first aid(?: kits?)?|medicine|band-?aids?"],
  ["tent", "tents?|tarps?|canopy"],
  ["stove", "stoves?|grills?|barbecue|propane"],
  ["utensils", "plates?|napkins|paper plates|serving spoons?"],
  ["truck", "trucks?|vans?|cars?|trailers?|dolly|dollies|hand trucks?"],
  ["box", "boxes|tape|bubble wrap|packing paper"],
  ["tools", "tool ?box(?:es)?|tools?|screwdrivers?|drills?|hammers?|wrench(?:es)?"],
  ["dice", "cards|card games?|board games?"],
  ["drop", "sunscreen|bug spray|insect repellent"],
]);

/** The icon for something someone's bringing: what they call it if that says, else what the list calls it (`slot`). */
export function planIconFor(title: string, slot = ""): PlanIconName {
  for (const name of [title, slot]) {
    const icon = named(mainWords(name), MATCHERS) ?? iconFor(name);
    if (icon !== "gift") return icon;
  }
  return "basket";
}

export function PlanIcon({ name }: { name: PlanIconName }) {
  if (!(name in PLAN_PATHS)) return <WishIcon name={name as WishIconName} />;
  return (
    <svg className="wishicon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PLAN_PATHS[name as PlanOnly]} />
    </svg>
  );
}
