import { useEffect, useState } from "react";

// GitHub Pages can't send every path to index.html, so the app routes on the hash:
// #/ (home), #/list/<id>[/share], #/shopping, #/signin/<token>[/<listId>]. "/share" opens the list
// with its sharing sheet up, for Home's "Share your list".
export type Route =
  | { name: "home" }
  | { name: "list"; id: string; share?: boolean }
  | { name: "shopping" }
  | { name: "signin"; token: string; listId?: string };

export function parse(hash: string): Route {
  const [name, a, b] = hash.replace(/^#\/?/, "").split("/");
  if (name === "list" && a) return { name: "list", id: a, share: b === "share" };
  if (name === "shopping") return { name: "shopping" };
  if (name === "signin" && a) return { name: "signin", token: a, listId: b || undefined };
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
