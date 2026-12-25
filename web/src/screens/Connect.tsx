import { useEffect, useState } from "react";
import { api, errorText } from "../api.ts";
import { go } from "../route.ts";
import { Loading } from "../skeletons.tsx";
import { Logo, Words, still, useTitle } from "../ui.tsx";

/**
 * Where connecting an assistant (Settings, Advanced) lands once it sends you here through the server's
 * /oauth/authorize. You're signed in by now (the app shows the sign-in screen first). Allow or Cancel
 * goes back to the assistant, which hears the answer.
 */
export function Connect({ query }: { query: Record<string, string> }) {
  useTitle("Connect an app");
  const [asking, setAsking] = useState<{ clientName: string; host: string } | null>(null);
  const [error, setError] = useState("");
  const [leaving, setLeaving] = useState(false);

  // GitHub Pages can't send a header that stops other sites showing this page in a frame, where a
  // hidden Allow button could be clicked by someone who never meant to. So it refuses to work in one.
  const framed = window.top !== window.self;

  useEffect(() => {
    if (framed) {
      setError("This page has to be opened on its own. Start connecting again from your assistant.");
      return;
    }
    api<{ clientName: string; host: string }>("GET", `/api/oauth/request?${new URLSearchParams(query)}`).then(setAsking, (e) => setError(errorText(e)));
  }, [query, framed]);

  const answer = async (allow: boolean) => {
    setLeaving(true);
    setError("");
    try {
      const { redirect } = await api<{ redirect: string }>("POST", "/api/oauth/answer", { query, allow });
      location.href = redirect;
    } catch (e) {
      setError(errorText(e));
      setLeaving(false);
    }
  };

  return (
    <div className="center">
      <Logo size={36} />
      {asking ? (
        <>
          <h1>Let {asking.clientName} use your Wishy?</h1>
          <Bullets />
          <p className="hint">
            You'll go back to {asking.host}. To disconnect it later, tap the circle with your wrapping paper at the top of Home, then Advanced.
          </p>
          <div className="row">
            <button className="btn primary" onClick={() => answer(true)} disabled={leaving}>
              Allow
            </button>
            <button className="btn" onClick={() => answer(false)} disabled={leaving}>
              Cancel
            </button>
          </div>
        </>
      ) : error ? (
        <>
          <p className="error">{error}</p>
          <button className="btn start" onClick={() => go("")}>
            Open Wishy
          </button>
        </>
      ) : (
        <Loading label="One moment" className="connectshape">
          <h1>
            Let <Words n={6} /> use your Wishy?
          </h1>
          <Bullets />
          <p className="hint">
            You'll go back to <Words n={9} />. To disconnect it later, tap the circle with your wrapping paper at the top of Home, then Advanced.
          </p>
          <div className="row" {...still}>
            <button className="btn primary">Allow</button>
            <button className="btn">Cancel</button>
          </div>
        </Loading>
      )}
      {asking && error && <p className="error">{error}</p>}
    </div>
  );
}

/** What it'll be able to do, whichever assistant it is. */
const Bullets = () => (
  <ul className="plainlist">
    <li>It can see your lists, the lists shared with you and your shopping.</li>
    <li>It can add to your list, change it, and mark gifts for you.</li>
    <li>It still can't see what anyone is getting you before the occasion it's for.</li>
  </ul>
);
