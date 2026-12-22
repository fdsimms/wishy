import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Me } from "../../shared/types.ts";
import { api, ApiError, errorText, forgetAnswers } from "./api.ts";
import { useRoute } from "./route.ts";
import { OfflineBar } from "./OfflineBar.tsx";
import { TabBar } from "./TabBar.tsx";
import { AccountContext, MeContext, NetworkBar, ShellBar, SlowNote, ToastProvider } from "./ui.tsx";
import { HomeSkeleton, ListSkeleton, ShoppingSkeleton } from "./skeletons.tsx";
import { SignIn, NamePrompt } from "./screens/SignIn.tsx";
import { Home } from "./screens/Home.tsx";
import { ListScreen } from "./screens/ListScreen.tsx";
import { forgetPush } from "./push.ts";
import { Shopping } from "./screens/Shopping.tsx";
import { StopReminders } from "./screens/StopReminders.tsx";
import { Connect } from "./screens/Connect.tsx";
import { NameSheet } from "./sheets/NameSheet.tsx";
import { PasswordSheet, rememberPasswordOffered, shouldOfferPassword } from "./sheets/PasswordSheet.tsx";
import { DeleteAccountSheet } from "./sheets/DeleteAccountSheet.tsx";
import { AdvancedSheet } from "./sheets/AdvancedSheet.tsx";
import { InstallSheet } from "./sheets/InstallSheet.tsx";
import { TourSheet } from "./sheets/TourSheet.tsx";

type State = { kind: "loading" } | { kind: "out" } | { kind: "in"; me: Me } | { kind: "error"; message: string };

export function App() {
  const route = useRoute();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [naming, setNaming] = useState(false);
  const [password, setPassword] = useState<false | "set" | "offer">(false);
  const [deleting, setDeleting] = useState(false);
  const [touring, setTouring] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [advanced, setAdvanced] = useState(false);
  // "Hide gift details" is a choice for this device, so it's kept here and not on the server.
  const [hideGifts, setHideGiftsState] = useState(() => {
    try {
      return localStorage.getItem("wishy-hide-gifts") === "1";
    } catch {
      return false;
    }
  });
  // styles.css blurs everything marked "gift-private" while this is set.
  useEffect(() => {
    document.documentElement.toggleAttribute("data-hide-gifts", hideGifts);
  }, [hideGifts]);
  const setHideGifts = useCallback((on: boolean) => {
    setHideGiftsState(on);
    try {
      localStorage.setItem("wishy-hide-gifts", on ? "1" : "0");
    } catch {}
  }, []);

  const load = useCallback(async () => {
    try {
      setState({ kind: "in", me: await api<Me>("GET", "/api/me") });
    } catch (e) {
      setState(e instanceof ApiError && e.status === 401 ? { kind: "out" } : { kind: "error", message: errorText(e) });
    }
  }, []);

  // Seen from now on, here at once and on the server for next time (and other devices). If saving
  // fails, the worst that happens is that Home offers the tour again next time.
  const stateNow = useRef(state);
  stateNow.current = state;
  const markTourSeen = useCallback(() => {
    const s = stateNow.current;
    if (s.kind !== "in" || s.me.tourSeen) return;
    setState({ kind: "in", me: { ...s.me, tourSeen: true } });
    api("POST", "/api/me/tour").catch(() => {});
  }, []);

  // The account menu (your name in the top bar) works the same on every screen.
  const account = useMemo(
    () => ({
      rename: () => setNaming(true),
      password: () => setPassword("set"),
      tour: () => setTouring(true),
      dismissTour: markTourSeen,
      install: () => setInstalling(true),
      reminders: async (on: boolean) => {
        await api("PUT", "/api/me/reminders", { on }).catch(() => {});
        await load();
      },
      remove: () => setDeleting(true),
      advanced: () => setAdvanced(true),
      hideGifts,
      setHideGifts,
      signOut: async () => {
        // Forgotten first: with no signal the request fails, and the next person must not find these.
        forgetAnswers();
        await forgetPush();
        await api("POST", "/api/auth/signout").catch(() => {});
        setState({ kind: "out" });
      },
    }),
    [hideGifts, setHideGifts, load, markTourSeen],
  );

  useEffect(() => {
    // A sign-in link is handled by its own screen, which signs in first.
    if (route.name !== "signin" && route.name !== "stop-reminders") load();
  }, [load, route.name === "signin" || route.name === "stop-reminders"]);

  // Right after signing in by email, ask once whether to set a password. Not over the name prompt of a new person.
  const signedIn = state.kind === "in" && state.me.named ? state.me : null;
  useEffect(() => {
    if (signedIn && shouldOfferPassword(signedIn.hasPassword)) setPassword("offer");
  }, [signedIn?.id]);

  // Closing the tour counts as having seen it. Home offers it (TourCard) until then, rather than
  // opening it over a screen they haven't seen yet.
  const closeTour = () => {
    setTouring(false);
    markTourSeen();
  };

  let screen;
  if (route.name === "stop-reminders") screen = <StopReminders token={route.token} />;
  else if (route.name === "signin") screen = <SignIn token={route.token} listId={route.listId} next={route.next} onSignedIn={load} />;
  else if (state.kind === "loading")
    // Before we know who you are: the page's shape, so nothing jumps, and a note if it takes a while.
    screen = (
      <>
        <ShellBar back={route.name === "list"} />
        {route.name === "list" ? <ListSkeleton /> : route.name === "shopping" ? <ShoppingSkeleton /> : <HomeSkeleton />}
        <SlowNote onRetry={load} />
      </>
    );
  else if (state.kind === "error")
    screen = (
      <div className="center">
        <p className="error">{state.message}</p>
        <button className="btn" onClick={load}>
          Try again
        </button>
      </div>
    );
  else if (state.kind === "out") screen = <SignIn onSignedIn={load} />;
  else if (!state.me.named) screen = <NamePrompt suggested={state.me.suggestedName} onDone={load} />;
  else
    screen = (
      <MeContext.Provider value={state.me}>
        <AccountContext.Provider value={account}>
          {route.name === "connect" ? <Connect query={route.query} /> : route.name === "list" ? <ListScreen key={route.id} id={route.id} opens={route.open} tab={route.tab} /> : route.name === "shopping" ? <Shopping /> : <Home />}
          {route.name !== "connect" && <TabBar route={route} place="bottom" />}
          {touring && <TourSheet onClose={closeTour} />}
          {installing && <InstallSheet onClose={() => setInstalling(false)} />}
          {advanced && <AdvancedSheet onClose={() => setAdvanced(false)} />}
          {naming && <NameSheet onSaved={load} onClose={() => setNaming(false)} />}
          {password && (
            <PasswordSheet
              offer={password === "offer"}
              onSaved={load}
              onClose={() => {
                setPassword(false);
                if (password === "offer") rememberPasswordOffered();
              }}
            />
          )}
          {deleting && (
            <DeleteAccountSheet
              onDeleted={() => {
                setDeleting(false);
                void forgetPush();
                setState({ kind: "out" });
              }}
              onClose={() => setDeleting(false)}
            />
          )}
        </AccountContext.Provider>
      </MeContext.Provider>
    );

  return (
    <ToastProvider>
      <NetworkBar />
      <OfflineBar />
      {screen}
    </ToastProvider>
  );
}
