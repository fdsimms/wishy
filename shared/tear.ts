/**
 * Tearing a sheet of wrapping paper with a finger. A strip of paper trails behind the finger and
 * leaves a ragged hole where it was; this works out the hole, the strip curling off and the piece
 * that comes away. No dependencies, so it's tested: web/src/TearPaper.tsx only draws what it's told.
 * Everything is in pixels from the sheet's corner.
 */
export interface Pt {
  x: number;
  y: number;
}

/** The hole as three SVG paths, each a little inside the one before: the torn white edge, what shows through it, and the part no shadow falls on. */
export interface Hole {
  edge: string;
  inside: string;
  lit: string;
}

/** The strip curling up between the tear and the finger, with the line its shading runs along. */
export interface Flap {
  path: string;
  from: Pt;
  to: Pt;
}

/** A strip that has come away: where the finger let go, which way it was going, how fast, and its size. */
export interface Scrap {
  at: Pt;
  angle: number;
  velocity: Pt;
  length: number;
  width: number;
}

/** The width a strip was sized for. On a smaller sheet it's narrower and trails less, down to half. */
const FULL_SIZE = 350;
/** How far the tear trails behind the finger, on a full-size sheet. */
export const TRAIL = 52;
/** How far one step of the tear goes. Shorter is smoother and makes longer paths to draw. */
const STEP = 7;
/** The sheet is counted as this many cells a side, to know how much of it is left. */
const CELLS = 22;
/** With this share of the paper gone, the rest comes off by itself. */
export const TORN_ENOUGH = 0.5;

const n = (v: number) => String(Math.round(v * 10) / 10);
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** A closed shape as an SVG path, always wound the same way round: shapes that overlap then add up, where opposite ones would cancel into a hole. */
export function shape(pts: Pt[]): string {
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    area += p.x * q.y - q.x * p.y;
  }
  const way = area < 0 ? [...pts].reverse() : pts;
  return `M${way.map((p) => `${n(p.x)} ${n(p.y)}`).join("L")}Z`;
}

interface Strip {
  /** Where the tear has got to, and where the finger is. */
  head: Pt;
  finger: Pt;
  /** The way it's going. */
  dir: Pt;
  /** Half its width once it's under way, and now: it starts narrow, as a corner picked at does. */
  full: number;
  half: number;
  length: number;
  /** How far it has gone since it last came to new paper. */
  since: number;
  wobble: number;
  jag: number[];
  /** The last cut across the strip, for each of the three paths. */
  last: [Pt, Pt][] | null;
  velocity: Pt;
}

