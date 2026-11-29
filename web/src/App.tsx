import { useCallback, useEffect, useMemo, useState } from "react";
import type { Me } from "../../shared/types.ts";
import { api, ApiError, errorText } from "./api.ts";
import { useRoute } from "./route.ts";
import { AccountContext, MeContext, NetworkBar, ShellBar, SlowNote, ToastProvider } from "./ui.tsx";
import { HomeSkeleton, ListSkeleton, ShoppingSkeleton } from "./skeletons.tsx";
import { SignIn, NamePrompt } from "./screens/SignIn.tsx";
import { Home } from "./screens/Home.tsx";
import { ListScreen } from "./screens/ListScreen.tsx";
import { Shopping } from "./screens/Shopping.tsx";
import { NameSheet } from "./sheets/NameSheet.tsx";
import { DeleteAccountSheet } from "./sheets/DeleteAccountSheet.tsx";

type State = { kind: "loading" } | { kind: "out" } | { kind: "in"; me: Me } | { kind: "error"; message: string };

export function App() {
  const route = useRoute();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [naming, setNaming] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    try {
      setState({ kind: "in", me: await api<Me>("GET", "/api/me") });
    } catch (e) {
      setState(e instanceof ApiError && e.status === 401 ? { kind: "out" } : { kind: "error", message: errorText(e) });
    }
  }, []);

  // The account menu (your name in the top bar) works the same on every screen.
  const account = useMemo(
    () => ({
      rename: () => setNaming(true),
      remove: () => setDeleting(true),
      signOut: async () => {
        await api("POST", "/api/auth/signout").catch(() => {});
        setState({ kind: "out" });
      },
    }),
    [],
  );

  useEffect(() => {
    // A sign-in link is handled by its own screen, which signs in first.
    if (route.name !== "signin") load();
  }, [load, route.name === "signin"]);

  let screen;
  if (route.name === "signin") screen = <SignIn token={route.token} listId={route.listId} onSignedIn={load} />;
  else if (state.kind === "loading")
    // Before we know who you are: the page's shape, so nothing jumps, and a note if it takes a while.
    screen = (
      <>
        <ShellBar back={route.name !== "home"} />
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
          {route.name === "list" ? <ListScreen key={route.id} id={route.id} share={route.share} /> : route.name === "shopping" ? <Shopping /> : <Home />}
          {naming && <NameSheet onSaved={load} onClose={() => setNaming(false)} />}
          {deleting && (
            <DeleteAccountSheet
              onDeleted={() => {
                setDeleting(false);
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
      {screen}
    </ToastProvider>
  );
}
