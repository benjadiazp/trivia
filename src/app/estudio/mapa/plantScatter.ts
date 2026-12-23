// Where the wild plants stand (vegetation.ts), as pure functions of the
// ecology's fields: the jittered lattice of candidates of a 500 m tile, and
// the far woods' coarser one of a 2 km tile. No three.js and no scene, so the
// planting worker (plants.worker.ts) runs the same code on the same fields
// and hands back the same candidates (plans/performance-assessment.md #28).
import { METER } from "./units";
import { ECO_TILE, fbm2, hash2, smooth, type Fields } from "./ecology";

export const CELL = 17 * METER;
export const FAR_TILE = 0.2;
export const FAR_CELL = 45 * METER;
export const FAR_KINDS = new Set(["cedar", "sycamore-fig", "terebinth", "oak", "juniper", "poplar", "olive-tree", "tamarisk", "date-palm", "acacia"]);
// Kinds drawn by several variants made in code (trees.ts; buildings.ts names
// them `<kind>-<n>`): each candidate takes one by its own hash. Only the ids
// here, so the planting worker doesn't load the trees' code.
const VARIANTS: Record<string, number> = { terebinth: 3, oak: 3, juniper: 2, poplar: 2, reeds: 1 };
const variantOf = (model: string, r: number) => (VARIANTS[model] ? `${model}-${Math.floor(r * VARIANTS[model])}` : model);

/** A place a plant may stand, always the same; shown or not by the year (vegetation.ts). */
export type Candidate = { x: number; z: number; model: string; yaw: number; scale: number; tilt: [number, number]; p: number; density: number };

const oasisAt = (lat: number, lon: number) => {
  let o = 0;
  // Jericó's spring and En-guedí. (Elim's seventy palms are counted: campOasis.ts.)
  for (const [la, lo, km] of [
    [31.871, 35.444, 4],
    [31.461, 35.392, 1.5],
  ])
    o = Math.max(o, 1 - smooth(km * 0.4, km, Math.hypot((lat - la) * 111, (lon - lo) * 95)));
  return o;
};

/**
 * Galilea's wooded hills (0-1), soft at the edges. They were full of trees,
 * oaks among them (Perspicacia, «Galilea»), and today's photo is brown there
 * (moisture ~0.3 round Nazaret) with a few forests planted on the tops: what
 * grows and the ground under it (sceneLand.ts, webgpu/ground.ts) take this.
 */
export const GALILEE_HILLS = { lat: [32.52, 32.64, 33.05, 33.25], lon: [35.08, 35.18, 35.46, 35.54] } as const;
export const galileeHills = (lat: number, lon: number) => {
  const { lat: a, lon: o } = GALILEE_HILLS;
  return smooth(a[0], a[1], lat) * (1 - smooth(a[2], a[3], lat)) * smooth(o[0], o[1], lon) * (1 - smooth(o[2], o[3], lon));
};
/** How moist they are at least. */
export const HILLS_MOIST = 0.46;

