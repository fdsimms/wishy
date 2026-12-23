import { useState } from "react";
import { categoryLabel, type Item, type ListView, type ShoppingGift } from "../../../shared/types.ts";
import { NEXT_LABEL, STEP_SAYS, useGiftSteps, type GiftRun } from "../giftSteps.ts";
import { forText } from "../occasionDates.ts";
import { GiftArt, wrapOf } from "../papers.tsx";
import { PriceCheckButton } from "../PriceCheckButton.tsx";
import { GiftProgress, Heart, Icon, Sheet, joinNames, money, stepOf } from "../ui.tsx";
import { iconFor } from "../wishIcon.tsx";
import { isTaken, linkLabel, othersLines, wishFacts } from "../wishText.ts";
import { ForField, pickBody, pickProblem, startPick } from "./ForSheet.tsx";
import { GiftSheet } from "./GiftSheet.tsx";

/** What the button to take a wish says. */
export const takeLabel = (it: Item) => (it.openEnded && it.claims?.length ? "Me too" : it.qty > 1 && !it.openEnded ? "I'll get one" : "I'll get this");

/**
 * A wish on someone else's list, opened: its picture, everything they said about it and where to buy it, then
 * what it's for and "I'll get this", or where your gift is and its next step. `gift` is yours, once you're
 * getting it. `onEdit` is for someone who looks after the list, who can change the wish too.
 */
export function WishSheet({ item: it, view, gift: g, run, onSaved, lastWrapped, onEdit, onClose }: { item: Item; view: ListView; gift?: ShoppingGift; run: GiftRun; onSaved: () => void; lastWrapped?: string; onEdit?: () => void; onClose: () => void }) {
  const name = view.owner.name;
  const [pick, setPick] = useState(() => startPick(view.occasions));
  const [error, setError] = useState("");
  const [details, setDetails] = useState(false);
  const { next, to, back, fresh } = useGiftSteps(g, run, lastWrapped);
  const full = isTaken(it);
  const others = it.claims?.filter((c) => !c.mine) ?? [];
  // Someone who hasn't bought it yet can share the cost.
  const split = !g && !it.openEnded ? others.find((c) => c.status === "getting") : undefined;
  const wrap = g ? wrapOf(g) : full ? (others.every((c) => c.status === "bought") ? "bought" : "picked") : "open";
  const saved = view.saved?.some((s) => s.title === it.title);

  const take = async () => {
    const problem = pickProblem(pick);
    if (problem) return setError(problem);
    setError("");
    await run("POST", `/api/items/${it.id}/claim`, pickBody(pick), `You're getting this. ${name} can't see it.`);
  };
  const leave = () => run("POST", `/api/claims/${g!.claimId}/leave`, undefined, "It's available again.");
  const saveIdea = async () => {
    if (await run("POST", "/api/saved", { forId: view.owner.id, title: it.title, url: it.links[0]?.url ?? "", priceCents: it.priceCents, note: "" }, "Saved as an idea. Only you can see it.")) onSaved();
  };

  const action = g ? (
    <>
      {next ? (
        <button className="btn primary" onClick={() => to(next)}>
          {NEXT_LABEL[next]}
        </button>
      ) : (
        <button className="btn primary" onClick={onClose}>
          Back to {name}'s list
        </button>
      )}
      <button className="btn ghost" onClick={g.status === "getting" ? leave : back}>
        {g.status === "getting" ? (g.with.length ? "Stop splitting it" : "I'm not getting it") : "Go back a step"}
      </button>
    </>
  ) : full && !split ? undefined : (
    <>
      {!full && (
        <button className="btn primary" onClick={take}>
          {takeLabel(it)}
        </button>
      )}
      {split && (
        <button className={full ? "btn primary" : "btn"} onClick={() => run("POST", `/api/claims/${split.id}/join`, undefined, `You're splitting it with ${joinNames(split.givers)}.`)}>
          Split it with {joinNames(split.givers)}
        </button>
      )}
      {!full && !saved && (
        <button className="btn ghost" onClick={saveIdea}>
          Save it as an idea for later
        </button>
      )}
    </>
  );

  return (
    <>
      <Sheet
        title={it.title}
        art={<GiftArt person={view.owner} wrap={wrap} icon={iconFor(it.title, it.category)} image={it.image} secret fresh={fresh} />}
        onClose={onClose}
        closeLabel="Close"
        action={action}
      >
        <div className="openhead">
          <h1 className="gift-private">{it.title}</h1>
          {it.priority === "really" && (
            <p className="wants">
              <Heart /> {name} really wants this
            </p>
          )}
          {it.notes && <p className="notes gift-private">{it.notes}</p>}
          {wishFacts(it, true).map((f) => (
            <p key={f} className="hint">
              {f}
            </p>
          ))}
          {it.shared && <p className="hint">Also on {it.shared.with.name}'s list</p>}
          {it.category && <p className="hint gift-private">{categoryLabel(it.category)}</p>}
        </div>

        <div className="rows gift-private">
          {it.links.map((l, i) => (
            <a key={i} className="openlink" href={l.url} target="_blank" rel="noopener noreferrer">
              <span>{linkLabel(l)}</span>
              {i === 0 && <span className="price">{money(it.priceCents)}</span>}
              <Icon name="arrow-up-right" />
            </a>
          ))}
          {!it.links.length && (
            <a className="openlink" href={`https://www.google.com/search?q=${encodeURIComponent(it.title)}`} target="_blank" rel="noopener noreferrer">
              <span>Search online</span>
              <span className="price">{money(it.priceCents)}</span>
              <Icon name="arrow-up-right" />
            </a>
          )}
          {it.links.length > 0 && <PriceCheckButton itemId={it.id} priceCents={it.priceCents} />}
        </div>

        {others.length > 0 && (
          <div className="gift-private">
            {othersLines(it).map((line) => (
              <p key={line}>{line}</p>
            ))}
            {others.length === 1 && forText(others[0]) && <p className="hint">{forText(others[0])}</p>}
          </div>
        )}

        {g ? (
          <div className="openstate">
            <div>
              <b>{STEP_SAYS[stepOf(g.status, g.stage, g.how)]}</b>
              {g.with.length > 0 && <p className="lede">You're splitting it with {joinNames(g.with)}.</p>}
              <p className="lede">
                {name} can't see this.{g.forName ? ` It's for ${g.forName}.` : forText(g) ? ` ${forText(g)}.` : ""}
              </p>
            </div>
            <GiftProgress title={it.title} status={g.status} stage={g.stage} how={g.how} onPick={to} />
            <div className="rows">
              <button className="linkrow" onClick={() => setDetails(true)}>
                <span className="linkrow-t">{g.status === "getting" ? "What it's for, and how you're getting it" : "What you paid, tracking and more"}</span>
                <Icon name="chevron-right" className="chev" size={18} />
              </button>
              {!full && !it.openEnded && (
                <button className="linkrow" onClick={() => run("POST", `/api/items/${it.id}/claim`, undefined, `You're getting another. ${name} can't see it.`)}>
                  <span className="linkrow-t">I'll get another</span>
                  <Icon name="plus" size={18} />
                </button>
              )}
            </div>
          </div>
        ) : (
          !full && <ForField id="wish-for" name={name} choices={view.occasions} pick={pick} onChange={setPick} />
        )}
        {error && <p className="error">{error}</p>}
        {onEdit && (
          <button className="btn ghost start" onClick={onEdit}>
            Edit this wish
          </button>
        )}
      </Sheet>
      {details && g && <GiftSheet gift={g} run={run} lastWrapped={lastWrapped} inWish onClose={() => setDetails(false)} />}
    </>
  );
}
