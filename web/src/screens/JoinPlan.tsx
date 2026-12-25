import { useEffect, useState } from "react";
import { PLAN_MAX, type JoinAnswer, type PlanInvite } from "../../../shared/plans.ts";
import { planWhen } from "../../../shared/planWhen.ts";
import { api, errorText } from "../api.ts";
import { NameTag } from "../papers.tsx";
import { PaperStrips } from "../PlanParts.tsx";
import { saysStillNeeded } from "../planText.ts";
import { Skeleton, SkeletonLine, SlowNote, filledIn, useTitle } from "../ui.tsx";
import { SignIn } from "./SignIn.tsx";

/** Goes to the plan without leaving the invite behind the Back button. */
const openPlan = (id: string) => location.replace(`#/plan/${id}`);

/**
 * What a plan's link opens. Someone with an account joins with one tap; anyone else types their name and nothing more.
 * `name` is who's signed in, if anyone is.
 */
export function JoinPlan({ link, name: signedInAs, onSignedIn }: { link: string; name?: string; onSignedIn: () => void }) {
  const [invite, setInvite] = useState<PlanInvite | null>(null);
  const [name, setName] = useState("");
  const [asking, setAsking] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  useTitle(invite?.title ?? "You're invited");

  const load = () => {
    setError("");
    api<PlanInvite>("GET", `/api/plan-links/${link}`).then(
      (i) => (i.joined ? openPlan(i.id) : setInvite(i)),
      (e) => setError(errorText(e)),
    );
  };
  useEffect(load, [link, signedInAs]);

  /** `same`: their answer to whether they're the person of that name who's on it already. */
  const join = async (same?: boolean) => {
    setBusy(true);
    setError("");
    try {
      const answer = await api<JoinAnswer>("POST", `/api/plan-links/${link}/join`, { name, same });
      if ("id" in answer) return openPlan(answer.id);
      if (answer.canBe) setAsking(answer.sameName);
      else setError(`${answer.sameName} is already on this plan and uses Wishy. If that's you, sign in below. If not, add something to your name, e.g. ${answer.sameName} B.`);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!signedInAs && !filledIn(name, "join-name", "Type your name so people know it's you.", setError)) return;
    void join();
  };

  if (signingIn && !signedInAs) return <SignIn onSignedIn={onSignedIn} />;
  if (!invite)
    return error ? (
      <div className="center">
        <p className="error">{error}</p>
        <button className="btn" onClick={load}>
          Try again
        </button>
      </div>
    ) : (
      <div className="welcome" role="status" aria-label="Opening your invitation">
        <div className="welcomehead skeleton" />
        <SkeletonLine h={36} w="70%" />
        <Skeleton h={50} />
        <SlowNote onRetry={load} />
      </div>
    );
  return (
    <form className="welcome" onSubmit={submit}>
      <div className="welcomehead">
        <PaperStrips people={invite.papers} />
        <NameTag size="lg" sub={planWhen(invite) || undefined}>
          {invite.title}
        </NameTag>
      </div>
      <div className="stack">
        <h1>{invite.organizer} invited you</h1>
        <p className="lede joinfacts">
          {invite.place && <span>Where: {invite.place}</span>}
          <span>{invite.over ? "This plan is over." : invite.coming === 1 ? "You're the first one here." : `${invite.coming} people are coming.`}</span>
          {!invite.over && invite.stillNeeded > 0 && <span>{saysStillNeeded(invite.stillNeeded)}.</span>}
        </p>
      </div>
      {!signedInAs && (
        <div className="field">
          <label htmlFor="join-name">What's your name?</label>
          <input
            id="join-name"
            autoComplete="given-name"
            maxLength={PLAN_MAX.name}
            placeholder="e.g. Jo"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setAsking("");
            }}
          />
          <span className="hint">You don't need an account.</span>
        </div>
      )}
      {asking ? (
        <div className="inline-confirm" role="status">
          <p>Someone named {asking} is already on this plan. Is that you?</p>
          <div className="actions">
            <button type="button" className="btn primary small" disabled={busy} onClick={() => join(true)}>
              Yes, that's me
            </button>
            <button
              type="button"
              className="btn small"
              disabled={busy}
              onClick={() => {
                if (signedInAs) return void join(false);
                setAsking("");
                setError(`Add something to your name so people can tell you apart, e.g. ${asking} B.`);
                document.getElementById("join-name")?.focus();
              }}
            >
              No, that's someone else
            </button>
          </div>
        </div>
      ) : (
        <button className="btn primary full" disabled={busy}>
          {invite.over ? "See the plan" : "I'm coming"}
        </button>
      )}
      {error && <p className="error">{error}</p>}
      {signedInAs ? (
        <p className="hint">You'll be on it as {signedInAs}.</p>
      ) : (
        <button type="button" className="btn ghost start" onClick={() => setSigningIn(true)}>
          I already use Wishy. Sign in
        </button>
      )}
      <p className="hint">Anyone with this link can see this plan. It doesn't show anyone's wishlist.</p>
    </form>
  );
}
