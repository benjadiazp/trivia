// What joins a town's houses to one another (townBuild.ts): the yard between
// two neighbours, on a terrace where the ground falls, closed by walls to the
// street and behind. Perspicacia «Casa»: a yard with its oven and cistern was
// part of the house, and houses stood so close that one could often walk from
// roof to roof. Without them each house of a quarter stood alone on bare earth,
// and on a slope on a base of its own.
//
// Everything here is worked out from where the houses already stand, never
// from the town's seeded draws, so the houses are the same with or without it
// (a town far from the camera is built without: towns.ts `skipYards`).
import { KIND, type Instance } from "./cities";
import { METER, type ModelInstance } from "./models";
import { gapBetween, hashOf, sampleFootprint, type Box } from "./townStanding";
import { pointGrid, type Street } from "./streets";

/** A house as it stands: its copy and its sides (world units). */
export type Home = { inst: ModelInstance; w: number; d: number };
export const homeBox = (h: Home): Box => ({ x: h.inst.position.x, z: h.inst.position.z, yaw: h.inst.yaw, hw: h.w / 2, hd: h.d / 2 });

/** The widest yard between two houses: past it they are not neighbours. */
const WIDEST = 13 * METER;
/** Narrower than this it is only a slot between two walls, closed at the front. */
const YARD = 1.6 * METER;
/** A yard wall's height over the ground, and how thick it is. */
const HIGH = 1.5 * METER;
const THICK = 0.45 * METER;
/** How far a wall runs into the house it ends at: a house's own wall stands a little in from its sides as measured, and a wall ending at those stood by itself. */
const INTO = 0.5 * METER;
/** The most a yard's terrace stands over its lowest side: past it the hill shows through its upper part. */
const TERRACE = 2 * METER;
/** The way into a yard. */
const DOORWAY = 1.05 * METER;
/** Beaten earth. */
const FLOOR = "#a5845f";

type YardOptions = {
  homes: Home[];
  ground: (x: number, z: number) => number;
  streets: Street[];
  /** Whether something else stands there (great buildings, pools, stairs, the town's walls, a shared courtyard). */
  taken: (box: Box) => boolean;
  color: string;
};

/** Whether a street runs into a box. */
function streetsIn(streets: Street[]) {
  const streetGrid = pointGrid(streets);
  return (b: Box) => {
    let hit = false;
    const c = Math.cos(b.yaw);
    const s = Math.sin(b.yaw);
    streetGrid.near(b.x, b.z, Math.hypot(b.hw, b.hd) + 5 * METER, (st, i) => {
      if (hit) return;
      const { points, width } = streets[st];
      const [px, pz] = points[i];
      const [qx, qz] = points[i + 1] ?? points[i];
      for (const t of [0, 0.5]) {
        const dx = px + (qx - px) * t - b.x;
        const dz = pz + (qz - pz) * t - b.z;
        if (Math.hypot(Math.max(0, Math.abs(dx * c - dz * s) - b.hw), Math.max(0, Math.abs(dx * s + dz * c) - b.hd)) < width / 2 - 0.1 * METER) hit = true;
      }
    });
    return hit;
  };
}

/** A house on a slope: the lowest ground under it and the top of its base. */
export type Based = Home & { bottom: number; top: number };
/** The fall under a house from which walls are built along the slope beside it (m). */
const STEEP = 2.3;
/** One length of such a wall, and the most of them to each side of a house. */
const LENGTH = 2.4 * METER;
const LENGTHS = 7;
/** Fewer in a row are not laid: one or two alone read as blocks left on the hill. */
const LENGTHS_MIN = 3;

/**
 * The retaining walls of the steep quarters (Perspicacia «Casa»: towns on
 * slopes were built on terraces): low ones of field stone, level along the
 * slope from house to house, a strip of earth behind each. One passes before
 * the lowest corner of a tall base, which a slope running across it cuts to a
 * sharp wedge; under the tallest another meets its sides halfway up. (A
 * terrace of its own before each base read as a box stuck to it, and a whole
 * step round it as a tower on a pyramid.) They stop at the next house or
 * street.
 */