export function newSheet(width: number, height = width, random: () => number = Math.random) {
  const scale = clamp(Math.min(width, height) / FULL_SIZE, 0.5, 1);
  const trail = TRAIL * scale;
  const between = (lo: number, hi: number) => lo + random() * (hi - lo);
  const cells = new Uint8Array(CELLS * CELLS).fill(1);
  const cell = (x: number, y: number) => (x < 0 || y < 0 || x >= width || y >= height ? -1 : Math.floor((y / height) * CELLS) * CELLS + Math.floor((x / width) * CELLS));
  const hole: Hole = { edge: "", inside: "", lit: "" };
  let left = CELLS * CELLS;
  let strip: Strip | null = null;

  const across = (s: Strip, a: number, b: number, dx = 0, dy = 0): [Pt, Pt] => [
    { x: s.head.x - s.dir.y * a + dx, y: s.head.y + s.dir.x * a + dy },
    { x: s.head.x + s.dir.y * b + dx, y: s.head.y - s.dir.x * b + dy },
  ];

  /** Moves the tear one step and opens the hole behind it. Whether there was paper there to tear. */
  function step(s: Strip, by: number): boolean {
    s.head = { x: s.head.x + s.dir.x * by, y: s.head.y + s.dir.y * by };
    s.length += by;
    s.half = s.full * Math.min(1, 0.2 + s.length / (75 * scale));
    const rough = (seed: number) => (Math.sin(s.length * 0.09 + seed) * 4 + Math.sin(s.length * 0.27 + seed * 2) * 2.5) * scale;
    const a = s.half + rough(s.wobble);
    const b = s.half + rough(s.wobble + 4);
    const cuts = [across(s, a + between(3, 9) * scale, b + between(3, 9) * scale), across(s, a + between(0, 2.5), b + between(0, 2.5)), across(s, a, b, 5, 7)];
    if (s.last) {
      (["edge", "inside", "lit"] as const).forEach((k, i) => {
        const [p, q] = s.last![i];
        const [r, t] = cuts[i];
        // Two triangles rather than one four-sided piece, which crosses over itself where the strip turns hard.
        hole[k] += shape([p, r, t]) + shape([p, t, q]);
      });
    }
    s.last = cuts;
    for (let k = -4; k <= 4; k++) {
      const c = cell(s.head.x - (s.dir.y * s.half * k) / 4.5, s.head.y + (s.dir.x * s.half * k) / 4.5);
      if (c >= 0 && cells[c]) {
        cells[c] = 0;
        left--;
        s.since = 0;
      }
    }
    // A cell is wider than a step, so the steps after the one that cleared it are still tearing it.
    const tearing = s.since < Math.max(width, height) / CELLS;
    s.since += by;
    return tearing;
  }

  return {
    hole,
    /** The share of the paper still on, 1 to 0. */
    left: () => left / (CELLS * CELLS),
    /** Whether there's still paper at a point. */
    paperAt: (p: Pt) => {
      const c = cell(p.x, p.y);
      return c >= 0 && cells[c] === 1;
    },
    down(finger: Pt) {
      strip = { head: { ...finger }, finger, dir: { x: 1, y: 0 }, full: between(40, 48) * scale, half: 6 * scale, length: 0, since: 0, wobble: between(0, 9), jag: Array.from({ length: 7 }, () => between(-9, 9) * scale), last: null, velocity: { x: 0, y: 0 } };
    },
    /** The finger moved, `seconds` after the last time. Returns how much paper tore, in pixels along the strip. */
    move(finger: Pt, seconds: number): number {
      const s = strip;
      if (!s) return 0;
      const dt = Math.max(0.008, seconds);
      s.velocity = { x: s.velocity.x * 0.6 + ((finger.x - s.finger.x) / dt) * 0.4, y: s.velocity.y * 0.6 + ((finger.y - s.finger.y) / dt) * 0.4 };
      s.finger = finger;
      let torn = 0;
      for (;;) {
        const dx = finger.x - s.head.x;
        const dy = finger.y - s.head.y;
        const d = Math.hypot(dx, dy);
        if (d > 3) s.dir = { x: dx / d, y: dy / d };
        if (d <= trail + 1) return torn;
        const by = Math.min(STEP, d - trail);
        if (step(s, by)) torn += by;
      }
    },
    /** How far the strip under the finger has torn. */
    length: () => strip?.length ?? 0,
    /** The strip under the finger, or null when there's none or it has nothing to show. */
    flap(): Flap | null {
      const s = strip;
      if (!s || s.length < 1) return null;
      const reach = Math.min(44 * scale, s.length * 0.2);
      const to = { x: s.finger.x + s.dir.x * reach, y: s.finger.y + s.dir.y * reach };
      const side = (p: Pt, w: number, along = 0): Pt => ({ x: p.x - s.dir.y * w + s.dir.x * along, y: p.y + s.dir.x * w + s.dir.y * along });
      return { path: shape([side(s.head, s.half), ...s.jag.map((j, i) => side(to, s.half * 0.94 * (1 - i / 3), j)), side(s.head, -s.half)]), from: { ...s.head }, to };
    },
    /** The finger lifted. The strip comes away, unless it had hardly started. */
    up(): Scrap | null {
      const s = strip;
      strip = null;
      if (!s || s.length <= 20) return null;
      return { at: s.finger, angle: Math.atan2(s.dir.y, s.dir.x), velocity: s.velocity, length: clamp(s.length * 0.55, 50 * scale, 170 * scale), width: s.half * 2 };
    },
  };
}

export type Sheet = ReturnType<typeof newSheet>;
