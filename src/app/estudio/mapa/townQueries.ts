// What the rest of the map asks of the towns standing (towns.ts): the
// farmland's countryside, the painted roads' towns and the walk's obstacles.
import { KIND } from "./cities";
import { METER, MODELS } from "./models";
import { wallBlocks } from "./cityWalls";
import type { Instance } from "./cities";
import type { Built } from "./townBuild";

/**
 * The towns built now, for their farmland (farmland.ts): middle, radius,
 * outline, the streets out of their gates and what they set down outside
 * (threshing floors, presses, folds, the well), which no field covers.
 * In steps: looking through every town's houses at once took 20-50 ms of a
 * frame on a phone after a change of year.
 */
export function* countrysideOf(built: Built[]) {
  const SPOTS: Record<string, number> = { "threshing-floor": 14, "olive-press": 9, "wine-press": 9, sheepfold: 12, well: 8, cart: 5 };
  const out = [];
  let looked = 0;
  for (const b of [...built]) {
    const spots: [number, number, number][] = [];
    for (const m of b.models) {
      if (++looked % 2500 === 0) yield;
      const r = SPOTS[m.model];
      if (r !== undefined) spots.push([m.position.x, m.position.z, r * METER]);
    }
    out.push({
      id: b.id,
      key: b.key,
      x: b.center[0],
      z: b.center[1],
      r: b.poly ? Math.max(...b.poly.map(([x, z]) => Math.hypot(x - b.center[0], z - b.center[1]))) : 60 * METER,
      poly: b.poly,
      open: b.open,
      razed: b.razed,
      exits: b.exits.map((e) => ({ points: e.points, width: e.width })),
      spots,
    });
  }
  return out;
}

/** Every standing town, for the painted roads (roads.ts): its outline, gates and ways out, streets. */
export const paintableOf = (built: Built[]) =>
  built
    .filter((b) => !b.razed && b.poly)
    .map((b) => {
      const poly = b.poly!;
      const xs = poly.map((p) => p[0]);
      const zs = poly.map((p) => p[1]);
      return {
        id: b.id,
        poly,
        box: [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)] as [number, number, number, number],
        // Also one whose walls are left out for now (phones, from afar).
        walled: !!b.wall || b.noWall,
        // Each way out starts at its gate, then straight out of it (streets.ts exitRoad).
        gates: b.exits.filter((e) => e.points.length > 1).map((e) => e.points[0]),
        houses: b.houses,
        streets: b.streets,
        exits: b.exits,
        paths: b.paths,
        paved: b.paved,
        plazas: b.plazas,
      };
    });

/** How high a step a walker takes: from a terrace's edge or a flight's first step (world units). */
const STEP_UP = 0.55 * METER;
/** The crack between a flight of steps and the wall it goes up along: stepped over, not fallen into. */
const GAP = 0.15 * METER;
/** Half the crack between two terraces side by side, too narrow for a body: whoever fell in could not get out. */
const CRACK = 0.09 * METER;
/** What people walk on top of: a hill house's terrace, a yard's beaten floor, the steps up to them. */
const walkedOn = (k: Instance) => k.kind === KIND.terrace || k.kind === KIND.steps;
/** The top of one of those at a point within `r` of it, or -Infinity: steps are taken as the slope they climb (high at their -x). */
const topOf = (k: Instance, x: number, z: number, r: number) => {
  const dx = x - k.x;
  const dz = z - k.z;
  if (Math.abs(dx) > k.w + k.d || Math.abs(dz) > k.w + k.d) return -Infinity;
  const c = Math.cos(k.yaw);
  const s = Math.sin(k.yaw);
  const lx = dx * c - dz * s;
  if (Math.abs(lx) > k.w / 2 + r || Math.abs(dx * s + dz * c) > k.d / 2 + r) return -Infinity;
  return k.y + k.h * (k.kind === KIND.steps ? Math.max(0, Math.min(1, 0.5 - lx / k.w)) : 1);
};
/** How far a body of radius `r` at a point reaches into one of those, over the ground: up to `r` with its middle outside. */
const depthIn = (k: Instance, x: number, z: number, r: number) => {
  const c = Math.cos(k.yaw);
  const s = Math.sin(k.yaw);
  return r + Math.min(k.w / 2 - Math.abs((x - k.x) * c - (z - k.z) * s), k.d / 2 - Math.abs((x - k.x) * s + (z - k.z) * c));
};
/**
 * For the walk alone: the terrace, yard floor or steps under a point, or
 * -Infinity. (Not among `raised`, which the crowds go through for each person
 * in every frame: a hill town has thousands of these, and no street crosses one.)
 */
