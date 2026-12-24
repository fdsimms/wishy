import { describe, expect, it } from "vitest";
import { newSheet, shape, TORN_ENOUGH, TRAIL, type Pt } from "../../shared/tear.ts";

/** The same "random" numbers every time. */
function dice(seed = 7) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

const drag = (sheet: ReturnType<typeof newSheet>, from: Pt, to: Pt, steps = 40) => {
  sheet.down(from);
  let torn = 0;
  for (let i = 1; i <= steps; i++) torn += sheet.move({ x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps }, 0.016);
  return torn;
};

const polygons = (path: string): Pt[][] =>
  path
    .split("Z")
    .filter(Boolean)
    .map((p) =>
      p
        .slice(1)
        .split("L")
        .map((q) => {
          const [x, y] = q.split(" ").map(Number);
          return { x, y };
        }),
    );
const area = (pts: Pt[]) => pts.reduce((sum, p, i) => sum + p.x * pts[(i + 1) % pts.length].y - pts[(i + 1) % pts.length].x * p.y, 0) / 2;
/** Whether a point is in a path, by how many shapes wind round it: the "nonzero" rule the drawing uses. */
const covers = (path: string, at: Pt) =>
  polygons(path).reduce((winding, pts) => {
    pts.forEach((p, i) => {
      const q = pts[(i + 1) % pts.length];
      const side = (q.x - p.x) * (at.y - p.y) - (at.x - p.x) * (q.y - p.y);
      if (p.y <= at.y && q.y > at.y && side > 0) winding++;
      else if (p.y > at.y && q.y <= at.y && side < 0) winding--;
    });
    return winding;
  }, 0) !== 0;

describe("shape", () => {
  it("winds the same way round whichever way the points were given", () => {
    const square = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }];
    expect(area(polygons(shape(square))[0])).toBe(100);
    expect(area(polygons(shape([...square].reverse()))[0])).toBe(100);
  });
});

describe("tearing", () => {
  it("leaves the paper alone until the finger has gone further than the strip trails", () => {
    const sheet = newSheet(350, 350, dice());
    expect(drag(sheet, { x: 100, y: 100 }, { x: 100 + TRAIL, y: 100 })).toBe(0);
    expect(sheet.hole).toEqual({ edge: "", inside: "", lit: "" });
    expect(sheet.up()).toBeNull();
    expect(sheet.left()).toBe(1);
  });

  it("opens a hole along the strip, without gaps, white all the way round it", () => {
    const sheet = newSheet(350, 350, dice());
    expect(drag(sheet, { x: 10, y: 150 }, { x: 290, y: 150 })).toBeGreaterThan(200);
    for (let x = 60; x < 220; x += 2) {
      for (const y of [130, 150, 170]) {
        expect(covers(sheet.hole.edge, { x, y })).toBe(true);
        expect(covers(sheet.hole.inside, { x, y })).toBe(true);
      }
    }
    // Past the sides of the strip the paper is whole.
    for (const y of [60, 240]) expect(covers(sheet.hole.edge, { x: 150, y })).toBe(false);
    // Just outside what shows through, there"s the torn edge.
    const top = (path: string) => { let y = 60; while (!covers(path, { x: 150, y })) y += 0.5; return y; };
    expect(top(sheet.hole.edge)).toBeLessThan(top(sheet.hole.inside));
  });

  it("has no gaps where the strip turns back on itself", () => {
    const sheet = newSheet(350, 350, dice(3));
    sheet.down({ x: 40, y: 100 });
    const path: Pt[] = [];
    for (let i = 0; i <= 40; i++) path.push({ x: 40 + i * 5, y: 100 });
    for (let i = 0; i <= 40; i++) path.push({ x: 240 - i * 5, y: 100 + Math.min(i, 10) * 6 });
    for (const p of path) sheet.move(p, 0.016);
    for (const polygon of [...polygons(sheet.hole.inside), ...polygons(sheet.hole.edge)]) expect(area(polygon)).toBeGreaterThanOrEqual(0);
    for (let x = 90; x < 180; x += 5) expect(covers(sheet.hole.inside, { x, y: 105 })).toBe(true);
  });

  it("keeps count of what is left, so two good rips across are enough", () => {
    const sheet = newSheet(350, 350, dice());
    drag(sheet, { x: 20, y: 40 }, { x: 400, y: 200 });
    expect(sheet.up()).not.toBeNull();
    expect(sheet.left()).toBeLessThan(0.8);
    expect(sheet.paperAt({ x: 160, y: 100 })).toBe(false);
    expect(sheet.paperAt({ x: 10, y: 340 })).toBe(true);
    drag(sheet, { x: 400, y: 225 }, { x: -60, y: 350 });
    expect(sheet.left()).toBeLessThan(TORN_ENOUGH + 0.06);
  });

  it("tears a small box that isn't square the same way, with narrower strips", () => {
    const sheet = newSheet(170, 196, dice());
    expect(drag(sheet, { x: 6, y: 60 }, { x: 200, y: 60 })).toBeGreaterThan(130);
    expect(covers(sheet.hole.inside, { x: 85, y: 60 })).toBe(true);
    for (const y of [15, 105]) expect(covers(sheet.hole.edge, { x: 85, y })).toBe(false);
    expect(sheet.paperAt({ x: 160, y: 190 })).toBe(true);
    expect(sheet.paperAt({ x: 160, y: 200 })).toBe(false);
  });

  it("tears nothing where the paper has gone already", () => {
    const sheet = newSheet(300, 300, dice());
    drag(sheet, { x: 10, y: 150 }, { x: 290, y: 150 });
    sheet.up();
    const before = sheet.left();
    expect(drag(sheet, { x: 60, y: 150 }, { x: 230, y: 150 })).toBeLessThan(20);
    expect(before - sheet.left()).toBeLessThan(0.05);
  });

  it("gives back the strip that came away, thrown the way the finger was going", () => {
    const sheet = newSheet(350, 350, dice());
    drag(sheet, { x: 10, y: 150 }, { x: 290, y: 150 }, 20);
    const flap = sheet.flap()!;
    expect(flap.to.x).toBeGreaterThan(flap.from.x);
    const scrap = sheet.up()!;
    expect(scrap.velocity.x).toBeGreaterThan(300);
    expect(Math.abs(scrap.angle)).toBeLessThan(0.05);
    expect(scrap.length).toBeGreaterThan(100);
    expect(sheet.flap()).toBeNull();
  });
});
