import { useSyncExternalStore } from "react";

// What the app last saw from the server, kept on this device so Wishy still opens with no signal (in a
// store, say). Only answers to reads are kept, never anything you changed, and a screen that needs the
// server still says it couldn't reach it. It's emptied when someone signs in or out and when an account
// is deleted, the same moments api.ts empties its in-memory copy, so one person's gifts are never left
// for the next person on a shared phone or tablet.

const PREFIX = "wishy-seen:";
/** An answer older than this isn't shown: a month-old list is more likely to mislead than help. */
const MAX_AGE_MS = 30 * 86400_000;
/** Longest answer kept, so one huge list can't fill the browser's storage. */
const MAX_CHARS = 400_000;

export function saveAnswer(path: string, json: unknown, now = Date.now()) {
  try {
    const text = JSON.stringify({ at: now, json });
    if (text.length <= MAX_CHARS) localStorage.setItem(PREFIX + path, text);
  } catch {
    // Storage full or switched off: the app just works as it did before.
  }
}

export function savedAnswer<T>(path: string, now = Date.now()): T | undefined {
  try {
    const text = localStorage.getItem(PREFIX + path);
    if (!text) return undefined;
    const { at, json } = JSON.parse(text) as { at: number; json: T };
    return now - at <= MAX_AGE_MS ? json : undefined;
  } catch {
    return undefined;
  }
}

/** Forgets one answer, when the server says it's no longer theirs to see. */
export function forgetSavedAnswer(path: string) {
  try {
    localStorage.removeItem(PREFIX + path);
  } catch {
    // Nothing to forget if storage isn't available.
  }
}

export function forgetSavedAnswers() {
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (key?.startsWith(PREFIX)) localStorage.removeItem(key);
    }
  } catch {
    // Nothing to forget if storage isn't available.
  }
}

// Someone who signs out with no signal is still signed in as far as the server and the browser's cookie know. So it's
// remembered here until the server has been told (api.ts), or the next person to open Wishy would be let in as them.
const SIGNING_OUT = "wishy-signing-out";
/** The same, where the browser keeps nothing: it lasts as long as the page does. */
let signingOut = false;

export function setSignOutWaiting(on: boolean) {
  signingOut = on;
  try {
    if (on) localStorage.setItem(SIGNING_OUT, "1");
    else localStorage.removeItem(SIGNING_OUT);
  } catch {
    // Storage switched off: `signingOut` above still holds until the page is closed.
  }
}

export function signOutWaiting(): boolean {
  try {
    return signingOut || localStorage.getItem(SIGNING_OUT) === "1";
  } catch {
    return signingOut;
  }
}

// Whether the screen is showing saved answers because the server couldn't be reached.
let offline = false;
const listeners = new Set<() => void>();
export function setOffline(on: boolean) {
  if (offline === on) return;
  offline = on;
  listeners.forEach((l) => l());
}
export const useOffline = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    () => offline,
  );
