import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Avatar, Icon, Logo, PeoplePicker, PriorityBadge, Sheet, confettiFrom, joinNames, stepOf, useMe, type GiftStep } from "../ui.tsx";
import { GiftRow } from "../GiftRow.tsx";
import type { ShoppingGift } from "../../../shared/types.ts";

/**
 * How Wishy works, a step at a time. Home offers it (TourCard) until someone has seen it or said
 * "Not now", and it opens again whenever they ask (the menu on their name, or the button at the top of Home).
 *
 * Written for people who don't use many apps: one idea per step, the buttons named exactly as the
 * app names them, Back as well as Next, and the step it's on in words beside them. The words come
 * before the picture, so on a small phone with big text what to do is on screen without scrolling.
 *
 * Each picture is made of the app's own pieces, so it looks like what they'll see, and from the
 * second step on it's a practice (`Practice`): its buttons work the way the real ones do, so they
 * can try "I'll get this" before doing it for real. Nothing in a practice is saved or sent, and it
 * starts over each time the tour opens. A line at its top says what to try and, once they have,
 * what that did. Trying is never required: Next always works.
 *
 * Nothing moves from one step to the next: the sheet is as tall as the tallest step, and every
 * picture starts where the others do (styles.css, "The tour"). Trying something doesn't move
 * anything either: each state a part of a picture can be in sits in the same spot (`Swap`), so the
 * picture is as tall as its tallest state from the start.
 */
export function TourSheet({ onClose }: { onClose: () => void }) {
  return <StepsSheet title="How Wishy works" steps={STEPS} onClose={onClose} />;
}

export type Step = { title: string; text: ReactNode; pic: ReactNode };

/** The tour's sheet, for any list of steps: InstallSheet is the other one. */
export function StepsSheet({ title, steps, onClose }: { title: string; steps: Step[]; onClose: () => void }) {
  const [at, setAt] = useState(0);
  const last = at === steps.length - 1;
  const box = useRef<HTMLDivElement>(null);
  const next = useRef<HTMLButtonElement>(null);

  const goTo = (i: number) => {
    const to = Math.max(0, Math.min(steps.length - 1, i));
    // Back is gone on the first step; don't leave the keyboard nowhere.
    if (to === 0 && document.activeElement !== next.current) next.current?.focus();
    setAt(to);
  };
  const forward = () => (last ? onClose() : goTo(at + 1));

  // A new step starts at its top, even if the last one was scrolled on a small screen.
  useEffect(() => {
    box.current?.closest(".sheet-body")?.scrollTo(0, 0);
  }, [at]);

  // The arrow keys move between steps too, except in a practice's text box, where they move the cursor.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest?.("input, textarea, select")) return;
      if (e.key === "ArrowRight" && !last) goTo(at + 1);
      else if (e.key === "ArrowLeft") goTo(at - 1);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  return (
    <Sheet
      title={title}
      onClose={onClose}
      closeLabel="Close"
      action={
        <>
          <div className="tour-count">
            <span>
              Step {at + 1} of {steps.length}
            </span>
            <span className="tour-dots" aria-hidden="true">
              {steps.map((_, i) => (
                <i key={i} className={i === at ? "on" : i < at ? "done" : ""} />
              ))}
            </span>
          </div>
          <div className="tour-foot">
            {at > 0 && (
              <button className="btn" onClick={() => goTo(at - 1)}>
                Back
              </button>
            )}
            <button ref={next} className="btn primary" onClick={forward}>
              {last ? "Done" : "Next"}
            </button>
          </div>
        </>
      }
    >
      <div className="tour-steps" ref={box}>
        {steps.map((s, i) => (
          <section key={i} className={`tour-step${i === at ? " on" : ""}`} aria-hidden={i !== at} aria-labelledby={`tour-title-${i}`}>
            <div className="tour-words">
              <h2 id={`tour-title-${i}`} className="tour-title">
                {s.title}
              </h2>
              {s.text}
            </div>
            {s.pic}
          </section>
        ))}
      </div>
      {/* Read out when the step changes, for anyone using a screen reader. */}
      <p className="sr-only" aria-live="polite">
        Step {at + 1} of {steps.length}: {steps[at].title}
      </p>
    </Sheet>
  );
}

