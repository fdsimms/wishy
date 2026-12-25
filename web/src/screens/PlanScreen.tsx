import { useEffect, useState } from "react";
import type { PlanAsk, PlanBringing, PlanNeed, PlanOwn, PlanPerson, PlanView } from "../../../shared/plans.ts";
import { api, ApiError, errorText, useLastAnswer } from "../api.ts";
import { MoreMenu, type MoreItem } from "../MoreMenu.tsx";
import { Avatar, NameTag } from "../papers.tsx";
import { PlanAnswers, PlanWhere } from "../PlanAnswers.tsx";
import { Choices, CountHead, PaperStrips, PlanPic, type RunPlan } from "../PlanParts.tsx";
import { planIconFor } from "../planIcon.tsx";
import { and, nameOf, saysAsked, saysBringing, saysCount, saysNeeded, stillNeeded, waitingFor } from "../planText.ts";
import { planWhen } from "../../../shared/planWhen.ts";
import { go } from "../route.ts";
import { AddNeedSheet, OwnSheet } from "../sheets/PlanAddSheets.tsx";
import { AskedSheet, PlanAskSheet, askedFor, canAsk } from "../sheets/PlanAskSheets.tsx";
import { PlanInviteSheet } from "../sheets/PlanInviteSheet.tsx";
import { AddPersonSheet, BringSheet, BringingSheet, CantComeSheet, EditPlanSheet, NeedSheet, PersonSheet, SharePlanSheet } from "../sheets/PlanSheets.tsx";
import { PlanSkeleton } from "../skeletons.tsx";
import { Icon, Nothing, SlowNote, useTitle, useToast } from "../ui.tsx";
import { WishRow } from "../WishRow.tsx";
import { SignIn } from "./SignIn.tsx";

type Open =
  | { kind: "need"; need: PlanNeed }
  | { kind: "bring"; need?: PlanNeed; ask?: PlanAsk }
  | { kind: "bringing"; bringing: PlanBringing }
  | { kind: "ask"; need?: PlanNeed }
  | { kind: "asked"; ask: PlanAsk }
  | { kind: "addneed" | "own" | "add" | "edit" | "cant" | "share" | "invite" }
  | { kind: "person"; person: PlanPerson };

