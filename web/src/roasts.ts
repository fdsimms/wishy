// Gentle teasing shown in the toast after someone adds, saves or removes a wish.
// Toasts only: every other message stays plain (see CLAUDE.md, "Copy").
// Each line still says what happened, so the roast is never the only information.

const ADDED = [
  "Added. Another thing you definitely need.",
  "Added. Bold of you to ask for that.",
  "Added. Your family will be thrilled to read this one.",
  "Added. Did you really need that, though?",
  "Added. Santa has seen it and is not impressed.",
  "Added. That list isn't getting any shorter.",
];

const ADDED_MANY = [
  (n: number) => `Added ${n} items. That's a lot of asking.`,
  (n: number) => `Added ${n} items. Nobody asked for a novel.`,
  (n: number) => `Added ${n} items. Your family has a budget, you know.`,
];

const DRAFT = [
  "Saved as a draft. Too embarrassing to show anyone yet?",
  "Saved as a draft. Still making up your mind, as usual.",
  "Saved as a draft. Nobody can see it, so your secret is safe.",
];

const REMOVED = [
  "Removed. Money well saved for everyone.",
  "Removed. Wise choice. That was a bit much.",
  "Removed. Your family thanks you.",
];

let last = "";

/** A random line from the pool, never the same one twice in a row. */
function pick<T>(pool: T[], text: (t: T) => string): T {
  let choice = pool[Math.floor(Math.random() * pool.length)];
  if (pool.length > 1 && text(choice) === last) choice = pool[(pool.indexOf(choice) + 1) % pool.length];
  last = text(choice);
  return choice;
}

export const roastAdded = () => pick(ADDED, (s) => s);
export const roastAddedMany = (n: number) => pick(ADDED_MANY, (f) => f(n))(n);
export const roastDraft = () => pick(DRAFT, (s) => s);
export const roastRemoved = () => pick(REMOVED, (s) => s);
