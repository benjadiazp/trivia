// The countryside at work round each town: parcels of grain, flax, garden
// crops, fallow, olive groves, vineyards and palm orchards, shaped by the
// land (ecology.ts) and by the year (only round the towns standing then).
//
// - On slopes the hill country was terraced with stone walls to keep the
//   soil (Perspicacia, «Agricultura», sixty and more terraces on one hill):
//   a parcel there runs along the contour, and its terraces follow the
//   height itself, one every TERRACE_STEP metres up the hill, so they bend
//   with it. Its olives and vines stand on the terraces, in rows along them.
// - On valley floors and plains the plots are larger, their rows aligned to
//   the parcel; in Egypt and Mesopotamia all of it is flat.
// - Parcels are irregular, of different sizes, with paths and field walls
//   between them; none on steep rock, water, sand, roads, a town's streets,
//   its threshing floor, presses and folds, or Israel's camp.
// - What grows follows the season (`fieldUniforms.fieldSeason`): by default
//   Nisán, the barley harvest at the Passover (Perspicacia, «Cebada»), with
//   the barley ripe and some of it reaped, the wheat still green-gold, the
//   flax in bloom (Éxodo 9:31).
//
// The ground of every parcel is painted by the ground's own shader (life.ts
// and webgpu/ground.ts) from a mask round the camera that this module fills:
// kind, row direction, terraces, and a soft, ragged edge. The crops up close
// are 3D stalks (grass.ts's crop layer, from `cropAt`). Trees and vines are
// models (vegetation.ts adds `instances()` to its own).
//
// Hooks for the countryside's workers (roadmap row 29): `parcels()` lists
// every parcel with its kind, outline and rows, and WORK says what is done
// in it in each season (ploughing, sowing, reaping, gleaning as Rut did,
// the vintage, beating the olives).
import * as THREE from "three";
import { METER } from "./units";
import { ECO_TILE, hash2, smooth, type Ecology, type EcoTile } from "./ecology";
import { runAll } from "./frameWork";
import type { ModelInstance } from "./models";
import { BUDGET } from "./memory";

/** What a parcel grows. Kept below 16: the shader reads it as R / 16. */
export const CROP = { none: 0, barley: 1, wheat: 2, flax: 3, garden: 4, fallow: 5, ploughed: 6, stubble: 7, olive: 8, vine: 9, orchard: 10 } as const;
export type Crop = (typeof CROP)[keyof typeof CROP];

/** What people do in each kind of parcel, by season (for the workers to come). */
export const WORK: Record<number, { season: [number, number]; work: string; ref?: string }[]> = {
  [CROP.barley]: [
    { season: [0.0, 0.15], work: "plough-sow", ref: "Isaías 28:24, 25" },
    { season: [0.4, 0.55], work: "reap", ref: "Rut 1:22" },
    { season: [0.42, 0.6], work: "glean", ref: "Rut 2:2, 3" },
  ],
  [CROP.wheat]: [
    { season: [0.0, 0.15], work: "plough-sow" },
    { season: [0.6, 0.72], work: "reap", ref: "Rut 2:23" },
  ],
  [CROP.stubble]: [{ season: [0.4, 0.8], work: "glean", ref: "Rut 2:7" }],
  [CROP.flax]: [{ season: [0.4, 0.5], work: "pull-flax", ref: "Josué 2:6" }],
  [CROP.olive]: [{ season: [0.9, 1.0], work: "beat-olives", ref: "Deuteronomio 24:20" }],
  [CROP.vine]: [
    { season: [0.25, 0.35], work: "prune", ref: "Isaías 18:5" },
    { season: [0.8, 0.9], work: "vintage", ref: "Jueces 9:27" },
  ],
  [CROP.ploughed]: [{ season: [0.0, 1.0], work: "plough", ref: "Lucas 9:62" }],
};

/**
 * The season, 0-1 through the farming year from the early rains: 0.1
 * Bul (sowing), 0.45 Nisán (barley harvest, Passover), 0.65 Siván (wheat
 * harvest, Pentecost), 0.85 summer (stubble), 0.95 the olive harvest.
 */
export const SEASON = { sowing: 0.1, nisan: 0.45, sivan: 0.65, summer: 0.85 } as const;

/**
 * How a crop looks up close in a season (the 3D stalks of grass.ts): how
 * thickly it stands (0-1), how tall (metres) and its colour (linear).
 * Barley stands about a metre at harvest (Perspicacia, «Cebada»), flax from
 * 30 cm to over a metre («Lino»). Null where nothing stands (olives, vines,
 * fallow and ploughed land show the ground and its grass).
 */
export function cropLook(kind: number, season: number, seed: number) {
  const mix = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i] - v) * t);
  // Young in winter, full grown by spring.
  const grown = 0.2 + 0.8 * smooth(0.1, 0.35, season);
  let look: { density: number; height: number; c: number[] } | null = null;
  if (kind === CROP.barley && season < 0.56) look = { density: 0.92, height: 0.9 * grown, c: mix([0.12, 0.24, 0.05], [0.55, 0.44, 0.17], smooth(0.28, 0.45, season)) };
  else if (kind === CROP.wheat && season < 0.73)
    look = { density: 0.92, height: 1.0 * grown, c: mix(mix([0.11, 0.23, 0.05], [0.3, 0.34, 0.11], smooth(0.3, 0.45, season)), [0.56, 0.45, 0.2], smooth(0.5, 0.65, season)) };
  else if (kind === CROP.flax) look = { density: 0.85, height: 0.8 * grown, c: mix([0.16, 0.28, 0.1], [0.25, 0.32, 0.55], 0.3 * smooth(0.3, 0.42, season) * (1 - smooth(0.52, 0.6, season))) };
  else if (kind === CROP.garden) look = { density: 0.55, height: 0.32 * grown, c: [0.11, 0.22, 0.06] };
  else if (kind === CROP.stubble || kind === CROP.barley || kind === CROP.wheat) look = { density: 0.7, height: 0.14, c: [0.5, 0.42, 0.25] };
  if (!look) return null;
  const k = 0.9 + seed * 0.2;
  return { density: look.density, height: look.height * k, r: look.c[0] * k, g: look.c[1] * k, b: look.c[2] * k };
}

/** Metres of height between two terrace walls (the shader uses the same). */
export const TERRACE_STEP = 1.5;
/** World y per metre of height at relief 1 (terrain.ts: 7× over 10 km units). */
const Y_PER_METER = 7 / 10000;

export type Parcel = {
  id: number;
  town: string;
  kind: Crop;
  /** The outline, world x, z. */
  poly: [number, number][];
  cx: number;
  cz: number;
  /** Bounding radius (world units). */
  r: number;
  /** The rows' direction (radians, world x toward z): along the contour on terraces. */
  angle: number;
  terraced: boolean;
  /** 0-1 per parcel: its colour, its trees' age, its plants. */
  seed: number;
  /** Half sizes of its box (world units), along and across the rows. */
  hw: number;
  hd: number;
  /** Its own plants (built when first needed). */
  plants?: ModelInstance[];
};

/** A town standing in the year, as towns.ts built it. */
export type CountryTown = {
  id: string;
  key: string;
  x: number;
  z: number;
  /** Its radius (world units). */
  r: number;
  poly: [number, number][] | null;
  /** "hamlet": a few houses in the country (hamlets.ts), with a few fields; its key changes with what its fields keep off. */
  open?: "village" | "camp" | "hamlet";
  razed?: boolean;
  /** Its walls hold open land beyond its houses: its fields begin at the last of them, not a radius away. */
  fieldsWithin?: boolean;
  /** Its own streets leaving the gates: no fields on them. */
  exits: { points: [number, number][]; width: number }[];
  /** What it set down outside (threshing floor, presses, folds, well): x, z, radius. */
  spots: [number, number, number][];
  /** A hamlet's fields at most. */
  plots?: number;
};

export type FarmlandContext = {
  ecology: Ecology;
  /** How fine the ground loaded at a point is (0 coarse, 1 fine, 2 ultra). */
  fineAt: (x: number, z: number) => number;
  /** Water as drawn now (sceneLand.ts underWater). */
  underWater: (x: number, z: number) => boolean;
  /** Ground height (world y) at full relief, the mesh's own. */
  groundFull: (x: number, z: number) => number;
  /** At the current relief. */
  groundAt: (x: number, z: number) => number;
  inCamp: (x: number, z: number) => boolean;
  /** Where a staged scene keeps the ground clear (stages.ts, tableau.ts). */
  onStage?: (x: number, z: number) => boolean;
  /** The bare spots of the scenes laid out in the country (world x, z and radius): their fields thin out round them. */
  clearings?: { at: [number, number]; r: number }[];
  /** Distance to the nearest hamlet's path (hamlets.ts). */
  wayDistance: (x: number, z: number) => number;
  project: (lat: number, lon: number) => [number, number];
};

