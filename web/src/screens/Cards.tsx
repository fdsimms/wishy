import { useEffect, useState } from "react";
import type { AddedCard, Card, CardsView } from "../../../shared/cards.ts";
import { api, errorText, useLastAnswer } from "../api.ts";
import { cardIcon, inOrder, isOver, saysLeft, saysUseBy } from "../cardText.ts";
import { Fold } from "../ListTabs.tsx";
import { dayFromNow } from "../occasionDates.ts";
import { GiftPic } from "../papers.tsx";
import { CardFormSheet } from "../sheets/CardFormSheet.tsx";
import { CardSheet } from "../sheets/CardSheet.tsx";
import { CardsSkeleton } from "../skeletons.tsx";
import { BackHead, Icon, Nothing, SlowNote, joinNames, useMe, useTitle } from "../ui.tsx";
import { WishRow } from "../WishRow.tsx";

/** Your gift cards and vouchers: what's left on each, and a tap for how to use it. Under them, what's used up and what you added for others. */
export function Cards() {
  useTitle("Gift cards and vouchers");
  const me = useMe();
  const [view, setView] = useLastAnswer<CardsView>("/api/cards");
  const [error, setError] = useState("");
  /** The one that's open, by its id, so it shows what's left as that changes. */
  const [open, setOpen] = useState<string | null>(null);
  const [form, setForm] = useState<{ card?: Card; added?: AddedCard } | null>(null);
  const load = () => {
    setError("");
    api<CardsView>("GET", "/api/cards").then(setView, (e) => setError(errorText(e)));
  };
  useEffect(load, []);

  if (!view)
    return error ? (
      <div className="center">
        <p className="error">{error}</p>
        <button className="btn" onClick={load}>
          Try again
        </button>
      </div>
    ) : (
      <>
        <CardsSkeleton />
        <SlowNote onRetry={load} />
      </>
    );

  const today = dayFromNow();
  const toUse = inOrder(view.cards.filter((c) => c.left > 0), today);
  const used = view.cards.filter((c) => !c.left).sort((a, b) => (b.usedUpOn ?? "").localeCompare(a.usedUpOn ?? ""));
  const shown = view.cards.find((c) => c.id === open);
  const row = (c: Card) => (
    <WishRow
      key={c.id}
      pic={<GiftPic person={me} wrap="open" icon={cardIcon(c.title)} />}
      title={c.title}
      facts={[saysLeft(c), c.left > 0 && (isOver(c, today) ? <span className="over">{saysUseBy(c, today)}</span> : saysUseBy(c, today)), c.from && `From ${c.from}`]}
      onOpen={() => setOpen(c.id)}
      openLabel={`How to use ${c.title}`}
      end={<Icon name="chevron-right" className="chev" />}
    />
  );
  const add = (
    <button className="btn primary start" onClick={() => setForm({})}>
      <Icon name="plus" weight={2.4} /> Add one
    </button>
  );
  return (
    <div className="narrowpage">
      <BackHead title="Gift cards and vouchers" />
      <div className="cardspage">
        {error && <p className="error">{error}</p>}
        {toUse.length > 0 ? (
          <>
            <p className="lede">Tap one to see how to use it.</p>
            <div className="items">{toUse.map(row)}</div>
            {add}
          </>
        ) : (
          <Nothing action={add}>
            {used.length ? "You've used everything here." : "Keep your gift cards and vouchers here, with how to use each one and what's left on it. The ones you open in Wishy are added for you."}
          </Nothing>
        )}
        {used.length > 0 && (
          <Fold title="Used up" count={used.length}>
            <div className="items">{used.map(row)}</div>
          </Fold>
        )}
        {view.added.length > 0 && (
          <Fold title="Added for other people" count={view.added.length}>
            <p className="lede">You can fix what you put in these until one of them changes it.</p>
            <div className="items">
              {view.added.map((a) => (
                <WishRow
                  key={a.id}
                  pic={<GiftPic person={a.for[0] ?? me} wrap="open" icon={cardIcon(a.title)} />}
                  title={a.title}
                  facts={[`For ${joinNames(a.for)}`]}
                  onOpen={() => setForm({ added: a })}
                  openLabel={`Change ${a.title}`}
                  end={<Icon name="chevron-right" className="chev" />}
                />
              ))}
            </div>
          </Fold>
        )}
      </div>
      {shown && !form && <CardSheet key={shown.id} card={shown} onView={setView} onEdit={() => setForm({ card: shown })} onClose={() => setOpen(null)} />}
      {form && <CardFormSheet {...form} onView={setView} onClose={() => setForm(null)} />}
    </div>
  );
}
