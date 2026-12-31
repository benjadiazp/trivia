// A river running through a researched town (Babilonia astride the
// Éufrates, Perspicacia «Babilonia»), from the town's plan in towns.json:
// its course, width, the moat round the walls, the canal and the marsh where
// it was turned, and the bridge. The terrain there has a sample every 2 km
// or so, too coarse to hold a river 120 m wide, so the river is drawn on its
// own (babylon.ts) and the town keeps its houses, streets and walls off it
// with `wetAt` (towns.ts).
import { METER } from "./units";

type LatLon = [number, number];
type XZ = [number, number];

export type CityRiverPlan = {
  path: LatLon[];
  width: number;
  canal: LatLon[];
  canalWidth: number;
  marsh: LatLon[];
  moat: { offset: number; width: number };
  bridge: { at: LatLon; length: number; width: number };
};

/** The bridge's deck over the ground (metres), the length of the way up to it at each end, and its steps. */
const DECK_TOP = 4.3;
const RAMP = 24;
const RAMP_STEPS = 12;

/** A river beside a town, and the moat round its walls: no part of either within them (Nínive). */
export type WatersidePlan = { river: LatLon[]; width: number; moat: { offset: number; width: number } };
/** The way over a moat before each gate: the earth left undug (m). No source tells how they crossed it: ours. */
const CAUSEWAY = 18;

/**
 * Distance from a point to a polyline, and the point of it that is nearest
 * (world units). `within`: only a distance under it matters; anything
 * farther is given as Infinity, and most of the line is passed over. (The
 * fields ask this of every plot: along the whole Éufrates it took a second
 * and more of Babilonia's story.)
 */
export function nearestOnLine(line: XZ[], x: number, z: number, within = Infinity) {
  let best = within;
  let px = 0;
  let pz = 0;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1];
    const b = line[i];
    const ax = a[0];
    const az = a[1];
    const bx = b[0];
    const bz = b[1];
    // A stretch whose box is no nearer than the best so far.
    if ((ax < bx ? ax : bx) - x >= best || x - (ax > bx ? ax : bx) >= best || (az < bz ? az : bz) - z >= best || z - (az > bz ? az : bz) >= best) continue;
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz) || 1e-12;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (len * len)));
    const qx = ax + dx * t;
    const qz = az + dz * t;
    const d = Math.hypot(x - qx, z - qz);
    if (d < best) {
      best = d;
      px = qx;
      pz = qz;
    }
  }
  return { d: best < within ? best : Infinity, x: px, z: pz };
}

