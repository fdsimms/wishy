import { useState } from "react";
import type { Group } from "../../../shared/types.ts";
import { api, errorText } from "../api.ts";
import { useToast } from "../ui.tsx";

/** On the home screen: a group someone put you in. Your lists aren't shared with it until you say yes. */
export function GroupInvites({ groups, onChanged }: { groups: Group[]; onChanged: (groups: Group[]) => void }) {
  const toast = useToast();
  const [error, setError] = useState("");
  const answer = async (g: Group, join: boolean) => {
    setError("");
    try {
      onChanged(await api<Group[]>("POST", `/api/groups/${g.id}/${join ? "join" : "leave"}`));
      toast(join ? `You joined ${g.name}. Everyone in it can see your lists now.` : `You left ${g.name}. Your lists aren't shared with it.`);
    } catch (e) {
      setError(errorText(e));
    }
  };
  return (
    <>
      {groups.filter((g) => g.asked).map((g) => (
        <div className="card callout" key={g.id}>
          <h3>{g.owner.name} added you to the group "{g.name}"</h3>
          <p className="hint">You can already see the lists of the people in it. If you join, they can all see your lists too.</p>
          <div className="actions">
            <button className="btn primary" onClick={() => answer(g, true)}>
              Join and share my lists
            </button>
            <button className="btn ghost" onClick={() => answer(g, false)}>
              Leave the group
            </button>
          </div>
        </div>
      ))}
      {error && <p className="error">{error}</p>}
    </>
  );
}
