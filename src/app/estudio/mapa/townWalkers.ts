// The towns' walkers (towns.ts): people along the streets, turning now and
// then at a crossing, and animals wandering round their folds.
import { METER } from "./models";
import { inside, type Built } from "./townBuild";

// Where streets cross: a grid of cells listing the street points in each.
const CELL = 5 * METER;
export const cellOf = (x: number, z: number) => `${Math.round(x / CELL)},${Math.round(z / CELL)}`;

// The new towns' streets as crossing cells (walkers turn at crossings).
export const crossingsOf = (b: Built) => {
  const grid = new Map<string, [number, number][]>();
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
      const len = Math.hypot(bx - ax, bz - az) || 1;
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
    const onHouse = b.houseGrid.any(nx, nz, 5 * METER);
    const blocked = (w.poly && !inside(nx, nz, w.poly)) || Math.hypot(nx - w.home[0], nz - w.home[1]) > w.range || onHouse;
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
