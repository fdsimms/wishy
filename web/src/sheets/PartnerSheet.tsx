import { useEffect, useState } from "react";
import type { HomeView, Partner, Person } from "../../../shared/types.ts";
import { api, errorText } from "../api.ts";
import { Avatar, Icon, PeoplePicker, Sheet, useToast } from "../ui.tsx";

// A partner is one person you put items on both lists with, like a husband or wife. One of you asks and the
// other says yes. Then either of you can choose "Also put this on their list" when adding or editing an item.

type Answer = { partner: Partner | null };

/** Asks someone you share lists with to be your partner. */
export function PickPartnerSheet({ onDone, onClose }: { onDone: () => void; onClose: () => void }) {
  const toast = useToast();
  const [people, setPeople] = useState<Person[] | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api<(Person & { kept?: true })[]>("GET", "/api/people").then((p) => setPeople(p.filter((x) => !x.kept)), (e) => setError(errorText(e)));
  }, []);
  const ask = async () => {
    if (!chosen) return setError("Pick who to ask first.");
    try {
      await api<Answer>("POST", "/api/partner", { personId: chosen });
      toast("Asked. They need to say yes before anything is shared.");
      onDone();
      onClose();
    } catch (e) {
      setError(errorText(e));
    }
  };
  return (
    <Sheet
      title="Share wishes with a partner"
      onClose={onClose}
      action={
        <button className="btn primary" onClick={ask}>
          Ask them
        </button>
      }
    >
      <p className="hint">
        Pick someone you share lists with, like your husband or wife. Once they say yes, either of you can put a wish on both your lists, so it only gets bought once.
        Neither of you sees who is getting what before the day your own list shows you what you were given.
      </p>
      {people && people.length === 0 && <p className="hint">You don't share lists with anyone yet. Share your list with them first, then come back.</p>}
      {people && people.length > 0 && (
        <PeoplePicker
          label="Who to ask"
          people={people}
          chosen={chosen ? [chosen] : []}
          onToggle={(id, on) => {
            setChosen(on ? id : null);
            setError("");
          }}
        />
      )}
      {error && <p className="error">{error}</p>}
    </Sheet>
  );
}

/** At the top of Home for the person who was asked: the request, with Accept and No thanks. */
export function PartnerRequest({ partner, onChanged }: { partner?: Partner; onChanged: () => void }) {
  const toast = useToast();
  const [error, setError] = useState("");
  if (partner?.state !== "invited") return null;
  const name = partner.person.name;
  const answer = async (accept: boolean) => {
    setError("");
    try {
      if (accept) await api<Answer>("POST", "/api/partner/accept");
      else await api<Answer>("DELETE", "/api/partner");
      toast(accept ? `You and ${name} can share wishes now` : `You said no to ${name}. Nothing is shared.`);
      onChanged();
    } catch (e) {
      setError(errorText(e));
    }
  };
  return (
    <div className="card callout">
      <h3>{name} wants to share wishes with you</h3>
      <p className="hint">
        If you say yes, either of you can put a wish on both your lists, so it only gets bought once. Neither of you sees who is getting what before the day your own list shows you what you were given.
      </p>
      <div className="actions">
        <button className="btn primary" onClick={() => answer(true)}>
          Say yes
        </button>
        <button className="btn ghost" onClick={() => answer(false)}>
          No thanks
        </button>
      </div>
      {error && <p className="error">{error}</p>}
    </div>
  );
}

/** Home's "Partner" section: how to ask, who you asked, or who your partner is and how to remove them. */
export function PartnerBlock({ partner, onChanged }: { partner?: HomeView["partner"]; onChanged: () => void }) {
  const toast = useToast();
  const [picking, setPicking] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState("");
  // A request someone made of you is a card of its own at the top of the page.
  if (partner?.state === "invited") return null;

  const end = async () => {
    setError("");
    try {
      await api<Answer>("DELETE", "/api/partner");
      toast(partner?.state === "asked" ? "Request canceled" : "Partner removed");
      setRemoving(false);
      onChanged();
    } catch (e) {
      setError(errorText(e));
    }
  };

  return (
    <div className="section">
      <div className="sechead">
        <h2>Partner</h2>
      </div>
      <div className="group">
        {!partner && (
          <button className="listcard" onClick={() => setPicking(true)}>
            <span className="iconchip small" aria-hidden="true">
              <Icon name="users" size={16} />
            </span>
            <span className="meta">
              <span className="rowtitle">Share wishes with a partner</span>
              <span className="sub">Put a wish on both your lists</span>
            </span>
            <Icon name="chevron-right" className="chev" size={18} />
          </button>
        )}
        {partner && (
          <div className="listcard">
            <Avatar person={partner.person} size={28} />
            <span className="meta">
              <span className="rowtitle">{partner.person.name}</span>
              <span className="sub">
                {partner.state === "linked"
                  ? `When you add or edit a wish, choose "Also put this on ${partner.person.name}'s list".`
                  : `Waiting for ${partner.person.name} to say yes.`}
              </span>
            </span>
            {!removing && (
              <button className="btn ghost small" onClick={() => (partner.state === "asked" ? end() : setRemoving(true))}>
                {partner.state === "asked" ? "Cancel request" : "Remove"}
              </button>
            )}
          </div>
        )}
      </div>
      {removing && (
        <div className="inline-confirm">
          Remove {partner?.person.name} as your partner? Wishes on both your lists go back to the list they began on. Anyone who is getting them keeps their gift.
          <div className="actions">
            <button className="btn small danger" onClick={end}>
              Remove
            </button>
            <button className="btn small" onClick={() => setRemoving(false)}>
              Keep them
            </button>
          </div>
        </div>
      )}
      {error && <p className="error">{error}</p>}
      {picking && <PickPartnerSheet onDone={onChanged} onClose={() => setPicking(false)} />}
    </div>
  );
}
