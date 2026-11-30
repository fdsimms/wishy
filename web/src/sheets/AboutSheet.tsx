import { useState } from "react";
import type { About } from "../../../shared/types.ts";
import { api, errorText } from "../api.ts";
import { Sheet, useToast } from "../ui.tsx";

// A person's sizes and what they like and don't, so whoever is getting them a gift can pick one that fits.
// Everyone who sees one of their lists sees it. It holds nothing about gifts.

const ROWS: { key: keyof About; label: string }[] = [
  { key: "sizes", label: "Sizes" },
  { key: "likes", label: "Likes" },
  { key: "avoid", label: "Please don't get" },
];

export const saysAnything = (a: About | undefined) => !!a && !!(a.sizes || a.likes || a.avoid);

/** What someone has said about themselves, as a few short lines. */
export function AboutLines({ about }: { about: About }) {
  return (
    <dl className="about">
      {ROWS.filter((r) => about[r.key]).map((r) => (
        <div key={r.key}>
          <dt>{r.label}</dt>
          <dd>{about[r.key]}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * On a list: the person's sizes and likes. Whoever can change them (the person, or someone who looks after
 * their list) gets a button to; everyone else sees it only once something has been said.
 */
export function AboutCard({ about, name, own, editable, onEdit }: { about: About; name: string; own: boolean; editable: boolean; onEdit: () => void }) {
  const said = saysAnything(about);
  if (!said && !editable) return null;
  return (
    <div className="card stack">
      <div className="row">
        <h3 className="spacer">{own ? "Your sizes and likes" : `${name}'s sizes and likes`}</h3>
        {editable && said && (
          <button className="btn ghost small" onClick={onEdit}>
            Change
          </button>
        )}
      </div>
      {said ? (
        <AboutLines about={about} />
      ) : (
        <>
          <p className="hint">
            {own ? "Add your sizes and what you like, so people can pick gifts that fit. Everyone you share your list with sees this." : `Add ${name}'s sizes and what they like, so people can pick gifts that fit.`}
          </p>
          <button className="btn small start" onClick={onEdit}>
            Add sizes and likes
          </button>
        </>
      )}
    </div>
  );
}

export function AboutSheet({ personId, name, own, about, onSaved, onClose }: { personId: string; name: string; own: boolean; about: About; onSaved: () => void; onClose: () => void }) {
  const toast = useToast();
  const [value, setValue] = useState<About>(about);
  const [error, setError] = useState("");
  const set = (key: keyof About) => (e: React.ChangeEvent<HTMLTextAreaElement>) => setValue({ ...value, [key]: e.target.value });
  const save = async () => {
    try {
      await api("PUT", `/api/people/${personId}/about`, value);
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
        <label htmlFor="about-sizes">Sizes</label>
        <textarea id="about-sizes" rows={2} value={value.sizes} onChange={set("sizes")} placeholder="e.g. Shirt M, pants 32 x 30, shoes 9" />
      </div>
      <div className="field">
        <label htmlFor="about-likes">{own ? "Things you like" : "Things they like"}</label>
        <textarea id="about-likes" rows={2} value={value.likes} onChange={set("likes")} placeholder="e.g. Green, birds, mystery novels" />
      </div>
      <div className="field">
        <label htmlFor="about-avoid">Please don't get</label>
        <textarea id="about-avoid" rows={2} value={value.avoid} onChange={set("avoid")} placeholder="e.g. Mugs, candles. I'm allergic to wool." />
      </div>
      {error && <p className="error">{error}</p>}
    </Sheet>
  );
}
