// What the rest of the map asks of the towns standing (towns.ts): the
// farmland's countryside, the painted roads' towns and the walk's obstacles.
import { KIND } from "./cities";
import { METER, MODELS } from "./models";
import { wallBlocks } from "./cityWalls";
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
        paved: b.paved,
        plazas: b.plazas,
      };
    });

/**
 * For the walk: whether a body of radius r (world units) at x, z would be
 * inside a house, a great building, a wall or a tower (a gate lets
 * people through, its sides don't).
 */
export function blockedIn(built: Built[], x: number, z: number, r: number) {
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
    // (A terrace before a house does block: up to 3 m high, and `surfaceAt` doesn't know its top, so a walker would go into its earth.)
    // Not the footings and the yards' floors: low, under what stands on them (and a gate's passage).
    for (const k of b.blocks) if (k.kind !== KIND.footing && !(k.kind === KIND.terrace && k.part === "yard") && (!k.monument || k.monument.height > 1.5)) if (Math.abs(k.x - x) < k.w + k.d && Math.abs(k.z - z) < k.w + k.d && inBox(k.x, k.z, k.yaw, k.w / 2, k.d / 2)) return true;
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
