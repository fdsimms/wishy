import { PushMenuItem } from "./PushMenuItem.tsx";
import { TabBar } from "./TabBar.tsx";
import { useRoute } from "./route.ts";
import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { STAGES, type ClaimStatus, type How, type Me, type Person, type Priority, type Stage } from "../../shared/types.ts";
import { BASE, isBusy, subscribeBusy } from "./api.ts";
import { canInstall } from "./install.ts";
import { setChristmasLook, setTheme, useChristmasLook, useTheme } from "./season.ts";

export const PRIORITY_LABEL: Record<Priority, string> = { really: "Really want", like: "Would like", idea: "Just an idea" };


const ICON_PATHS: Record<string, string[]> = {
  eye: ["M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7z", "M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0z"],
  "eye-off": ["M9.88 9.88a3 3 0 1 0 4.24 4.24", "M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68", "M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61", "m2 2 20 20"],
  printer: ["M6 9V2h12v7", "M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2", "M6 14h12v8H6z"],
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
  bell: ["M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9", "M10.3 21a1.94 1.94 0 0 0 3.4 0"],
  "arrow-up-right": ["M7 7h10v10", "M7 17 17 7"],
  "arrow-up": ["m5 12 7-7 7 7", "M12 19V5"],
  "arrow-down": ["M12 5v14", "m19 12-7 7-7-7"],
  "chevron-right": ["m9 18 6-6-6-6"],
  "chevron-left": ["m15 18-6-6 6-6"],
  "chevron-down": ["m6 9 6 6 6-6"],
  trash: ["M3 6h18", "M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6", "M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2", "M10 11v6", "M14 11v6"],
  "log-out": ["M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4", "m16 17 5-5-5-5", "M21 12H9"],
  grip: ["M9 5h.01", "M9 12h.01", "M9 19h.01", "M15 5h.01", "M15 12h.01", "M15 19h.01"],
  gamepad: ["M6 12h4", "M8 10v4", "M15 13h.01", "M18 11h.01", "M17.32 5H6.68a4 4 0 0 0-3.98 3.59L2 14.5A3 3 0 0 0 5 18c1 0 1.5-.5 2-1l1.4-1.4A2 2 0 0 1 9.8 15h4.4a2 2 0 0 1 1.4.6L17 17c.5.5 1 1 2 1a3 3 0 0 0 3-3.5l-.7-5.9A4 4 0 0 0 17.32 5z"],
  book: ["M4 19.5A2.5 2.5 0 0 1 6.5 17H20", "M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"],
  shirt: ["M20.38 3.46 16 2a4 4 0 0 1-8 0L3.62 3.46a2 2 0 0 0-1.34 2.23l.58 3.47a1 1 0 0 0 .99.84H6v10c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V10h2.15a1 1 0 0 0 .99-.84l.58-3.47a2 2 0 0 0-1.34-2.23z"],
  sock: ["M8 3h7v9l5 4.5a2.5 2.5 0 0 1-1.7 4.3H9.5A3.5 3.5 0 0 1 6 17.3V3", "M8 7h7"],
  headphones: ["M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3"],
  phone: ["M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z", "M12 18h.01"],
  coffee: ["M10 2v2", "M14 2v2", "M6 2v2", "M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1"],
  utensils: ["M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2", "M7 2v20", "M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3zm0 0v7"],
  sun: ["M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0z", "M12 2v2", "M12 20v2", "m4.93 4.93 1.41 1.41", "m17.66 17.66 1.41 1.41", "M2 12h2", "M20 12h2", "m6.34 17.66-1.41 1.41", "m19.07 4.93-1.41 1.41"],
  moon: ["M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9z"],
  star: ["M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"],
  palette: ["M12 22a1 1 0 0 1 0-20 10 9 0 0 1 10 9 5 5 0 0 1-5 5h-2.25a1.75 1.75 0 0 0-1.4 2.8l.3.4A1.75 1.75 0 0 1 12 22z", "M13.5 6.5h.01", "M17.5 10.5h.01", "M6.5 12.5h.01", "M8.5 7.5h.01"],
  ball: ["M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0z", "M4.9 4.9c3.5 3.5 3.5 10.7 0 14.2", "M19.1 4.9c-3.5 3.5-3.5 10.7 0 14.2", "M2 12h20"],
  mountain: ["m8 3 4 8 5-5 5 15H2L8 3z"],
  sparkle: ["M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z", "M19 16v4", "M17 18h4"],
  sprout: ["M7 20h10", "M10 20c5.5-2.5.8-6.4 3-10", "M9.5 9.4c1.1.8 1.8 2.2 2.3 3.7-2 .4-3.5.4-4.8-.3-1.2-.6-2.3-1.9-3-4.2 2.8-.5 4.4 0 5.5.8z", "M14.1 6a7 7 0 0 0-1.1 4c1.9-.1 3.3-.6 4.3-1.4 1-1 1.6-2.3 1.7-4.6-2.7.1-4 1-4.9 2z"],
  music: ["M9 18V5l12-2v13", "M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0z", "M21 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z"],
  gem: ["M6 3h12l4 6-10 13L2 9z", "M11 3 8 9l4 13 4-13-3-6", "M2 9h20"],
  armchair: ["M19 9V6a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v3", "M3 16a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5a2 2 0 0 0-4 0v1.5a.5.5 0 0 1-.5.5h-9a.5.5 0 0 1-.5-.5V11a2 2 0 0 0-4 0z", "M5 18v2", "M19 18v2"],
  pencil: ["M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z", "m15 5 4 4"],
  clock: ["M12 6v6l4 2", "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0z"],
  help: ["M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0z", "M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3", "M12 17h.01"],
  settings: [
    "M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z",
    "M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0z",
  ],
  share: ["M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8", "m16 6-4-4-4 4", "M12 2v13"],
  "more-vertical": ["M12 5h.01", "M12 12h.01", "M12 19h.01"],
  "plus-square": ["M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z", "M8 12h8", "M12 8v8"],
  copy: ["M20 9h-9a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2v-9a2 2 0 0 0-2-2z", "M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"],
  bookmark: ["m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"],
  sliders: ["M21 4h-7", "M10 4H3", "M21 12h-9", "M8 12H3", "M21 20h-5", "M12 20H3", "M14 2v4", "M8 10v4", "M16 18v4"],
  users: ["M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2", "M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0z", "M22 21v-2a4 4 0 0 0-3-3.87", "M16 3.13a4 4 0 0 1 0 7.75"],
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
    <span className={`pill prio-pill ${priority}`}>
      {priority === "really" && <Icon name="heart" size={13} fill />}
      {PRIORITY_LABEL[priority]}
    </span>
  );
}

