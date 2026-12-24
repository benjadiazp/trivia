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
// - Papyrus on the Nile's banks and in the Huleh's marsh; reeds («Caña») there
//   and on the banks of the Jordán, the Mar de Galilea and the Éufrates, with
//   poplars; shrubs on dry hills.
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
// Oaks, terebinths, junipers, poplars and reeds are grown in code (trees.ts,
// two or three variants each); the rest are imported models.
//
// The candidates of a tile don't depend on the year, so they are worked out
// once (plantScatter.ts), in the planting worker when it runs
// (plantJobs.ts: plans/performance-assessment.md #28), and only which of
// them stand in the year is chosen here.
import * as THREE from "three";
import type { ModelInstance } from "./models";
import { METER } from "./units";
import { ECO_TILE, fbm2, smooth, type Ecology, type Fields } from "./ecology";
import type { Farmland } from "./farmland";
import { BUDGET } from "./memory";
import { FAR_TILE, candidatesHash, scatterFarTile, scatterTile, tilesRead, type Candidate as Spot } from "./plantScatter";
import { createPlanter } from "./plantJobs";

export type VegetationContext = {
  ecology: Ecology;
  farmland: Farmland;
  /** Ground height (world units, current relief) at a world position. */
  groundAt: (x: number, z: number) => number;
  /** Is this spot in a town or the camp (no trees in the streets)? */
  inTown: (x: number, z: number) => boolean;
  /** Water as drawn now (inTown says it too): asked again when the ground changes. */
  underWater: (x: number, z: number) => boolean;
  /** Distance to the nearest hamlet's path (hamlets.ts). */
  wayDistance: (x: number, z: number) => number;
  /** The woods far away (on by default; ?bosques=0|1 in scene.ts). */
  far?: boolean;
  /** scene.ts's unproject numbers (x0, z0, per degree of latitude, of longitude), for the planting worker. */
  frame?: [number, number, number, number];
};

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
const FAR_BUDGET = BUDGET.farTrees;

type Candidate = Spot & { inst?: ModelInstance };

/**
 * A near tile's plants that stand in the year with the woods thinned by
 * `floor` steps, the last thinning each of them stands through (`till`), and
 * how many of them each thinning is the last for (`last`).
 */
type Shown = { band: number; version: number; floor: number; list: Candidate[]; till: Uint8Array; last: Uint16Array };
// The woods are thinned in steps, each leaving 5 % fewer places than the one
// before, down to a tenth.
const THIN = 0.95;
const THINNEST = Math.floor(Math.log(0.1) / Math.log(THIN));
// The plants of this many steps thicker than now are looked at too (a town, a
// field or a road where they would stand): enough to thicken a little without
// going over every tile again. All of them were 1.7 to 2.6 times the work on a
// phone, whose woods are thinned to a sixth.
const SPARE = 6;

