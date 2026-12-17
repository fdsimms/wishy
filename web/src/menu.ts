import { useEffect, useRef, useState } from "react";

/**
 * What a small pop-up menu does, for the menu on your name (AccountMenu in ui.tsx) and a card's "More"
 * (MoreMenu.tsx): opening puts focus on its first item; arrow keys, Home and End move through the items;
 * Escape closes it and returns to the button; Tab or a tap anywhere else closes it. `wrap` goes on the
 * element holding the button and the menu, `trigger` on the button, and `onKeyDown={key}` on `wrap`.
 * `choose(action)` closes the menu and then does the action, with focus back on the button first, so a
 * sheet opened from the menu returns there when it closes.
 */
export function useMenu() {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    wrap.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    const away = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  const key = (e: React.KeyboardEvent) => {
    if (!open) return;
    const items = [...(wrap.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    const at = items.indexOf(document.activeElement as HTMLElement);
    const to = (i: number) => {
      e.preventDefault();
      items[(i + items.length) % items.length]?.focus();
    };
    if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
      trigger.current?.focus();
    } else if (e.key === "Tab") setOpen(false);
    else if (e.key === "ArrowDown") to(at + 1);
    else if (e.key === "ArrowUp") to(at - 1);
    else if (e.key === "Home") to(0);
    else if (e.key === "End") to(items.length - 1);
  };

  const choose = (action: () => void) => {
    trigger.current?.focus();
    setOpen(false);
    action();
  };

  return { open, setOpen, wrap, trigger, key, choose };
}
