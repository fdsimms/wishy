import type { Idea, OccasionChoice, SavedIdea } from "../../shared/types.ts";
import type { GiftRun } from "./GiftRow.tsx";
import { TakeButton } from "./sheets/ForSheet.tsx";
import { Icon, confetti, money } from "./ui.tsx";

/** An idea's name, a link to it when there is one. */
const Name = ({ title, url }: { title: string; url: string }) => (
  <div className="ideaname">
    {url ? (
      <a href={url} target="_blank" rel="noopener noreferrer">
        {title} <Icon name="arrow-up-right" size={14} />
      </a>
    ) : (
      title
    )}
  </div>
);

/** Confetti from where the button was once the change is saved. The spot is taken first, since the row is gone by then. */
const celebrate = (at: { x: number; y: number }, change: Promise<boolean>) =>
  change.then((ok) => {
    if (ok) confetti(at.x, at.y);
    return ok;
  });

/**
 * An idea you're keeping just for yourself, the same on someone's list and on Your shopping. "I'll get
 * this" makes it a gift you're getting (it shows under "Gifts not on the list" for the others).
 * `labelled` says so on the row, where it sits among ideas everyone can see.
 */
export function SavedIdeaRow({ idea: s, run, onEdit, labelled }: { idea: SavedIdea; run: GiftRun; onEdit: () => void; labelled?: boolean }) {
  return (
    <div className="offlist">
      <div className="what gift-private">
        <Name title={s.title} url={s.url} />
        {s.priceCents != null && <div className="fact">{money(s.priceCents)}</div>}
        {s.note && (
          <div className="fact">
            <Icon name="message" size={16} />
            <span>{s.note}</span>
          </div>
        )}
        {labelled && (
          <div className="fact">
            <Icon name="lock" size={16} />
            <span>Only you can see this</span>
          </div>
        )}
      </div>
      <div className="actions">
        {s.listId && (
          <TakeButton label="I'll get this" title={s.title} name={s.for.name} listId={s.listId} onPick={(body, at) => celebrate(at, run("POST", `/api/saved/${s.id}/get`, body, `You're getting this. Others giving to ${s.for.name} can see it under "Gifts not on the list".`))} />
        )}
        <button className="btn ghost small" onClick={onEdit}>
          Edit
        </button>
        <button className="btn ghost small danger" onClick={() => run("DELETE", `/api/saved/${s.id}`, undefined, "Removed")}>
          Remove
        </button>
      </div>
    </div>
  );
}

/** An idea someone shared with everyone giving to the list's person. Its owner sees it, without the buttons, once the gifts show. */
export function SharedIdeaRow({ idea: d, run, gifter, name, listId, occasions }: { idea: Idea; run: GiftRun; gifter: boolean; name: string; listId: string; occasions: OccasionChoice[] }) {
  return (
    <div className="offlist">
      <div className={gifter ? "what gift-private" : "what"}>
        <Name title={d.title} url={d.url} />
        {d.priceCents != null && <div className="fact">{money(d.priceCents)}</div>}
        {d.note && (
          <div className="fact">
            <Icon name="message" size={16} />
            <span>{d.note}</span>
          </div>
        )}
        <div className="fact">
          <Icon name="lightbulb" size={16} />
          <span>Suggested by {d.mine ? "you" : d.suggestedBy.name}</span>
        </div>
      </div>
      {gifter && (
        <div className="actions">
          <TakeButton label="I'll get this" title={d.title} name={name} listId={listId} choices={occasions} onPick={(body, at) => celebrate(at, run("POST", `/api/ideas/${d.id}/take`, body, `You're getting this. It's under "Gifts not on the list" now.`))} />
          {d.mine && (
            <button className="btn ghost small danger" onClick={() => run("DELETE", `/api/ideas/${d.id}`, undefined, "Idea removed")}>
              Remove
            </button>
          )}
        </div>
      )}
    </div>
  );
}
