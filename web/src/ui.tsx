import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { Me, Person, Priority } from "../../shared/types.ts";

export const PRIORITY_LABEL: Record<Priority, string> = { really: "Really want", like: "Would like", idea: "Just an idea" };

/** How much someone wants something, as a badge: a heart for the ones they really want. The words stay, so it never relies on color. */
export function PriorityBadge({ priority }: { priority: Priority }) {
  return (
    <span className={`prio-pill ${priority}`}>
      {priority === "really" && <span aria-hidden="true">♥</span>}
      {PRIORITY_LABEL[priority]}
    </span>
  );
}

/** A little wrapped present, drawn once and used on the sign-in screen, in empty states and as a stand-in for a missing picture. */
export function GiftBox({ size = 64, className = "" }: { size?: number; className?: string }) {
  return (
    <svg className={`gb ${className}`} width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect x="9" y="28" width="46" height="29" rx="4" fill="var(--gb-box, var(--ribbon))" />
      <rect x="9" y="28" width="46" height="8" rx="3" fill="#000" opacity="0.1" />
      <rect x="5" y="20" width="54" height="12" rx="4" fill="var(--gb-box, var(--ribbon))" />
      <rect x="5" y="20" width="54" height="12" rx="4" fill="#fff" opacity="0.14" />
      <rect x="28" y="20" width="8" height="37" fill="var(--gb-rib, var(--cap))" />
      <path d="M32 20 C22 4 8 8 13 17 C16 22 27 21 32 20Z" fill="var(--gb-rib, var(--cap))" />
      <path d="M32 20 C42 4 56 8 51 17 C48 22 37 21 32 20Z" fill="var(--gb-rib, var(--cap))" />
      <circle cx="32" cy="20" r="4.5" fill="#000" opacity="0.18" />
    </svg>
  );
}

/** What a list says when there's nothing on it yet: a little picture and a friendly line, not a gray sentence. */
export function Nothing({ icon = "🎁", children }: { icon?: string; children: ReactNode }) {
  return (
    <div className="nothing">
      <span className="nothing-icon" aria-hidden="true">
        {icon}
      </span>
      <p>{children}</p>
    </div>
  );
}

/** Icons an owner can pick for an item with no picture, with what to call each. */
export const ICONS: [string, string][] = [
  ["🎮", "Video games"], ["📚", "Books"], ["👕", "Clothes"], ["🧦", "Socks"], ["🎧", "Headphones"], ["📱", "Gadgets"],
  ["🍳", "Kitchen"], ["☕", "Coffee"], ["🧸", "Toys"], ["🎨", "Art"], ["⚽", "Sports"], ["🥾", "Outdoors"],
  ["💄", "Beauty"], ["🌱", "Garden"], ["🎵", "Music"], ["💎", "Jewelry"], ["🛋️", "Home"], ["🎁", "Something else"],
];

const GUESSES: [RegExp, string][] = [
  [/switch|nintendo|playstation|ps5|xbox|zelda|mario|pokemon|video game|game\b|lego/i, "🎮"],
  [/book|novel|atlas|paperback|kindle|magazine/i, "📚"],
  [/sock/i, "🧦"],
  [/headphone|earbud|airpod|speaker/i, "🎧"],
  [/phone|tablet|ipad|laptop|charger|camera|watch|drone/i, "📱"],
  [/coffee|espresso|aeropress|kettle|tea\b|mug/i, "☕"],
  [/pan\b|pot\b|knife|oven|cook|bake|kitchen|blender|apron/i, "🍳"],
  [/toy|plush|doll|puzzle|stuffed/i, "🧸"],
  [/paint|sketch|craft|knit|yarn|art\b|pencil/i, "🎨"],
  [/ball|bike|yoga|golf|tennis|soccer|gym|running|ski/i, "⚽"],
  [/hik|boot|tent|camp|backpack|jacket/i, "🥾"],
  [/perfume|makeup|lipstick|skincare|lotion|candle|soap/i, "💄"],
  [/garden|plant|seed|glove|flower/i, "🌱"],
  [/guitar|piano|vinyl|record|ukulele|album/i, "🎵"],
  [/ring|necklace|earring|bracelet|jewel/i, "💎"],
  [/shirt|sweater|hoodie|scarf|hat\b|coat|dress|jeans|pajama|slipper/i, "👕"],
  [/blanket|pillow|lamp|rug|towel|sheet|chair|shelf/i, "🛋️"],
];

/** An icon for an item, from its name; "" when nothing fits. */
export function guessIcon(title: string): string {
  return GUESSES.find(([re]) => re.test(title))?.[1] ?? "";
}

/**
 * An item's picture, or a stand-in tile tinted by how much it's wanted: the icon the owner picked,
 * else one guessed from its name, else a little present. A picture that won't load falls back to the tile.
 */
