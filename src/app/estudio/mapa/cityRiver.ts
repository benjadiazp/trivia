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

/** Distance from a point to a polyline, and where along it (world units). */
export function nearestOnLine(line: XZ[], x: number, z: number) {
  let best = Infinity;
  let at = 0;
  let run = 0;
  let px = 0;
  let pz = 0;
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1];
    const [bx, bz] = line[i];
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz) || 1e-12;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (len * len)));
    const qx = ax + dx * t;
    const qz = az + dz * t;
    const d = Math.hypot(x - qx, z - qz);
    if (d < best) {
      best = d;
      at = run + len * t;
      px = qx;
      pz = qz;
    }
    run += len;
  }
  return { d: best, at, x: px, z: pz };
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
    if (!onBridge) return nearestOnLine(path, x, z).d < half + margin * METER;
    // The bridge carries the streets across: wide enough for the street
    // planner's cells (some 25 m in a city this size).
    if (Math.abs(z - bridge[1]) < Math.max(bridgeHalf, 22 * METER) && Math.abs(x - bridge[0]) < half + (margin + 20) * METER) return false;
    return nearestOnLine(path, x, z).d < half + margin * METER;
  };
  const inMoat = (x: number, z: number) =>
    moat.length > 1 && x > moatBox.minX && x < moatBox.maxX && z > moatBox.minZ && z < moatBox.maxZ && nearestOnLine(moat, x, z).d < (plan.moat.width * METER) / 2;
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
