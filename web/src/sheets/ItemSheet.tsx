import { useRef, useState } from "react";
import type { Item, LinkPreview, ListView, Priority } from "../../../shared/types.ts";
import { api, errorText } from "../api.ts";
import { PRIORITY_LABEL, Sheet, filledIn, dollars, parsePrice, useToast } from "../ui.tsx";

/** Adds an item to the owner's list, or edits one. */
export function ItemSheet({ listId, item, onSaved, onClose }: { listId: string; item?: Item; onSaved: (v: ListView) => void; onClose: () => void }) {
  const toast = useToast();
  const [title, setTitle] = useState(item?.title ?? "");
  const [price, setPrice] = useState(dollars(item?.priceCents ?? null));
  const [priority, setPriority] = useState<Priority>(item?.priority ?? "like");
  const [qty, setQty] = useState(String(item?.qty ?? 1));
  const [openEnded, setOpenEnded] = useState(item?.openEnded ?? false);
  const [notes, setNotes] = useState(item?.notes ?? "");
  // Each link keeps its name, so editing an item doesn't lose a name the owner gave it.
  const [links, setLinks] = useState(item?.links.length ? item.links.map((l) => ({ ...l })) : [{ url: "", label: "" }]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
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
      if (p.priceCents != null) setPrice(String(p.priceCents / 100));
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
    setSaving(true);
    setError("");
    const body = {
      title,
      priceCents,
      priority,
      qty: openEnded ? 1 : Number(qty) || 1,
      openEnded,
      notes,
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
            {filling ? "Reading the page…" : "Fill in the name and price from this link"}
          </button>
        )}
        {fillNote && <span className="hint">{fillNote}</span>}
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
      <div className="field">
        <label htmlFor="item-price">Price</label>
        <input id="item-price" value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal" placeholder="e.g. 30" />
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
      {!openEnded && (
        <div className="field">
          <label htmlFor="item-qty">How many?</label>
          <input id="item-qty" value={qty} onChange={(e) => setQty(e.target.value.replace(/\D/g, ""))} inputMode="numeric" />
        </div>
      )}
      <label className="check">
        <input id="item-open" type="checkbox" checked={openEnded} onChange={(e) => setOpenEnded(e.target.checked)} /> More than one person can get this (e.g. "any book by this author")
      </label>
      <div className="field">
        <label htmlFor="item-notes">Notes</label>
        <textarea id="item-notes" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Size M, any color except yellow" />
      </div>
      {error && <p className="error">{error}</p>}
    </Sheet>
  );
}
