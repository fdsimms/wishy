import { useRef, useState } from "react";
import type { Item, LinkPreview, ListView, Person, Priority } from "../../../shared/types.ts";
import { api, errorText } from "../api.ts";
import { ICONS, Icon, PRIORITY_LABEL, PriceInput, Sheet, Thumb, filledIn, guessIcon, iconFor, dollars, parsePrice, useToast } from "../ui.tsx";

/** Adds an item to the owner's list, or edits one. */
export function ItemSheet({ listId, item, people, onSaved, onClose }: { listId: string; item?: Item; people: Person[]; onSaved: (v: ListView) => void; onClose: () => void }) {
  const toast = useToast();
  const [title, setTitle] = useState(item?.title ?? "");
  const [price, setPrice] = useState(dollars(item?.priceCents ?? null));
  const [priority, setPriority] = useState<Priority>(item?.priority ?? "like");
  const [qty, setQty] = useState(String(item?.qty ?? 1));
  const [openEnded, setOpenEnded] = useState(item?.openEnded ?? false);
  const [notes, setNotes] = useState(item?.notes ?? "");
  // Each link keeps its name, so editing an item doesn't lose a name the owner gave it.
  const [links, setLinks] = useState(item?.links.length ? item.links.map((l) => ({ ...l })) : [{ url: "", label: "" }]);
  // Who sees it: everyone the list is shared with, or only the people picked here. An item already kept
  // from some people starts with them picked.
  const [only, setOnly] = useState(item?.onlyFor !== undefined);
  const [chosen, setChosen] = useState<string[]>(item?.onlyFor?.map((p) => p.id) ?? []);
  const [image, setImage] = useState(item?.image ?? "");
  // "" means the app picks an icon from the name.
  const [emoji, setEmoji] = useState(item?.emoji ?? "");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [filling, setFilling] = useState(false);
  const [fillNote, setFillNote] = useState("");
  const firstLink = useRef("");
  firstLink.current = links[0]?.url ?? "";

  /** Reads the first link's page for a name and price. Ignored if the link changed while it was reading. */
  const fillIn = async () => {
    const url = links[0]?.url.trim();
    if (!url) return setFillNote("Paste a link first.");
    setFilling(true);
    setFillNote("");
    try {
      const p = await api<LinkPreview>("POST", "/api/preview", { url });
      if (firstLink.current.trim() !== url) return;
      setTitle(p.title);
      if (p.priceCents != null) setPrice(dollars(p.priceCents));
      setImage(p.image ?? "");
      const site = new URL(url).hostname.replace(/^www\./, "");
      setFillNote(p.priceCents != null ? `Filled in from ${site}. Check it before you save.` : `Filled in the name from ${site}. It didn't list a price, so add one yourself.`);
    } catch (e) {
      if (firstLink.current.trim() === url) setFillNote(errorText(e));
    } finally {
      setFilling(false);
    }
  };

  const save = async () => {
    if (!filledIn(title, "item-title", "Give it a name first, under What is it?", setError)) return;
    const priceCents = parsePrice(price);
    if (priceCents === undefined) return setError("The price should be a number, like 30 or 29.99.");
    if (only && !chosen.length) return setError("Pick at least one person, or choose Everyone.");
    setSaving(true);
    setError("");
    const body = {
      title,
      priceCents,
      priority,
      qty: openEnded ? 1 : Number(qty) || 1,
      openEnded,
      notes,
      image,
      emoji,
      audience: only ? chosen : null,
      // A link whose address changed gets a fresh name from its site.
      links: links.filter((l) => l.url.trim()).map((l) => ({ url: l.url.trim(), label: item?.links.some((o) => o.url === l.url && o.label === l.label) ? l.label : "" })),
    };
    try {
      onSaved(await api<ListView>(item ? "PATCH" : "POST", item ? `/api/items/${item.id}` : `/api/lists/${listId}/items`, body));
      toast(item ? "Saved" : "Added to your list");
      onClose();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!item) return;
    setSaving(true);
    try {
      onSaved(await api<ListView>("DELETE", `/api/items/${item.id}`));
      toast("Removed");
      onClose();
    } catch (e) {
      setError(errorText(e));
      setRemoving(false);
    } finally {
      setSaving(false);
    }
  };

  const setLink = (i: number, url: string) => setLinks(links.map((l, j) => (j === i ? { ...l, url } : l)));

  return (
    <Sheet
      title={item ? "Edit item" : "Add something"}
      onClose={onClose}
      action={
        <button className="btn primary small" onClick={save} disabled={saving}>
          Save
        </button>
      }
    >
      <div className="field">
        <span className="fieldlabel">Links</span>
        {links.map((l, i) => (
          <div className="row" key={i}>
            <input
              id={`item-link-${i}`}
              aria-label={`Link ${i + 1}`}
              style={{ flex: 1 }}
              inputMode="url"
              value={l.url}
              onChange={(e) => setLink(i, e.target.value)}
              placeholder="Paste a link to where you'd buy it"
            />
            {links.length > 1 && (
              <button className="btn ghost small danger" onClick={() => setLinks(links.filter((_, j) => j !== i))}>
                Remove
              </button>
            )}
          </div>
        ))}
        {links[0]?.url.trim() && (
          <button className="btn small" style={{ alignSelf: "flex-start" }} onClick={fillIn} disabled={filling}>
            {filling ? "Reading the page…" : "Fill in name, price and picture"}
          </button>
        )}
        {fillNote && <span className="hint">{fillNote}</span>}
        {image && (
          <div className="sheet-pic">
            <Thumb src={image} title={title} emoji={emoji} size={72} />
            <button className="btn small" onClick={() => setImage("")}>
              Remove picture
            </button>
          </div>
        )}
        {links.length < 10 && (
          <button className="btn small" style={{ alignSelf: "flex-start" }} onClick={() => setLinks([...links, { url: "", label: "" }])}>
            Add another link
          </button>
        )}
      </div>
      <div className="field">
        <label htmlFor="item-title">What is it?</label>
        <input id="item-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Wool hiking socks" />
      </div>
      {!image && (
        <div className="field">
          <span className="fieldlabel">Icon</span>
          <div className="icons" role="group" aria-label="Icon for this item">
            <button type="button" className={`auto ${emoji === "" ? "on" : ""}`} aria-pressed={emoji === ""} onClick={() => setEmoji("")}>
              Automatic {iconFor(guessIcon(title)) && <Icon name={iconFor(guessIcon(title))!} size={20} />}
            </button>
            {ICONS.map(([e, name]) => (
              <button type="button" key={e} className={emoji === e ? "on" : ""} aria-label={name} aria-pressed={emoji === e} onClick={() => setEmoji(e)}>
                {iconFor(e) ? <Icon name={iconFor(e)!} size={22} /> : e}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="field">
        <label htmlFor="item-price">Price</label>
        <PriceInput id="item-price" value={price} onChange={setPrice} placeholder="Optional, e.g. 30.00" />
      </div>
      <div className="field">
        <span className="fieldlabel">How much do you want it?</span>
        <div className="seg">
          {(["really", "like", "idea"] as const).map((p) => (
            <button key={p} className={priority === p ? "on" : ""} onClick={() => setPriority(p)}>
              {PRIORITY_LABEL[p]}
            </button>
          ))}
        </div>
      </div>
      <details className="more" open={qty !== "1" || openEnded}>
        <summary>More than one of it?</summary>
      {!openEnded && (
        <div className="field">
          <label htmlFor="item-qty">How many?</label>
          <input id="item-qty" value={qty} onChange={(e) => setQty(e.target.value.replace(/\D/g, ""))} inputMode="numeric" />
        </div>
      )}
      <label className="check">
        <input id="item-open" type="checkbox" checked={openEnded} onChange={(e) => setOpenEnded(e.target.checked)} /> More than one person can get this (e.g. "any book by this author")
      </label>
      </details>
      {people.length > 0 && (
        <details className="more" open={only}>
          <summary>Who can see this?</summary>
          <div className="seg" role="group" aria-label="Who can see this">
            <button type="button" className={only ? "" : "on"} aria-pressed={!only} onClick={() => {
                setOnly(false);
                setError("");
              }}>
              Everyone
            </button>
            <button type="button" className={only ? "on" : ""} aria-pressed={only} onClick={() => setOnly(true)}>
              Only some people
            </button>
          </div>
          {only ? (
            <>
              {people.map((p) => (
                <label key={p.id} className="check">
                  <input type="checkbox" checked={chosen.includes(p.id)} onChange={(e) => {
                      setChosen(e.target.checked ? [...chosen, p.id] : chosen.filter((x) => x !== p.id));
                      setError("");
                    }}
                  /> {p.name}
                </label>
              ))}
              <span className="hint">The people you pick are the only ones who'll see this on your list. Everyone else won't know it's there.</span>
            </>
          ) : (
            <span className="hint">Everyone this list is shared with sees it.</span>
          )}
        </details>
      )}
      <div className="field">
        <label htmlFor="item-notes">Notes</label>
        <textarea id="item-notes" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Size M, any color except yellow" />
      </div>
      {error && <p className="error">{error}</p>}
      {item && (
        <div className="remove-zone">
          {removing ? (
            <div className="inline-confirm">
              Remove {item.title}? If someone is already getting it, they'll get an email so they can cancel it.
              <div className="actions">
                <button className="btn small danger" onClick={remove} disabled={saving}>
                  Remove
                </button>
                <button className="btn small" onClick={() => setRemoving(false)}>
                  Keep it
                </button>
              </div>
            </div>
          ) : (
            <button className="btn ghost danger" style={{ alignSelf: "flex-start" }} onClick={() => setRemoving(true)}>
              Remove from my list
            </button>
          )}
        </div>
      )}
    </Sheet>
  );
}
