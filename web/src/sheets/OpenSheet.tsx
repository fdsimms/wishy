import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Inside } from "../../../shared/openings.ts";
import type { ReceivedGift } from "../../../shared/types.ts";
import { api, errorText } from "../api.ts";
import { daysUntil } from "../occasionDates.ts";
import { GiftPic, paperColors } from "../papers.tsx";
import { ScratchCode } from "../ScratchCode.tsx";
import { TearPaper, wantsStill, type TearHandle } from "../TearPaper.tsx";
import { Sheet, Words, joinNames, useMe } from "../ui.tsx";

// A gift card's code, a link or a note that someone wrapped for you to open here (server/src/openings.ts).

const GONE = "someone who isn't on Wishy anymore";
export const giversOf = (g: ReceivedGift, meId: string) => joinNames(g.givers, meId) || GONE;
/** Whose paper it's in: whoever gave it, or your own once they've gone. */
const paperOf = (g: ReceivedGift, me: ReturnType<typeof useMe>) => g.givers[0] ?? me;

/** What the page says as they open it, while it's still about that day. */
function greeting(g: ReceivedGift, name: string) {
  const near = daysUntil(g.revealOn) >= -14;
  if (near && g.forName === "Christmas") return `Merry Christmas, ${name}!`;
  if (near && g.forName === "Birthday") return `Happy birthday, ${name}!`;
  return `For you, ${name}`;
}

/**
 * Opening it: their paper round a card, torn off with a finger or by the button, then a gift card's code under foil.
 * What's inside is asked for as the paper starts to come off, and only then has it been opened. From then on it's with
 * their gift cards and vouchers (screens/Cards.tsx), which is where they come back to it.
 */
export function OpenSheet({ gift: g, onClose }: { gift: ReceivedGift; onClose: () => void }) {
  const me = useMe();
  const from = giversOf(g, me.id);
  const paper = useRef<TearHandle>(null);
  const asking = useRef<Promise<boolean> | null>(null);
  const [inside, setInside] = useState<Inside | null>(null);
  const [wrapped, setWrapped] = useState(true);
  const [codeShown, setCodeShown] = useState(false);
  const [copied, setCopied] = useState("");
  const [error, setError] = useState("");

  /** Asks for what's inside, once. Answers whether it came. */
  const ask = () =>
    (asking.current ??= api<{ inside: Inside }>("POST", `/api/claims/${g.claimId}/open`).then(
      (r) => {
        setInside(r.inside);
        return true;
      },
      (e) => {
        asking.current = null;
        setError(errorText(e));
        // It isn't opened, so it goes back in its paper to try again.
        setWrapped(true);
        paper.current?.mend();
        return false;
      },
    ));
  const start = async () => {
    setError("");
    if (await ask()) paper.current?.rip();
  };

  const open = !wrapped && !!inside;
  // The button that opened it turns into a link, so whoever pressed it with a keyboard is put on the link.
  const link = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    if (open && document.activeElement === document.body) link.current?.focus({ preventScroll: true });
  }, [open]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(inside!.code);
      setCopied("Copied");
    } catch {
      setCopied("Press and hold the code to copy it");
    }
    setTimeout(() => setCopied(""), 2500);
  };
  const button = !open ? (
    <button className="btn primary" onClick={start}>
      {error ? "Try again" : "Open it"}
    </button>
  ) : inside.kind === "card" ? (
    <button className="btn primary" onClick={codeShown ? copy : () => setCodeShown(true)}>
      {codeShown ? copied || "Copy the code" : "Show the code"}
    </button>
  ) : inside.kind === "link" ? (
    <a ref={link} className="btn primary" href={inside.link} target="_blank" rel="noopener noreferrer">
      Open the link
    </a>
  ) : (
    <button className="btn primary" onClick={onClose}>
      Done
    </button>
  );

  return (
    <Sheet title={greeting(g, me.name)} onClose={onClose} closeLabel="Close" action={button}>
      <p className="lede">{g.givers.length ? from : "Someone"} sent you something to open.</p>
      <div className={wrapped ? "opening tinted shut" : "opening tinted"} style={paperColors(paperOf(g, me))} onClick={wrapped ? start : undefined}>
        <div className="opening-in" {...(open ? {} : { inert: "", "aria-hidden": true })}>
          {!wrapped && !inside && !error && (
            <div className="insidecard">
              <span>
                <Words n={9} />
              </span>
              <strong>
                <Words n={4} />
              </strong>
            </div>
          )}
          {inside && <InsideCard inside={inside} />}
          {inside?.kind === "card" && <ScratchCode code={inside.code} shown={codeShown} onScratched={() => setCodeShown(true)} />}
        </div>
        {wrapped && <TearPaper ref={paper} person={paperOf(g, me)} tag={{ to: `For ${me.name}`, from: g.givers.length ? `From ${from}` : "" }} onTear={ask} onOff={() => setWrapped(false)} />}
      </div>
      <p className="sr-only" role="status">
        {open ? "It's open." : ""}
      </p>
      {error && <p className="error">{error}</p>}
      {wrapped ? (
        !wantsStill() && <p className="hint tearhint">Or tear the paper with your finger.</p>
      ) : (
        open && (
          <p className="hint">
            {g.givers.length > 0 && `${from} can see that you opened it. `}It's under "Gift cards and vouchers" on Home whenever you want to use it.
          </p>
        )
      )}
    </Sheet>
  );
}

/** The card inside: the store and its amount, or what the link or the note is, then a few words from whoever sent it. */
function InsideCard({ inside: i }: { inside: Inside }) {
  const words = i.kind !== "card" || !i.amount;
  return (
    <>
      <div className="insidecard">
        <span>{i.kind === "card" ? (i.amount ? i.what : "Gift card") : i.kind === "link" ? "For you" : "A promise"}</span>
        <strong className={words ? "words" : undefined}>{words ? i.what : i.amount}</strong>
      </div>
      {i.uses && <p>You can use it {i.uses} times.</p>}
      {i.kind === "card" && i.link && (
        <a href={i.link} target="_blank" rel="noopener noreferrer">
          Go to the website to use it
        </a>
      )}
      {i.note && <p className="insidenote">{i.note}</p>}
    </>
  );
}

/** At the top of Home and of your own list, from the day itself: who sent you something, and the way to it. */
export function ToOpen({ gifts, onOpened }: { gifts: ReceivedGift[]; onOpened: () => void }) {
  const me = useMe();
  const [showing, setShowing] = useState<ReceivedGift | null>(null);
  const waiting = gifts.filter((g) => g.opening && !g.opening.opened);
  return (
    <>
      {waiting.map((g) => (
        <div key={g.claimId} className="callout toopen">
          <GiftPic person={paperOf(g, me)} wrap="wrapped" icon="gift" size={64} />
          <div className="toopen-t">
            <h2>{g.givers.length ? giversOf(g, me.id) : "Someone"} sent you something to open</h2>
            <button className="btn start" onClick={() => setShowing(g)}>
              Go to your gift
            </button>
          </div>
        </div>
      ))}
      {/* On the page itself, so it opens over everything, and stays while the page behind it changes. */}
      {showing &&
        createPortal(
          <OpenSheet
            gift={showing}
            onClose={() => {
              setShowing(null);
              onOpened();
            }}
          />,
          document.body,
        )}
    </>
  );
}
