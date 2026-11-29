// Icons for items with no picture: what an owner can pick, and a guess from an item's name.

/** What an owner can pick for an item with no picture, with what to call each. */
export const ICONS: [string, string][] = [
  ["🎮", "Video games"], ["📚", "Books"], ["👕", "Clothes"], ["🧦", "Socks"], ["🎧", "Headphones"], ["📱", "Gadgets"],
  ["🍳", "Kitchen"], ["☕", "Coffee"], ["🧸", "Toys"], ["🎨", "Art"], ["⚽", "Sports"], ["🥾", "Outdoors"],
  ["💄", "Beauty"], ["🌱", "Garden"], ["🎵", "Music"], ["💎", "Jewelry"], ["🛋️", "Home"], ["🎁", "Something else"],
];

// The first match wins, so the more specific kinds come first ("plant pot" is a garden thing, not a kitchen one).
const GUESSES: [RegExp, string][] = [
  [/\b(garden|plants?|seeds?|flowers?|planter|gardening)\b/i, "🌱"],
  [/\b(switch|nintendo|playstation|ps5|xbox|zelda|mario|pokemon|video games?|games?|lego)\b/i, "🎮"],
  [/\b(books?|novel|atlas|paperback|kindle|magazine)\b/i, "📚"],
  [/\bsocks?\b/i, "🧦"],
  [/\b(headphones?|earbuds?|airpods?|speaker)\b/i, "🎧"],
  [/\b(phone|tablet|ipad|laptop|charger|camera|watch|drone)\b/i, "📱"],
  [/\b(coffee|espresso|aeropress|kettle|tea|mug)\b/i, "☕"],
  [/\b(pan|pot|pots|knife|oven|cook|cooking|bake|baking|kitchen|blender|apron)\b/i, "🍳"],
  [/\b(toy|toys|plush|doll|puzzle|stuffed)\b/i, "🧸"],
  [/\b(paint|paints|sketch|craft|knit|knitting|yarn|art|pencils?)\b/i, "🎨"],
  [/\b(ball|bike|yoga|golf|tennis|soccer|gym|running|ski|skis)\b/i, "⚽"],
  [/\b(hiking|hike|boots?|tent|camping|backpack|jacket)\b/i, "🥾"],
  [/\b(perfume|makeup|lipstick|skincare|lotion|candle|soap)\b/i, "💄"],
  [/\b(guitar|piano|vinyl|records?|ukulele|album)\b/i, "🎵"],
  [/\b(ring|necklace|earrings?|bracelet|jewelry)\b/i, "💎"],
  [/\b(shirt|sweater|hoodie|scarf|hat|coat|dress|jeans|pajamas?|slippers?|gloves?)\b/i, "👕"],
  [/\b(blanket|pillow|lamp|rug|towel|sheets?|chair|shelf)\b/i, "🛋️"],
];

/** An icon for an item, from its name; "" when nothing fits. */
export function guessIcon(title: string): string {
  return GUESSES.find(([re]) => re.test(title))?.[1] ?? "";
}
