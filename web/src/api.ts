// The server lives on its own subdomain; the session cookie is sent because both are frankiesimms.com.
const BASE = (import.meta.env.VITE_API_URL as string | undefined) ?? "http://localhost:8787";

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
        headers: body === undefined ? undefined : { "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw new ApiError(0, "Couldn't reach Wishy. Check your connection and try again.");
    }
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new ApiError(res.status, (json as { error?: string }).error ?? "Something went wrong. Try again in a minute.");
    return json as T;
  } finally {
    clearTimeout(timer);
    inflight--;
    emit();
  }
}

export const errorText = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong. Try again in a minute.");
