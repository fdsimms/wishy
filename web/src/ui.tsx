import { PushMenuItem } from "./PushMenuItem.tsx";
import { TabBar } from "./TabBar.tsx";
import { ICON_PATHS, type IconName } from "./icons.ts";
import { Avatar } from "./papers.tsx";
import { useRoute } from "./route.ts";
import { useMenu } from "./menu.ts";
import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { STAGES, type ClaimStatus, type How, type Me, type Person, type Priority, type Stage } from "../../shared/types.ts";
import { isBusy, subscribeBusy } from "./api.ts";
import { canInstall } from "./install.ts";
import { useBackCloses, usePullDown, useSlideAway } from "./sheetMotion.ts";
import { setTheme, useTheme } from "./theme.ts";

export type { IconName };

export const PRIORITY_LABEL: Record<Priority, string> = { really: "Really want", like: "Would like", idea: "Just an idea" };

/** A small line icon in the current text color. Decorative: the words next to it say what it means. */
export function Icon({ name, size = 20, className = "", fill = false, weight = 1.9 }: { name: IconName; size?: number; className?: string; fill?: boolean; weight?: number }) {
  return (
    <svg className={`icon ${className}`} width={size} height={size} viewBox="0 0 24 24" fill={fill ? "currentColor" : "none"} stroke="currentColor" strokeWidth={weight} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICON_PATHS[name].map((d, i) => (
        <path key={i} d={d} />
      ))}
    </svg>
  );
}

/** The red heart after the name of something they really want. The words are read out, so it never relies on being seen. */
export const WantHeart = () => (
  <>
    {"\u00a0"}
    <Heart label="(really wanted)" />
  </>
);

/** The heart by itself, beside words that say it. */
export const Heart = ({ label }: { label?: string }) => (
  <svg className="wantheart" width="15" height="15" viewBox="0 0 24 24" role={label && "img"} aria-label={label} aria-hidden={!label}>
    <path d="M12 20.5C5 16 2.5 12.5 2.5 9A5 5 0 0 1 12 6.5 5 5 0 0 1 21.5 9c0 3.5-2.5 7-9.5 11.5z" />
  </svg>
);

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

