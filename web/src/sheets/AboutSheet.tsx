import { useState } from "react";
import { PRONOUNS, PRONOUN_LABELS, type Pronouns } from "../../../shared/pronouns.ts";
import { ABOUT_FIELDS, type About, type AboutKey } from "../../../shared/types.ts";
import { api, errorText } from "../api.ts";
import { Sheet, useToast } from "../ui.tsx";

// A person's sizes and what they like and don't, so whoever is getting them a gift can pick one that fits.
// Everyone who sees one of their lists sees it. It holds nothing about gifts. The fields are ABOUT_FIELDS.

export const saysAnything = (a: About | undefined) => !!a && ABOUT_FIELDS.some((f) => a[f.key]);

/** What someone has said about themselves: short answers side by side, longer ones across. */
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

/** The short answers as sentences ("Shirt M. Shoes 8."), to read at a glance above someone's wishes. */
const inShort = (about: About) =>
  ABOUT_FIELDS.filter((f) => f.group === "sizes" && f.key !== "sizes" && about[f.key])
    .map((f) => `${f.label} ${about[f.key]}.`)
    .join(" ");

/** Above the wishes on someone else's list: their sizes at a glance, opening in place to everything they've said. */
export function AboutFold({ about, name }: { about: About; name: string }) {
  if (!saysAnything(about)) return null;
  return (
    <details className="more">
      <summary>
        <span>
          {name}'s sizes and likes
          {inShort(about) && <span className="moresub">{inShort(about)}</span>}
        </span>
      </summary>
      <AboutLines about={about} />
    </details>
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