/** A picture of part of the app that's only a picture: hidden from screen readers, and nothing in it can be tapped or reached with Tab. */
export function Picture({ children }: { children: ReactNode }) {
  return (
    <div className="tour-pic" aria-hidden="true" ref={(el) => el?.setAttribute("inert", "")}>
      {children}
    </div>
  );
}

/**
 * A picture to try things in. `ask` is what to try; once `tried`, `said` takes its place and says
 * what that did. A screen reader reads the line out when it changes.
 */
export function Practice({ ask, said, tried, children }: { ask: ReactNode; said: ReactNode; tried: boolean; children: ReactNode }) {
  return (
    <div className="tour-pic live" role="group" aria-label="Practice. Nothing here is saved.">
      <div aria-hidden="true">
        <Swap at={tried ? 1 : 0}>
          <p className="tour-try">
            <Icon name="arrow-down" size={18} />
            <span>
              <b>Try it:</b> {ask}
            </span>
          </p>
          <p className="tour-try tried">
            <Icon name="check" size={18} />
            <span>{said}</span>
          </p>
        </Swap>
      </div>
      <p className="sr-only" aria-live="polite">
        {tried ? said : <>Try it: {ask}</>}
      </p>
      {children}
    </div>
  );
}

/**
 * Every state a part of a picture can be in, in one spot, with only the one at `at` showing. It's
 * as tall as the tallest of them, so changing state doesn't move what's below it. When it changes,
 * the new state is scrolled into view, since on a short phone it can be below the bottom of the sheet.
 */
export function Swap({ at, children }: { at: number; children: ReactNode[] }) {
  const box = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) return void (first.current = false);
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    box.current?.querySelector(":scope > .on")?.scrollIntoView({ block: "nearest", behavior: still ? "auto" : "smooth" });
  }, [at]);
  return (
    <div className="tour-swap" ref={box}>
      {children.map((c, i) => (
        <div key={i} className={i === at ? "on" : ""}>
          {c}
        </div>
      ))}
    </div>
  );
}

// Made-up people for the pictures. Their ids only pick their colors.
const GRANDMA = { id: "tour-grandma", name: "Grandma" };
const JOE = { id: "tour-joe", name: "Uncle Joe" };
const SAM = { id: "tour-sam-1", name: "Sam" };
const PEOPLE = [GRANDMA, JOE, SAM];

/** An item card like the ones on a list. */
function Item({ title, price, notes, eyebrow, tags, actions, taken }: { title: string; price?: string; notes?: string; eyebrow?: ReactNode; tags?: ReactNode; actions?: ReactNode; taken?: boolean }) {
  return (
    <div className={`item${taken ? " taken" : ""}`}>
      <div className="itext">
        {eyebrow && <span className="eyebrow">{eyebrow}</span>}
        <div className="head">
          <h3>{title}</h3>
          {price && <span className="price">{price}</span>}
        </div>
        {notes && <div className="notes">{notes}</div>}
      </div>
      {tags && <div className="tags">{tags}</div>}
      {actions && <div className="actions">{actions}</div>}
    </div>
  );
}

/** "Add something", the box for its name, and the new thing on the list. */
function AddPractice() {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [added, setAdded] = useState("");
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);

  const add = (e: FormEvent) => {
    e.preventDefault();
    const title = text.trim();
    if (!title) return input.current?.focus();
    setAdded(title);
    setText("");
    setOpen(false);
  };
  const addButton = (
    <button type="button" className="btn primary full" onClick={() => setOpen(true)}>
      Add something
    </button>
  );

  return (
    <Practice ask={<>tap "Add something", type what you'd like, then tap "Add to my list".</>} said={<>"{added}" is on your list. On your real list, everyone you share it with would see it.</>} tried={!!added}>
      {/* Like the real thing: "Add something" opens a form over the list, and saving shows the list again. */}
      <Swap at={open ? 1 : added ? 2 : 0}>
        <>
          {addButton}
          <Slippers />
        </>
        <form className="tour-add" onSubmit={add}>
          <div className="field">
            <label htmlFor="tour-add-title">What is it?</label>
            <input id="tour-add-title" ref={input} value={text} onChange={(e) => setText(e.target.value)} placeholder="e.g. Wool hiking socks" autoComplete="off" />
          </div>
          <button className="btn primary full">Add to my list</button>
        </form>
        <>
          {addButton}
          <Item title={added} />
        </>
      </Swap>
    </Practice>
  );
}

