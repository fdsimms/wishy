import type { Idea, SavedIdea } from "../../shared/types.ts";
import type { GiftRun } from "./GiftRow.tsx";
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

/** Runs a change, with confetti from where the button was once it's saved. The spot is taken first, since the row is gone by then. */
const celebrate = (el: Element, change: Promise<boolean>) => {
  const r = el.getBoundingClientRect();
  change.then((ok) => ok && confetti(r.left + r.width / 2, r.top + r.height / 2));
};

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
          <button className="btn small primary" onClick={(e) => celebrate(e.currentTarget, run("POST", `/api/saved/${s.id}/get`, undefined, `You're getting this. Others giving to ${s.for.name} can see it under "Gifts not on the list".`))}>
            I'll get this
          </button>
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
export function SharedIdeaRow({ idea: d, run, gifter }: { idea: Idea; run: GiftRun; gifter: boolean }) {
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
          <button className="btn small primary" onClick={(e) => celebrate(e.currentTarget, run("POST", `/api/ideas/${d.id}/take`, undefined, `You're getting this. It's under "Gifts not on the list" now.`))}>
            I'll get this
          </button>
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
