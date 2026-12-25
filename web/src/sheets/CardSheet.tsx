import { useEffect, useState } from "react";
import type { Card, CardOpened, CardsView } from "../../../shared/cards.ts";
import { api, errorText } from "../api.ts";
import { CardPhotos, type OpenPhoto, PhotoSheet } from "../CardPhotos.tsx";
import { isOver, saysLeft, saysUseBy } from "../cardText.ts";
import { dayFromNow } from "../occasionDates.ts";
import { Loading } from "../skeletons.tsx";
import { PriceInput, Sheet, Words, joinNames, money, parsePrice, still, useToast } from "../ui.tsx";

/**
 * One of your gift cards or vouchers: what's left, how to use it, and a button for when you have. How to use it is
 * asked for each time this opens, and isn't kept on the device (server/src/cards.ts).
 */
export function CardSheet({ card: c, onView, onEdit, onClose }: { card: Card; onView: (v: CardsView) => void; onEdit: () => void; onClose: () => void }) {
  const toast = useToast();
  const today = dayFromNow();
  const [opened, setOpened] = useState<CardOpened | null>(null);
  const inside = opened?.inside;
  const photos = opened?.photos ?? [];
  const [photo, setPhoto] = useState<OpenPhoto | null>(null);
  const [copied, setCopied] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  /** Saying how much they spent. */
  const [spending, setSpending] = useState<string | null>(null);
  /** What the last tap took off, to put back. */
  const [took, setTook] = useState(0);
  const [removing, setRemoving] = useState(false);

  const load = () => {
    setError("");
    api<CardOpened>("POST", `/api/cards/${c.id}/inside`).then(setOpened, (e) => setError(errorText(e)));
  };
  useEffect(load, []);

  const use = async (amount: number) => {
    setBusy(true);
    setError("");
    try {
      onView(await api<CardsView>("POST", `/api/cards/${c.id}/use`, { amount }));
      setTook(amount > 0 ? amount : 0);
      setSpending(null);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const spend = () => {
    const cents = parsePrice(spending ?? "");
    if (!cents) return setError("Say how much you spent. Try 30 or 29.99.");
    void use(cents);
  };
  const remove = async () => {
    setBusy(true);
    try {
      onView(await api<CardsView>("DELETE", `/api/cards/${c.id}`));
      toast("Removed");
      onClose();
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(inside!.code);
      setCopied("Copied");
    } catch {
      setCopied("Press and hold the code to copy it");
    }
    setTimeout(() => setCopied(""), 2500);
  };

  const others = joinNames(c.others);
  const left = saysLeft(c);
  const copyButton = (className: string) => (
    <button className={className} onClick={copy}>
      {copied || "Copy the code"}
    </button>
  );
  return (
    <>
      <Sheet
        title={c.title}
        onClose={onClose}
        closeLabel="Close"
        action={
          inside?.link ? (
            <a className="btn primary" href={inside.link} target="_blank" rel="noopener noreferrer">
              Go to the website
            </a>
          ) : inside?.code ? (
            copyButton("btn primary")
          ) : inside || error ? undefined : (
            // Nearly every one has a website or a code, so the button for it has its place from the start.
            <span className="btn primary skeleton" {...still} />
          )
        }
      >
        <div>
          {left && (
            <p className="cardleft" role="status">
              {left}
            </p>
          )}
          {c.useBy && <p className={isOver(c, today) ? "over" : undefined}>{saysUseBy(c, today)}</p>}
          {c.from && <p className="lede">From {c.from}</p>}
          {others && (
            <p className="lede">
              {others} {c.others.length === 1 ? "has" : "have"} this one too
            </p>
          )}
        </div>

        {error && (
          <div className="stack">
            <p className="error">{error}</p>
            {!inside && (
              <button className="btn start" onClick={load}>
                Try again
              </button>
            )}
          </div>
        )}
        {!inside && !error && (
          <Loading label="Loading how to use it" className="stack">
            <h3>
              <Words n={6} />
            </h3>
            <p className="checkcode">
              <Words n={16} />
            </p>
          </Loading>
        )}
        {inside?.code && (
          <div className="stack">
            <h3>Code</h3>
            <p className="checkcode">{inside.code}</p>
            {inside.link && copyButton("btn start")}
          </div>
        )}
        {inside?.note && (
          <div className="stack">
            <h3>How to use it</h3>
            <p className="cardnote">{inside.note}</p>
          </div>
        )}
        {photos.length > 0 && <CardPhotos cardId={c.id} ids={photos} onOpen={setPhoto} />}
        {inside && !inside.code && !inside.link && !inside.note && !photos.length && <p className="lede">Nothing here says how to use it yet. Tap "Change it" to add a photo, a website, a code or a note.</p>}

        {spending !== null ? (
          <div className="inline-confirm">
            <label htmlFor="card-spent">How much did you spend?</label>
            <PriceInput id="card-spent" value={spending} onChange={setSpending} placeholder="e.g. 20.00" autoFocus />
            <div className="actions">
              <button className="btn small" onClick={spend} disabled={busy}>
                Save
              </button>
              <button className="btn small" onClick={() => use(c.left)} disabled={busy}>
                I spent all {money(c.left)}
              </button>
              <button className="btn small" onClick={() => setSpending(null)}>
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <div className="actions">
            {c.left > 0 && (
              <button className="btn" onClick={() => (c.kind === "money" ? setSpending("") : use(1))} disabled={busy}>
                {c.kind === "money" ? "I spent some of it" : c.kind === "uses" ? "I used one" : "I used it"}
              </button>
            )}
            {took > 0 && (
              <button className="btn ghost" onClick={() => use(-took)} disabled={busy}>
                Undo
              </button>
            )}
            {!c.left && !took && c.kind === "once" && (
              <button className="btn" onClick={() => use(-1)} disabled={busy}>
                I still have it
              </button>
            )}
          </div>
        )}

        <div className="remove-zone">
          <button className="btn ghost start" onClick={onEdit}>
            Change it or share it
          </button>
          {removing ? (
            <div className="inline-confirm">
              {others ? `Take this off your page? ${others} will still have it.` : "Take this off your page? Its code, website and photos go with it, and this can't be undone."}
              <div className="actions">
                <button className="btn small danger" onClick={remove} disabled={busy}>
                  Take it off
                </button>
                <button className="btn small" onClick={() => setRemoving(false)}>
                  Keep it
                </button>
              </div>
            </div>
          ) : (
            <button className="btn ghost danger start" onClick={() => setRemoving(true)}>
              Take it off my page
            </button>
          )}
        </div>
      </Sheet>
      {photo && <PhotoSheet photo={photo} of={photos.length} onClose={() => setPhoto(null)} />}
    </>
  );
}
