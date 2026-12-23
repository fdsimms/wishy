import { useSyncExternalStore } from "react";

const listeners = new Set<() => void>();

/**
 * Light or dark. With nothing chosen the page follows the device's setting; the account menu can
 * pick one for this device, and that choice is kept and wins over the device's.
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

/** Call once before the first screen draws. */
export function startTheme() {
  const t = savedTheme();
  if (t) document.documentElement.dataset.theme = t;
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
