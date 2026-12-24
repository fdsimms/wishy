import type { CSSProperties, ReactNode } from "react";
import { PAPERS, wrappingOf, type PaperId, type RibbonId } from "../../shared/papers.ts";
import type { ClaimStatus, Person, Stage } from "../../shared/types.ts";
import { WishIcon, type WishIconName } from "./wishIcon.tsx";
import { pictureUrl } from "./pictureUrl.ts";

// Everyone's wrapping paper: the patterns themselves, and everything drawn with one. A paper is on its
// person's list and on the gifts people get them, so who something is for is seen before it's read, and a
// gift's own picture says how far along it is: a dashed outline until it's bought, then their paper, then
// their paper with a ribbon round it. Which paper someone has is `wrappingOf` (shared/papers.ts).

const star = (x: number, y: number) => <path key={x} transform={`translate(${x} ${y}) scale(.8)`} d="M0-12C1.5-3 3-1.5 12 0 3 1.5 1.5 3 0 12-1.5 3-3 1.5-12 0-3-1.5-1.5-3 0-12z" fill="#a91f3c" />;
const sprig = (x: number, y: number, turn: number) => (
  <g key={x} transform={`translate(${x} ${y}) rotate(${turn})`}>
    <path d="M0 15V-13" stroke="#f6bccb" strokeWidth="1.6" fill="none" />
    <path d="M0 7C-9 6-11 0-11-4-4-4 0 0 0 7zM0 7C9 6 11 0 11-4 4-4 0 0 0 7zM0-3C-7-4-8-9-8-12-3-12 0-9 0-3zM0-3C7-4 8-9 8-12 3-12 0-9 0-3z" fill="#f6bccb" />
    <circle cy="-15" r="2.8" fill="#ff8b6e" />
  </g>
);
const fir = (x: number, y: number) => <path key={x} transform={`translate(${x} ${y})`} d="M0-13-8-2h4l-7 9h8v5h6V7h8L4-2h4z" fill="#1f6b4a" />;

interface PaperArt {
  /** A pale and a deep version of its color, for what isn't wrapped yet. Each pair reads on the other (4.5:1 or more). */
  tint: string;
  deep: string;
  /** One tile of the pattern: how big it is, and what's on it. */
  w: number;
  h: number;
  turn?: number;
  draw: ReactNode;
}

