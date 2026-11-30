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
  const t = savedTheme();
  if (t) document.documentElement.dataset.theme = t;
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

/**
 * Light or dark. With nothing chosen the page follows the device's setting; the account menu can
 * pick one for this device. The choice is kept the same way as the Christmas look.
 */
const THEME_KEY = "wishy-theme";

export function savedTheme(): "light" | "dark" | null {
  try {
    const v = localStorage.getItem(THEME_KEY);
    return v === "light" || v === "dark" ? v : null;
  } catch {
    return null;
  }
}

function applyTheme(t: "light" | "dark" | null) {
  if (t) document.documentElement.dataset.theme = t;
  else delete document.documentElement.dataset.theme;
  listeners.forEach((l) => l());
}

/** Pick light or dark, or null to follow the device again. */
export function setTheme(t: "light" | "dark" | null) {
  try {
    if (t) localStorage.setItem(THEME_KEY, t);
    else localStorage.removeItem(THEME_KEY);
  } catch {
    // Storage is blocked: the choice lasts until the page is closed.
  }
  applyTheme(t);
}

const dark = window.matchMedia("(prefers-color-scheme: dark)");

/** Whether the page is dark now, and whether someone chose it (rather than the device). */
export function useTheme(): { dark: boolean; chosen: boolean } {
  const chosen = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => document.documentElement.dataset.theme ?? "",
  );
  const device = useSyncExternalStore(
    (cb) => {
      dark.addEventListener("change", cb);
      return () => dark.removeEventListener("change", cb);
    },
    () => dark.matches,
  );
  return { dark: chosen ? chosen === "dark" : device, chosen: !!chosen };
}
