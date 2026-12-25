import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";

/**
 * Dragging a row by its handle to a new spot on a page's list. The row follows the pointer; a line shows where it would land
 * (`drop-above` and `drop-below` in styles.css); letting go moves it. Pointer events, so a finger works as well as a mouse.
 * Positions are page coordinates measured when the drag starts, so scrolling while dragging keeps the math right.
 * `row(i)` goes on each row, `handle(i)` on its handle, which needs the class `grab`.
 */
export function useDragOrder(move: (index: number, delta: number) => void) {
  const [drag, setDrag] = useState<{ from: number; to: number; dy: number } | null>(null);
  const dragging = useRef<{ from: number; startY: number; startScroll: number; clientY: number; mids: number[]; to: number; raf: number } | null>(null);
  const rows = useRef<(HTMLDivElement | null)[]>([]);

  const track = () => {
    const d = dragging.current;
    if (!d) return;
    // Near the top or bottom edge, scroll so a long list can be dragged all the way.
    if (d.clientY < 90) window.scrollBy(0, -14);
    else if (d.clientY > window.innerHeight - 90) window.scrollBy(0, 14);
    const dy = d.clientY - d.startY + (window.scrollY - d.startScroll);
    const center = d.mids[d.from] + dy;
    let to = 0;
    d.mids.forEach((m, i) => {
      if (Math.abs(m - center) < Math.abs(d.mids[to] - center)) to = i;
    });
    d.to = to;
    setDrag((cur) => (cur && cur.to === to && cur.dy === dy ? cur : { from: d.from, to, dy }));
    d.raf = requestAnimationFrame(track);
  };
  const start = (e: PointerEvent, from: number) => {
    if (e.button !== 0 || dragging.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    // A row that's gone leaves its place in the array empty.
    const mids = rows.current.filter((el) => el !== null).map((el) => {
      const r = el.getBoundingClientRect();
      return r.top + window.scrollY + r.height / 2;
    });
    dragging.current = { from, startY: e.clientY, startScroll: window.scrollY, clientY: e.clientY, mids, to: from, raf: requestAnimationFrame(track) };
    setDrag({ from, to: from, dy: 0 });
  };
  const end = (commit: boolean) => {
    const d = dragging.current;
    if (!d) return;
    cancelAnimationFrame(d.raf);
    dragging.current = null;
    setDrag(null);
    if (commit && d.to !== d.from) move(d.from, d.to - d.from);
  };
  useEffect(() => () => cancelAnimationFrame(dragging.current?.raf ?? 0), []);

  return {
    row: (i: number): { rowRef: (el: HTMLDivElement | null) => void; className: string; style?: CSSProperties } => ({
      rowRef: (el) => {
        rows.current[i] = el;
      },
      style: drag?.from === i ? { transform: `translateY(${drag.dy}px)` } : undefined,
      className: drag?.from === i ? "dragging" : drag && drag.to !== drag.from && drag.to === i ? (drag.to > drag.from ? "drop-below" : "drop-above") : "",
    }),
    handle: (i: number) => ({
      onPointerDown: (e: PointerEvent) => start(e, i),
      onPointerMove: (e: PointerEvent) => {
        if (dragging.current) dragging.current.clientY = e.clientY;
      },
      onPointerUp: () => end(true),
      onPointerCancel: () => end(false),
    }),
  };
}