const ART: Record<PaperId, PaperArt> = {
  stars: { tint: "#fde6ea", deep: "#a91f3c", w: 44, h: 44, draw: <><rect width="44" height="44" fill="#f9b8c4" />{star(11, 11)}{star(33, 33)}<circle cx="33" cy="11" r="2" fill="#fff" /><circle cx="11" cy="33" r="2" fill="#fff" /></> },
  sprigs: { tint: "#e2efea", deep: "#0e5a4a", w: 52, h: 60, draw: <><rect width="52" height="60" fill="#0e5a4a" />{sprig(13, 17, -14)}{sprig(39, 47, 16)}</> },
  stripes: { tint: "#e4e9f3", deep: "#1d3766", w: 30, h: 30, turn: 45, draw: <><rect width="30" height="30" fill="#1d3766" /><rect width="5" height="30" fill="#f5f1e6" /><rect x="9" width="2.5" height="30" fill="#8fb1e6" /></> },
  dots: { tint: "#fdf0d2", deep: "#8a4a06", w: 48, h: 48, draw: <><rect width="48" height="48" fill="#f8b92f" /><circle cx="12" cy="12" r="8" fill="#db4322" /><circle cx="36" cy="36" r="8" fill="#db4322" /><circle cx="36" cy="12" r="3" fill="#fff6df" /><circle cx="12" cy="36" r="3" fill="#fff6df" /></> },
  gingham: { tint: "#fbe4e0", deep: "#a92619", w: 32, h: 32, draw: <><rect width="32" height="32" fill="#fff" /><rect width="16" height="32" fill="#dc3b2a" opacity=".5" /><rect width="32" height="16" fill="#dc3b2a" opacity=".5" /><rect width="16" height="16" fill="#c92c1c" /></> },
  scallops: { tint: "#eee7fa", deep: "#5b3a98", w: 36, h: 36, draw: <><rect width="36" height="36" fill="#cdbbf0" /><path d="M0 0a18 18 0 0 0 36 0M8 0a10 10 0 0 0 20 0M-18 18a18 18 0 0 0 36 0M18 18a18 18 0 0 0 36 0M-10 18a10 10 0 0 0 20 0M26 18a10 10 0 0 0 20 0" fill="none" stroke="#6a46a8" strokeWidth="2.6" /></> },
  zigzag: { tint: "#e1f0f8", deep: "#14507f", w: 32, h: 24, draw: <><rect width="32" height="24" fill="#bfe2f4" /><path d="M-4 16 8 4l16 16L36 8" fill="none" stroke="#1b5fa0" strokeWidth="6" /></> },
  trees: { tint: "#f4eddd", deep: "#1f5f42", w: 44, h: 52, draw: <><rect width="44" height="52" fill="#f2ead9" />{fir(11, 15)}{fir(33, 41)}<circle cx="33" cy="12" r="2.5" fill="#c8402c" /><circle cx="11" cy="39" r="2.5" fill="#c8402c" /></> },
  moons: { tint: "#e6e7f6", deep: "#262a5e", w: 48, h: 48, draw: <><rect width="48" height="48" fill="#262a5e" /><path d="M17 4a9 9 0 1 0 5 15A10 10 0 0 1 17 4zM41 28a9 9 0 1 0 5 15 10 10 0 0 1-5-15z" fill="#ffe08a" /><circle cx="35" cy="11" r="2" fill="#fff" /><circle cx="11" cy="35" r="2" fill="#fff" /></> },
  check: { tint: "#eeece6", deep: "#33353e", w: 28, h: 28, draw: <><rect width="28" height="28" fill="#f6efe2" /><path d="M0 0h14v28h14V14H0z" fill="#22242b" /></> },
  lemons: { tint: "#def2ee", deep: "#0f5f4b", w: 52, h: 48, draw: <><rect width="52" height="48" fill="#8fd3c8" /><path transform="translate(14 13) rotate(-24)" d="M-12 0c2-1 3-7 12-7s10 6 12 7c-2 1-3 7-12 7S-10 1-12 0z" fill="#ffd93b" /><path transform="translate(40 37) rotate(20)" d="M-12 0c2-1 3-7 12-7s10 6 12 7c-2 1-3 7-12 7S-10 1-12 0z" fill="#ffd93b" /><path d="M22 6c4-4 8-3 10-1-3 3-7 3-10 1zM28 30c-1-5 2-8 5-8 0 4-2 7-5 8z" fill="#1c7a5a" /></> },
  waves: { tint: "#fde5df", deep: "#a3361f", w: 40, h: 20, draw: <><rect width="40" height="20" fill="#f4705a" /><path d="M-20 10C-13 0-7 0 0 10S13 20 20 10 33 0 40 10 53 20 60 10" fill="none" stroke="#ffe3d2" strokeWidth="4" /></> },
};

export const RIBBON_COLOR: Record<RibbonId, string> = { green: "#17544a", yellow: "#ffd25e", orange: "#f06543", navy: "#24306b", red: "#c92c1c", white: "#ffffff" };

export const paperFill = (paper: PaperId) => `url(#paper-${paper})`;

/** The patterns, drawn once for the whole page (main.tsx). Everything else fills a shape with one of them. */
export function PaperPatterns() {
  return (
    <svg aria-hidden="true" width="0" height="0" style={{ position: "absolute" }}>
      <defs>
        {PAPERS.map(({ id }) => (
          <pattern key={id} id={`paper-${id}`} width={ART[id].w} height={ART[id].h} patternUnits="userSpaceOnUse" patternTransform={ART[id].turn ? `rotate(${ART[id].turn})` : undefined}>
            {ART[id].draw}
          </pattern>
        ))}
      </defs>
    </svg>
  );
}

