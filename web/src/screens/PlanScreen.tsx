import { useEffect, useState } from "react";
import type { PlanBringing, PlanNeed, PlanOwn, PlanPerson, PlanView } from "../../../shared/plans.ts";
import { api, ApiError, errorText, useLastAnswer } from "../api.ts";
import { MoreMenu, type MoreItem } from "../MoreMenu.tsx";
import { Avatar, NameTag } from "../papers.tsx";
import { Choices, CountHead, PaperStrips, PlanPic, type RunPlan } from "../PlanParts.tsx";
import { planIconFor } from "../planIcon.tsx";
import { nameOf, planDates, saysBringing, saysNeeded, stillNeeded } from "../planText.ts";
import { go } from "../route.ts";
import { AddPersonSheet, BringSheet, BringingSheet, EditPlanSheet, LeavePlanSheet, NeedSheet, OwnSheet, PersonSheet, SharePlanSheet } from "../sheets/PlanSheets.tsx";
import { PlanSkeleton } from "../skeletons.tsx";
import { Icon, Nothing, SlowNote, useTitle, useToast } from "../ui.tsx";
import { WishRow } from "../WishRow.tsx";
import { SignIn } from "./SignIn.tsx";

type Open =
  | { kind: "need"; need?: PlanNeed }
  | { kind: "bring"; need?: PlanNeed }
  | { kind: "bringing"; bringing: PlanBringing }
  | { kind: "own" | "add" | "edit" | "leave" | "share" }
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
  const left = () => {
    close();
    toast("You're off the plan.");
    go(view.guest ? (view.link ? `join/${view.link}` : "") : "plans");
  };

  // Nobody to share it with until there's something on it to pick from.
  const alone = view.organizer && view.people.length === 1 && view.needs.length > 0 && !view.over;
  const more: MoreItem[] = [
    ...(view.organizer ? [{ label: "Change the name or date", icon: "pencil" as const, onClick: () => setOpen({ kind: "edit" }) }] : []),
    { label: "Notes for next time", icon: "lightbulb", href: `#/plan/${id}/after` },
    ...(view.guest ? [] : [{ label: "Start another one like it", icon: "copy" as const, href: `#/plans/new/${id}` }]),
    ...(view.organizer || view.over ? [] : [{ label: "I can't come", icon: "log-out" as const, onClick: () => setOpen({ kind: "leave" }) }]),
  ];
  const tabs = [
    { id: "bring" as const, label: "What to bring" },
    { id: "who" as const, label: `${view.over ? "Who came" : "Who's coming"} (${view.people.length})` },
  ];
  return (
    <div className="planpage">
      <header className="paperhead planhead">
        <div className="paperhead-in">
          <PaperStrips people={view.people} />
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
        <NameTag size="lg" sub={planDates(view) || undefined}>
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
        {tab === "bring" ? <BringTab view={view} run={run} alone={alone} onOpen={setOpen} /> : <WhoTab view={view} onOpen={setOpen} />}
      </div>

      {open?.kind === "need" && <NeedSheet {...sheet} need={open.need} />}
      {open?.kind === "bring" && <BringSheet {...sheet} need={open.need} />}
      {open?.kind === "bringing" && <BringingSheet {...sheet} bringing={open.bringing} onNeed={(need) => setOpen({ kind: "need", need })} />}
      {open?.kind === "own" && <OwnSheet {...sheet} packer={view.me} />}
      {open?.kind === "add" && <AddPersonSheet {...sheet} />}
      {open?.kind === "person" && <PersonSheet {...sheet} person={open.person} />}
      {open?.kind === "share" && <SharePlanSheet {...sheet} />}
      {open?.kind === "leave" && <LeavePlanSheet view={view} onLeft={left} onClose={close} />}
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
  const needed = stillNeeded(view.needs);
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
          <p>Send everyone the link so they can see the list and pick what they're bringing.</p>
          <button className={`${black("invite")} start`} onClick={() => onOpen({ kind: "share" })}>
            Invite people
          </button>
        </div>
      )}
      {view.details && <p className="plandetails">{view.details}</p>}

      <section className="plansection">
        <CountHead title={view.over ? "What we needed" : "What we need"} count={view.needs.length > 0 && live && (needed ? `${needed} still needed` : "We have everything")} />
        {view.needs.length === 0 && <Nothing>{live ? "Nothing is on the list yet. Add what you need, and everyone can pick what they're bringing." : "Nothing was on the list."}</Nothing>}
        {view.needs
          .filter((n) => n.left > 0)
          .map((n) => (
            <WishRow
              key={n.id}
              pic={<PlanPic icon={planIconFor(n.title)} by={[]} />}
              title={n.title}
              facts={[n.note, saysNeeded(n, view.over)]}
              onOpen={n.canChange && live ? () => onOpen({ kind: "need", need: n }) : undefined}
              openLabel={`Change ${n.title} on the list`}
              end={
                live && (
                  <button className="btn small" aria-label={`I'll bring it: ${n.title}`} onClick={() => take(n)}>
                    I'll bring it
                  </button>
                )
              }
            />
          ))}
        {view.needs.flatMap((n) => view.bringing.filter((b) => b.needId === n.id)).map(bringingRow)}
        {live &&
          (next === "need" ? (
            <button className="btn primary start" onClick={() => onOpen({ kind: "need" })}>
              Add something we need
            </button>
          ) : (
            <button className="linkrow add" onClick={() => onOpen({ kind: "need" })}>
              <Icon name="plus" size={22} weight={2.2} />
              <span className="linkrow-t">Add something we need</span>
            </button>
          ))}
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

      {(live || extras.length > 0) && (
        <section className="plansection">
          <CountHead title="Extras" />
          {live && !extras.length && <p className="hint">Anything you'd like to bring that isn't on the list.</p>}
          {extras.map(bringingRow)}
          {live && (
            <button className={`${black("extra")} planextra`} onClick={() => onOpen({ kind: "bring" })}>
              I'm bringing something else
            </button>
          )}
        </section>
      )}

      {live && <Packing view={view} run={run} onAdd={() => onOpen({ kind: "own" })} />}

      {live && <Food view={view} onChange={() => onOpen({ kind: "person", person: view.people.find((p) => p.id === view.me)! })} />}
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

