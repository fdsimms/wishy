import { useEffect, useRef } from "react";

/** The foil is counted as this many squares, to know how much has been scratched. */
const ACROSS = 20;
const DOWN = 4;
/** With this many of them scratched, the rest of the foil goes. */
const ENOUGH = 42;

/**
 * A gift card's code under foil to scratch off with a finger. `shown` takes the foil away, and is what the "Show the
 * code" button sets: a screen reader is told nothing here until then.
 */
export function ScratchCode({ code, shown, onScratched }: { code: string; shown: boolean; onScratched: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const cells = useRef(new Set<number>());
  const at = useRef<{ id: number; x: number; y: number } | null>(null);

  useEffect(() => {
    const c = canvas.current;
    if (!c || shown) return;
    const paint = () => {
      const g = c.getContext("2d");
      const { offsetWidth: w, offsetHeight: h } = c;
      if (!g || !w) return;
      const k = window.devicePixelRatio || 1;
      c.width = w * k;
      c.height = h * k;
      g.scale(k, k);
      const foil = g.createLinearGradient(0, 0, w, h);
      for (const [stop, color] of [[0, "#b9bcc3"], [0.45, "#e2e4e8"], [0.6, "#c3c6cc"], [1, "#a9adb6"]] as const) foil.addColorStop(stop, color);
      g.fillStyle = foil;
      g.fillRect(0, 0, w, h);
      g.fillStyle = "#33353e";
      const { fontSize, fontFamily } = getComputedStyle(c);
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.font = `600 ${fontSize} ${fontFamily}`;
      const words = "Scratch here to see the code";
      // At the biggest text sizes there's only room for the first words.
      g.fillText(g.measureText(words).width < w - 16 ? words : "Scratch here", w / 2, h / 2);
      cells.current.clear();
    };
    paint();
    const watch = new ResizeObserver(() => {
      if (!cells.current.size) paint();
    });
    watch.observe(c);
    return () => watch.disconnect();
  }, [shown]);

  const scratch = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const from = at.current;
    const c = canvas.current;
    const g = c?.getContext("2d");
    if (!from || !c || !g || from.id !== e.pointerId) return;
    const r = c.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    g.globalCompositeOperation = "destination-out";
    g.lineWidth = 34;
    g.lineCap = "round";
    g.beginPath();
    g.moveTo(from.x, from.y);
    g.lineTo(x + 0.1, y);
    g.stroke();
    const steps = Math.max(1, Math.ceil(Math.hypot(x - from.x, y - from.y) / 8));
    for (let i = 0; i <= steps; i++) {
      const px = from.x + ((x - from.x) * i) / steps;
      const py = from.y + ((y - from.y) * i) / steps;
      for (const dy of [-10, 0, 10]) {
        const col = Math.floor((px / r.width) * ACROSS);
        const row = Math.floor(((py + dy) / r.height) * DOWN);
        if (col >= 0 && col < ACROSS && row >= 0 && row < DOWN) cells.current.add(row * ACROSS + col);
      }
    }
    at.current = { id: e.pointerId, x, y };
    if (cells.current.size > ENOUGH) {
      at.current = null;
      onScratched();
    }
  };
  const lift = (e: React.PointerEvent) => {
    if (at.current?.id === e.pointerId) at.current = null;
  };
  return (
    <div className="codebox">
      <span className="codebox-code" aria-hidden={!shown}>
        {code}
      </span>
      {!shown && (
        <canvas
          ref={canvas}
          aria-hidden="true"
          onPointerDown={(e) => {
            if (at.current || e.button !== 0) return;
            const r = e.currentTarget.getBoundingClientRect();
            e.currentTarget.setPointerCapture(e.pointerId);
            at.current = { id: e.pointerId, x: e.clientX - r.left, y: e.clientY - r.top };
            scratch(e);
          }}
          onPointerMove={scratch}
          onPointerUp={lift}
          onPointerCancel={lift}
        />
      )}
    </div>
  );
}
