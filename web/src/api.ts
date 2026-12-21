import { useEffect, useState } from "react";
import { forgetSavedAnswers, saveAnswer, savedAnswer, setOffline } from "./offline.ts";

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

const SESSION_KEY = "wishy-session";
/** The sign-in kept on this device and sent with every request, because Safari can drop the cookie the server sets. */
const savedSession = () => {
  try {
    return localStorage.getItem(SESSION_KEY) ?? undefined;
  } catch {
    return undefined;
  }
};
const keepSession = (session: string | undefined) => {
  try {
    if (session) localStorage.setItem(SESSION_KEY, session);
    else localStorage.removeItem(SESSION_KEY);
  } catch {}
};
const withSession = (headers: Record<string, string> = {}) => {
  const session = savedSession();
  return session ? { ...headers, "X-Wishy-Session": session } : headers;
};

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

/** Longest we wait for an answer. The slowest thing the server does (reading a store's page) takes about 10 seconds. */
const GIVE_UP_AFTER_MS = 30_000;

export async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  inflight++;
  emit();
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), GIVE_UP_AFTER_MS);
  try {
    let res: Response;
    try {
      res = await fetch(BASE + path, {
        method,
        credentials: "include",
        signal: stop.signal,
        headers: withSession(body === undefined ? undefined : { "Content-Type": "application/json" }),
        body: body === undefined ? undefined : JSON.stringify(body),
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
    const json = await res.json().catch(() => ({}));
    if (path === "/api/auth/verify" && res.ok) keepSession((json as { session?: string }).session);
    // Signed out here, or the server no longer knows this sign-in: don't keep sending it.
    if (path === "/api/auth/signout" || (res.status === 401 && !path.startsWith("/api/auth/"))) keepSession(undefined);
    if (path.startsWith("/api/auth/") || (method === "DELETE" && path === "/api/me")) forgetAnswers();
    if (!res.ok) {
      // Signed out, or the thing is gone: don't show the old answer next time.
      if (method === "GET") lastAnswers.delete(path);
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
  }
}

/** Sends a photo's bytes (one JPEG from `shrinkPhoto`) and answers with the path to keep as an item's picture. */
export async function uploadPicture(jpeg: Blob): Promise<string> {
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
        res = await fetch(BASE + "/api/pictures", { method: "POST", credentials: "include", signal: stop.signal, headers: withSession({ "Content-Type": "image/jpeg" }), body: jpeg });
      } catch {
        // Fall through to the next try.
      } finally {
        clearTimeout(timer);
      }
    }
    if (!res) throw new ApiError(0, "Couldn't reach Wishy. Check your connection and try again.");
    const json = (await res.json().catch(() => ({}))) as { image?: string; error?: string };
    if (!res.ok || !json.image) throw new ApiError(res.status, json.error ?? "Something went wrong. Try again in a minute.");
    return json.image;
  } finally {
    inflight--;
    emit();
  }
}

export const errorText = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong. Try again in a minute.");