/** What grows wild at a point: each kind's weight, and how thickly trees stand (0-1). */
function wildAt(f: Fields, x: number, z: number) {
  const { lat, lon, h } = f;
  // The rivers' water comes in softly over ~250 m, and the water drawn
  // begins at 0.93 of it (ecology.ts riverShare). Everything stopped at 0.35,
  // so the banks were bare. Now what drinks there goes down to the edge, reeds in the last
  // stretch; the rest still stops at 0.35.
  if (f.water > 0.97) return null;
  const dry = f.water > 0.35 ? 0 : 1;
  // Soft regions, no edges.
  const lebanon = smooth(33.1, 33.4, lat) * (1 - smooth(34.6, 34.9, lat)) * smooth(35.5, 35.7, lon) * (1 - smooth(36.6, 36.8, lon));
  const levant = smooth(30.9, 31.3, lat) * (1 - smooth(36.5, 37, lat)) * smooth(34.15, 34.4, lon) * (1 - smooth(37, 37.5, lon));
  const egypt = (1 - smooth(31.55, 31.7, lat)) * smooth(24, 24.5, lat) * smooth(29.3, 29.7, lon) * (1 - smooth(32.4, 32.7, lon));
  const southDesert = (1 - smooth(31.2, 31.7, lat)) * smooth(32.5, 32.9, lon) * (1 - smooth(36, 36.5, lon));
  const arid = 1 - smooth(0.25, 0.55, f.moist);
  const valley = Math.max(0, f.valley);
  const jordan = f.rift ? smooth(0.35, 0.8, f.wet) * (1 - smooth(32.75, 32.9, lat)) : 0;
  // Fresh water: nothing drinks from the Mar Muerto's shore.
  const fresh = jordan * smooth(31.76, 31.82, lat);
  // The Mar de Galilea's shore, the Huleh's marsh above it, and the banks of
  // the Éufrates and the Tigris.
  const galilee = f.rift ? smooth(32.62, 32.7, lat) * (1 - smooth(32.92, 33, lat)) : 0;
  const huleh = smooth(33.0, 33.1, lat) * (1 - smooth(33.2, 33.3, lat)) * levant;
  const rivers = smooth(38, 38.5, lon) * (1 - smooth(47.8, 48.2, lon)) * smooth(30.3, 30.8, lat) * (1 - smooth(36.8, 37.3, lat));
  const bank = smooth(0.6, 0.75, f.water) * (1 - smooth(0.93, 0.97, f.water));
  const shore = 1 - smooth(0.7, 0.82, f.water);
  const oasis = oasisAt(lat, lon);
  const hills = galileeHills(lat, lon);
  const wooded = Math.max(f.moist, HILLS_MOIST * hills);
  const big = levant * smooth(0.28, 0.6, wooded) * smooth(150, 450, h) * (1 - smooth(1500, 1800, h)) * (0.6 + 0.6 * smooth(32.3, 32.8, lat)) * (1 - jordan);
  const w = {
    cedar: lebanon * smooth(1150, 1500, h),
    juniper: lebanon * smooth(800, 1100, h) * (1 - smooth(1500, 1800, h)) * 0.6,
    // The big trees of the hills, half oaks and half terebinths.
    oak: big * 0.5,
    terebinth: big * 0.5,
    olive: levant * smooth(0.25, 0.5, f.moist) * smooth(80, 250, h) * (1 - smooth(900, 1200, h)) * 0.7,
    sycamore: (levant + egypt) * (1 - smooth(200, 400, h)) * smooth(0.3, 0.55, f.moist) * 0.5 * (1 - jordan),
    tamarisk: jordan * 0.9 + southDesert * smooth(0.05, 0.3, valley) * 0.5 + levant * smooth(0.5, 0.9, f.sand) * smooth(0.4, 0.8, f.wet) * 0.6,
    // Along the Jordán with the tamarisks, and on the Éufrates (Salmo 137:1, 2;
    // Perspicacia, «Álamos»).
    poplar: Math.max(fresh, rivers) * smooth(0.7, 0.95, f.wet) * 0.5,
    palm: Math.max(oasis, egypt * smooth(0.45, 0.85, f.wet), jordan * 0.35 * (1 - smooth(32.1, 32.4, lat))),
    // Papyrus on the Nile and in the Huleh, reeds with it there and alone on
    // the other banks (Perspicacia, «Caña»: Egypt, Palestine, Syria).
    papyrus: Math.max(egypt * 0.5, huleh * 0.6) * bank,
    reeds: Math.max(egypt * 0.5, huleh * 0.4, fresh, galilee, rivers) * bank,
    acacia: southDesert * arid * smooth(0.02, 0.2, valley) * (0.4 + 0.6 * (1 - smooth(0.4, 0.8, f.sand))),
    shrub: (1 - arid * 0.75) * (0.25 + 0.4 * f.moist) * 0.45 * (1 - lebanon * smooth(1200, 1500, h) * 0.5),
  };
  // How thickly trees stand: woods where it is moist, groves and clearings
  // by a slow noise, open land in between.
  const grove = smooth(0.38, 0.72, fbm2(x, z, 260 * METER, 3));
  for (const k of ["cedar", "juniper", "oak", "terebinth", "olive", "sycamore", "acacia", "shrub"] as const) w[k] *= dry;
  for (const k of ["tamarisk", "poplar", "palm"] as const) w[k] *= shore;
  const wood = Math.max(jordan * 0.8 * shore, w.cedar * 0.6, w.juniper * 0.4, (w.oak + w.terebinth) * 0.55, w.olive * 0.22, w.sycamore * 0.12, w.tamarisk * 0.45, w.poplar * 0.5, w.palm * 0.6, (w.papyrus + w.reeds) * 0.9, w.acacia * 0.35, w.shrub * 0.18);
  const density = wood * (0.2 + 1.3 * grove) * (1 - smooth(0.55, 0.9, f.slope) * 0.6);
  return { w, density, hills };
}

const KINDS: [keyof NonNullable<ReturnType<typeof wildAt>>["w"], string, number, number][] = [
  // weight's name, model, smallest and largest scale
  ["cedar", "cedar", 0.55, 1.05],
  ["juniper", "juniper", 0.55, 1.2],
  ["oak", "oak", 0.6, 1.15],
  ["terebinth", "terebinth", 0.65, 1.1],
  ["olive", "olive-tree", 0.6, 1.0],
  ["sycamore", "sycamore-fig", 0.7, 1.1],
  ["tamarisk", "tamarisk", 0.7, 1.4],
  ["poplar", "poplar", 0.45, 0.95],
  ["palm", "date-palm", 0.7, 1.15],
  ["papyrus", "papyrus", 0.5, 0.9],
  ["reeds", "reeds", 0.65, 1.15],
  ["acacia", "acacia", 0.45, 0.9],
  ["shrub", "shrub", 0.7, 1.4],
];

