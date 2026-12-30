// The towns' walkers (towns.ts): people along the streets, turning now and
// then at a crossing, and animals wandering round their folds.
import { METER } from "./models";
import { inside, type Built, type Walker } from "./townData";

// Outside the crowd, only a flock or a walker at the well tests a house.
// The worker keeps just the few houses within their ranges, so the map
// doesn't build and keep a second grid of all the houses in every town.
const AVOID = 5 * METER;
export const housesInReach = (walkers: Walker[], houses: [number, number][]) => {
  const ranges: { x: number; z: number; reach: number }[] = [];
  for (const w of walkers) {
    if (w.street != null) continue;
    const [x, z] = w.home;
    const reach = w.range + AVOID + 0.01 * METER;
    const known = ranges.find((r) => r.x === x && r.z === z);
    if (known) known.reach = Math.max(known.reach, reach);
    else ranges.push({ x, z, reach });
  }
  return houses.filter((p) => {
    for (const r of ranges) if (Math.abs(p[0] - r.x) <= r.reach && Math.abs(p[1] - r.z) <= r.reach) return true;
    return false;
  });
};

const nearHouse = (houses: [number, number][], x: number, z: number) => {
  for (const p of houses) if (Math.abs(x - p[0]) <= AVOID && Math.hypot(x - p[0], z - p[1]) <= AVOID) return true;
  return false;
};

// Where streets cross: a grid of cells listing the street points in each.
const CELL = 5 * METER;
export const cellOf = (x: number, z: number) => `${Math.round(x / CELL)},${Math.round(z / CELL)}`;

// The new towns' streets as crossing cells (walkers turn at crossings).
export const crossingsOf = (b: Built) => {
  const grid = new Map<string, [number, number][]>();
  // The crowd has its own street network. Herds and walkers at a well
  // wander off the streets and never ask for a crossing.
  if (!b.walkers.some((w) => w.street != null)) return grid;
  b.streets.forEach((st, s) =>
    st.points.forEach(([x, z], i) => {
      const key = cellOf(x, z);
      const list = grid.get(key);
      if (list) list.push([s, i]);
      else grid.set(key, [[s, i]]);
    })
  );
  return grid;
};

/**
 * Moves a town's walkers by `dt` seconds; `crossings` its streets' crossing
 * cells (crossingsOf). True when any moved.
 */
export function stepWalkers(b: Built, crossings: Map<string, [number, number][]> | undefined, dt: number, groundAt: (x: number, z: number) => number) {
  let moved = false;
  for (const w of b.walkers) {
    if (w.wait > 0) {
      w.wait -= dt;
      continue;
    }
    if (w.street != null) {
      // Along its street; at a crossing, now and then into the other street.
      const st = b.streets[w.street];
      const before = Math.floor(w.at!);
      w.at! += (w.dir! * w.speed * dt) / (4 * METER);
      if (w.at! <= 0 || w.at! >= st.points.length - 1) {
        w.at = Math.max(0, Math.min(st.points.length - 1.001, w.at!));
        w.dir = -w.dir!;
        w.wait = Math.random() < 0.5 ? 1 + Math.random() * 4 : 0;
      } else if (Math.floor(w.at!) !== before) {
        const [px, pz] = st.points[Math.floor(w.at!)];
        const others = crossings?.get(cellOf(px, pz))?.filter(([s]) => s !== w.street);
        if (others?.length && Math.random() < 0.35) {
          const [s, i] = others[Math.floor(Math.random() * others.length)];
          w.street = s;
          w.at = i;
          w.dir = Math.random() < 0.5 ? 1 : -1;
        } else if (Math.random() < 0.01) w.wait = 3 + Math.random() * 6; // a word with a neighbour
      }
      const pts = b.streets[w.street].points;
      const i0 = Math.min(pts.length - 2, Math.floor(w.at!));
      const t = w.at! - i0;
      const [ax, az] = pts[i0];
      const [bx, bz] = pts[i0 + 1];
      const len = Math.sqrt((bx - ax) * (bx - ax) + (bz - az) * (bz - az)) || 1;
      const x = ax + (bx - ax) * t + (-(bz - az) / len) * w.side!;
      const z = az + (bz - az) * t + ((bx - ax) / len) * w.side!;
      w.inst.position.set(x, groundAt(x, z), z);
      w.inst.yaw = Math.atan2((bx - ax) * w.dir!, (bz - az) * w.dir!);
      moved = true;
      continue;
    }
    const p = w.inst.position;
    const nx = p.x + Math.sin(w.heading) * w.speed * dt;
    const nz = p.z + Math.cos(w.heading) * w.speed * dt;
    const blocked = (w.poly && !inside(nx, nz, w.poly)) || (nx - w.home[0]) * (nx - w.home[0]) + (nz - w.home[1]) * (nz - w.home[1]) > w.range * w.range || nearHouse(b.walkHouses, nx, nz);
    if (blocked) {
      // Turn and, for an animal, graze a moment.
      w.heading += Math.PI * (0.5 + Math.random());
      if (w.range !== Infinity) w.wait = 1 + Math.random() * 4;
    } else {
      p.set(nx, groundAt(nx, nz), nz);
      // Wandering a little as they go.
      w.heading += (Math.random() - 0.5) * dt * 0.6;
      if (w.range !== Infinity && Math.random() < dt * 0.15) w.wait = 2 + Math.random() * 5;
    }
    w.inst.yaw = w.heading;
    moved = true;
  }
  return moved;
}