/** The river's lines in world x, z, and what is wet (river or moat) for building. */
export function cityRiver(plan: CityRiverPlan, walls: LatLon[], project: (lat: number, lon: number) => XZ) {
  const path = plan.path.map(([a, b]) => project(a, b));
  const canal = plan.canal.map(([a, b]) => project(a, b));
  const marsh = plan.marsh.map(([a, b]) => project(a, b));
  const bridge = project(...plan.bridge.at);
  const ring = walls.map(([a, b]) => project(a, b));
  const cx = ring.reduce((s, p) => s + p[0], 0) / (ring.length || 1);
  const cz = ring.reduce((s, p) => s + p[1], 0) / (ring.length || 1);
  // The moat: the ring pushed out from the middle by its offset.
  const moat: XZ[] = ring.map(([x, z]) => {
    const d = Math.hypot(x - cx, z - cz) || 1;
    const k = (plan.moat.offset * METER) / d;
    return [x + (x - cx) * k, z + (z - cz) * k];
  });
  if (moat.length) moat.push(moat[0]);
  const half = (plan.width * METER) / 2;
  const box = (pts: XZ[], pad: number) => ({
    minX: Math.min(...pts.map((p) => p[0])) - pad,
    maxX: Math.max(...pts.map((p) => p[0])) + pad,
    minZ: Math.min(...pts.map((p) => p[1])) - pad,
    maxZ: Math.max(...pts.map((p) => p[1])) + pad,
  });
  const riverBox = box(path, half + 30 * METER);
  const moatBox = box(moat.length ? moat : [[cx, cz]], plan.moat.width * METER);
  // The bridge lies across the stretch of the river nearest to it.
  let i0 = 1;
  for (let i = 1, best = Infinity; i < path.length; i++) {
    const d = nearestOnLine([path[i - 1], path[i]], bridge[0], bridge[1]).d;
    if (d < best) [best, i0] = [d, i];
  }
  const bridgeYaw = Math.atan2(path[i0][0] - path[i0 - 1][0], path[i0][1] - path[i0 - 1][1]);
  const acrossX = Math.cos(bridgeYaw);
  const acrossZ = -Math.sin(bridgeYaw);
  // Its surfaces along it, in metres from its middle: the deck, and broad
  // steps down to the streets at each end (half over the bank, half beyond).
  const flat = plan.bridge.length / 2 - RAMP / 2;
  const bridgeParts = [{ at: 0, length: flat * 2, top: DECK_TOP }];
  for (const side of [-1, 1])
    for (let k = 0; k < RAMP_STEPS; k++) {
      const length = RAMP / RAMP_STEPS;
      bridgeParts.push({ at: side * (flat + (k + 0.5) * length), length, top: DECK_TOP * (1 - (k + 1) / (RAMP_STEPS + 1)) });
    }
  /**
   * A street's point drawn in onto the bridge: the streets' planner works in
   * cells of some 25 m, so they crossed the water beside the deck. Everything
   * within 24 m of its line comes to within 1.5 m of it, what is farther
   * makes room, and beyond its ends the streets open out again.
   */
  const ontoBridge = ([x, z]: XZ): XZ => {
    const dx = (x - bridge[0]) / METER;
    const dz = (z - bridge[1]) / METER;
    const along = Math.abs(dx * acrossX + dz * acrossZ);
    const side = -dx * acrossZ + dz * acrossX;
    const off = Math.abs(side);
    const end = flat + RAMP;
    if (off >= 45 || along >= end + 25) return [x, z];
    const drawn = off < 24 ? (off * 1.5) / 24 : 1.5 + ((off - 24) * 43.5) / 21;
    const k = Math.min(1, (end + 25 - along) / 25);
    const move = Math.sign(side) * (drawn - off) * k * METER;
    return [x - acrossZ * move, z + acrossX * move];
  };
  const bridgeHalf = (plan.bridge.width * METER) / 2 + 3 * METER;
  /** In the river (with its quays, `margin` metres more); on the bridge only if `bridge` is false. */
  const inRiver = (x: number, z: number, margin = 0, onBridge = true) => {
    if (x < riverBox.minX || x > riverBox.maxX || z < riverBox.minZ || z > riverBox.maxZ) return false;
    const reach = half + margin * METER;
    if (!onBridge) return nearestOnLine(path, x, z, reach).d < reach;
    // The bridge carries the streets across: wide enough for the street
    // planner's cells (some 25 m in a city this size).
    if (Math.abs(z - bridge[1]) < Math.max(bridgeHalf, 22 * METER) && Math.abs(x - bridge[0]) < half + (margin + 20) * METER) return false;
    return nearestOnLine(path, x, z, reach).d < reach;
  };
  const inMoat = (x: number, z: number) =>
    moat.length > 1 && x > moatBox.minX && x < moatBox.maxX && z > moatBox.minZ && z < moatBox.maxZ && nearestOnLine(moat, x, z, (plan.moat.width * METER) / 2).d < Infinity;
  return {
    path,
    canal,
    marsh,
    moat,
    bridge,
    bridgeYaw,
    bridgeWidth: plan.bridge.width,
    bridgeParts,
    ontoBridge,
    half,
    inRiver,
    inMoat,
    /** Wet for building: the river with its quays, and the moat. */
    wetAt: (x: number, z: number) => inRiver(x, z, 25, false) || inMoat(x, z),
    /** Wet for the streets: the same, except that they cross on the bridge. */
    wetForStreets: (x: number, z: number) => inRiver(x, z, 25) || inMoat(x, z),
  };
}

