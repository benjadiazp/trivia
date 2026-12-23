// Hamlets: a few houses round an open space, out in the country between the
// towns (countryside.ts shows them; plans/estudio/countryside-and-plants.md,
// "Hamlets"). One place at most in each square of a grid, the same every
// time, worked out from the coarse map alone: a finer tile that streams in
// doesn't move it, and the plants can ask for its yards before it is drawn.
// Its fields are farmland.ts's (`setHamlets`); its path to the nearest road,
// town or hamlet is worked out here, painted by roads.ts and kept clear by
// the plants. The threshing floor stands on the higher side, where the wind
// blows the chaff away, for all to use (Perspicacia, «Trillar»).
import { hash2, roadIndex, type LandSample } from "./ecology";
import { METER } from "./units";

export type Dwelling = { model: string; x: number; z: number; yaw: number };
export type Hamlet = { key: string; x: number; z: number; dwellings: Dwelling[]; /** How many houses. */ houses: number; /** Its threshing floor's middle. */ floor: { x: number; z: number } | null };
type Line = [number, number][];

export type HamletContext = {
  unproject: (x: number, z: number) => [number, number];
  /** The coarse map's ground, metres above the sea. */
  coarseHeight: (x: number, z: number) => number;
  land: (lat: number, lon: number) => LandSample;
  /** In a river, a lake or the sea as drawn. */
  inWater: (x: number, z: number) => boolean;
  /** Distance to the nearest road of the year (world units). */
  roadDistance: (x: number, z: number) => number;
  /** The ways of the year as painted (world x, z). */
  roads: () => Line[];
  /** The towns of the year, each with how far its fields reach and its own radius (world units). */
  towns: () => { x: number; z: number; r: number; core: number }[];
  year: () => number;
};

/** The grid's square (world units: 1 = 10 km). */
const CELL = 2400 * METER;
/** A hamlet's trodden middle and round each house, metres: nothing grows there. */
const MIDDLE = 15;
const YARD: Record<string, number> = { farmstead: 8.8, "threshing-floor": 8.5, sheepfold: 7, "bread-oven": 1, "olive-tree": 2.5 };
const HOUSE_YARD = 5.8;
/** The country of the accounts, from the Négueb's edge to Dan, with the other side of the Jordán. */
const COUNTRY = { lat: [30.9, 33.35], lon: [34.4, 36.2] };

/** The farthest a path goes to a road, a town or another hamlet, in a straight line. Under one CELL: so only the squares round a point can have a path near it. */
const WAY_FAR = 2200 * METER;
const WAY_STEP = 30 * METER;