/** One labeled drop-down for sorting or narrowing down what's on a page. */
export function ViewSelect({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[] }) {
  return (
    <label className="viewsel">
      <span>{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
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

/**
 * An item's picture, when it has a real one (from its store's page). Nothing otherwise: a gray tile
 * with a guessed icon was the biggest thing on a card and said nothing the title didn't. Sized in rem
 * so it grows with the text for anyone who has made their text bigger. One that won't load disappears.
 */
export function Thumb({ src, size = 72, secret }: { src: string; size?: number; secret?: boolean }) {
  const [broken, setBroken] = useState(false);
  const [big, setBig] = useState(false);
  useEffect(() => setBroken(false), [src]);
  if (!src || broken) return null;
  const style = { "--t": `${size / 16}rem` } as React.CSSProperties;
  const url = pictureUrl(src);
  const img = <img className={secret ? "thumb gift-private" : "thumb"} style={secret ? style : undefined} src={url} alt="" width={size} height={size} loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} />;
  // With "Hide gift details" on, the picture stays hidden, so there's nothing to enlarge.
  if (secret) return img;
  return (
    <>
      <button type="button" className="thumbbtn" style={style} onClick={() => setBig(true)} aria-label="Enlarge picture">
        {img}
      </button>
      {big && (
        <Sheet title="Picture" onClose={() => setBig(false)} closeLabel={null} action={<button className="btn primary" onClick={() => setBig(false)}>Close</button>}>
          <img className="bigpic" src={url} alt="" referrerPolicy="no-referrer" />
        </Sheet>
      )}
    </>
  );
}

/** Where a picture loads from: one added in Wishy is on its server ("/api/pictures/..."), one from a store's page is its own address. */
export const pictureUrl = (src: string) => (src.startsWith("/") ? BASE + src : src);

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

/** What the account menu in the top bar can do. The app owns all of it, so it works from any screen. */
export const AccountContext = createContext<{ rename: () => void; tour: () => void; dismissTour: () => void; install: () => void; reminders: (on: boolean) => void; signOut: () => void; remove: () => void; advanced: () => void; hideGifts: boolean; setHideGifts: (on: boolean) => void }>({
  rename: () => {},
  advanced: () => {},
  tour: () => {},
  dismissTour: () => {},
  install: () => {},
  reminders: () => {},
  signOut: () => {},
  remove: () => {},
  hideGifts: false,
  setHideGifts: () => {},
});

// Seven hues that are easy to tell apart, none of them the app's green or red (those mean "do this"
// and "yours") and none a plain gray (which looks switched off), each dark enough for white text.
const COLORS = ["#44608f", "#7d5f2a", "#6a4c86", "#2f7077", "#a0522d", "#56687a", "#7f4f73"];
/** A person: their initial on a flat circle, in a color that's theirs wherever they appear. */
export function Avatar({ person, size = 38 }: { person: Person; size?: number }) {
  // FNV-1a: it spreads similar ids across the colors better than a plain running sum does.
  let h = 2166136261;
  for (const ch of person.id) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return (
    <span className="avatar" aria-hidden="true" style={{ "--c": COLORS[h % COLORS.length], "--s": `${size / 16}rem` } as React.CSSProperties}>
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
  const colors = document.documentElement.dataset.season === "christmas" ? ["#c8323f", "#1d5a40", "#e9b949", "#ffffff", "#3f9a6e"] : ["#c8323f", "#1d5a40", "#3f9a6e", "#ffffff", "#bdb6a6"];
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

/** Falling snow on a canvas, for the countdown. Only while the Christmas look is on. Still flakes for anyone with reduced motion on. */
export function useSnow(ref: React.RefObject<HTMLCanvasElement | null>) {
  const on = useChristmasLook();
  useEffect(() => {
    const cv = ref.current;
    if (!cv || !on) return;
    const ctx = cv.getContext("2d")!;
    cv.width = cv.clientWidth * 2;
    cv.height = cv.clientHeight * 2;
    const flakes = Array.from({ length: 55 }, () => ({ x: Math.random() * cv.width, y: Math.random() * cv.height, r: Math.random() * 2 + 1.2, v: Math.random() * 0.6 + 0.3, w: Math.random() * 6 }));
    let raf = 0;
    const still = STILL();
    const draw = (t: number) => {
      ctx.clearRect(0, 0, cv.width, cv.height);
      ctx.fillStyle = "rgba(255,255,255,.6)";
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
  }, [ref, on]);
}

/** The bow on a gift you're getting (styles.css, "Wrapped gifts"). */
export const Bow = () => (
  <svg className="bow" viewBox="0 0 54 34" aria-hidden="true">
    <path d="M27 17 C15 2 2 4 6 15 C9 24 20 21 27 17Z" fill="var(--ribbon)" />
    <path d="M27 17 C39 2 52 4 48 15 C45 24 34 21 27 17Z" fill="var(--ribbon)" />
    <path d="M27 17 L18 33 L23 33 L27 24 L31 33 L36 33Z" fill="var(--ribbon-dark)" />
    <circle cx="27" cy="17" r="5" fill="var(--bow-knot, var(--ribbon-dark))" />
  </svg>
);

/** The logo: a small wrapped box. */
export function Logo({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className="logo">
      <path d="M4 11.5h16V19a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" fill="currentColor" />
      <rect x="3" y="7.5" width="18" height="3.25" rx="1" fill="currentColor" />
      <rect x="11" y="7.5" width="2" height="13.5" fill="var(--bg)" />
      <path d="M12 7.5C12 7.5 9.5 7.5 8.3 6.4 7.2 5.4 7.4 3.6 8.8 3.4 10.4 3.2 11.6 5.4 12 7.5z" fill="currentColor" />
      <path d="M12 7.5C12 7.5 14.5 7.5 15.7 6.4 16.8 5.4 16.6 3.6 15.2 3.4 13.6 3.2 12.4 5.4 12 7.5z" fill="currentColor" />
    </svg>
  );
}

/** True once `active` has stayed true for `ms`, so a note or a bar shows only when something is slow. */
export function useAfter(active: boolean, ms: number): boolean {
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!active) return setLate(false);
    const t = setTimeout(() => setLate(true), ms);
    return () => clearTimeout(t);
  }, [active, ms]);
  return late;
}

/** A gray block where something will be, while it loads. */
export function Skeleton({ h = 16, w, r }: { h?: number; w?: number | string; r?: number }) {
  return <div className="skeleton" style={{ height: h, width: w, borderRadius: r }} />;
}

/**
 * A gray bar where a line of text will be. It takes the line's full height (h), so nothing moves when
 * the text arrives, but draws the bar only as tall as the letters, so lines stacked under each other
 * have space between them the way text does.
 */
export function SkeletonLine({ h, w }: { h: number; w?: number | string }) {
  return (
    <div className="skeleton-line" style={{ height: h, width: w }}>
      <div className="skeleton" />
    </div>
  );
}

/**
 * Under a screen that's loading. It says nothing for the first few seconds. After that it explains,
 * since the server stops when nobody's using it and takes a few seconds to start; after a long time it
 * says so and, if given a way to, offers Try again.
 */
export function SlowNote({ onRetry }: { onRetry?: () => void }) {
  const slow = useAfter(true, 3500);
  const stuck = useAfter(true, 12000);
  if (!slow) return null;
  return (
    <div className="slow-note" role="status">
      <p>{stuck ? "This is taking longer than it should. Check your connection, then try again." : "Still loading. If no one has used Wishy for a while, it can take a few seconds to start."}</p>
      {stuck && onRetry && (
        <button className="btn small" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

/** A thin bar across the top while anything is waiting for the server for more than a moment. */
export function NetworkBar() {
  const busy = useSyncExternalStore(subscribeBusy, isBusy);
  const show = useAfter(busy, 400);
  useEffect(() => {
    document.body.classList.toggle("is-busy", busy);
    return () => document.body.classList.remove("is-busy");
  }, [busy]);
  return busy && show ? <div className="netbar" role="progressbar" aria-label="Working" /> : null;
}

/** The header before we know who you are: the name, and a gray block where you'll be. */
export function ShellBar({ back }: { back?: boolean }) {
  return (
    <>
      <header className="topbar">
        <span className="brand">
          <Logo />
          Wishy
        </span>
        <Skeleton h={28} w={88} r={14} />
      </header>
      {back && <BackLink />}
    </>
  );
}

const BackLink = () => (
  <a className="back" href="#/">
    <Icon name="chevron-left" size={18} /> All lists
  </a>
);

export function TopBar({ back }: { back?: boolean }) {
  const { hideGifts, setHideGifts } = useContext(AccountContext);
  const route = useRoute();
  return (
    <>
      <header className="topbar">
        <a className="brand" href="#/">
          <Logo />
          Wishy
        </a>
        <TabBar route={route} place="top" />
        <AccountMenu />
      </header>
      {hideGifts && (
        <div className="hidenote" role="status">
          <Icon name="eye-off" size={18} />
          <span className="spacer">Gift details are hidden on this device.</span>
          <button className="btn ghost small" onClick={() => setHideGifts(false)}>
            Show gift details
          </button>
        </div>
      )}
      {back && <BackLink />}
    </>
  );
}

/**
 * Your picture and name in the top bar. Tapping it opens a small menu: who you're signed in as,
 * Change name, How Wishy works (the tour), light or dark mode, the Christmas look on or off, Advanced (connecting Claude), Sign out and, set apart at the bottom, Delete my account. Arrow keys move through it; Escape, Tab or a tap elsewhere closes it.
 */
function AccountMenu() {
  const me = useMe();
  const account = useContext(AccountContext);
  const christmas = useChristmasLook();
  const theme = useTheme();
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

  // Focus goes back to the name first, so a sheet opened from here returns there when it closes.
  const choose = (action: () => void) => {
    trigger.current?.focus();
    setOpen(false);
    action();
  };

  return (
    <div className="account" ref={wrap} onKeyDown={key}>
      <button ref={trigger} className="who" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Avatar person={me} size={28} />
        <span className="who-name">{me.name}</span>
        <Icon name="chevron-down" size={16} />
      </button>
      {open && (
        <div className="menu" role="menu" aria-label="Your account">
          <p className="menu-who">
            Signed in as
            <br />
            <b>{me.email}</b>
          </p>
          {/* Help first, then what you can change, grouped so ten rows read as four. */}
          <button role="menuitem" tabIndex={-1} onClick={() => choose(account.tour)}>
            <Icon name="help" size={18} /> How Wishy works
          </button>
          {canInstall() && (
            <button role="menuitem" tabIndex={-1} onClick={() => choose(account.install)}>
              <Icon name="phone" size={18} /> Add to home screen
            </button>
          )}
          <hr className="menu-sep" />
          <button role="menuitem" tabIndex={-1} onClick={() => choose(account.rename)}>
            <Icon name="pencil" size={18} /> Change name
          </button>
          <button role="menuitem" tabIndex={-1} onClick={() => choose(() => account.reminders(!me.reminders))}>
            <Icon name="message" size={18} /> {me.reminders ? "Stop reminder emails" : "Send me reminder emails"}
          </button>
          <PushMenuItem choose={choose} />
          <button role="menuitem" tabIndex={-1} onClick={() => choose(() => account.setHideGifts(!account.hideGifts))}>
            <Icon name={account.hideGifts ? "eye" : "eye-off"} size={18} /> {account.hideGifts ? "Show gift details" : "Hide gift details"}
          </button>
          <hr className="menu-sep" />
          <button role="menuitem" tabIndex={-1} onClick={() => choose(() => setTheme(theme.dark ? "light" : "dark"))}>
            <Icon name={theme.dark ? "sun" : "moon"} size={18} /> {theme.dark ? "Switch to light mode" : "Switch to dark mode"}
          </button>
          {theme.chosen && (
            <button role="menuitem" tabIndex={-1} onClick={() => choose(() => setTheme(null))}>
              <Icon name="phone" size={18} /> Match my device's setting
            </button>
          )}
          <button role="menuitem" tabIndex={-1} onClick={() => choose(() => setChristmasLook(!christmas))}>
            <Icon name="star" size={18} /> {christmas ? "Turn off Christmas look" : "Turn on Christmas look"}
          </button>
          <button role="menuitem" tabIndex={-1} onClick={() => choose(account.advanced)}>
            <Icon name="settings" size={18} /> Advanced
          </button>
          <hr className="menu-sep" />
          <button role="menuitem" tabIndex={-1} onClick={() => choose(account.signOut)}>
            <Icon name="log-out" size={18} /> Sign out
          </button>
          <button role="menuitem" tabIndex={-1} className="danger" onClick={() => choose(account.remove)}>
            <Icon name="trash" size={18} /> Delete my account
          </button>
        </div>
      )}
    </div>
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
 *
 * Its one action (Save, Done) sits at the bottom and stays there while the rest scrolls, so it's
 * never off screen and never shown twice. `closeLabel` is the button at the top that closes it
 * without saving; a sheet whose changes are saved as they're made passes null, since Cancel there
 * would suggest they could be undone.
 */
export function Sheet({ title, onClose, action, closeLabel = "Cancel", children }: { title: string; onClose: () => void; action?: ReactNode; closeLabel?: string | null; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  // Read while rendering: a field inside with autoFocus takes focus as it mounts, before any effect
  // here runs, so by then document.activeElement is that field rather than what opened the sheet.
  const [opener] = useState(() => document.activeElement as HTMLElement | null);

  useEffect(() => {
    const scrollbar = window.innerWidth - document.documentElement.clientWidth;
    const before = { overflow: document.body.style.overflow, paddingRight: document.body.style.paddingRight };
    document.body.style.overflow = "hidden";
    if (scrollbar > 0) document.body.style.paddingRight = `${scrollbar}px`;
    // Leave focus on a field that asked for it (autoFocus); otherwise the sheet itself takes it.
    if (!box.current?.contains(document.activeElement)) box.current?.focus();
    // iOS doesn't shrink the page for the keyboard: it pans it, so a tall sheet ended up with two
    // scrollers (the page and the sheet's body). Fitting the backdrop to the visible area keeps the
    // sheet above the keyboard, and its body is the only thing left to scroll.
    const vv = window.visualViewport;
    const root = document.documentElement.style;
    const fit = () => {
      if (!vv) return;
      root.setProperty("--vv-h", `${vv.height}px`);
      root.setProperty("--vv-top", `${vv.offsetTop}px`);
    };
    fit();
    vv?.addEventListener("resize", fit);
    vv?.addEventListener("scroll", fit);
    const key = (e: KeyboardEvent) => {
      // Every open sheet hears the key. Only the one on top answers, so closing a picture opened
      // from a form doesn't close the form with it.
      const sheets = document.querySelectorAll(".sheet");
      if (sheets[sheets.length - 1] !== box.current) return;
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
    // A refused save puts its message at the end of the form, which a long sheet has scrolled out of
    // sight, so the sheet just stays open with nothing said. Bring a message that appears into view.
    const body = box.current?.querySelector(".sheet-body");
    const seen = body
      ? new MutationObserver((changes) => {
          for (const c of changes) {
            for (const n of c.addedNodes) {
              const el = n instanceof HTMLElement ? (n.matches(".error") ? n : n.querySelector(".error")) : null;
              if (el) return el.scrollIntoView({ block: "nearest" });
            }
          }
        })
      : null;
    if (body) seen?.observe(body, { childList: true, subtree: true });
    return () => {
      seen?.disconnect();
      window.removeEventListener("keydown", key);
      vv?.removeEventListener("resize", fit);
      vv?.removeEventListener("scroll", fit);
      root.removeProperty("--vv-h");
      root.removeProperty("--vv-top");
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

  // A tap on the dimmed background closes it, the same as Escape. Both the press and the release
  // have to land on the background, so selecting text in a field and letting go outside the sheet
  // doesn't close it.
  const pressedBackdrop = useRef(false);
  return (
    <div
      className="scrim"
      onPointerDown={(e) => (pressedBackdrop.current = e.target === e.currentTarget)}
      onClick={(e) => {
        if (e.target === e.currentTarget && pressedBackdrop.current) onClose();
        pressedBackdrop.current = false;
      }}
    >
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} ref={box} tabIndex={-1} onKeyDown={enter}>
        <div className="bar-top">
          {closeLabel && (
            <button className="btn ghost small" onClick={onClose}>
              {closeLabel}
            </button>
          )}
          <h3>{title}</h3>
        </div>
        <div className="sheet-body">{children}</div>
        {action && <div className="sheet-foot">{action}</div>}
      </div>
    </div>
  );
}

/**
 * A list of people to tick, in a card: their picture, their name, and a checkbox on the right. The
 * same everywhere someone picks people (sharing a list, splitting a gift, who sees an item, a group).
 */
export function PeoplePicker({ people, chosen, onToggle, label }: { people: (Person & { note?: string; locked?: boolean })[]; chosen: Set<string> | string[]; onToggle: (id: string, on: boolean) => void; label?: string }) {
  const picked = chosen instanceof Set ? chosen : new Set(chosen);
  return (
    <div className="group picker" role="group" aria-label={label}>
      {people.map((p) => (
        <PickRow key={p.id} lead={<Avatar person={p} size={28} />} name={p.name} note={p.note} checked={picked.has(p.id)} disabled={p.locked} onChange={(on) => onToggle(p.id, on)} />
      ))}
    </div>
  );
}

/** One row of a picker. The whole row is the checkbox's label, so it's an easy target. */
export function PickRow({ lead, name, note, checked, disabled, onChange }: { lead: ReactNode; name: ReactNode; note?: ReactNode; checked: boolean; disabled?: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className={`pickrow${disabled ? " locked" : ""}`}>
      {lead}
      <span className="spacer">
        <span className="pickname">{name}</span>
        {note && <span className="hint">{note}</span>}
      </span>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

/** Where a gift you're getting is: not bought (or not started) yet, then the steps of the way you're getting it (STAGES). */
export type GiftStep = "none" | Stage;
const STEP_LABELS: Record<Stage, string> = { ordered: "Ordered", arrived: "Arrived", bought: "Bought", making: "Making it", made: "Made", wrapped: "Wrapped" };
/** What a step is called, for a gift's status shown on its own without the tracker. */
export const stepLabel = (how: How, step: GiftStep) => (step === "none" ? (how === "made" ? "Not started" : "Not bought") : STEP_LABELS[step]);
const stepsOf = (how: How): GiftStep[] => ["none", ...STAGES[how]];
export const stepOf = (status: ClaimStatus, stage: Stage | null, how: How): GiftStep => (status === "getting" ? "none" : stage ?? STAGES[how][0]);
/** The ways of getting a gift, as the "How you're getting it" drop-down on a gift says them. */
export const HOW_OPTIONS: { value: How; label: string }[] = [
  { value: "online", label: "Online" },
  { value: "store", label: "In a store" },
  { value: "made", label: "Making it" },
];
/**
 * Where to follow a package. A pasted link is used as it is. A bare number goes to the carrier it
 * looks like it belongs to (UPS, USPS, FedEx), or to a web search, which shows the carrier's own
 * tracking for most numbers. Nothing is looked up by Wishy itself.
 */
export function trackingUrl(tracking: string): string {
  if (/^https?:\/\//i.test(tracking)) return tracking;
  const n = encodeURIComponent(tracking);
  if (/^1Z[0-9A-Z]{16}$/i.test(tracking)) return `https://www.ups.com/track?tracknum=${n}`;
  if (/^9\d{19,21}$/.test(tracking)) return `https://tools.usps.com/go/TrackConfirmAction?tLabels=${n}`;
  if (/^(\d{12}|\d{15})$/.test(tracking)) return `https://www.fedex.com/fedextrack/?trknbr=${n}`;
  return `https://www.google.com/search?q=${n}`;
}

/** What the server needs to move a gift to a step. */
export const stepBody = (step: GiftStep) => (step === "none" ? { status: "getting" } : { status: "bought", stage: step });

/**
 * One control for where a gift is, in place of separate "Mark as bought" and "Not bought yet"
 * buttons. Equal parts, one per step of the way it's being got, that wrap their words rather than
 * run off a narrow screen.
 */
export function GiftProgress({ status, stage, how, onPick, title }: { status: ClaimStatus; stage: Stage | null; how: How; onPick: (step: GiftStep, from: Element) => void; title: string }) {
  const steps = stepsOf(how);
  const now = stepOf(status, stage, how);
  const at = steps.indexOf(now);
  return (
    <div className="steps-box">
      <div className={`steps n${steps.length}`} role="group" aria-label={`Where ${title} is`}>
        {steps.map((s, i) => (
          <button key={s} type="button" className={`${s === now ? "on" : ""}${i < at ? " done" : ""}`} aria-pressed={s === now} onClick={(e) => s !== now && onPick(s, e.currentTarget)}>
            {stepLabel(how, s)}
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * After inviting someone: say an email is on its way and where it might hide, and offer a message to
 * send them yourself. A text from you gets read; an email from an app can sit in Promotions or spam.
 * On a phone, the button opens the phone's own way to send (Messages and the rest); elsewhere it copies.
 */
export function SendItYourself({ who, message }: { who: string; message: string }) {
  const toast = useToast();
  const [copied, setCopied] = useState(false);
  // It appears under the form, which may be off the bottom of a phone's screen: bring it into view.
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    setCopied(false);
    box.current?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "nearest" });
  }, [message]);
  const canShare = typeof navigator.share === "function";
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
    } catch {
      toast("Couldn't copy it. Press on the message to select it, then copy.");
    }
  };
  const send = async () => {
    try {
      await navigator.share({ text: message });
    } catch {
      // Closed without sending: nothing to do.
    }
  };
  return (
    <div className="inline-confirm" role="status" ref={box}>
      <p>
        <b>Shared with {who}.</b> They'll get an email from Wishy. If they can't find it, it may be in their Promotions or spam folder.
      </p>
      <p className="hint">You can also send them this yourself:</p>
      <p className="message">{message}</p>
      <div className="actions">
        {canShare && (
          <button type="button" className="btn small primary" onClick={send}>
            Send this message
          </button>
        )}
        <button type="button" className={`btn small${canShare ? "" : " primary"}`} onClick={copy}>
          {copied ? "Copied" : "Copy message"}
        </button>
      </div>
    </div>
  );
}

/** Where Wishy is, for a message someone sends by hand. */
export const homeAddress = () => location.origin + location.pathname;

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
