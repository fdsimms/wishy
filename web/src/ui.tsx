import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { Me, Person, Priority } from "../../shared/types.ts";

export const PRIORITY_LABEL: Record<Priority, string> = { really: "Really want", like: "Would like", idea: "Just an idea" };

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

export const dollars = (cents: number | null) => (cents == null ? "" : String(cents / 100));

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
    <span className="avatar" aria-hidden="true" style={{ background: COLORS[h % COLORS.length], width: size, height: size, fontSize: size * 0.4 }}>
      {person.name.charAt(0).toUpperCase()}
    </span>
  );
}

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

export const GiftIcon = () => (
  <svg className="icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
    <rect x="3" y="8" width="14" height="9" rx="1.5" />
    <rect x="2" y="5" width="16" height="3.5" rx="1" />
    <path d="M10 5v12M10 5c-1-3-5-3-4.5-.6C6 6 10 5 10 5Zm0 0c1-3 5-3 4.5-.6C14 6 10 5 10 5Z" />
  </svg>
);

export const EyeOffIcon = () => (
  <svg className="icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
    <path d="M3 3l14 14M8.3 8.4a2.4 2.4 0 0 0 3.3 3.3M6 5.8C3.9 7 2.5 10 2.5 10s2.8 5.5 7.5 5.5c1.4 0 2.6-.4 3.7-1M10 4.5c4.7 0 7.5 5.5 7.5 5.5s-.6 1.2-1.7 2.5" />
  </svg>
);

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
