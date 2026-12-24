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
import { runAll } from "./frameWork";
import { METER } from "./units";
import { underLake } from "./lakes";

export type LandSample = { green: number; sand: number; water: number };

export type EcologyContext = {
  unproject: (x: number, z: number) => [number, number];
  /**
   * Height in metres at a world point, as the ground's mesh has it (the
   * finest tiles loaded there: ~100 m in the land of Israel; the coarse
   * data, ~440 m, elsewhere).
   */
  heightAt: (x: number, z: number) => number;
  /** The same from the coarse map alone, whatever finer tiles have loaded. */
  coarseHeightAt: (x: number, z: number) => number;
  /** The ground loaded at this world point: 0 the coarse data, 1 a fine tile, 2 an ultra one. */
  fineAt: (x: number, z: number) => number;
  /** What the photo says the land is, bilinear (water 0-1). */
  land: (lat: number, lon: number) => LandSample;
  /** In the Jordan rift (its lakes and river lie below the sea). */
  inRift: (lat: number, lon: number) => boolean;
  /** The photo's land kinds behind `land`, for the planting worker's own copy (plantWorker.ts). */
  landData?: LandKind[];
};

/** A region's picture of what the land is (scene.ts: the photo's kind canvas, RGBA). */
export type LandKind = { r: { lon: [number, number]; lat: [number, number] }; img: { width: number; height: number; data: Uint8ClampedArray } };
/** The same, packed for a worker: blue (green against sand), still water (0/1: sea and lakes) and the rivers' G per pixel. */
export type LandPacked = { lon: [number, number]; lat: [number, number]; width: number; height: number; blue: Uint8Array; water: Uint8Array; river: Uint8Array };

/**
 * How much of a point is a river's (0-1), from the kinds' G there: a distance
 * to the drawn bank, a half on it (terrain.ts riversInto). 0.93 at the bank,
 * where the reeds stand, and nothing ~250 m out (G: 1,760 m from 0 to 1).
 */
export const riverShare = (g: number) => Math.max(0, Math.min(1, 0.93 + (g - 0.5) * 6.5));

export const packLand = (kinds: LandKind[]): LandPacked[] =>
  kinds.map(({ r, img }) => {
    const n = img.width * img.height;
    const blue = new Uint8Array(n);
    const water = new Uint8Array(n);
    const river = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      blue[i] = img.data[i * 4 + 2];
      water[i] = img.data[i * 4] > 0 ? 1 : 0;
      river[i] = img.data[i * 4 + 1];
    }
    return { lon: r.lon, lat: r.lat, width: img.width, height: img.height, blue, water, river };
  });

/** scene.ts's landSmooth over packed kinds (the same sums in the same order). */
export function smoothLand(kinds: LandPacked[]) {
  const out: LandSample = { green: 0, sand: 0, water: 0 };
  return (lat: number, lon: number): LandSample => {
    for (const r of kinds) {
      if (lon < r.lon[0] || lon > r.lon[1] || lat < r.lat[0] || lat > r.lat[1]) continue;
      const fx = ((lon - r.lon[0]) / (r.lon[1] - r.lon[0])) * r.width - 0.5;
      const fy = ((r.lat[1] - lat) / (r.lat[1] - r.lat[0])) * r.height - 0.5;
      const x0 = Math.max(0, Math.min(r.width - 2, Math.floor(fx)));
      const y0 = Math.max(0, Math.min(r.height - 2, Math.floor(fy)));
      const tx = Math.max(0, Math.min(1, fx - x0));
      const ty = Math.max(0, Math.min(1, fy - y0));
      let green = 0;
      let sand = 0;
      let water = 0;
      let river = 0;
      for (let q = 0; q < 4; q++) {
        const dx = q & 1;
        const dy = q >> 1;
        const w = q === 0 ? (1 - tx) * (1 - ty) : q === 1 ? tx * (1 - ty) : q === 2 ? (1 - tx) * ty : tx * ty;
        const o = (y0 + dy) * r.width + x0 + dx;
        const b = r.blue[o] / 255;
        green += Math.max(0, (b - 0.5) * 2) * w;
        sand += Math.max(0, (0.5 - b) * 2) * w;
        water += r.water[o] * w;
        river += (r.river[o] / 255) * w;
      }
      out.green = green;
      out.sand = sand;
      out.water = Math.max(water, riverShare(river));
      return out;
    }
    out.green = 0;
    out.sand = 0;
    out.water = 1;
    return out;
  };
}

