import type { Group, HomeView, Person } from "../../shared/types.ts";
import { seenAnswer } from "./api.ts";
import { Avatar } from "./papers.tsx";
import { Loading, SquareShape } from "./skeletons.tsx";
import { Icon, PickRow, Words, still } from "./ui.tsx";

// The parts of a sheet that are still loading. The rest of the sheet is there already, so a sheet opens as it will be
// and only these change: a list of people to pick from, a field to type in, and what a gift is for.

const nothing = () => {};

/** Who `GET /api/people` last said you know, for drawing them before it answers. Home names most of the same people, and is seen first. */
const seenPeople = () =>
  seenAnswer<Person[]>("/api/people")?.filter((p) => !p.kept) ??
  seenAnswer<HomeView>("/api/home")
    ?.shared.filter((l) => !l.keeper)
    .map((l) => l.owner)
    .sort((a, b) => a.name.localeCompare(b.name));

/**
 * People to pick from (PeoplePicker), before they're known. `without` are the ones it leaves out or shows already, `chosen`
 * the ones that are picked, and `under` goes right under other rows.
 */
export function PeopleShape({ without = [], chosen, under }: { without?: string[]; chosen?: ReadonlySet<string>; under?: boolean }) {
  const seen = seenPeople()?.filter((p) => !without.includes(p.id));
  const rows: (Person | undefined)[] = seen ?? [undefined, undefined, undefined, undefined];
  return (
    <Loading label="Loading the people you know">
      <div className="group picker" style={under ? { borderTop: 0 } : undefined} {...still}>
        {rows.map((p, i) => (
          <PickRow
            key={i}
            lead={p ? <Avatar person={p} size={36} /> : <SquareShape rem={2.25} />}
            name={p?.name ?? <Words n={[6, 9, 5, 8][i]} />}
            checked={!!p && !!chosen?.has(p.id)}
            onChange={nothing}
          />
        ))}
      </div>
    </Loading>
  );
}

/** The groups above them, that pick everyone in one at once. `note` is what's under a group's name, when that's known. */
export function GroupsShape({ note, checked }: { note?: (g: Group) => string; checked?: (g: Group) => boolean }) {
  const seen = seenAnswer<Group[]>("/api/groups")?.filter((g) => g.mine);
  const rows: (Group | undefined)[] = seen ?? [undefined];
  if (!rows.length) return null;
  return (
    <div className="group picker" {...still}>
      {rows.map((g, i) => (
        <PickRow
          key={i}
          lead={
            <span className="iconchip small">
              <Icon name="users" size={16} />
            </span>
          }
          name={g?.name ?? <Words n={7} />}
          note={g && note ? note(g) : <Words n={17} />}
          checked={!!g && !!checked?.(g)}
          onChange={nothing}
        />
      ))}
    </div>
  );
}

/** A box to type in, before what's in it is known. `tall` for a box of several lines. */
export const InputShape = ({ n, tall }: { n: number; tall?: boolean }) => (
  <span className={tall ? "plain-input inputshape tall" : "plain-input inputshape"} {...still}>
    <Words n={n} />
  </span>
);

/** "What's it for?" (ForField), before the days it can be for are known. */
export const ForShape = ({ label = "What's it for?" }: { label?: string }) => (
  <Loading label="Loading what it can be for" className="field">
    {label && <span className="fieldlabel">{label}</span>}
    <div className="seg" {...still}>
      {[8, 9].map((n) => (
        <button key={n} type="button">
          <Words n={n} />
        </button>
      ))}
      <button type="button">Just because</button>
    </div>
    <span className="hint" {...still}>
      <Words n={34} />
    </span>
  </Loading>
);
