// The land's ecology: smooth fields any layer can read at a world point, so
// trees (vegetation.ts), fields (farmland.ts), grass, ground cover and
// flowers (grass.ts, groundCover.ts, flora.ts) agree on where things grow.
//
// - moisture: the satellite photo's green, slopes facing north (shaded,
//   they keep their water), hollows and wadis (from the elevation, at two
//   sizes), and how near water is (rivers, lakes, the sea's shore);
// - slope and its direction, altitude (metres, as the data has them: the
//   map's relief exaggeration and zoom don't change them);
// - sand and bare ground from the photo;
// - human use: how near a town standing in the year is, and the roads of
//   the year (farmland and pasture push back the woods);
// - noise at a few sizes, for groves and clearings.
//
// The fields that don't depend on the year are worked out once per tile of
// 500 m on a grid of ~31 m and read bilinearly, so they are smooth: no
// square steps. The year's part (towns, roads) is read live.
//
// Biomes are not drawn as regions with edges: each species has a weight
// that rises and falls smoothly with the fields, the latitude and the
// longitude (see vegetation.ts). Research: ~/trivia-research-cache/research/vegetation.md.
import { METER } from "./units";

export type LandSample = { green: number; sand: number; water: number };

export type EcologyContext = {
  unproject: (x: number, z: number) => [number, number];
  /** Height in metres (the elevation data, bilinear). */
  heightAt: (lat: number, lon: number) => number;
  /** What the photo says the land is, bilinear (water 0-1). */
  land: (lat: number, lon: number) => LandSample;
  /** In the Jordan rift (its lakes and river lie below the sea). */
  inRift: (lat: number, lon: number) => boolean;
};

/** Everything known at a point. Slopes in metres per metre. */
export type Fields = {
  lat: number;
  lon: number;
  /** Metres above the sea. */
  h: number;
  /** The slope's gradient: metres up per metre east (gx) and south (gz). */
  gx: number;
  gz: number;
  slope: number;
  /** 0-1: how much the slope faces north (shaded, moister). */
  north: number;
  /** -1-1: positive in hollows and wadi beds, negative on ridges. */
  valley: number;
  /** 0-1: near water (1 at the bank, 0 beyond ~600 m). */
  wet: number;
  green: number;
  sand: number;
  water: number;
  /** 0-1: all of the above as one moisture. */
  moist: number;
  rift: boolean;
};

