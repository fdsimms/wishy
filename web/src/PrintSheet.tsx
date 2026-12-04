import type { ReactNode } from "react";
import { ABOUT_FIELDS, type Item, type ListView } from "../../shared/types.ts";
import { longDate, money } from "./ui.tsx";
import { groupByCategory } from "./viewing.ts";

/**
 * The page that comes out of the printer. It is on the page all the time but only shown when printing
 * (styles.css, "On paper"), and everything else on the screen is hidden then, so printing never depends
 * on restyling the interface. It has no buttons, pictures or colors, only what someone would write
 * on paper: the list, its prices and notes, the web addresses written out, and for a gifter who is
 * getting what. `status` draws the second one; the owner never gets it.
 */
export function PrintSheet({ view, status }: { view: ListView; status?: (item: Item) => ReactNode }) {
  const items = view.items.filter((i) => !i.draft);
  const groups = groupByCategory(items.map((it) => ({ it })));
  const named = groups.some((g) => g.key !== "");
  const about = ABOUT_FIELDS.filter((f) => view.about[f.key]);
  const occasionName = (it: Item) => (it.occasion === "any" ? "" : view.occasions.find((o) => o.id === it.occasion)?.name ?? "");

  const row = (it: Item) => {
    const occasion = occasionName(it);
    return (
      <li key={it.id} className="ps-item">
        <span className="ps-box" aria-hidden="true" />
        <div className="ps-main">
          <div className="ps-head">
            <b className="gift-private">{it.title}</b>
            {(it.priceCents != null || it.qty > 1) && (
              <span className="ps-price">
                {money(it.priceCents)}
                {it.qty > 1 && ` × ${it.qty}`}
              </span>
            )}
          </div>
          {occasion && <div className="ps-line">For {occasion}</div>}
          {it.notes && <div className="ps-line gift-private">{it.notes}</div>}
          {it.exact && <div className="ps-line">Exact one only</div>}
          {it.openEnded && <div className="ps-line">More than one person can get this</div>}
          {it.links.map((l, i) => (
            <div key={i} className="ps-line ps-link gift-private">
              {l.label === l.url ? l.url : `${l.label}: ${l.url}`}
            </div>
          ))}
          {status && <div className="ps-line ps-status">{status(it)}</div>}
        </div>
      </li>
    );
  };

  return (
    <div className="print-sheet">
      <h1>{view.isOwner ? "Your wishlist" : `${view.owner.name}'s list`}</h1>
      <div className="ps-sub">{view.title}</div>
      {view.revealOn && view.isOwner && <div className="ps-sub">Gifts are revealed on {longDate(view.revealOn)}</div>}
      <div className="ps-sub">{items.length === 1 ? "1 wish" : `${items.length} wishes`}</div>

      {about.length > 0 && (
        <section className="ps-about">
          <h2>Sizes and likes</h2>
          <dl>
            {about.map((f) => (
              <div key={f.key}>
                <dt>{f.label}</dt>
                <dd>{view.about[f.key]}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      {groups.map((g) => (
        <section key={g.key}>
          {named && <h2>{g.key === "" ? "Everything else" : g.label}</h2>}
          <ul>{g.rows.map(({ it }) => row(it))}</ul>
        </section>
      ))}
    </div>
  );
}
