import { useEffect, useState } from "react";
import type { HomeView } from "../../shared/types.ts";
import { api, useLastAnswer } from "./api.ts";
import { useComingBack } from "./comingBack.ts";
import { Hero } from "./Hero.tsx";
import { daysUntil, longDate } from "./occasionDates.ts";
import { Avatar, NameTag, Paper } from "./papers.tsx";
import { RailSkeleton } from "./skeletons.tsx";
import { Icon } from "./ui.tsx";

export type SharedList = HomeView["shared"][number];

/** How soon a birthday or another day of theirs has to be for Home to say it. Christmas is everyone's, so the top of Home says it instead. */
const SOON = 60;

/**
 * What Home says about someone in a line: what's left for you to do for them, or why there's nothing. `rank` puts the
 * people with something left to do first and the ones with nothing to do last, and those (`faded`) step back.
 */
export function personLine(l: SharedList, upcoming: HomeView["upcoming"]): { text: string; faded: boolean; rank: number } {
  const next = upcoming.find((o) => o.listId === l.id && o.key !== "christmas" && daysUntil(o.date) <= SOON);
  const day = next && `${next.name} ${longDate(next.date)}`;
  if (l.done) return { text: "You're done buying", faded: true, rank: 2 };
  if (l.notBought) return { text: `${l.notBought} ${l.notBought === 1 ? "gift" : "gifts"} left to buy`, faded: false, rank: 0 };
  if (l.myGifts) return { text: day ?? `${l.myGifts} ${l.myGifts === 1 ? "gift" : "gifts"} bought`, faded: false, rank: 1 };
  if (!l.itemCount) return { text: day ?? "No wishes yet", faded: !day, rank: day ? 1 : 2 };
  if (!l.availableCount) return { text: day ?? "All wishes taken", faded: !day, rank: day ? 1 : 2 };
  return { text: "Nothing picked yet", faded: false, rank: 0 };
}

const newComments = (n: number) => `${n} new ${n === 1 ? "comment" : "comments"}`;

/** The people whose lists you see, each once: their paper with their name on a tag, and what's left to do for them. */
export function PeopleGrid({ lists, upcoming }: { lists: SharedList[]; upcoming: HomeView["upcoming"] }) {
  return (
    <div className="people">
      {lists.map((l) => {
        const { text, faded } = personLine(l, upcoming);
        return (
          <a key={l.id} className={faded ? "person faded" : "person"} href={`#/list/${l.id}`}>
            <span className="person-paper">
              <Paper person={l.owner} />
              <NameTag size="sm">{l.owner.name}</NameTag>
            </span>
            <span className="person-lines">
              <span>{text}</span>
              {l.newComments > 0 && <b>{newComments(l.newComments)}</b>}
              {l.keeper && <span>You look after this list</span>}
            </span>
          </a>
        );
      })}
    </div>
  );
}

/**
 * The people under the group each is in, groups A to Z and people in no group last (name null). Someone in two
 * groups is shown once, under the first. With only one group there's nothing to tell apart, so it's one set with no heading.
 */
export function peopleByGroup(lists: SharedList[]): [string | null, SharedList[]][] {
  const groups = new Map<string, SharedList[]>();
  const none: SharedList[] = [];
  for (const l of lists) {
    const g = [...l.groups].sort((a, b) => a.localeCompare(b))[0];
    if (g === undefined) none.push(l);
    else groups.set(g, [...(groups.get(g) ?? []), l]);
  }
  if (groups.size < 2) return [[null, lists]];
  const out: [string | null, SharedList[]][] = [...groups].sort((a, b) => a[0].localeCompare(b[0]));
  if (none.length) out.push([null, none]);
  return out;
}

export type PeopleSort = "todo" | "newest" | "name" | "available";

/** The server's order is newest first; `todo` puts who still needs something from you ahead, keeping that order otherwise. */
export function sortPeople(lists: SharedList[], sort: PeopleSort, upcoming: HomeView["upcoming"]): SharedList[] {
  const rank = new Map(lists.map((l) => [l.id, personLine(l, upcoming).rank]));
  return [...lists].sort((a, b) =>
    sort === "todo"
      ? rank.get(a.id)! - rank.get(b.id)!
      : sort === "name"
        ? a.owner.name.localeCompare(b.owner.name, undefined, { sensitivity: "base" })
        : sort === "available"
          ? b.availableCount - a.availableCount
          : 0,
  );
}

/** Beside someone's list on a wide window: Home's top and the same people, so you can go from one to the next. Hidden by styles.css on anything narrower. */
export function PeopleRail({ listId }: { listId: string }) {
  const [home, setHome] = useLastAnswer<HomeView>("/api/home");
  const [failed, setFailed] = useState(false);
  // Asked again for each list, so the line under someone follows what was just picked for them.
  const load = () => {
    if (matchMedia("(min-width: 1000px)").matches) api<HomeView>("GET", "/api/home").then(setHome, () => setFailed(true));
  };
  useEffect(load, [listId]);
  useComingBack(load);
  return (
    <aside className="rail no-print">
      {!home && !failed && <RailSkeleton listId={listId} />}
      {home && (
        <div className="rail-in">
          <Hero home={home} />
          <nav aria-label="People">
            {sortPeople(home.shared, "todo", home.upcoming).map((l) => (
              <a key={l.id} className="railperson" href={`#/list/${l.id}`} aria-current={l.id === listId ? "page" : undefined}>
                <Avatar person={l.owner} size={52} />
                <span>
                  <b>{l.owner.name}</b>
                  <span className="hint">{personLine(l, home.upcoming).text}</span>
                </span>
              </a>
            ))}
          </nav>
          <a className="linkrow" href="#/groups">
            <span className="linkrow-t">Groups and sharing</span>
            <Icon name="chevron-right" />
          </a>
        </div>
      )}
    </aside>
  );
}
