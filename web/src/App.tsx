import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Me } from "../../shared/types.ts";
import { api, ApiError, errorText, forgetAnswers, signOut } from "./api.ts";
import { useRoute } from "./route.ts";
import { OfflineBar } from "./OfflineBar.tsx";
import { TabBar } from "./TabBar.tsx";
import { AccountContext, MeContext, NetworkBar, ShellBar, SlowNote, ToastProvider, TopBar } from "./ui.tsx";
import { CardsSkeleton, GroupsSkeleton, HomeSkeleton, ListSkeleton, PlanSkeleton, PlansSkeleton, ShoppingSkeleton } from "./skeletons.tsx";
import { SignIn, NamePrompt } from "./screens/SignIn.tsx";
import { Home } from "./screens/Home.tsx";
import { ListScreen } from "./screens/ListScreen.tsx";
import { forgetPush } from "./push.ts";
import { Shopping } from "./screens/Shopping.tsx";
import { Groups } from "./screens/Groups.tsx";
import { Cards } from "./screens/Cards.tsx";
import { PeopleRail } from "./People.tsx";
import { StopReminders } from "./screens/StopReminders.tsx";
import { Connect } from "./screens/Connect.tsx";
import { Plans } from "./screens/Plans.tsx";
import { StartPlan } from "./screens/StartPlan.tsx";
import { PlanScreen } from "./screens/PlanScreen.tsx";
import { PlanAfter } from "./screens/PlanAfter.tsx";
import { PlanEdit } from "./screens/PlanEdit.tsx";
import { JoinPlan } from "./screens/JoinPlan.tsx";
import { NameSheet } from "./sheets/NameSheet.tsx";
import { PaperSheet } from "./sheets/PaperSheet.tsx";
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
  const [papering, setPapering] = useState(false);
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

  // The account menu (your paper in the top bar) works the same on every screen.
  const account = useMemo(
    () => ({
      paper: () => setPapering(true),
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
        // Forgotten first: with no signal the rest takes a while, and the next person must not find these.
        forgetAnswers();
        await forgetPush();
        await signOut();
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

  // A plan's pages are the same with and without an account: someone can be on one with only its link.
  const me = state.kind === "in" ? state.me : undefined;
  const plan =
    route.name === "plan" ? (
      <PlanScreen key={route.id} id={route.id} signedIn={!!me} onSignedIn={load} />
    ) : route.name === "planafter" ? (
      <PlanAfter key={route.id} id={route.id} signedIn={!!me} onSignedIn={load} />
    ) : route.name === "planedit" ? (
      <PlanEdit key={route.id} id={route.id} signedIn={!!me} onSignedIn={load} />
    ) : route.name === "join" ? (
      <JoinPlan key={route.link} link={route.link} name={me?.name} onSignedIn={load} />
    ) : null;

  let screen;
  if (route.name === "stop-reminders") screen = <Page><StopReminders token={route.token} /></Page>;
  else if (route.name === "signin") screen = <Page><SignIn token={route.token} listId={route.listId} next={route.next} onSignedIn={load} /></Page>;
  else if (state.kind === "loading")
    // Before we know who you are: the page's shape, so nothing jumps, and a note if it takes a while.
    screen = (
      <>
        <ShellBar phone={route.name === "home"} />
        <Page>
          {route.name === "list" ? <ListSkeleton /> : route.name === "shopping" ? <ShoppingSkeleton /> : route.name === "groups" ? <GroupsSkeleton /> : route.name === "cards" ? <CardsSkeleton /> : route.name === "plans" || route.name === "startplan" ? <PlansSkeleton /> : plan ? <PlanSkeleton /> : <HomeSkeleton />}
          <SlowNote onRetry={load} />
        </Page>
      </>
    );
  // A plan opens for someone with only its link, and with no signal as it was last seen, even when who they are can't be asked.
  else if ((state.kind === "out" || state.kind === "error") && plan) screen = <Page>{plan}</Page>;
  else if (state.kind === "error")
    screen = (
      <Page>
        <div className="center">
          <p className="error">{state.message}</p>
          <button className="btn" onClick={load}>
            Try again
          </button>
        </div>
      </Page>
    );
  else if (state.kind === "out") screen = <Page><SignIn onSignedIn={load} /></Page>;
  else if (!state.me.named) screen = <Page><NamePrompt me={state.me} suggested={state.me.suggestedName} onDone={load} /></Page>;
  else {
    // Someone else's list has the people down the side on a wide window (People.tsx), so you can go from one to the next.
    const railed = route.name === "list" && route.id !== state.me.myList;
    screen = (
      <MeContext.Provider value={state.me}>
        <AccountContext.Provider value={account}>
          {route.name !== "connect" && <TopBar phone={route.name === "home"} />}
          <Page className={railed ? "page railed" : "page"}>
            {railed && <PeopleRail listId={route.id} />}
            {route.name === "connect" ? (
              <Connect query={route.query} />
            ) : route.name === "list" ? (
              <ListScreen key={route.id} id={route.id} opens={route.open} tab={route.tab} wish={route.wish} />
            ) : route.name === "shopping" ? (
              <Shopping />
            ) : route.name === "groups" ? (
              <Groups />
            ) : route.name === "cards" ? (
              <Cards />
            ) : route.name === "plans" ? (
              <Plans />
            ) : route.name === "startplan" ? (
              <StartPlan again={route.again} />
            ) : plan ? (
              plan
            ) : (
              <Home />
            )}
          </Page>
          {/* Editing a plan's list has its own bar down there, with Save. */}
          {route.name !== "connect" && route.name !== "planedit" && <TabBar route={route} place="bottom" />}
          {touring && <TourSheet onClose={closeTour} />}
          {installing && <InstallSheet onClose={() => setInstalling(false)} />}
          {advanced && <AdvancedSheet onClose={() => setAdvanced(false)} />}
          {papering && <PaperSheet person={state.me} own onSaved={load} onClose={() => setPapering(false)} />}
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
  }

  return (
    <ToastProvider>
      <NetworkBar />
      <OfflineBar />
      {screen}
    </ToastProvider>
  );
}

/** What a screen sits in: its width and side margins (styles.css, "The page"). */
const Page = ({ className = "page", children }: { className?: string; children: ReactNode }) => <div className={className}>{children}</div>;
