import { useEffect, useRef, useState } from "react";
import { CATEGORIES, CATEGORY_MAX, categoryLabel, type Item, type LinkPreview, type ListView, type MaybeCategory, type Occasion, type Person, type Priority } from "../../../shared/types.ts";
import { api, errorText } from "../api.ts";
import { categoriesInUse } from "../viewing.ts";
import { PictureField } from "./PictureField.tsx";
import { PRIORITY_LABEL, PeoplePicker, PriceInput, Sheet, filledIn, dollars, parsePrice, useToast } from "../ui.tsx";

/** Adds an item to the owner's list, or edits one. `forName`: whose list it is, when you look after it for them. */
export function ItemSheet({ listId, listTitle, occasions, item, link: startLink, category: startCategory, people, partner, usedCategories, forName, onSaved, onClose }: { listId: string; listTitle: string; occasions: Occasion[]; item?: Item; link?: string; category?: string; people: Person[]; partner?: Person; usedCategories: MaybeCategory[]; forName?: string; onSaved: (v: ListView) => void; onClose: () => void }) {
  const toast = useToast();
  const yourList = forName ? `${forName}'s list` : "your list";
  const addLabel = forName ? `Add to ${yourList}` : "Add to my list";
  const [title, setTitle] = useState(item?.title ?? "");
  const [price, setPrice] = useState(dollars(item?.priceCents ?? null));
  const [category, setCategory] = useState<MaybeCategory>(item?.category ?? startCategory ?? "");
  // "Something else": the owner types a category of their own. Their other own ones on this list are offered too.
  const [typing, setTyping] = useState(false);
  const ownCategories = categoriesInUse(typing ? usedCategories : [...usedCategories, category]).filter((c) => !CATEGORIES.some((p) => p.id === c));
  const [occasion, setOccasion] = useState(item?.occasion ?? (occasions.length ? "any" : ""));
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
  // An item on a partner's list too. Who sees it, whether it's a draft and what it's for belong to the list it began on.
  const hosted = item?.shared?.hosted !== false;
  const [shareIt, setShareIt] = useState(!!item?.shared);
  const canShareHere = hosted && !!partner && !occasions.length;
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [filling, setFilling] = useState(false);
  const [fillNote, setFillNote] = useState("");
  const [warned, setWarned] = useState(false);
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

  // A link sent from another app (sharedLink.ts) is read right away, as if "Fill in" had been tapped.
  useEffect(() => {
    if (startLink && !item) fillIn();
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
      // Only said when the list has other occasions, so an item's occasion is never changed by accident.
      ...(occasions.length && hosted ? { occasion } : {}),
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
      title={item ? "Edit item" : "Add something"}
      onClose={onClose}
      action={
        <button className="btn primary" onClick={save} disabled={saving}>
          {saving ? "Saving…" : warn && warned ? "Save anyway" : draft ? "Save draft" : item?.draft ? addLabel : item ? "Save" : addLabel}
        </button>
      }
    >
      <div className="field">
        <label htmlFor="item-title">What is it?</label>
        <input id="item-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Wool hiking socks" />
      </div>
      {occasions.length > 0 && (
        <div className="field">
          <label htmlFor="item-occasion">What is it for?</label>
          <select id="item-occasion" value={occasion} onChange={(e) => setOccasion(e.target.value)}>
            <option value="any">Either day. Whoever gives it chooses.</option>
            <option value="">{listTitle}</option>
            {occasions.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
          <span className="hint">You see who got you what on each date you set in Edit list. For "either day", you see each gift on the day its giver chose.</span>
        </div>
      )}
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
        <span className="hint">It lets people show just one kind of thing, like all the books.</span>
      </div>
      <div className="field">
        <label htmlFor="item-link-0">Where to buy it (optional)</label>
        <span className="hint">Paste a link, then tap "Fill in" to copy the name, price and picture from the store's page.</span>
        {links.map((l, i) => (
          <div className="row" key={i}>
            <input
              id={`item-link-${i}`}
              aria-label={i ? `Link ${i + 1}` : undefined}
              className="grow"
              inputMode="url"
              value={l.url}
              onChange={(e) => setLink(i, e.target.value)}
              placeholder="https://"
            />
            {links.length > 1 && (
              <button className="btn ghost small danger" onClick={() => setLinks(links.filter((_, j) => j !== i))}>
                Remove
              </button>
            )}
          </div>
        ))}
        <div className="actions">
          {links[0]?.url.trim() && (
            <button className="btn small" onClick={fillIn} disabled={filling}>
              {filling ? "Reading the page…" : "Fill in"}
            </button>
          )}
          {links.length < 10 && links[links.length - 1]?.url.trim() && (
            <button className="btn ghost small" onClick={() => setLinks([...links, { url: "", label: "" }])}>
              Add another link
            </button>
          )}
        </div>
        {fillNote && <span className="hint">{fillNote}</span>}
      </div>
      <PictureField image={image} onChange={setImage} />
      <div className="field">
        <label htmlFor="item-price">Price (optional)</label>
        <PriceInput id="item-price" value={price} onChange={setPrice} placeholder="e.g. 30.00" />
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
      <div className="field">
        <label htmlFor="item-notes">Notes</label>
        <textarea id="item-notes" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Size M, any color except yellow" />
      </div>
      {item?.shared && !hosted && (
        <p className="hint">
          This item is also on {item.shared.with.name}'s list, so a change here shows on both. {item.shared.with.name} decides who else can see it.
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
                ? "Not available for a draft or an item kept for only some people."
                : `So it only gets bought once. ${partner.name} can change it too.`}
          </span>
        </div>
      )}
      {hosted && (
      <div className="field">
        <label className="check">
          <input id="item-draft" type="checkbox" checked={draft} disabled={shareIt} onChange={(e) => setDraft(e.target.checked)} /> I'm still deciding. Keep this as a draft.
        </label>
        <span className="hint">{draft
            ? `${forName ? "Only the people who look after the list" : "Only you"} can see a draft. Nobody else knows it's there. Uncheck this when you want it on ${yourList}.`
            : `A draft stays off ${yourList}, so nobody can see it or get it yet.`}</span>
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
      <details className="more" open={qty !== "1" || openEnded}>
        <summary>More than one of it?</summary>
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
      </details>
      {hosted && people.length > 0 && (
        <details className="more" open={only}>
          <summary>Who can see this?</summary>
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
        </details>
      )}
      {changed && !claims && <p className="hint">If anyone has already chosen this, they'll get an email about your change.</p>}
      {warn && warned && (
        <div className="inline-confirm" role="alert">
          {bought ? "Someone has already bought this." : "Someone is already getting this."} If you change it, they'll get an email about it.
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
