import { useEffect, useState } from "react";

const SEEN = "wishy-seen-gifter-note";

/**
 * What the owner of someone else's list can't see, said once on this device: the first time they open anyone's
 * list. After that, picking a wish, the gifts on it and the comments each say it where it matters.
 */
export function GifterNote({ name }: { name: string }) {
  const [seen] = useState(() => {
    try {
      return localStorage.getItem(SEEN) === "1";
    } catch {
      return false;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(SEEN, "1");
    } catch {}
  }, []);
  if (seen) return null;
  return (
    <div className="callout">
      <p>
        <b>{name} can't see</b> what's been bought, gifts that aren't on the list, ideas or comments.
      </p>
    </div>
  );
}
