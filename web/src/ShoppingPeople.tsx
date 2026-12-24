import { useEffect, useRef, useState } from "react";
import type { Person } from "../../shared/types.ts";
import { Avatar } from "./papers.tsx";

export type NavPerson = { person: Person; note: string };

/** The id of a person's gifts on Shopping, which the people list jumps to. */
export const shopCardId = (personId: string) => `shop-${personId}`;

const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Shopping's list of people: tap one to jump to their card, and the one you're looking at is
 * marked. In the rail on a wide window (one per line, with what's left), and a row of names that
 * stays at the top while you scroll on a phone. Each is hidden by CSS where the other shows.
 */
export function ShoppingPeople({ people, layout, jump }: { people: NavPerson[]; layout: "rail" | "strip"; jump: (personId: string) => void }) {
  const current = useCurrentCard(people.map((p) => p.person.id));
  const box = useRef<HTMLElement>(null);

  // On a phone the strip scrolls sideways, so keep the marked name in sight as the page moves.
  useEffect(() => {
    if (layout !== "strip" || !box.current || !current) return;
    const el = box.current.querySelector<HTMLElement>(`[data-id="${current}"]`);
    if (!el) return;
    const strip = box.current;
    if (el.offsetLeft < strip.scrollLeft || el.offsetLeft + el.offsetWidth > strip.scrollLeft + strip.clientWidth)
      strip.scrollTo({ left: el.offsetLeft - 16, behavior: still() ? "auto" : "smooth" });
  }, [current, layout]);

  if (people.length < 2) return null;

  return (
    <nav ref={box} className={`no-print ${layout === "rail" ? "shoppeople" : "shopstrip"}`} aria-label="People">
      {people.map(({ person, note }) => (
        <button key={person.id} data-id={person.id} className={layout === "rail" ? "listcard" : "chip personchip"} aria-current={current === person.id ? "true" : undefined} onClick={() => jump(person.id)}>
          <Avatar person={person} size={layout === "rail" ? 40 : 28} />
          {layout === "rail" ? (
            <span className="meta">
              <span className="rowtitle">{person.name}</span>
              {note && <span className="sub">{note}</span>}
            </span>
          ) : (
            person.name
          )}
        </button>
      ))}
    </nav>
  );
}

/** The room `useJump` has added under the cards, in pixels. */
const roomUnder = (cards: HTMLElement | null | undefined) => parseFloat(cards?.style.paddingBottom ?? "") || 0;

/**
 * Jumps to a person's card, bringing it to the top of the window. Near the end of the page there isn't enough
 * below the last few cards for that, so tapping their names would do nothing: the jump adds the room it's short
 * of under the cards, and it goes away again as the person scrolls back up. Shopping calls this once, for both layouts.
 */
export function useJump() {
  const cards = useRef<HTMLElement | null>(null);
  // From a jump until the person scrolls by hand: the page is still on its way, so the room has to stay.
  const jumping = useRef(false);

  useEffect(() => {
    const byHand = () => {
      jumping.current = false;
    };
    const trim = () => {
      const room = roomUnder(cards.current);
      if (jumping.current || !room) return;
      const used = scrollY + innerHeight - (document.documentElement.scrollHeight - room);
      if (used < room) cards.current!.style.paddingBottom = used > 0 ? `${used}px` : "";
    };
    const hands = ["pointerdown", "wheel", "keydown"] as const;
    for (const h of hands) addEventListener(h, byHand, { passive: true });
    addEventListener("scroll", trim, { passive: true });
    return () => {
      for (const h of hands) removeEventListener(h, byHand);
      removeEventListener("scroll", trim);
    };
  }, []);

  return (personId: string) => {
    const card = document.getElementById(shopCardId(personId));
    if (!card) return;
    cards.current = card.parentElement;
    const room = roomUnder(cards.current);
    const canScroll = document.documentElement.scrollHeight - room - innerHeight - scrollY;
    const short = Math.ceil(card.getBoundingClientRect().top - parseFloat(getComputedStyle(card).scrollMarginTop) - canScroll);
    // Never less than there is already, which would move the page before it scrolls.
    if (short > room) cards.current!.style.paddingBottom = `${short}px`;
    jumping.current = true;
    card.scrollIntoView({ behavior: still() ? "auto" : "smooth", block: "start" });
  };
}

/** Which of these people's cards is at the top of the window: the last one whose top has scrolled past a line near it. */
function useCurrentCard(ids: string[]) {
  const [current, setCurrent] = useState<string | null>(null);
  const key = ids.join(",");
  useEffect(() => {
    let frame = 0;
    const check = () => {
      frame = 0;
      // Below the sticky strip on a phone, a little way down the window on a wide one.
      const line = 160;
      let at: string | null = ids[0] ?? null;
      for (const id of ids) {
        const el = document.getElementById(shopCardId(id));
        if (el && el.getBoundingClientRect().top <= line) at = id;
      }
      // At the very bottom, the last card may never reach the line: mark it once the page can't go further. Not
      // when a jump added room under the cards: then the one jumped to is at the line.
      const room = roomUnder(document.getElementById(shopCardId(ids[0] ?? ""))?.parentElement);
      if (!room && innerHeight + scrollY >= document.documentElement.scrollHeight - 2) {
        const last = [...ids].reverse().find((id) => {
          const el = document.getElementById(shopCardId(id));
          return el && el.getBoundingClientRect().top < innerHeight;
        });
        if (last) at = last;
      }
      setCurrent(at);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(check);
    };
    check();
    addEventListener("scroll", onScroll, { passive: true });
    addEventListener("resize", onScroll);
    return () => {
      removeEventListener("scroll", onScroll);
      removeEventListener("resize", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [key]);
  return current;
}