export function* bankSteps(o: Omit<YardOptions, "color"> & { bases: Based[]; colorOf: (h: Home) => string }): Generator<string, Instance[], undefined> {
  const { homes, ground } = o;
  const out: Instance[] = [];
  const boxes = homes.map(homeBox);
  const grid = pointGrid([{ points: boxes.map((b) => [b.x, b.z]), width: 0 }]);
  const inStreet = streetsIn(o.streets);
  // The walls laid already, by squares of ground: none runs into another.
  const CELL = 4 * METER;
  const laid = new Map<string, Box[]>();
  const cell = (x: number, z: number) => `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
  const met = (b: Box, own: Set<Box>) => {
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const k of laid.get(cell(b.x + i * CELL, b.z + j * CELL)) ?? []) if (!own.has(k) && gapBetween(b, k) < 0.3 * METER) return true;
    return false;
  };
  /** The way down at a point, and how steep it is. */
  const fall = (x: number, z: number) => {
    const e = 2 * METER;
    const dx = ground(x - e, z) - ground(x + e, z);
    const dz = ground(x, z - e) - ground(x, z + e);
    const len = Math.hypot(dx, dz) || 1e-9;
    return { dx: dx / len, dz: dz / len, slope: len / (2 * e) };
  };
  for (const [n, h] of o.bases.entries()) {
    if (n % 16 === 15) yield "banks";
    const drop = (h.top - h.bottom) / METER;
    if (drop < STEEP) continue;
    const a = homeBox(h);
    const { dx, dz } = fall(a.x, a.z);
    const turn = Math.atan2(dx, dz) - a.yaw;
    // The house's half sides along the slope and down it.
    const along = Math.abs(Math.cos(turn)) * a.hw + Math.abs(Math.sin(turn)) * a.hd;
    const down = Math.abs(Math.sin(turn)) * a.hw + Math.abs(Math.cos(turn)) * a.hd;
    const own = new Set<Box>();
    const color = o.colorOf(h);
    /** The lengths of a wall `high` over the ground before it, its top level at `top`: from (x, z) to one side, on along the slope. */
    const run = (x: number, z: number, side: number, top: number, high: number) => {
      const row: { b: Box; low: number }[] = [];
      for (let k = 0; k < LENGTHS; k++) {
        let f = fall(x, z);
        // Onto the line where the ground lies as far under its top as it stands high.
        for (let it = 0; it < 3; it++) {
          const off = (ground(x, z) - (top - high)) / Math.max(0.25, f.slope);
          const by = Math.max(-2 * METER, Math.min(2 * METER, off));
          x += f.dx * by;
          z += f.dz * by;
          f = fall(x, z);
        }
        // (No terrace on ground nearly level, nor where the line was lost.)
        if (f.slope < 0.2 || Math.abs(ground(x, z) - (top - high)) > 0.6 * METER) break;
        const deep = Math.max(0.8 * METER, Math.min(4 * METER, high / f.slope + 0.4 * METER));
        const b: Box = { x: x - f.dx * (deep / 2), z: z - f.dz * (deep / 2), yaw: Math.atan2(f.dx, f.dz), hw: LENGTH * 0.62, hd: deep / 2 };
        let free = !inStreet(b) && !o.taken(b) && !met(b, own);
        // (It may run into the base it stands before.)
        if (free) grid.near(b.x, b.z, Math.hypot(b.hw, b.hd) + 12 * METER, (_, i) => (free &&= homes[i].inst === h.inst || gapBetween(b, boxes[i]) > 0.1 * METER));
        if (free) {
          row.push({ b, low: sampleFootprint(ground, b.x, b.z, b.yaw, b.hw, b.hd, 3).min });
        } else if (row.length) break;
        x += f.dz * side * LENGTH;
        z -= f.dx * side * LENGTH;
      }
      return row.map((r) => ({ ...r, top }));
    };
    const lay = (row: { b: Box; low: number; top: number }[]) => {
      if (row.length < LENGTHS_MIN) return;
      for (const { b, low, top } of row) {
        out.push({ part: "box", x: b.x, z: b.z, y: low - 0.3 * METER, w: b.hw * 2, h: top - low + 0.3 * METER, d: b.hd * 2, yaw: b.yaw, color, kind: KIND.footing });
        own.add(b);
        const key = cell(b.x, b.z);
        laid.set(key, [...(laid.get(key) ?? []), b]);
      }
    };
    const roll = (k: number) => hashOf(a.x, a.z, 200 + k);
    // Before its lowest corner, from the middle out to either side.
    const high = (1.3 + roll(1) * 0.6) * METER;
    const out0 = down + 0.5 * METER;
    const top = Math.min(ground(a.x + dx * out0, a.z + dz * out0) + high, h.top - 1.5 * METER);
    const x0 = a.x + dx * out0;
    const z0 = a.z + dz * out0;
    const right = run(x0 + (dz * LENGTH) / 2, z0 - (dx * LENGTH) / 2, 1, top, high);
    const left = run(x0 - (dz * LENGTH) / 2, z0 + (dx * LENGTH) / 2, -1, top, high);
    lay([...left, ...right]);
    // From its sides, halfway up.
    if (drop > 4.2)
      for (const side of [-1, 1]) {
        const at = (along + LENGTH * 0.4) * side;
        const tall = (1.2 + roll(3 + side) * 0.6) * METER;
        lay(run(a.x + dz * at, a.z - dx * at, side, h.bottom + (h.top - h.bottom) * (0.5 + roll(6 + side) * 0.15), tall));
      }
  }
  return out;
}

export function* yardSteps(o: YardOptions): Generator<string, Instance[], undefined> {
  const { homes, ground } = o;
  const out: Instance[] = [];
  const boxes = homes.map(homeBox);
  const grid = pointGrid([{ points: boxes.map((b) => [b.x, b.z]), width: 0 }]);
  const inStreet = streetsIn(o.streets);
  const done = new Set<number>();
  for (const [i, a] of boxes.entries()) {
    if (i % 64 === 63) yield "yards";
    const c = Math.cos(a.yaw);
    const s = Math.sin(a.yaw);
    for (const side of [-1, 1]) {
      // The nearest house beside it, wall facing wall.
      let best: { j: number; gap: number; z0: number; z1: number } | null = null;
      grid.near(a.x, a.z, a.hw + WIDEST + 8 * METER, (_, j) => {
        if (j === i) return;
        const b = boxes[j];
        const turn = Math.abs(Math.sin(b.yaw - a.yaw));
        if (turn > 0.26) return;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const lx = (dx * c - dz * s) * side;
        const lz = dx * s + dz * c;
        const flat = Math.abs(Math.cos(b.yaw - a.yaw));
        const gap = lx - a.hw - (b.hw * flat + b.hd * turn);
        const deep = b.hd * flat + b.hw * turn;
        const z0 = Math.max(-a.hd, lz - deep);
        const z1 = Math.min(a.hd, lz + deep);
        if (lx < 0 || gap < 0.2 * METER || gap > WIDEST || z1 - z0 < 3 * METER) return;
        if (!best || gap < best.gap) best = { j, gap, z0, z1 };
      });
      if (!best) continue;
      const { j, gap, z0, z1 } = best as { j: number; gap: number; z0: number; z1: number };
      const key = Math.min(i, j) * homes.length + Math.max(i, j);
      if (done.has(key)) continue;
      done.add(key);
      /** A box of the yard, from its near house's wall: `x0` to `x1` across, `za` to `zb` in depth. */
      const part = (x0: number, x1: number, za: number, zb: number): Box => {
        const lx = side * (a.hw + (x0 + x1) / 2);
        const lz = (za + zb) / 2;
        return { x: a.x + lx * c + lz * s, z: a.z - lx * s + lz * c, yaw: a.yaw, hw: (x1 - x0) / 2, hd: (zb - za) / 2 };
      };
      const yard = part(0, gap, z0, z1);
      if (inStreet(yard) || o.taken(yard)) continue;
      // Another house reaching in between.
      let shared = false;
      const inner = part(0.1 * METER, gap - 0.1 * METER, z0, z1);
      grid.near(yard.x, yard.z, Math.hypot(yard.hw, yard.hd) + 8 * METER, (_, k) => (shared ||= k !== i && k !== j && gapBetween(inner, boxes[k]) < 0));
      if (shared) continue;
      const put = (b: Box, bottom: number, top: number, color: string, kind: number) => out.push({ part: "yard", x: b.x, z: b.z, y: bottom, w: b.hw * 2, h: top - bottom, d: b.hd * 2, yaw: b.yaw, color, kind });
      let floor = -Infinity;
      if (gap > YARD) {
        const f = sampleFootprint(ground, yard.x, yard.z, yard.yaw, yard.hw, yard.hd, 3);
        // Not over the floor of the lower house: it would cut across its windows.
        floor = Math.max(f.min, Math.min(f.max + 0.06 * METER, f.min + TERRACE, Math.min(homes[i].inst.position.y, homes[j].inst.position.y) + 0.3 * METER));
        put(yard, f.min - 0.3 * METER, floor, FLOOR, KIND.footing);
      }
      /** A length of wall, in pieces where the ground falls along it. */
      const wall = (x0: number, x1: number, z: number) => {
        if (x0 === 0) x0 = -INTO;
        if (x1 === gap) x1 = gap + INTO;
        const whole = part(x0, x1, z - THICK / 2, z + THICK / 2);
        const g = sampleFootprint(ground, whole.x, whole.z, whole.yaw, whole.hw, whole.hd, 3);
        const n = Math.min(4, Math.max(1, Math.round((g.max - g.min) / (0.9 * METER))));
        for (let k = 0; k < n; k++) {
          const b = n === 1 ? whole : part(x0 + ((x1 - x0) * k) / n, x0 + ((x1 - x0) * (k + 1)) / n, z - THICK / 2, z + THICK / 2);
          const f = n === 1 ? g : sampleFootprint(ground, b.x, b.z, b.yaw, b.hw, b.hd, 2);
          put(b, f.min - 0.3 * METER, Math.max(f.max, Math.min(floor, f.max + METER)) + HIGH, o.color, KIND.yard);
        }
      };
      const front = z1 - THICK;
      if (gap <= YARD) {
        wall(0, gap, front);
        continue;
      }
      // To the street, with a way in beside one of the houses.
      const door = gap > 2.6 * METER ? DOORWAY : 0;
      const first = hashOf(yard.x, yard.z, 21) < 0.5;
      wall(first ? door : 0, first ? gap : gap - door, front);
      wall(0, gap, z0 + THICK);
      // A store or a stable against the back wall of the wider ones.
      if (gap > 4.6 * METER && hashOf(yard.x, yard.z, 22) < 0.6) {
        const w = (2.6 + hashOf(yard.x, yard.z, 23) * 1.6) * METER;
        const x0 = hashOf(yard.x, yard.z, 24) < 0.5 ? 0 : gap - w;
        const b = part(x0, x0 + w, z0 + THICK / 2, z0 + THICK / 2 + Math.min(2.8 * METER, (z1 - z0) * 0.5));
        const f = sampleFootprint(ground, b.x, b.z, b.yaw, b.hw, b.hd, 2);
        put(b, f.min - 0.3 * METER, Math.max(f.max, Math.min(floor, f.max + METER)) + 2.5 * METER, o.color, KIND.yard);
      }
    }
  }
  return out;
}