export function createVegetation(ctx: VegetationContext) {
  const eco = ctx.ecology;
  // Candidates per tile (don't depend on the year), and what is shown of them.
  const tiles = new Map<string, { stamp: string; reads: [number, number][]; list: Candidate[] }>();
  /** The builds of the ecology's tiles a tile was planted from: its own and those its edges read. By its own alone, its edges kept what they were on a neighbour's older ground. */
  const stampOf = (reads: [number, number][]) => {
    let s = "";
    for (const [x, z] of reads) s += `${eco.stampOf(x, z)},`;
    return s;
  };
  const shown = new Map<string, Shown>();
  let enabled = false;
  let list: ModelInstance[] = [];
  let farm: ModelInstance[] = [];
  let farmAt = { x: Infinity, z: Infinity, version: -1 };
  // Fields near the camera still to be planted; when what is there was last gathered.
  let planting = false;
  let farmShown = 0;
  let dirty = false;
  let lastPush = 0;
  let epoch = 0;
  let busy = false;
  // Fewer trees when the woods are thick (the Lebanon): models.ts draws
  // every copy it is given, so the wild ones stay within a budget. How many
  // steps they are thinned by now (THIN; 0: as they grow).
  const NEAR_BUDGET = BUDGET.trees;
  let thinned = 0;
  // No plant of a thicker wood than this is looked at (assemble).
  let floor = 0;
  const timing = { ms: 0, frames: 0, pushes: 0, farMs: 0, far: 0, farKeep: 1 };
  const f: Fields = { stamp: 0, lat: 0, lon: 0, h: 0, gx: 0, gz: 0, slope: 0, north: 0, valley: 0, wet: 0, green: 0, sand: 0, water: 0, moist: 0, rift: false };

  /** All candidates in a tile (always the same). */
  const scatter = (tx: number, tz: number): Candidate[] => scatterTile(tx, tz, eco.sample, f);
  // The planting worker (plantJobs.ts); null: no worker, planted here.
  const planter = ctx.frame ? createPlanter(eco, { frame: ctx.frame }) : null;

  // --- The far woods ---------------------------------------------------------------
  const farTiles = new Map<string, Candidate[]>();
  const ff: Fields = { ...f };
  /** The far trees of a 2 km tile (always the same): the coarse fields, trees only. */
  const scatterFar = (tx: number, tz: number): Candidate[] => scatterFarTile(tx, tz, (_q, x, z, into) => eco.coarse(x, z, into), ff);
  let far: ModelInstance[] = [];
  let farAt = { x: Infinity, z: Infinity, version: -1, nearKey: -1 };
  // Counts changes to the near tiles shown (the far woods leave their tiles to them).
  let shownEpoch = 0;
  // The tiles round the camera's target, nearest first: chosen again only once
  // it has gone 5 m. Each frame's own list, with its keys, was 2 MB of garbage
  // a second at a street where nothing moved.
  const WANT_STEP = 0.0005;
  const wantAt = { x: Infinity, z: Infinity };
  const want: { key: string; tx: number; tz: number; d: number }[] = [];
  const lookRound = (target: THREE.Vector3) => {
    wantAt.x = target.x;
    wantAt.z = target.z;
    want.length = 0;
    const cx = Math.floor(target.x / ECO_TILE);
    const cz = Math.floor(target.z / ECO_TILE);
    const r = Math.ceil(RANGE / ECO_TILE);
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
    for (const k of [...shown.keys()])
      if (!keys.has(k)) {
        shown.delete(k);
        shownEpoch++;
        dirty = true;
      }
  };
  let farKeep = 1;
  // The far woods being chosen, a stretch a frame: all at once was one frame
  // of ~50 ms at the Lebanon (thousands of places in fields, towns and on the ground).
  let choosing: { x: number; z: number; version: number; nearKey: number; tiles: Candidate[][]; tile: number; at: number; out: ModelInstance[] } | null = null;
  /** The far woods round the target: tiles not yet scattered are done a few at a time (false: not finished). */
  const updateFar = (target: THREE.Vector3, version: number, until: number) => {
    const nearKey = shownEpoch;
    if (Math.hypot(target.x - farAt.x, target.z - farAt.z) < 0.05 && farAt.version === version && farAt.nearKey === nearKey) return true;
    if (choosing && (choosing.version !== version || choosing.nearKey !== nearKey || Math.hypot(target.x - choosing.x, target.z - choosing.z) >= 0.05)) choosing = null;
    if (!choosing) {
      const tiles = farTilesRound(target, until);
      if (!tiles) return false;
      choosing = { x: target.x, z: target.z, version, nearKey, tiles, tile: 0, at: 0, out: [] };
    }
    return chooseFar(choosing, until);
  };
  /** The candidates of the far tiles round the target (null: some are still to come). */
  const farTilesRound = (target: THREE.Vector3, until: number): Candidate[][] | null => {
    const cx = Math.floor(target.x / FAR_TILE);
    const cz = Math.floor(target.z / FAR_TILE);
    const r = Math.ceil(FAR / FAR_TILE);
    const tilesNow: Candidate[][] = [];
    let waiting = false;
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
          if (performance.now() > until) return null;
          if (planter?.on()) {
            // From the worker: asked now, taken when it comes (the far woods wait for all their tiles, as before).
            const got = planter.far(tx, tz);
            if (!got) {
              waiting = true;
              continue;
            }
            cands = got;
          } else cands = scatterFar(tx, tz);
          farTiles.set(key, cands);
          if (farTiles.size > 260) farTiles.delete(farTiles.keys().next().value!);
        }
        tilesNow.push(cands);
      }
    return waiting ? null : tilesNow;
  };
  /** Goes on choosing until the frame's time is up; true once the far woods are the new ones. */
  const chooseFar = (w: NonNullable<typeof choosing>, until: number) => {
    const t0 = performance.now();
    const { out } = w;
    let n = 0;
    while (w.tile < w.tiles.length) {
      const c = w.tiles[w.tile][w.at++];
      if (!c) {
        w.tile++;
        w.at = 0;
        continue;
      }
      if (++n % 32 === 0 && performance.now() > until) {
        // This one waits for the next frame with the rest.
        w.at--;
        timing.farMs = Math.max(timing.farMs, performance.now() - t0);
        return false;
      }
      const d = Math.hypot(c.x - w.x, c.z - w.z);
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
    timing.farMs = Math.max(timing.farMs, performance.now() - t0);
    choosing = null;
    // Within their own budget: thinned all over (and back up when there is room).
    const want = out.length > FAR_BUDGET ? Math.max(0.05, (farKeep * FAR_BUDGET) / out.length) : out.length * 1.5 < FAR_BUDGET * 0.9 && farKeep < 1 ? Math.min(1, farKeep * 1.5) : farKeep;
    if (Math.abs(want - farKeep) > 0.03) {
      farKeep = want;
      farAt.version = -1;
      return false;
    }
    far = out;
    farAt = { x: w.x, z: w.z, version: w.version, nearKey: w.nearKey };
    dirty = true;
    return true;
  };

  /** The copy drawn for a place, set on the ground when first shown. */
  const stand = (c: Candidate) => (c.inst ??= { model: c.model, position: new THREE.Vector3(c.x, ctx.groundAt(c.x, c.z), c.z), yaw: c.yaw, scale: c.scale, tilt: c.tilt });

  /** What of a tile stands in the year, at this distance band, with the woods as thick as `floor` leaves them. */
  const assemble = (cands: Candidate[], band: number): Pick<Shown, "floor" | "list" | "till" | "last"> => {
    // Far tiles keep only some of their trees (they are cards there).
    // The outer band about as thick as the far woods beyond it (vegetation's FAR_CELL), so no disc shows.
    const keep = band === 0 ? 1 : band === 1 ? 0.6 : 0.22;
    const out: Candidate[] = [];
    const till: number[] = [];
    const last = new Uint16Array(THINNEST + 1);
    const thickest = THIN ** floor;
    for (const c of cands) {
      // People clear the woods round their towns for fields and pasture.
      const use = eco.use(c.x, c.z);
      const room = c.density * keep * (1 - 0.5 * use);
      if (c.p > room * thickest) continue;
      if (ctx.inTown(c.x, c.z) || ctx.farmland.parcelAt(c.x, c.z) || eco.roadDistance(c.x, c.z) < 5 * METER || ctx.wayDistance(c.x, c.z) < 3 * METER) continue;
      out.push(c);
      const t = c.p > 0 ? Math.min(THINNEST, Math.max(floor, Math.floor(Math.log(c.p / room) / Math.log(THIN)))) : THINNEST;
      till.push(t);
      last[t]++;
      // Those thinned out now are stood up only if they are ever shown (rebuild).
      if (t >= thinned) stand(c);
    }
    return { floor, list: out, till: Uint8Array.from(till), last };
  };

  const rebuild = () => {
    list = [];
    // The least thinning that fits the budget, counted from what stands now.
    // It was once worked out from the last count and every tile chosen again
    // by it; a rebuild that fell while only some of them had been read a mix
    // of two thinnings, thinned far too much, then too little, and in some
    // page loads never came to rest (Jericó: 8,000 and 16,000 copies by turns,
    // for as long as the page was open).
    // Some room is left before the woods thicken again, or a slow pan would
    // make the same trees come and go.
    let wild = 0;
    // (Every tile's counts hold from its own floor on.)
    let n = 0;
    for (const s of shown.values()) n = Math.max(n, s.floor);
    const from = n;
    for (const s of shown.values()) for (let i = from; i <= THINNEST; i++) wild += s.last[i];
    while (n < THINNEST && wild > (n < thinned ? NEAR_BUDGET * 0.9 : NEAR_BUDGET)) {
      for (const s of shown.values()) wild -= s.last[n];
      n++;
    }
    thinned = n;
    // Room left at the thickest counted: thicker woods are looked at, tile by
    // tile (plant). Much thinner by now: the next tiles are looked at less.
    // Neither can undo the other in one view, so the woods come to rest.
    if (n === from && from > 0 && wild < NEAR_BUDGET * 0.9) floor = Math.min(floor, Math.max(0, from - SPARE - Math.ceil(Math.log(Math.max(1, wild) / NEAR_BUDGET) / Math.log(THIN))));
    else if (n - floor > SPARE * 2) floor = n - SPARE;
    for (const s of shown.values())
      for (let i = 0; i < s.list.length; i++) {
        const c = s.list[i];
        // (Finer ground may have come under one not yet stood up, with water on it.)
        if (s.till[i] >= thinned && (c.inst || !ctx.underWater(c.x, c.z))) list.push(stand(c));
      }
    for (const m of farm) list.push(m);
    for (const m of far) list.push(m);
  };

  return {
    /** Plants round this point (world x, z), a little each frame; true when the copies to draw changed. */
    update(target: THREE.Vector3, on: boolean, budget = 2) {
      const t0 = performance.now();
      const changed = this.plant(target, on, budget);
      timing.ms += performance.now() - t0;
      timing.frames++;
      if (changed) timing.pushes++;
      return changed;
    },
    /** update's work. */
    plant(target: THREE.Vector3, on: boolean, budget: number) {
      if (!on) {
        const had = enabled;
        enabled = false;
        shown.clear();
        list = [];
        farm = [];
        far = [];
        choosing = null;
        farAt = { x: Infinity, z: Infinity, version: -1, nearKey: -1 };
        farmAt = { x: Infinity, z: Infinity, version: -1 };
        return had;
      }
      enabled = true;
      const start = performance.now();
      if (Math.hypot(target.x - wantAt.x, target.z - wantAt.z) > WANT_STEP) lookRound(target);
      const version = ctx.farmland.version() + epoch * 1e6;
      let pending = false;
      for (const w of want) {
        const band = w.d < 0.1 ? 0 : w.d < 0.17 ? 1 : 2;
        const s = shown.get(w.key);
        let cands = tiles.get(w.key);
        // Finer ground came for this tile: its candidates are scattered again.
        const fresh = !!cands && cands.stamp === stampOf(cands.reads);
        if (s && s.band === band && s.version === version && s.floor <= floor && fresh) continue;
        if (performance.now() - start > budget) {
          pending = true;
          break;
        }
        if (!cands || !fresh) {
          let list: Candidate[];
          if (planter?.on()) {
            // From the worker: asked now, shown when it comes; the tiles after it go on meanwhile.
            const got = planter.near(w.tx, w.tz);
            if (!got) {
              pending = true;
              continue;
            }
            list = got;
          } else list = scatter(w.tx, w.tz);
          const reads = cands?.reads ?? tilesRead(w.tx, w.tz);
          tiles.set(w.key, (cands = { stamp: stampOf(reads), reads, list }));
          if (tiles.size > 400) tiles.delete(tiles.keys().next().value!);
        }
        if (!s) shownEpoch++;
        shown.set(w.key, { band, version, ...assemble(cands.list, band) });
        dirty = true;
      }
      // The far woods, once the near tiles are done.
      if (!pending && ctx.far !== false && !updateFar(target, version, start + budget)) pending = true;
      // The farmland's trees and vines near the camera.
      const farmMoved = Math.hypot(target.x - farmAt.x, target.z - farmAt.z) > 0.015 || farmAt.version !== version;
      if (farmMoved) farmAt = { x: target.x, z: target.z, version };
      if (farmMoved || planting) {
        planting = !ctx.farmland.plantSome(farmAt.x, farmAt.z, FARM, VINES, budget);
        // (Shown as they are planted, but not gathered every frame.)
        if (farmMoved || !planting || performance.now() - farmShown > 300) {
          farm = ctx.farmland.plantsNear(farmAt.x, farmAt.z, FARM, VINES);
          farmShown = performance.now();
          dirty = true;
        }
        if (planting) pending = true;
      }
      // Shown now and then rather than every frame: each time is the
      // scene's whole list of copies handed to the models again (~100,000
      // at a year's towns). Only while planting went on, before: moving
      // the camera, the tiles changing their band of thinning, the
      // farmland's plants (every 150 m) and the far woods (every 500 m)
      // pushed too, ~25 times a second panning at 1 km. After a rest the
      // first change is shown at once.
      const now = performance.now();
      busy = pending || dirty;
      if (dirty && now - lastPush > 300) {
        dirty = false;
        rebuild();
        busy = pending;
        lastPush = now;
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
      let drowned = false;
      const settle = (c: Candidate) => {
        c.inst!.position.y = ctx.groundAt(c.x, c.z);
        // The finer ground has water here: what is shown is chosen again.
        if (!ctx.underWater(c.x, c.z)) return;
        c.inst = undefined;
        drowned = true;
      };
      for (const cands of tiles.values())
        for (const c of cands.list)
          if (c.inst) {
            settle(c);
            if (++n % 400 === 0) yield;
          }
      for (const cands of farTiles.values())
        for (const c of cands)
          if (c.inst) {
            settle(c);
            if (++n % 400 === 0) yield;
          }
      if (drowned) epoch++;
      yield;
      yield* ctx.farmland.regroundSteps();
    },
    instances: () => list,
    /** Still planting: keep the frames coming. */
    busy: () => enabled && (busy || !!planter?.busy()),
    /** ?depurar: the planting worker's state and counts. */
    planter: () => planter?.stats() ?? null,
    /** ?depurar and the bench: update()'s own time (ms, summed), frames and the times it asked for the copies to be pushed. */
    timing: () => ({ ...timing, far: far.length, farKeep, thinned, floor }),
    /**
     * ?depurar and the bench: a hash of the candidates of the tiles round a
     * point, as planted (worker or not) and as the main thread plants them
     * now: the two must be equal. Near tiles whose ground has changed since,
     * waiting their turn to be planted again, are counted (`waiting`) and
     * left out.
     */
    fingerprint(x: number, z: number, r = 2) {
      const cx = Math.floor(x / ECO_TILE);
      const cz = Math.floor(z / ECO_TILE);
      let planted = 0;
      let here = 0;
      let tilesSeen = 0;
      let waiting = 0;
      for (let i = -r; i <= r; i++)
        for (let j = -r; j <= r; j++) {
          const t = tiles.get(`${cx + i},${cz + j}`);
          if (!t) continue;
          if (t.stamp !== stampOf(t.reads)) {
            waiting++;
            continue;
          }
          tilesSeen++;
          planted = candidatesHash(t.list, planted);
          here = candidatesHash(scatter(cx + i, cz + j), here);
        }
      const fx = Math.floor(x / FAR_TILE);
      const fz = Math.floor(z / FAR_TILE);
      let farPlanted = 0;
      let farHere = 0;
      let farSeen = 0;
      for (let i = -r; i <= r; i++)
        for (let j = -r; j <= r; j++) {
          const t = farTiles.get(`${fx + i},${fz + j}`);
          if (!t) continue;
          farSeen++;
          farPlanted = candidatesHash(t, farPlanted);
          farHere = candidatesHash(scatterFar(fx + i, fz + j), farHere);
        }
      // The ecology's tiles (some built by the worker) against the same worked out here now.
      let ecoTiles = 0;
      let ecoSame = 0;
      for (let i = -r - 1; i <= r + 1; i++)
        for (let j = -r - 1; j <= r + 1; j++) {
          const v = eco.verify(cx + i, cz + j);
          if (v == null) continue;
          ecoTiles++;
          if (v) ecoSame++;
        }
      return { tiles: tilesSeen, waiting, same: planted === here, planted, here, farTiles: farSeen, farSame: farPlanted === farHere, ecoTiles, ecoSame };
    },
    dispose: () => planter?.dispose(),
  };
}
