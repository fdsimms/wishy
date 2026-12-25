import { useEffect, useState } from "react";
import type { Draw, Group, HomeView } from "../../../shared/types.ts";
import { api, errorText, useLastAnswer } from "../api.ts";
import { useComingBack } from "../comingBack.ts";
import { GroupBlock, GroupSheet } from "../sheets/GroupsSheet.tsx";
import { DrawCards, SecretSantaSheet } from "../sheets/DrawSheets.tsx";
import { KeptLists, NewKeptSheet } from "../sheets/KeptSheets.tsx";
import { PartnerBlock } from "../sheets/PartnerSheet.tsx";
import { GroupsSkeleton } from "../skeletons.tsx";
import { BackHead, Icon, SlowNote, useTitle } from "../ui.tsx";

/**
 * Groups and sharing, from Home: your groups and who's in them, drawing names, lists you look after for someone, and
 * your partner. Set up once and rarely looked at again, so it's a page of its own rather than the bottom half of Home.
 */
export function Groups() {
  useTitle("Groups and sharing");
  const [home, setHome] = useLastAnswer<HomeView>("/api/home");
  const [groups, setGroups] = useLastAnswer<Group[]>("/api/groups");
  const [draws, setDraws] = useLastAnswer<Draw[]>("/api/draws");
  const [error, setError] = useState("");
  /** The group being changed, by its id, or a new one. */
  const [editing, setEditing] = useState<string | null>(null);
  const [drawing, setDrawing] = useState(false);
  const [addingKept, setAddingKept] = useState(false);

  const load = () => {
    setError("");
    api<Group[]>("GET", "/api/groups").then(setGroups, (e) => setError(errorText(e)));
    api<HomeView>("GET", "/api/home").then(setHome, (e) => setError(errorText(e)));
    api<Draw[]>("GET", "/api/draws").then(setDraws, () => {});
  };
  useEffect(load, []);
  useComingBack(load);

  if (!home || !groups)
    return error ? (
      <div className="center">
        <p className="error">{error}</p>
        <button className="btn" onClick={load}>
          Try again
        </button>
      </div>
    ) : (
      <>
        <GroupsSkeleton />
        <SlowNote onRetry={load} />
      </>
    );

  return (
    <div className="narrowpage">
      <BackHead title="Groups and sharing" />
      {error && <p className="error">{error}</p>}
      {groups.map((g) => (
        <GroupBlock key={g.id} group={g} onEdit={() => setEditing(g.id)} onChanged={(gs) => { setGroups(gs); load(); }} />
      ))}
      {!groups.length && (
        <section className="groupblock first">
          <h2>Groups</h2>
          <p className="lede">Make a group for the people you shop for together, and everyone in it sees each other's lists.</p>
        </section>
      )}
      <button className="linkrow add" onClick={() => setEditing("new")}>
        <Icon name="plus" size={22} weight={2.2} />
        <span className="linkrow-t">{groups.length ? "Make another group" : "Make a group"}</span>
      </button>

      <section className="groupblock">
        <h2>Draw names</h2>
        <p className="lede">Like Secret Santa: everyone buys for one person.</p>
        <DrawCards draws={draws ?? []} onFix={() => setDrawing(true)} />
        <button className="btn start" onClick={() => setDrawing(true)}>
          Draw names
        </button>
      </section>

      <KeptLists lists={home.shared.filter((l) => l.keeper)} upcoming={home.upcoming} onAdd={() => setAddingKept(true)} />
      <PartnerBlock partner={home.partner} onChanged={load} />

      {editing && (
        <GroupSheet
          key={editing}
          group={groups.find((g) => g.id === editing)}
          onChanged={setGroups}
          onDraw={() => {
            setEditing(null);
            setDrawing(true);
          }}
          onClose={() => {
            setEditing(null);
            load();
          }}
        />
      )}
      {drawing && (
        <SecretSantaSheet
          onGroups={(id) => {
            setDrawing(false);
            setEditing(id ?? "new");
          }}
          onClose={() => {
            setDrawing(false);
            load();
          }}
        />
      )}
      {addingKept && <NewKeptSheet onClose={() => setAddingKept(false)} />}
    </div>
  );
}
