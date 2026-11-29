import { useSyncExternalStore } from "react";

/**
 * The Christmas look: a warmer palette, falling snow, gold touches. It turns itself on in December
 * and off for the rest of the year. Once someone picks On or Off from the account menu, that
 * choice is kept on this device and wins over the calendar.
 */
const KEY = "wishy-christmas-look";

function saved(): boolean | null {
  try {
    const v = localStorage.getItem(KEY);
    return v === "on" ? true : v === "off" ? false : null;
  } catch {
    return null;
  }
}

/** Whether the Christmas look is showing: the saved choice, else December. */
export function christmasLook(now = new Date()): boolean {
  return saved() ?? now.getMonth() === 11;
}

const listeners = new Set<() => void>();

function apply() {
  if (christmasLook()) document.documentElement.dataset.season = "christmas";
  else delete document.documentElement.dataset.season;
  listeners.forEach((l) => l());
}

/** Call once before the first screen draws. */
export function startSeason() {
  apply();
}

export function setChristmasLook(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? "on" : "off");
  } catch {
    // Storage is blocked: the choice lasts until the page is closed.
    if (on) document.documentElement.dataset.season = "christmas";
    else delete document.documentElement.dataset.season;
    listeners.forEach((l) => l());
    return;
  }
  apply();
}

/** True while the Christmas look is showing. */
export function useChristmasLook(): boolean {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => document.documentElement.dataset.season === "christmas",
  );
}