// --- The mask the ground's shader reads ------------------------------------------
// The same span everywhere; a coarser mask on phones (memory.ts).
const MASK = BUDGET.fieldMask;
const TEXEL = (2048 * 4 * METER) / MASK;
const SPAN = MASK * TEXEL;

// Until the farmland is made, the shaders read one empty texel.
// Filtered as the mask is: a shader made while this is in place must be the
// same as one made later (see masonry.ts `neutral`).
const empty = new THREE.DataTexture(new Uint8Array(4), 1, 1);
empty.magFilter = THREE.LinearFilter;
empty.minFilter = THREE.LinearMipmapLinearFilter;
empty.needsUpdate = true;

export const fieldUniforms = {
  fieldMap: { value: empty as THREE.DataTexture },
  /** x0, z0, x1, z1 of the mask. */
  fieldBox: { value: new THREE.Vector4() },
  fieldOn: { value: 0 },
  /** Metres per world y unit at the current relief. */
  fieldMeters: { value: 1 / Y_PER_METER },
  fieldSeason: { value: SEASON.nisan as number },
  fieldTexel: { value: TEXEL },
};

// --- Making the parcels ----------------------------------------------------------
/** Is (x, z) inside the polygon? */
function inside(x: number, z: number, poly: [number, number][]) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a[1] > z !== b[1] > z && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}

/** Distance from a point to a polygon's outline. */
function edgeDistance(x: number, z: number, poly: [number, number][]) {
  let best = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, az] = poly[j];
    const dx = poly[i][0] - ax;
    const dz = poly[i][1] - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1e-12)));
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return best;
}

/** A convex outline's sides as lines (the way in, x and z, and how far along it they lie); null if it isn't convex. */
function sidesOf(poly: [number, number][]) {
  const out: number[] = [];
  let area = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) area += poly[j][0] * poly[i][1] - poly[i][0] * poly[j][1];
  const turn = area > 0 ? 1 : -1;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, az] = poly[j];
    const dx = poly[i][0] - ax;
    const dz = poly[i][1] - az;
    const len = Math.hypot(dx, dz);
    if (len < 1e-9) continue;
    const nx = (-dz / len) * turn;
    const nz = (dx / len) * turn;
    const at = ax * nx + az * nz;
    if (poly.some(([x, z]) => x * nx + z * nz - at < -1e-6)) return null;
    out.push(nx, nz, at);
  }
  return out;
}

/** Do two boxes (centre, angle, half sizes) overlap, with a gap between them? */
function boxesOverlap(a: Parcel, b: Parcel, gap: number) {
  const axes = [a.angle, a.angle + Math.PI / 2, b.angle, b.angle + Math.PI / 2];
  const dx = b.cx - a.cx;
  const dz = b.cz - a.cz;
  for (const t of axes) {
    const ax = Math.cos(t);
    const az = Math.sin(t);
    const reach = (p: Parcel) => Math.abs(Math.cos(p.angle - t)) * p.hw + Math.abs(Math.sin(p.angle - t)) * p.hd;
    if (Math.abs(dx * ax + dz * az) > reach(a) + reach(b) + gap) return false;
  }
  return true;
}

const near = (lat: number, lon: number, la: number, lo: number, km: number) => Math.hypot((lat - la) * 111, (lon - lo) * 94) < km;

