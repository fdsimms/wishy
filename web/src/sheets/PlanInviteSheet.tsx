import { useEffect, useState } from "react";
import type { PlanInvitable, PlanView } from "../../../shared/plans.ts";
import { api, errorText } from "../api.ts";
import { GroupsShape, PeopleShape } from "../sheetSkeletons.tsx";
import { Icon, PeoplePicker, PickRow, Sheet, SlowNote } from "../ui.tsx";
import { useSave, type SheetProps } from "./PlanSheets.tsx";

const ON = { yes: "Coming", asked: "Invited, and hasn't answered yet", no: "Can't come" } as const;

/** Invites people you already know on Wishy, one by one or a group at a time. Each gets an email. `onLink` is the other way: a link to send. */
export function PlanInviteSheet({ onLink, ...props }: SheetProps & { onLink: () => void }) {
  const { view, onSaved, onClose } = props;
  const { save, saving, error, setError } = useSave(props);
  const [known, setKnown] = useState<PlanInvitable | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const load = () => api<PlanInvitable>("GET", `/api/plans/${view.id}/invites`).then(setKnown, (e) => setError(errorText(e)));
  useEffect(() => {
    void load();
  }, []);
  const free = new Set(known?.people.filter((p) => !p.on).map((p) => p.id));
  const groups = (known?.groups ?? []).map((g) => ({ ...g, free: g.people.filter((id) => free.has(id)) })).filter((g) => g.free.length > 0);
  const toggle = (ids: string[], on: boolean) => setPicked(on ? [...new Set([...picked, ...ids])] : picked.filter((id) => !ids.includes(id)));
  const nameOf = (id: string) => known?.people.find((p) => p.id === id)?.name ?? "Someone";
  const submit = async () => {
    if (!picked.length) return setError("Check who to invite first.");
    const one = picked.length === 1;
    if (await save([["POST", "/invites", { userIds: picked }]], one ? `Invited ${nameOf(picked[0])}. They'll get an email.` : `Invited ${picked.length} people. They'll each get an email.`)) return;
    // They can be on the plan even when an email didn't send, so show who is.
    setPicked([]);
    void load();
    api<PlanView>("GET", `/api/plans/${view.id}`).then(onSaved, () => {});
  };
  return (
    <Sheet
      title="Invite people on Wishy"
      onClose={onClose}
      action={
        (free.size > 0 || (!known && !error)) && (
          <button className="btn primary" onClick={known ? submit : undefined} disabled={saving}>
            {saving ? "Sending…" : picked.length > 1 ? `Invite ${picked.length} people` : picked.length ? `Invite ${nameOf(picked[0])}` : "Invite them"}
          </button>
        )
      }
    >
      {!known && !error && (
        <>
          <p className="lede">Each person gets an email and says if they're coming.</p>
          <GroupsShape />
          <PeopleShape chosen={new Set(view.people.map((p) => p.id))} />
          <SlowNote />
        </>
      )}
      {known && (
        <p className="lede">
          {free.size ? "Each person gets an email and says if they're coming." : known.people.length ? "Everyone you know on Wishy is already on this plan. Send anyone else the link." : "You don't know anyone on Wishy yet. Send people the link instead. They don't need an account."}
        </p>
      )}
      {groups.length > 0 && (
        <div className="group picker" role="group" aria-label="Your groups">
          {groups.map((g) => (
            <PickRow
              key={g.id}
              lead={
                <span className="iconchip small" aria-hidden="true">
                  <Icon name="users" size={16} />
                </span>
              }
              name={g.name}
              note={`${g.free.length} ${g.free.length === 1 ? "person" : "people"} to invite`}
              checked={g.free.every((id) => picked.includes(id))}
              onChange={(on) => toggle(g.free, on)}
            />
          ))}
        </div>
      )}
      {known && known.people.length > 0 && (
        <PeoplePicker label="People" people={known.people.map((p) => ({ ...p, note: p.on && ON[p.on], locked: !!p.on }))} chosen={[...picked, ...known.people.filter((p) => p.on).map((p) => p.id)]} onToggle={(id, on) => toggle([id], on)} />
      )}
      {error && <p className="error">{error}</p>}
      <button className="btn ghost start" onClick={onLink}>
        Send a link instead
      </button>
    </Sheet>
  );
}
