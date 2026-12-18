import { useEffect, useRef, type PointerEvent as ReactPointerEvent, type RefObject } from "react";

// How a sheet (Sheet in ui.tsx) behaves like one in an app rather than a box on a web page: the phone's
// back gesture closes it, it can be pulled down by its top bar, and it slides away instead of vanishing.

// ===== The back gesture =====
//
// Each open sheet adds one history entry at the same address, so going back takes that entry off and
// closes the sheet instead of leaving the page. The address doesn't change, so the router (route.ts,
// which follows the hash) never hears about it. A sheet closed any other way (Cancel, Save, Escape)
// takes its entry back off itself, so Back afterwards doesn't land on a sheet that isn't there.

type Open = { id: number; close: () => void };
const open: Open[] = [];
let nextId = 1;
// Entries this file is taking off itself: their popstate isn't the person going back.
let ourBacks = 0;

function onPop() {
  if (ourBacks > 0) {
    ourBacks--;
    return;
  }
  // Back closes the sheet on top. Its entry is already gone, so its cleanup mustn't go back again.
  const top = open.pop();
  if (top) top.close();
}
if (typeof window !== "undefined") window.addEventListener("popstate", onPop);

/** Gives an open sheet its own history entry, so the back gesture calls `close`. */
export function useBackCloses(close: RefObject<() => void>) {
  useEffect(() => {
    const me: Open = { id: nextId++, close: () => close.current?.() };
    // Added a moment later, so React's development double mount (StrictMode) adds nothing to undo.
    const later = setTimeout(() => {
      open.push(me);
      history.pushState({ ...(history.state ?? {}), wishySheet: me.id }, "");
    });
    return () => {
      clearTimeout(later);
      const at = open.indexOf(me);
      if (at === -1) return; // closed by going back: its entry is gone already
      open.splice(at, 1);
      // Only take the entry off while it's still the one showing. If something moved on meanwhile (a
      // button that closes the sheet and opens another page), going back would undo that instead.
      if (history.state?.wishySheet === me.id) {
        ourBacks++;
        history.back();
      }
    };
  }, []);
}

// ===== Sliding away =====

const reducedMotion = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * When a sheet goes, a copy of it is left on the page for a moment to slide down and fade (`.leaving`
 * in styles.css), so every way of closing one looks the same, Save included, without each caller
 * waiting for an animation before it closes. The copy can't be tapped.
 */
export function useSlideAway(scrim: RefObject<HTMLDivElement>) {
  useEffect(() => {
    const el = scrim.current;
    // Not for React's development double mount (StrictMode), which unmounts a sheet that was never seen.
    let shown = false;
    const later = setTimeout(() => (shown = true));
    return () => {
      clearTimeout(later);
      if (!el || !shown || reducedMotion()) return;
      const body = el.querySelector(".sheet-body");
      const copy = el.cloneNode(true) as HTMLDivElement;
      copy.classList.add("leaving");
      copy.setAttribute("aria-hidden", "true");
      copy.removeAttribute("role");
      copy.querySelector("[role=dialog]")?.removeAttribute("role");
      document.body.appendChild(copy);
      const copyBody = copy.querySelector(".sheet-body");
      if (body && copyBody) copyBody.scrollTop = body.scrollTop;
      const remove = () => copy.remove();
      copy.addEventListener("animationend", (e) => e.target === copy.querySelector(".sheet") && remove());
      setTimeout(remove, 400);
    };
  }, []);
}

// ===== Pulling it down =====

/**
 * Lets a finger pull the sheet down by its top bar. Let go far enough down, or with a flick, and it
 * closes; otherwise it springs back. Only for touch: with a mouse the bar is for its buttons.
 */
export function usePullDown(sheet: RefObject<HTMLDivElement>, close: RefObject<() => void>) {
  const drag = useRef<{ id: number; y: number; t: number; dy: number; v: number } | null>(null);
  const onPointerDown = (e: ReactPointerEvent) => {
    if (e.pointerType !== "touch" || (e.target as HTMLElement).closest("button, a, input, select, textarea")) return;
    // A centered dialog on a wide screen doesn't come from the bottom, so it isn't pulled down.
    if (matchMedia("(min-width: 700px)").matches) return;
    drag.current = { id: e.pointerId, y: e.clientY, t: e.timeStamp, dy: 0, v: 0 };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    sheet.current?.classList.add("dragging");
  };
  const onPointerMove = (e: ReactPointerEvent) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.id || !sheet.current) return;
    const dy = Math.max(0, e.clientY - d.y);
    const dt = Math.max(1, e.timeStamp - d.t);
    d.v = (dy - d.dy) / dt;
    d.dy = dy;
    d.t = e.timeStamp;
    sheet.current.style.transform = `translateY(${dy}px)`;
  };
  const end = (e: ReactPointerEvent) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.id || !sheet.current) return;
    drag.current = null;
    sheet.current.classList.remove("dragging");
    const far = d.dy > Math.min(140, sheet.current.offsetHeight / 3);
    if (far || d.v > 0.6) close.current?.();
    else sheet.current.style.transform = "";
  };
  return { onPointerDown, onPointerMove, onPointerUp: end, onPointerCancel: end };
}
