import type { Idea, OccasionChoice, Person, SavedIdea } from "../../shared/types.ts";
import type { GiftRun } from "./giftSteps.ts";
import { GiftPic } from "./papers.tsx";
import { TakeButton } from "./sheets/ForSheet.tsx";
import { Icon, money } from "./ui.tsx";
import { iconFor } from "./wishIcon.tsx";
import { WishRow } from "./WishRow.tsx";
import { linkLabel } from "./wishText.ts";

const link = (url: string) =>
  url && (
    <a className="factlink" href={url} target="_blank" rel="noopener noreferrer">
      {linkLabel({ url, label: "" })} <Icon name="arrow-up-right" size={14} />
    </a>
  );

/**
 * An idea you're keeping just for yourself, the same on someone's list and on Shopping. A tap opens it to
 * change or remove it. "I'll get this" makes it a gift you're getting that isn't on the list.
 */
export function SavedIdeaRow({ idea: s, run, onEdit }: { idea: SavedIdea; run: GiftRun; onEdit: () => void }) {
  return (
    <WishRow
      pic={<GiftPic person={s.for} wrap="open" icon={iconFor(s.title)} secret />}
      title={s.title}
      note={s.note}
      facts={["An idea only you can see", money(s.priceCents), link(s.url)]}
      secret
      openLabel={`Change the idea ${s.title}`}
      onOpen={onEdit}
      end={
        s.listId ? (
          <TakeButton label="I'll get this" title={s.title} name={s.for.name} listId={s.listId} onPick={(body) => run("POST", `/api/saved/${s.id}/get`, body, `You're getting this. Others giving to ${s.for.name} can see it too.`)} />
        ) : (
          <Icon name="chevron-right" className="chev" />
        )
      }
    />
  );
}

/** An idea someone shared with everyone giving to the list's person (`owner`). */
export function SharedIdeaRow({ idea: d, run, owner, listId, occasions }: { idea: Idea; run: GiftRun; owner: Person; listId: string; occasions: OccasionChoice[] }) {
  return (
    <WishRow
      pic={<GiftPic person={owner} wrap="open" icon={iconFor(d.title)} secret />}
      title={d.title}
      note={d.note}
      facts={[
        `Suggested by ${d.mine ? "you" : d.suggestedBy.name}`,
        money(d.priceCents),
        link(d.url),
        d.mine && (
          <button className="btn ghost factlink" onClick={() => run("DELETE", `/api/ideas/${d.id}`, undefined, "Idea removed")}>
            Remove
          </button>
        ),
      ]}
      secret
      end={<TakeButton label="I'll get this" title={d.title} name={owner.name} listId={listId} choices={occasions} onPick={(body) => run("POST", `/api/ideas/${d.id}/take`, body, `You're getting this. ${owner.name} can't see it.`)} />}
    />
  );
}
