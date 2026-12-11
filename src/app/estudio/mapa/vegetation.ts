// Trees and plants near the camera, scattered as they grow, from the
// ecology's fields (ecology.ts) rather than in blocks:
//
// - Cedars high on the Lebanon (Perspicacia, «Cedro»), with smaller
//   conifers below them (junipers, «Enebro»).
// - The "big trees" of the hills, oaks and terebinths (Perspicacia, «Árbol
//   grande»: abundant in Basán, Galilea, Galaad and the Lebanon), thickest
//   where it is moist: north slopes, hollows, Carmel and Galilea.
// - Wild olives on the hill slopes («Olivo»), sycamore figs in the low
//   plains (1 Reyes 10:27, Lucas 19:4).
// - The thicket of the Jordán ("los matorrales orgullosos a lo largo del
//   Jordán", Jeremías 12:5; 49:19): tamarisks, poplars and reeds by the
//   river in the rift («Jordán», «Tamarisco», «Álamos»).
// - Date palms at the oases (Jericó, "la ciudad de las palmeras",
//   Deuteronomio 34:3; En-guedí; Elim) and along the Nile («Palmera»).
// - Acacias in the wadis of the deserts (Sinaí, Négueb, Arabá, the Dead
//   Sea; not in the north: «Acacia»), tamarisks in the Négueb (Génesis 21:33).
// - Papyrus on the Nile's banks and in marshes; shrubs on dry hills.
// - Nearly nothing on bare desert.
//
// Placement: a jittered lattice that covers the whole world (one candidate
// per 17 m cell, hashed from the cell's own numbers), each candidate kept
// or not by the fields at its own point: blue-noise-like spacing, the same
// every time, and seamless (tiles of 500 m are only a cache). Groves and
// clearings come from a slow noise; north slopes and hollows are moister.
// Towns, roads, fields, the camp and water are kept clear; the farmland's
// own trees and vines (farmland.ts) join from its parcels.
//
// Stand-ins until their own models exist: oaks and terebinths are drawn as
// the sycamore fig (a big spreading tree), junipers as small cedars,
// poplars as tall tamarisks, reeds as papyrus.
import * as THREE from "three";
import type { ModelInstance } from "./models";
import { METER } from "./units";
import { ECO_TILE, fbm2, hash2, smooth, type Ecology, type Fields } from "./ecology";
import type { Farmland } from "./farmland";
import { BUDGET } from "./memory";

export type VegetationContext = {
  ecology: Ecology;
  farmland: Farmland;
  /** Ground height (world units, current relief) at a world position. */
  groundAt: (x: number, z: number) => number;
  /** Is this spot in a town or the camp (no trees in the streets)? */
  inTown: (x: number, z: number) => boolean;
  /** The woods far away (WebGPU only by default; ?bosques=0|1 in scene.ts). */
  far?: boolean;
};

const CELL = 17 * METER;
/** How far trees are placed round the camera's target, and the vines. */
const RANGE = 0.24;
const VINES = 0.04;
// The farmland's olives and palms (beyond, the ground paints their crowns).
const FARM = 0.13;

// The woods far away (row 7 of the plan): from where the near tiles end out
// to ~12 km, a coarser lattice of the same ecology, trees only, each a little
// bigger (a clump seen from afar). Past ~2 km models.ts draws every copy as
// a card, so these cost a card each. Their edge is ragged by a slow noise,
// not the square of a tile.
const FAR = 1.2;
const FAR_TILE = 0.2;
const FAR_CELL = 45 * METER;
const FAR_BUDGET = BUDGET.farTrees;
const FAR_KINDS = new Set(["cedar", "sycamore-fig", "olive-tree", "tamarisk", "date-palm", "acacia"]);

type Candidate = { x: number; z: number; model: string; yaw: number; scale: number; tilt: [number, number]; p: number; density: number; inst?: ModelInstance };

const oasisAt = (lat: number, lon: number) => {
  let o = 0;
  // Jericó's spring, En-guedí, Elim's twelve springs and seventy palms (Éxodo 15:27).
  for (const [la, lo, km] of [
    [31.871, 35.444, 4],
    [31.461, 35.392, 1.5],
    [29.31, 32.97, 2],
  ])
    o = Math.max(o, 1 - smooth(km * 0.4, km, Math.hypot((lat - la) * 111, (lon - lo) * 95)));
  return o;
};

