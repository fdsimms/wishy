import type { ClaimStatus, How, Stage } from "../../shared/types.ts";
import { PaidButton, TrackingButton } from "./sheets/GiftSheets.tsx";
import { GiftProgress, confetti, stepBody } from "./ui.tsx";

/** Makes a change to a gift and answers true once it's saved (it shows its own error otherwise). */
export type GiftRun = (method: string, path: string, body?: unknown, done?: string) => Promise<boolean>;

/**
 * A gift you're giving, wherever it shows: on the wish itself on someone's list, under "Gifts not on
 * the list", and on Your shopping. Where it is (bought, ordered, wrapped and so on), how you're getting
 * it, what you paid, tracking, and letting it go. One control in every place, so a gift is moved along
 * from whichever page you're on.
 */
export function MyGift({
  claimId,
  title,
  status,
  stage,
  how,
  paidCents,
  tracking,
  splitting,
  offList,
  run,
  lastWrapped,
  extra,
}: {
  claimId: string;
  title: string;
  status: ClaimStatus;
  stage: Stage | null;
  how: How | null;
  paidCents: number | null;
  tracking: string;
  /** Someone else is giving it with you. */
  splitting: boolean;
  /** It isn't on the list: letting it go removes it. */
  offList: boolean;
  run: GiftRun;
  /** Said instead, with confetti for the whole screen, when wrapping this finishes everything for the person. */
  lastWrapped?: string;
  /** More buttons for this gift ("I'll get another", the day it's for), put before letting it go. */
  extra?: React.ReactNode;
}) {
  const way = how ?? "online";
  const path = `/api/claims/${claimId}`;
  return (
    <div className="mygift">
      <GiftProgress
        title={title}
        status={status}
        stage={stage}
        how={way}
        onHow={(next) => run("PATCH", path, { how: next }, "Saved.")}
        onPick={(step, el) => {
          const r = el.getBoundingClientRect();
          const last = step === "wrapped" && !!lastWrapped;
          const bought = status === "getting" && step !== "none";
          const done = last ? lastWrapped : bought ? (way === "made" ? "Marked as started." : "Marked as bought.") : step === "none" ? (way === "made" ? "Moved back to not started." : "Moved back to not bought.") : undefined;
          run("PATCH", path, stepBody(step), done).then((ok) => {
            if (ok && last) confetti(innerWidth / 2, innerHeight / 3);
            else if (ok && bought) confetti(r.left + r.width / 2, r.top + r.height / 2);
          });
        }}
      />
      <div className="gift-actions">
        {status === "bought" && way === "online" && (stage === "ordered" || tracking) && <TrackingButton title={title} tracking={tracking} splitting={splitting} save={(t) => run("PATCH", path, { tracking: t }, "Saved.")} />}
        {status === "bought" && <PaidButton title={title} paidCents={paidCents} splitting={splitting} save={(cents) => run("PATCH", path, { paidCents: cents }, "Saved.")} />}
        {extra}
        <button className={`btn ghost small${offList && !splitting ? " danger" : ""}`} onClick={() => run("POST", `${path}/leave`, undefined, offList && !splitting ? "Removed" : "It's available again.")}>
          {splitting ? "Stop splitting it" : offList ? "Remove" : "I'm not getting it"}
        </button>
      </div>
    </div>
  );
}
