import { useState } from "react";
import { PAPERS, RIBBONS, wrappingOf, type PaperId, type RibbonId } from "../../../shared/papers.ts";
import type { Person } from "../../../shared/types.ts";
import { api, errorText } from "../api.ts";
import { NameTag, PaperFill, RIBBON_COLOR, WrappedFill } from "../papers.tsx";
import { Sheet, useToast } from "../ui.tsx";

/** Picks someone's wrapping paper and ribbon: your own, or (`own` false) for someone whose list you look after. */
export function PaperSheet({ person, own, onSaved, onClose }: { person: Person; own: boolean; onSaved: () => void; onClose: () => void }) {
  const toast = useToast();
  const now = wrappingOf(person);
  const [paper, setPaper] = useState<PaperId>(now.paper);
  const [ribbon, setRibbon] = useState<RibbonId>(now.ribbon);
  /** They chose a ribbon themselves, so another paper doesn't bring its own. */
  const [tied, setTied] = useState(false);
  const [error, setError] = useState("");
  const save = async () => {
    try {
      await api("PUT", `/api/people/${person.id}/paper`, { paper, ribbon });
      toast(own ? "That's your paper now" : `That's ${person.name}'s paper now`);
      onSaved();
      onClose();
    } catch (e) {
      setError(errorText(e));
    }
  };
  return (
    <Sheet
      title={own ? "Your wrapping paper" : `${person.name}'s wrapping paper`}
      onClose={onClose}
      action={
        <button className="btn primary" onClick={save}>
          Use this paper
        </button>
      }
    >
      <p className="lede">{own ? "It's on your list, and on the gifts people get you." : `It's on ${person.name}'s list, and on the gifts people get them.`}</p>
      <div className="paperpreview">
        <WrappedFill paper={paper} ribbon={ribbon} x={72} y={46} band={26} bow={92} />
        <NameTag size="sm">{person.name}</NameTag>
      </div>
      <div className="field">
        <span className="fieldlabel">Paper</span>
        <div className="paperpick" role="group" aria-label="Paper">
          {PAPERS.map((p) => (
            <button
              key={p.id}
              type="button"
              aria-label={p.label}
              aria-pressed={p.id === paper}
              onClick={() => {
                setPaper(p.id);
                if (!tied) setRibbon(p.ribbon);
              }}
            >
              <span>
                <PaperFill paper={p.id} />
              </span>
            </button>
          ))}
        </div>
      </div>
      <div className="field">
        <span className="fieldlabel">Ribbon</span>
        <div className="ribbonpick" role="group" aria-label="Ribbon">
          {RIBBONS.map((r) => (
            <button
              key={r.id}
              type="button"
              aria-label={r.label}
              aria-pressed={r.id === ribbon}
              onClick={() => {
                setRibbon(r.id);
                setTied(true);
              }}
            >
              <span style={{ background: RIBBON_COLOR[r.id] }} />
            </button>
          ))}
        </div>
      </div>
      {error && <p className="error">{error}</p>}
    </Sheet>
  );
}
