import { useState, type ReactNode } from "react";
import { Icon, Logo, type IconName } from "../ui.tsx";
import { detectPhone, type Phone } from "../install.ts";
import { Practice, StepsSheet, Swap, type Step } from "./TourSheet.tsx";

/**
 * "Add Wishy to your home screen", a step at a time, in the tour's format (TourSheet's `StepsSheet`).
 * Opens from the menu on your name and from Home, and only on a phone or tablet that hasn't already
 * got Wishy on its home screen (install.ts).
 *
 * Every phone does this in its own buttons, and the buttons are in the browser, not in Wishy, so
 * nothing here can do it for them. Each step is a picture of that screen to practice on: tap the
 * Share button, tap "Add to Home Screen", tap "Add", then the new icon. Tapping a wrong row says
 * which one to tap and doesn't count. The first step picks iPhone or Android, from what the phone
 * says it is, and the other steps follow it. Nothing here installs anything.
 */
export function InstallSheet({ onClose }: { onClose: () => void }) {
  const [phone, setPhone] = useState<Phone>(() => detectPhone() ?? "iphone");
  const steps = [intro(phone, setPhone), ...(phone === "iphone" ? IPHONE : ANDROID), homeScreen(phone)];
  return <StepsSheet title="Add to home screen" steps={steps} onClose={onClose} />;
}

const HOST = () => location.host;

/** What to tap, and said again once it was the wrong thing. */
function useWrongTap() {
  const [wrong, setWrong] = useState(false);
  return [wrong, () => setWrong(true), () => setWrong(false)] as const;
}

function intro(phone: Phone, setPhone: (p: Phone) => void): Step {
  return {
    title: "Open Wishy with one tap",
    text: (
      <>
        <p>Add Wishy to your home screen and it opens like any other app.</p>
        <p>This takes four taps. Try each one here first. Nothing here changes your phone.</p>
      </>
    ),
    pic: (
      <div className="tour-pic live" role="group" aria-label="Your phone">
        <p className="tour-try">
          <span>
            <b>Which phone do you have?</b>
          </span>
        </p>
        <div className="seg" role="group" aria-label="Your phone">
          {(["iphone", "android"] as const).map((p) => (
            <button key={p} type="button" className={phone === p ? "on" : ""} aria-pressed={phone === p} onClick={() => setPhone(p)}>
              {p === "iphone" ? "iPhone or iPad" : "Android"}
            </button>
          ))}
        </div>
        <Swap at={phone === "iphone" ? 0 : 1}>
          <p className="hint">Use Safari, the blue compass icon.</p>
          <p className="hint">Use Chrome.</p>
        </Swap>
      </div>
    ),
  };
}

/** A phone's screen: a flat frame the steps are drawn inside. */
function Screen({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`inst-screen ${className}`}>{children}</div>;
}

/** The page behind the browser's buttons. */
function Page() {
  return (
    <div className="inst-page">
      <Logo size={28} />
      <span>Wishy</span>
    </div>
  );
}

/** A row in a menu the browser opens. `target` is the one to tap; any other says so. */
function Row({ icon, label, target, onTap, onMiss }: { icon: IconName; label: string; target?: boolean; onTap: () => void; onMiss: () => void }) {
  return (
    <button type="button" className="inst-row" onClick={target ? onTap : onMiss}>
      <span>{label}</span>
      <Icon name={icon} size={18} />
    </button>
  );
}

// ----- iPhone and iPad -----

