import { useEffect, useState } from "react";

// GitHub Pages can't send every path to index.html, so the app routes on the hash:
// #/ (home), #/list/<id>[/share, /add, /gifts, /comments or /wish/<wish id>], #/shopping, #/groups, #/cards (gift cards and vouchers), #/signin/<token>[/<listId> or /connect?<request>]. "/share" opens the list
// with its sharing sheet up, for Home's "Share my list", and "/add" with the "Add a wish" form up, for Home's "Add a wish". "/gifts" and "/comments" open a gifter's list on that tab, and "/wish/<id>" with that wish open. #/connect?<OAuth request> is where the
// server's /oauth/authorize sends someone connecting Claude: they sign in if they have to, then Allow or Cancel. #/add?url=<link> isn't a page: sharedLink.ts
// takes the link before the app starts, and your list opens with "Add a wish" filled in.
// Plans: #/plans, #/plans/new[/<the plan to start again>], #/plan/<id>[/after or /edit] and #/join/<the plan's link>. Those
// work without an account (App), and someone who signs in on the way to one comes back to it: #/signin/<token>/join/<link>. An invitation emailed to someone is #/signin/<token>/plan/<id>.
export type Route =
  | { name: "home" }
  | { name: "list"; id: string; open?: "share" | "add"; tab?: "gifts" | "comments"; wish?: string }
  | { name: "shopping" }
  | { name: "groups" }
  | { name: "cards" }
  | { name: "plans" }
  | { name: "startplan"; again?: string }
  | { name: "plan"; id: string }
  | { name: "planafter"; id: string }
  | { name: "planedit"; id: string }
  | { name: "join"; link: string }
  | { name: "signin"; token: string; listId?: string; next?: string }
  | { name: "stop-reminders"; token: string }
  | { name: "connect"; query: Record<string, string> };

export function parse(hash: string): Route {
  const [path, search = ""] = hash.replace(/^#\/?/, "").split("?");
  const [name, a, b, c] = path.split("/");
  if (name === "connect") return { name: "connect", query: Object.fromEntries(new URLSearchParams(search)) };
  if (name === "list" && a) return { name: "list", id: a, open: b === "share" || b === "add" ? b : undefined, tab: b === "gifts" || b === "comments" ? b : undefined, wish: b === "wish" && c ? c : undefined };
  if (name === "shopping") return { name: "shopping" };
  if (name === "groups") return { name: "groups" };
  if (name === "cards") return { name: "cards" };
  if (name === "plans") return a === "new" ? { name: "startplan", again: b || undefined } : { name: "plans" };
  if (name === "plan" && a) return { name: b === "after" ? "planafter" : b === "edit" ? "planedit" : "plan", id: a };
  if (name === "join" && a) return { name: "join", link: a };
  // A sign-in link sent from the Connect page goes back to it: #/signin/<token>/connect?<request>.
  if (name === "signin" && a && b === "connect") return { name: "signin", token: a, next: `connect?${search}` };
  if (name === "signin" && a && (b === "join" || b === "plan") && c) return { name: "signin", token: a, next: `${b}/${c}` };
  if (name === "signin" && a) return { name: "signin", token: a, listId: b || undefined };
  if (name === "stop-reminders" && a) return { name: "stop-reminders", token: a };
  return { name: "home" };
}

export const go = (path: string) => {
  location.hash = "#/" + path;
};

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parse(location.hash));
  useEffect(() => {
    const on = () => {
      setRoute(parse(location.hash));
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return route;
}