/** Everything known at a point. Slopes in metres per metre. */
export type Fields = {
  /** Which build of its tile this came from (a tile is built again once finer ground arrives). */
  stamp: number;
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
const N = 11; // nodes per side (50 m apart, finer than the data); edge nodes repeat in the next tile
const STEP = ECO_TILE / (N - 1);
const STEP_M = 500 / (N - 1);
// Nodes beyond the tile read for its hollows (12 × 50 m = 600 m).
const MARGIN = 12;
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

/** A tile's fields on its nodes (plain typed arrays: a worker builds them too, plantWorker.ts). */
/** `fine`: how fine the ground under it was when it was worked out (createEcology fineness). */
export type EcoTile = { fine: number; stamp: number; h: Float32Array; gx: Float32Array; gz: Float32Array; valley: Float32Array; wet: Float32Array; green: Float32Array; sand: Float32Array; water: Float32Array; rift: Uint8Array };
type Tile = EcoTile;

/** The heights a tile is worked out from: its nodes and 600 m beyond, in metres (rounded to 32 bits, as ever). */
export const ECO_GRID = N + 2 * MARGIN;
export function ecoHeights(heightAt: (x: number, z: number) => number, tx: number, tz: number) {
  const G = ECO_GRID;
  const hs = new Float32Array(G * G);
  // Read in rows (the ground's lookup keeps its last tile, so rows are cheap).
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) hs[j * G + i] = heightAt(tx * ECO_TILE + (i - MARGIN) * STEP, tz * ECO_TILE + (j - MARGIN) * STEP);
  return hs;
}

type LandCtx = Pick<EcologyContext, "unproject" | "land" | "inRift">;

/** A tile's fields from its heights (ecoHeights) and the photo's land. */
export function buildTile(tx: number, tz: number, hs: Float32Array, fine: number, stamp: number, ctx: LandCtx): EcoTile {
  const n = N * N;
  const t: Tile = { fine, stamp, h: new Float32Array(n), gx: new Float32Array(n), gz: new Float32Array(n), valley: new Float32Array(n), wet: new Float32Array(n), green: new Float32Array(n), sand: new Float32Array(n), water: new Float32Array(n), rift: new Uint8Array(n) };
  const G = ECO_GRID;
  const H = (i: number, j: number) => hs[(j + MARGIN) * G + i + MARGIN];
  // The mean of the heights at `r` nodes round a node, in eight directions.
  const ring = (i: number, j: number, r: number) => {
    const q = Math.round(r * 0.7);
    return (H(i + r, j) + H(i - r, j) + H(i, j + r) + H(i, j - r) + H(i + q, j + q) + H(i - q, j + q) + H(i + q, j - q) + H(i - q, j - q)) / 8;
  };
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const k = j * N + i;
      const x = tx * ECO_TILE + i * STEP;
      const z = tz * ECO_TILE + j * STEP;
      const [lat, lon] = ctx.unproject(x, z);
      const cos = Math.cos((lat * Math.PI) / 180);
      const h = H(i, j);
      t.h[k] = h;
      // The gradient over a node each way (world +z is south).
      t.gx[k] = (H(i + 1, j) - H(i - 1, j)) / (2 * STEP_M);
      t.gz[k] = (H(i, j + 1) - H(i, j - 1)) / (2 * STEP_M);
      // A hollow is lower than the ground around it: a gully at ~150 m, a
      // valley or wadi at ~600 m.
      t.valley[k] = Math.max(-1, Math.min(1, (ring(i, j, 3) - h) / 30 + (ring(i, j, MARGIN) - h) / 90));
      const here = ctx.land(lat, lon);
      t.green[k] = here.green;
      t.sand[k] = here.sand;
      // The lakes as drawn: ground under their surface is water (lakes.ts).
      const lake = underLake(lat, lon, h);
      t.water[k] = Math.max(here.water, lake);
      t.rift[k] = ctx.inRift(lat, lon) ? 1 : 0;
      // Near water: the nearest of eight rays at 4 distances.
      let wet = Math.max(here.water, lake);
      for (const m of [60, 200, 500]) {
        if (wet >= 1 - m / 650) break;
        for (let a = 0; a < 6; a++) {
          const ang = (a / 6) * Math.PI * 2 + m;
          if (ctx.land(lat + (Math.sin(ang) * m) / M_PER_DEG, lon + (Math.cos(ang) * m) / (M_PER_DEG * cos)).water > 0.5) {
            wet = Math.max(wet, 1 - m / 650);
            break;
          }
        }
      }
      t.wet[k] = wet;
    }
  return t;
}

