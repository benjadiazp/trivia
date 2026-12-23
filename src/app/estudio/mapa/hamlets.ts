// Hamlets: a few houses round an open space, out in the country between the
// towns (countryside.ts shows them; plans/estudio/countryside-and-plants.md,
// "Hamlets"). One place at most in each square of a grid, the same every
// time, worked out from the coarse map alone: a finer tile that streams in
// doesn't move it, and the plants can ask for its yards before it is drawn.
import { hash2, type LandSample } from "./ecology";
import { METER } from "./units";

export type Dwelling = { model: string; x: number; z: number; yaw: number };
export type Hamlet = { key: string; x: number; z: number; dwellings: Dwelling[] };

export type HamletContext = {
  unproject: (x: number, z: number) => [number, number];
  /** The coarse map's ground, metres above the sea. */
  coarseHeight: (x: number, z: number) => number;
  land: (lat: number, lon: number) => LandSample;
  /** In a river, a lake or the sea as drawn. */
  inWater: (x: number, z: number) => boolean;
  /** Distance to the nearest road of the year (world units). */
  roadDistance: (x: number, z: number) => number;
  /** The towns of the year, each with how far its fields reach (world units). */
  towns: () => { x: number; z: number; r: number }[];
  year: () => number;
};

/** The grid's square (world units: 1 = 10 km). */
const CELL = 2400 * METER;
/** A hamlet's trodden middle and round each house, metres: nothing grows there. */
const MIDDLE = 7;
const YARD: Record<string, number> = { farmstead: 8.8, sheepfold: 7, "bread-oven": 1, "olive-tree": 2.5 };
const HOUSE_YARD = 5.8;
/** The country of the accounts, from the Négueb's edge to Dan, with the other side of the Jordán. */
const COUNTRY = { lat: [30.9, 33.35], lon: [34.4, 36.2] };

export function createHamlets(ctx: HamletContext) {
  const cells = new Map<string, Hamlet | null>();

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
      return { key: `${i},${j}`, x, z, dwellings };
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

  return {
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
    reset: () => cells.clear(),
  };
}
