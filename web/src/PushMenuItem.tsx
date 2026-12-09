import { useEffect, useState } from "react";
import { errorText } from "./api.ts";
import { Icon, useToast } from "./ui.tsx";
import { type PushState, pushState, turnOffPush, turnOnPush } from "./push.ts";

/** The account menu's row for notifications on this device. Not shown where the browser or server can't do them. */
export function PushMenuItem({ choose }: { choose: (action: () => void) => void }) {
  const [state, setState] = useState<PushState>("unsupported");
  const toast = useToast();
  useEffect(() => {
    pushState().then(setState);
  }, []);
  if (state === "unsupported") return null;
  const change = async () => {
    try {
      const next = state === "on" ? await turnOffPush() : await turnOnPush();
      setState(next);
      toast(next === "on" ? "Notifications are on for this device." : next === "blocked" ? "Notifications are blocked. Allow them for Wishy in your device's settings." : "Notifications are off for this device.");
    } catch (e) {
      toast(errorText(e));
    }
  };
  return (
    <button role="menuitem" tabIndex={-1} onClick={() => choose(change)}>
      <Icon name="bell" size={18} /> {state === "on" ? "Stop notifications on this device" : "Notify this device"}
    </button>
  );
}
