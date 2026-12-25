// The button that was just pressed says it's working until the server has answered, whichever button it is: it's marked
// `aria-busy`, and styles.css puts a turning ring over its words once that takes more than a moment. api.ts says
// when something is asked and answered, so no button has to do this itself, and a row's button can't be missed.

/** What a press asks for is asked within this long of it. */
const RIGHT_AWAY_MS = 60;
/** When the ring shows (styles.css). From then on, pressing the button again does nothing, so nothing is sent twice. */
const RING_AFTER_MS = 300;

let pressed: { button: Element; at: number } | null = null;
let working: { button: Element; waits: number; since: number } | null = null;

// A form sent with Enter counts, too: the browser presses its button.
if (typeof document !== "undefined")
  document.addEventListener(
    "click",
    (e) => {
      const button = (e.target as Element | null)?.closest?.("button.btn");
      if (button && button === working?.button && performance.now() - working.since > RING_AFTER_MS) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      pressed = button ? { button, at: e.timeStamp } : null;
    },
    true,
  );

/** Something is being asked of the server. `changes`: it isn't only a read, which a page does by itself. Answers what to call once it's over. */
export function startWork(changes: boolean): () => void {
  if (typeof document === "undefined") return () => {};
  const just = pressed && performance.now() - pressed.at < RIGHT_AWAY_MS ? pressed.button : null;
  if (changes && just && working?.button !== just) {
    working?.button.removeAttribute("aria-busy");
    working = { button: just, waits: 0, since: performance.now() };
    just.setAttribute("aria-busy", "true");
  }
  // What the same press asks for next (the page again, after a change) is part of it.
  const mine = working;
  if (!mine) return () => {};
  mine.waits++;
  return () => {
    mine.waits--;
    setTimeout(() => {
      if (mine.waits > 0) return;
      mine.button.removeAttribute("aria-busy");
      if (working === mine) working = null;
    });
  };
}
