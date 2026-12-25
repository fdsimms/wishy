import { PAPERS, wrappingOf } from "../../shared/papers.ts";
import type { ListView } from "../../shared/types.ts";
import { LIST_TITLE } from "../../shared/types.ts";
import { longDate } from "./occasionDates.ts";
import { saysAnything } from "./sheets/AboutSheet.tsx";
import { Icon, joinNames } from "./ui.tsx";

/**
 * Under the wishes, for whoever changes a list: who sees it, sizes and likes, the days gifts can be for, and
 * its paper. Each is a row with what it is now, opening to change it. `name` is whose list it is when it isn't
 * yours but you look after it.
 */
export function AboutList({ view, name, onShare, onSizes, onDates, onPaper }: { view: ListView; name?: string; onShare: () => void; onSizes: () => void; onDates: () => void; onPaper: () => void }) {
  const whose = name ? `${name}'s` : "Your";
  const row = (label: string, value: string, onClick: () => void) => (
    <div key={label} className="detailrow">
      <button onClick={onClick}>
        <span className="k">{label}</span>
        <span className="v">{value}</span>
        <Icon name="chevron-right" className="chev" size={18} />
      </button>
    </div>
  );
  const people = view.people;
  const sharedWith = !people.length ? "Nobody yet" : people.length > 3 ? `${people.length} people` : joinNames(people);
  return (
    <section className="aboutlist">
      <h2>{name ? `About ${name}'s list` : "About your list"}</h2>
      <div className="rows first">
        {row("Shared with", sharedWith, onShare)}
        {row(`${whose} sizes and likes`, saysAnything(view.about) ? "Change" : "Add them", onSizes)}
        {view.occasions.map((o) => row(o.key === "birthday" ? `${whose} birthday` : o.name, longDate(o.date), onDates))}
        {!view.dates?.birthday && row(`${whose} birthday`, "Add it", onDates)}
        {row(`${whose} wrapping paper`, PAPERS.find((p) => p.id === wrappingOf(view.owner).paper)!.label, onPaper)}
        {view.title !== LIST_TITLE && row("List name", view.title, onDates)}
      </div>
      <p className="noteline">
        <Icon name="eye-off" size={20} />
        <span>
          {name ? `You look after this list, so you see who's getting what. ${name} doesn't, until after the occasion.` : "Gifts stay a surprise until after the occasion they're for."}
        </span>
      </p>
    </section>
  );
}
