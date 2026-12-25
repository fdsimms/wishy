import { useEffect, useRef, useState } from "react";
import { CATEGORIES, CATEGORY_MAX, categoryLabel, type Item, type LinkPreview, type ListView, type MaybeCategory, type Person, type Priority } from "../../../shared/types.ts";
import { api, errorText } from "../api.ts";
import { categoriesInUse } from "../viewing.ts";
import { PictureField } from "./PictureField.tsx";
import { firstLink as firstWebLink } from "../sharedLink.ts";
import { Icon, PRIORITY_LABEL, PeoplePicker, PriceInput, Sheet, filledIn, dollars, parsePrice, useToast } from "../ui.tsx";
import { iconFor } from "../wishIcon.tsx";

/** Adds an item to the owner's list, or edits one. `forName`: whose list it is, when you look after it for them. */
export function ItemSheet({ listId, item, link: startLink, category: startCategory, owner, people, partner, usedCategories, forName, onSaved, onClose }: { listId: string; item?: Item; link?: string; category?: string; owner: Person; people: Person[]; partner?: Person; usedCategories: MaybeCategory[]; forName?: string; onSaved: (v: ListView) => void; onClose: () => void }) {
  const toast = useToast();
  const yourList = forName ? `${forName}'s list` : "your list";
  const addLabel = forName ? `Add to ${yourList}` : "Add to my list";
  const [title, setTitle] = useState(item?.title ?? "");
  const [price, setPrice] = useState(dollars(item?.priceCents ?? null));
  const [category, setCategory] = useState<MaybeCategory>(item?.category ?? startCategory ?? "");
  // "Something else": the owner types a category of their own. Their other own ones on this list are offered too.
  const [typing, setTyping] = useState(false);
  const ownCategories = categoriesInUse(typing ? usedCategories : [...usedCategories, category]).filter((c) => !CATEGORIES.some((p) => p.id === c));
  const [priority, setPriority] = useState<Priority>(item?.priority ?? "like");
  const [qty, setQty] = useState(String(item?.qty ?? 1));
  const [openEnded, setOpenEnded] = useState(item?.openEnded ?? false);
  const [exact, setExact] = useState(item?.exact ?? false);
  const [notes, setNotes] = useState(item?.notes ?? "");
  // Each link keeps its name, so editing an item doesn't lose a name the owner gave it.
  const [links, setLinks] = useState(item?.links.length ? item.links.map((l) => ({ ...l })) : [{ url: startLink ?? "", label: "" }]);
  // Who sees it: everyone the list is shared with, or only the people picked here. An item already kept
  // from some people starts with them picked.
  const [only, setOnly] = useState(item?.onlyFor !== undefined);
  const [chosen, setChosen] = useState<string[]>(item?.onlyFor?.map((p) => p.id) ?? []);
  const [image, setImage] = useState(item?.image ?? "");
  // A draft is still being worked out: only you see it, until you add it to your list.
  const [draft, setDraft] = useState(item?.draft ?? false);
  // An item on a partner's list too. Who sees it and whether it's a draft belong to the list it began on.
  const hosted = item?.shared?.hosted !== false;
  const [shareIt, setShareIt] = useState(!!item?.shared);
  const canShareHere = hosted && !!partner;
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [filling, setFilling] = useState(false);
  const [fillNote, setFillNote] = useState("");
  const [filled, setFilled] = useState(false);
  /** What a page filled in last, so another link can replace it without replacing what they typed themselves. */
  const fromPage = useRef({ title: "", price: "", image: "" });
  const [moreOpen, setMoreOpen] = useState(!!item?.draft || only);
  const [warned, setWarned] = useState(false);
  const firstLink = useRef("");
  firstLink.current = links[0]?.url ?? "";

  /**
   * Reads the first link's page for a name, price and picture. Ignored if the link changed while it was reading.
   * What they've typed themselves stays, unless they asked for the page's (`replace`).
   */
  const fillIn = async (url: string, replace = false) => {
    setFilling(true);
    setFillNote("");
    setFilled(false);
    try {
      const p = await api<LinkPreview>("POST", "/api/preview", { url });
      if (firstLink.current.trim() !== url) return;
      const page = { title: p.title, price: dollars(p.priceCents ?? null), image: p.image ?? "" };
      const last = fromPage.current;
      const from = (now: string, was: string, next: string) => (next && (replace || !now.trim() || now === was) ? next : now);
      setTitle((now) => from(now, last.title, page.title));
      setPrice((now) => from(now, last.price, page.price));
      setImage((now) => from(now, last.image, page.image));
      fromPage.current = page;
      setFilled(true);
      setFillNote(p.priceCents == null ? "The name is filled in. The page didn't list a price, so add one yourself." : p.image ? "The name, price and picture are filled in." : "The name and price are filled in.");
    } catch (e) {
      if (firstLink.current.trim() === url) setFillNote(errorText(e));
    } finally {
      setFilling(false);
    }
  };

  // A link is read as soon as it's pasted, or sent from another app (sharedLink.ts). Not on a wish that's already
  // there, whose name and price someone chose: there it's a button.
  useEffect(() => {
    if (startLink && !item) fillIn(startLink);
  }, []);

  // A change someone getting this would care about. Typos in other fields don't count.
  const changed =
    !!item && !item.draft && !draft &&
    (title.trim() !== item.title ||
      notes.trim() !== item.notes.trim() ||
      parsePrice(price) !== item.priceCents ||
      exact !== item.exact ||
      openEnded !== item.openEnded ||
      (!openEnded && (Number(qty) || 1) !== item.qty) ||
      links.filter((l) => l.url.trim()).map((l) => l.url.trim()).join("\n") !== item.links.map((l) => l.url).join("\n"));
  // Only someone who may see gifts is told whether this one was bought. Everyone else gets the same general note.
  const claims = item?.claims;
  const bought = claims?.some((c) => c.status === "bought");
  const warn = changed && !!claims?.length;

  const save = async () => {
    if (warn && !warned) return setWarned(true);
    if (!filledIn(title, "item-title", "Give it a name first.", setError)) return;
    const priceCents = parsePrice(price);
    if (priceCents === undefined) return setError("That doesn't look like a price. Try 30 or 29.99.");
    if (only && !chosen.length) return setError("Pick at least one person, or choose Everyone.");
    setSaving(true);
    setError("");
    const body = {
      title,
      priceCents,
      priority,
      category,
      qty: openEnded ? 1 : Number(qty) || 1,
      openEnded,
      exact,
      notes,
      image,
      // Icons aren't picked anymore; an item keeps the one it had.
      emoji: item?.emoji ?? "",
      ...(hosted ? { audience: only ? chosen : null, draft } : {}),
      ...(canShareHere || (hosted && item?.shared) ? { sharedWithPartner: canShareHere && shareIt } : {}),
      // A link whose address changed gets a fresh name from its site.
      links: links.filter((l) => l.url.trim()).map((l) => ({ url: l.url.trim(), label: item?.links.some((o) => o.url === l.url && o.label === l.label) ? l.label : "" })),
    };
    try {
      onSaved(await api<ListView>(item ? "PATCH" : "POST", item ? `/api/items/${item.id}` : `/api/lists/${listId}/items`, body));
      toast(draft ? (item?.draft ? "Draft saved" : "Saved as a draft") : item?.draft ? `Added to ${yourList}` : item ? "Saved" : shareIt && partner ? `Added to ${yourList} and ${partner.name}'s` : `Added to ${yourList}`);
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
      title={item ? "Edit wish" : "Add a wish"}
      onClose={onClose}
      action={
        <button className="btn primary" onClick={save} disabled={saving}>
          {saving ? "Saving…" : warn && warned ? "Save anyway" : draft ? "Save draft" : item?.draft ? addLabel : item ? "Save" : addLabel}
        </button>
      }
    >
      <div className="field">
        <label htmlFor="item-link-0">{item ? "Link (optional)" : "Paste a link (optional)"}</label>
        <input
          id="item-link-0"
          inputMode="url"
          value={links[0].url}
          onChange={(e) => {
            setLink(0, e.target.value);
            setFilled(false);
            setFillNote("");
          }}
          onPaste={(e) => {
            const url = firstWebLink(e.clipboardData.getData("text"));
            if (!url) return;
            e.preventDefault();
            setLink(0, url);
            firstLink.current = url;
            if (!item) fillIn(url);
          }}
          onBlur={() => {
            const url = links[0].url.trim();
            // Typed rather than pasted: read once they've moved on, if nothing's been said about it yet.
            if (!item && /^https?:\/\/\S+\.\S+/.test(url) && !title.trim() && !filling && !fillNote) fillIn(url);
          }}
          placeholder="e.g. https://etsy.com/..."
        />
        {filling ? (
          <span className="filled waiting" role="status">
            Reading the page…
          </span>
        ) : (
          fillNote && (
            <span className="filled" role="status">
              {filled && <Icon name="check" size={18} weight={2.4} />} {fillNote}
            </span>
          )
        )}
        {item && links[0].url.trim() && !filling && (
          <button className="btn ghost start" onClick={() => fillIn(links[0].url.trim(), true)}>
            Fill in from this link
          </button>
        )}
      </div>
      <div className="fieldrow pictured">
        <div className="field">
          <label htmlFor="item-title">What is it?</label>
          <input id="item-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Wool hiking socks" />
        </div>
        <PictureField owner={owner} icon={iconFor(title, category)} image={image} onChange={setImage} />
      </div>
      <div className="fieldrow tops">
        <div className="field narrow">
          <label htmlFor="item-price">Price (optional)</label>
          <PriceInput id="item-price" value={price} onChange={setPrice} placeholder="e.g. 30.00" />
        </div>
        <div className="field">
          <label htmlFor="item-notes">Notes (optional)</label>
          <textarea id="item-notes" rows={1} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Size M" />
        </div>
      </div>
      <div className="field">
        <span className="fieldlabel">How much do you want it?</span>
        <div className="seg" role="group" aria-label="How much do you want it?">
          {(["really", "like", "idea"] as const).map((p) => (
            <button key={p} className={priority === p ? "on" : ""} aria-pressed={priority === p} onClick={() => setPriority(p)}>
              {PRIORITY_LABEL[p]}
            </button>
          ))}
        </div>
      </div>
      <details className="more choices" open={moreOpen} onToggle={(e) => setMoreOpen(e.currentTarget.open)}>
        <summary>
          <span>
            More choices
            <span className="moresub">How many, who can see it, keep it as a draft</span>
          </span>
        </summary>
        <div className="field">
          <label htmlFor="item-category">What kind of thing is it? (optional)</label>
          <select
            id="item-category"
            value={typing ? "__own__" : category}
            onChange={(e) => {
              const typed = e.target.value === "__own__";
              setTyping(typed);
              setCategory(typed ? "" : e.target.value);
            }}
          >
            <option value="">No category</option>
            {CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
            {ownCategories.map((c) => (
              <option key={c} value={c}>
                {categoryLabel(c)}
              </option>
            ))}
            <option value={"__own__"}>Something else (type your own)</option>
          </select>
          {typing && <input id="item-category-own" aria-label="Your own category" value={category} maxLength={CATEGORY_MAX} placeholder="e.g. Records" onChange={(e) => setCategory(e.target.value)} autoFocus />}
        </div>
        <div className="field">
          <span className="fieldlabel">Other places to buy it (optional)</span>
          {links.slice(1).map((l, n) => (
            <div className="row" key={n + 1}>
              <input aria-label={`Link ${n + 2}`} className="grow" inputMode="url" value={l.url} onChange={(e) => setLink(n + 1, e.target.value)} placeholder="https://" />
              <button className="btn ghost danger" onClick={() => setLinks(links.filter((_, j) => j !== n + 1))}>
                Remove
              </button>
            </div>
          ))}
          {links.length < 10 && (
            <button className="btn small start" onClick={() => setLinks([...links, { url: "", label: "" }])}>
              Add another link
            </button>
          )}
        </div>
        {item?.shared && !hosted && (
          <p className="hint">
            This wish is also on {item.shared.with.name}'s list, so a change here shows on both. {item.shared.with.name} decides who else can see it.
          </p>
        )}
        {canShareHere && partner && (
          <div className="field">
            <label className="check">
              <input id="item-share" type="checkbox" checked={shareIt} disabled={!shareIt && (draft || only)} onChange={(e) => setShareIt(e.target.checked)} /> Also put this on {partner.name}'s list
            </label>
            <span className="hint">
              {shareIt
                ? `It's on both lists. Once someone is getting it, both lists show that, and neither of you sees who until the day your own list shows you what you were given.`
                : draft || only
                  ? "Not available for a draft or a wish kept for only some people."
                  : `So it only gets bought once. ${partner.name} can change it too.`}
            </span>
          </div>
        )}
        {hosted && (
          <div className="field">
            <label className="check">
              <input id="item-draft" type="checkbox" checked={draft} disabled={shareIt} onChange={(e) => setDraft(e.target.checked)} /> I'm still deciding. Keep this as a draft.
            </label>
            <span className="hint">
              {draft
                ? `${forName ? "Only the people who look after the list" : "Only you"} can see a draft. Nobody else knows it's there. Uncheck this when you want it on ${yourList}.`
                : `A draft stays off ${yourList}, so nobody can see it or get it yet.`}
            </span>
          </div>
        )}
        <div className="field">
          <label className="check">
            <input
              id="item-exact"
              type="checkbox"
              checked={exact}
              onChange={(e) => {
                setExact(e.target.checked);
                if (e.target.checked) setOpenEnded(false);
              }}
            />{" "}
            I only want this exact one
          </label>
          <span className="hint">Use the notes and link to say which one (the model, color or size). People will see "Please don't swap it for something similar."</span>
        </div>
        <div className="settings-block">
          <span className="fieldlabel">More than one of it?</span>
          <div className="field">
            <label htmlFor="item-qty">How many?</label>
            <input
              id="item-qty"
              value={openEnded ? "" : qty}
              onChange={(e) => setQty(e.target.value.replace(/\D/g, ""))}
              inputMode="numeric"
              disabled={openEnded}
              aria-describedby={openEnded ? "item-qty-hint" : undefined}
            />
            {openEnded && <span className="hint" id="item-qty-hint">Not needed. Any number of people can get this.</span>}
          </div>
          <label className="check">
            <input id="item-open" type="checkbox" checked={openEnded} onChange={(e) => {
              setOpenEnded(e.target.checked);
              if (e.target.checked) setExact(false);
            }} /> More than one person can get this (e.g. "any book by this author")
          </label>
        </div>
        {hosted && people.length > 0 && (
          <div className="settings-block">
            <span className="fieldlabel">Who can see this?</span>
            <div className="seg" role="group" aria-label="Who can see this">
              <button
                type="button"
                className={only ? "" : "on"}
                aria-pressed={!only}
                onClick={() => {
                  setOnly(false);
                  setError("");
                }}
              >
                Everyone
              </button>
              <button type="button" className={only ? "on" : ""} aria-pressed={only} disabled={shareIt} onClick={() => setOnly(true)}>
                Only some people
              </button>
            </div>
            {only ? (
              <>
                <PeoplePicker
                  label="Who can see this"
                  people={people}
                  chosen={chosen}
                  onToggle={(id, on) => {
                    setChosen(on ? [...chosen, id] : chosen.filter((x) => x !== id));
                    setError("");
                  }}
                />
                <span className="hint">The people you pick are the only ones who'll see this on {yourList}. Everyone else won't know it's there.</span>
              </>
            ) : (
              <span className="hint">Everyone this list is shared with sees it.</span>
            )}
          </div>
        )}
      </details>
      {changed && !claims && <p className="hint">If anyone has already chosen this, they'll get an email about your change.</p>}
      {warn && warned && (
        <div className="inline-confirm" role="alert">
          {bought ? "Someone already got this." : "Someone is already getting this."} If you change it, they'll get an email about it.
        </div>
      )}
      {error && <p className="error">{error}</p>}
      {item && (
        <div className="remove-zone">
          {removing ? (
            <div className="inline-confirm">
              {item.shared
                ? `Take ${item.title} off ${yourList}? It stays on ${item.shared.with.name}'s list, and anyone who is getting it keeps their gift.`
                : `Remove ${item.title}? If someone is already getting it, they'll get an email so they can cancel it.`}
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
            <button className="btn ghost danger start" onClick={() => setRemoving(true)}>
              {forName ? `Remove from ${yourList}` : "Remove from my list"}
            </button>
          )}
        </div>
      )}
    </Sheet>
  );
}