/** The lattice of a 500 m tile: its cells' range (scatter's loops). */
function lattice(tx: number, tz: number) {
  const n = Math.round(ECO_TILE / CELL);
  return { n, i0: Math.round((tx * ECO_TILE) / CELL), j0: Math.round((tz * ECO_TILE) / CELL) };
}

/** The 500 m tiles (ecology's) a tile's candidates read the fields of: its own and, at its edges, a neighbour's. */
export function tilesRead(tx: number, tz: number): [number, number][] {
  const { n, i0, j0 } = lattice(tx, tz);
  const seen = new Set<number>();
  const out: [number, number][] = [];
  for (let i = i0; i < i0 + n; i++)
    for (let j = j0; j < j0 + n; j++) {
      const x = (i + 0.1 + 0.8 * hash2(i, j, 1)) * CELL;
      const z = (j + 0.1 + 0.8 * hash2(i, j, 2)) * CELL;
      const ax = Math.floor(x / ECO_TILE);
      const az = Math.floor(z / ECO_TILE);
      const k = (ax - tx + 1) * 3 + (az - tz + 1);
      if (seen.has(k)) continue;
      seen.add(k);
      out.push([ax, az]);
    }
  return out;
}

/** All candidates in a 500 m tile (always the same), from the fields at each one. */
export function scatterTile(tx: number, tz: number, sample: (x: number, z: number, into: Fields) => Fields, f: Fields): Candidate[] {
  const out: Candidate[] = [];
  const { n, i0, j0 } = lattice(tx, tz);
  for (let i = i0; i < i0 + n; i++)
    for (let j = j0; j < j0 + n; j++) {
      const x = (i + 0.1 + 0.8 * hash2(i, j, 1)) * CELL;
      const z = (j + 0.1 + 0.8 * hash2(i, j, 2)) * CELL;
      const p = hash2(i, j, 3);
      sample(x, z, f);
      const wild = wildAt(f, x, z);
      if (!wild || p > wild.density) continue;
      // Which kind, by the weights here.
      let total = 0;
      for (const [k] of KINDS) total += wild.w[k];
      if (total <= 0) continue;
      let r = hash2(i, j, 4) * total;
      let pick = KINDS[KINDS.length - 1];
      for (const kind of KINDS) {
        r -= wild.w[kind[0]];
        if (r <= 0) {
          pick = kind;
          break;
        }
      }
      // Bigger where it is moist; leaning a little with the slope.
      const s = pick[2] + (pick[3] - pick[2]) * (0.5 * hash2(i, j, 5) + 0.5 * f.moist);
      const lean = Math.min(0.1, f.slope * 0.25);
      const tilt: [number, number] = [(-f.gz / (f.slope + 1e-6)) * lean, (f.gx / (f.slope + 1e-6)) * lean];
      out.push({ x, z, model: variantOf(pick[1], hash2(i, j, 11)), yaw: hash2(i, j, 6) * Math.PI * 2, scale: s, tilt, p, density: wild.density });
      // Reeds stand in beds, not one clump every 17 m: a few more by each.
      if (pick[0] === "reeds")
        for (let k = 0; k < 2; k++) {
          const a = (hash2(i, j, 30 + k) + k) * Math.PI;
          const d = (3 + hash2(i, j, 40 + k) * 3) * METER;
          out.push({ x: x + Math.cos(a) * d, z: z + Math.sin(a) * d, model: variantOf("reeds", hash2(i, j, 50 + k)), yaw: a * 5, scale: s * (0.7 + hash2(i, j, 60 + k) * 0.4), tilt, p: p * (1 + k * 0.05), density: wild.density });
        }
      // Shrubs round the trees of the woods: the understory, thicker in Galilea's hills.
      if (pick[0] !== "shrub" && pick[0] !== "papyrus" && pick[0] !== "reeds" && pick[0] !== "palm" && hash2(i, j, 7) < 0.35 + 0.45 * wild.hills) {
        const a = hash2(i, j, 8) * Math.PI * 2;
        const d = (3 + hash2(i, j, 9) * 3) * METER * s;
        out.push({ x: x + Math.cos(a) * d, z: z + Math.sin(a) * d, model: "shrub", yaw: a * 3, scale: 0.7 + hash2(i, j, 10) * 0.6, tilt, p: p * 1.1, density: wild.density });
      }
    }
  return out;
}

