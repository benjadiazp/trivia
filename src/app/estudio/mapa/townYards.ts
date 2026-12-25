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
import { gapBetween, hashOf, sampleFootprint, type Box, SET_BACK } from "./townStanding";
import { pointGrid, resample, type Street } from "./streets";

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

type YardOptions = {
  homes: Home[];
  ground: (x: number, z: number) => number;
  streets: Street[];
  /** Whether something else stands there (great buildings, pools, stairs, the town's walls, a shared courtyard). */
  taken: (box: Box) => boolean;
  color: string;
};

/** Whether a street runs into a box. */
export function streetsIn(streets: Street[]) {
  // (Asked every 2 m: a street's last stretch, to the one it joins, may be 15 m
  // without a point between, and yards' walls stood across those.)
  const dense = streets.map((st) => ({ points: resample(st.points, 2 * METER), width: st.width }));
  const streetGrid = pointGrid(dense);
  return (b: Box) => {
    let hit = false;
    const c = Math.cos(b.yaw);
    const s = Math.sin(b.yaw);
    streetGrid.near(b.x, b.z, Math.hypot(b.hw, b.hd) + 5 * METER, (st, i) => {
      if (hit) return;
      const { points, width } = dense[st];
      const dx = points[i][0] - b.x;
      const dz = points[i][1] - b.z;
      hit = Math.hypot(Math.max(0, Math.abs(dx * c - dz * s) - b.hw), Math.max(0, Math.abs(dx * s + dz * c) - b.hd)) < width / 2 - 0.1 * METER;
    });
    return hit;
  };
}

/** A house on a slope: the lowest ground under it and the top of its base. */
export type Based = Home & { bottom: number; top: number };
/** A house turned to its slope (townSlopes.ts), its door on the lower side: the level of its floor. */
export type Fronted = Home & { floor: number };
/** Its terrace: how far before the door (m), and how high its wall may stand (m). */
const APRON = [2.4, 1.7, 1.2];
const APRON_HIGH = 3;
/** A floor this high (m) over the ground before it has steps up its base, not a terrace. */
const APRON_RISE = 2;
/** One length of a terrace's wall, and the most of them to each side of a house. */
const LENGTH = 2.4 * METER;
const LENGTHS = 7;

/** The room to step off a flight at its low end: how far on, and half how wide (a walker's body and a little more). */
const LANDING = 0.9 * METER;
const LANDING_HALF = 0.35 * METER;
export const landingOf = (steps: Box): Box => {
  const lx = steps.hw + LANDING / 2;
  return { x: steps.x + lx * Math.cos(steps.yaw), z: steps.z - lx * Math.sin(steps.yaw), yaw: steps.yaw, hw: LANDING / 2, hd: LANDING_HALF };
};

/** How thick a shared courtyard's wall is (townBuild.ts). */
export const COURT_THICK = 0.5 * METER;
/** Whether a block is one of those: it is drawn as the footings are, and no house's or great building's is so narrow. */
export const isCourtWall = (k: Instance) => k.kind === KIND.footing && k.d < COURT_THICK * 1.1;

/** Where a path to a door begins (`at`), and where one steps down to it from (`from`: the low end of the steps, the terrace's edge); `aside`: another way to begin, where something stands in this one. */
export type Foot = { from: [number, number]; at: [number, number]; aside?: Foot };

/**
 * The terraces of the steep quarters: before each house that faces down its slope, a
 * strip of earth level with its floor behind a low wall of field stone, with
 * steps down at one end, and on along the slope at that level to the next
 * house, terrace or street, so that the doors of a row open onto a lane.
 * (Walls laid by themselves over the open ground, not joined to a house, read
 * as loose beams.)
 */
