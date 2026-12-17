import { useState } from "react";
import { PRONOUNS, PRONOUN_LABELS, type Pronouns } from "../../../shared/pronouns.ts";
import { ABOUT_FIELDS, type About, type AboutKey } from "../../../shared/types.ts";
import { api, errorText } from "../api.ts";
import { Icon, Sheet, useToast } from "../ui.tsx";

// A person's sizes and what they like and don't, so whoever is getting them a gift can pick one that fits.
// Everyone who sees one of their lists sees it. It holds nothing about gifts. The fields are ABOUT_FIELDS.

export const saysAnything = (a: About | undefined) => !!a && ABOUT_FIELDS.some((f) => a[f.key]);

/** What someone has said about themselves: short answers side by side, longer ones across the card. */
export function AboutLines({ about }: { about: About }) {
  return (
    <dl className="about">
      {ABOUT_FIELDS.filter((f) => about[f.key]).map((f) => (
        <div key={f.key} className={"long" in f ? "wide" : undefined}>
          <dt>{f.label}</dt>
          <dd>{about[f.key]}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * On a list: the person's sizes and likes. Whoever can change them (the person, or someone who looks after
 * their list) gets a button to; everyone else sees it only once something has been said, folded into one
 * row above the wishes that opens in place, the same as on Your shopping. Open, it was most of the first
 * screen on a phone, ahead of every wish.
 */
export function AboutCard({ about, name, own, editable, onEdit }: { about: About; name: string; own: boolean; editable: boolean; onEdit: () => void }) {
  const said = saysAnything(about);
  if (!said && !editable) return null;
  if (!editable)
    return (
      <details className="more">
        <summary>{name}'s sizes and likes</summary>
        <AboutLines about={about} />
      </details>
    );
  // Nothing said yet, and it's optional: one row, not a card the size of the list itself.
  if (!said)
    return (
      <div className="group">
        <button className="listcard" onClick={onEdit}>
          <span className="iconchip small" aria-hidden="true">
            <Icon name="pencil" size={16} />
          </span>
          <span className="meta">
            <span className="rowtitle">{own ? "Add your sizes and likes" : `Add ${name}'s sizes and likes`}</span>
            <span className="sub">{own ? "So people can pick gifts that fit. Everyone you share your list with sees this." : "So people can pick gifts that fit."}</span>
          </span>
          <Icon name="chevron-right" className="chev" size={18} />
        </button>
      </div>
    );
  return (
    <div className="card stack">
      <div className="row">
        <h3 className="spacer">{own ? "Your sizes and likes" : `${name}'s sizes and likes`}</h3>
        {editable && (
          <button className="btn ghost small" onClick={onEdit}>
            Change
          </button>
        )}
      </div>
      <AboutLines about={about} />
    </div>
  );
}

export function AboutSheet({ personId, name, own, about, pronouns, onSaved, onClose }: { personId: string; name: string; own: boolean; about: About; pronouns: Pronouns; onSaved: () => void; onClose: () => void }) {
  const toast = useToast();
  const [value, setValue] = useState<About>(about);
  const [pron, setPron] = useState<Pronouns>(pronouns);
  const [error, setError] = useState("");
  const set = (key: AboutKey) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setValue({ ...value, [key]: e.target.value });
  const field = (f: (typeof ABOUT_FIELDS)[number]) => (
    <div className={`field ${"long" in f ? "" : "short"}`} key={f.key}>
      <label htmlFor={`about-${f.key}`}>{f.label}</label>
      {"long" in f ? (
        <textarea id={`about-${f.key}`} rows={2} value={value[f.key]} onChange={set(f.key)} placeholder={f.hint} />
      ) : (
        <input id={`about-${f.key}`} value={value[f.key]} onChange={set(f.key)} placeholder={f.hint} />
      )}
    </div>
  );
  const save = async () => {
    try {
      await api("PUT", `/api/people/${personId}/about`, { ...value, pronouns: pron });
      toast("Saved");
      onSaved();
      onClose();
    } catch (e) {
      setError(errorText(e));
    }
  };
  return (
    <Sheet
      title={own ? "Your sizes and likes" : `${name}'s sizes and likes`}
      onClose={onClose}
      action={
        <button className="btn primary" onClick={save}>
          Save
        </button>
      }
    >
      <p className="hint">Everyone who can see {own ? "your" : `${name}'s`} list sees this. Leave anything blank.</p>
      <div className="field">
        <label htmlFor="about-pronouns">{own ? "Your pronouns" : `${name}'s pronouns`}</label>
        <select id="about-pronouns" value={pron} onChange={(e) => setPron(e.target.value as Pronouns)}>
          {PRONOUNS.map((p) => (
            <option key={p} value={p}>
              {PRONOUN_LABELS[p]}
            </option>
          ))}
        </select>
        <p className="hint">{own ? "Wishy uses these when it writes about you, like in emails." : `Wishy uses these when it writes about ${name}, like in emails.`}</p>
      </div>
      <h4 className="about-group">Sizes</h4>
      <div className="about-fields">{ABOUT_FIELDS.filter((f) => f.group === "sizes").map(field)}</div>
      <h4 className="about-group">Likes</h4>
      <div className="about-fields">{ABOUT_FIELDS.filter((f) => f.group === "likes").map(field)}</div>
      {ABOUT_FIELDS.filter((f) => f.group === "avoid").map(field)}
      {error && <p className="error">{error}</p>}
    </Sheet>
  );
}