/** The far woods' lattice points of a 2 km tile, in scatterFar's order (their heights are read on the main thread). */
export function farPoints(tx: number, tz: number) {
  const n = Math.round(FAR_TILE / FAR_CELL);
  const i0 = Math.round((tx * FAR_TILE) / FAR_CELL);
  const j0 = Math.round((tz * FAR_TILE) / FAR_CELL);
  const xs = new Float64Array(n * n);
  const zs = new Float64Array(n * n);
  let q = 0;
  for (let i = i0; i < i0 + n; i++)
    for (let j = j0; j < j0 + n; j++, q++) {
      xs[q] = (i + 0.1 + 0.8 * hash2(i, j, 21)) * FAR_CELL;
      zs[q] = (j + 0.1 + 0.8 * hash2(i, j, 22)) * FAR_CELL;
    }
  return { xs, zs };
}

/** The far trees of a 2 km tile (always the same): the coarse fields at each point (`coarse(q, x, z, into)`, q its index in farPoints), trees only. */
export function scatterFarTile(tx: number, tz: number, coarse: (q: number, x: number, z: number, into: Fields) => Fields, ff: Fields): Candidate[] {
  const out: Candidate[] = [];
  const n = Math.round(FAR_TILE / FAR_CELL);
  const i0 = Math.round((tx * FAR_TILE) / FAR_CELL);
  const j0 = Math.round((tz * FAR_TILE) / FAR_CELL);
  let q = 0;
  for (let i = i0; i < i0 + n; i++)
    for (let j = j0; j < j0 + n; j++, q++) {
      const x = (i + 0.1 + 0.8 * hash2(i, j, 21)) * FAR_CELL;
      const z = (j + 0.1 + 0.8 * hash2(i, j, 22)) * FAR_CELL;
      const p = hash2(i, j, 23);
      coarse(q, x, z, ff);
      const wild = wildAt(ff, x, z);
      if (!wild || p > wild.density) continue;
      let total = 0;
      for (const [k, model] of KINDS) if (FAR_KINDS.has(model)) total += wild.w[k];
      if (total <= 0) continue;
      let r = hash2(i, j, 24) * total;
      let pick: (typeof KINDS)[number] | null = null;
      for (const kind of KINDS) {
        if (!FAR_KINDS.has(kind[1])) continue;
        r -= wild.w[kind[0]];
        if (r <= 0) {
          pick = kind;
          break;
        }
      }
      if (!pick) continue;
      const s = (pick[2] + (pick[3] - pick[2]) * (0.5 * hash2(i, j, 25) + 0.5 * ff.moist)) * 1.6;
      out.push({ x, z, model: variantOf(pick[1], hash2(i, j, 27)), yaw: hash2(i, j, 26) * Math.PI * 2, scale: s, tilt: [0, 0], p, density: wild.density });
    }
  return out;
}

// Candidates handed over as numbers: x, z, model, yaw, scale, tilt x, tilt z, p, density.
const MODELS = [...new Set(KINDS.flatMap(([, m]) => (VARIANTS[m] ? Array.from({ length: VARIANTS[m] }, (_, v) => `${m}-${v}`) : [m])))];
const MODEL_INDEX = new Map(MODELS.map((m, i) => [m, i]));
const STRIDE = 9;

export function packCandidates(list: Candidate[]): Float64Array {
  const a = new Float64Array(list.length * STRIDE);
  list.forEach((c, k) => {
    const o = k * STRIDE;
    a[o] = c.x;
    a[o + 1] = c.z;
    a[o + 2] = MODEL_INDEX.get(c.model)!;
    a[o + 3] = c.yaw;
    a[o + 4] = c.scale;
    a[o + 5] = c.tilt[0];
    a[o + 6] = c.tilt[1];
    a[o + 7] = c.p;
    a[o + 8] = c.density;
  });
  return a;
}

export function unpackCandidates(a: Float64Array): Candidate[] {
  const out: Candidate[] = [];
  for (let o = 0; o < a.length; o += STRIDE) out.push({ x: a[o], z: a[o + 1], model: MODELS[a[o + 2]], yaw: a[o + 3], scale: a[o + 4], tilt: [a[o + 5], a[o + 6]], p: a[o + 7], density: a[o + 8] });
  return out;
}

/** A hash of a list of candidates (for checking the worker against the main thread). */
export function candidatesHash(list: Candidate[], h = 0) {
  const a = packCandidates(list);
  const u = new Uint32Array(a.buffer);
  for (let i = 0; i < u.length; i++) h = (Math.imul(h ^ u[i], 2654435761) + 0x9e3779b9) >>> 0;
  return h;
}