/** Everyone on the plan and what each is bringing. */
function WhoTab({ view, onOpen }: { view: PlanView; onOpen: (o: Open) => void }) {
  return (
    <section className="plansection">
      {view.people.map((p) => {
        const me = p.id === view.me;
        const bringing = view.bringing.filter((b) => b.by.includes(p.id));
        const can = p.yours || p.removable;
        return (
          <WishRow
            key={p.id}
            pic={<Avatar person={p} size={52} />}
            title={me ? `${p.name} (you)` : p.name}
            facts={[
              p.organizer ? "Organizing it" : p.byLink ? "Joined with the link" : p.added && p.yours && "You say what they're bringing",
              ...(bringing.length ? bringing.map((b) => <b key={b.id} className="planthing">{nameOf(b, view.needs)}</b>) : [view.over ? "" : "Nothing yet"]),
            ]}
            onOpen={can && !view.over ? () => onOpen({ kind: "person", person: p }) : undefined}
            openLabel={me ? "Change what it says about you" : `Change ${p.name}`}
            end={can && !view.over && <Icon name="chevron-right" className="chev" />}
          />
        );
      })}
      {!view.over && (
        <>
          <button className="linkrow add" onClick={() => onOpen({ kind: "add" })}>
            <Icon name="plus" size={22} weight={2.2} />
            <span className="linkrow-t">Add someone who won't use the link</span>
          </button>
          <button className="btn primary planextra" onClick={() => onOpen({ kind: "share" })}>
            Invite people
          </button>
        </>
      )}
    </section>
  );
}
