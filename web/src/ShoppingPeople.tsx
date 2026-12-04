import { useEffect, useRef, useState } from "react";
import type { Person, ShoppingGift } from "../../shared/types.ts";
import { Avatar } from "./ui.tsx";

export type NavPerson = { person: Person; note: string };

/** The id of a person's card on Your shopping, which the people list jumps to. */
export const shopCardId = (personId: string) => `shop-${personId}`;

/** What's left for someone, from the gifts you're getting them: one short fact for the people list. */
export function leftFor(gifts: ShoppingGift[]) {
  const notBought = gifts.filter((g) => g.status === "getting").length;
  const notWrapped = gifts.filter((g) => !(g.status === "bought" && g.stage === "wrapped")).length;
  if (gifts.length === 0) return "No gifts yet";
  if (notBought > 0) return `${notBought} not bought yet`;
  if (notWrapped > 0) return `${notWrapped} not wrapped yet`;
  return "All wrapped";
}

const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Your shopping's list of people: tap one to jump to their card, and the one you're looking at is
 * marked. In the rail on a wide window (one per line, with what's left), and a row of names that
 * stays at the top while you scroll on a phone. Each is hidden by CSS where the other shows.
 */
export function ShoppingPeople({ people, layout }: { people: NavPerson[]; layout: "rail" | "strip" }) {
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
  const jump = (id: string) => document.getElementById(shopCardId(id))?.scrollIntoView({ behavior: still() ? "auto" : "smooth", block: "start" });

  return (
    <nav ref={box} className={`no-print ${layout === "rail" ? "group shoppeople" : "shopstrip"}`} aria-label="People">
      {people.map(({ person, note }) => (
        <button key={person.id} data-id={person.id} className={layout === "rail" ? "listcard personjump" : "chip personchip"} aria-current={current === person.id ? "true" : undefined} onClick={() => jump(person.id)}>
          <Avatar person={person} size={layout === "rail" ? 28 : 22} />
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
      // At the very bottom, the last card may never reach the line: mark it once the page can't go further.
      if (innerHeight + scrollY >= document.documentElement.scrollHeight - 2) {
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
