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

export function* yardSteps(o: YardOptions): Generator<string, Instance[], undefined> {
  const { homes, ground } = o;
  const out: Instance[] = [];
  const boxes = homes.map(homeBox);
  const grid = pointGrid([{ points: boxes.map((b) => [b.x, b.z]), width: 0 }]);
  const streetGrid = pointGrid(o.streets);
  /** Whether a street runs into this box. */
  const inStreet = (b: Box) => {
    let hit = false;
    const c = Math.cos(b.yaw);
    const s = Math.sin(b.yaw);
    streetGrid.near(b.x, b.z, Math.hypot(b.hw, b.hd) + 5 * METER, (st, i) => {
      if (hit) return;
      const { points, width } = o.streets[st];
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