export function createFarmland(ctx: FarmlandContext) {
  const eco = ctx.ecology;
  // Water and the two slope components are bilinear within each grid
  // square. If every node passes, so does any weighted average of them
  // (with a little room for rounding). The drawn water is tested separately.
  const mild = new WeakMap<EcoTile, boolean>();
  const mildTile = (x: number, z: number) => {
    const tile = eco.tile?.(Math.floor(x / ECO_TILE), Math.floor(z / ECO_TILE));
    if (!tile) return false;
    const known = mild.get(tile);
    if (known !== undefined) return known;
    for (let i = 0; i < tile.water.length; i++) {
      if (tile.water[i] > 0.249 || tile.gx[i] ** 2 + tile.gz[i] ** 2 > 0.549 ** 2) {
        mild.set(tile, false);
        return false;
      }
    }
    mild.set(tile, true);
    return true;
  };
  let towns: CountryTown[] = [];
  // The hamlets round the view (setHamlets), laid out as small villages.
  let hamlets: CountryTown[] = [];
  let year = NaN;
  // Parcels per town, kept while the town's key is the same.
  const byTown = new Map<string, { key: string; parcels: Parcel[]; grain: number }>();
  // All parcels of the year, in cells of 250 m for quick lookups.
  const CELL = 250 * METER;
  let grid = new Map<number, Parcel[]>();
  const cellKey = (i: number, j: number) => i * 1048576 + j;
  let all: Parcel[] = [];
  let version = 0;
  // As `version`, for the towns' own parcels only.
  let townsVersion = 0;
  // Hamlets came, went or were laid out since the parcels were last gathered.
  let hamletsDone = false;

  // The gathering that counts: a newer one takes the place of one half done.
  let gathering = 0;
  // New towns were handed over and setTownsSteps has not run to its end.
  let unsaid = false;
  /** Gathers the parcels of the year's towns, some hundreds a step; those of before stay until the last. */
  function* indexSteps(): Generator<unknown, void, undefined> {
    const mine = ++gathering;
    const got = yield* gatherSteps([...towns, ...hamlets].flatMap((t) => byTown.get(t.id)?.parcels ?? []), () => mine === gathering);
    if (!got) return;
    grid = got.cells;
    all = got.list;
    version++;
  }
  /** Parcels in their cells; null once `on` says they are not wanted any more. */
  function* gatherSteps(list: Parcel[], on: () => boolean): Generator<unknown, { cells: Map<number, Parcel[]>; list: Parcel[] } | null, undefined> {
    const cells = new Map<number, Parcel[]>();
    let n = 0;
    {
      for (const p of list) {
        if (++n % 300 === 0) {
          yield;
          if (!on()) return null;
        }
        const x0 = Math.floor((p.cx - p.r) / CELL);
        const x1 = Math.floor((p.cx + p.r) / CELL);
        const z0 = Math.floor((p.cz - p.r) / CELL);
        const z1 = Math.floor((p.cz + p.r) / CELL);
        for (let i = x0; i <= x1; i++)
          for (let j = z0; j <= z1; j++) {
            const k = cellKey(i, j);
            const l = cells.get(k);
            if (l) l.push(p);
            else cells.set(k, [p]);
          }
      }
    }
    return { cells, list };
  }
  const index = () => runAll(indexSteps());

  /** The parcel at a point, if any. */
  const parcelAt = (x: number, z: number): Parcel | null => {
    const l = grid.get(cellKey(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (!l) return null;
    for (const p of l) if (Math.abs(x - p.cx) < p.r && Math.abs(z - p.cz) < p.r && inside(x, z, p.poly)) return p;
    return null;
  };

  /** How far a town's farmland reaches beyond its walls (world units). */
  const reachOf = (t: CountryTown) => (t.open === "hamlet" ? 230 : t.open === "village" ? 650 : Math.min(1700, 850 + (t.r / METER) * 1.2)) * METER;

  /**
   * How fine the ground loaded under a town and its fields is (nine points).
   * Fields follow the slope and keep off water, so a town laid out before its
   * finer ground came had other fields than one laid out after: it is laid
   * out again once finer ground has come (update).
   */
  const grainOf = (t: CountryTown) => {
    const d = (t.r + reachOf(t)) * 0.6;
    let sum = 0;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) sum += ctx.fineAt(t.x + i * d, t.z + j * d);
    return sum;
  };

  /**
   * Lays out one town's parcels (always the same for the same town, year and
   * ground; a parcel's id too, which its plants and workers are drawn from), a few seeds at a time: it yields now and then so the frame can go
   * on (a city has a few thousand seeds to try).
   */
  function* layOut(t: CountryTown, among = towns, roadDistance = eco.roadDistance): Generator<void, Parcel[]> {
    if (t.razed || t.open === "camp") return [];
    const out: Parcel[] = [];
    const reach = reachOf(t);
    const seedOf = (s: string) => {
      let h = 2166136261;
      for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
      return h >>> 0;
    };
    const tseed = seedOf(t.id);
    const { lat: tlat, lon: tlon } = eco.sample(t.x, t.z);
    const egypt = tlon < 32.6 && tlat < 31.7;
    const mesopotamia = tlon > 40;
    const flatland = egypt || mesopotamia;
    // How many: a village's hundred or so, a city's many hundreds.
    const hamlet = t.open === "hamlet";
    // A hamlet's few families: some three fields each.
    const cap = hamlet ? t.plots ?? 12 : t.open === "village" ? 250 : Math.min(1500, 600 + Math.round((t.r / METER) * 2));
    // The land round the town is cut into cells round seeds on a jittered
    // lattice (a Voronoi patchwork: every cell touches its neighbours, with
    // a path between); some cells are tilled, the rest left to pasture and
    // the wild. Larger cells on the plains.
    const LAT = (flatland ? 85 : 62) * METER;
    // The land the great rivers watered, in Egypt and Babilonia: long plots
    // side by side, each with an end to the ditch that brings its water
    // (Perspicacia «Agricultura»: canals and ditches; how long and wide, and
    // which way, are ours). As a patchwork there they lay about on the sand
    // like loose tiles.
    const watered = egypt || (mesopotamia && tlat < 34);
    const [WIDE, LONG] = watered ? [44 * METER, 180 * METER] : [LAT, LAT];
    const turn = watered ? 0.32 : 0;
    const [tc, ts] = [Math.cos(turn), Math.sin(turn)];
    const far = t.r + reach;
    const gap = 3 * METER;
    // (The lattice's own way round, turned with its plots.)
    const [tu, tv] = [t.x * tc + t.z * ts, t.z * tc - t.x * ts];
    const i0 = Math.floor((tu - far) / WIDE) - 1;
    const i1 = Math.floor((tu + far) / WIDE) + 1;
    const j0 = Math.floor((tv - far) / LONG) - 1;
    const j1 = Math.floor((tv + far) / LONG) + 1;
    const W = i1 - i0 + 1;
    const lattice = new Float64Array(W * (j1 - j0 + 1) * 2);
    let since = performance.now();
    for (let i = i0; i <= i1; i++) {
      if (performance.now() - since > 1) {
        yield;
        since = performance.now();
      }
      for (let j = j0; j <= j1; j++) {
        const o = ((j - j0) * W + (i - i0)) * 2;
        if (watered) {
          // Two strips and more end on one line, a little askew.
          const u = (i + 0.42 + 0.16 * hash2(i, j, 11)) * WIDE;
          const v = (j + 0.485 + 0.03 * hash2(i >> 2, j, 12)) * LONG;
          lattice[o] = u * tc - v * ts;
          lattice[o + 1] = u * ts + v * tc;
          continue;
        }
        lattice[o] = (i + 0.1 + 0.8 * hash2(i, j, 11)) * LAT;
        lattice[o + 1] = (j + 0.1 + 0.8 * hash2(i, j, 12)) * LAT;
      }
    }
    const seeds: { i: number; j: number; x: number; z: number; d: number; p: number }[] = [];
    for (let i = i0 + 1; i < i1; i++) {
      if (performance.now() - since > 1) {
        yield;
        since = performance.now();
      }
      for (let j = j0 + 1; j < j1; j++) {
        const o = ((j - j0) * W + (i - i0)) * 2;
        const x = lattice[o];
        const z = lattice[o + 1];
        const d = Math.hypot(x - t.x, z - t.z);
        if (d > far || (d < t.r * 1.02 && !t.fieldsWithin)) continue;
        // The towns' own fields come first (a hamlet's are cut from the same lattice).
        if (hamlet && among.some((o) => !o.razed && Math.hypot(x - o.x, z - o.z) < o.r + reachOf(o) + LAT)) continue;
        seeds.push({ i, j, x, z, d, p: watered ? 0.85 * hash2(Math.floor(i / 7), j >> 1, tseed & 0xffff) + 0.15 * hash2(i, j, tseed & 0xffff) : hash2(i, j, tseed & 0xffff) });
      }
    }
    seeds.sort((a, b) => a.d - b.d);
    if (performance.now() - since > 1) {
      yield;
      since = performance.now();
    }
    // Clipping a convex cell by a half-plane adds at most one vertex.
    // Start with four, then at most 24 neighbours. Reuse both buffers
    // instead of allocating a polygon at each of those cuts.
    const first = new Float64Array((4 + 24) * 2);
    const second = new Float64Array(first.length);
    const cellOf = (s: { i: number; j: number; x: number; z: number }) => {
      const span = LAT * 1.5;
      let poly = first;
      let next = second;
      poly[0] = poly[6] = s.x - span;
      poly[2] = poly[4] = s.x + span;
      poly[1] = poly[3] = s.z - span;
      poly[5] = poly[7] = s.z + span;
      let used = 8;
      for (let di = -2; di <= 2; di++)
        for (let dj = -2; dj <= 2; dj++) {
          if (!di && !dj) continue;
          const ni = s.i + di;
          const nj = s.j + dj;
          if (ni < i0 || nj < j0 || ni > i1 || nj > j1) continue;
          const o = ((nj - j0) * W + (ni - i0)) * 2;
          const nx = lattice[o] - s.x;
          const nz = lattice[o + 1] - s.z;
          const len = Math.hypot(nx, nz);
          const ux = nx / len;
          const uz = nz / len;
          const limit = len / 2 - gap / 2;
          let ax = poly[0];
          let az = poly[1];
          let da = (ax - s.x) * ux + (az - s.z) * uz - limit;
          let n = 0;
          for (let k = 2; k <= used; k += 2) {
            const j = k === used ? 0 : k;
            const bx = poly[j];
            const bz = poly[j + 1];
            const db = (bx - s.x) * ux + (bz - s.z) * uz - limit;
            if (da <= 0) {
              next[n++] = ax;
              next[n++] = az;
            }
            if ((da <= 0) !== (db <= 0)) {
              const tt = da / (da - db);
              next[n++] = ax + (bx - ax) * tt;
              next[n++] = az + (bz - az) * tt;
            }
            ax = bx;
            az = bz;
            da = db;
          }
          if (n < 6) return null;
          used = n;
          const swap = poly;
          poly = next;
          next = swap;
        }
      const points: [number, number][] = [];
      for (let k = 0; k < used; k += 2) points.push([poly[k], poly[k + 1]]);
      return points;
    };
    // The towns round about (their outlines, with a box to skip them fast).
    const others = among
      .filter((o) => o.poly && Math.hypot(o.x - t.x, o.z - t.z) < o.r + far + 0.02)
      .map((o) => {
        const xs = o.poly!.map((q) => q[0]);
        const zs = o.poly!.map((q) => q[1]);
        return { poly: o.poly!, x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
      });
    // A city has hundreds of points along its exits. Each parcel probes
    // dozens of places, so look only at the points whose reach touches
    // the probe's cell. Keep the same 15 m box around each exit point.
    type Obstacle = { x: number; z: number; radius: number; box: number };
    // Parcels use 250 m cells. Keep the much smaller reserved spots in
    // their own 32 m cells so a long exit doesn't touch every probe.
    const SPOT_CELL = 32 * METER;
    const obstacles = new Map<number, Obstacle[]>();
    const reserve = (x: number, z: number, radius: number, box = radius) => {
      const point = { x, z, radius, box };
      for (let i = Math.floor((x - box) / SPOT_CELL); i <= Math.floor((x + box) / SPOT_CELL); i++)
        for (let j = Math.floor((z - box) / SPOT_CELL); j <= Math.floor((z + box) / SPOT_CELL); j++) {
          const key = cellKey(i, j);
          const list = obstacles.get(key);
          if (list) list.push(point);
          else obstacles.set(key, [point]);
        }
    };
    for (const [x, z, radius] of t.spots) reserve(x, z, radius);
    for (const e of t.exits)
      for (const [x, z] of e.points) reserve(x, z, e.width / 2 + 5 * METER, 15 * METER);
    const blocked = (x: number, z: number, checkRoad: boolean) => {
      for (const o of others) if (x > o.x0 && x < o.x1 && z > o.z0 && z < o.z1 && inside(x, z, o.poly)) return true;
      if (ctx.inCamp(x, z)) return true;
      const local = obstacles.get(cellKey(Math.floor(x / SPOT_CELL), Math.floor(z / SPOT_CELL)));
      if (local)
        for (const p of local) if (Math.abs(p.x - x) < p.box && Math.abs(p.z - z) < p.box && Math.hypot(p.x - x, p.z - z) < p.radius) return true;
      return (checkRoad && roadDistance(x, z) < 6 * METER) || (hamlet && ctx.wayDistance(x, z) < 7 * METER);
    };
    const unsuitable = (x: number, z: number, checkRoad: boolean) => {
      if (blocked(x, z, checkRoad)) return true;
      if (!mildTile(x, z)) {
        const g = eco.sample(x, z);
        if (g.water > 0.25 || g.slope > 0.55) return true;
      }
      return ctx.underWater(x, z);
    };
    // By time, not by seeds: a seed may be the first to read several tiles
    // of the ecology, each worked out then (four seeds took up to 21 ms).
    seed: for (const s of seeds) {
      if (out.length >= cap) break;
      if (performance.now() - since > 1) {
        yield;
        since = performance.now();
      }
      // Fewer the further out (beyond the near fields, pasture and the wild).
      const rel = (s.d - t.r) / reach;
      const cover = 1 - smooth(0.25, 1, rel);
      // Even perfectly arable ground cannot pass this draw. At the far
      // edge this saves building a whole ecology tile for one rejected seed.
      if (s.p > cover * 1.25 + 1e-9) continue;
      const f = eco.sample(s.x, s.z);
      if (f.water > 0.25 || f.slope > 0.5 || f.h > 1700) continue;
      // (Watered, the dry silt bears too.)
      const arable = (watered ? 1 : 1 - smooth(0.25, 0.7, f.sand) * (1 - f.wet)) * (1 - smooth(0.3, 0.5, f.slope));
      if (s.p > cover * arable * 1.25) continue;
      const lat = f.lat;
      const lon = f.lon;
      const rnd = (k: number) => hash2(s.i, s.j, k + tseed);
      const terraced = !flatland && f.slope > 0.07;
      // Along the contour on a slope; on flat land, roughly toward the town
      // (the strips each family had), turned a little.
      let angle: number;
      if (watered) angle = turn + Math.PI / 2;
      else if (terraced) angle = Math.atan2(f.gx, -f.gz);
      else angle = Math.atan2(s.z - t.z, s.x - t.x) + (rnd(1) - 0.5) * 0.6 + (rnd(2) < 0.5 ? Math.PI / 2 : 0);
      // What grows.
      const olivet = near(lat, lon, 31.7785, 35.2445, 1.3); // the Mount of Olives (Lucas 22:39)
      const oasis = near(lat, lon, 31.871, 35.444, 5) || near(lat, lon, 31.46, 35.39, 2); // Jericó, En-guedí
      const k = rnd(3);
      const close = s.d - t.r < (hamlet ? 45 : 300) * METER;
      let kind: Crop;
      if (olivet) kind = k < 0.7 ? CROP.olive : k < 0.85 ? CROP.vine : CROP.barley;
      else if (oasis) kind = k < 0.5 ? CROP.orchard : k < 0.75 ? CROP.barley : k < 0.85 ? CROP.garden : CROP.wheat;
      // (Few orchards: there are many plots, and their palms are most of what a far view costs.)
      else if (watered) kind = close && k < 0.3 ? CROP.garden : k < 0.4 ? CROP.barley : k < 0.7 ? CROP.wheat : k < 0.75 ? CROP.flax : k < 0.8 ? CROP.orchard : k < 0.92 ? CROP.fallow : CROP.ploughed;
      else if (flatland) kind = close && k < 0.3 ? CROP.garden : k < 0.35 ? CROP.barley : k < 0.62 ? CROP.wheat : k < 0.76 ? CROP.flax : k < 0.84 ? CROP.orchard : k < 0.93 ? CROP.fallow : CROP.ploughed;
      else if (terraced) kind = k < 0.3 ? CROP.olive : k < 0.46 ? CROP.vine : k < 0.7 ? CROP.barley : k < 0.84 ? CROP.wheat : k < 0.94 ? CROP.fallow : CROP.ploughed;
      else if (close && k < 0.35) kind = CROP.garden;
      else kind = k < 0.3 ? CROP.barley : k < 0.56 ? CROP.wheat : k < 0.62 && f.wet > 0.3 ? CROP.flax : k < 0.72 ? CROP.fallow : k < 0.78 ? CROP.ploughed : k < 0.89 ? CROP.olive : CROP.vine;
      // At the barley harvest some barley is already reaped (Rut 2:23).
      if (kind === CROP.barley && rnd(4) < 0.25) kind = CROP.stubble;
      const cell = cellOf(s);
      if (!cell) continue;
      // Its middle, reach and box along and across the rows.
      let cx = 0;
      let cz = 0;
      for (const [x, z] of cell) {
        cx += x / cell.length;
        cz += z / cell.length;
      }
      const road = roadDistance(cx, cz);
      if (road < 6 * METER || unsuitable(cx, cz, false)) continue;
      let minX = Infinity;
      let minZ = Infinity;
      let maxX = -Infinity;
      let maxZ = -Infinity;
      const ca = Math.cos(angle);
      const sa = Math.sin(angle);
      let hw = 0;
      let hd = 0;
      let r = 0;
      for (const [x, z] of cell) {
        minX = Math.min(minX, x);
        minZ = Math.min(minZ, z);
        maxX = Math.max(maxX, x);
        maxZ = Math.max(maxZ, z);
        hw = Math.max(hw, Math.abs((x - cx) * ca + (z - cz) * sa));
        hd = Math.max(hd, Math.abs(-(x - cx) * sa + (z - cz) * ca));
        r = Math.max(r, Math.hypot(x - cx, z - cz));
      }
      // roadIndex samples each segment every 100 m or less and checks
      // the surrounding 100 m cells. A road within 80 m of the centre
      // has a sample at most hypot(80, 50) m away, inside that search.
      // A small parcel far from the nearest road needs no more queries.
      const checkRoad = r >= 74 * METER || road < r + 6.01 * METER;
      // Probe each corner and edge midpoint before scanning the interior.
      for (let n = 0; n < cell.length; n++) {
        if (performance.now() - since > 1) {
          yield;
          since = performance.now();
        }
        const a = cell[n];
        const b = cell[(n + 1) % cell.length];
        if (unsuitable(a[0], a[1], checkRoad) || unsuitable((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, checkRoad)) continue seed;
      }
      // Keep the original lattice origin and spacing. Only samples inside
      // the polygon's box can be inside the parcel.
      const step = 12 * METER;
      for (let gx = cx - r; gx <= maxX; gx += step) {
        if (gx < minX) continue;
        if (performance.now() - since > 1) {
          yield;
          since = performance.now();
        }
        for (let gz = cz - r; gz <= maxZ; gz += step)
          if (gz >= minZ && inside(gx, gz, cell) && unsuitable(gx, gz, checkRoad)) continue seed;
      }
      out.push({ id: (hash2(s.i, s.j, tseed) * 0x7fffffff) | 0, town: t.id, kind, poly: cell, cx, cz, r, angle, terraced, seed: rnd(7), hw, hd });
    }
    // Gethsemane, the garden with its oil press (Perspicacia, «Olivo»), on
    // the Mount of Olives across the Kidrón, whenever Jerusalén stands.
    if (t.id === "jerusalen") {
      const [gx, gz] = ctx.project(31.7794, 35.2398);
      if (!out.some((q) => Math.hypot(q.cx - gx, q.cz - gz) < q.r)) {
        const f = eco.sample(gx, gz);
        const angle = Math.atan2(f.gx, -f.gz);
        const g: Parcel = { id: tseed & 0x7fffffff, town: t.id, kind: CROP.olive, poly: [], cx: gx, cz: gz, r: 0, angle, terraced: f.slope > 0.07, seed: 0.37, hw: 40 * METER, hd: 28 * METER };
        g.r = Math.hypot(g.hw, g.hd);
        const ca = Math.cos(angle);
        const sa = Math.sin(angle);
        g.poly = [
          [-1, -0.9],
          [0.1, -1],
          [1, -0.8],
          [0.9, 0.2],
          [1, 1],
          [-0.2, 0.9],
          [-1, 1],
          [-0.9, 0],
        ].map(([u, v]) => [gx + u * g.hw * ca - v * g.hd * sa, gz + u * g.hw * sa + v * g.hd * ca] as [number, number]);
        for (let i = out.length - 1; i >= 0; i--) if (boxesOverlap(out[i], g, 3 * METER)) out.splice(i, 1);
        out.push(g);
      }
    }
    return out;
  }

  // --- Plants of a parcel -------------------------------------------------------
  /** The height (metres, as the mesh has it) at a point. */
  const metres = (x: number, z: number) => ctx.groundFull(x, z) / Y_PER_METER;
  /**
   * Moves a point along the slope onto the middle of its terrace (between
   * two walls), so trees and vines stand in rows along the contour.
   */
  const ontoTerrace = (x: number, z: number): [number, number, number] => {
    for (let it = 0; it < 2; it++) {
      const f = eco.sample(x, z);
      if (f.slope < 0.02) break;
      const h = metres(x, z);
      const target = (Math.floor(h / TERRACE_STEP) + 0.5) * TERRACE_STEP;
      // Uphill is (gx, gz) in world x, z (gz is per metre south, +z).
      const run = Math.max(-6, Math.min(6, (target - h) / f.slope)) * METER;
      x += (f.gx / f.slope) * run;
      z += (f.gz / f.slope) * run;
    }
    return [x, z, Math.floor(metres(x, z) / TERRACE_STEP)];
  };

  // The coming year's roads, from its fields being shown until the ecology has them (setTownsSteps).
  let roadsShown: ((x: number, z: number) => number) | null = null;
  const plantsOf = (p: Parcel): ModelInstance[] => {
    if (p.plants) return p.plants;
    const roadDistance = roadsShown ?? eco.roadDistance;
    const list: ModelInstance[] = [];
    const ca = Math.cos(p.angle);
    const sa = Math.sin(p.angle);
    const rnd = (a: number, b: number, k: number) => hash2(p.id * 977 + a, b, k);
    const put = (model: string, x: number, z: number, yaw: number, scale: number) => {
      if (!inside(x, z, p.poly) || edgeDistance(x, z, p.poly) < 2 * METER) return;
      // Nor among a staged scene's people (an olive's leaves hung before the lens at Siquem).
      if (ctx.onStage?.(x, z)) return;
      // Never on a road or in water.
      if (roadDistance(x, z) < 4 * METER || eco.sample(x, z).water > 0.3 || ctx.underWater(x, z)) return;
      list.push({ model, position: new THREE.Vector3(x, ctx.groundAt(x, z), z), yaw, scale });
    };
    const grid = (su: number, sv: number, each: (x: number, z: number, i: number, j: number) => void) => {
      const nu = Math.floor((p.hw * 2) / (su * METER));
      const nv = Math.floor((p.hd * 2) / (sv * METER));
      for (let i = 0; i <= nu; i++)
        for (let j = 0; j <= nv; j++) {
          const lu = (i - nu / 2) * su * METER;
          const lv = (j - nv / 2) * sv * METER;
          each(p.cx + lu * ca - lv * sa, p.cz + lu * sa + lv * ca, i, j);
        }
    };
    // Old groves and young ones: the age of the parcel sets the size.
    const age = 0.6 + p.seed * 0.5;
    if (p.kind === CROP.olive) {
      const taken = new Set<string>();
      // Olives stood far apart, 10 to 15 m (they need the room).
      grid(13, p.terraced ? 6 : 13, (x, z, i, j) => {
        if (rnd(i, j, 1) < 0.16) return; // a tree gone, or never planted
        let X = x + (rnd(i, j, 2) - 0.5) * 3.5 * METER;
        let Z = z + (rnd(i, j, 3) - 0.5) * 3.5 * METER;
        if (p.terraced) {
          const [tx, tz, level] = ontoTerrace(X, Z);
          const key = `${level}|${i}`;
          if (taken.has(key)) return;
          taken.add(key);
          X = tx;
          Z = tz;
        }
        put("olive-tree", X, Z, rnd(i, j, 4) * Math.PI * 2, age * (0.75 + rnd(i, j, 5) * 0.4));
      });
    } else if (p.kind === CROP.vine) {
      // Rows of vines (each model a stretch of about 4 m), 3 m apart.
      const taken = new Set<string>();
      grid(4.3, 4.2, (x, z, i, j) => {
        // Every other stretch of a row (the vines sprawl between).
        if ((i + j) % 2 || rnd(i, j, 1) < 0.08) return;
        let X = x;
        let Z = z;
        if (p.terraced) {
          const [tx, tz, level] = ontoTerrace(X, Z);
          const key = `${level}|${i}|${j % 2}`;
          if (taken.has(key)) return;
          taken.add(key);
          X = tx;
          Z = tz;
        }
        put("grapevine", X, Z, -p.angle + (rnd(i, j, 2) - 0.5) * 0.15, 0.85 + rnd(i, j, 3) * 0.3);
      });
      // A watchtower or booth for the keeper (Isaías 5:2).
      if (p.seed < 0.5) put("booth", p.cx, p.cz, p.angle, 1);
    } else if (p.kind === CROP.orchard) {
      grid(8, 8, (x, z, i, j) => {
        if (rnd(i, j, 1) < 0.12) return;
        put("date-palm", x + (rnd(i, j, 2) - 0.5) * 2 * METER, z + (rnd(i, j, 3) - 0.5) * 2 * METER, rnd(i, j, 4) * 6.28, 0.7 + rnd(i, j, 5) * 0.45);
      });
    } else if (p.kind === CROP.barley || p.kind === CROP.wheat || p.kind === CROP.fallow || p.kind === CROP.stubble) {
      // A lone tree left standing in the field (shade for the reapers), and
      // a booth for the watchman in some (Isaías 1:8).
      if (p.seed < 0.3) {
        const f = eco.sample(p.cx, p.cz);
        const x = p.cx + (p.seed - 0.15) * p.hw * 2;
        put(f.h < 300 ? "sycamore-fig" : "olive-tree", x, p.cz, p.seed * 40, f.h < 300 ? 0.6 + p.seed : 0.9 + p.seed);
      } else if (p.seed > 0.82) put("booth", p.cx, p.cz, p.angle, 1);
    }
    p.plants = list;
    return list;
  };

  // Round the people of a scene there is no field: its rows, painted on the
  // ground, went on under a well, an altar and whoever stood there, and the
  // tall crop ended in the clean line of a circle. It thins out from its full
  // height to nothing over CLEARED[1] metres, in an uneven line.
  const CLEARED = [5 * METER, 16 * METER];
  const clearingsBy = (p: Parcel) => (ctx.clearings ?? []).filter((c) => c.r > 0 && Math.hypot(c.at[0] - p.cx, c.at[1] - p.cz) < p.r + c.r + CLEARED[0] + CLEARED[1] * 1.3);
  /** How much of a field is left at a point, 0-1, by the clearings near it. */
  const leftBy = (spots: { at: [number, number]; r: number }[], x: number, z: number) => {
    let left = 1;
    for (const { at, r } of spots) {
      const [dx, dz] = [x - at[0], z - at[1]];
      const a = Math.atan2(dz, dx);
      const past = Math.hypot(dx, dz) - r - CLEARED[0] - (0.16 * Math.sin(a * 3 + at[0] * 90) + 0.1 * Math.sin(a * 7 + at[1] * 70)) * CLEARED[1];
      left = Math.min(left, smooth(0, CLEARED[1], past));
      if (!left) break;
    }
    return left;
  };

  // --- The mask ---------------------------------------------------------------------
  // The shader reads the front buffer while the next one is drawn.
  let front = new Uint8Array(MASK * MASK * 4);
  let spare: Uint8Array<ArrayBuffer> | null = null;
  const texture = new THREE.DataTexture(front, MASK, MASK, THREE.RGBAFormat);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.colorSpace = THREE.NoColorSpace;
  texture.flipY = false;
  fieldUniforms.fieldMap.value = texture;
  let frontBox: { x0: number; z0: number } | null = null;
  let frontVersion = -1;
  // The mask being drawn: where, and the parcels still to draw.
  let drawing: { x0: number; z0: number; queue: Parcel[]; version: number; mask: Uint8Array<ArrayBuffer> } | null = null;
  // A pan and a change of year can prepare separate masks at the same
  // time. Give each its own buffer until it is shown, then reuse the
  // previous front. A delayed upload may still own that previous front.
  const takeBuffer = () => {
    const buf = spare;
    spare = null;
    return buf && buf !== texture.image.data ? buf.fill(0) : new Uint8Array(MASK * MASK * 4);
  };

  const raster = (buf: Uint8Array, x0: number, z0: number, p: Parcel) => {
    let minX = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxZ = -Infinity;
    for (const q of p.poly) {
      minX = Math.min(minX, q[0]);
      minZ = Math.min(minZ, q[1]);
      maxX = Math.max(maxX, q[0]);
      maxZ = Math.max(maxZ, q[1]);
    }
    const i0 = Math.max(0, Math.floor((minX - x0) / TEXEL));
    const i1 = Math.min(MASK - 1, Math.ceil((maxX - x0) / TEXEL));
    const j0 = Math.max(0, Math.floor((minZ - z0) / TEXEL));
    const j1 = Math.min(MASK - 1, Math.ceil((maxZ - z0) / TEXEL));
    const r = p.kind * 16 + 8;
    const g = Math.round(p.seed * 255);
    let ang = p.angle % Math.PI;
    if (ang < 0) ang += Math.PI;
    const b = Math.min(127, Math.round((ang / Math.PI) * 128)) + (p.terraced ? 128 : 0);
    // The edge fades over ~6 m inside the outline.
    const fade = 9 * METER;
    // How far inside a convex outline (nearly every parcel's) is the least of
    // the distances to its sides' lines: a few products a texel.
    const sides = sidesOf(p.poly);
    const clear = clearingsBy(p);
    row: for (let j = j0; j <= j1; j++) {
      const z = z0 + (j + 0.5) * TEXEL;
      let left = i0;
      let right = i1;
      let fullLeft = i0;
      let fullRight = i1;
      // Clip the row against the sides, then against their insets. Only
      // the fading edge needs the exact distance to every side per pixel.
      if (sides) {
        for (let k = 0; k < sides.length; k += 3) {
          const nx = sides[k];
          const offset = sides[k + 2] - z * sides[k + 1];
          if (nx === 0) {
            if (offset >= 0) continue row;
            if (-offset < fade) fullRight = -1;
            continue;
          }
          const edge = (offset / nx - x0) / TEXEL - 0.5;
          const full = edge + fade / (nx * TEXEL);
          if (nx > 0) {
            left = Math.max(left, Math.floor(edge));
            fullLeft = Math.max(fullLeft, Math.ceil(full));
          } else {
            right = Math.min(right, Math.ceil(edge));
            fullRight = Math.min(fullRight, Math.floor(full));
          }
        }
      }
      for (let i = left; i <= right; i++) {
        const x = x0 + (i + 0.5) * TEXEL;
        let within = fade;
        if (sides) {
          if (i < fullLeft || i > fullRight) {
            for (let k = 0; k < sides.length && within > 0; k += 3) within = Math.min(within, x * sides[k] + z * sides[k + 1] - sides[k + 2]);
            if (within <= 0) continue;
          }
        } else if (inside(x, z, p.poly)) within = edgeDistance(x, z, p.poly);
        else continue;
        const a = Math.round(Math.min(1, within / fade) * (clear.length ? leftBy(clear, x, z) : 1) * 255);
        const o = (j * MASK + i) * 4;
        if (a <= buf[o + 3]) continue;
        buf[o] = r;
        buf[o + 1] = g;
        buf[o + 2] = b;
        buf[o + 3] = a;
      }
    }
  };

  /** Whether any of a parcel falls on the mask from this corner on. */
  const onMask = (p: Parcel, x0: number, z0: number) => p.cx + p.r > x0 && p.cx - p.r < x0 + SPAN && p.cz + p.r > z0 && p.cz - p.r < z0 + SPAN;

  let lastUpload = 0;
  let pendingUpload = false;
  const upload = () => {
    texture.image.data = front;
    texture.needsUpdate = true;
    pendingUpload = false;
    lastUpload = performance.now();
  };

  // --- Towns to lay out: nearest first, a little each frame -----------------------
  let focus = { x: 0, z: 0 };
  const queue: CountryTown[] = [];
  let active: { town: CountryTown; steps: Generator<void, Parcel[]>; grain: number } | null = null;
  // Finer ground under a town laid out: how fine it was when last looked at,
  // so that the fields wait until it has stopped coming.
  const finer = new Map<string, number>();
  let looked = 0;
  const again = () => {
    const now = performance.now();
    if (now - looked < 1500) return;
    looked = now;
    for (const t of [...towns, ...hamlets]) {
      const e = byTown.get(t.id);
      if (!e || active?.town.id === t.id || queue.includes(t) || Math.hypot(t.x - focus.x, t.z - focus.z) > NEAR) continue;
      const grain = grainOf(t);
      if (grain <= e.grain || t.razed || t.open === "camp") finer.delete(t.id);
      else if (finer.get(t.id) !== grain) finer.set(t.id, grain);
      else {
        finer.delete(t.id);
        // The ground's own round may still wait its turn (scene.ts regroundSteps).
        eco.refine();
        queue.push(t);
      }
    }
  };
  let lastSignature = "";
  /** Beyond this from where the camera looks, a town's fields wait until it comes. */
  const NEAR = 0.6;
  // The fields of towns about to take the place of those standing, laid out
  // and drawn on a mask of their own meanwhile: they come in the step that
  // shows the towns (showAhead). After them, a new year's town stood for
  // seconds on the fields of the one before, then on bare land.
  type Ahead = { near: CountryTown[]; list: CountryTown[]; year: number; laid: Map<string, { key: string; parcels: Parcel[]; grain: number }>; cells: Map<number, Parcel[]>; all: Parcel[]; mask: Uint8Array<ArrayBuffer>; x0: number; z0: number; roadDistance: (x: number, z: number) => number };
  let ahead: Ahead | null = null;
  /** The year's towns from here on: those gone let go, those without their fields yet in the queue. */
  const take = (list: CountryTown[], y: number) => {
    towns = list;
    year = y;
    const ids = new Set([...list, ...hamlets].map((t) => t.id));
    for (const id of [...byTown.keys()]) if (!ids.has(id)) byTown.delete(id);
    queue.splice(0, queue.length, ...queue.filter((t) => hamlets.includes(t)));
    // A town being laid out goes on (the towns are handed over again often).
    if (active && !hamlets.includes(active.town) && !list.some((t) => t.id === active!.town.id && t.key === active!.town.key)) active = null;
    for (const t of list) {
      const e = byTown.get(t.id);
      if (active?.town.id === t.id) continue;
      if (!e || e.key !== t.key) {
        byTown.delete(t.id);
        queue.push(t);
      }
    }
    townsVersion++;
    unsaid = true;
  };
  // The longest each part has taken in one go (ms), for ?depurar.
  const timing = { step: 0, index: 0, start: 0, raster: 0, upload: 0, frame: 0 };
  const timed = <T>(part: keyof typeof timing, work: () => T): T => {
    const t0 = performance.now();
    const out = work();
    timing[part] = Math.max(timing[part], performance.now() - t0);
    return out;
  };

  return {
    /** The towns standing (towns.ts), for the year shown, in steps; gives whether the parcels changed. */
    *setTownsSteps(list: CountryTown[], y: number): Generator<unknown, boolean, undefined> {
      roadsShown = null;
      const t0 = performance.now();
      // Handed over again unchanged (the towns rebuild often): nothing to do.
      const signature = list.map((t) => `${t.id}|${t.key}`).join(";");
      // (Unless the last run was cancelled half way: what follows it is still owed.)
      if (signature === lastSignature && !unsaid) return false;
      lastSignature = signature;
      take(list, y);
      eco.setSettlements(list.filter((t) => !t.razed).map((t) => ({ x: t.x, z: t.z, r: t.r, reach: t.open === "camp" ? 400 * METER : reachOf(t) })));
      // For the bench (towns.mjs --mode year): its own part, before the parcels are gathered.
      performance.measure?.("swap:farmland.setTowns", { start: t0 });
      yield "fields";
      yield* indexSteps();
      unsaid = false;
      return true;
    },
    /**
     * Lays out the fields these towns will have round `at`, and draws their
     * mask, for showAhead. `roadDistance`: to the ways there will be.
     */
    *aheadSteps(list: CountryTown[], y: number, at: { x: number; z: number }, roadDistance: (x: number, z: number) => number): Generator<unknown, void, undefined> {
      ahead = null;
      const laid: Ahead["laid"] = new Map();
      eco.refine();
      const away = (t: CountryTown) => Math.hypot(t.x - at.x, t.z - at.z);
      for (const t of list.filter((t) => away(t) <= NEAR && byTown.get(t.id)?.key !== t.key).sort((a, b) => away(a) - away(b))) {
        const grain = grainOf(t);
        laid.set(t.id, { key: t.key, parcels: yield* layOut(t, list, roadDistance), grain });
        yield t.id;
      }
      const parcels = [...list, ...hamlets].flatMap((t) => {
        const e = laid.get(t.id) ?? byTown.get(t.id);
        return e && (e.key === t.key || hamlets.includes(t)) ? e.parcels : [];
      });
      const got = (yield* gatherSteps(parcels, () => true))!;
      yield "gathered";
      const mask = takeBuffer();
      yield "mask";
      const x0 = Math.round((at.x - SPAN / 2) / TEXEL) * TEXEL;
      const z0 = Math.round((at.z - SPAN / 2) / TEXEL) * TEXEL;
      let since = performance.now();
      for (const p of parcels) {
        if (!onMask(p, x0, z0)) continue;
        if (performance.now() - since > 1) {
          yield "mask";
          since = performance.now();
        }
        raster(mask, x0, z0, p);
      }
      ahead = { near: list.filter((t) => laid.has(t.id) || away(t) <= 0.35), list, year: y, laid, cells: got.cells, all: got.list, mask, x0, z0, roadDistance };
    },
    /**
     * The towns laid out ahead are on screen in this frame: their fields too.
     * False if others were laid out. (Farther ones may have come in since:
     * setTownsSteps, right after, is given them all.)
     */
    showAhead(shown: { id: string; key: string }[]) {
      const a = ahead;
      ahead = null;
      if (!a) return false;
      const keys = new Map(shown.map((t) => [t.id, t.key] as const));
      if (a.near.some((t) => keys.get(t.id) !== t.key)) return false;
      for (const [id, e] of a.laid) byTown.set(id, e);
      take(a.list, a.year);
      roadsShown = a.roadDistance;
      // (One being gathered is of the towns before.)
      gathering++;
      grid = a.cells;
      all = a.all;
      version++;
      drawing = null;
      spare = front;
      front = a.mask;
      frontBox = { x0: a.x0, z0: a.z0 };
      frontVersion = version;
      fieldUniforms.fieldBox.value.set(a.x0, a.z0, a.x0 + SPAN, a.z0 + SPAN);
      upload();
      return true;
    },
    /**
     * The hamlets round the view (countryside.ts): their fields are laid out
     * as a town's are. One whose key changed (another road, other towns round
     * it) keeps its fields until the new ones are there.
     */
    setHamlets(list: CountryTown[]) {
      const had = hamlets;
      hamlets = list;
      const ids = new Set(list.map((t) => t.id));
      for (const t of had) if (!ids.has(t.id)) byTown.delete(t.id);
      queue.splice(0, queue.length, ...queue.filter((t) => t.open !== "hamlet"));
      if (active?.town.open === "hamlet") active = null;
      for (const t of list) if (byTown.get(t.id)?.key !== t.key) queue.push(t);
      hamletsDone = true;
    },
    /**
     * Each frame: lays out towns near the camera and draws the mask, within
     * a few milliseconds. True when the parcels changed (plants to show).
     */
    update(target: THREE.Vector3, on: boolean, budget = 3) {
      fieldUniforms.fieldOn.value = on ? 1 : 0;
      if (!on) return false;
      focus = { x: target.x, z: target.z };
      const start = performance.now();
      let changed = false;
      again();
      if (queue.length || active) {
        while (performance.now() - start < budget) {
          if (!active) {
            // Far towns spend most of the game in this queue. Only find
            // the nearest town in range when a new layout can start.
            let nearest = -1;
            let best = NEAR;
            for (let i = 0; i < queue.length; i++) {
              const dx = queue[i].x - focus.x;
              const dz = queue[i].z - focus.z;
              if (Math.abs(dx) > best || Math.abs(dz) > best) continue;
              const d = Math.hypot(dx, dz);
              if (d < best || (nearest < 0 && d === best)) {
                nearest = i;
                best = d;
              }
            }
            if (nearest < 0) break;
            const [town] = queue.splice(nearest, 1);
            // The land's tiles worked out before finer ground came are let go
            // first. The ground's own round does that too (scene.ts
            // regroundSteps), but it waits its turn behind the towns' work: a
            // town handed over meanwhile was laid out on the coarse slopes,
            // and with its ground already at its finest nothing laid it out
            // again (`again` looks only for finer ground). Jericó, the first
            // town of a page, kept 45 terraced fields of its 146.
            eco.refine();
            active = { town, steps: layOut(town), grain: grainOf(town) };
          }
          const { steps } = active;
          const step = timed("step", () => steps.next());
          if (step.done) {
            byTown.set(active.town.id, { key: active.town.key, parcels: step.value, grain: active.grain });
            // The hamlets' fields come in together: each change plants the country round the view again.
            if (active.town.open === "hamlet") hamletsDone = true;
            else {
              changed = true;
              townsVersion++;
            }
            active = null;
          }
        }
      }
      if (hamletsDone && !changed && active?.town.open !== "hamlet" && !queue.some((t) => t.open === "hamlet" && Math.hypot(t.x - focus.x, t.z - focus.z) <= NEAR)) changed = true;
      if (changed) {
        hamletsDone = false;
        timed("index", index);
      }
      // The mask: drawn again round the camera when it has gone a fair way,
      // or when parcels came or went.
      const want = !frontBox || Math.abs(target.x - (frontBox.x0 + SPAN / 2)) > SPAN * 0.2 || Math.abs(target.z - (frontBox.z0 + SPAN / 2)) > SPAN * 0.2;
      // Parcels came or went (a town laid out, or gone in another year).
      if (!drawing && (want || (frontBox && frontVersion !== version))) {
        const x0 = want || !frontBox ? Math.round((target.x - SPAN / 2) / TEXEL) * TEXEL : frontBox.x0;
        const z0 = want || !frontBox ? Math.round((target.z - SPAN / 2) / TEXEL) * TEXEL : frontBox.z0;
        const mask = timed("start", takeBuffer);
        drawing = { x0, z0, queue: all.filter((p) => onMask(p, x0, z0)), version, mask };
      }
      if (drawing) {
        const back = drawing.mask;
        if (drawing.version !== version) {
          back.fill(0);
          drawing = { ...drawing, queue: all.filter((p) => onMask(p, drawing!.x0, drawing!.z0)), version };
        }
        while (drawing.queue.length && performance.now() - start < budget + 2) {
          const { x0, z0, queue: left } = drawing;
          timed("raster", () => raster(back, x0, z0, left.pop()!));
        }
        if (!drawing.queue.length) {
          spare = front;
          front = back;
          frontBox = { x0: drawing.x0, z0: drawing.z0 };
          frontVersion = drawing.version;
          fieldUniforms.fieldBox.value.set(frontBox.x0, frontBox.z0, frontBox.x0 + SPAN, frontBox.z0 + SPAN);
          drawing = null;
          pendingUpload = true;
        }
      }
      if (pendingUpload && performance.now() - lastUpload > 400) timed("upload", upload);
      timing.frame = Math.max(timing.frame, performance.now() - start);
      return changed;
    },
    /**
     * The terraces' stone walls within `range` of a point, as one geometry in
     * world units (fieldstone, for masonry.ts): each wall follows its
     * contour, found by walking along the slope to its height, a dry-stone
     * face of ~1 m on the downhill side and a narrow top.
     */
    *terraceWallsSteps(x: number, z: number, range: number): Generator<unknown, THREE.BufferGeometry | null, undefined> {
      const pos: number[] = [];
      const col: number[] = [];
      const c = new THREE.Color();
      for (const p of all) {
        if (!p.terraced || Math.hypot(p.cx - x, p.cz - z) - p.r > range) continue;
        yield;
        const clear = clearingsBy(p);
        const hs = [...p.poly, [p.cx, p.cz] as [number, number]].map(([px, pz]) => metres(px, pz));
        const lo = Math.ceil(Math.min(...hs) / TERRACE_STEP);
        const hi = Math.floor(Math.max(...hs) / TERRACE_STEP);
        const ca = Math.cos(p.angle);
        const sa = Math.sin(p.angle);
        const stations = Math.floor((p.hw * 2) / (3 * METER));
        for (let L = lo; L <= hi; L++) {
          const target = L * TERRACE_STEP;
          let prev: [number, number, number, number, number] | null = null;
          for (let k = 0; k <= stations; k++) {
            const lu = -p.hw + k * 3 * METER;
            let px = p.cx + lu * ca;
            let pz = p.cz + lu * sa;
            let f = eco.sample(px, pz);
            for (let it = 0; it < 4 && f.slope > 0.02; it++) {
              const run = Math.max(-40, Math.min(40, (target - metres(px, pz)) / f.slope)) * METER;
              px += (f.gx / f.slope) * run;
              pz += (f.gz / f.slope) * run;
              f = eco.sample(px, pz);
            }
            const ok = f.slope > 0.02 && Math.abs(metres(px, pz) - target) < 0.35 && inside(px, pz, p.poly) && edgeDistance(px, pz, p.poly) > 2 * METER && !(clear.length && leftBy(clear, px, pz) < 0.5);
            if (!ok) {
              prev = null;
              continue;
            }
            // Uphill, to lay the wall's top.
            const ux = (f.gx / f.slope) * 0.5 * METER;
            const uz = (f.gz / f.slope) * 0.5 * METER;
            const cur: [number, number, number, number, number] = [px, pz, ctx.groundAt(px, pz), ux, uz];
            if (prev && Math.hypot(px - prev[0], pz - prev[1]) < 6 * METER) {
              const [ax, az, ay, aux, auz] = prev;
              const [bx, bz, by] = cur;
              const k0 = 0.4 * METER;
              const k1 = 0.75 * METER;
              // The face, then the top.
              pos.push(ax, ay - k0, az, bx, by - k0, bz, bx, by + k1, bz, ax, ay - k0, az, bx, by + k1, bz, ax, ay + k1, az);
              pos.push(ax, ay + k1, az, bx, by + k1, bz, bx + aux, by + k1, bz + auz, ax, ay + k1, az, bx + aux, by + k1, bz + auz, ax + aux, ay + k1, az + auz);
              c.set("#ab9c80").multiplyScalar(0.85 + hash2(p.id, L * 97 + k, 5) * 0.3);
              for (let v = 0; v < 12; v++) col.push(c.r, c.g, c.b);
            }
            prev = cur;
          }
        }
      }
      if (!pos.length) return null;
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      // Colours as buildings.ts's Builder writes them (masonry.ts picks fieldstone).
      g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
      g.computeVertexNormals();
      return g;
    },
    /** Still laying out towns near the camera or drawing the mask: keep the frames coming. */
    busy: () => !!drawing || pendingUpload || !!active || queue.some((t) => Math.hypot(t.x - focus.x, t.z - focus.z) <= NEAR),
    /** The relief changed: the terraces' heights in the shader follow it. */
    setRelief(relief: number) {
      fieldUniforms.fieldMeters.value = 1 / (Y_PER_METER * relief);
    },
    parcelAt,
    /** Grows as the painted mask catches up with version() (for the bench). */
    maskVersion: () => frontVersion,
    /**
     * What the mask says at a point: the crop and how fully it covers (0-1,
     * read bilinearly, so edges are soft), for the crops up close and the grass.
     */
    cropAt(x: number, z: number): { kind: number; cover: number; seed: number } {
      if (!frontBox || !fieldUniforms.fieldOn.value) return { kind: 0, cover: 0, seed: 0 };
      const fx = (x - frontBox.x0) / TEXEL - 0.5;
      const fz = (z - frontBox.z0) / TEXEL - 0.5;
      const i = Math.floor(fx);
      const j = Math.floor(fz);
      if (i < 0 || j < 0 || i >= MASK - 1 || j >= MASK - 1) return { kind: 0, cover: 0, seed: 0 };
      const u = fx - i;
      const v = fz - j;
      const o = (j * MASK + i) * 4;
      const a = (k: number) => front[k + 3] / 255;
      const cover = (a(o) * (1 - u) + a(o + 4) * u) * (1 - v) + (a(o + MASK * 4) * (1 - u) + a(o + MASK * 4 + 4) * u) * v;
      // The kind of the nearest texel that has one.
      let best = -1;
      let bestA = 0;
      for (const k of [o, o + 4, o + MASK * 4, o + MASK * 4 + 4])
        if (front[k + 3] > bestA) {
          bestA = front[k + 3];
          best = k;
        }
      if (best < 0) return { kind: 0, cover: 0, seed: 0 };
      return { kind: front[best] >> 4, cover, seed: front[best + 1] / 255 };
    },
    /**
     * The parcels' trees, vines and booths within `range` of a point; beyond
     * half of it only some of the trees (cards there, over the ground's own
     * painted crowns).
     */
    plantsNear(x: number, z: number, range: number, vineRange: number) {
      const out: ModelInstance[] = [];
      // Nearest parcels first; past a budget of copies, only some of each
      // parcel's trees (models.ts draws every copy it is given).
      const near: { p: Parcel; d: number }[] = [];
      for (const p of all) {
        if (!p.plants || Math.abs(p.cx - x) - p.r > range || Math.abs(p.cz - z) - p.r > range) continue;
        const d = Math.hypot(p.cx - x, p.cz - z) - p.r;
        if (d <= range && (p.kind !== CROP.vine || d <= vineRange)) near.push({ p, d });
      }
      near.sort((a, b) => a.d - b.d);
      for (const { p, d } of near) {
        const keep = out.length < 2500 && d < range * 0.5 ? 1 : out.length < 5000 ? 0.3 : 0.12;
        const list = plantsOf(p);
        for (let i = 0; i < list.length; i++) if ((keep === 1 || hash2(p.id, i, 99) < keep) && !(ctx.wayDistance(list[i].position.x, list[i].position.z) < 2.5 * METER)) out.push(list[i]);
      }
      return out;
    },

    /**
     * Plants the parcels plantsNear would show that have none yet, the
     * nearest first, for `ms`; true once all have. (A year's fields come all
     * at once: planted in that frame, they held it 220 ms on a slow phone.)
     */
    plantSome(x: number, z: number, range: number, vineRange: number, ms: number) {
      // Only sort parcels in planting range. The comparison used to
      // measure the same distance again for every pair of neighbours.
      const bare: { p: Parcel; d: number }[] = [];
      for (const p of all) {
        if (p.plants) continue;
        const limit = p.kind === CROP.vine ? vineRange : range;
        if (Math.abs(p.cx - x) - p.r > limit || Math.abs(p.cz - z) - p.r > limit) continue;
        const d = Math.hypot(p.cx - x, p.cz - z) - p.r;
        if (d <= limit) bare.push({ p, d });
      }
      if (!bare.length) return true;
      bare.sort((a, b) => a.d - b.d);
      const until = performance.now() + ms;
      let n = 0;
      while (n < bare.length && performance.now() < until) plantsOf(bare[n++].p);
      return n === bare.length;
    },

    /** The ground changed: stand the plants on it again. */
    reground() {
      const steps = this.regroundSteps();
      while (!steps.next().done);
    },
    /** As reground, a few hundred plants a step (frameWork.ts). */
    *regroundSteps(): Generator<unknown, void, undefined> {
      let n = 0;
      // A field laid out before the finer ground came, and in its water now, goes at once
      // (its town is laid out again once that ground has stopped coming: again()).
      const drowned = new Set<Parcel>();
      for (const p of all) {
        if (ctx.underWater(p.cx, p.cz) || p.poly.some(([x, z]) => ctx.underWater(x, z))) drowned.add(p);
        if (++n % 100 === 0) yield;
      }
      if (drowned.size) {
        for (const e of byTown.values()) if (e.parcels.some((p) => drowned.has(p))) e.parcels = e.parcels.filter((p) => !drowned.has(p));
        index();
        yield;
      }
      for (const p of all)
        if (p.plants)
          for (const m of p.plants) {
            m.position.y = ctx.groundAt(m.position.x, m.position.z);
            if (++n % 400 === 0) yield;
          }
    },
    /** Every parcel of the year (for the workers and animals: countryside.ts). */
    parcels: () => all,
    /** The towns of the year as handed over (their outline and the spots they keep: countryside.ts). */
    towns: () => towns,
    /** How far a town's fields and pasture reach beyond it (the hamlets keep out of them). */
    reachOf,
    version: () => version,
    /** As version(), but not for the hamlets' fields that come and go with the view. */
    townsVersion: () => townsVersion,
    timing: () => ({ ...timing }),
    resetTiming() {
      for (const k of Object.keys(timing) as (keyof typeof timing)[]) timing[k] = 0;
    },
    year: () => year,
    dispose() {
      texture.dispose();
      fieldUniforms.fieldMap.value = empty;
    },
  };
}

export type Farmland = ReturnType<typeof createFarmland>;