function ShareStep() {
  const [done, setDone] = useState(false);
  return (
    <Practice ask={<>tap the Share button in the bar at the bottom.</>} said={<>Next you'll see a list. Find "Add to Home Screen".</>} tried={done}>
      <Screen>
        <Page />
        <div className="inst-bar">
          <Icon name="chevron-left" size={22} />
          <Icon name="chevron-right" size={22} />
          <button type="button" className="inst-tool here" aria-label="Share" onClick={() => setDone(true)}>
            <Icon name="share" size={22} />
          </button>
          <Icon name="bookmark" size={22} />
          <Icon name="copy" size={22} />
        </div>
      </Screen>
    </Practice>
  );
}

function AddToHomeStep() {
  const [done, setDone] = useState(false);
  const [wrong, miss, clear] = useWrongTap();
  const row = (icon: IconName, label: string, target?: boolean) => <Row icon={icon} label={label} target={target} onMiss={miss} onTap={() => (clear(), setDone(true))} />;
  return (
    <Practice
      ask={wrong ? <>that's a different one. Tap "Add to Home Screen".</> : <>tap "Add to Home Screen".</>}
      said={<>Good. Wishy shows you what it will look like.</>}
      tried={done}
    >
      <Screen>
        <div className="inst-list">
          {row("copy", "Copy")}
          {row("bookmark", "Add to Bookmarks")}
          {row("plus-square", "Add to Home Screen", true)}
          {row("printer", "Print")}
        </div>
      </Screen>
    </Practice>
  );
}

function AddStep() {
  const [done, setDone] = useState(false);
  return (
    <Practice ask={<>tap "Add" at the top right.</>} said={<>Wishy is now on your home screen.</>} tried={done}>
      <Screen>
        <div className="inst-dialog-bar">
          <span className="off">Cancel</span>
          <b>Add to Home Screen</b>
          <button type="button" className="inst-text here" onClick={() => setDone(true)}>
            Add
          </button>
        </div>
        <Preview name="Wishy" />
      </Screen>
    </Practice>
  );
}

/** The icon and name the phone shows before it adds one. */
function Preview({ name }: { name: string }) {
  return (
    <div className="inst-preview">
      <WishyIcon />
      <div>
        <b>{name}</b>
        <span className="hint">{HOST()}</span>
      </div>
    </div>
  );
}

/** Wishy's icon, as the phone draws it. */
const WishyIcon = () => (
  <span className="inst-icon" aria-hidden="true">
    <Logo size={30} />
  </span>
);

const IPHONE: Step[] = [
  {
    title: "Tap the Share button",
    text: (
      <p>
        In Safari, tap <b>"Share"</b>. It's a square with an arrow pointing up, in the bar at the bottom of the screen. On an iPad it's at the top right.
      </p>
    ),
    pic: <ShareStep />,
  },
  {
    title: "Tap Add to Home Screen",
    text: (
      <p>
        Tap <b>"Add to Home Screen"</b>. If you don't see it, swipe up on the list to find it.
      </p>
    ),
    pic: <AddToHomeStep />,
  },
  {
    title: "Tap Add",
    text: (
      <p>
        Check that the name says Wishy, then tap <b>"Add"</b> at the top right.
      </p>
    ),
    pic: <AddStep />,
  },
];

// ----- Android -----

function MenuStep() {
  const [done, setDone] = useState(false);
  return (
    <Practice ask={<>tap the menu button, the three dots at the top right.</>} said={<>Next you'll see a list. Find "Install app".</>} tried={done}>
      <Screen>
        <div className="inst-address">
          <Icon name="lock" size={16} />
          <span>{HOST()}</span>
          <button type="button" className="inst-tool here" aria-label="Menu" onClick={() => setDone(true)}>
            <Icon name="more-vertical" size={22} />
          </button>
        </div>
        <Page />
      </Screen>
    </Practice>
  );
}

function InstallAppStep() {
  const [done, setDone] = useState(false);
  const [wrong, miss, clear] = useWrongTap();
  const row = (icon: IconName, label: string, target?: boolean) => <Row icon={icon} label={label} target={target} onMiss={miss} onTap={() => (clear(), setDone(true))} />;
  return (
    <Practice
      ask={wrong ? <>that's a different one. Tap "Install app".</> : <>tap "Install app".</>}
      said={<>Good. Your phone asks you to confirm.</>}
      tried={done}
    >
      <Screen>
        <div className="inst-list">
          {row("plus-square", "New tab")}
          {row("clock", "History")}
          {row("phone", "Install app", true)}
          {row("settings", "Settings")}
        </div>
      </Screen>
    </Practice>
  );
}

function InstallStep() {
  const [done, setDone] = useState(false);
  return (
    <Practice ask={<>tap "Install".</>} said={<>Wishy is now on your home screen.</>} tried={done}>
      <Screen>
        <div className="inst-dialog">
          <b>Install app?</b>
          <Preview name="Wishy" />
          <div className="inst-buttons">
            <span className="off">Cancel</span>
            <button type="button" className="inst-text here" onClick={() => setDone(true)}>
              Install
            </button>
          </div>
        </div>
      </Screen>
    </Practice>
  );
}

const ANDROID: Step[] = [
  {
    title: "Tap the menu",
    text: (
      <p>
        In Chrome, tap the <b>menu</b> button. It's three dots, at the top right of the screen.
      </p>
    ),
    pic: <MenuStep />,
  },
  {
    title: "Tap Install app",
    text: (
      <p>
        Tap <b>"Install app"</b>. On some phones it says <b>"Add to Home screen"</b> instead. Tap that one.
      </p>
    ),
    pic: <InstallAppStep />,
  },
  {
    title: "Tap Install",
    text: (
      <p>
        Your phone asks to confirm. Tap <b>"Install"</b>.
      </p>
    ),
    pic: <InstallStep />,
  },
];

// ----- The last step, the same on both -----

const OTHER_APPS: { icon: IconName; label: string }[] = [
  { icon: "message", label: "Messages" },
  { icon: "clock", label: "Clock" },
  { icon: "book", label: "Notes" },
  { icon: "music", label: "Music" },
  { icon: "mountain", label: "Photos" },
  { icon: "coffee", label: "Recipes" },
  { icon: "sun", label: "Weather" },
];

function HomeScreenStep() {
  const [done, setDone] = useState(false);
  return (
    <Practice ask={<>tap the Wishy icon.</>} said={<>Wishy opens by itself, with no website address at the top.</>} tried={done}>
      <Screen className="home">
        <div className="inst-apps">
          {OTHER_APPS.map((a) => (
            <span key={a.label} className="inst-app">
              <span className="inst-icon off">
                <Icon name={a.icon} size={26} />
              </span>
              {a.label}
            </span>
          ))}
          <button type="button" className="inst-app here" onClick={() => setDone(true)}>
            <WishyIcon />
            Wishy
          </button>
        </div>
      </Screen>
    </Practice>
  );
}

function homeScreen(phone: Phone): Step {
  return {
    title: "Open Wishy from your home screen",
    text: (
      <>
        <p>
          Wishy is now with your other apps. If you don't see it, {phone === "iphone" ? "swipe left to the last page" : "swipe left to the next page"}.
        </p>
        <p>The first time you open it from there, Wishy may ask you to sign in again. That's normal.</p>
      </>
    ),
    pic: <HomeScreenStep />,
  };
}