type Whose = Pick<Person, "id" | "paper" | "ribbon">;

/** A person's paper colors as CSS variables (--tint, --deep), for a tile, a notice or anything else that's theirs. */
export function paperColors(person: Whose): CSSProperties {
  const { tint, deep } = ART[wrappingOf(person).paper];
  return { "--tint": tint, "--deep": deep } as CSSProperties;
}

/** A sheet of paper that fills whatever it's in. */
export const PaperFill = ({ paper }: { paper: PaperId }) => (
  <svg className="paper" aria-hidden="true" width="100%" height="100%">
    <rect width="100%" height="100%" fill={paperFill(paper)} />
  </svg>
);
export const Paper = ({ person }: { person: Whose }) => <PaperFill paper={wrappingOf(person).paper} />;

/** The bow where two ribbons cross, centered on 0,0 and about 40 across at scale 1. */
export function BowArt({ color, scale }: { color: string; scale: number }) {
  return (
    <g transform={`scale(${scale})`}>
      <g className="bowart">
        <path d="M0 0C-6-12-20-14-20-6S-8 4 0 0zM0 0C6-12 20-14 20-6S8 4 0 0z" fill={color} stroke="#000" strokeOpacity=".2" strokeWidth=".7" />
        <path d="M0 0-9 15l5-1 2 4L2 2zM0 0 9 15l-5-1-2 4L-2 2z" fill={color} />
        <path d="M0 0C-5-6-12-9-15-7M0 0C5-6 12-9 15-7" fill="none" stroke="#000" strokeOpacity=".22" strokeWidth="1.5" />
        <circle r="4" fill={color} />
        <circle r="4" fill="#000" opacity=".16" />
      </g>
    </g>
  );
}

/**
 * A wrapped gift that fills whatever it's in: paper, a ribbon each way, and a bow where they cross at `x`,`y`
 * (percentages). The bow keeps its shape however wide the box is, so it's a drawing of its own over the ribbons.
 */
export function WrappedFill({ paper, ribbon, x = 50, y = 50, band = 26, bow = 96 }: { paper: PaperId; ribbon: RibbonId; x?: number; y?: number; band?: number; bow?: number }) {
  const color = RIBBON_COLOR[ribbon];
  return (
    <span className="wrapfill" aria-hidden="true" style={{ "--rib": color, "--bx": `${x}%`, "--by": `${y}%`, "--band": `${band}px`, "--bow": `${bow}px` } as CSSProperties}>
      <PaperFill paper={paper} />
      <i className="ribv" />
      <i className="ribh" />
      <svg className="ribbow" viewBox="-22 -18 44 38">
        <BowArt color={color} scale={1} />
      </svg>
    </span>
  );
}

/** A small square wrapped gift, for a row or a line of them. The bow is left off where it would only be a smudge. */
function Parcel({ person, size, bow }: { person: Whose; size: number; bow: boolean }) {
  const { paper, ribbon } = wrappingOf(person);
  const v = size * (bow ? 1.7 : 2);
  const color = RIBBON_COLOR[ribbon];
  return (
    <svg className="parcel" aria-hidden="true" viewBox={`0 0 ${v} ${v}`}>
      <rect width={v} height={v} fill={paperFill(paper)} />
      <rect x={v * 0.43} width={v * 0.14} height={v} fill={color} />
      <rect y={v * 0.43} width={v} height={v * 0.14} fill={color} />
      {bow && (
        <g transform={`translate(${v / 2} ${v / 2})`}>
          <BowArt color={color} scale={(v * 0.62) / 40} />
        </g>
      )}
    </svg>
  );
}

/** How far along a gift is, as its picture shows it. `open` is a wish nobody has to be getting. */
export type Wrap = "open" | "picked" | "bought" | "wrapped";
export const wrapOf = (g: { status: ClaimStatus; stage?: Stage | null }): Wrap => (g.status === "getting" ? "picked" : g.stage === "wrapped" ? "wrapped" : "bought");