/** The fields at a point of a tile, read bilinearly (createEcology's sample, for any tile). */
export function sampleTile(t: EcoTile, tx: number, tz: number, x: number, z: number, lat: number, lon: number, into: Fields): Fields {
  const fx = (x - tx * ECO_TILE) / STEP;
  const fz = (z - tz * ECO_TILE) / STEP;
  const i = Math.min(N - 2, Math.floor(fx));
  const j = Math.min(N - 2, Math.floor(fz));
  const u = fx - i;
  const v = fz - j;
  const k = j * N + i;
  const lerp = (a: Float32Array) => (a[k] * (1 - u) + a[k + 1] * u) * (1 - v) + (a[k + N] * (1 - u) + a[k + N + 1] * u) * v;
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
  into.stamp = t.stamp;
  // Rain falls on the north and west and on the heights; the south and
  // the rift are dry (the photo's green already shows most of it).
  // Galilea, the Carmel and Basán get the most rain of the land.
  const rain = smooth(29.5, 33, lat) * 0.5 + smooth(32.3, 32.9, lat) * 0.5 + smooth(300, 1200, into.h) * 0.25 - (into.rift ? 0.3 : 0);
  into.moist = clamp01(0.08 + into.green * 0.6 + rain * 0.35 + into.north * 0.22 + Math.max(0, into.valley) * 0.35 + into.wet * 0.45 - into.sand * 0.55);
  return into;
}

/** How far east and south coarse() reads its slope's two other heights (world units). */
export const COARSE_D = 2 * STEP;

/** createEcology's coarse, from the three heights it reads (at x, z; x + d, z; x, z + d). */
export function coarseFrom(lat: number, lon: number, h: number, hx: number, hz: number, ctx: Pick<EcologyContext, "land" | "inRift">, into: Fields): Fields {
  into.lat = lat;
  into.lon = lon;
  into.h = h;
  into.gx = (hx - h) / (2 * STEP_M);
  into.gz = (hz - h) / (2 * STEP_M);
  into.slope = Math.hypot(into.gx, into.gz);
  into.north = clamp01(into.gz / (into.slope + 1e-3)) * smooth(0.03, 0.15, into.slope);
  into.valley = 0;
  const here = ctx.land(lat, lon);
  into.green = here.green;
  into.sand = here.sand;
  into.water = Math.max(here.water, underLake(lat, lon, h));
  into.wet = into.water;
  into.rift = ctx.inRift(lat, lon);
  into.stamp = 0;
  const rain = smooth(29.5, 33, lat) * 0.5 + smooth(32.3, 32.9, lat) * 0.5 + smooth(300, 1200, h) * 0.25 - (into.rift ? 0.3 : 0);
  into.moist = clamp01(0.08 + into.green * 0.6 + rain * 0.35 + into.north * 0.22 + into.wet * 0.45 - into.sand * 0.55);
  return into;
}

/** A settlement of the year: its middle, its radius and how far its farmland and pasture reach (world units). */
export type Settlement = { x: number; z: number; r: number; reach: number };

