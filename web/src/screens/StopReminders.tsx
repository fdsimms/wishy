import { useEffect, useRef, useState } from "react";
import { api, errorText } from "../api.ts";
import { go } from "../route.ts";
import { Loading } from "../skeletons.tsx";
import { Logo, Words, useTitle } from "../ui.tsx";

/** The "stop these emails" link from a reminder. Works without signing in. */
export function StopReminders({ token }: { token: string }) {
  useTitle("Reminder emails");
  const [state, setState] = useState<"working" | "done" | string>("working");
  const sent = useRef(false);
  useEffect(() => {
    // StrictMode runs effects twice in development; once is enough.
    if (sent.current) return;
    sent.current = true;
    api("POST", "/api/stop-reminders", { token }).then(
      () => setState("done"),
      (e) => setState(errorText(e)),
    );
  }, [token]);
  return (
    <div className="center">
      <Logo size={36} />
      {state === "working" ? (
        <Loading label="Turning off reminder emails" className="stack">
          <h1>
            <Words n={9} />
            <br />
            <Words n={12} />
            <br />
            <Words n={14} />
          </h1>
          <p className="hint">
            <Words n={38} />
            <br />
            <Words n={36} />
            <br />
            <Words n={28} />
          </p>
        </Loading>
      ) : state === "done" ? (
        <>
          <h1>You won't get reminder emails anymore</h1>
          <p className="hint">To turn them back on, sign in to Wishy, tap the circle with your wrapping paper at the top of Home and choose "Send me reminder emails".</p>
        </>
      ) : (
        <p className="error">{state}</p>
      )}
      <button className="btn start" onClick={() => go("")}>
        Open Wishy
      </button>
    </div>
  );
}