export function Thumb({ src, priority, title = "", emoji = "", size = 88 }: { src: string; priority: Priority; title?: string; emoji?: string; size?: number }) {
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [src]);
  if (src && !broken) return <img className="thumb" src={src} alt="" width={size} height={size} loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} />;
  const icon = emoji || guessIcon(title);
  return (
    <span className={`thumb ph ${priority}`} style={{ width: size, height: size, fontSize: size * 0.5 }} aria-hidden="true">
      {icon || <GiftBox size={size * 0.6} />}
    </span>
  );
}

export function money(cents: number | null | undefined): string {
  if (cents == null) return "";
  return cents % 100 === 0 ? `$${cents / 100}` : `$${(cents / 100).toFixed(2)}`;
}

/** "30" or "$29.99" to cents; null for blank; undefined when it isn't a price. */
export function parsePrice(s: string): number | null | undefined {
  const t = s.trim().replace(/^\$/, "").replace(/,/g, "");
  if (!t) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return undefined;
  return Math.round(parseFloat(t) * 100);
}

/**
 * For a required field. A button stays tappable rather than going gray with no reason given: when
 * the field is empty, this says what's missing and puts the cursor there (scrolling to it).
 */
export function filledIn(value: string, fieldId: string, message: string, setError: (m: string) => void): boolean {
  if (value.trim()) return true;
  setError(message);
  document.getElementById(fieldId)?.focus();
  return false;
}

export const dollars = (cents: number | null) => (cents == null ? "" : (cents / 100).toFixed(2));

/** What a price box keeps of whatever was typed or pasted: digits and one decimal point, up to 2 places, up to $100,000. */
export function cleanPrice(s: string): string {
  let t = s.replace(/[^\d.]/g, "");
  const dot = t.indexOf(".");
  if (dot >= 0) t = t.slice(0, dot + 1) + t.slice(dot + 1).replace(/\./g, "").slice(0, 2);
  t = t.replace(/^0+(?=\d)/, "");
  while (t && parseFloat(t) > 100000) t = t.slice(0, -1);
  return t;
}

/**
 * A price in dollars. It's a text box that only takes digits and a decimal point (so "about 30" or
 * "free" can't be typed), shows a $ in front, and tidies "30" to "30.00" when you leave it. The value
 * is a string for parsePrice; blank means no price.
 */
export function PriceInput({ id, value, onChange, label, placeholder = "0.00", autoFocus, width }: { id?: string; value: string; onChange: (v: string) => void; label?: string; placeholder?: string; autoFocus?: boolean; width?: number }) {
  return (
    <span className="money" style={width ? { width } : undefined}>
      <span aria-hidden="true">$</span>
      <input
        id={id}
        aria-label={label}
        autoFocus={autoFocus}
        inputMode="decimal"
        autoComplete="off"
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(cleanPrice(e.target.value))}
        onBlur={() => {
          const cents = parsePrice(value);
          if (cents != null) onChange(dollars(cents));
        }}
      />
    </span>
  );
}

export function joinNames(people: Person[], meId?: string): string {
  const names = people.map((p) => (p.id === meId ? "you" : p.name));
  if (names.length <= 1) return names[0] ?? "";
  return names.slice(0, -1).join(", ") + " and " + names[names.length - 1];
}

export const MeContext = createContext<Me>(null as unknown as Me);
export const useMe = () => useContext(MeContext);

const COLORS = ["#1d5a40", "#b02a3e", "#3c5a99", "#8a5a12", "#6b3d8f", "#0f6e74", "#a3471b"];
export function Avatar({ person, size = 38 }: { person: Person; size?: number }) {
  let h = 0;
  for (const ch of person.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return (
    // An ornament: a bauble in the person's color, with a cap and a loop (styles.css, "Ornaments").
    <span className="orn" aria-hidden="true" style={{ "--c": COLORS[h % COLORS.length], "--s": `${size}px` } as React.CSSProperties}>
      <span className="ball">{person.name.charAt(0).toUpperCase()}</span>
    </span>
  );
}

const STILL = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A burst of festive confetti from a point on the screen. Nothing for anyone with reduced motion on. */
export function confetti(x: number, y: number) {
  if (STILL()) return;
  const cv = document.createElement("canvas");
  cv.className = "confetti";
  cv.width = innerWidth;
  cv.height = innerHeight;
  document.body.appendChild(cv);
  const ctx = cv.getContext("2d")!;
  const colors = ["#c8323f", "#1d5a40", "#e9b949", "#ffffff", "#3f9a6e"];
  const bits = Array.from({ length: 90 }, () => ({
    x,
    y,
    vx: (Math.random() - 0.5) * 9,
    vy: -Math.random() * 10 - 3,
    r: Math.random() * 6 + 3,
    c: colors[(Math.random() * colors.length) | 0],
    a: Math.random() * 6,
    s: Math.random() * 0.3 - 0.15,
  }));
  let frame = 0;
  const tick = () => {
    ctx.clearRect(0, 0, cv.width, cv.height);
    for (const b of bits) {
      b.vy += 0.32;
      b.x += b.vx;
      b.y += b.vy;
      b.a += b.s;
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.a);
      ctx.fillStyle = b.c;
      ctx.fillRect(-b.r / 2, -b.r / 4, b.r, b.r / 2);
      ctx.restore();
    }
    if (++frame < 110) requestAnimationFrame(tick);
    else cv.remove();
  };
  requestAnimationFrame(tick);
}