/** What an empty page or list says, with the way to do it (`action`) under it when there is one. */
export function Nothing({ action, children }: { action?: ReactNode; children: ReactNode }) {
  return (
    <div className="nothing">
      <p>{children}</p>
      {action}
    </div>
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

/** What the account menu in the top bar can do. The app owns all of it, so it works from any screen. */
export const AccountContext = createContext<{ paper: () => void; rename: () => void; password: () => void; tour: () => void; dismissTour: () => void; install: () => void; reminders: (on: boolean) => void; signOut: () => void; remove: () => void; advanced: () => void; hideGifts: boolean; setHideGifts: (on: boolean) => void }>({
  paper: () => {},
  rename: () => {},
  password: () => {},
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

const STILL = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A burst of confetti from a point on the screen, for the few big moments: a gift opened, the last one wrapped. Nothing for anyone with reduced motion on. */
export function confetti(x: number, y: number) {
  if (STILL()) return;
  const cv = document.createElement("canvas");
  cv.className = "confetti";
  cv.width = innerWidth;
  cv.height = innerHeight;
  document.body.appendChild(cv);
  const ctx = cv.getContext("2d")!;
  const colors = ["#0e5a4a", "#f8b92f", "#db4322", "#f9b8c4", "#1b5fa0", "#cdbbf0"];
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

/** The logo: the gift on Wishy's icon. */
export function Logo({ size = 22 }: { size?: number }) {
  return <img src={`${import.meta.env.BASE_URL}favicon.svg`} width={size} height={size} alt="" className="logo" />;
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
 * A gray bar where about `n` letters of words will be. It goes in the element the words will be in, so its line is as
 * tall as theirs at any text size, and it's only as tall as the letters.
 */
export const Words = ({ n }: { n: number }) => <span className="skeleton wordbar" style={{ width: `${n * 0.5}em` }} />;

/** For the parts of a loading page that look real but do nothing yet: they can't be tapped or read out. React 18 has no `inert` of its own. */
export const still = { inert: "", "aria-hidden": true } as object;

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

/** The header before we know who you are: the name, and a gray circle where you'll be, or everything on it for whoever it was last time (`seen`). */
export function ShellBar({ phone, seen }: { phone?: boolean; seen?: Me }) {
  const route = useRoute();
  return (
    <header className={phone ? "topbar" : "topbar wideonly"}>
      <span className="brand">Wishy</span>
      {seen && <TabBar route={route} place="top" />}
      <span className="who">{seen ? <Avatar person={seen} size={34} round /> : <Skeleton h={34} w={34} r={17} />}</span>
    </header>
  );
}

/**
 * The bar across the top. A phone has it on Home only (`phone`), since every other page starts with its own
 * paper or its own title, and the tab bar at the bottom moves between them. On anything wider it's on every page.
 */
export function TopBar({ phone }: { phone?: boolean }) {
  const { hideGifts, setHideGifts } = useContext(AccountContext);
  const route = useRoute();
  return (
    <>
      <header className={phone ? "topbar" : "topbar wideonly"}>
        <a className="brand" href="#/">
          Wishy
        </a>
        <TabBar route={route} place="top" />
        <AccountMenu />
      </header>
      {hideGifts && (
        <div className="hidenote" role="status">
          <Icon name="eye-off" size={20} />
          <span className="spacer">Gift details are hidden on this device.</span>
          <button className="btn ghost" onClick={() => setHideGifts(false)}>
            Show them
          </button>
        </div>
      )}
    </>
  );
}

/** The top of a page you went into from Home, or from another page (`href` and what it's called): a way back, and its title. */
export function BackHead({ title, href = "#/", from = "Home" }: { title: string; href?: string; from?: string }) {
  return (
    <div className="backhead">
      <a className="backbtn" href={href} aria-label={`Back to ${from}`}>
        <Icon name="chevron-left" size={28} weight={2.2} />
      </a>
      <h1>{title}</h1>
    </div>
  );
}

/**
 * Your wrapping paper in the top bar. Tapping it opens a small menu: who you're signed in as, How Wishy works
 * (the tour), your paper, name and password, reminders, light or dark mode, Advanced (connecting Claude), Sign out and, set
 * apart at the bottom, Delete my account. It works like every menu here (useMenu, menu.ts).
 */
function AccountMenu() {
  const me = useMe();
  const account = useContext(AccountContext);
  const theme = useTheme();
  const { open, setOpen, wrap, trigger, key, choose } = useMenu();

  return (
    <div className="account" ref={wrap} onKeyDown={key}>
      <button ref={trigger} className="who" aria-label={`Your account, ${me.name}`} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Avatar person={me} size={34} round />
      </button>
      {open && (
        <div className="menu" role="menu" aria-label="Your account">
          <p className="menu-who">
            <b>{me.name}</b>
            <br />
            {me.email}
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
          <button role="menuitem" tabIndex={-1} onClick={() => choose(account.paper)}>
            <Icon name="gift" size={18} /> Your wrapping paper
          </button>
          <button role="menuitem" tabIndex={-1} onClick={() => choose(account.rename)}>
            <Icon name="pencil" size={18} /> Change name
          </button>
          <button role="menuitem" tabIndex={-1} onClick={() => choose(account.password)}>
            <Icon name="lock" size={18} /> {me.hasPassword ? "Change password" : "Set a password"}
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
 * never off screen and never shown twice. `closeLabel` is what the X at the top is called when it's read out:
 * Cancel for a form, which closes without saving, and Close for a sheet with nothing to save or
 * whose changes are saved as they're made (Cancel there would suggest they could be undone).
 * The back gesture, pulling the top bar down and a tap on the dimmed page close it too (sheetMotion.ts).
 *
 * `art` is the big picture a wish or a gift opens with (GiftArt), in place of the title at the top.
 */
export function Sheet({ title, onClose, action, closeLabel = "Cancel", art, children }: { title: string; onClose: () => void; action?: ReactNode; closeLabel?: "Cancel" | "Close"; art?: ReactNode; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const scrim = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useBackCloses(close);
  useSlideAway(scrim);
  const pull = usePullDown(box, close);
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
      ref={scrim}
      onPointerDown={(e) => (pressedBackdrop.current = e.target === e.currentTarget)}
      onClick={(e) => {
        if (e.target === e.currentTarget && pressedBackdrop.current) onClose();
        pressedBackdrop.current = false;
      }}
    >
      <div className={art ? "sheet hasart" : "sheet"} role="dialog" aria-modal="true" aria-label={title} ref={box} tabIndex={-1} onKeyDown={enter}>
        <div className="bar-top" {...pull}>
          {!art && <h2>{title}</h2>}
          <button className="sheet-x" aria-label={closeLabel} onClick={onClose}>
            <Icon name="close" size={26} weight={2.1} />
          </button>
        </div>
        <div className="sheet-body">
          {art}
          {children}
        </div>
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
        <PickRow key={p.id} lead={<Avatar person={p} size={36} />} name={p.name} note={p.note} checked={picked.has(p.id)} disabled={p.locked} onChange={(on) => onToggle(p.id, on)} />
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
const STEP_LABELS: Record<Stage, string> = { ordered: "Bought", arrived: "Arrived", bought: "Bought", making: "Started", made: "Made", wrapped: "Wrapped" };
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
 * Where a gift is: a bar for each step of the way it's being got, filled as far as it has come. Each one is
 * a button, so any step can be tapped; the sheet's own button is the next one, and "Go back a step" undoes one.
 */
export function GiftProgress({ status, stage, how, onPick, title }: { status: ClaimStatus; stage: Stage | null; how: How; onPick: (step: GiftStep) => void; title: string }) {
  const steps = STAGES[how];
  const at = steps.indexOf(stepOf(status, stage, how) as Stage);
  return (
    <div className="steps" role="group" aria-label={`Where ${title} is`}>
      {steps.map((s, i) => (
        <button key={s} type="button" className={i <= at ? "done" : undefined} aria-pressed={i === at} onClick={() => i !== at && onPick(s)}>
          {STEP_LABELS[s]}
        </button>
      ))}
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