const rem = (px: number) => `${px / 16}rem`;

/**
 * A wish's or a gift's picture in a row. It's sized in rem, so it grows with the text for anyone who has made
 * their text bigger. `image` (from the store's page, or added by hand) takes the icon's place where there is one.
 */
export function GiftPic({ person, wrap, icon, image, size = 52, secret }: { person: Whose; wrap: Wrap; icon: WishIconName; image?: string; size?: number; secret?: boolean }) {
  const inside = image ? <img src={pictureUrl(image)} alt="" loading="lazy" referrerPolicy="no-referrer" onError={(e) => e.currentTarget.classList.add("broken")} /> : null;
  return (
    <span className={`giftpic ${wrap}${secret ? " gift-private" : ""}`} aria-hidden="true" style={{ ...paperColors(person), "--t": rem(size) } as CSSProperties}>
      {wrap === "wrapped" ? (
        <Parcel person={person} size={size} bow={size >= 44} />
      ) : (
        <>
          {wrap === "bought" && <Paper person={person} />}
          <span className="giftpic-in">
            <WishIcon name={icon} />
            {inside}
          </span>
        </>
      )}
    </span>
  );
}

/** One of the gifts in the line of them on Home and Shopping: dashed, in its paper, then wrapped. No picture, so it says nothing about what it is. */
export function MiniGift({ person, wrap }: { person: Whose; wrap: Wrap }) {
  return (
    <span className={`minigift ${wrap}`} aria-hidden="true">
      {wrap === "wrapped" ? <Parcel person={person} size={38} bow={false} /> : wrap === "bought" ? <Paper person={person} /> : null}
    </span>
  );
}

/** The big picture at the top of a wish or a gift that's been opened, the same four ways. `fresh`: it was wrapped a moment ago, so the ribbon is tied as you look. */
export function GiftArt({ person, wrap, icon, image, secret, fresh }: { person: Person; wrap: Wrap; icon: WishIconName; image?: string; secret?: boolean; fresh?: boolean }) {
  const { paper, ribbon } = wrappingOf(person);
  if (wrap === "wrapped")
    return (
      <div className={fresh ? "giftart wrapped fresh" : "giftart wrapped"}>
        <WrappedFill paper={paper} ribbon={ribbon} y={46} band={44} bow={168} />
        <NameTag size="sm">For {person.name}</NameTag>
      </div>
    );
  return (
    <div className={`giftart ${wrap}${image ? " photo" : ""}${secret ? " gift-private" : ""}`} style={paperColors(person)}>
      {wrap === "bought" && <Paper person={person} />}
      <span className="giftart-in">
        <WishIcon name={icon} />
        {image && <img src={pictureUrl(image)} alt="" referrerPolicy="no-referrer" onError={(e) => e.currentTarget.classList.add("broken")} />}
      </span>
    </div>
  );
}

/** A paper gift tag with a punched hole that shows the paper behind it. It carries a name on a sheet of paper. */
export function NameTag({ size, sub, children }: { size: "sm" | "lg"; sub?: ReactNode; children: ReactNode }) {
  return (
    <span className={`nametag ${size}`}>
      <span className="nametag-card">
        <span className="nametag-name">{children}</span>
        {sub && <span className="nametag-sub">{sub}</span>}
      </span>
    </span>
  );
}

/** A person's paper as a small square, beside their name in a row. `round` is for you, in the top bar. */
export function Avatar({ person, size = 40, round }: { person: Whose; size?: number; round?: boolean }) {
  return (
    <svg className={round ? "avatar round" : "avatar"} aria-hidden="true" viewBox="0 0 88 88" style={{ "--t": rem(size) } as CSSProperties}>
      <rect width="88" height="88" fill={paperFill(wrappingOf(person).paper)} />
    </svg>
  );
}
