import { useState } from "react";
import type { ListView, ReceivedGift } from "../../../shared/types.ts";
import { daysUntil, forText } from "../occasionDates.ts";
import { Avatar, Bow, Icon, PickRow, Sheet, confetti, joinNames, useMe } from "../ui.tsx";

// What the owner has been given, once each gift's day has come: a box to open for each new one, then a box
// to check once they've said thank you. Only the owner is ever sent these.

type Run = (m: string, p: string, b?: unknown, done?: string) => Promise<boolean>;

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

/** The row on your own list that opens what you've been given. */
export function GiftsGot({ view, run }: { view: ListView; run: Run }) {
  const [showing, setShowing] = useState(false);
  const [open, setOpen] = useOpened(view.id);
  const gifts = view.received ?? [];
  if (!gifts.length) return null;
  const wrapped = gifts.filter((g) => stillWrapped(g, open)).length;
  return (
    <>
      <div className={wrapped ? "group featured" : "group"}>
        <button className="listcard" onClick={() => setShowing(true)}>
          <span className="iconchip" aria-hidden="true">
            <Icon name="gift" size={22} />
          </span>
          <span className="meta">
            <span className="rowtitle">Gifts you got</span>
            <span className="sub">{wrapped ? `${wrapped} to open` : gifts.length === 1 ? "1 gift" : `${gifts.length} gifts`}</span>
          </span>
          <Icon name="chevron-right" className="chev" size={18} />
        </button>
      </div>
      {showing && <GiftsSheet gifts={gifts} open={open} onOpened={setOpen} run={run} onClose={() => setShowing(false)} />}
    </>
  );
}

function GiftsSheet({ gifts, open, onOpened, run, onClose }: { gifts: ReceivedGift[]; open: Set<string>; onOpened: (s: Set<string>) => void; run: Run; onClose: () => void }) {
  const me = useMe();
  const [opening, setOpening] = useState<string | null>(null);
  const boxes = gifts.filter((g) => stillWrapped(g, open));
  const shown = gifts.filter((g) => !stillWrapped(g, open));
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
      still ? 0 : 550,
    );
  };
  const done = gifts.filter((g) => g.thanked).length;
  return (
    <Sheet title="Gifts you got" onClose={onClose} closeLabel="Close">
      {boxes.length > 1 && (
        <button
          className="btn start"
          onClick={() => {
            confetti(innerWidth / 2, innerHeight / 3);
            onOpened(new Set([...open, ...boxes.map((g) => g.claimId)]));
          }}
        >
          Open them all
        </button>
      )}
      {boxes.length > 0 && (
        <div className="boxes">
          {boxes.map((g, n) => (
            <button key={g.claimId} className={`unwrap lid${opening === g.claimId ? " opening" : ""}`} onClick={(e) => unwrap(g.claimId, e)} aria-label={`Open gift ${n + 1} of ${boxes.length}`}>
              <Bow />
              <span className="lidlabel">Open</span>
            </button>
          ))}
        </div>
      )}
      {shown.length > 0 && (
        <>
          <p className="hint">{done === gifts.length ? "You've thanked everyone. Only you see this." : "Check each gift once you've said thank you. Only you see this."}</p>
          <div className="group picker" role="group" aria-label="Gifts you got">
            {shown.map((g) => (
              <PickRow
                key={g.claimId}
                lead={<Avatar person={g.givers[0] ?? { id: "", name: "?" }} size={28} />}
                name={g.title}
                note={
                  <>
                    From {joinNames(g.givers, me.id)}
                    <br />
                    {[forText(g), g.revealOn.slice(0, 4)].filter(Boolean).join(" ")}
                  </>
                }
                checked={g.thanked}
                onChange={(on) => run("PUT", `/api/claims/${g.claimId}/thanked`, { thanked: on })}
              />
            ))}
          </div>
        </>
      )}
    </Sheet>
  );
}
