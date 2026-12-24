import { useState } from "react";
import { wrappingOf } from "../../../shared/papers.ts";
import type { ListView, Person, ReceivedGift } from "../../../shared/types.ts";
import type { GiftRun } from "../giftSteps.ts";
import { daysUntil, forText } from "../occasionDates.ts";
import { GiftPic, WrappedFill, paperColors } from "../papers.tsx";
import { pictureUrl } from "../pictureUrl.ts";
import { Icon, PickRow, Sheet, confetti, joinNames, useMe } from "../ui.tsx";
import { WishIcon, iconFor } from "../wishIcon.tsx";

// What the owner has been given, once each gift's day has come: a box to open for each new one, then a box
// to check once they've said thank you. Only the owner is ever sent these.

/** A gift is a box to open for this long after its day, then it's simply listed. */
const WRAPPED_DAYS = 30;

const KEY = (listId: string) => `wishy-unwrapped-${listId}`;

/** Which gifts have been opened, remembered on this device only, as a convenience. */
function useOpened(listId: string) {
  const [open, setOpen] = useState<Set<string>>(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem(KEY(listId)) ?? "[]") as string[]);
    } catch {
      return new Set();
    }
  });
  const save = (next: Set<string>) => {
    setOpen(next);
    try {
      localStorage.setItem(KEY(listId), JSON.stringify([...next]));
    } catch {
      // Private browsing: the boxes just close again next time.
    }
  };
  return [open, save] as const;
}

const stillWrapped = (g: ReceivedGift, open: Set<string>) => !g.thanked && !open.has(g.claimId) && daysUntil(g.revealOn) >= -WRAPPED_DAYS;

/** At the top of your own list once gifts have come: open them, or see what you got. */
export function GiftsGot({ view, person, run }: { view: ListView; person: Person; run: GiftRun }) {
  const [showing, setShowing] = useState(false);
  const [open, setOpen] = useOpened(view.id);
  const gifts = view.received ?? [];
  if (!gifts.length) return null;
  const wrapped = gifts.filter((g) => stillWrapped(g, open)).length;
  return (
    <>
      {wrapped > 0 ? (
        <div className="callout">
          <h2>{wrapped === 1 ? "You have a gift to open" : `You have ${wrapped} gifts to open`}</h2>
          <p>See what you got, and who it's from.</p>
          <button className="btn start" onClick={() => setShowing(true)}>
            Open your gifts
          </button>
        </div>
      ) : (
        <button className="linkrow giftsgot" onClick={() => setShowing(true)}>
          <span className="linkrow-t">Gifts you got</span>
          <Icon name="chevron-right" className="chev" />
        </button>
      )}
      {showing && <GiftsSheet gifts={gifts} person={person} open={open} onOpened={setOpen} run={run} onClose={() => setShowing(false)} />}
    </>
  );
}

const picture = (g: ReceivedGift) => (g.image ? <img src={pictureUrl(g.image)} alt="" referrerPolicy="no-referrer" onError={(e) => e.currentTarget.remove()} /> : <WishIcon name={iconFor(g.title, g.category)} />);

/** The gifts still to open, each in its giver's paper, then the ones opened before, to check off once you've said thank you. */
function GiftsSheet({ gifts, person, open, onOpened, run, onClose }: { gifts: ReceivedGift[]; person: Person; open: Set<string>; onOpened: (s: Set<string>) => void; run: GiftRun; onClose: () => void }) {
  const me = useMe();
  /** The ones that were still wrapped when this opened: they stay where they are as each is opened. */
  const [boxes] = useState(() => gifts.filter((g) => stillWrapped(g, open)).map((g) => g.claimId));
  const [opening, setOpening] = useState<string | null>(null);
  const unwrap = (id: string, e: React.MouseEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    confetti(r.left + r.width / 2, r.top + r.height / 2);
    setOpening(id);
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setTimeout(
      () => {
        setOpening(null);
        onOpened(new Set([...open, id]));
      },
      still ? 0 : 430,
    );
  };
  const toOpen = gifts.filter((g) => boxes.includes(g.claimId) && stillWrapped(g, open));
  const before = gifts.filter((g) => !stillWrapped(g, open));
  const from = (g: ReceivedGift) => `From ${joinNames(g.givers, me.id)}`;
  return (
    <Sheet title={toOpen.length ? "Open your gifts" : "Gifts you got"} onClose={onClose} closeLabel="Close">
      {boxes.length > 0 && (
        <>
          <p className="lede">{toOpen.length ? "Tap one to see what's inside." : "That's everything."}</p>
          <div className="boxes">
            {gifts
              .filter((g) => boxes.includes(g.claimId))
              .map((g) => {
                const giver = g.givers[0] ?? person;
                const { paper, ribbon } = wrappingOf(giver);
                const opened = !toOpen.includes(g);
                const inside = (
                  <span className="inside">
                    {picture(g)}
                    <span className="what">{g.title}</span>
                    <span>{from(g)}</span>
                  </span>
                );
                return opened ? (
                  <div key={g.claimId} className="openbox" style={paperColors(giver)}>
                    {inside}
                  </div>
                ) : (
                  <button key={g.claimId} className={opening === g.claimId ? "openbox opening" : "openbox"} style={paperColors(giver)} onClick={(e) => unwrap(g.claimId, e)} aria-label={`Open the gift from ${joinNames(g.givers, me.id)}`}>
                    {opening === g.claimId && inside}
                    <WrappedFill paper={paper} ribbon={ribbon} y={42} />
                    <span className="fromlabel">{from(g)}</span>
                  </button>
                );
              })}
          </div>
          {toOpen.length > 1 && (
            <button
              className="btn start"
              onClick={() => {
                confetti(innerWidth / 2, innerHeight / 3);
                onOpened(new Set([...open, ...toOpen.map((g) => g.claimId)]));
              }}
            >
              Open them all
            </button>
          )}
        </>
      )}
      {before.length > 0 && (
        <div>
          {boxes.length > 0 && <h2>Say thank you</h2>}
          <p className="lede">{before.every((g) => g.thanked) ? "You've thanked everyone. Only you see this." : "Check each one once you've thanked them. Only you see this."}</p>
          <div className="group first" role="group" aria-label="Gifts you got">
            {before.map((g) => (
              <PickRow
                key={g.claimId}
                lead={<GiftPic person={person} wrap="open" icon={iconFor(g.title, g.category)} image={g.image} />}
                name={g.title}
                note={
                  <>
                    {from(g)}
                    <br />
                    {[forText(g), g.revealOn.slice(0, 4)].filter(Boolean).join(" ")}
                  </>
                }
                checked={g.thanked}
                onChange={(on) => run("PUT", `/api/claims/${g.claimId}/thanked`, { thanked: on })}
              />
            ))}
          </div>
        </div>
      )}
    </Sheet>
  );
}
