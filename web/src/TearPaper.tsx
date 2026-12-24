import { forwardRef, useEffect, useId, useImperativeHandle, useLayoutEffect, useRef, type ReactNode } from "react";
import { wrappingOf } from "../../shared/papers.ts";
import { TORN_ENOUGH, newSheet, type Pt, type Sheet } from "../../shared/tear.ts";
import type { Person } from "../../shared/types.ts";
import { BowArt, RIBBON_COLOR, paperFill } from "./papers.tsx";

/** Whether this person has asked for less motion. Paper then comes off at once, and doesn't follow a finger. */
export const wantsStill = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export interface TearHandle {
  /** Tears it off without a finger, in two rips across. */
  rip: () => void;
  /** Puts it back as it was: what's inside couldn't be shown after all. */
  mend: () => void;
}

/**
 * Wrapping paper over whatever it's in (which has to be positioned), torn off with a finger or by `rip`. It's drawn
 * straight into the page as the finger moves rather than through React, so it keeps up. What it's over stays out of
 * reach of the keyboard and of screen readers until `onOff`, and that's up to whoever puts paper over it.
 *
 * `onTear` is called once, when it's really being torn rather than touched. `onOff` once enough of it is gone. `scroll`
 * lets a finger going up or down scroll the page instead, for a box in a list of them.
 */
