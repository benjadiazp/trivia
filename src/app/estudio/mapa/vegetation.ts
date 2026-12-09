// Trees and plants where they grow, near the camera: date palms at Jericó
// ("the city of palm trees", Deuteronomio 34:3) and along the Jordán,
// olive groves on the hills of Judá, Samaria and Galilea and on the Mount of
// Olives, cedars on the Lebanon mountains, acacias in the wadis of the
// deserts, tamarisks in the Négueb and the Arabá, sycamore figs in the low
// plains, papyrus on the Nile, vineyards on terraced hills, and scrub
// everywhere on dry land. Where the land is green or sandy comes from the
// satellite photo (the same reading the ground's own shader uses).
//
// Plants are placed in square cells, always the same in each cell, and only
// in the cells around the camera; the model layer (models.ts) draws them as
// models up close and as cards farther away.
import * as THREE from "three";
import type { ModelInstance } from "./models";
import { METER } from "./models";

export type Land = { water: boolean; green: number; sand: number; height: number };
export type VegetationContext = {
  project: (lat: number, lon: number) => [number, number];
  unproject: (x: number, z: number) => [number, number];
  land: (lat: number, lon: number) => Land;
  /** Ground height (world units, current relief) at a world position. */
  groundAt: (x: number, z: number) => number;
  /** Is this spot in a town (no trees in the streets)? */
  inTown: (x: number, z: number) => boolean;
};

const CELL = 0.04; // 400 m
const RADIUS = 6; // cells around the camera's target

/** A small random generator for a cell, so it is always planted the same way. */
const seeded = (a: number, b: number) => {
  let h = (Math.imul(a, 73856093) ^ Math.imul(b, 19349663)) >>> 0;
  return () => {
    h = (Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)) >>> 0;
    return h / 4294967296;
  };
};

const near = (lat: number, lon: number, la: number, lo: number, km: number) => Math.hypot((lat - la) * 111, (lon - lo) * 94) < km;

/** What grows at a spot, and how thickly (plants per cell): or nothing. */
function plantsAt(lat: number, lon: number, land: Land): { model: string; density: number; rows?: boolean }[] {
  if (land.water) return [];
  const h = land.height;
  const list: { model: string; density: number; rows?: boolean }[] = [];
  // Jericó's palm groves, and palms along the lower Jordán and at oases.
  if (near(lat, lon, 31.871, 35.444, 4)) list.push({ model: "date-palm", density: 90 });
  else if (lat > 31.75 && lat < 32.4 && lon > 35.5 && lon < 35.6) list.push({ model: "date-palm", density: 12 });
  // The Mount of Olives and the olive groves of the hill country.
  if (near(lat, lon, 31.779, 35.244, 1.6)) list.push({ model: "olive-tree", density: 80, rows: true });
  else if (lat > 31.3 && lat < 33.3 && lon > 34.8 && lon < 35.7 && h > 250 && h < 1000 && land.green > 0.35) list.push({ model: "olive-tree", density: 30 * land.green, rows: true });
  // Vineyards on the hills of Judá (Escol, by Hebrón: Números 13:23).
  if (lat > 31.4 && lat < 31.9 && lon > 34.95 && lon < 35.3 && h > 500 && land.green > 0.25) list.push({ model: "grapevine", density: 18, rows: true });
  // Cedars of Lebanon, high on its mountains.
  if (lat > 33.4 && lat < 34.7 && lon > 35.6 && lon < 36.5 && h > 1100) list.push({ model: "cedar", density: 35 });
  // Sycamore figs in the low plains (the Sefelá, the coast, Jericó: Lucas 19:4).
  if (lat > 31.2 && lat < 33 && h < 300 && land.green > 0.3) list.push({ model: "sycamore-fig", density: 6 });
  // Tamarisks in the Négueb (Beer-seba: Génesis 21:33) and the Arabá.
  if (lat > 29.6 && lat < 31.4 && lon > 34.4 && lon < 35.6) list.push({ model: "tamarisk", density: 5 });
  // Acacias in the wadis of Sinaí and the Arabá.
  if (lat < 30.6 && lat > 27.8 && lon > 32.7 && lon < 35.6 && land.sand > 0.2) list.push({ model: "acacia", density: 3 });
  // Papyrus on the banks of the Nile and in the Delta.
  if (lon > 29.8 && lon < 32.4 && lat > 24 && lat < 31.6 && land.green > 0.5 && h < 60) list.push({ model: "papyrus", density: 25 });
  // Scrub on dry land.
  if (land.sand < 0.7) list.push({ model: "shrub", density: 20 * (0.4 + land.green) });
  return list;
}

