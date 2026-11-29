import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { Me, Person, Priority } from "../../shared/types.ts";
import { ICONS, guessIcon } from "../../shared/icons.ts";

export const PRIORITY_LABEL: Record<Priority, string> = { really: "Really want", like: "Would like", idea: "Just an idea" };


const ICON_PATHS: Record<string, string[]> = {
  "eye-off": ["M9.88 9.88a3 3 0 1 0 4.24 4.24", "M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68", "M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61", "m2 2 20 20"],
  lock: ["M5 11h14v10H5z", "M8 11V7a4 4 0 0 1 8 0v4"],
  gift: ["M20 12v10H4V12", "M2 7h20v5H2z", "M12 22V7", "M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7z", "M12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z"],
  message: ["M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"],
  lightbulb: ["M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5", "M9 18h6", "M10 22h4"],
  inbox: ["M22 12h-6l-2 3h-4l-2-3H2", "M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"],
  bag: ["M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z", "M3 6h18", "M16 10a4 4 0 0 1-8 0"],
  heart: ["M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7z"],
  package: ["m7.5 4.27 9 5.15", "M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z", "m3.3 7 8.7 5 8.7-5", "M12 22V12"],
  home: ["m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z", "M9 22V12h6v10"],
  check: ["M20 6 9 17l-5-5"],
  "arrow-up-right": ["M7 7h10v10", "M7 17 17 7"],
  "arrow-up": ["m5 12 7-7 7 7", "M12 19V5"],
  "arrow-down": ["M12 5v14", "m19 12-7 7-7-7"],
  "chevron-right": ["m9 18 6-6-6-6"],
  "chevron-left": ["m15 18-6-6 6-6"],
  grip: ["M9 5h.01", "M9 12h.01", "M9 19h.01", "M15 5h.01", "M15 12h.01", "M15 19h.01"],
  pencil: ["M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z", "m15 5 4 4"],
  clock: ["M12 6v6l4 2", "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0z"],
};
export type IconName = keyof typeof ICON_PATHS;

/** A small line icon in the current text color. Decorative: the words next to it say what it means. */
export function Icon({ name, size = 20, className = "", fill = false }: { name: IconName; size?: number; className?: string; fill?: boolean }) {
  return (
    <svg className={`icon ${className}`} width={size} height={size} viewBox="0 0 24 24" fill={fill ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICON_PATHS[name].map((d, i) => (
        <path key={i} d={d} />
      ))}
    </svg>
  );
}

/** How much someone wants something, as a badge: a heart for the ones they really want. The words stay, so it never relies on color. */
export function PriorityBadge({ priority }: { priority: Priority }) {
  return (
    <span className={`prio-pill ${priority}`}>
      {priority === "really" && <Icon name="heart" size={13} fill />}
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
export function Nothing({ icon = "gift", children }: { icon?: IconName; children: ReactNode }) {
  return (
    <div className="nothing">
      <Icon name={icon} size={28} className="nothing-icon" />
      <p>{children}</p>
    </div>
  );
}

export { ICONS, guessIcon };

/**
 * An item's picture, or a stand-in tile tinted by how much it's wanted: the icon the owner picked,
 * else one guessed from its name, else a little present. A picture that won't load falls back to the tile.
 */
export function Thumb({ src, priority, title = "", emoji = "", size = 72 }: { src: string; priority: Priority; title?: string; emoji?: string; size?: number }) {
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [src]);
  if (src && !broken) return <img className="thumb" style={{ "--t": `${size}px` } as React.CSSProperties} src={src} alt="" width={size} height={size} loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} />;
  const icon = emoji || guessIcon(title);
  return (
    <span className={`thumb ph ${priority}`} style={{ "--t": `${size}px` } as React.CSSProperties} aria-hidden="true">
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

const COLORS = ["#2f6f55", "#a8483a", "#44608f", "#7d5f2a", "#6a4c86", "#2f7077", "#8a4a2b"];
/** A person: their initial on a flat circle, in a color that's theirs wherever they appear. */
export function Avatar({ person, size = 38 }: { person: Person; size?: number }) {
  let h = 0;
  for (const ch of person.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return (
    <span className="avatar" aria-hidden="true" style={{ "--c": COLORS[h % COLORS.length], "--s": `${size}px` } as React.CSSProperties}>
      {person.name.charAt(0).toUpperCase()}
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

/** The logo: a small wrapped box. */
export function Logo({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className="logo">
      <rect x="3" y="10" width="18" height="11" rx="2" fill="currentColor" />
      <rect x="2" y="6.5" width="20" height="4.5" rx="1.5" fill="currentColor" opacity="0.8" />
      <rect x="10.8" y="6.5" width="2.4" height="14.5" fill="var(--bg)" />
      <path d="M12 6.5C9.5 1.5 5.5 3.5 7.5 5.5 8.5 6.5 11 6.5 12 6.5ZM12 6.5C14.5 1.5 18.5 3.5 16.5 5.5 15.5 6.5 13 6.5 12 6.5Z" fill="currentColor" />
    </svg>
  );
}

export function TopBar({ back }: { back?: boolean }) {
  const me = useMe();
  return (
    <>
      <header className="topbar">
        <a className="brand" href="#/">
          <Logo />
          Wishy
        </a>
        <span className="row who">
          <Avatar person={me} size={28} /> {me.name}
        </span>
      </header>
      {back && (
        <a className="back" href="#/">
          <Icon name="chevron-left" size={18} /> All lists
        </a>
      )}
    </>
  );
}

const FOCUSABLE = 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), summary, [tabindex]:not([tabindex="-1"])';

/** Sets the browser tab's title for the screen shown, so tabs and history say where they are. */
export function useTitle(title: string) {
  useEffect(() => {
    document.title = title ? `${title} · Wishy` : "Wishy";
  }, [title]);
}

/**
 * A modal sheet. Opening it moves focus into it, Tab stays inside it, the page behind it doesn't
 * scroll, Escape closes it and focus goes back to what opened it. Enter in a text box presses the
 * Save (or Done) button, as it does in any form.
 */
export function Sheet({ title, onClose, action, children }: { title: string; onClose: () => void; action?: ReactNode; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const scrollbar = window.innerWidth - document.documentElement.clientWidth;
    const before = { overflow: document.body.style.overflow, paddingRight: document.body.style.paddingRight };
    document.body.style.overflow = "hidden";
    if (scrollbar > 0) document.body.style.paddingRight = `${scrollbar}px`;
    box.current?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") return close.current();
      if (e.key !== "Tab" || !box.current) return;
      const items = [...box.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null);
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      const at = document.activeElement;
      if (e.shiftKey && (at === first || at === box.current)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && at === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("keydown", key);
      document.body.style.overflow = before.overflow;
      document.body.style.paddingRight = before.paddingRight;
      if (opener && document.contains(opener)) opener.focus();
    };
  }, []);

  const enter = (e: React.KeyboardEvent) => {
    const t = e.target as HTMLElement;
    if (e.key !== "Enter" || e.defaultPrevented || t.tagName !== "INPUT" || t.closest("form")) return;
    if (["checkbox", "radio", "button", "submit"].includes((t as HTMLInputElement).type)) return;
    e.preventDefault();
    box.current?.querySelector<HTMLElement>(".sheet-foot .btn")?.click();
  };

  // A tap on the dimmed background doesn't close it: that's easy to do by accident and loses what
  // was typed. Cancel (or Escape) closes it.
  return (
    <div className="scrim">
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} ref={box} tabIndex={-1} onKeyDown={enter}>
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