/** What grows wild at a point: each kind's weight, and how thickly trees stand (0-1). */
function wildAt(f: Fields, x: number, z: number) {
  const { lat, lon, h } = f;
  if (f.water > 0.35) return null;
  // Soft regions, no edges.
  const lebanon = smooth(33.1, 33.4, lat) * (1 - smooth(34.6, 34.9, lat)) * smooth(35.5, 35.7, lon) * (1 - smooth(36.6, 36.8, lon));
  const levant = smooth(30.9, 31.3, lat) * (1 - smooth(36.5, 37, lat)) * smooth(34.15, 34.4, lon) * (1 - smooth(37, 37.5, lon));
  const egypt = (1 - smooth(31.55, 31.7, lat)) * smooth(24, 24.5, lat) * smooth(29.3, 29.7, lon) * (1 - smooth(32.4, 32.7, lon));
  const southDesert = (1 - smooth(31.2, 31.7, lat)) * smooth(32.5, 32.9, lon) * (1 - smooth(36, 36.5, lon));
  const arid = 1 - smooth(0.25, 0.55, f.moist);
  const valley = Math.max(0, f.valley);
  const jordan = f.rift ? smooth(0.35, 0.8, f.wet) * (1 - smooth(32.75, 32.9, lat)) : 0;
  const oasis = oasisAt(lat, lon);
  const w = {
    cedar: lebanon * smooth(1150, 1500, h),
    juniper: lebanon * smooth(800, 1100, h) * (1 - smooth(1500, 1800, h)) * 0.6,
    oak: levant * smooth(0.28, 0.6, f.moist) * smooth(150, 450, h) * (1 - smooth(1500, 1800, h)) * (0.6 + 0.6 * smooth(32.3, 32.8, lat)) * (1 - jordan),
    olive: levant * smooth(0.25, 0.5, f.moist) * smooth(80, 250, h) * (1 - smooth(900, 1200, h)) * 0.7,
    sycamore: (levant + egypt) * (1 - smooth(200, 400, h)) * smooth(0.3, 0.55, f.moist) * 0.5 * (1 - jordan),
    tamarisk: jordan * 0.9 + southDesert * smooth(0.05, 0.3, valley) * 0.5 + levant * smooth(0.5, 0.9, f.sand) * smooth(0.4, 0.8, f.wet) * 0.6,
    poplar: jordan * smooth(0.7, 0.95, f.wet) * 0.5,
    palm: Math.max(oasis, egypt * smooth(0.45, 0.85, f.wet), jordan * 0.35 * (1 - smooth(32.1, 32.4, lat))),
    reeds: Math.max(egypt, jordan, smooth(33.0, 33.1, lat) * (1 - smooth(33.2, 33.3, lat)) * levant) * smooth(0.85, 0.98, f.wet),
    acacia: southDesert * arid * smooth(0.02, 0.2, valley) * (0.4 + 0.6 * (1 - smooth(0.4, 0.8, f.sand))),
    shrub: (1 - arid * 0.75) * (0.25 + 0.4 * f.moist) * 0.45 * (1 - lebanon * smooth(1200, 1500, h) * 0.5),
  };
  // How thickly trees stand: woods where it is moist, groves and clearings
  // by a slow noise, open land in between.
  const grove = smooth(0.38, 0.72, fbm2(x, z, 260 * METER, 3));
  const wood = Math.max(jordan * 0.8, w.cedar * 0.6, w.juniper * 0.4, w.oak * 0.55, w.olive * 0.22, w.sycamore * 0.12, w.tamarisk * 0.45, w.poplar * 0.5, w.palm * 0.6, w.reeds * 0.9, w.acacia * 0.35, w.shrub * 0.18);
  const density = wood * (0.2 + 1.3 * grove) * (1 - smooth(0.55, 0.9, f.slope) * 0.6);
  return { w, density };
}

const KINDS: [keyof NonNullable<ReturnType<typeof wildAt>>["w"], string, number, number][] = [
  // weight's name, model, smallest and largest scale
  ["cedar", "cedar", 0.55, 1.05],
  ["juniper", "cedar", 0.3, 0.45],
  ["oak", "sycamore-fig", 0.45, 0.8],
  ["olive", "olive-tree", 0.6, 1.0],
  ["sycamore", "sycamore-fig", 0.7, 1.1],
  ["tamarisk", "tamarisk", 0.7, 1.4],
  ["poplar", "tamarisk", 1.5, 2.2],
  ["palm", "date-palm", 0.7, 1.15],
  ["reeds", "papyrus", 0.5, 0.9],
  ["acacia", "acacia", 0.45, 0.9],
  ["shrub", "shrub", 0.7, 1.4],
];

