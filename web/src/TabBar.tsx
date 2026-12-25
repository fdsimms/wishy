import type { Me } from "../../shared/types.ts";
import { seenAnswer } from "./api.ts";
import type { Route } from "./route.ts";
import { Icon, useMe, type IconName } from "./ui.tsx";

/**
 * The four places people go most: Home, their own list, plans, and Shopping. On a phone it's fixed
 * to the bottom of the screen (App renders it once, `place="bottom"`); from 700px wide it's words in the top bar
 * (TopBar, `place="top"`), and the other one is hidden by styles.css. "My list" opens Home when there's no single
 * list to open (Me.myList). Someone else's list, Groups and sharing, and gift cards are all reached from Home, so they're part of it.
 */
export function TabBar({ route, place }: { route: Route; place: "top" | "bottom" }) {
  // While the app is finding out who you are, whoever it was last time.
  const me = useMe() ?? seenAnswer<Me>("/api/me");
  const tabs: { label: string; icon: IconName; href: string; on: boolean }[] = [
    { label: "Home", icon: "home", href: "#/", on: route.name === "home" || route.name === "groups" || route.name === "cards" || (route.name === "list" && route.id !== me?.myList) },
    { label: "My list", icon: "gift", href: me?.myList ? `#/list/${me.myList}` : "#/", on: route.name === "list" && route.id === me?.myList },
    { label: "Plans", icon: "checklist", href: "#/plans", on: ["plans", "startplan", "plan", "planafter", "planedit", "join"].includes(route.name) },
    { label: "Shopping", icon: "bag", href: "#/shopping", on: route.name === "shopping" },
  ];
  return (
    <nav className={`tabbar tabbar-${place}`} aria-label="Main">
      {tabs.map((t) => (
        <a key={t.label} href={t.href} className={t.on ? "on" : undefined} aria-current={t.on ? "page" : undefined}>
          <Icon name={t.icon} size={24} weight={t.on ? 2.3 : 1.7} />
          {t.label}
        </a>
      ))}
    </nav>
  );
}
