import { useEffect, useState } from "react";
import { forgetSavedAnswer, forgetSavedAnswers, saveAnswer, savedAnswer, setOffline, setSignOutWaiting, signOutWaiting } from "./offline.ts";
import { startWork } from "./pressed.ts";

// The server lives on its own subdomain; the session cookie is sent because both are frankiesimms.com.
export const BASE = (import.meta.env.VITE_API_URL as string | undefined) ?? "http://localhost:8787";

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

// How many requests are waiting for an answer, so the screen can show it's working (NetworkBar in ui.tsx).
let inflight = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
export const subscribeBusy = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
export const isBusy = () => inflight > 0;

/** Empties everything the app remembers of the server's answers: when someone signs in or out or deletes their account. */
export function forgetAnswers() {
  lastAnswers.clear();
  forgetSavedAnswers();
}

// The last answer to each GET, so a screen you've already been to comes back as you left it, at once,
// instead of as a loading placeholder that jumps when the answer arrives. The screen still asks again
// and shows the new answer. Only in memory, and emptied whenever someone signs in or out, so one
// person's answers are never shown to another.
const lastAnswers = new Map<string, unknown>();

/**
 * A screen's copy of what GET `path` answers: it starts as the last answer, if there was one, and
 * whatever the screen sets it to (after a change, say) is what it starts as next time.
 */
export function useLastAnswer<T>(path: string) {
  const [value, setValue] = useState<T | null>(() => (lastAnswers.get(path) as T | undefined) ?? null);
  useEffect(() => {
    if (value !== null) lastAnswers.set(path, value);
  }, [path, value]);
  return [value, setValue] as const;
}

/**
 * What GET `path` last answered, here or on this device before, for drawing a page that's still loading: who a list
 * belongs to, how many rows it has. Only for that: what a page says comes from the server (`useLastAnswer`).
 */
export const seenAnswer = <T>(path: string) => (lastAnswers.get(path) as T | undefined) ?? savedAnswer<T>(path);

/** Longest we wait for an answer. The slowest thing the server does (reading a store's page) takes about 10 seconds. */
const GIVE_UP_AFTER_MS = 30_000;

const SIGN_OUT = "/api/auth/signout";
let tellingServer: Promise<unknown> | undefined;

/**
 * Signs out. With no signal the server can't be told yet, so it's told before anything else is asked of it, even after
 * the app is closed and opened again: nothing more is ever sent as the person who signed out.
 */
export async function signOut(): Promise<void> {
  forgetAnswers();
  setSignOutWaiting(true);
  await finishSignOut().catch(() => {});
}

function finishSignOut(): Promise<unknown> {
  tellingServer ??= api("POST", SIGN_OUT)
    .then(() => setSignOutWaiting(false))
    .finally(() => (tellingServer = undefined));
  return tellingServer;
}

export async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  if (path !== SIGN_OUT && signOutWaiting()) await finishSignOut();
  const done = startWork(method !== "GET");
  inflight++;
  emit();
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), GIVE_UP_AFTER_MS);
  try {
    let res: Response;
    let json: unknown;
    try {
      res = await fetch(BASE + path, {
        method,
        credentials: "include",
        signal: stop.signal,
        headers: body === undefined ? undefined : { "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      if (path.startsWith("/api/auth/") || (method === "DELETE" && path === "/api/me")) forgetAnswers();
      // An answer can start and be cut off partway, which is no connection either. A refusal's words matter less than
      // its status, so one without any is still a refusal.
      json = await res.json().catch((e) => {
        if (res.ok) throw e;
        return {};
      });
    } catch {
      // With no signal, a read can show what it showed last time. Nothing that changes anything does.
      const saved = method === "GET" && !path.startsWith("/api/auth/") ? savedAnswer<T>(path) : undefined;
      if (saved !== undefined) {
        setOffline(true);
        return saved;
      }
      throw new ApiError(0, "Couldn't reach Wishy. Check your connection and try again.");
    }
    setOffline(false);
    if (!res.ok) {
      // Signed out, or the thing is gone: don't show the old answer next time, with a connection or without one.
      if (method === "GET") lastAnswers.delete(path);
      if (method === "GET" && [401, 403, 404].includes(res.status)) forgetSavedAnswer(path);
      throw new ApiError(res.status, (json as { error?: string }).error ?? "Something went wrong. Try again in a minute.");
    }
    if (method === "GET") {
      lastAnswers.set(path, json);
      if (!path.startsWith("/api/auth/")) saveAnswer(path, json);
    }
    return json as T;
  } finally {
    clearTimeout(timer);
    inflight--;
    emit();
    done();
  }
}

/** A POST of a photo, or for one, which `api` can't do because it isn't JSON. Answers only when it went well. */
async function postPhoto(path: string, jpeg?: Blob): Promise<Response> {
  const done = startWork(true);
  inflight++;
  emit();
  try {
    // The server may have been asleep, leaving the first connection dead. So give up on a slow try
    // after a while (like `api`) and try once more on a fresh connection. A picture sent twice is harmless:
    // the unused one is cleared the next day.
    let res: Response | undefined;
    for (let attempt = 0; attempt < 2 && !res; attempt++) {
      const stop = new AbortController();
      const timer = setTimeout(() => stop.abort(), GIVE_UP_AFTER_MS);
      try {
        res = await fetch(BASE + path, { method: "POST", credentials: "include", signal: stop.signal, headers: jpeg && { "Content-Type": "image/jpeg" }, body: jpeg });
      } catch {
        // Fall through to the next try.
      } finally {
        clearTimeout(timer);
      }
    }
    if (!res) throw new ApiError(0, "Couldn't reach Wishy. Check your connection and try again.");
    if (!res.ok) throw new ApiError(res.status, ((await res.json().catch(() => ({}))) as { error?: string }).error ?? "Something went wrong. Try again in a minute.");
    return res;
  } finally {
    inflight--;
    emit();
    done();
  }
}

/** Sends a photo's bytes (one JPEG from `shrinkPhoto`) and answers with the path to keep as an item's picture. */
export const uploadPicture = async (jpeg: Blob) => ((await (await postPhoto("/api/pictures", jpeg)).json()) as { image: string }).image;

/** The same for a photo of a gift card or voucher, which answers with its id. */
export const uploadCardPhoto = async (jpeg: Blob) => ((await (await postPhoto("/api/card-photos", jpeg)).json()) as { id: string }).id;

/** One photo of a gift card or voucher. It can show the code, so it's never kept on the device (server/src/cards.ts). */
export const cardPhoto = async (cardId: string, id: string) => (await postPhoto(`/api/cards/${cardId}/photos/${id}`)).blob();

export const errorText = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong. Try again in a minute.");