const Slippers = () => <Item title="Warm slippers" price="$40" notes="Size 9, in gray" eyebrow={<PriorityBadge priority="really" />} />;

/** The people picker from Share, checking for real. */
function SharePractice() {
  const [chosen, setChosen] = useState<string[]>([]);
  const people = PEOPLE.filter((p) => chosen.includes(p.id));
  return (
    <Practice ask={<>check the people who should see your list.</>} said={<>{joinNames(people)} would get an email with a link to your list.</>} tried={people.length > 0}>
      <PeoplePicker label="Who can see your list" people={PEOPLE} chosen={chosen} onToggle={(id, on) => setChosen(on ? [...chosen, id] : chosen.filter((c) => c !== id))} />
    </Practice>
  );
}

/** The same item, as its owner sees it and as someone buying for them does. */
function SurprisePractice() {
  const [as, setAs] = useState<"you" | "grandma">("you");
  const [tried, setTried] = useState(false);
  const pick = (to: "you" | "grandma") => {
    setAs(to);
    if (to === "grandma") setTried(true);
  };
  return (
    <Practice ask={<>tap "What Grandma sees" to look at your list the way Grandma would.</>} said={<>Grandma can see that Uncle Joe is getting your slippers. You can't, until December 26.</>} tried={tried}>
      <div className="seg" role="group" aria-label="Whose view of your list">
        <button type="button" className={as === "you" ? "on" : ""} aria-pressed={as === "you"} onClick={() => pick("you")}>
          What you see
        </button>
        <button type="button" className={as === "grandma" ? "on" : ""} aria-pressed={as === "grandma"} onClick={() => pick("grandma")}>
          What Grandma sees
        </button>
      </div>
      <Swap at={as === "you" ? 0 : 1}>
        <Item title="Warm slippers" price="$40" />
        <Item title="Warm slippers" price="$40" tags={<span className="status other">Uncle Joe is getting this</span>} />
      </Swap>
    </Practice>
  );
}

/** "I'll get this" on someone's list, and taking it back. */
function ClaimPractice() {
  const [mine, setMine] = useState(false);
  return (
    <Practice ask={<>tap "I'll get this" on Uncle Joe's cookbook.</>} said={<>You're getting this. Everyone else now sees that you're getting it, but Uncle Joe can't.</>} tried={mine}>
      <Swap at={mine ? 1 : 0}>
        <Item
          title="Big cookbook"
          price="$25"
          tags={<span className="status open">Available</span>}
          actions={
            <button
              type="button"
              className="btn small primary"
              onClick={(e) => {
                confettiFrom(e.currentTarget);
                setMine(true);
              }}
            >
              I'll get this
            </button>
          }
        />
        <Item
          title="Big cookbook"
          price="$25"
          tags={<span className="status mine">You're getting this</span>}
          actions={
            <button type="button" className="btn ghost small" onClick={() => setMine(false)}>
              I'm not getting it
            </button>
          }
        />
      </Swap>
    </Practice>
  );
}

// The tour's gift is ordered online, so these are that way's steps.
const WHERE: Partial<Record<GiftStep, ReactNode>> = {
  none: <>Moved back to not bought.</>,
  ordered: <>Marked as ordered. When it comes, tap "Mark as arrived".</>,
  arrived: <>Marked as arrived. Once it's wrapped, tap "Mark as wrapped".</>,
  wrapped: <>Marked as wrapped. That gift is ready.</>,
};

/** A gift you're getting, as it shows in their list's Your gifts tab and on Your shopping, moving from not bought to wrapped. */
function ShoppingPractice() {
  const [gift, setGift] = useState<ShoppingGift>(PRACTICE_GIFT);
  const [tried, setTried] = useState(false);
  // The real row, with a pretend save: nothing here reaches the server.
  const run = async (_method: string, path: string, body?: unknown) => {
    const b = (body ?? {}) as Partial<ShoppingGift>;
    if (path.endsWith("/leave")) setGift(PRACTICE_GIFT);
    else setGift((g) => ({ ...g, ...b, stage: b.status === "getting" ? null : (b.stage ?? g.stage) }));
    setTried(true);
    return true;
  };
  return (
    <Practice ask={<>you've ordered Uncle Joe's cookbook, so tap "Mark as ordered".</>} said={WHERE[stepOf(gift.status, gift.stage, gift.how)]} tried={tried}>
      <div className="card">
        <GiftRow gift={gift} run={run} personId={gift.for.id} />
      </div>
    </Practice>
  );
}

const PRACTICE_GIFT: ShoppingGift = {
  claimId: "practice",
  listId: "practice",
  season: 0,
  for: { id: "joe", name: "Uncle Joe" },
  title: "Big cookbook",
  category: "",
  occasion: "",
  priceCents: 2500,
  listPriceCents: 2500,
  paidCents: null,
  myShareCents: 2500,
  with: [],
  status: "getting",
  stage: null,
  how: "online",
  tracking: "",
  offList: false,
  note: "",
  private: false,
  removed: false,
};

/** The menu on your name, where the tour is. */
function MenuPractice() {
  const me = useMe();
  const [open, setOpen] = useState(false);
  const [found, setFound] = useState(false);
  return (
    <Practice ask={<>tap your name, then tap "How Wishy works".</>} said={<>That's where to find this tour again.</>} tried={found}>
      <div className="tour-menu">
        <button type="button" className="who" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
          <Avatar person={me} size={28} />
          <span className="who-name">{me.name}</span>
          <Icon name="chevron-down" size={16} />
        </button>
        <Swap at={open ? 1 : 0}>
          <span />
          <div className="menu" role="menu" aria-label="Your account">
            <button type="button" role="menuitem" className={found ? "here" : ""} onClick={() => setFound(true)}>
              <Icon name="help" size={18} /> How Wishy works
            </button>
            <span role="menuitem" aria-disabled="true" className="off">
              <Icon name="pencil" size={18} /> Change name
            </span>
            <span role="menuitem" aria-disabled="true" className="off">
              <Icon name="log-out" size={18} /> Sign out
            </span>
          </div>
        </Swap>
      </div>
    </Practice>
  );
}

const STEPS: Step[] = [
  {
    title: "Welcome to Wishy",
    text: (
      <>
        <p>Wishy keeps your family's Christmas lists in one place, so nobody buys the same gift twice.</p>
        <p>Try each part of this tour as you go. Nothing you do here is saved.</p>
      </>
    ),
    pic: (
      <Picture>
        <div className="tour-hero">
          <Logo size={40} />
          <span className="tour-brand">Wishy</span>
          <span>Christmas lists for family and friends</span>
        </div>
      </Picture>
    ),
  },
  {
    title: "Make your list",
    text: (
      <p>
        Tap <b>"Add something"</b>, on the home screen or on your list. You can add a price and a link to the store too.
      </p>
    ),
    pic: <AddPractice />,
  },
  {
    title: "Share it with your family",
    text: (
      <p>
        On your list, tap <b>"Share my list"</b>. Check the people who should see it, or type a new person's email address.
      </p>
    ),
    pic: <SharePractice />,
  },
  {
    title: "Your gifts stay a surprise",
    text: (
      <p>You never see what anyone is getting you, on your list or in an email. On December 26, your list shows you who got you what.</p>
    ),
    pic: <SurprisePractice />,
  },
  {
    title: "Pick a gift for someone",
    text: (
      <p>
        Lists other people share with you are on the home screen. Open one and tap <b>"I'll get this"</b> under a wish.
      </p>
    ),
    pic: <ClaimPractice />,
  },
  {
    title: "Keep track of your shopping",
    text: (
      <p>
        What you're getting someone is under <b>"Your gifts"</b> on their list, and <b>"Your shopping"</b>, on the home screen, has it for everyone.
        As each gift is ordered, arrives or is wrapped, tap the button under it, so you can see what's left to do.
      </p>
    ),
    pic: <ShoppingPractice />,
  },
  {
    title: "You're ready",
    text: (
      <p>
        To see this tour again, tap your name at the top of the screen. It's also the "How Wishy works" button at the top of the home screen.
      </p>
    ),
    pic: <MenuPractice />,
  },
];
