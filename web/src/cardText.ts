import type { Card } from "../../shared/cards.ts";
import { iconFor, type WishIconName } from "./wishIcon.tsx";

// What a gift card or voucher says about itself (screens/Cards.tsx). server/test/cardText.test.ts checks it.

/** "$32.50 left", "7 left", or "" for one that's used once and hasn't been. */
export function saysLeft(c: Pick<Card, "kind" | "left">): string {
  if (!c.left) return "Used up";
  if (c.kind === "once") return "";
  return `${c.kind === "money" ? `$${(c.left / 100).toFixed(c.left % 100 ? 2 : 0)}` : c.left} left`;
}

/** Always with its year: these last a year or more, and most are given at the end of one. */
const fullDate = (ymd: string) => {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
};
export const isOver = (c: Pick<Card, "useBy">, today: string) => !!c.useBy && c.useBy < today;
/** "Use it by September 5, 2027", or once that day has gone, "It ended on September 5, 2027". */
export const saysUseBy = (c: Pick<Card, "useBy">, today: string) => (!c.useBy ? "" : `${isOver(c, today) ? "It ended on" : "Use it by"} ${fullDate(c.useBy)}`);

/** The ones to use soonest first, then the ones with no last day, newest first as they came, then the ones whose day has gone. */
export function inOrder<T extends Pick<Card, "useBy">>(cards: T[], today: string): T[] {
  const place = (c: T) => (isOver(c, today) ? 2 : c.useBy ? 0 : 1);
  return [...cards].sort((a, b) => place(a) - place(b) || (a.useBy ?? "").localeCompare(b.useBy ?? ""));
}

/** What its name says it's for ("Baseball vouchers" is a ball), or a card. */
export function cardIcon(title: string): WishIconName {
  const icon = iconFor(title);
  return icon === "gift" ? "card" : icon;
}

/** A web address typed without its https:// gets one. Anything else is left for the server to refuse. */
export const withHttps = (link: string) => (/^[\w-]+(\.[\w-]+)+([/?#:]|$)/.test(link.trim()) ? `https://${link.trim()}` : link.trim());