/** Confetti from the middle of whatever was tapped. */
export const confettiFrom = (el: Element | null) => {
  if (!el) return;
  const r = el.getBoundingClientRect();
  confetti(r.left + r.width / 2, r.top + r.height / 2);
};

/** Falling snow on a canvas, for the countdown. Still flakes for anyone with reduced motion on. */
export function useSnow(ref: React.RefObject<HTMLCanvasElement | null>) {
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const ctx = cv.getContext("2d")!;
    cv.width = cv.clientWidth * 2;
    cv.height = cv.clientHeight * 2;
    const flakes = Array.from({ length: 40 }, () => ({ x: Math.random() * cv.width, y: Math.random() * cv.height, r: Math.random() * 3 + 1.5, v: Math.random() * 0.6 + 0.3, w: Math.random() * 6 }));
    let raf = 0;
    const still = STILL();
    const draw = (t: number) => {
      ctx.clearRect(0, 0, cv.width, cv.height);
      ctx.fillStyle = "rgba(255,255,255,.75)";
      for (const f of flakes) {
        if (!still) {
          f.y += f.v;
          f.x += Math.sin(t / 1200 + f.w) * 0.3;
          if (f.y > cv.height) f.y = -4;
        }
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, 7);
        ctx.fill();
      }
      if (!still) raf = requestAnimationFrame(draw);
    };
    draw(0);
    return () => cancelAnimationFrame(raf);
  }, [ref]);
}

/** One of a few friendly lines, so the same message doesn't repeat every time. */
export const pick = (lines: string[]) => lines[(Math.random() * lines.length) | 0];

/** The bow on a gift you're getting (styles.css, "Wrapped gifts"). */
export const Bow = () => (
  <svg className="bow" viewBox="0 0 54 34" aria-hidden="true">
    <path d="M27 17 C15 2 2 4 6 15 C9 24 20 21 27 17Z" fill="var(--ribbon)" />
    <path d="M27 17 C39 2 52 4 48 15 C45 24 34 21 27 17Z" fill="var(--ribbon)" />
    <path d="M27 17 L18 33 L23 33 L27 24 L31 33 L36 33Z" fill="var(--ribbon-dark)" />
    <circle cx="27" cy="17" r="5" fill="var(--ribbon-dark)" />
  </svg>
);

export function TopBar({ back }: { back?: boolean }) {
  const me = useMe();
  return (
    <div className="topbar">
      {back ? (
        <a className="back" href="#/">
          ‹ All lists
        </a>
      ) : (
        <a className="brand" href="#/" style={{ textDecoration: "none" }}>
          Wishy
        </a>
      )}
      <span className="row who">
        <Avatar person={me} size={26} /> {me.name}
      </span>
    </div>
  );
}

export function Sheet({ title, onClose, action, children }: { title: string; onClose: () => void; action?: ReactNode; children: ReactNode }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);
  // A tap on the dimmed background doesn't close it: that's easy to do by accident and loses what
  // was typed. Cancel (or Escape) closes it.
  return (
    <div className="scrim">
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div className="bar-top">
          <button className="btn ghost small" onClick={onClose}>
            Cancel
          </button>
          <h3>{title}</h3>
          {action ?? <span style={{ width: 60 }} />}
        </div>
        {children}
        {/* The same Save or Done again at the bottom, so nobody has to scroll back up to find it. */}
        {action && <div className="sheet-foot">{action}</div>}
      </div>
    </div>
  );
}

const ToastContext = createContext<(msg: string) => void>(() => {});
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const show = (m: string) => {
    setMsg(m);
    window.clearTimeout(timer.current);
    // Long enough to read at an unhurried pace; a tap dismisses it sooner.
    timer.current = window.setTimeout(() => setMsg(null), Math.max(5000, m.length * 80));
  };
  return (
    <ToastContext.Provider value={show}>
      {children}
      {msg && (
        <div className="toast" role="status" onClick={() => setMsg(null)}>
          {msg}
        </div>
      )}
    </ToastContext.Provider>
  );
}



/** "December 26" from "2026-12-26", read as a local date. */
export function longDate(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { month: "long", day: "numeric" });
}

/** The next December 26: Christmas lists reveal the day after. */
export function defaultRevealOn(now = new Date()): string {
  const y = now.getMonth() === 11 && now.getDate() > 26 ? now.getFullYear() + 1 : now.getFullYear();
  return `${y}-12-26`;
}
