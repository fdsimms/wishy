import { useState } from "react";
import { STAGES, type ShoppingGift, type Stage } from "../../shared/types.ts";
import { confetti, stepBody, stepOf, type GiftStep } from "./ui.tsx";

// Moving a gift you're getting along: the button for its next step, going back one, and what each says.

/** Makes a change to a gift and answers true once it's saved (it shows its own error otherwise). */
export type GiftRun = (method: string, path: string, body?: unknown, done?: string) => Promise<boolean>;

/** What the button for the next step says. */
export const NEXT_LABEL: Record<Stage, string> = { ordered: "I bought it", bought: "I bought it", making: "I've started it", arrived: "It arrived", made: "It's made", wrapped: "It's wrapped" };

const DONE: Record<Stage, string> = { ordered: "Marked as bought.", bought: "Marked as bought.", making: "Marked as started.", arrived: "Marked as arrived.", made: "Marked as made.", wrapped: "Marked as wrapped." };

/** Where the gift is, as a sentence to its giver, at the top of what's opened. */
export const STEP_SAYS: Record<GiftStep, string> = { none: "You're getting this", ordered: "You bought it", bought: "You bought it", making: "You're making it", arrived: "It arrived", made: "You made it", wrapped: "It's wrapped" };

/** The same as a short fact, on its row. */
export const stepFact = (g: Pick<ShoppingGift, "status" | "stage" | "how">) => {
  const says: Record<GiftStep, string> = { none: g.how === "made" ? "Not started yet" : "Not bought yet", ordered: "Ordered", bought: "Bought", making: "Making it", arrived: "Arrived", made: "Made", wrapped: "Wrapped" };
  return says[stepOf(g.status, g.stage, g.how)];
};

/** The step after where a gift is now, or null once it's wrapped. */
export function nextStep(g: Pick<ShoppingGift, "status" | "stage" | "how">): Stage | null {
  const steps = STAGES[g.how];
  const now = stepOf(g.status, g.stage, g.how);
  return now === "none" ? steps[0] : (steps[steps.indexOf(now) + 1] ?? null);
}

/**
 * The next step, and moving to any of them. Wrapping the last gift for someone (`lastWrapped` says so in words) gets
 * confetti; any other gets only its ribbon tied, in the opened gift's picture (`fresh`).
 */
export function useGiftSteps(g: ShoppingGift | undefined, run: GiftRun, lastWrapped?: string) {
  const [fresh, setFresh] = useState(false);
  const next = g ? nextStep(g) : null;
  const to = async (step: GiftStep) => {
    if (!g) return false;
    const last = step === "wrapped" && !!lastWrapped;
    const ok = await run("PATCH", `/api/claims/${g.claimId}`, stepBody(step), last ? lastWrapped : step === "none" ? "Marked as not bought yet." : DONE[step]);
    if (ok) setFresh(step === "wrapped");
    if (ok && last) confetti(innerWidth / 2, innerHeight / 3);
    return ok;
  };
  const back = () => {
    if (!g) return;
    const steps = STAGES[g.how];
    return to(steps[steps.indexOf(stepOf(g.status, g.stage, g.how) as Stage) - 1] ?? "none");
  };
  return { next, to, back, fresh };
}
