import { useEffect, useState } from "react";
import type { HomeView, How, ListView, OffListGift } from "../../../shared/types.ts";
import { api, errorText } from "../api.ts";
import { HOW_OPTIONS, Icon, PeoplePicker, PriceInput, Sheet, dollars, filledIn, money, parsePrice, trackingUrl, useToast } from "../ui.tsx";

/** A gift that isn't on the list, so the other gifters don't buy the same thing. */
export function OffListSheet({ view, onSaved, onClose }: { view: ListView; onSaved: (v: ListView) => void; onClose: () => void }) {
  const toast = useToast();
  const [title, setTitle] = useState("");
  const [price, setPrice] = useState("");
  const [note, setNote] = useState("");
  const [how, setHow] = useState<How>("online");
  const [withIds, setWithIds] = useState<string[]>([]);
  // A gift can be for two people, like Mom and Dad. The other one is picked from the lists you can see for the same Christmas.
  const [lists, setLists] = useState<HomeView["shared"]>([]);
  const [alsoId, setAlsoId] = useState("");
  useEffect(() => {
    api<HomeView>("GET", "/api/home").then((h) => setLists(h.shared), () => {});
  }, []);
  const season = lists.find((l) => l.id === view.id)?.season;
  const others = [...new Map(lists.filter((l) => l.season === season && l.owner.id !== view.owner.id).map((l) => [l.owner.id, l])).values()];
  const also = others.find((l) => l.id === alsoId);
  const [error, setError] = useState("");

  const save = async () => {
    if (!filledIn(title, "off-title", "Say what you got first.", setError)) return;
    const priceCents = parsePrice(price);
    if (priceCents === undefined) return setError("That doesn't look like a price. Try 30 or 29.99.");
    try {
      onSaved(await api<ListView>("POST", `/api/lists/${view.id}/offlist`, { title, priceCents, note, how, withUserIds: withIds.filter((id) => id !== also?.owner.id), ...(also ? { alsoListId: also.id } : {}) }));
      toast("Added. Everyone else can see it now.");
      onClose();
    } catch (e) {
      setError(errorText(e));
    }
  };

  return (
    <Sheet
      title="A gift not on the list"
      onClose={onClose}
      action={
        <button className="btn primary" onClick={save}>
          Save
        </button>
      }
    >
      <p className="hint">
        Everyone but {also ? `${view.owner.name} and ${also.owner.name}` : view.owner.name} will see this.
      </p>
      <div className="field">
        <label htmlFor="off-title">What did you get?</label>
        <input id="off-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Cascadia board game" />
      </div>
      <div className="field">
        <label htmlFor="off-price">Price (optional)</label>
        <PriceInput id="off-price" value={price} onChange={setPrice} placeholder="e.g. 30.00" />
      </div>
      <div className="field">
        <label htmlFor="off-how">How are you getting it?</label>
        <select id="off-how" value={how} onChange={(e) => setHow(e.target.value as How)}>
          {HOW_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <span className="hint">Only you{withIds.length ? " and the people splitting it with you" : ""} can see this.</span>
      </div>
      <div className="field">
        <label htmlFor="off-note">Note for the others</label>
        <input id="off-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Already wrapped" />
      </div>
      {others.length > 0 && (
        <div className="field">
          <label htmlFor="off-also">Is it for someone else too?</label>
          <select id="off-also" value={alsoId} onChange={(e) => setAlsoId(e.target.value)}>
            <option value="">No, just {view.owner.name}</option>
            {others.map((l) => (
              <option key={l.id} value={l.id}>
                Yes, {l.owner.name} too
              </option>
            ))}
          </select>
          {also && <span className="hint">It shows on both {view.owner.name}'s list and {also.owner.name}'s, and each of them sees it on the day their own list shows them what they were given.</span>}
        </div>
      )}
      {view.people.filter((p) => p.id !== also?.owner.id).length > 0 && (
        <div className="field">
          <span className="fieldlabel">Splitting it with anyone?</span>
          <PeoplePicker label="Splitting it with" people={view.people.filter((p) => p.id !== also?.owner.id)} chosen={withIds} onToggle={(id, on) => setWithIds(on ? [...withIds, id] : withIds.filter((x) => x !== id))} />
        </div>
      )}
      {error && <p className="error">{error}</p>}
    </Sheet>
  );
}

export function IdeaSheet({ view, onSaved, onClose }: { view: ListView; onSaved: (v: ListView) => void; onClose: () => void }) {
  const toast = useToast();
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [price, setPrice] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const save = async () => {
    if (!filledIn(title, "idea-title", "Type your idea first.", setError)) return;
    const priceCents = parsePrice(price);
    if (priceCents === undefined) return setError("That doesn't look like a price. Try 30 or 29.99.");
    try {
      onSaved(await api<ListView>("POST", `/api/lists/${view.id}/ideas`, { title, url, priceCents, note }));
      toast("Idea saved");
      onClose();
    } catch (e) {
      setError(errorText(e));
    }
  };
  return (
    <Sheet
      title="Suggest an idea"
      onClose={onClose}
      action={
        <button className="btn primary" onClick={save}>
          Save
        </button>
      }
    >
      <p className="hint">
        Everyone except {view.owner.name} can see ideas. Anyone can tap "I'll get this" on one.
      </p>
      <div className="field">
        <label htmlFor="idea-title">Idea</label>
        <input id="idea-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Bike lights" />
      </div>
      <div className="field">
        <label htmlFor="idea-url">Link (optional)</label>
        <input id="idea-url" value={url} onChange={(e) => setUrl(e.target.value)} inputMode="url" placeholder="https://" />
      </div>
      <div className="field">
        <label htmlFor="idea-price">Price (optional)</label>
        <PriceInput id="idea-price" value={price} onChange={setPrice} placeholder="e.g. 30.00" />
      </div>
      <div className="field">
        <label htmlFor="idea-note">Notes</label>
        <textarea id="idea-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Size medium, or the blue one" />
      </div>
      {error && <p className="error">{error}</p>}
    </Sheet>
  );
}

/**
 * What you actually paid for a gift you've bought: a button that says so, and the sheet it opens.
 * `save` makes the change and answers true once it's saved (it shows its own error otherwise).
 */
export function PaidButton({ title, paidCents, splitting, save }: { title: string; paidCents: number | null; splitting: boolean; save: (cents: number | null) => Promise<boolean> }) {
  const [open, setOpen] = useState(false);
  const [price, setPrice] = useState(dollars(paidCents));
  const [error, setError] = useState("");

  const done = async () => {
    const cents = parsePrice(price);
    if (cents === undefined) return setError("That doesn't look like a price. Try 30 or 29.99.");
    if (await save(cents)) setOpen(false);
  };

  return (
    <>
      <button
        className="btn ghost small"
        onClick={() => {
          setPrice(dollars(paidCents));
          setError("");
          setOpen(true);
        }}
      >
        {paidCents == null ? "Add what you paid" : `You paid ${money(paidCents)}. Change`}
      </button>
      {open && (
        <Sheet
          title="What you paid"
          onClose={() => setOpen(false)}
          action={
            <button className="btn primary" onClick={done}>
              Save
            </button>
          }
        >
          <p className="hint">
            <span className="gift-private">{title}</span>. Only you{splitting ? " and the people splitting it with you" : ""} can see this.
          </p>
          <div className="field">
            <label htmlFor="paid-price">{splitting ? "Total paid by everyone" : "Total paid"}</label>
            <PriceInput id="paid-price" value={price} onChange={setPrice} placeholder="e.g. 29.99" autoFocus />
            <span className="hint">Include tax and shipping. Leave it blank to remove it.</span>
          </div>
          {error && <p className="error">{error}</p>}
        </Sheet>
      )}
    </>
  );
}

/**
 * A tracking number for a gift you've ordered: a link to follow the package once there is one, and
 * a button to add or change it. `save` answers true once it's saved (it shows its own error otherwise).
 */
export function TrackingButton({ title, tracking, splitting, save }: { title: string; tracking: string; splitting: boolean; save: (tracking: string) => Promise<boolean> }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(tracking);

  return (
    <>
      {tracking && (
        <a className="btn ghost small" href={trackingUrl(tracking)} target="_blank" rel="noopener noreferrer">
          Track package <Icon name="arrow-up-right" size={14} />
        </a>
      )}
      <button
        className="btn ghost small"
        onClick={() => {
          setValue(tracking);
          setOpen(true);
        }}
      >
        {tracking ? "Change tracking number" : "Add tracking number"}
      </button>
      {open && (
        <Sheet
          title="Tracking number"
          onClose={() => setOpen(false)}
          action={
            <button className="btn primary" onClick={async () => (await save(value)) && setOpen(false)}>
              Save
            </button>
          }
        >
          <p className="hint">
            {title}. Only you{splitting ? " and the people splitting it with you" : ""} can see this.
          </p>
          <div className="field">
            <label htmlFor="tracking-number">Tracking number or link</label>
            <input id="tracking-number" value={value} onChange={(e) => setValue(e.target.value)} placeholder="e.g. 1Z999AA10123456784" autoFocus autoCapitalize="off" autoCorrect="off" spellCheck={false} />
            <span className="hint">Copy it from your shipping email. Leave it blank to remove it.</span>
          </div>
        </Sheet>
      )}
    </>
  );
}

/** Changes a gift that isn't on the list: its name, price and note, and what was paid once it is bought. */
export function EditOffListSheet({ gift, onSaved, onClose }: { gift: OffListGift; onSaved: (v: ListView) => void; onClose: () => void }) {
  const toast = useToast();
  const [title, setTitle] = useState(gift.title);
  const [price, setPrice] = useState(dollars(gift.priceCents));
  const [paid, setPaid] = useState(dollars(gift.paidCents ?? null));
  const [note, setNote] = useState(gift.note);
  const [error, setError] = useState("");
  const bought = gift.status === "bought";
  const splitting = gift.givers.length > 1;

  const save = async () => {
    if (!filledIn(title, "edit-off-title", "Say what you got first.", setError)) return;
    const priceCents = parsePrice(price);
    const paidCents = parsePrice(paid);
    if (priceCents === undefined || paidCents === undefined) return setError("That doesn't look like a price. Try 30 or 29.99.");
    try {
      onSaved(await api<ListView>("PATCH", `/api/claims/${gift.id}`, { title, priceCents, note, ...(bought ? { paidCents } : {}) }));
      toast("Saved.");
      onClose();
    } catch (e) {
      setError(errorText(e));
    }
  };

  return (
    <Sheet
      title="Change this gift"
      onClose={onClose}
      action={
        <button className="btn primary" onClick={save}>
          Save
        </button>
      }
    >
      <div className="field">
        <label htmlFor="edit-off-title">What did you get?</label>
        <input id="edit-off-title" value={title} onChange={(e) => setTitle(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="edit-off-price">Price (optional)</label>
        <PriceInput id="edit-off-price" value={price} onChange={setPrice} placeholder="e.g. 30.00" />
        <span className="hint">Everyone but the list's owner sees this.</span>
      </div>
      {bought && (
        <div className="field">
          <label htmlFor="edit-off-paid">{splitting ? "Total paid by everyone" : "What you paid"}</label>
          <PriceInput id="edit-off-paid" value={paid} onChange={setPaid} placeholder="e.g. 29.99" />
          <span className="hint">Include tax and shipping. Only you{splitting ? " and the people splitting it with you" : ""} can see this.</span>
        </div>
      )}
      <div className="field">
        <label htmlFor="edit-off-note">Note for the others</label>
        <input id="edit-off-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Already wrapped" />
      </div>
      {error && <p className="error">{error}</p>}
    </Sheet>
  );
}