export function createHamlets(ctx: HamletContext) {
  const cells = new Map<string, Hamlet | null>();
  const ways = new Map<string, Line | null>();
  // The paths near each square, for how near a point is to one.
  const nearWays = new Map<string, ReturnType<typeof roadIndex>>();

  const place = (i: number, j: number): Hamlet | null => {
    if (hash2(i, j, 301) > 0.55) return null;
    const year = ctx.year();
    if (year < -2000) return null;
    const towns = ctx.towns();
    for (let k = 0; k < 6; k++) {
      const x = (i + 0.1 + 0.8 * hash2(i, j, 310 + k)) * CELL;
      const z = (j + 0.1 + 0.8 * hash2(i, j, 320 + k)) * CELL;
      const [lat, lon] = ctx.unproject(x, z);
      if (lat < COUNTRY.lat[0] || lat > COUNTRY.lat[1] || lon < COUNTRY.lon[0] || lon > COUNTRY.lon[1]) return null;
      // Judá lay desolate for seventy years (2 Crónicas 36:21).
      if (year >= -607 && year < -537 && lat < 31.95 && lon > 34.6 && lon < 35.55) continue;
      const h = ctx.coarseHeight(x, z);
      if (h < -200 || h > 1200) continue;
      const D = 220 * METER;
      const slope = Math.hypot(ctx.coarseHeight(x + D, z) - ctx.coarseHeight(x - D, z), ctx.coarseHeight(x, z + D) - ctx.coarseHeight(x, z - D)) / 440;
      if (slope > 0.12) continue;
      const land = ctx.land(lat, lon);
      if (land.water > 0.05 || land.sand > 0.5) continue;
      if (towns.some((t) => Math.hypot(t.x - x, t.z - z) < t.r + 250 * METER)) continue;
      if (ctx.roadDistance(x, z) < 40 * METER) continue;
      const n = 3 + Math.floor(hash2(i, j, 330) * 4);
      const turn = hash2(i, j, 331) * Math.PI * 2;
      const dwellings: Dwelling[] = [];
      for (let q = 0; q < n; q++) {
        // Round the open space, at uneven distances, their doors toward it (the models' front is +z).
        const a = turn + ((q + (hash2(i, j, 340 + q) - 0.5) * 0.45) / n) * Math.PI * 2;
        const d = (13 + n * 0.9 + hash2(i, j, 350 + q) * 7) * METER;
        const dx = Math.cos(a);
        const dz = Math.sin(a);
        dwellings.push({ model: q ? `cottage-${Math.floor(hash2(i, j, 360 + q) * 3)}` : "farmstead", x: x + dx * d, z: z + dz * d, yaw: Math.atan2(-dx, -dz) + (hash2(i, j, 370 + q) - 0.5) * 0.7 });
      }
      if (ctx.inWater(x, z) || dwellings.some((w) => ctx.inWater(w.x, w.z))) continue;
      // Its oven in the open space, a pen for the flock on one side and a few olive trees on another.
      const around = (model: string, a: number, d: number) => {
        const px = x + Math.cos(a) * d * METER;
        const pz = z + Math.sin(a) * d * METER;
        if (!ctx.inWater(px, pz) && ctx.roadDistance(px, pz) > 8 * METER) dwellings.push({ model, x: px, z: pz, yaw: a * 3 });
      };
      around("bread-oven", turn + 0.4, 6);
      around("sheepfold", turn + 2.2, 42);
      const olives = 4 + Math.floor(hash2(i, j, 380) * 5);
      for (let q = 0; q < olives; q++) around("olive-tree", turn + 4.4 + (q % 3) * 0.32 + hash2(i, j, 390 + q) * 0.1, 40 + Math.floor(q / 3) * 9 + hash2(i, j, 400 + q) * 3);
      // The threshing floor, on the highest side left free.
      let floor: Hamlet["floor"] = null;
      let top = -Infinity;
      for (const a of [1.0, 3.3, 5.75]) {
        const fx = x + Math.cos(turn + a) * 44 * METER;
        const fz = z + Math.sin(turn + a) * 44 * METER;
        const up = ctx.coarseHeight(fx, fz);
        if (up <= top || ctx.inWater(fx, fz) || ctx.roadDistance(fx, fz) < 15 * METER) continue;
        top = up;
        floor = { x: fx, z: fz };
      }
      if (floor) dwellings.push({ model: "threshing-floor", ...floor, yaw: turn });
      return { key: `${i},${j}`, x, z, dwellings, houses: n, floor };
    }
    return null;
  };
  const at = (i: number, j: number) => {
    const key = `${i},${j}`;
    let h = cells.get(key);
    if (h === undefined) {
      cells.set(key, (h = place(i, j)));
      if (cells.size > 2000) cells.delete(cells.keys().next().value!);
    }
    return h;
  };

  /** Where a hamlet's path goes: the nearest point of a road or edge of a town, or another hamlet; null: nothing near enough. */
  const goalOf = (h: Hamlet): [number, number] | null => {
    let best = WAY_FAR;
    let goal: [number, number] | null = null;
    for (const line of ctx.roads())
      for (let k = 0; k + 1 < line.length; k++) {
        const [ax, az] = line[k];
        const dx = line[k + 1][0] - ax;
        const dz = line[k + 1][1] - az;
        // A road passes far from most hamlets: its stretch's box first.
        if (Math.min(ax, ax + dx) - h.x > best || h.x - Math.max(ax, ax + dx) > best || Math.min(az, az + dz) - h.z > best || h.z - Math.max(az, az + dz) > best) continue;
        const t = Math.max(0, Math.min(1, ((h.x - ax) * dx + (h.z - az) * dz) / (dx * dx + dz * dz || 1e-12)));
        const d = Math.hypot(ax + dx * t - h.x, az + dz * t - h.z);
        if (d < best) [best, goal] = [d, [ax + dx * t, az + dz * t]];
      }
    for (const t of ctx.towns()) {
      const far = Math.hypot(t.x - h.x, t.z - h.z);
      const d = far - t.core;
      if (d < best) [best, goal] = [d, [h.x + ((t.x - h.x) * d) / far, h.z + ((t.z - h.z) * d) / far]];
    }
    if (goal) return goal;
    const [ci, cj] = h.key.split(",").map(Number);
    for (let i = ci - 1; i <= ci + 1; i++)
      for (let j = cj - 1; j <= cj + 1; j++) {
        const o = i === ci && j === cj ? null : at(i, j);
        const d = o ? Math.hypot(o.x - h.x, o.z - h.z) : Infinity;
        // Drawn from one of the two only.
        if (o && d < best && h.key < o.key) [best, goal] = [d, [o.x, o.z]];
      }
    return goal;
  };
  /**
   * A hamlet's path, trodden by people and animals: toward its goal, turning
   * where the ground climbs less, never through water. On the coarse map, so
   * it is the same whatever ground has loaded.
   */
  const wayOf = (h: Hamlet): Line | null => {
    let way = ways.get(h.key);
    if (way !== undefined) return way;
    way = null;
    const goal = goalOf(h);
    if (goal) {
      const line: Line = [[h.x, h.z]];
      let [x, z] = [h.x, h.z];
      let last = Math.atan2(goal[1] - z, goal[0] - x);
      for (let n = 0; n < 150; n++) {
        const left = Math.hypot(goal[0] - x, goal[1] - z);
        if (left < WAY_STEP * 1.5) {
          line.push(goal);
          way = line;
          break;
        }
        const to = Math.atan2(goal[1] - z, goal[0] - x);
        const y = ctx.coarseHeight(x, z);
        let best = Infinity;
        let next: [number, number, number] | null = null;
        for (let k = -4; k <= 4; k++) {
          const a = to + k * 0.26 + (hash2(Math.round(x / METER), Math.round(z / METER), 410 + k) - 0.5) * 0.12;
          const nx = x + Math.cos(a) * WAY_STEP;
          const nz = z + Math.sin(a) * WAY_STEP;
          const turned = Math.abs(Math.atan2(Math.sin(a - last), Math.cos(a - last)));
          const cost = (Math.abs(ctx.coarseHeight(nx, nz) - y) / 30) * 6 + (1 - Math.cos(a - to)) * 1.6 + turned * 0.5;
          if (cost < best && !ctx.inWater(nx, nz)) [best, next] = [cost, [nx, nz, a]];
        }
        if (!next || Math.hypot(next[0] - h.x, next[1] - h.z) > CELL) break;
        [x, z, last] = next;
        line.push([x, z]);
      }
    }
    // Its corners rounded off (Chaikin).
    for (let k = 0; way && k < 2; k++) {
      const l: Line = way;
      const out: Line = [l[0]];
      for (let i = 0; i + 1 < l.length; i++)
        for (const t of [0.25, 0.75]) out.push([l[i][0] + (l[i + 1][0] - l[i][0]) * t, l[i][1] + (l[i + 1][1] - l[i][1]) * t]);
      out.push(l[l.length - 1]);
      way = out;
    }
    ways.set(h.key, way);
    return way;
  };

  return {
    wayOf,
    /** Distance to the nearest hamlet's path (world units), up to ~100 m; Infinity beyond. */
    wayDistance(x: number, z: number) {
      const i = Math.floor(x / CELL);
      const j = Math.floor(z / CELL);
      const key = `${i},${j}`;
      let near = nearWays.get(key);
      if (!near) {
        const lines: Line[] = [];
        for (let a = i - 1; a <= i + 1; a++)
          for (let b = j - 1; b <= j + 1; b++) {
            const h = at(a, b);
            const way = h && wayOf(h);
            if (way) lines.push(way);
          }
        nearWays.set(key, (near = roadIndex(lines)));
        if (nearWays.size > 60) nearWays.delete(nearWays.keys().next().value!);
      }
      return near.distance(x, z);
    },
    /** The hamlets within `r` of a point. */
    round(x: number, z: number, r: number): Hamlet[] {
      const out: Hamlet[] = [];
      for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++)
        for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) {
          const h = at(i, j);
          if (h && Math.hypot(h.x - x, h.z - z) < r) out.push(h);
        }
      return out;
    },
    /** On a hamlet's trodden ground? */
    onYard(x: number, z: number) {
      // (Nothing of it stands more than 65 m from the middle, nor the middle nearer than 240 m to its square's edge.)
      const h = at(Math.floor(x / CELL), Math.floor(z / CELL));
      if (!h || Math.abs(h.x - x) > 70 * METER || Math.abs(h.z - z) > 70 * METER) return false;
      return Math.hypot(h.x - x, h.z - z) < MIDDLE * METER || h.dwellings.some((w) => Math.hypot(w.x - x, w.z - z) < (YARD[w.model] ?? HOUSE_YARD) * METER);
    },
    /** The year's towns or roads changed: every place is worked out again. */
    reset() {
      cells.clear();
      ways.clear();
      nearWays.clear();
    },
  };
}