export const ECO_TILE = 500 * METER;
const N = 17; // nodes per side (~31 m apart); edge nodes repeat in the next tile
const STEP = ECO_TILE / (N - 1);
const M_PER_DEG = 111320;

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** A hash of two integers to 0-1, the same everywhere and every time. */
export function hash2(a: number, b: number, k = 0) {
  let h = (Math.imul(a | 0, 73856093) ^ Math.imul(b | 0, 19349663) ^ Math.imul(k | 0, 83492791)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 3266489909) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth value noise in world units, 0-1; `size` is the feature size (world units). */
export function noise2(x: number, z: number, size: number, seed = 0) {
  const fx = x / size;
  const fz = z / size;
  const ix = Math.floor(fx);
  const iz = Math.floor(fz);
  let tx = fx - ix;
  let tz = fz - iz;
  tx = tx * tx * (3 - 2 * tx);
  tz = tz * tz * (3 - 2 * tz);
  const a = hash2(ix, iz, seed);
  const b = hash2(ix + 1, iz, seed);
  const c = hash2(ix, iz + 1, seed);
  const d = hash2(ix + 1, iz + 1, seed);
  return (a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz;
}

/** Two octaves: natural clumps with ragged edges. */
export const fbm2 = (x: number, z: number, size: number, seed = 0) => noise2(x, z, size, seed) * 0.65 + noise2(x, z, size * 0.37, seed + 7) * 0.35;

type Tile = { h: Float32Array; gx: Float32Array; gz: Float32Array; valley: Float32Array; wet: Float32Array; green: Float32Array; sand: Float32Array; water: Float32Array; rift: Uint8Array };

/** A settlement of the year: its middle, its radius and how far its farmland and pasture reach (world units). */
export type Settlement = { x: number; z: number; r: number; reach: number };

export function createEcology(ctx: EcologyContext) {
  const tiles = new Map<string, Tile>();
  let settlements: Settlement[] = [];
  // Road segments of the year in cells of 100 m, for "how near a road".
  const ROAD_CELL = 100 * METER;
  let roadKey = "";
  let roadCells = new Map<string, number[]>();

  /** Heights around a point (metres) at distance `m` in eight directions: their mean. */
  const ring = (lat: number, lon: number, m: number, cos: number) => {
    let sum = 0;
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      sum += ctx.heightAt(lat + (Math.sin(a) * m) / M_PER_DEG, lon + (Math.cos(a) * m) / (M_PER_DEG * cos));
    }
    return sum / 8;
  };

  const build = (tx: number, tz: number): Tile => {
    const n = N * N;
    const t: Tile = { h: new Float32Array(n), gx: new Float32Array(n), gz: new Float32Array(n), valley: new Float32Array(n), wet: new Float32Array(n), green: new Float32Array(n), sand: new Float32Array(n), water: new Float32Array(n), rift: new Uint8Array(n) };
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const k = j * N + i;
        const [lat, lon] = ctx.unproject(tx * ECO_TILE + i * STEP, tz * ECO_TILE + j * STEP);
        const cos = Math.cos((lat * Math.PI) / 180);
        const dLat = 30 / M_PER_DEG;
        const dLon = 30 / (M_PER_DEG * cos);
        const h = ctx.heightAt(lat, lon);
        t.h[k] = h;
        // World +z is south: the gradient over 60 m each way.
        t.gx[k] = (ctx.heightAt(lat, lon + dLon) - ctx.heightAt(lat, lon - dLon)) / 60;
        t.gz[k] = (ctx.heightAt(lat - dLat, lon) - ctx.heightAt(lat + dLat, lon)) / 60;
        // A hollow is lower than the ground around it: a gully at ~150 m, a
        // valley or wadi at ~600 m.
        t.valley[k] = Math.max(-1, Math.min(1, (ring(lat, lon, 150, cos) - h) / 30 + (ring(lat, lon, 600, cos) - h) / 90));
        const here = ctx.land(lat, lon);
        t.green[k] = here.green;
        t.sand[k] = here.sand;
        t.water[k] = here.water;
        t.rift[k] = ctx.inRift(lat, lon) ? 1 : 0;
        // Near water: the nearest of eight rays at 4 distances.
        let wet = here.water;
        for (const m of [50, 150, 320, 600]) {
          if (wet >= 1 - m / 650) break;
          for (let a = 0; a < 8; a++) {
            const ang = (a / 8) * Math.PI * 2 + m;
            if (ctx.land(lat + (Math.sin(ang) * m) / M_PER_DEG, lon + (Math.cos(ang) * m) / (M_PER_DEG * cos)).water > 0.5) {
              wet = Math.max(wet, 1 - m / 650);
              break;
            }
          }
        }
        t.wet[k] = wet;
      }
    return t;
  };

  const tileOf = (tx: number, tz: number) => {
    const key = `${tx},${tz}`;
    let t = tiles.get(key);
    if (!t) {
      t = build(tx, tz);
      tiles.set(key, t);
      // A bounded cache: the oldest tiles go first.
      if (tiles.size > 600) tiles.delete(tiles.keys().next().value!);
    }
    return t;
  };

  const out: Fields = { lat: 0, lon: 0, h: 0, gx: 0, gz: 0, slope: 0, north: 0, valley: 0, wet: 0, green: 0, sand: 0, water: 0, moist: 0, rift: false };

  /**
   * The fields at a world point, read bilinearly from the tile's grid. The
   * object returned is reused by the next call (copy what you keep).
   */
  const sample = (x: number, z: number, into: Fields = out): Fields => {
    const tx = Math.floor(x / ECO_TILE);
    const tz = Math.floor(z / ECO_TILE);
    const t = tileOf(tx, tz);
    const fx = (x - tx * ECO_TILE) / STEP;
    const fz = (z - tz * ECO_TILE) / STEP;
    const i = Math.min(N - 2, Math.floor(fx));
    const j = Math.min(N - 2, Math.floor(fz));
    const u = fx - i;
    const v = fz - j;
    const k = j * N + i;
    const lerp = (a: Float32Array) => (a[k] * (1 - u) + a[k + 1] * u) * (1 - v) + (a[k + N] * (1 - u) + a[k + N + 1] * u) * v;
    const [lat, lon] = ctx.unproject(x, z);
    into.lat = lat;
    into.lon = lon;
    into.h = lerp(t.h);
    into.gx = lerp(t.gx);
    into.gz = lerp(t.gz);
    into.slope = Math.hypot(into.gx, into.gz);
    // Facing north: the ground rises toward the south (+z).
    into.north = clamp01(into.gz / (into.slope + 1e-3)) * smooth(0.03, 0.15, into.slope);
    into.valley = lerp(t.valley);
    into.wet = lerp(t.wet);
    into.green = lerp(t.green);
    into.sand = lerp(t.sand);
    into.water = lerp(t.water);
    into.rift = t.rift[k] === 1;
    // Rain falls on the north and west and on the heights; the south and
    // the rift are dry (the photo's green already shows most of it).
    const rain = smooth(29.5, 33, lat) * 0.5 + smooth(300, 1200, into.h) * 0.25 - (into.rift ? 0.2 : 0);
    into.moist = clamp01(0.08 + into.green * 0.6 + rain * 0.35 + into.north * 0.22 + Math.max(0, into.valley) * 0.35 + into.wet * 0.45 - into.sand * 0.55);
    return into;
  };

  return {
    sample,
    /** The towns standing in the year (their farmland and pastures). */
    setSettlements(list: Settlement[]) {
      settlements = list;
    },
    /** The roads of the year, world x, z lines. */
    setRoads(key: string, lines: [number, number][][]) {
      if (key === roadKey) return;
      roadKey = key;
      roadCells = new Map();
      lines.forEach((line, l) => {
        for (let i = 0; i + 1 < line.length; i++) {
          const [ax, az] = line[i];
          const [bx, bz] = line[i + 1];
          const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / ROAD_CELL));
          const seen = new Set<string>();
          for (let s = 0; s <= steps; s++) {
            const key = `${Math.floor((ax + ((bx - ax) * s) / steps) / ROAD_CELL)},${Math.floor((az + ((bz - az) * s) / steps) / ROAD_CELL)}`;
            if (seen.has(key)) continue;
            seen.add(key);
            const list = roadCells.get(key);
            if (list) list.push(l, i, ...line[i], ...line[i + 1]);
            else roadCells.set(key, [l, i, ...line[i], ...line[i + 1]]);
          }
        }
      });
    },
    /** Distance to the nearest road of the year (world units), up to ~100 m; Infinity beyond. */
    roadDistance(x: number, z: number) {
      const cx = Math.floor(x / ROAD_CELL);
      const cz = Math.floor(z / ROAD_CELL);
      let best = Infinity;
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++) {
          const list = roadCells.get(`${cx + i},${cz + j}`);
          if (!list) continue;
          for (let k = 0; k < list.length; k += 6) {
            const ax = list[k + 2];
            const az = list[k + 3];
            const dx = list[k + 4] - ax;
            const dz = list[k + 5] - az;
            const len2 = dx * dx + dz * dz || 1e-12;
            const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / len2));
            best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
          }
        }
      return best;
    },
    /** 0-1: how much people use the land here (1 at a town's edge, 0 beyond its reach). */
    use(x: number, z: number) {
      let u = 0;
      for (const s of settlements) {
        const dx = Math.abs(x - s.x);
        const dz = Math.abs(z - s.z);
        const far = s.r + s.reach;
        if (dx > far || dz > far) continue;
        u = Math.max(u, 1 - smooth(s.r, far, Math.hypot(dx, dz)));
      }
      return u;
    },
    /** Forget the tiles (the elevation changed). */
    reset() {
      tiles.clear();
    },
  };
}

export type Ecology = ReturnType<typeof createEcology>;
