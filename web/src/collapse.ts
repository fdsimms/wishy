import { useCallback, useState } from "react";

// Which sections of a long page the person has collapsed, kept on this device so a page comes back the way
// they left it. It's a layout preference, not data from the server, so signing in or out doesn't empty it.
// What's stored is only ids and group names. `scope` names the page (or the list) the keys belong to.

const KEY = (scope: string) => `wishy-closed:${scope}`;

function read(scope: string): Set<string> {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY(scope)) ?? "[]");
    return new Set(Array.isArray(parsed) ? parsed.filter((k): k is string => typeof k === "string") : []);
  } catch {
    return new Set();
  }
}

/** The keys collapsed on a page, and a way to flip one. */
export function useCollapsed(scope: string) {
  const [closed, setClosed] = useState(() => read(scope));
  const toggle = useCallback(
    (key: string) =>
      setClosed((prev) => {
        const next = new Set(prev);
        if (!next.delete(key)) next.add(key);
        try {
          if (next.size) localStorage.setItem(KEY(scope), JSON.stringify([...next]));
          else localStorage.removeItem(KEY(scope));
        } catch {
          // Storage full or off: it still collapses, it just isn't remembered.
        }
        return next;
      }),
    [scope],
  );
  return { isClosed: (key: string) => closed.has(key), toggle };
}