/** Loads a plan and keeps it fresh: other people change it, so it's read again whenever you come back to the page. */
export function usePlan(id: string) {
  const [view, setView] = useLastAnswer<PlanView>(`/api/plans/${id}`);
  const [error, setError] = useState<{ message: string; out: boolean } | null>(null);
  const load = () => {
    setError(null);
    api<PlanView>("GET", `/api/plans/${id}`).then(setView, (e) => setError({ message: errorText(e), out: e instanceof ApiError && (e.status === 401 || e.status === 404) }));
  };
  useEffect(() => {
    load();
    const back = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [id]);
  return { view, setView, error, load };
}

/** A plan that couldn't be shown: not on it (with a way to sign in, for someone who's signed out), or no connection. */
export function PlanMissing({ error, load, signedIn, onSignedIn }: { error: { message: string; out: boolean } | null; load: () => void; signedIn: boolean; onSignedIn: () => void }) {
  const [signingIn, setSigningIn] = useState(false);
  if (signingIn) return <SignIn onSignedIn={onSignedIn} />;
  if (!error)
    return (
      <>
        <PlanSkeleton />
        <SlowNote onRetry={load} />
      </>
    );
  return (
    <div className="center">
      <p className="error">{error.message}</p>
      {!error.out ? (
        <button className="btn" onClick={load}>
          Try again
        </button>
      ) : signedIn ? (
        <a className="btn" href="#/plans">
          See your plans
        </a>
      ) : (
        <>
          <p>If you use Wishy, sign in to see it.</p>
          <button className="btn" onClick={() => setSigningIn(true)}>
            Sign in
          </button>
        </>
      )}
    </div>
  );
}

/**
 * One plan: what everyone's bringing, and who's coming. It's the same page for someone with an account and someone
 * here with only the link (`view.guest`), so it never asks who's signed in: `view.me` is your place on it.
 */
export function PlanScreen({ id, signedIn, onSignedIn }: { id: string; signedIn: boolean; onSignedIn: () => void }) {
  const { view, setView, error, load } = usePlan(id);
  const toast = useToast();
  const [tab, setTab] = useState<"bring" | "who">("bring");
  const [open, setOpen] = useState<Open | null>(null);
  useTitle(view?.title ?? "Plan");
  if (!view || error?.out) return <PlanMissing error={error} load={load} signedIn={signedIn} onSignedIn={onSignedIn} />;

  const run: RunPlan = async (method, path, body, said) => {
    try {
      setView(await api<PlanView>(method, `/api/plans/${id}${path}`, body));
      if (said) toast(said);
      return true;
    } catch (e) {
      toast(errorText(e));
      // Most likely someone else got there first, so show how it is now.
      load();
      return false;
    }
  };
  const close = () => setOpen(null);
  const sheet = { view, onSaved: setView, onClose: close };
  const coming = view.people.filter((p) => !p.coming);
  const me = view.people.find((p) => p.id === view.me)!;
  /** Someone who can't come takes it off their own plans, too. */
  const takeOff = () =>
    api("DELETE", `/api/plans/${id}/people/${view.me}`).then(
      () => {
        toast(`${view.title} is off your plans`);
        go("plans");
      },
      (e) => toast(errorText(e)),
    );

  // Nobody to share it with until there's something on it to pick from.
  const alone = view.organizer && view.people.length === 1 && view.needs.length > 0 && !view.over;
  // Everyone with an account looks after the list together.
  const editable = !view.guest && !view.over && me.coming !== "no" && view.needs.length + view.own.length > 0;
  const more: MoreItem[] = [
    ...(editable ? [{ label: "Edit the list", icon: "checklist" as const, href: `#/plan/${id}/edit` }] : []),
    ...(view.organizer ? [{ label: "Change the name, date or place", icon: "pencil" as const, onClick: () => setOpen({ kind: "edit" }) }] : []),
    { label: "Notes for next time", icon: "lightbulb", href: `#/plan/${id}/after` },
    ...(view.guest ? [] : [{ label: "Start another one like it", icon: "copy" as const, href: `#/plans/new/${id}` }]),
    ...(view.organizer || view.over || me.coming ? [] : [{ label: "I can't come", icon: "log-out" as const, onClick: () => setOpen({ kind: "cant" }) }]),
  ];
  const tabs = [
    { id: "bring" as const, label: "What to bring" },
    { id: "who" as const, label: `${view.over ? "Who came" : "Who's coming"} (${coming.length})` },
  ];
  return (
    <div className="planpage">
      <header className="paperhead planhead">
        <div className="paperhead-in">
          <PaperStrips people={coming} />
        </div>
        <div className="planbar">
          {!view.guest && (
            <a className="roundbtn" href="#/plans" aria-label="Back to Plans">
              <Icon name="chevron-left" size={24} weight={2.2} />
            </a>
          )}
          {!view.over && (
            <button className="btn small" onClick={() => setOpen({ kind: "share" })}>
              <Icon name="share" size={18} weight={2} />
              Share
            </button>
          )}
          <MoreMenu label="More" items={more} />
        </div>
        <NameTag size="lg" sub={planWhen(view) || undefined}>
          <h1>{view.title}</h1>
        </NameTag>
      </header>
      <div className="listtabs" role="tablist" aria-label="This plan">
        {tabs.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? "on" : ""} data-label={t.label} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>
      {error && <p className="error">{error.message}</p>}
      <div className="planbody">
        <PlanAnswers view={view} run={run} onBring={(ask) => setOpen({ kind: "bring", need: view.needs.find((n) => n.id === ask.needId), ask })} onOff={takeOff} />
        {tab === "bring" ? <BringTab view={view} run={run} alone={alone} onOpen={setOpen} /> : <WhoTab view={view} onOpen={setOpen} />}
      </div>

      {open?.kind === "need" && <NeedSheet {...sheet} need={open.need} onAsk={canAsk(view) ? () => setOpen({ kind: "ask", need: open.need }) : undefined} />}
      {open?.kind === "addneed" && <AddNeedSheet {...sheet} />}
      {open?.kind === "bring" && <BringSheet {...sheet} need={open.need} ask={open.ask} />}
      {open?.kind === "ask" && <PlanAskSheet {...sheet} need={open.need} />}
      {open?.kind === "asked" && <AskedSheet {...sheet} ask={open.ask} onBring={(need) => setOpen({ kind: "bring", need })} onNeed={(need) => setOpen({ kind: "need", need })} />}
      {open?.kind === "bringing" && <BringingSheet {...sheet} bringing={open.bringing} onNeed={(need) => setOpen({ kind: "need", need })} />}
      {open?.kind === "own" && <OwnSheet {...sheet} packer={view.me} />}
      {open?.kind === "add" && <AddPersonSheet {...sheet} />}
      {open?.kind === "person" && <PersonSheet {...sheet} person={open.person} />}
      {open?.kind === "share" && <SharePlanSheet {...sheet} onPeople={view.guest ? undefined : () => setOpen({ kind: "invite" })} />}
      {open?.kind === "invite" && <PlanInviteSheet {...sheet} onLink={() => setOpen({ kind: "share" })} />}
      {open?.kind === "cant" && <CantComeSheet {...sheet} />}
      {open?.kind === "edit" && (
        <EditPlanSheet
          {...sheet}
          onDeleted={() => {
            close();
            go("plans");
          }}
        />
      )}
    </div>
  );
}

/** What everyone's bringing: what's still needed first, then what's taken, extras, and what each person brings for themselves. */
function BringTab({ view, run, alone, onOpen }: { view: PlanView; run: RunPlan; alone: boolean; onOpen: (o: Open) => void }) {
  const live = !view.over;
  // Someone who can't come sees how it's going, without anything to pick, pack or answer.
  const here = live && view.people.find((p) => p.id === view.me)!.coming !== "no";
  // One black button on the page: whichever comes next.
  const next = view.over ? "after" : view.needs.length === 0 ? "need" : alone ? "invite" : "extra";
  const black = (what: typeof next) => (next === what ? "btn primary" : "btn");

  const take = (need: PlanNeed) => {
    if (need.asks || need.left > 1) onOpen({ kind: "bring", need });
    else void run("POST", "/bringing", { needId: need.id }, "Thanks! Everyone can see you're bringing it.");
  };
  const bringingRow = (b: PlanBringing) => {
    const need = view.needs.find((n) => n.id === b.needId);
    const title = nameOf(b, view.needs);
    const mine = b.by.includes(view.me);
    return (
      <WishRow
        key={b.id}
        pic={<PlanPic icon={planIconFor(b.what, need?.title)} by={b.by.map((id) => view.people.find((p) => p.id === id)!)} />}
        title={title}
        facts={[b.what && need?.title, saysBringing(b, view)]}
        onOpen={() => onOpen({ kind: "bringing", bringing: b })}
        openLabel={mine ? `Change ${title}` : undefined}
        end={
          mine &&
          live && (
            <button className="btn small ghost" aria-label={`I'm not bringing ${title}`} onClick={() => run("DELETE", `/bringing/${b.id}/people/${view.me}`, undefined, b.by.length > 1 ? "OK. You're not bringing it anymore." : need ? "OK. It's back on the list for someone else." : "OK. It's off the list.")}>
              I'm not bringing it
            </button>
          )
        }
      />
    );
  };
  /** Something someone's been asked to bring and hasn't answered. Yours is answered at the top of the page. */
  const askedRow = (a: PlanAsk) => {
    const need = view.needs.find((n) => n.id === a.needId);
    const title = saysAsked(a, view.needs);
    const mine = a.personId === view.me;
    return (
      <WishRow
        key={a.id}
        pic={<PlanPic icon={planIconFor(need?.title ?? "")} by={[]} />}
        title={title}
        facts={[mine ? "You've been asked to bring it" : `Waiting for ${view.people.find((p) => p.id === a.personId)?.name ?? "someone"} to answer`]}
        onOpen={here && !mine ? () => onOpen({ kind: "asked", ask: a }) : undefined}
        end={here && !mine && <Icon name="chevron-right" className="chev" />}
      />
    );
  };
  /** Who said they can't when the organizer asked. Only the organizer is told. */
  const saysCant = (n: PlanNeed) => {
    const names = (view.asks ?? []).filter((a) => a.no && a.needId === n.id).map((a) => view.people.find((p) => p.id === a.personId)?.name ?? "Someone");
    return live && names.length > 0 && `${and(names)} can't bring it`;
  };
  const extras = view.bringing.filter((b) => !b.needId);
  return (
    <>
      {view.over && (
        <div className="callout">
          <h3>How did it go?</h3>
          <p>Write down what you forgot, and it's on the list the next time.</p>
          <a className="btn primary start" href={`#/plan/${view.id}/after`}>
            Add notes for next time
          </a>
        </div>
      )}
      {alone && (
        <div className="callout">
          <h3>Nobody else is on this plan yet</h3>
          <p>Invite people so they can see the list and pick what they're bringing.</p>
          <button className={`${black("invite")} start`} onClick={() => onOpen({ kind: "share" })}>
            Invite people
          </button>
        </div>
      )}
      <PlanWhere view={view} />
      {view.details && <p className="plandetails">{view.details}</p>}

      <section className="plansection">
        <CountHead title={view.over ? "What we needed" : "What we need"} count={view.needs.length > 0 && live && saysCount(view)} />
        {view.needs.length === 0 && <Nothing>{live ? "Nothing is on the list yet. Add what you need, and everyone can pick what they're bringing." : "Nothing was on the list."}</Nothing>}
        {view.needs
          .filter((n) => n.left > 0)
          .map((n) => (
            <WishRow
              key={n.id}
              pic={<PlanPic icon={planIconFor(n.title)} by={[]} />}
              title={n.title}
              facts={[n.note, saysNeeded(n, view.over), saysCant(n)]}
              onOpen={n.canChange && live ? () => onOpen({ kind: "need", need: n }) : undefined}
              openLabel={`Change ${n.title} on the list`}
              end={
                here && (
                  <button className="btn small" aria-label={`I'll bring it: ${n.title}`} onClick={() => take(n)}>
                    I'll bring it
                  </button>
                )
              }
            />
          ))}
        {live && waitingFor(view).map(askedRow)}
        {view.needs.flatMap((n) => view.bringing.filter((b) => b.needId === n.id)).map(bringingRow)}
        {live &&
          (next === "need" ? (
            <button className="btn primary start" onClick={() => onOpen({ kind: "addneed" })}>
              Add something we need
            </button>
          ) : (
            <button className="linkrow add" onClick={() => onOpen({ kind: "addneed" })}>
              <Icon name="plus" size={22} weight={2.2} />
              <span className="linkrow-t">Add something we need</span>
            </button>
          ))}
        {here && !view.guest && view.needs.length > 0 && (
          <a className="linkrow add" href={`#/plan/${view.id}/edit`}>
            <Icon name="pencil" size={22} />
            <span className="linkrow-t">Edit the list</span>
          </a>
        )}
        {canAsk(view) && stillNeeded(view.needs) > 0 && (
          <button className="linkrow add" onClick={() => onOpen({ kind: "ask" })}>
            <Icon name="users" size={22} />
            <span className="linkrow-t">Ask people to bring things</span>
          </button>
        )}
        {live && view.tooMuchLastTime.length > 0 && (
          <div className="callout">
            <h3>Last time there was too much of</h3>
            <ul className="plainlist">
              {view.tooMuchLastTime.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {(here || extras.length > 0) && (
        <section className="plansection">
          <CountHead title="Extras" />
          {here && !extras.length && <p className="hint">Anything you'd like to bring that isn't on the list.</p>}
          {extras.map(bringingRow)}
          {here && (
            <button className={`${black("extra")} planextra`} onClick={() => onOpen({ kind: "bring" })}>
              I'm bringing something else
            </button>
          )}
        </section>
      )}

      {here && <Packing view={view} run={run} onAdd={() => onOpen({ kind: "own" })} />}

      {here && <Food view={view} onChange={() => onOpen({ kind: "person", person: view.people.find((p) => p.id === view.me)! })} />}
    </>
  );
}

/** Bring your own: a private list to check off for each person you pack for. */
function Packing({ view, run, onAdd }: { view: PlanView; run: RunPlan; onAdd: () => void }) {
  const packers = view.people.filter((p) => p.packs).sort((a, b) => Number(b.id === view.me) - Number(a.id === view.me));
  const [picked, setPicked] = useState(view.me);
  const packer = packers.some((p) => p.id === picked) ? picked : view.me;
  // What was just checked, shown before the server has answered, so a tap on a slow connection doesn't look ignored.
  const [tapped, setTapped] = useState<Record<string, boolean>>({});
  const list = view.own.filter((o) => !o.forId || o.forId === packer);
  const isPacked = (o: PlanOwn) => tapped[`${o.id} ${packer}`] ?? o.packed.includes(packer);
  const packed = list.filter(isPacked).length;
  const pack = async (o: PlanOwn, on: boolean) => {
    const key = `${o.id} ${packer}`;
    setTapped((t) => ({ ...t, [key]: on }));
    await run("PUT", `/own/${o.id}/packed`, { packed: on, personId: packer });
    // Tapped again meanwhile: that tap's own answer clears it.
    setTapped((t) => {
      if (t[key] !== on) return t;
      const { [key]: _, ...rest } = t;
      return rest;
    });
  };
  return (
    <section className="plansection">
      <CountHead title="Bring your own" count={list.length > 0 && `${packed} of ${list.length} packed`} />
      <p className="hint">{list.length ? "Only you see what you've checked." : "Things each person brings for themselves, e.g. a sleeping bag."}</p>
      {packers.length > 1 && list.length > 0 && <Choices label="Packing for" value={packer} options={packers.map((p) => ({ value: p.id, label: p.id === view.me ? "Me" : p.name }))} onPick={setPicked} />}
      <div className="ownlist">
        {list.map((o) => {
          const on = isPacked(o);
          return (
            <label key={o.id} className={on ? "ownrow packed" : "ownrow"}>
              <input type="checkbox" checked={on} onChange={(e) => void pack(o, e.target.checked)} />
              <span>{o.title}</span>
            </label>
          );
        })}
      </div>
      <button className="linkrow add" onClick={onAdd}>
        <Icon name="plus" size={22} weight={2.2} />
        <span className="linkrow-t">{view.own.some((o) => o.canChange) ? "Add or remove something" : "Add something"}</span>
      </button>
    </section>
  );
}

/** What people have said they can't eat, and the way to say it. */
function Food({ view, onChange }: { view: PlanView; onChange: () => void }) {
  const said = view.people.filter((p) => p.food);
  const mine = view.people.find((p) => p.id === view.me)!.food;
  return (
    <section className="callout planfood">
      <h3>Good to know about food</h3>
      {said.length ? (
        said.map((p) => (
          <p key={p.id}>
            <b>{p.id === view.me ? "You" : p.name}:</b> {p.food}
          </p>
        ))
      ) : (
        <p>Is there anything you can't eat? Say so here, and everyone can plan for it.</p>
      )}
      <button className="btn small start" onClick={onChange}>
        {mine ? "Change what you can't eat" : "Say what you can't eat"}
      </button>
    </section>
  );
}

/** Everyone on the plan and what each is bringing: who's coming, then who hasn't answered and who can't. */
function WhoTab({ view, onOpen }: { view: PlanView; onOpen: (o: Open) => void }) {
  const row = (p: PlanPerson) => {
    const me = p.id === view.me;
    const bringing = view.bringing.filter((b) => b.by.includes(p.id));
    const asked = view.over ? "" : askedFor(view, p.id);
    const can = p.yours || p.removable;
    return (
      <WishRow
        key={p.id}
        pic={<Avatar person={p} size={52} />}
        title={me ? `${p.name} (you)` : p.name}
        facts={[
          p.organizer ? "Organizing it" : p.byLink ? "Joined with the link" : p.added && p.yours && "You say what they're bringing",
          ...bringing.map((b) => <b key={b.id} className="planthing">{nameOf(b, view.needs)}</b>),
          asked,
          !bringing.length && !asked && !p.coming && !view.over && "Nothing yet",
        ]}
        onOpen={can && !view.over ? () => onOpen({ kind: "person", person: p }) : undefined}
        openLabel={me ? "Change what it says about you" : `Change ${p.name}`}
        end={can && !view.over && <Icon name="chevron-right" className="chev" />}
      />
    );
  };
  const some = (title: string, people: PlanPerson[]) =>
    people.length > 0 && (
      <div className="plansection">
        <CountHead title={title} count={people.length} />
        {people.map(row)}
      </div>
    );
  const asked = view.people.filter((p) => p.coming === "asked");
  const cant = view.people.filter((p) => p.coming === "no");
  const coming = view.people.filter((p) => !p.coming);
  return (
    <section className="plansection whotab">
      {asked.length + cant.length ? some("Coming", coming) : coming.map(row)}
      {some(view.over ? "Didn't answer" : "Haven't answered yet", asked)}
      {some(view.over ? "Couldn't come" : "Can't come", cant)}
      {!view.over && (
        <div className="plansection">
          <button className="linkrow add" onClick={() => onOpen({ kind: "add" })}>
            <Icon name="plus" size={22} weight={2.2} />
            <span className="linkrow-t">Add someone who won't use the link</span>
          </button>
          <button className="btn primary planextra" onClick={() => onOpen({ kind: "share" })}>
            Invite people
          </button>
        </div>
      )}
    </section>
  );
}