export function* bankSteps(o: Omit<YardOptions, "color"> & { fronts: Fronted[]; colorOf: (h: Home) => string; /** The walls of the yards and the shared courtyards: none of the steps ends against one. */ walls: Box[] }): Generator<string, { blocks: Instance[]; /** Where each door's way down reaches the hill, or the house itself where its door has no terrace: its steps are laid last (townDoors.ts). */ feet: (Foot | Fronted)[]; /** The level before a door, where the household's things stand: x, z, its height and the house's turn. */ sills: { inst: ModelInstance; x: number; z: number; y: number; yaw: number }[] }, undefined> {
  const { homes, ground } = o;
  const out: Instance[] = [];
  const feet: (Foot | Fronted)[] = [];
  const sills: { inst: ModelInstance; x: number; z: number; y: number; yaw: number }[] = [];
  const boxes = homes.map(homeBox);
  const grid = pointGrid([{ points: boxes.map((b) => [b.x, b.z]), width: 0 }]);
  const inStreet = streetsIn(o.streets);
  // The terraces laid already, by squares of ground: none runs into another.
  const CELL = 6 * METER;
  const laid = new Map<number, Box[]>();
  const cells = (b: Box, visit: (key: number) => void) => {
    const r = Math.hypot(b.hw, b.hd) + 0.3 * METER;
    for (let i = Math.floor((b.x - r) / CELL); i <= Math.floor((b.x + r) / CELL); i++) for (let j = Math.floor((b.z - r) / CELL); j <= Math.floor((b.z + r) / CELL); j++) visit(i * 4194304 + j);
  };
  /** Whether a house or a terrace stands there. */
  const stands = (b: Box, own: Set<Box>, self: Home) => {
    let hit = false;
    cells(b, (key) => (hit ||= !!laid.get(key)?.some((k) => !own.has(k) && gapBetween(b, k) < 0.1 * METER)));
    if (!hit) grid.near(b.x, b.z, Math.hypot(b.hw, b.hd) + 9 * METER, (_, i) => (hit ||= homes[i].inst !== self.inst && gapBetween(b, boxes[i]) < 0.05 * METER));
    return hit;
  };
  const free = (b: Box, own: Set<Box>, self: Home) => !inStreet(b) && !o.taken(b) && !stands(b, own, self);
  const wallGrid = pointGrid([{ points: o.walls.map((w) => [w.x, w.z]), width: 0 }]);
  const longest = o.walls.reduce((r, w) => Math.max(r, Math.hypot(w.hw, w.hd)), 0);
  const atWall = (b: Box) => {
    let hit = false;
    wallGrid.near(b.x, b.z, Math.hypot(b.hw, b.hd) + longest, (_, i) => (hit ||= gapBetween(b, o.walls[i]) < 0));
    return hit;
  };
  /** The way down at a point, and how steep it is. */
  const fall = (x: number, z: number) => {
    const e = 2 * METER;
    const dx = ground(x - e, z) - ground(x + e, z);
    const dz = ground(x, z - e) - ground(x, z + e);
    const len = Math.hypot(dx, dz) || 1e-9;
    return { dx: dx / len, dz: dz / len, slope: len / (2 * e) };
  };
  // The houses' own terraces first: a lane from one never takes the ground before another's door.
  const begun: { h: Fronted; b: Box; own: Set<Box> }[] = [];
  const keep = (b: Box, own?: Set<Box>) => {
    own?.add(b);
    cells(b, (key) => {
      const list = laid.get(key);
      if (list) list.push(b);
      else laid.set(key, [b]);
    });
  };
  const lay = (b: Box, low: number, top: number, color: string, own: Set<Box>) => {
    out.push({ part: "bank", x: b.x, z: b.z, y: low - 0.3 * METER, w: b.hw * 2, h: top - low + 0.3 * METER, d: b.hd * 2, yaw: b.yaw, color, kind: KIND.terrace });
    keep(b, own);
  };
  for (const [n, h] of o.fronts.entries()) {
    if (n % 32 === 31) yield "banks";
    const a = homeBox(h);
    const c = Math.cos(a.yaw);
    const s = Math.sin(a.yaw);
    const at = (lx: number, lz: number): [number, number] => [a.x + lx * c + lz * s, a.z - lx * s + lz * c];
    const [px, pz] = at(0, a.hd + 0.4 * METER);
    const own = new Set<Box>();
    let level = false;
    const color = o.colorOf(h);
    for (const deep of h.floor - ground(px, pz) > APRON_RISE * METER ? [] : APRON) {
      let done = false;
      for (const wide of [1, 0]) {
        // (From the wall itself, under the eaves.)
        const [x, z] = at(0, a.hd + ((deep - SET_BACK) / 2) * METER);
        const b: Box = { x, z, yaw: a.yaw, hw: a.hw + wide * METER, hd: ((deep + SET_BACK) / 2) * METER };
        const f = sampleFootprint(ground, x, z, b.yaw, b.hw, b.hd, 3);
        if (h.floor - f.min > APRON_HIGH * METER || !free(b, own, h)) continue;
        done = true;
        // (At the end away from the steps, against the house.)
        const first = hashOf(a.x, a.z, 201) < 0.5 ? -1 : 1;
        const sill = at(-first * (a.hw - 0.9 * METER), a.hd + 0.35 * METER);
        const low = h.floor - f.min < 0.25 * METER;
        if (!low) sills.push({ inst: h.inst, x: sill[0], z: sill[1], y: h.floor, yaw: a.yaw });
        // (Over its edge: in the middle, or nearer one end where something stands before that.)
        const over = (lx: number, aside?: Foot): Foot => ({ from: at(lx, a.hd + deep * METER), at: at(lx, a.hd + (deep + 0.6) * METER), aside });
        const end = b.hw - 0.6 * METER;
        feet.push(over(0, over(first * end, over(-first * end))));
        if (low) break;
        lay(b, f.min, h.floor, color, own);
        begun.push({ h, b, own });
        // Steps down along its wall, from one end (the other where something stands in the way).
        const lz = a.hd + (deep + 0.6) * METER;
        const rise = h.floor - ground(...at(0, lz));
        if (rise < 0.4 * METER) break;
        const run = Math.min(b.hw * 1.4, rise * 1.2);
        for (const side of [first, -first]) {
          const [sx, sz] = at(side * (b.hw - run / 2), lz);
          const st: Box = { x: sx, z: sz, yaw: a.yaw + (side > 0 ? Math.PI : 0), hw: run / 2, hd: 0.5 * METER };
          // (With room to step off them.)
          const off = landingOf(st);
          if (!free(st, own, h) || stands(off, own, h) || atWall(st) || atWall(off)) continue;
          const g = sampleFootprint(ground, sx, sz, st.yaw, st.hw, st.hd, 2);
          out.push({ part: "steps", x: sx, z: sz, y: g.min - 0.1 * METER, w: run, h: h.floor - g.min + 0.1 * METER, d: 1 * METER, yaw: st.yaw, color, kind: KIND.steps });
          keep(st, own);
          // (No lane is laid there later, its own no more than another's.)
          keep(off);
          const last = at(side * (b.hw - run), lz);
          feet[feet.length - 1] = { from: last, at: at(side * (b.hw - run - 0.9 * METER), lz + 0.5 * METER), aside: { from: last, at: at(side * (b.hw - run - 0.6 * METER), lz) } };
          break;
        }
        break;
      }
      if (done) {
        level = true;
        break;
      }
    }
    if (!level) feet.push(h);
  }
  // On along the slope, on the line where the ground lies as far under the terrace's top as at its wall.
  for (const [n, { h, b: from, own }] of begun.entries()) {
    if (n % 16 === 15) yield "banks";
    const c = Math.cos(from.yaw);
    const s = Math.sin(from.yaw);
    for (const side of [-1, 1]) {
      const lx = side * (from.hw + LENGTH / 2);
      let x = from.x + lx * c + from.hd * s;
      let z = from.z - lx * s + from.hd * c;
      const high = Math.max(0.7 * METER, Math.min(2 * METER, h.floor - ground(from.x + from.hd * s, from.z + from.hd * c)));
      const row: { b: Box; low: number }[] = [];
      let met = false;
      for (let k = 0; k < LENGTHS; k++) {
        let f = fall(x, z);
        for (let it = 0; it < 3; it++) {
          const by = Math.max(-1.5 * METER, Math.min(1.5 * METER, (ground(x, z) - (h.floor - high)) / Math.max(0.25, f.slope)));
          x += f.dx * by;
          z += f.dz * by;
          f = fall(x, z);
        }
        // (None on ground nearly level, nor where the line was lost.)
        if (f.slope < 0.2 || Math.abs(ground(x, z) - (h.floor - high)) > 0.5 * METER) break;
        const deep = Math.max(1.2 * METER, Math.min(4 * METER, high / f.slope + 0.4 * METER));
        const b: Box = { x: x - f.dx * (deep / 2), z: z - f.dz * (deep / 2), yaw: Math.atan2(f.dx, f.dz), hw: LENGTH * 0.58, hd: deep / 2 };
        if (!free(b, own, h)) {
          met = true;
          break;
        }
        row.push({ b, low: sampleFootprint(ground, b.x, b.z, b.yaw, b.hw, b.hd, 3).min });
        x += f.dz * side * LENGTH;
        z -= f.dx * side * LENGTH;
      }
      // One that ends in the open after a length or two is a stub: left out.
      if (row.length && (met || row.length > 2)) for (const { b, low } of row) lay(b, low, h.floor, o.colorOf(h), own);
    }
  }
  return { blocks: out, feet, sills };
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
        // (The wall that shows below it in its yard's stone, its top beaten earth.)
        put(yard, f.min - 0.3 * METER, floor, o.color, KIND.terrace);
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