export const TearPaper = forwardRef<TearHandle, { person: Pick<Person, "id" | "paper" | "ribbon">; tag?: { to: string; from: string }; bowAt?: number; scroll?: boolean; onTear?: () => void; onOff: () => void; children?: ReactNode }>(function TearPaper(
  { person, tag, bowAt = 0.36, scroll, onTear, onOff, children },
  ref,
) {
  const { paper, ribbon } = wrappingOf(person);
  const id = useId().replace(/[^\w-]/g, "");
  const box = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const sheet = useRef<Sheet | null>(null);
  const size = useRef({ w: 0, h: 0 });
  /** The paper is off, or this has gone from the page: nothing more is drawn. */
  const over = useRef(false);
  const begun = useRef(false);
  const ripping = useRef(false);
  const finger = useRef<{ id: number; at: number; from: Pt; moved: boolean } | null>(null);
  /** The last touch was a tear, so the click a browser sends after it isn't a tap. */
  const dragged = useRef(false);
  const told = useRef({ onTear, onOff });
  told.current = { onTear, onOff };

  const part = (name: string) => svg.current!.querySelector(`[data-p="${name}"]`)!;
  const draw = () => {
    const s = sheet.current;
    if (!s || !svg.current) return;
    part("inside").setAttribute("d", s.hole.inside);
    part("shade").setAttribute("d", s.hole.inside);
    part("edge").setAttribute("d", s.hole.edge);
    part("lit").setAttribute("d", s.hole.lit);
    const f = s.flap();
    part("flap").setAttribute("d", f?.path ?? "");
    part("flapshade").setAttribute("d", f?.path ?? "");
    if (f) for (const [k, v] of [["x1", f.from.x], ["y1", f.from.y], ["x2", f.to.x], ["y2", f.to.y]] as const) part("curl").setAttribute(k, String(v));
  };

  /** Lays the paper over the box at the size it is now. Only while it's whole: a hole can't be stretched. */
  const lay = () => {
    const r = box.current!.getBoundingClientRect();
    // A sheet that's sliding up is moved, not scaled, so this is its real size.
    const w = r.width;
    const h = r.height;
    if (!w || !h) return;
    size.current = { w, h };
    sheet.current = newSheet(w, h);
    begun.current = false;
    ripping.current = false;
    over.current = false;
    svg.current!.classList.remove("loose");
    const set = (name: string, attrs: Record<string, number | string>) => svg.current!.querySelectorAll(`[data-p="${name}"]`).forEach((el) => Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, String(v))));
    set("sheet", { width: w, height: h });
    const band = Math.round(Math.max(20, w * 0.086));
    const x = w / 2;
    const y = h * bowAt;
    set("ribv", { x: x - band / 2, width: band, height: h });
    set("ribh", { y: y - band / 2, width: w, height: band });
    set("foldv", { d: `M${x - band * 0.33} 0V${h}M${x + band * 0.33} 0V${h}` });
    set("foldh", { d: `M0 ${y - band * 0.33}H${w}M0 ${y + band * 0.33}H${w}` });
    set("bow", { transform: `translate(${x} ${y}) scale(${Math.min(3.7, w / 78)})` });
    if (tag) set("tag", { transform: `translate(${Math.max(6, Math.min(x + w * 0.06, w - tagWidth(tag) - 14))} ${y + h * 0.26}) rotate(5)` });
    draw();
  };
  useLayoutEffect(() => {
    lay();
    const watch = new ResizeObserver(() => {
      const r = box.current?.getBoundingClientRect();
      if (r && !begun.current && !over.current && (Math.abs(r.width - size.current.w) > 1 || Math.abs(r.height - size.current.h) > 1)) lay();
    });
    watch.observe(box.current!);
    return () => {
      watch.disconnect();
      over.current = true;
    };
  }, []);

  /** A piece of the paper flies off and falls. It's on the page itself, so the box doesn't cut it off. */
  const fly = (at: Pt, w: number, h: number, vx: number, vy: number, angle = 0) => {
    const r = box.current?.getBoundingClientRect();
    if (!r || wantsStill()) return;
    const rough = (n: number) => between(0, n * 0.14);
    const pts = [...Array.from({ length: 6 }, (_, i) => [(w * i) / 5, rough(h)]), ...Array.from({ length: 6 }, (_, i) => [w - (w * i) / 5, h - rough(h)])];
    const el = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    el.setAttribute("class", "paperbit");
    el.setAttribute("aria-hidden", "true");
    el.setAttribute("width", String(w));
    el.setAttribute("height", String(h));
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", `M${pts.map((p) => p.map((n) => n.toFixed(1)).join(" ")).join("L")}Z`);
    path.setAttribute("fill", Math.random() < 0.4 ? "#f6f1e6" : paperFill(paper));
    el.append(path);
    document.body.append(el);
    const x = r.left + at.x - w / 2;
    const y = r.top + at.y - h / 2;
    const spin = between(-260, 260);
    const seconds = 1.3;
    const frames = Array.from({ length: 14 }, (_, i) => {
      const t = (seconds * i) / 13;
      return { transform: `translate(${x + vx * t}px,${y + vy * t + 900 * t * t}px) rotate(${angle + spin * t}deg) scaleY(${Math.cos(t * 7)})`, opacity: t > 1 ? (seconds - t) / (seconds - 1) : 1 };
    });
    const flight = el.animate(frames, { duration: seconds * 1000 });
    flight.onfinish = flight.oncancel = () => el.remove();
  };

  const off = () => {
    const s = sheet.current;
    if (over.current || !s) return;
    over.current = true;
    finger.current = null;
    const { w, h } = size.current;
    s.up();
    // What's left of the sheet comes away in pieces.
    for (let r = 0; r < 4; r++)
      for (let c = 0; c < 4; c++) {
        const at = { x: ((c + 0.5) * w) / 4, y: ((r + 0.5) * h) / 4 };
        if (s.paperAt(at)) fly(at, (w / 4) * between(0.95, 1.3), (h / 4) * between(0.8, 1.25), (c / 3 - 0.5) * between(400, 800), (r / 3 - 0.5) * 300 - between(160, 380));
      }
    for (let i = 0; i < 12; i++) fly({ x: between(0, w), y: between(0, h) }, between(10, 18), between(8, 14), between(-200, 200), between(-400, -80));
    told.current.onOff();
  };

  const pull = (to: Pt, seconds: number) => {
    const s = sheet.current;
    if (over.current || !s) return;
    const torn = s.move(to, seconds);
    if (torn > 0 && Math.random() < torn / 40) fly(to, 14, 11, between(-160, 160), between(-260, -60));
    if (!begun.current && s.length() > 26) {
      begun.current = true;
      svg.current!.classList.add("loose");
      told.current.onTear?.();
    }
    draw();
    if (s.left() < TORN_ENOUGH) off();
  };
  const release = () => {
    const s = sheet.current;
    if (over.current || !s) return;
    const scrap = s.up();
    if (scrap) fly(scrap.at, scrap.length, scrap.width, clamp(scrap.velocity.x * 0.35, -420, 420), clamp(scrap.velocity.y * 0.35, -520, 200) - 120, (scrap.angle * 180) / Math.PI);
    draw();
  };

  const rip = () => {
    if (over.current || ripping.current || !sheet.current) return;
    if (wantsStill()) return off();
    ripping.current = true;
    finger.current = null;
    const { w, h } = size.current;
    const across = (from: Pt, to: Pt, then: () => void) => {
      sheet.current!.down(from);
      const start = performance.now();
      let was = start;
      const frame = (now: number) => {
        if (over.current || !ripping.current) return;
        const t = Math.min(1, Math.max(0, now - start) / 300);
        pull({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t }, (now - was) / 1000);
        was = now;
        if (over.current) return;
        if (t < 1) return void requestAnimationFrame(frame);
        release();
        then();
      };
      requestAnimationFrame(frame);
    };
    across({ x: w * 0.05, y: h * 0.11 }, { x: w * 1.06, y: h * 0.49 }, () => across({ x: w, y: h * 0.54 }, { x: w * -0.09, y: h * 0.86 }, off));
  };
  useImperativeHandle(ref, () => ({ rip, mend: lay }));

  const pointAt = (e: React.PointerEvent): Pt => {
    const r = box.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const stop = (e: React.PointerEvent) => {
    if (finger.current?.id !== e.pointerId) return;
    dragged.current = finger.current.moved;
    finger.current = null;
    release();
  };
  const ribbonColor = RIBBON_COLOR[ribbon];
  return (
    <div
      ref={box}
      className={scroll ? "tearpaper scrolls" : "tearpaper"}
      aria-hidden="true"
      onPointerDown={(e) => {
        dragged.current = false;
        if (over.current || ripping.current || finger.current || !sheet.current || e.button !== 0 || wantsStill()) return;
        finger.current = { id: e.pointerId, at: e.timeStamp, from: pointAt(e), moved: false };
        e.currentTarget.setPointerCapture(e.pointerId);
        sheet.current.down(finger.current.from);
      }}
      onPointerMove={(e) => {
        const f = finger.current;
        if (f?.id !== e.pointerId) return;
        const to = pointAt(e);
        if (Math.hypot(to.x - f.from.x, to.y - f.from.y) > 8) f.moved = true;
        const seconds = (e.timeStamp - f.at) / 1000;
        f.at = e.timeStamp;
        pull(to, seconds);
      }}
      onPointerUp={stop}
      onPointerCancel={stop}
      onClickCapture={(e) => {
        if (dragged.current) e.stopPropagation();
        dragged.current = false;
      }}
    >
      <svg ref={svg} width="100%" height="100%">
        <defs>
          <mask id={`${id}h`} maskUnits="userSpaceOnUse" x="0" y="0" width="100%" height="100%">
            <rect data-p="sheet" fill="#fff" />
            <path data-p="inside" fill="#000" />
          </mask>
          <mask id={`${id}l`} maskUnits="userSpaceOnUse" x="0" y="0" width="100%" height="100%">
            <rect data-p="sheet" fill="#fff" />
            <path data-p="lit" fill="#000" />
          </mask>
          <linearGradient id={`${id}c`} data-p="curl" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#cfc8b8" />
            <stop offset=".16" stopColor="#fff" />
            <stop offset=".6" stopColor="#f6f1e6" />
            <stop offset=".86" stopColor="#d9d2c3" />
            <stop offset="1" stopColor="#f6f1e6" />
          </linearGradient>
        </defs>
        <path data-p="shade" opacity=".28" mask={`url(#${id}l)`} />
        <g mask={`url(#${id}h)`}>
          <rect data-p="sheet" fill={paperFill(paper)} />
          <path data-p="edge" fill="#fffdf6" />
        </g>
        <g className="tie">
          <rect data-p="ribv" fill={ribbonColor} />
          <path data-p="foldv" stroke="#000" strokeOpacity=".14" />
        </g>
        <g className="tie">
          <rect data-p="ribh" fill={ribbonColor} />
          <path data-p="foldh" stroke="#000" strokeOpacity=".14" />
        </g>
        <g className="tie">
          <g data-p="bow">
            <BowArt color={ribbonColor} scale={1} />
          </g>
        </g>
        {tag && (
          <g className="tie">
            <g data-p="tag">
              <TagArt {...tag} />
            </g>
          </g>
        )}
        <path data-p="flapshade" opacity=".22" transform="translate(6 10)" />
        <path data-p="flap" fill={`url(#${id}c)`} />
      </svg>
      {children}
    </div>
  );
});

/** The paper tag on the ribbon. Names too long for it are cut short: the page says them in full above it. */
const short = (s: string) => (s.length > 17 ? `${s.slice(0, 16).trimEnd()}…` : s);
const tagWidth = (t: { to: string; from: string }) => Math.max(112, 44 + Math.max(short(t.to).length * 9, short(t.from).length * 7.6));
function TagArt(t: { to: string; from: string }) {
  return (
    <>
      <path d={`M16 0H${tagWidth(t)}V54H16L0 27Z`} fill="#fff" stroke="#000" strokeOpacity=".12" />
      <circle cx="17" cy="27" r="4" fill="#5c5f68" />
      <text x="30" y="24" fontSize="17" fontWeight="700" fill="#17181c">
        {short(t.to)}
      </text>
      <text x="30" y="43" fontSize="15" fill="#5c5f68">
        {short(t.from)}
      </text>
    </>
  );
}

const between = (a: number, b: number) => a + Math.random() * (b - a);
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