/** The same for a river beside a town and its moat, a ditch before each stretch of wall that stops at the gates' causeways. */
export function cityWaterside(plan: WatersidePlan, walls: LatLon[], gates: { lat: number; lon: number }[], project: (lat: number, lon: number) => XZ) {
  const path = plan.river.map(([a, b]) => project(a, b));
  const ring = walls.map(([a, b]) => project(a, b));
  const ways = gates.map((g) => project(g.lat, g.lon));
  // The wall's line moved out by the offset, square to it, its corners on the mitre.
  const n = ring.length;
  const turn = Math.sign(ring.reduce((s, [x, z], i) => s + x * ring[(i + 1) % n][1] - ring[(i + 1) % n][0] * z, 0));
  const out = (i: number): XZ => {
    const [a, b] = [ring[(i + n) % n], ring[(i + 1 + n) % n]];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [((b[1] - a[1]) / len) * turn, (-(b[0] - a[0]) / len) * turn];
  };
  const beyond = (d: number) => ring.map(([x, z], i): XZ => {
    const [p, q] = [out(i - 1), out(i)];
    const k = (d * METER) / Math.max(0.5, 1 + p[0] * q[0] + p[1] * q[1]);
    return [x + (p[0] + q[0]) * k, z + (p[1] + q[1]) * k];
  });
  const line = beyond(plan.moat.offset);
  line.push(line[0]);
  // Cut where a gate's way goes over.
  const reach = (plan.moat.offset + 6) * METER;
  const moats: XZ[][] = [];
  let run: XZ[] = [];
  const end = () => {
    if (run.length > 2) moats.push(run);
    run = [];
  };
  const step = 6 * METER;
  for (let i = 0; i + 1 < line.length; i++) {
    const [[ax, az], [bx, bz]] = [line[i], line[i + 1]];
    const len = Math.hypot(bx - ax, bz - az);
    const parts = Math.max(1, Math.round(len / step));
    for (let k = 0; k < parts; k++) {
      const [x, z] = [ax + ((bx - ax) * k) / parts, az + ((bz - az) * k) / parts];
      const [ux, uz] = [(bx - ax) / len, (bz - az) / len];
      const over = ways.some(([gx, gz]) => Math.abs((gx - x) * ux + (gz - z) * uz) < (CAUSEWAY / 2) * METER && Math.hypot(gx - x, gz - z) < reach);
      if (over) end();
      else run.push([x, z]);
    }
  }
  // (The ring closes on itself: its last stretch goes on into its first.)
  if (run.length && moats.length && moats[0][0][0] === line[0][0] && moats[0][0][1] === line[0][1]) moats[0] = [...run, ...moats[0]];
  else end();
  // How far the lines are from the middle of each square of 40 m asked about:
  // most of the answers, without going along 12 km of moat again.
  const SQUARE = 40 * METER;
  const CORNER = SQUARE * Math.SQRT1_2;
  const middles = new Map<number, [river: number, moat: number, wall: number]>();
  const closedRing = [...ring, ring[0]];
  const riverAt = (x: number, z: number) => nearestOnLine(path, x, z).d;
  const wallAt = (x: number, z: number) => nearestOnLine(closedRing, x, z).d;
  const moatAt = (x: number, z: number) => moats.reduce((d, m) => Math.min(d, nearestOnLine(m, x, z).d), Infinity);
  const within = (x: number, z: number, d: number, which: 0 | 1 | 2) => {
    const [i, j] = [Math.floor(x / SQUARE), Math.floor(z / SQUARE)];
    const key = i * 2097152 + j;
    let m = middles.get(key);
    if (!m) middles.set(key, (m = [riverAt((i + 0.5) * SQUARE, (j + 0.5) * SQUARE), moatAt((i + 0.5) * SQUARE, (j + 0.5) * SQUARE), wallAt((i + 0.5) * SQUARE, (j + 0.5) * SQUARE)]));
    if (m[which] > d + CORNER) return false;
    if (m[which] < d - CORNER) return true;
    return (which === 2 ? wallAt(x, z) : which ? moatAt(x, z) : riverAt(x, z)) < d;
  };
  const half = (plan.width * METER) / 2;
  const inRiver = (x: number, z: number, margin = 0) => within(x, z, half + margin * METER, 0);
  const inMoat = (x: number, z: number, margin = 0) => within(x, z, (plan.moat.width / 2 + margin) * METER, 1);
  const wetAt = (x: number, z: number) => inMoat(x, z) || inRiver(x, z, 25);
  /** On the wall or at its foot (its towers stand out 13 m from the line). */
  const nearWall = (x: number, z: number) => within(x, z, 18 * METER, 2);
  // The highways go round outside the moat, not between it and the wall: 35 m from this line (roadRoute.ts).
  return { path, moats, round: beyond(plan.moat.offset - 3), inRiver, inMoat, nearWall, wetAt, wetForStreets: wetAt };
}
