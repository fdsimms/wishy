import type { Route } from "./route.ts";
import { Icon, useMe, type IconName } from "./ui.tsx";

/**
 * The three places people go most: Home, their own list for this Christmas, and Your shopping. On a phone it's fixed
 * to the bottom of the screen (App renders it once, `place="bottom"`); from 700px wide it sits in the top bar
 * (TopBar, `place="top"`), and the other one is hidden by styles.css. "My list" opens Home when there's no single
 * list for this Christmas to open (Me.myList).
 */
export function TabBar({ route, place }: { route: Route; place: "top" | "bottom" }) {
  const me = useMe();
  const tabs: { label: string; icon: IconName; href: string; on: boolean }[] = [
    { label: "Home", icon: "home", href: "#/", on: route.name === "home" },
    { label: "My list", icon: "gift", href: me.myList ? `#/list/${me.myList}` : "#/", on: route.name === "list" && route.id === me.myList },
    { label: "Shopping", icon: "bag", href: "#/shopping", on: route.name === "shopping" },
  ];
  return (
    <nav className={`tabbar tabbar-${place}`} aria-label="Main">
      {tabs.map((t) => (
        <a key={t.label} href={t.href} className={t.on ? "on" : undefined} aria-current={t.on ? "page" : undefined}>
          <Icon name={t.icon} size={place === "bottom" ? 22 : 18} />
          {t.label}
        </a>
      ))}
    </nav>
  );
}