export function createVegetation(ctx: VegetationContext) {
  const cells = new Map<string, ModelInstance[]>();
  let centerKey = "";
  let enabled = false;

  /** Plants one cell (always the same way). */
  const plant = (cx: number, cz: number) => {
    const random = seeded(cx, cz);
    const x0 = cx * CELL;
    const z0 = cz * CELL;
    const out: ModelInstance[] = [];
    const [lat, lon] = ctx.unproject(x0 + CELL / 2, z0 + CELL / 2);
    for (const { model, density, rows } of plantsAt(lat, lon, ctx.land(lat, lon))) {
      const n = Math.round(density * (0.6 + random() * 0.8));
      // Groves and vineyards in rows, around a few spots in the cell.
      const clusters = rows ? 1 + Math.floor(random() * 3) : 0;
      const centers = Array.from({ length: clusters }, () => [x0 + random() * CELL, z0 + random() * CELL, random() * Math.PI]);
      for (let i = 0; i < n; i++) {
        let x: number;
        let z: number;
        let yaw = random() * Math.PI * 2;
        if (rows && centers.length) {
          const [gx, gz, a] = centers[i % centers.length];
          const spacing = model === "grapevine" ? 5 : 9;
          const k = Math.floor(i / centers.length);
          const row = Math.floor(k / 8);
          const col = k % 8;
          const u = (col - 4) * spacing * METER;
          const v = (row - 2) * spacing * METER;
          x = gx + Math.cos(a) * u - Math.sin(a) * v + (random() - 0.5) * 1.5 * METER;
          z = gz + Math.sin(a) * u + Math.cos(a) * v + (random() - 0.5) * 1.5 * METER;
          if (model === "grapevine") yaw = -a;
        } else {
          x = x0 + random() * CELL;
          z = z0 + random() * CELL;
        }
        const [la, lo] = ctx.unproject(x, z);
        const here = ctx.land(la, lo);
        // Only where it grows at this very spot, and not in a town's streets.
        if (here.water || (model !== "shrub" && model !== "acacia" && model !== "tamarisk" && here.sand > 0.75) || ctx.inTown(x, z)) continue;
        out.push({ model, position: new THREE.Vector3(x, ctx.groundAt(x, z), z), yaw, scale: 0.8 + random() * 0.4 });
      }
    }
    return out;
  };

  return {
    /** Plants the cells around this point (world x, z); true if anything changed. */
    update(target: THREE.Vector3, on: boolean) {
      if (!on) {
        const had = enabled;
        enabled = false;
        cells.clear();
        centerKey = "";
        return had;
      }
      enabled = true;
      const cx = Math.floor(target.x / CELL);
      const cz = Math.floor(target.z / CELL);
      const key = `${cx},${cz}`;
      if (key === centerKey) return false;
      centerKey = key;
      const keep = new Set<string>();
      for (let dx = -RADIUS; dx <= RADIUS; dx++)
        for (let dz = -RADIUS; dz <= RADIUS; dz++) {
          if (dx * dx + dz * dz > RADIUS * RADIUS) continue;
          const k = `${cx + dx},${cz + dz}`;
          keep.add(k);
          if (!cells.has(k)) cells.set(k, plant(cx + dx, cz + dz));
        }
      for (const k of [...cells.keys()]) if (!keep.has(k)) cells.delete(k);
      return true;
    },
    /** Plants everything again (a town was built or taken down). */
    reset() {
      cells.clear();
      centerKey = "";
    },
    /** The ground changed: set every plant on it again. */
    reground() {
      for (const list of cells.values()) for (const p of list) p.position.y = ctx.groundAt(p.position.x, p.position.z);
    },
    instances: () => [...cells.values()].flat(),
  };
}
