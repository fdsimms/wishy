import { useEffect, useState } from "react";
import { Icon } from "./ui.tsx";

const SEEN = "wishy-seen-gifter-note";

/**
 * What the owner of someone else's list can't see. In full the first time on this device (a card about
 * 100px tall, above every list's wishes); after that, one line, since the rule is the same on every list.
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
  if (seen)
    return (
      <p className="hint lockline">
        <Icon name="lock" size={16} />
        {name} can't see who's getting what.
      </p>
    );
  return (
    <div className="banner gifter">
      <Icon name="lock" className="em" size={20} />
      <div className="banner-text">
        <p>
          <b>{name} can't see</b> what's been bought, gifts that aren't on the list, ideas or comments.
        </p>
      </div>
    </div>
  );
}