export function createEcology(ctx: EcologyContext) {
  const tiles = new Map<string, Tile>();
  let settlements: Settlement[] = [];
  // The settlements by cells of 1 km (keys unique while |cell| < 32768: 32,000 km).
  const USE_CELL = 1000 * METER;
  let settlementCells = new Map<number, Settlement[]>();
  // Road segments of the year in cells of 100 m, for "how near a road":
  // roadIndex below (typed arrays and number keys; it was a Map of string
  // keys to arrays, ~70 ms on the Mac and ~200 ms on a phone in the frame
  // the year's towns appear).
  let roadKey = "";
  let roads = roadIndex([]);
  let roadsAhead: { key: string; index: ReturnType<typeof roadIndex> } | null = null;
  let roadLines: [number, number][][] = [];
  let roadChanges = 0;

  let stamps = 0;

  // Its middle and its four corners: a tile across the edge of two ground
  // tiles, or worked out on a fine one before the ultra one came, is worked
  // out again too (with a yes or no for the middle it kept the older heights,
  // so what grew there depended on what had loaded first). And the four
  // corners of the 600 m beyond it that its hollows are read from.
  const fineness = (tx: number, tz: number) => {
    let sum = 0;
    for (const [u, v] of [[0.5, 0.5], [0, 0], [1, 0], [0, 1], [1, 1], [-1.2, -1.2], [2.2, -1.2], [-1.2, 2.2], [2.2, 2.2]]) sum += ctx.fineAt((tx + u) * ECO_TILE, (tz + v) * ECO_TILE);
    return sum;
  };
  const build = (tx: number, tz: number): Tile => buildTile(tx, tz, ecoHeights(ctx.heightAt, tx, tz), fineness(tx, tz), ++stamps, ctx);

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

  const out: Fields = { stamp: 0, lat: 0, lon: 0, h: 0, gx: 0, gz: 0, slope: 0, north: 0, valley: 0, wet: 0, green: 0, sand: 0, water: 0, moist: 0, rift: false };

  /**
   * The fields at a world point, read bilinearly from the tile's grid. The
   * object returned is reused by the next call (copy what you keep).
   */
  const sample = (x: number, z: number, into: Fields = out): Fields => {
    const tx = Math.floor(x / ECO_TILE);
    const tz = Math.floor(z / ECO_TILE);
    const t = tileOf(tx, tz);
    const [lat, lon] = ctx.unproject(x, z);
    return sampleTile(t, tx, tz, x, z, lat, lon, into);
  };

  /**
   * The fields at a point, read straight from the ground and the map's land
   * (no tile): for the far woods (vegetation.ts), where a tile's hollows and
   * its search for water nearby would cost too much over 12 km. No hollows;
   * wet only where the point itself is water. By the coarse map's heights
   * alone: a far tile is kept for good once planted, and by the finest ground
   * loaded it depended on which tiles had come when the camera first saw it.
   */
  const coarse = (x: number, z: number, into: Fields): Fields => {
    const [lat, lon] = ctx.unproject(x, z);
    return coarseFrom(lat, lon, ctx.coarseHeightAt(x, z), ctx.coarseHeightAt(x + COARSE_D, z), ctx.coarseHeightAt(x, z + COARSE_D), ctx, into);
  };

  // Changes when tiles are let go (finer ground, a new elevation): a tile a
  // worker worked out from the ground before is not taken after.
  let epoch = 0;

  return {
    sample,
    coarse,
    /** The towns standing in the year (their farmland and pastures). */
    setSettlements(list: Settlement[]) {
      settlements = list;
      // Each in the 1 km cells its reach's box touches.
      settlementCells = new Map();
      for (const s of settlements) {
        const far = s.r + s.reach;
        for (let i = Math.floor((s.x - far) / USE_CELL); i <= Math.floor((s.x + far) / USE_CELL); i++)
          for (let j = Math.floor((s.z - far) / USE_CELL); j <= Math.floor((s.z + far) / USE_CELL); j++) {
            const k = i * 65536 + j;
            const cell = settlementCells.get(k);
            if (cell) cell.push(s);
            else settlementCells.set(k, [s]);
          }
      }
    },
    /** The roads of the year, world x, z lines, in steps (the ones before stay until the last). Gives whether they changed. */
    /** The ways the plants keep off; true when they changed. */
    *setRoadsSteps(key: string, lines: [number, number][][]): Generator<unknown, boolean, undefined> {
      if (key === roadKey) return false;
      roads = roadsAhead?.key === key ? roadsAhead.index : yield* roadIndexSteps(lines);
      roadsAhead = null;
      roadKey = key;
      roadLines = lines;
      roadChanges++;
      return true;
    },
    /** The ways of towns about to be shown, looked up before setRoadsSteps is given them; gives the distance to the nearest. */
    *roadsAheadSteps(key: string, lines: [number, number][][]): Generator<unknown, (x: number, z: number) => number, undefined> {
      if (key === roadKey) return (x, z) => roads.distance(x, z);
      const index = yield* roadIndexSteps(lines);
      roadsAhead = { key, index };
      return (x, z) => index.distance(x, z);
    },
    /** The year's roads themselves (world x, z), and a number that grows as they change. */
    roadLines: () => roadLines,
    roadChanges: () => roadChanges,
    /** Distance to the nearest road of the year (world units), up to ~100 m; Infinity beyond. */
    roadDistance: (x: number, z: number) => roads.distance(x, z),
    /** 0-1: how much people use the land here (1 at a town's edge, 0 beyond its reach). */
    use(x: number, z: number) {
      let u = 0;
      // Only the settlements whose reach takes in this cell (the same maximum as over all of them).
      const list = settlementCells.get(Math.floor(x / USE_CELL) * 65536 + Math.floor(z / USE_CELL));
      if (!list) return 0;
      for (const s of list) {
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
      epoch++;
    },
    /** Finer ground arrived: tiles worked out on coarser data are worked out again when next read. */
    refine() {
      for (const [key, t] of tiles) {
        const [tx, tz] = key.split(",").map(Number);
        if (fineness(tx, tz) > t.fine) {
          tiles.delete(key);
          epoch++;
        }
      }
    },
    /** The stamp of a tile's current build (0 if not built). */
    stampOf: (tx: number, tz: number) => tiles.get(`${tx},${tz}`)?.stamp ?? 0,
    // --- For the planting worker (plantWorker.ts) ---
    /** Changes whenever tiles are let go. */
    epoch: () => epoch,
    /** A tile as built here (null: not yet), to hand to the worker. */
    tile: (tx: number, tz: number): EcoTile | null => tiles.get(`${tx},${tz}`) ?? null,
    /** What the worker needs to work a tile out: its heights and whether finer ground is under it. */
    heightsOf: (tx: number, tz: number) => ({ hs: ecoHeights(ctx.heightAt, tx, tz), fine: fineness(tx, tz) }),
    /**
     * A tile the worker built from heightsOf, kept unless one was built here
     * meanwhile or the ground changed since (`at`: epoch() when asked, which
     * tells nothing of a tile that was not here to be let go: so finer ground
     * under it is looked for too). Its stamp is given here. False: not kept,
     * and what was planted by it is not to be used.
     */
    adopt(tx: number, tz: number, t: Omit<EcoTile, "stamp">, at: number) {
      const key = `${tx},${tz}`;
      if (at !== epoch) return false;
      const here = tiles.get(key);
      if (here) return here.fine === t.fine;
      if (fineness(tx, tz) > t.fine) return false;
      tiles.set(key, { ...t, stamp: ++stamps });
      if (tiles.size > 600) tiles.delete(tiles.keys().next().value!);
      return true;
    },
    /** The heights coarse() reads at each point: here, east and south (metres, unrounded). */
    coarseHeights(xs: Float64Array, zs: Float64Array) {
      const out = new Float64Array(xs.length * 3);
      for (let i = 0; i < xs.length; i++) {
        out[i * 3] = ctx.coarseHeightAt(xs[i], zs[i]);
        out[i * 3 + 1] = ctx.coarseHeightAt(xs[i] + COARSE_D, zs[i]);
        out[i * 3 + 2] = ctx.coarseHeightAt(xs[i], zs[i] + COARSE_D);
      }
      return out;
    },
    landData: () => ctx.landData ?? null,
    /** ?depurar: a tile as kept (built here or by the worker) against one worked out here now; null: none kept, or finer ground has come and it waits to be let go (refine). */
    verify(tx: number, tz: number) {
      const t = tiles.get(`${tx},${tz}`);
      if (!t || fineness(tx, tz) !== t.fine) return null;
      const again = build(tx, tz);
      stamps--;
      for (const k of ["h", "gx", "gz", "valley", "wet", "green", "sand", "water", "rift"] as const) {
        const a = t[k];
        const b = again[k];
        for (let i = 0; i < a.length; i++) if (!Object.is(a[i], b[i])) return false;
      }
      return true;
    },
  };
}

export type Ecology = ReturnType<typeof createEcology>;

const ROAD_CELL = 100 * METER;

/**
 * The road segments of a year bucketed by the cells of 100 m they pass
 * through, for the distance to the nearest road. A counting sort into typed
 * arrays: an open-addressed table from a cell's (column, row) to its bucket,
 * each bucket a run of segment numbers. A segment is stepped at most one
 * cell apart, as before, so it lands in the same cells; the steps go one way
 * in x and z (each operation rounds monotonically), so a cell repeats only
 * from one step to the next.
 */
export const roadIndex = (lines: [number, number][][]) => runAll(roadIndexSteps(lines));
function* roadIndexSteps(lines: [number, number][][]) {
  let nSeg = 0;
  let nPairs = 0;
  for (const line of lines)
    for (let i = 0; i + 1 < line.length; i++) {
      if (nSeg % 8192 === 8191) yield "roads";
      nSeg++;
      nPairs += Math.max(1, Math.ceil(Math.hypot(line[i + 1][0] - line[i][0], line[i + 1][1] - line[i][1]) / ROAD_CELL)) + 1;
    }
  // ax, az, bx, bz per segment, as the lines have them (no rounding to 32 bits:
  // the distances decide plants 3-12 m from a road).
  const seg = new Float64Array(nSeg * 4);
  // Fewer cells than steps (a segment's steps share cells): at most ~3/4 full.
  let size = 16;
  while (size < nPairs * 1.3) size *= 2;
  const mask = size - 1;
  // The table, three numbers a slot: a cell's column, its row, and its bucket + 1 (0: empty).
  const table = new Int32Array(size * 3);
  const pairBucket = new Int32Array(nPairs);
  const pairSeg = new Int32Array(nPairs);
  const counts: number[] = [];
  const hash = (cx: number, cz: number) => (Math.imul(cx, 73856093) ^ Math.imul(cz, 19349663)) & mask;
  let p = 0;
  let s = 0;
  let rested = 0;
  for (const line of lines)
    for (let i = 0; i + 1 < line.length; i++, s++) {
      // By cells crossed, not by segments: a long one crosses hundreds.
      if (p - rested > 8192) {
        rested = p;
        yield "roads";
      }
      const [ax, az] = line[i];
      const [bx, bz] = line[i + 1];
      seg[s * 4] = ax;
      seg[s * 4 + 1] = az;
      seg[s * 4 + 2] = bx;
      seg[s * 4 + 3] = bz;
      const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / ROAD_CELL));
      let lx = NaN;
      let lz = NaN;
      for (let k = 0; k <= steps; k++) {
        const cx = Math.floor((ax + ((bx - ax) * k) / steps) / ROAD_CELL);
        const cz = Math.floor((az + ((bz - az) * k) / steps) / ROAD_CELL);
        if (cx === lx && cz === lz) continue;
        lx = cx;
        lz = cz;
        let h = hash(cx, cz) * 3;
        while (table[h + 2] && (table[h] !== cx || table[h + 1] !== cz)) h = (h + 3) % (size * 3);
        if (!table[h + 2]) {
          table[h] = cx;
          table[h + 1] = cz;
          table[h + 2] = counts.length + 1;
          counts.push(0);
        }
        const b = table[h + 2] - 1;
        counts[b]++;
        pairBucket[p] = b;
        pairSeg[p++] = s;
      }
    }
  yield "roads";
  const start = new Int32Array(counts.length + 1);
  for (let b = 0; b < counts.length; b++) start[b + 1] = start[b] + counts[b];
  const fill = start.slice(0, counts.length);
  yield "roads";
  const entries = new Int32Array(p);
  for (let q = 0; q < p; q++) entries[fill[pairBucket[q]]++] = pairSeg[q];
  const bucketOf = (cx: number, cz: number) => {
    let h = hash(cx, cz) * 3;
    while (table[h + 2]) {
      if (table[h] === cx && table[h + 1] === cz) return table[h + 2] - 1;
      h = (h + 3) % (size * 3);
    }
    return -1;
  };
  return {
    /** Distance to the nearest road (world units), up to ~100 m; Infinity beyond. */
    distance(x: number, z: number) {
      const cx = Math.floor(x / ROAD_CELL);
      const cz = Math.floor(z / ROAD_CELL);
      let best = Infinity;
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++) {
          const b = bucketOf(cx + i, cz + j);
          if (b < 0) continue;
          for (let e = start[b]; e < start[b + 1]; e++) {
            const o = entries[e] * 4;
            const ax = seg[o];
            const az = seg[o + 1];
            const dx = seg[o + 2] - ax;
            const dz = seg[o + 3] - az;
            const len2 = dx * dx + dz * dz || 1e-12;
            const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / len2));
            best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
          }
        }
      return best;
    },
  };
}
