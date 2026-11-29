import { useEffect, useRef, useState, type ReactNode } from "react";
import { Avatar, GiftProgress, Icon, Logo, PeoplePicker, PriorityBadge, Sheet, useMe } from "../ui.tsx";

/**
 * How Wishy works, a step at a time. It opens by itself the first time someone gets in (App.tsx) and
 * again whenever they ask (the menu on their name, or the button at the bottom of Home).
 *
 * Written for people who don't use many apps: one idea per step, the buttons named exactly as the
 * app names them, Back as well as Next, and the step it's on in words beside them. The words come
 * before the picture, so on a small phone with big text what to do is on screen without scrolling.
 * Each picture is made of the app's own pieces, so it looks like what they'll see, but nothing in it
 * can be tapped. Nothing moves from one step to the next: the sheet is as tall as the tallest step,
 * and every picture starts where the others do (styles.css, "The tour").
 */
export function TourSheet({ onClose }: { onClose: () => void }) {
  const me = useMe();
  const [at, setAt] = useState(0);
  const steps = STEPS(me.name);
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

  // The arrow keys move between steps too.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight" && !last) goTo(at + 1);
      else if (e.key === "ArrowLeft") goTo(at - 1);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  return (
    <Sheet
      title="How Wishy works"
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
            <Picture>{s.pic}</Picture>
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

/** A picture of part of the app. It's only a picture: hidden from screen readers, and nothing in it can be tapped or reached with Tab. */
function Picture({ children }: { children: ReactNode }) {
  return (
    <div className="tour-pic" aria-hidden="true" ref={(el) => el?.setAttribute("inert", "")}>
      {children}
    </div>
  );
}

// Made-up people for the pictures. Their ids only pick their colors.
const GRANDMA = { id: "tour-grandma", name: "Grandma" };
const JOE = { id: "tour-joe", name: "Uncle Joe" };
const SAM = { id: "tour-sam-1", name: "Sam" };

const STEPS = (name: string): { title: string; text: ReactNode; pic: ReactNode }[] => [
  {
    title: "Welcome to Wishy",
    text: (
      <>
        <p>Wishy keeps your family's Christmas lists in one place. Everyone can see what you'd like, and nobody buys the same gift twice.</p>
        <p>This short tour shows you how it works. You can close it at any time.</p>
      </>
    ),
    pic: (
      <div className="tour-hero">
        <Logo size={40} />
        <span className="tour-brand">Wishy</span>
        <span>Christmas lists for family and friends</span>
      </div>
    ),
  },
  {
    title: "Make your list",
    text: (
      <p>
        Your list for this Christmas is ready for you on the home screen. Open it, tap <b>"Add something"</b> and type what you'd like. You can add a
        price and a link to the store too.
      </p>
    ),
    pic: (
      <>
        <span className="btn primary full">Add something</span>
        <div className="item">
          <div className="itext">
            <span className="eyebrow">
              <PriorityBadge priority="really" />
            </span>
            <div className="head">
              <h3>Warm slippers</h3>
              <span className="price">$40</span>
            </div>
            <div className="notes">Size 9, in gray</div>
          </div>
        </div>
      </>
    ),
  },
  {
    title: "Share it with your family",
    text: (
      <p>
        On your list, tap <b>"Share"</b>. Check the people who should see it, or type a new person's email address. They get an email with a link
        that opens your list.
      </p>
    ),
    pic: <PeoplePicker people={[GRANDMA, JOE, SAM]} chosen={[GRANDMA.id, JOE.id]} onToggle={() => {}} />,
  },
  {
    title: "Your gifts stay a surprise",
    text: (
      <p>You never see what anyone is getting you, on your list or in an email. On December 26, your list shows you who got you what.</p>
    ),
    pic: (
      <div className="banner">
        <Icon name="eye-off" className="em" size={20} />
        <div className="banner-text">
          <p>
            <b>You won't see what's been bought until December 26.</b> Everyone you share with can.
          </p>
        </div>
      </div>
    ),
  },
  {
    title: "Pick a gift for someone",
    text: (
      <p>
        Lists other people share with you are on the home screen. Open one and tap <b>"I'll get this"</b> under a gift. Everyone else then sees
        that it's taken, but the person whose list it is never does.
      </p>
    ),
    pic: (
      <>
        <div className="item">
          <div className="head">
            <h3>Big cookbook</h3>
            <span className="price">$25</span>
          </div>
          <div className="tags">
            <span className="status open">Available</span>
          </div>
          <div className="actions">
            <span className="btn small primary">I'll get this</span>
          </div>
        </div>
        <div className="item taken">
          <div className="head">
            <h3>Garden gloves</h3>
            <span className="price">$15</span>
          </div>
          <div className="tags">
            <span className="status other">Grandma is getting this</span>
          </div>
        </div>
      </>
    ),
  },
  {
    title: "Keep track of your shopping",
    text: (
      <p>
        <b>"Your shopping"</b>, on the home screen, shows every gift you're getting. As you go, tap where each one is: Ordered, Arrived or
        Wrapped.
      </p>
    ),
    pic: (
      <div className="card stack">
        <div className="row">
          <Avatar person={JOE} size={32} />
          <h3>Uncle Joe</h3>
        </div>
        <div className="gift">
          <div className="what">
            <div>Big cookbook</div>
            <div className="hint">Your share $25</div>
          </div>
          <GiftProgress title="Big cookbook" status="bought" stage="arrived" onPick={() => {}} />
        </div>
      </div>
    ),
  },
  {
    title: "You're ready",
    text: (
      <p>
        To see this tour again, tap your name at the top of the screen, then tap <b>"How Wishy works"</b> in the menu. It's also at the bottom of
        the home screen.
      </p>
    ),
    pic: (
      <div className="tour-menu">
        <span className="who">
          <Avatar person={{ id: "tour-you", name }} size={28} />
          <span className="who-name">{name}</span>
          <Icon name="chevron-down" size={16} />
        </span>
        <div className="menu">
          <span role="menuitem">
            <Icon name="pencil" size={18} /> Change name
          </span>
          <span role="menuitem" className="here">
            <Icon name="help" size={18} /> How Wishy works
          </span>
          <span role="menuitem">
            <Icon name="log-out" size={18} /> Sign out
          </span>
        </div>
      </div>
    ),
  },
];