export function terraceAt(built: Built[], x: number, z: number) {
  let y = -Infinity;
  for (const b of built) if (Math.hypot(b.center[0] - x, b.center[1] - z) < 0.3) for (const k of b.blocks) if (walkedOn(k)) y = Math.max(y, topOf(k, x, z, k.kind === KIND.steps ? GAP : CRACK));
  return y;
}

/**
 * For the walk: whether a body of radius r (world units) at x, z would be
 * inside a house, a great building, a wall or a tower (a gate lets
 * people through, its sides don't). With `feet`, the height a walker stands
 * at, a terrace or its steps stop only one who would have to climb onto them;
 * and `from`, where the walker is now: one who stepped off its edge stands with
 * half a body in its wall, and may go along it or away, never deeper.
 */
export function blockedIn(built: Built[], x: number, z: number, r: number, feet?: number, from?: { x: number; z: number }) {
  const inBox = (cx: number, cz: number, yaw: number, hw: number, hd: number) => {
    const dx = x - cx;
    const dz = z - cz;
    const lx = dx * Math.cos(yaw) - dz * Math.sin(yaw);
    const lz = dx * Math.sin(yaw) + dz * Math.cos(yaw);
    return Math.abs(lx) < hw + r && Math.abs(lz) < hd + r;
  };
  for (const b of built) {
    if (Math.hypot(b.center[0] - x, b.center[1] - z) > 0.3) continue;
    for (const [hx, hz] of b.houses) if (Math.abs(hx - x) < 5 * METER && Math.abs(hz - z) < 5 * METER && Math.hypot(hx - x, hz - z) < 3.4 * METER + r) return true;
    // Not the footings and the yards' floors: low, under what stands on them (and a gate's passage).
    for (const k of b.blocks) {
      if (feet !== undefined && walkedOn(k)) {
        // (Half a body's width: the steps lie along the wall they lead up.)
        if (topOf(k, x, z, r / 2) > feet + STEP_UP) {
          const now = from ? depthIn(k, from.x, from.z, r / 2) : 0;
          if (!(now > 0 && now <= r / 2 && depthIn(k, x, z, r / 2) <= now + 1e-9)) return true;
        }
        continue;
      }
      if (k.kind !== KIND.footing && !(k.kind === KIND.terrace && k.part === "yard") && (!k.monument || k.monument.height > 1.5)) if (Math.abs(k.x - x) < k.w + k.d && Math.abs(k.z - z) < k.w + k.d && inBox(k.x, k.z, k.yaw, k.w / 2, k.d / 2)) return true;
    }
    if (b.wall && wallBlocks(b.wall.collider, x, z, r)) return true;
    for (const m of [...b.wallModels.map((w) => w.inst), ...(b.wallHouse ? [b.wallHouse] : [])]) {
      const p = m.position;
      if (Math.abs(p.x - x) > 0.004 || Math.abs(p.z - z) > 0.004) continue;
      const size = MODELS[m.model]?.meters ?? [10, 10, 8];
      const sx = (m.stretch?.[0] ?? 1) * m.scale;
      if (m.model === "city-gate") {
        // The two sides of the gate, the way through between them.
        const half = (size[0] * sx * METER) / 2;
        const along = Math.cos(m.yaw);
        const across = -Math.sin(m.yaw);
        for (const side of [-1, 1])
          if (inBox(p.x + along * side * half * 0.7, p.z + across * side * half * 0.7, m.yaw, half * 0.3, (size[2] * METER) / 2)) return true;
        continue;
      }
      if (inBox(p.x, p.z, m.yaw, (size[0] * sx * METER) / 2, (size[2] * m.scale * METER) / 2)) return true;
    }
  }
  return false;
}
