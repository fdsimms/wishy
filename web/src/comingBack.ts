import { useEffect, useRef } from "react";

/**
 * Runs `again` each time someone comes back to the page: switching back to the app, or tapping a notification about the
 * page that's already open. Other people change what's on it, and a gift's day can come while it's left open.
 */
export function useComingBack(again: () => void) {
  const latest = useRef(again);
  latest.current = again;
  useEffect(() => {
    const back = () => {
      if (document.visibilityState === "visible") latest.current();
    };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, []);
}