export function createVegetation(ctx: VegetationContext) {
  const eco = ctx.ecology;
  // Candidates per tile (don't depend on the year), and what is shown of them.
  const tiles = new Map<string, { stamp: number; list: Candidate[] }>();
  const shown = new Map<string, { band: number; version: number; list: ModelInstance[] }>();
  let enabled = false;
  let list: ModelInstance[] = [];
  let farm: ModelInstance[] = [];
  let farmAt = { x: Infinity, z: Infinity, version: -1 };
  let dirty = false;
  let lastPush = 0;
  let epoch = 0;
  let busy = false;
  // Fewer trees when the woods are thick (the Lebanon): models.ts draws
  // every copy it is given, so the wild ones stay within a budget.
  const NEAR_BUDGET = BUDGET.trees;
  let crowd = 1;
  // Thinned again: another frame is needed to choose again.
  let again = false;
  const f: Fields = { stamp: 0, lat: 0, lon: 0, h: 0, gx: 0, gz: 0, slope: 0, north: 0, valley: 0, wet: 0, green: 0, sand: 0, water: 0, moist: 0, rift: false };

  /** All candidates in a tile (always the same). */
  const scatter = (tx: number, tz: number): Candidate[] => {
    const out: Candidate[] = [];
    const n = Math.round(ECO_TILE / CELL);
    const i0 = Math.round((tx * ECO_TILE) / CELL);
    const j0 = Math.round((tz * ECO_TILE) / CELL);
    for (let i = i0; i < i0 + n; i++)
      for (let j = j0; j < j0 + n; j++) {
        const x = (i + 0.1 + 0.8 * hash2(i, j, 1)) * CELL;
        const z = (j + 0.1 + 0.8 * hash2(i, j, 2)) * CELL;
        const p = hash2(i, j, 3);
        eco.sample(x, z, f);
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
        out.push({ x, z, model: pick[1], yaw: hash2(i, j, 6) * Math.PI * 2, scale: s, tilt, p, density: wild.density });
        // Shrubs round the trees of the woods: the understory.
        if (pick[0] !== "shrub" && pick[0] !== "reeds" && pick[0] !== "palm" && hash2(i, j, 7) < 0.35) {
          const a = hash2(i, j, 8) * Math.PI * 2;
          const d = (3 + hash2(i, j, 9) * 3) * METER * s;
          out.push({ x: x + Math.cos(a) * d, z: z + Math.sin(a) * d, model: "shrub", yaw: a * 3, scale: 0.7 + hash2(i, j, 10) * 0.6, tilt, p: p * 1.1, density: wild.density });
        }
      }
    return out;
  };

  // --- The far woods ---------------------------------------------------------------
  const farTiles = new Map<string, Candidate[]>();
  const ff: Fields = { ...f };
  /** The far trees of a 2 km tile (always the same): the coarse fields, trees only. */
  const scatterFar = (tx: number, tz: number): Candidate[] => {
    const out: Candidate[] = [];
    const n = Math.round(FAR_TILE / FAR_CELL);
    const i0 = Math.round((tx * FAR_TILE) / FAR_CELL);
    const j0 = Math.round((tz * FAR_TILE) / FAR_CELL);
    for (let i = i0; i < i0 + n; i++)
      for (let j = j0; j < j0 + n; j++) {
        const x = (i + 0.1 + 0.8 * hash2(i, j, 21)) * FAR_CELL;
        const z = (j + 0.1 + 0.8 * hash2(i, j, 22)) * FAR_CELL;
        const p = hash2(i, j, 23);
        eco.coarse(x, z, ff);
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
        out.push({ x, z, model: pick[1], yaw: hash2(i, j, 26) * Math.PI * 2, scale: s, tilt: [0, 0], p, density: wild.density });
      }
    return out;
  };
  let far: ModelInstance[] = [];
  let farAt = { x: Infinity, z: Infinity, version: -1, nearKey: -1 };
  // Counts changes to the near tiles shown (the far woods leave their tiles to them).
  let shownEpoch = 0;
  let farKeep = 1;
  /** The far woods round the target: tiles not yet scattered are done a few at a time (false: not finished). */
  const updateFar = (target: THREE.Vector3, version: number, until: number) => {
    const nearKey = shownEpoch;
    if (Math.hypot(target.x - farAt.x, target.z - farAt.z) < 0.05 && farAt.version === version && farAt.nearKey === nearKey) return true;
    const cx = Math.floor(target.x / FAR_TILE);
    const cz = Math.floor(target.z / FAR_TILE);
    const r = Math.ceil(FAR / FAR_TILE);
    const tilesNow: Candidate[][] = [];
    for (let i = -r; i <= r; i++)
      for (let j = -r; j <= r; j++) {
        const tx = cx + i;
        const tz = cz + j;
        const dx = Math.max(0, tx * FAR_TILE - target.x, target.x - (tx + 1) * FAR_TILE);
        const dz = Math.max(0, tz * FAR_TILE - target.z, target.z - (tz + 1) * FAR_TILE);
        if (Math.hypot(dx, dz) > FAR) continue;
        const key = `${tx},${tz}`;
        let cands = farTiles.get(key);
        if (!cands) {
          if (performance.now() > until) return false;
          farTiles.set(key, (cands = scatterFar(tx, tz)));
          if (farTiles.size > 260) farTiles.delete(farTiles.keys().next().value!);
        }
        tilesNow.push(cands);
      }
    const out: ModelInstance[] = [];
    for (const cands of tilesNow)
      for (const c of cands) {
        const d = Math.hypot(c.x - target.x, c.z - target.z);
        // A ragged edge: the woods thin out over the last third, by a noise of a few km.
        const edge = FAR * (0.75 + 0.3 * fbm2(c.x, c.z, 0.35, 5));
        if (d > edge) continue;
        const fadeOut = 1 - smooth(edge * 0.65, edge, d);
        // The near tiles' own trees stand where those are shown.
        if (shown.has(`${Math.floor(c.x / ECO_TILE)},${Math.floor(c.z / ECO_TILE)}`)) continue;
        const use = eco.use(c.x, c.z);
        if (c.p > c.density * farKeep * fadeOut * (1 - 0.5 * use)) continue;
        if (ctx.inTown(c.x, c.z) || ctx.farmland.parcelAt(c.x, c.z)) continue;
        if (!c.inst) c.inst = { model: c.model, position: new THREE.Vector3(c.x, ctx.groundAt(c.x, c.z), c.z), yaw: c.yaw, scale: c.scale, tilt: c.tilt };
        out.push(c.inst);
      }
    // Within their own budget: thinned all over (and back up when there is room).
    const want = out.length > FAR_BUDGET ? Math.max(0.05, (farKeep * FAR_BUDGET) / out.length) : out.length * 1.5 < FAR_BUDGET * 0.9 && farKeep < 1 ? Math.min(1, farKeep * 1.5) : farKeep;
    if (Math.abs(want - farKeep) > 0.03) {
      farKeep = want;
      farAt.version = -1;
      return false;
    }
    far = out;
    farAt = { x: target.x, z: target.z, version, nearKey };
    dirty = true;
    return true;
  };

  /** What of a tile is shown in the year, at this distance band. */
  const assemble = (cands: Candidate[], band: number): ModelInstance[] => {
    // Far tiles keep only some of their trees (they are cards there).
    // The outer band about as thick as the far woods beyond it (vegetation's FAR_CELL), so no disc shows.
    const keep = (band === 0 ? 1 : band === 1 ? 0.6 : 0.22) * crowd;
    const out: ModelInstance[] = [];
    for (const c of cands) {
      // People clear the woods round their towns for fields and pasture.
      const use = eco.use(c.x, c.z);
      if (c.p > c.density * keep * (1 - 0.5 * use)) continue;
      if (ctx.inTown(c.x, c.z) || ctx.farmland.parcelAt(c.x, c.z) || eco.roadDistance(c.x, c.z) < 5 * METER) continue;
      if (!c.inst) c.inst = { model: c.model, position: new THREE.Vector3(c.x, ctx.groundAt(c.x, c.z), c.z), yaw: c.yaw, scale: c.scale, tilt: c.tilt };
      out.push(c.inst);
    }
    return out;
  };

  const rebuild = () => {
    list = [];
    for (const s of shown.values()) for (const m of s.list) list.push(m);
    // Over the budget: thin them all a little more next time (and back up
    // when there is room again).
    const wild = list.length;
    const want = wild > NEAR_BUDGET ? Math.max(0.1, (crowd * NEAR_BUDGET) / wild) : wild * 1.5 < NEAR_BUDGET * 0.9 && crowd < 1 ? Math.min(1, crowd * 1.5) : crowd;
    if (Math.abs(want - crowd) > 0.05) {
      crowd = want;
      epoch++;
      again = true;
    }
    for (const m of farm) list.push(m);
    for (const m of far) list.push(m);
  };

  return {
    /** Plants round this point (world x, z), a little each frame; true when the copies to draw changed. */
    update(target: THREE.Vector3, on: boolean, budget = 2) {
      if (!on) {
        const had = enabled;
        enabled = false;
        shown.clear();
        list = [];
        farm = [];
        far = [];
        farAt = { x: Infinity, z: Infinity, version: -1, nearKey: -1 };
        farmAt = { x: Infinity, z: Infinity, version: -1 };
        return had;
      }
      enabled = true;
      again = false;
      const start = performance.now();
      const cx = Math.floor(target.x / ECO_TILE);
      const cz = Math.floor(target.z / ECO_TILE);
      const r = Math.ceil(RANGE / ECO_TILE);
      const want: { key: string; tx: number; tz: number; d: number }[] = [];
      for (let i = -r; i <= r; i++)
        for (let j = -r; j <= r; j++) {
          const tx = cx + i;
          const tz = cz + j;
          // Distance from the target to the tile's nearest point.
          const dx = Math.max(0, tx * ECO_TILE - target.x, target.x - (tx + 1) * ECO_TILE);
          const dz = Math.max(0, tz * ECO_TILE - target.z, target.z - (tz + 1) * ECO_TILE);
          const d = Math.hypot(dx, dz);
          if (d < RANGE) want.push({ key: `${tx},${tz}`, tx, tz, d });
        }
      want.sort((a, b) => a.d - b.d);
      const keys = new Set(want.map((w) => w.key));
      for (const k of [...shown.keys()]) if (!keys.has(k)) {
        shown.delete(k);
        shownEpoch++;
        dirty = true;
      }
      const version = ctx.farmland.version() + epoch * 1e6;
      let pending = false;
      for (const w of want) {
        const band = w.d < 0.1 ? 0 : w.d < 0.17 ? 1 : 2;
        const s = shown.get(w.key);
        let cands = tiles.get(w.key);
        // Finer ground came for this tile: its candidates are scattered again.
        const fresh = !!cands && cands.stamp === eco.stampOf(w.tx, w.tz);
        if (s && s.band === band && s.version === version && fresh) continue;
        if (performance.now() - start > budget) {
          pending = true;
          break;
        }
        if (!cands || !fresh) {
          const list = scatter(w.tx, w.tz);
          tiles.set(w.key, (cands = { stamp: eco.stampOf(w.tx, w.tz), list }));
          if (tiles.size > 400) tiles.delete(tiles.keys().next().value!);
        }
        if (!s) shownEpoch++;
        shown.set(w.key, { band, version, list: assemble(cands.list, band) });
        dirty = true;
      }
      // The far woods, once the near tiles are done.
      if (!pending && ctx.far !== false && !updateFar(target, version, start + budget)) pending = true;
      // The farmland's trees and vines near the camera.
      if (Math.hypot(target.x - farmAt.x, target.z - farmAt.z) > 0.015 || farmAt.version !== version) {
        farm = ctx.farmland.plantsNear(target.x, target.z, FARM, VINES);
        farmAt = { x: target.x, z: target.z, version };
        dirty = true;
      }
      // While planting goes on, show it now and then rather than every frame.
      const now = performance.now();
      busy = pending || dirty;
      if (dirty && (!pending || now - lastPush > 300)) {
        dirty = false;
        lastPush = now;
        rebuild();
        busy = pending;
        // Over the budget: thinned first, shown after (models.ts would
        // otherwise take tens of thousands of copies for a moment).
        if (again && crowd < 1) {
          dirty = true;
          return false;
        }
        return true;
      }
      return false;
    },
    /** Towns or the camp changed: what is shown is chosen again (the candidates stay). */
    reset() {
      epoch++;
    },
    /** The ground changed: set every plant on it again. */
    reground() {
      const steps = this.regroundSteps();
      while (!steps.next().done);
    },
    /** As reground, in steps of a few hundred plants (frameWork.ts). */
    *regroundSteps(): Generator<unknown, void, undefined> {
      let n = 0;
      for (const cands of tiles.values())
        for (const c of cands.list)
          if (c.inst) {
            c.inst.position.y = ctx.groundAt(c.x, c.z);
            if (++n % 400 === 0) yield;
          }
      for (const cands of farTiles.values())
        for (const c of cands)
          if (c.inst) {
            c.inst.position.y = ctx.groundAt(c.x, c.z);
            if (++n % 400 === 0) yield;
          }
      yield;
      yield* ctx.farmland.regroundSteps();
    },
    instances: () => list,
    /** Still planting: keep the frames coming. */
    busy: () => enabled && (busy || again),
  };
}
