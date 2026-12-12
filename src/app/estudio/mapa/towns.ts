// Towns at their real size (src/data/towns.json, built from the research in
// plans/research/jerusalem.json): the walls traced from the JW maps for each
// era, their gates and towers, the temple and the other buildings where the
// maps put them and in their measures, pools, and houses filling the rest.
// Buildings with a model (temples, altars, towers, gates, Rahab's house) use
// it; the others are stone blocks with the facade shader. Shown when the
// camera comes close; from afar the small town of cities.ts stands in.
//
// What a town is made of is worked out in townBuild.ts: in the towns' worker
// (towns.worker.ts) where there is one, on a copy of the ground near the
// town, or here, a step at a time, when the result is wanted at once (a
// story's walls, ?depurar) or there is no worker. This file keeps the towns
// of the year, shows them all together when a rebuild is done, moves their
// people and answers the map's questions about them.
import * as THREE from "three";
import { KIND, createBlockLayer, type Instance } from "./cities";
import { METER, MODELS, type ModelInstance } from "./models";
import { monument } from "./monuments";
import type { Breakable } from "./debris";
import type { Pad } from "./pads";
import { regroundWall, wallBlocks } from "./cityWalls";
import { guardOf, planKey } from "./townPlan";
import { BUDGET } from "./memory";
import { houseTint } from "./cityProfiles";
import { runAll, type FrameWork, type WorkHandle } from "./frameWork";
import { RUINED, TOWNS, buildEraSteps, generatedEra, geometryFrom, inside, monumentKey, streetRibbon, unpackBuiltSteps, type BuildContext, type Built, type BuiltData, type Era, type LatLon, type Ribbon, type TownPlace } from "./townBuild";
import { townGround, type TileData, type TileLevel } from "./townGround";
import { groundPatchSteps, patchAt, type GroundPatch } from "./crowdGround";
import type { GpuCrowds, GpuTownCrowd } from "./webgpu/crowd";
import type { TerrainMeta, FineGround } from "./terrain";
import type { TownsAnswer, TownsAsk } from "./towns.worker";

export { REAL_TOWNS, type TownPlace } from "./townBuild";

/**
 * The towns' worker, started from a Blob. The bundler's own way (a shared
 * entry script, `turbopack-worker-….js#params=…`, that reads which chunks to
 * load from its URL's fragment) ran the wrong worker here: a second worker
 * made that way started the masonry worker's code (the first one made),
 * whose answers never came for the towns. That is very likely what kept the
 * terrain's bundled worker from ever answering too (package 0). So the
 * bundler is asked for the worker as usual, but with a stand-in Worker that
 * only keeps the URL it is given; the chunk list is read from it and loaded
 * by a few lines of our own (the entry's own steps) in a Blob worker. The
 * chunks are the same files, named by their content.
 */
function townsWorker(): Worker {
  let asked = "";
  const Real = globalThis.Worker;
  class Keep {
    constructor(url: string | URL) {
      asked = String(url);
    }
  }
  (globalThis as { Worker: unknown }).Worker = Keep;
  try {
    new Worker(new URL("./towns.worker.ts", import.meta.url), { type: "module" });
  } finally {
    (globalThis as { Worker: unknown }).Worker = Real;
  }
  const at = asked.indexOf("#params=");
  // Not the bundler's entry (another bundler, the dev server): as it is.
  if (at < 0) return new Real(asked, { type: "module" });
  const params = decodeURIComponent(asked.slice(at + 8));
  const program = `(() => {
    const i = ${params};
    const origin = ${JSON.stringify(location.origin)};
    const t = Array.isArray(i[0]) ? i[0] : [];
    const n = (k) => (typeof i[k] === "string" ? i[k] : "");
    const a = t.length > 0 ? t.shift() : undefined;
    // The page's modules ask window (memory.ts reads window.screen):
    // \`typeof window\` checks are compiled away in the page's bundle, so a
    // worker without it failed while evaluating them, silently.
    self.window = self;
    self.screen = ${JSON.stringify({ width: screen.width, height: screen.height })};
    Object.assign(self, { TURBOPACK_NEXT_CHUNK_URLS: t, TURBOPACK_ASSET_SUFFIX: n(1), TURBOPACK_CHUNK_BASE_PATH: n(2), NEXT_DEPLOYMENT_ID: n(3), NEXT_CLIENT_ASSET_SUFFIX: n(4) });
    const urls = t.map((u) => new URL(u, origin).toString());
    t.reverse();
    if (a) urls.push(new URL(a, origin).toString());
    importScripts(...urls);
  })();`;
  return new Real(URL.createObjectURL(new Blob([program], { type: "text/javascript" })));
}

export type TownContext = Omit<BuildContext, "crowdCap"> & {
  scene: THREE.Scene;
  /** The pads of the towns built now (as setPads gave them back); others' are let go. */
  keepPads: (pads: Map<string, Pad[]>) => void;
  /** Every other place on the map, to be given a town of its own. */
  places: TownPlace[];
  /** The node materials (webgpu/materials.ts) for the walls, the great buildings and the streets. */
  gpu: {
    wall: () => { material: THREE.Material; since: { value: number } };
    monument: () => THREE.Material;
    street: () => THREE.Material;
  };
  /** Shadow maps are drawn: the towns cast and receive. */
  shadows?: boolean;
  /** The frame budget the towns are built on (frameWork.ts); without it, at once. */
  work?: FrameWork;
  /**
   * The ground as drawn, for the towns' worker to copy (townGround.ts): the
   * coarse maps, the loaded tiles (their heights before pads) and the relief
   * now. Without it the towns are built on this thread.
   */
  ground?: () => { meta: TerrainMeta; wide: Int16Array; detail: Int16Array; relief: number; ultra: Map<string, FineGround>; fine: Map<string, FineGround> };
  /**
   * [crowds hook, #13] The crowds stepped on the GPU (webgpu/crowd.ts);
   * without it (`?gente=cpu`) here, as before. Needs `ground` too.
   */
  crowds?: GpuCrowds;
};

export function createTowns(ctx: TownContext) {
  // The pads standing, as the scene keeps them (same order: the order their
  // pulls are summed in), for the worker's copy of the ground.
  const padMirror = new Map<string, Pad[]>();
  const buildCtx: BuildContext = {
    project: ctx.project,
    groundAt: ctx.groundAt,
    baseGroundAt: ctx.baseGroundAt,
    roads: ctx.roads,
    centerOf: ctx.centerOf,
    unproject: ctx.unproject,
    waterAt: ctx.waterAt,
    crowdCap: BUDGET.crowd,
    setPads: (id, pads) => {
      const kept = ctx.setPads(id, pads);
      if (kept.length) padMirror.set(id, kept);
      else padMirror.delete(id);
      return kept;
    },
  };
  const keepPads = (pads: Map<string, Pad[]>) => {
    ctx.keepPads(pads);
    padMirror.clear();
    for (const [id, list] of pads) if (list.length) padMirror.set(id, list);
  };
  const group = new THREE.Group();
  ctx.scene.add(group);
  const blockLayer = createBlockLayer(group, { shadows: ctx.shadows });
  let year = NaN;
  let near = false;
  let built: Built[] = [];
  let onChange: (models: ModelInstance[]) => void = () => {};
  // Walls brought down by a story (Jericó): seconds since they gave way.
  // Kept here so a rebuild (new ground, new relief) keeps them down.
  const fallen = new Map<string, number>();
  // The walls (cityWalls.ts): one mesh for each town, built in metres around
  // its middle and placed there.
  const makeWall = (): { material: THREE.Material; since: { value: number } } => ctx.gpu.wall();
  const wallMaterial = makeWall();
  // A town whose walls are falling gets a material of its own (the same
  // shader), with its own time since they gave way.
  const fallMaterials = new Map<string, ReturnType<typeof makeWall>>();
  const wallMeshes = new Map<Built, THREE.Mesh>();
  // Merlons and doors are drawn only this close to the town's edge (world units).
  const WALL_DETAIL = 1500 * METER;
  const wallMesh = (b: Built) => {
    let m = wallMeshes.get(b);
    if (!m && b.wall) {
      m = new THREE.Mesh(b.wall.geometry, wallMaterial.material);
      m.position.set(...b.wall.origin);
      m.scale.setScalar(METER);
      m.castShadow = m.receiveShadow = !!ctx.shadows;
      const c = b.wall.collider;
      m.userData.reach = Math.hypot(c.maxX - c.minX, c.maxZ - c.minZ) / 2 + WALL_DETAIL;
      m.userData.detail = true;
      wallMeshes.set(b, m);
    }
    return m;
  };
  const dropWall = (b: Built) => {
    const m = wallMeshes.get(b);
    if (m) group.remove(m);
    wallMeshes.delete(b);
    b.wall?.geometry.dispose();
  };
  /** Merlons and small detail only near the camera's focus (by draw range: nothing to do per frame). */
  const wallDetail = () => {
    if (!focus) return;
    for (const [b, m] of wallMeshes) {
      const near = Math.hypot(b.center[0] - focus.x, b.center[1] - focus.z) < m.userData.reach;
      if (near === m.userData.detail) continue;
      m.userData.detail = near;
      m.geometry.setDrawRange(0, near ? Infinity : b.wall!.detailStart);
    }
  };
  const drawWalls = () => {
    const now = new Set(built);
    for (const [b, m] of wallMeshes) if (!now.has(b)) group.remove(m);
    for (const b of built) {
      const m = wallMesh(b);
      if (m && !m.parent) group.add(m);
    }
    wallDetail();
  };
  const applyFall = () => {
    for (const b of built) {
      const since = fallen.get(b.id);
      const m = wallMeshes.get(b);
      if (m) {
        if (since == null) m.material = wallMaterial.material;
        else {
          let f = fallMaterials.get(b.id);
          if (!f) fallMaterials.set(b.id, (f = makeWall()));
          f.since.value = since;
          m.material = f.material;
        }
      }
      // The gate models, gone once their blocks take over (debris.ts draws
      // them falling). Rahab's house stood (Josué 6:22, 23).
      for (const w of b.wallModels) w.inst.visible = since == null || since < w.delay + 0.05;
    }
  };
  // The streets: ribbons of packed earth laid on the ground.
  const streetMaterial: THREE.Material = ctx.gpu.street();
  let streetMesh: THREE.Mesh | null = null;
  // The great buildings, each made by monuments.ts, merged into one mesh.
  const monumentMaterial = ctx.gpu.monument();
  const monumentCache = new Map<string, THREE.BufferGeometry>();
  let monumentMesh: THREE.Mesh | null = null;
  /** The great buildings merged into one geometry, in steps (`pause` before each), not yet shown. */
  // Each great building turned and set in place, kept with the height it
  // was set at: a finish only places again those whose ground moved (it
  // used to place every one of every town each time).
  type Placed = { y: number; pos: Float32Array; col: Float32Array; nor: Float32Array; ao: Float32Array | null };
  const placedMonuments = new WeakMap<Instance, Placed>();
  function* monumentSteps(list: Instance[], pause: () => void): Generator<unknown, THREE.BufferGeometry | null, undefined> {
    const parts: Placed[] = [];
    const m = new THREE.Matrix4();
    for (const k of list) {
      let placed = placedMonuments.get(k);
      if (!placed || placed.y !== k.y) {
        pause();
        yield "monuments";
        const mo = k.monument!;
        const key = monumentKey(k);
        let g = monumentCache.get(key);
        if (!g) monumentCache.set(key, (g = monument(mo.id, k.w / METER, k.d / METER, mo.height, mo.slope, mo.shape)));
        // Metres to world units, turned and set where the block stands.
        m.makeRotationY(k.yaw).premultiply(new THREE.Matrix4().makeTranslation(k.x, k.y, k.z)).multiply(new THREE.Matrix4().makeScale(METER, METER, METER));
        const p = g.clone().applyMatrix4(m);
        const occ = p.getAttribute("aAO");
        placed = { y: k.y, pos: p.getAttribute("position").array as Float32Array, col: p.getAttribute("color").array as Float32Array, nor: p.getAttribute("normal").array as Float32Array, ao: occ ? (occ.array as Float32Array) : null };
        placedMonuments.set(k, placed);
      }
      parts.push(placed);
    }
    pause();
    yield "monuments";
    if (!parts.length) return null;
    let count = 0;
    for (const p of parts) count += p.pos.length / 3;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const nor = new Float32Array(count * 3);
    const ao = new Float32Array(count);
    let o = 0;
    for (const p of parts) {
      pos.set(p.pos, o * 3);
      col.set(p.col, o * 3);
      nor.set(p.nor, o * 3);
      if (p.ao) ao.set(p.ao, o);
      o += p.pos.length / 3;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geometry.setAttribute("color", new THREE.BufferAttribute(col, 3));
    geometry.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
    geometry.setAttribute("aAO", new THREE.BufferAttribute(ao, 1));
    return geometry;
  }
  const attachMonuments = (geometry: THREE.BufferGeometry | null) => {
    if (monumentMesh) {
      group.remove(monumentMesh);
      monumentMesh.geometry.dispose();
      monumentMesh = null;
    }
    if (!geometry) return;
    monumentMesh = new THREE.Mesh(geometry, monumentMaterial);
    monumentMesh.castShadow = monumentMesh.receiveShadow = !!ctx.shadows;
    group.add(monumentMesh);
  };
  // Where streets cross: a grid of cells listing the street points in each.
  let crossings: Map<string, [number, number][]>[] = [];
  const CELL = 5 * METER;
  const cellOf = (x: number, z: number) => `${Math.round(x / CELL)},${Math.round(z / CELL)}`;

  // Each town's ribbon, kept with the ground it was laid on (groundGen):
  // made in the worker for a town built there, here for one built here or
  // whose ground has changed since. A finish only joins them.
  const ribbons = new WeakMap<Built, { ribbon: Ribbon; gen: number }>();
  const groundGen = new WeakMap<Built, number>();
  const genOf = (b: Built) => groundGen.get(b) ?? 0;
  // The roads out of the gates in the colour of the highways (roads.ts);
  // the streets in the town's own (row 2, townBuild.ts paving).
  const EXIT_TONE = new THREE.Color("#9b8260");
  const tones = new Map<string, THREE.Color>();
  const toneOf = (hex: string) => {
    let t = tones.get(hex);
    if (!t) tones.set(hex, (t = new THREE.Color(hex)));
    return t;
  };
  /** The streets' ribbons of these towns as one geometry, in steps (a town each), not yet shown. */
  function* streetSteps(towns: Built[], pause: () => void): Generator<unknown, THREE.BufferGeometry | null, undefined> {
    const list: Ribbon[] = [];
    const looks: { tone: THREE.Color; paved: boolean; exitPaved: boolean }[] = [];
    let vertices = 0;
    let indices = 0;
    for (const b of towns) {
      let r = ribbons.get(b);
      if (!r || r.gen !== genOf(b)) {
        pause();
        yield "streets";
        r = { ribbon: streetRibbon(b, ctx.groundAt), gen: genOf(b) };
        ribbons.set(b, r);
      }
      list.push(r.ribbon);
      // (An exit in the street's own colour, were they ever the same, counts as paved: as before.)
      looks.push({ tone: toneOf(b.paving), paved: b.paved, exitPaved: b.paved && b.paving === "#9b8260" });
      vertices += r.ribbon.pos.length / 3;
      indices += r.ribbon.idx.length;
    }
    pause();
    yield "streets";
    if (!vertices) return null;
    const pos = new Float32Array(vertices * 3);
    const nor = new Float32Array(vertices * 3);
    const col = new Float32Array(vertices * 3);
    const idx = vertices > 65535 ? new Uint32Array(indices) : new Uint16Array(indices);
    const c = new THREE.Color();
    let seed = 1;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    let v = 0;
    let t = 0;
    for (const [k, r] of list.entries()) {
      const look = looks[k];
      pos.set(r.pos, v * 3);
      nor.set(r.nor, v * 3);
      for (let i = 0; i < r.idx.length; i++) idx[t + i] = r.idx[i] + v;
      t += r.idx.length;
      const n = r.pos.length / 3;
      for (let i = 0; i < n; i++) {
        // Packed earth, a little uneven, worn lighter in the middle; slabs more even.
        const slab = r.exit[i] ? look.exitPaved : look.paved;
        c.copy(r.exit[i] ? EXIT_TONE : look.tone).multiplyScalar(slab ? 0.97 + rnd() * 0.05 : 0.92 + rnd() * 0.12);
        col[(v + i) * 3] = c.r;
        col[(v + i) * 3 + 1] = c.g;
        col[(v + i) * 3 + 2] = c.b;
      }
      v += n;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geometry.setAttribute("color", new THREE.BufferAttribute(col, 3));
    geometry.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
    geometry.setIndex(new THREE.BufferAttribute(idx, 1));
    return geometry;
  }
  const attachStreets = (geometry: THREE.BufferGeometry | null) => {
    if (streetMesh) {
      group.remove(streetMesh);
      streetMesh.geometry.dispose();
      streetMesh = null;
    }
    if (!geometry) return;
    streetMesh = new THREE.Mesh(geometry, streetMaterial);
    streetMesh.receiveShadow = !!ctx.shadows;
    group.add(streetMesh);
  };

  // Every town on the map: the researched ones, and one for each other place.
  const generated = new Map<string, ReturnType<typeof generatedEra>>();
  // The plans used in each of the last few years. A plan is keyed by the
  // year's highways too, so moving along the timeline made one for every
  // town and every set of highways, and kept them all. The last eight years
  // stay, so going back and forth between two years plans nothing again.
  const generatedUsed: Set<string>[] = [];
  let usedNow = new Set<string>();
  const KEEP_YEARS = BUDGET.keepYears;
  // By age and walls, and by the highways (its gates face them).
  const generatedFor = (p: TownPlace) => {
    const key = `${p.id}|${planKey(p, year)}|${ctx.roads().key}`;
    usedNow.add(key);
    let g = generated.get(key);
    if (!g) generated.set(key, (g = generatedEra(p, year, buildCtx)));
    return g;
  };
  const pruneGenerated = () => {
    generatedUsed.push(usedNow);
    usedNow = new Set();
    if (generatedUsed.length > KEEP_YEARS) generatedUsed.shift();
    for (const key of generated.keys()) if (!generatedUsed.some((s) => s.has(key))) generated.delete(key);
  };
  const realCenter = new Map<string, [number, number]>();
  for (const t of TOWNS) {
    const c = ctx.centerOf(t.id);
    if (c) realCenter.set(t.id, ctx.project(...c));
  }
  // Every other place's, for telling how far its town is before it is built.
  const placeCenter = new Map(ctx.places.map((p) => [p.id, ctx.project(p.lat, p.lon)] as const));
  // Every town standing in the year is built, near or far: from afar the
  // model layer draws it with less detail, so it looks the same as close in,
  // only simpler. Only the towns near the camera move their people.
  const REACH = 0.35;
  // Past this (30 km) new ground under a town waits until the camera comes (reground).
  const FAR = 3;
  // Each outline's box (contains()).
  const boxes = new WeakMap<[number, number][], number[]>();
  let focus: { x: number; z: number } | null = null;
  let epoch = 0;
  const cache = new Map<string, Built>();
  const allTowns = () => {
    const list: { id: string; era: Era }[] = [];
    if (!near) return list;
    const planned = new Set<string>();
    for (const t of TOWNS) {
      const era = t.eras.find((e) => year >= e.from && year < e.until);
      if (era && realCenter.has(t.id)) {
        list.push({ id: t.id, era });
        planned.add(t.id);
      }
    }
    for (const p of ctx.places) {
      if (planned.has(p.id) || (p.from != null && year < p.from)) continue;
      // A city that is no more: its ruins, as what happened to it left them.
      const ruined = RUINED[p.id]?.find((r) => year >= r.from && year < r.until);
      const fate = ruined?.fate ?? (p.until != null && year >= p.until ? p.fate : undefined);
      if (p.until != null && year >= p.until && !fate) continue;
      const base = generatedFor(p).era;
      // A researched town in years its plan doesn't cover (Jericó rebuilt) gets a generated one.
      list.push({ id: p.id, era: fate ? { ...base, id: `ruins-${fate}`, fate, razed: true, look: base.look } : base });
    }
    return list;
  };
  // What makes a town look different between two years: its era, the
  // buildings standing, the soldiers at its gates.
  const keyOf = (id: string, era: Era) =>
    `${id}|${era.id}|${guardOf(year, era.look, id)}|${era.buildings
      .filter((b) => (b.from == null || year >= b.from) && (b.until == null || year < b.until))
      .map((b) => b.id)
      .join(",")}|${era.inner.filter((w) => w.from == null || year >= w.from).length}|${ctx.roads().key}`;
  // Walls brought down go back up before anything is measured again.
  const raiseWalls = () => {
    for (const b of cache.values()) for (const w of b.wallModels) w.inst.visible = true;
  };
  const regroundOne = (b: Built) => {
    b.models.forEach((m, i) => (m.position.y = ctx.groundAt(m.position.x, m.position.z) + b.modelOff[i]));
    b.blocks.forEach((k, i) => (k.y = ctx.groundAt(k.x, k.z) + b.blockOff[i]));
    // The walls, each part with the ground at its own place along them.
    if (b.wall) regroundWall(b.wall, ctx.groundAt);
    b.epoch = epoch;
    // Close enough to the old ground for afar; built again when the camera comes.
    b.exact = false;
  };
  // How far a town reaches from its centre (streets, houses, blocks, walls,
  // the roads out of its gates), for telling which ground it stands on.
  const extents = new WeakMap<Built, number>();
  const extentOf = (b: Built) => {
    let r = extents.get(b);
    if (r !== undefined) return r;
    r = 0;
    const reach = (x: number, z: number) => (r = Math.max(r!, Math.hypot(x - b.center[0], z - b.center[1])));
    for (const st of [...b.streets, ...b.exits]) for (const [x, z] of st.points) reach(x, z);
    for (const [x, z] of b.houses) reach(x, z);
    for (const k of b.blocks) reach(k.x, k.z);
    for (const m of b.models) reach(m.position.x, m.position.z);
    for (const p of b.poly ?? []) reach(p[0], p[1]);
    // A margin for the pads and anything placed past the last point.
    r += 0.02;
    extents.set(b, r);
    return r;
  };
  const isNear = (b: Built) => !!focus && Math.hypot(b.center[0] - focus.x, b.center[1] - focus.z) < REACH;
  // Phones (memory.ts): a town past WALL_REACH (15 km) is built without its
  // walls (their geometry and relief were ~175 MB for every walled town on
  // the map), and again with them once the camera is within 14 km of it (a
  // margin: a built town's centre is its walls' middle, not the place's
  // point the first build measured from), or when a story brings them down.
  const WALL_REACH = 1.5;
  const wallsAsked = new Set<string>();
  const wallsWanted = (c: [number, number] | undefined, reach = WALL_REACH) => BUDGET.tier !== "low" || !focus || !c || Math.hypot(c[0] - focus.x, c[1] - focus.z) < reach;
  const stale = (b: Built) => (isNear(b) && (!b.exact || b.epoch !== epoch)) || (b.noWall && (wallsAsked.has(b.id) || wallsWanted(b.center, WALL_REACH - 0.1)));

  // For ?depurar: how long the last rebuild took, and each town built in it (ms).
  let lastRebuild = { ms: 0, towns: [] as [string, number][], frames: 0, restarts: 0, planMs: 0, finishMs: 0, changeMs: 0, swapMs: 0 };
  // For the benchmarks (scripts/bench-map/perf/towns.mjs), read without
  // finishing anything: the main thread's time in the towns' building
  // (planning, steps, the swap and what it calls), the longest single piece
  // of it, and how many towns were built in the worker or here.
  const work = { mainMs: 0, longest: 0, longestName: "", worker: 0, inline: 0, lastShownAt: 0, workerMs: 0, missed: 0 };
  const timeMain = (name: string, ms: number) => {
    work.mainMs += ms;
    if (ms > work.longest) {
      work.longest = ms;
      work.longestName = name;
    }
  };
  /** A task's steps, each timed as main-thread work of the towns. */
  function* timed<T>(name: string, g: Generator<unknown, T, undefined>): Generator<unknown, T, undefined> {
    for (;;) {
      const t0 = performance.now();
      const r = g.next();
      timeMain(typeof r.value === "string" ? `${name} ${r.value}` : name, performance.now() - t0);
      if (r.done) return r.value;
      yield r.value;
    }
  }
  let planMs = 0;
  // Rebuilds asked for while one was under way (?depurar).
  let restarts = 0;
  // A rebuild builds the towns that changed, the nearest first, without
  // holding the map still: in the towns' worker one town at a time (each
  // answer made into copies a batch per step on the frame budget), or here
  // step by step (frameWork.ts). The towns shown change together once all
  // are built, so what is drawn is the same as building them at once.
  // Anything that must see the new towns at once (a story's walls,
  // ?depurar) finishes it first (flush): what is left is built here then.
  type Todo = { id: string; era: Era; key: string };
  // The town being built here when a rebuild came (new ground streaming in):
  // it goes on from where it was rather than starting again, so a stream of
  // tiles can't keep a great town from ever being finished. It is regrounded
  // at the end, and built again exactly once the ground rests (stale).
  type Current = { todo: Todo; steps: Generator<unknown, Built, undefined>; epoch: number; cpu: number };
  type Job = {
    list: Todo[];
    /** To ask the worker for, nearest first. */
    todo: Todo[];
    /** To build here (no worker, or the worker couldn't). */
    inline: Todo[];
    done: Map<string, Built>;
    t0: number;
    timed: [string, number][];
    year: number;
    frames: number;
    /** The finishing task, once everything is in. */
    handle: WorkHandle | null;
    inlineHandle: WorkHandle | null;
    current: Current | null;
    finishing: boolean;
  };
  let job: Job | null = null;
  const wanted = (j: Job, t: Todo) => !j.done.has(t.id) && j.list.some((x) => x.id === t.id && x.key === t.key);
  const skipWallOf = (t: Todo) => !wallsAsked.has(t.id) && !wallsWanted(realCenter.get(t.id) ?? placeCenter.get(t.id));

  // --- The towns' worker -----------------------------------------------------
  // ?pueblos=principal builds them all here (to compare).
  const workerWanted = !!ctx.ground && !!ctx.work && typeof Worker !== "undefined" && !(typeof location !== "undefined" && new URLSearchParams(location.search).get("pueblos") === "principal");
  let worker: Worker | null = null;
  // "slow": no answer yet after a few seconds (a phone loading the map):
  // its town is built here and the next jobs too, until it answers.
  let workerState: "off" | "starting" | "slow" | "ready" | "failed" = workerWanted ? "starting" : "off";
  let workerStarted = false;
  let readyTimer = 0;
  let seq = 0;
  // The town asked of the worker (one at a time: the next is asked with its pads standing).
  type Inflight = { seq: number; todo: Todo; epoch: number; tiles: Set<string>; at: number };
  let inflight: Inflight | null = null;
  // The tiles the worker holds a copy of, and the highways it was last sent.
  const workerTiles = new Set<string>();
  let workerRoads = "";
  // Answers being made into towns (frameWork tasks), whatever job they came for.
  const unpacking = new Set<WorkHandle>();
  // For the benchmarks: the worker's last events, with the time.
  const workerLog: string[] = [];
  const note = (text: string) => {
    workerLog.push(`${Math.round(performance.now())} ${text}`);
    if (workerLog.length > 40) workerLog.shift();
  };
  const post = (m: TownsAsk, transfer: Transferable[] = []) => {
    note(`post ${m.type}${m.type === "build" ? ` ${m.id}` : ""}`);
    worker?.postMessage(m, transfer);
  };
  const workerFailed = (why: unknown) => {
    if (workerState === "failed") return;
    console.warn("towns: the worker failed, building here:", why);
    note(`failed: ${String(why)}`);
    ctx.work?.fail("towns worker", why);
    workerState = "failed";
    clearTimeout(readyTimer);
    worker?.terminate();
    worker = null;
    const j = job;
    const f = inflight;
    inflight = null;
    if (!j) return;
    if (f && wanted(j, f.todo)) j.inline.unshift(f.todo);
    j.inline.push(...j.todo);
    j.todo = [];
    continueJob(j);
  };
  const startWorker = () => {
    if (workerStarted || workerState !== "starting") return;
    workerStarted = true;
    try {
      // ?pueblos=mudo: a worker that never answers (to test building here meanwhile).
      worker = new URLSearchParams(location.search).get("pueblos") === "mudo" ? new Worker(URL.createObjectURL(new Blob([""], { type: "text/javascript" }))) : townsWorker();
    } catch (err) {
      workerFailed(err);
      return;
    }
    worker.onmessage = (e: MessageEvent<TownsAnswer>) => onAnswer(e.data);
    worker.onerror = (e) => {
      e.preventDefault?.();
      workerFailed(e.message || "error");
    };
    const g = ctx.ground!();
    const centers: Record<string, LatLon> = {};
    for (const id of [...realCenter.keys(), ...placeCenter.keys()]) {
      const c = ctx.centerOf(id);
      if (c) centers[id] = c;
    }
    post({ type: "init", meta: g.meta, wide: g.wide, detail: g.detail, centers, crowdCap: BUDGET.crowd });
    // A worker that never answers (its script never loaded): here instead.
    readyTimer = window.setTimeout(() => {
      if (workerState !== "starting") return;
      workerState = "slow";
      note("slow: no answer in 6 s");
      const j = job;
      const f = inflight;
      inflight = null;
      if (!j) return;
      if (f && wanted(j, f.todo)) j.inline.unshift(f.todo);
      continueJob(j);
    }, 6000);
  };
  // How far round a town its building asks about the ground: its outline's
  // radius 3.6 times (flocks, presses, the shore's boats) and 400 m more.
  const reachOf = (t: Todo) => {
    const poly = t.era.walls.length ? t.era.walls.map(([la, lo]) => ctx.project(la, lo)) : null;
    const c = poly ? [poly.reduce((a, p) => a + p[0], 0) / poly.length, poly.reduce((a, p) => a + p[1], 0) / poly.length] : ctx.project(...(ctx.centerOf(t.id) ?? [0, 0]));
    const r = poly ? Math.max(...poly.map(([x, z]) => Math.hypot(x - c[0], z - c[1]))) : 0;
    const reach = r * 3.6 + 400 * METER;
    return { minX: c[0] - reach, maxX: c[0] + reach, minZ: c[1] - reach, maxZ: c[1] + reach };
  };
  // The loaded tiles (ids level/key, groundOf's order) over a box in world x, z.
  const tilesOver = (box: { minX: number; maxX: number; minZ: number; maxZ: number }) => {
    const g = ctx.ground!();
    const [la0, lo0] = ctx.unproject(box.minX, box.minZ);
    const [la1, lo1] = ctx.unproject(box.maxX, box.maxZ);
    const lat = [Math.min(la0, la1), Math.max(la0, la1)];
    const lon = [Math.min(lo0, lo1), Math.max(lo0, lo1)];
    const out: { id: string; level: TileLevel; key: string; ground: FineGround }[] = [];
    for (const [level, map] of [["ultra", g.ultra], ["fine", g.fine]] as const)
      for (const [key, ground] of map) {
        const gr = ground.grid;
        if (gr.lon[1] < lon[0] || gr.lon[0] > lon[1] || gr.lat[1] < lat[0] || gr.lat[0] > lat[1]) continue;
        out.push({ id: `${level}/${key}`, level, key, ground });
      }
    return out;
  };
  /** Asks the worker for the job's next town, with the ground near it and the pads standing. */
  const sendNext = (j: Job) => {
    if (inflight || !worker || j !== job) return;
    const t = j.todo.shift();
    if (!t) return;
    const t0 = performance.now();
    const g = ctx.ground!();
    const roads = ctx.roads();
    if (roads.key !== workerRoads) {
      workerRoads = roads.key;
      post({ type: "roads", key: roads.key, list: roads.list });
    }
    // Tiles the scene has let go are dropped there too.
    const loaded = new Set<string>();
    for (const k of g.ultra.keys()) loaded.add(`ultra/${k}`);
    for (const k of g.fine.keys()) loaded.add(`fine/${k}`);
    const gone = [...workerTiles].filter((id) => !loaded.has(id));
    if (gone.length) {
      for (const id of gone) workerTiles.delete(id);
      post({ type: "drop", ids: gone });
    }
    const tiles = tilesOver(reachOf(t));
    const add: TileData[] = [];
    for (const x of tiles)
      if (!workerTiles.has(x.id)) {
        workerTiles.add(x.id);
        add.push({ level: x.level, key: x.key, base: x.ground.base.slice() });
      }
    inflight = { seq: ++seq, todo: t, epoch, tiles: new Set(tiles.map((x) => x.id)), at: performance.now() };
    post(
      { type: "build", seq: inflight.seq, id: t.id, era: t.era, year: j.year, skipWall: skipWallOf(t), tiles: tiles.map((x) => x.id), add, pads: [...padMirror], relief: g.relief, monuments: [...monumentCache.keys()] },
      add.map((a) => a.base.buffer as ArrayBuffer)
    );
    timeMain("towns ask", performance.now() - t0);
  };
  function* unpackSteps(f: Inflight, a: Extract<TownsAnswer, { type: "built" }>): Generator<unknown, void, undefined> {
    const b = yield* unpackBuiltSteps(a.data, ctx.groundAt, f.todo.id);
    b.key = f.todo.key;
    b.epoch = f.epoch;
    ribbons.set(b, { ribbon: a.ribbon, gen: 0 });
    work.worker++;
    work.workerMs += a.ms;
    const j = job;
    if (j && wanted(j, f.todo)) {
      j.timed.push([f.todo.id, Math.round(a.ms)]);
      j.done.set(f.todo.id, b);
      j.frames++;
    }
    yield `${f.todo.id} unpacked`;
  }
  const onAnswer = (a: TownsAnswer) => {
    const t0 = performance.now();
    note(`got ${a?.type}${a?.type === "built" ? ` ${a.data.id} ${Math.round(a.ms)} ms` : a?.type === "failed" ? ` ${a.error.slice(0, 200)}` : ""}`);
    if (a.type === "ready") {
      if (workerState === "starting" || workerState === "slow") workerState = "ready";
      clearTimeout(readyTimer);
      return;
    }
    const f = inflight;
    // An answer to a town given up (built here meanwhile): nothing to do.
    if (!f || f.seq !== a.seq) return;
    inflight = null;
    const j = job;
    if (a.type === "failed") {
      // Built here instead; a town that fails here too is left out.
      ctx.work?.fail(`towns worker ${f.todo.id}`, a.error);
      if (j && wanted(j, f.todo)) j.inline.push(f.todo);
    } else {
      // The ground it asked about outside the tiles it was given, where the
      // scene has one: it would differ from a town built here. Built here.
      const box = a.asked;
      const missed = Number.isFinite(box.minX) && tilesOver(box).some((x) => !f.tiles.has(x.id));
      if (missed) {
        work.missed++;
        if (j && wanted(j, f.todo)) j.inline.push(f.todo);
      } else if (j && wanted(j, f.todo)) {
        // Its pads, as building it here would have set them (and the next
        // town is asked with them standing).
        buildCtx.setPads(f.todo.id, a.data.padsIn);
        for (const [key, g] of a.monuments) if (!monumentCache.has(key)) monumentCache.set(key, geometryFrom(g));
        const name = `towns unpack ${f.todo.id}`;
        const h = ctx.work!.add(name, timed(name, unpackSteps(f, a)), {
          onDone: () => {
            unpacking.delete(h);
            if (job) continueJob(job);
          },
        });
        unpacking.add(h);
      }
    }
    timeMain("towns answer", performance.now() - t0);
    if (j) continueJob(j);
  };

  /** The job goes on: the next town asked, the towns to build here started, the finish once all are in. */
  const continueJob = (j: Job) => {
    if (j !== job) return;
    if (worker && workerState !== "slow") sendNext(j);
    else if (j.todo.length) {
      j.inline.push(...j.todo);
      j.todo = [];
    }
    if ((j.inline.length || j.current) && !j.inlineHandle) {
      const steps = timed("towns", inlineSteps(j));
      if (ctx.work) j.inlineHandle = ctx.work.add("towns", steps, { onDone: () => ((j.inlineHandle = null), continueJob(j)) });
      else {
        runAll(steps);
        j.inlineHandle = null;
      }
    }
    if (j.finishing || j.todo.length || j.inline.length || j.current || j.inlineHandle || inflight || unpacking.size) return;
    j.finishing = true;
    const steps = timed("towns", finishSteps(j));
    if (ctx.work) j.handle = ctx.work.add("towns", steps);
    else runAll(steps);
  };
  const stopJob = () => {
    job?.handle?.cancel();
    job?.inlineHandle?.cancel();
    job = null;
  };
  const rebuild = () => {
    // Towns a rebuild still under way has built already are kept, if still
    // wanted: a new ground (tiles streaming in) only regrounds those away
    // from the focus, as it would have done had they been built at once.
    const carried = job?.done ?? new Map<string, Built>();
    const going = job?.current ?? null;
    if (job) {
      job.handle?.cancel();
      job.inlineHandle?.cancel();
      restarts++;
    }
    const tPlan = performance.now();
    const list = allTowns().map((t) => ({ ...t, key: keyOf(t.id, t.era) }));
    planMs = Math.round(performance.now() - tPlan);
    timeMain("plan", performance.now() - tPlan);
    const done = new Map<string, Built>();
    const todo = list.filter((t) => {
      const c = carried.get(t.id);
      if (c && c.key === t.key && (c.epoch === epoch || !isNear(c))) {
        done.set(t.id, c);
        return false;
      }
      const b = cache.get(t.id);
      return !b || b.key !== t.key || stale(b);
    });
    const at = (t: { id: string }) => {
      const c = realCenter.get(t.id) ?? cache.get(t.id)?.center;
      return focus && c ? Math.hypot(c[0] - focus.x, c[1] - focus.z) : Infinity;
    };
    todo.sort((a, b) => at(a) - at(b));
    // The town in the worker comes from there, if it is still wanted as it was.
    const asked = inflight && todo.find((t) => t.id === inflight!.todo.id && t.key === inflight!.todo.key);
    if (asked) todo.splice(todo.indexOf(asked), 1);
    // The town half built here goes on first, if it is still wanted as it was.
    const keep = going && todo.find((t) => t.id === going.todo.id && t.key === going.todo.key);
    if (keep) todo.splice(todo.indexOf(keep), 1);
    job = { list, todo, inline: [], done, t0: performance.now(), timed: [], year, frames: 0, handle: null, inlineHandle: null, current: keep ? going : null, finishing: false };
    if (todo.length) startWorker();
    continueJob(job);
  };
  /** Builds the job's towns to be built here, step by step. */
  function* inlineSteps(j: Job): Generator<unknown, void, undefined> {
    for (;;) {
      if (!j.current) {
        const t = j.inline.shift();
        if (!t) break;
        // The ground it is built on: a change while it is built is caught when it is shown.
        j.current = { todo: t, epoch, cpu: 0, steps: buildEraSteps(t.id, t.era, j.year, buildCtx, skipWallOf(t)) };
      }
      const c = j.current;
      const t1 = performance.now();
      let r: IteratorResult<unknown, Built>;
      try {
        r = c.steps.next();
      } catch (err) {
        // A town that fails to build is left out, not retried at every
        // rebuild (its generator is closed now): the others go on.
        if (ctx.work) ctx.work.fail(`towns ${c.todo.id}`, err);
        else console.error(`towns: ${c.todo.id} failed`, err);
        j.current = null;
        continue;
      }
      c.cpu += performance.now() - t1;
      if (r.done) {
        // Stored before yielding: a rebuild that cancels this job at the
        // yield must find the town done, not carry a finished generator on.
        const b = r.value;
        j.current = null;
        j.timed.push([c.todo.id, Math.round(c.cpu)]);
        work.inline++;
        b.key = c.todo.key;
        b.epoch = c.epoch;
        j.done.set(c.todo.id, b);
        j.frames++;
        yield `${c.todo.id} done`;
        continue;
      }
      // Named for ?depurar's slowest steps: the town and the part just built.
      yield `${c.todo.id} ${r.value}`;
    }
  }
  // A year change waiting for the timeline to rest (setYear).
  let lastYearAt = -Infinity;
  let settleTimer = 0;
  let settleSince = 0;
  const SETTLE_MAX_MS = 1500;
  const settle = () => {
    clearTimeout(settleTimer);
    settleTimer = 0;
    settleSince = 0;
    rebuild();
    if (near) pruneGenerated();
  };
  /** A rebuild still under way (or waiting for the timeline to rest) is finished now: what the worker hasn't built is built here. */
  const flush = () => {
    if (settleTimer) settle();
    const j = job;
    if (!j) return;
    const t0 = performance.now();
    if (inflight && wanted(j, inflight.todo)) j.inline.unshift(inflight.todo);
    inflight = null;
    j.inline.push(...j.todo);
    j.todo = [];
    for (const h of [...unpacking]) h.drain();
    if (j.inlineHandle) j.inlineHandle.drain();
    else if (j.inline.length || j.current) runAll(inlineSteps(j));
    j.inlineHandle = null;
    continueJob(j);
    j.handle?.drain();
    timeMain("towns flush", performance.now() - t0);
  };
  /** As flush, with this town's walls built even if it was built without them (a story brings them down). */
  const flushWalls = (id: string) => {
    flush();
    if (BUDGET.tier !== "low" || wallsAsked.has(id)) return;
    wallsAsked.add(id);
    if (built.some((b) => b.id === id && b.noWall)) {
      rebuild();
      flush();
    }
  };
  // The new towns' streets as crossing cells (walkers turn at crossings).
  const crossingsOf = (b: Built) => {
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
   * Shows the job's towns: the heavy part (regrounding, the great buildings'
   * and the streets' meshes) in steps, out of sight; then everything swapped
   * in one step, so no frame shows new streets under old houses.
   */
  const tinted = new WeakSet<Built>();
  // ?tinte=0: the houses as modelled, without their land's palette (to compare).
  const tintOff = typeof location !== "undefined" && new URLSearchParams(location.search).get("tinte") === "0";

  // --- [crowds hook, #13] The crowds on the GPU ---------------------------------
  // A town's crowd is handed to the GPU the first time the camera comes near
  // it (its ground worked out on the frame budget, then its passes made and
  // run once there, so their pipelines aren't made inside a frame). Its
  // copies are `driven` from the swap on, so the models' layer leaves their
  // places to the passes; a town not yet handed over stands still, as one
  // out of reach always did.
  const gpuCrowds = ctx.crowds && ctx.ground ? ctx.crowds : null;
  type CrowdEntry = { gpu: GpuTownCrowd | null; making: WorkHandle | null; epoch: number; patch: GroundPatch | null };
  const crowdEntries = new Map<Built, CrowdEntry>();
  const syncCrowds = (next: Built[]) => {
    if (!gpuCrowds) return;
    const keep = new Set(next);
    for (const [b, e] of crowdEntries)
      if (!keep.has(b)) {
        e.making?.cancel();
        e.gpu?.dispose();
        crowdEntries.delete(b);
      }
    for (const b of next) if (b.crowd) for (const m of b.crowd.all) m.driven = true;
  };
  /** The box the crowd walks in (its streets, and room for the groups beside them). */
  const crowdBox = (b: Built) => {
    const { xs, zs } = b.crowd!.brain.net;
    let minX = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxZ = -Infinity;
    for (let i = 0; i < xs.length; i++) {
      minX = Math.min(minX, xs[i]);
      maxX = Math.max(maxX, xs[i]);
      minZ = Math.min(minZ, zs[i]);
      maxZ = Math.max(maxZ, zs[i]);
    }
    const pad = 12 * METER;
    return { minX: minX - pad, minZ: minZ - pad, maxX: maxX + pad, maxZ: maxZ + pad };
  };
  let crowdSeed = 1;
  function* crowdGroundSteps(b: Built, e: CrowdEntry): Generator<unknown, void, undefined> {
    const g = ctx.ground!();
    const relief = g.relief || 1;
    const epochNow = b.epoch;
    // A new epoch often leaves this town's ground as it was (tiles came
    // elsewhere): the patch it has is checked first, at points along its
    // streets and at its raised surfaces' middles.
    if (e.gpu && e.patch) {
      const old = e.patch;
      const { xs, zs } = b.crowd!.brain.net;
      const [cx, cz] = b.center;
      let same = true;
      for (let k = 0; k < 48 && same; k++) {
        const i = Math.floor(((k + 0.5) / 48) * xs.length);
        same = Math.abs(patchAt(old, xs[i] - cx, zs[i] - cz) * relief - ctx.groundAt(xs[i], zs[i])) <= 0.01 * METER;
      }
      if (same) {
        e.epoch = epochNow;
        return;
      }
      yield "crowd ground";
    }
    const patch = yield* groundPatchSteps({ meta: g.meta, project: ctx.project, groundAt: ctx.groundAt, relief, center: b.center, box: crowdBox(b), seed: crowdSeed++ });
    const raisedGround = b.raised.map((r) => ctx.groundAt(r.x, r.z) / relief);
    yield "crowd ground";
    e.epoch = epochNow;
    e.patch = patch;
    if (e.gpu) e.gpu.setGround(patch, raisedGround);
    else e.gpu = gpuCrowds!.add({ crowd: b.crowd!, center: b.center, patch, raised: b.raised, raisedGround });
  }
  /** Steps a town's crowd on the GPU (handing it over first); true while it walks. */
  const crowdOnGpu = (b: Built, dt: number) => {
    let e = crowdEntries.get(b);
    if (!e) crowdEntries.set(b, (e = { gpu: null, making: null, epoch: -1, patch: null }));
    // New ground under it since its patch was made: made again (it walks on the old one meanwhile).
    if (!e.making && e.epoch !== b.epoch && b.crowd!.brain.people.count > 0) {
      const entry = e;
      if (!ctx.work) runAll(crowdGroundSteps(b, entry));
      else {
        const handle: WorkHandle = ctx.work.add(`crowd ${b.id}`, crowdGroundSteps(b, entry), {
          priority: 1,
          onDone: () => {
            if (entry.making === handle) entry.making = null;
          },
        });
        e.making = handle;
      }
    }
    if (!e.gpu) return false;
    e.gpu.step(dt, ctx.ground!().relief || 1);
    return true;
  };
  function* finishSteps(j: Job): Generator<unknown, void, undefined> {
    let cpu = 0;
    let t = performance.now();
    const pause = () => {
      cpu += performance.now() - t;
      t = performance.now();
    };
    // (A town that failed to build is left out.)
    const next = j.list.map((x) => j.done.get(x.id) ?? cache.get(x.id)).filter((b): b is Built => !!b);
    for (const b of next)
      if (b.epoch !== epoch) {
        regroundOne(b);
        pause();
        yield "finish";
      }
    // [palette hook, row 2] The houses' plaster and roof in their land's
    // colours (cityProfiles.ts houseTint), once per town built, here on the
    // main thread for a town from the worker or built here alike.
    for (const b of next)
      if (!tintOff && !tinted.has(b)) {
        tinted.add(b);
        for (const m of b.models) m.tint = houseTint(m.model, b.id, m.position.x, m.position.z);
      }
    const nextCrossings: Map<string, [number, number][]>[] = [];
    for (const b of next) {
      nextCrossings.push(crossingsOf(b));
      pause();
      yield "finish";
    }
    const allBlocks = next.flatMap((b) => b.blocks);
    const monuments = yield* monumentSteps(allBlocks.filter((k) => k.monument), pause);
    const streetGeometry = yield* streetSteps(next, pause);
    // The blocks worked out before the swap, put on screen in it.
    const showBlocks = yield* blockLayer.prepareSteps(allBlocks.filter((k) => !k.monument));
    // The swap, at once.
    const tFinish = performance.now();
    if (job === j) job = null;
    raiseWalls();
    for (const x of j.list) {
      const fresh = j.done.get(x.id);
      if (!fresh) continue;
      const old = cache.get(x.id);
      if (old && old !== fresh) dropWall(old);
      cache.set(x.id, fresh);
    }
    built = next;
    // On phones (memory.ts) only the towns standing now are kept: going back
    // to a year builds its towns again rather than holding every town seen.
    if (BUDGET.tier === "low") {
      const standing = new Set(j.list.map((x) => x.id));
      for (const [id, b] of cache)
        if (!standing.has(id)) {
          dropWall(b);
          cache.delete(id);
        }
    }
    crossings = nextCrossings;
    keepPads(new Map(built.map((b) => [b.id, b.pads])));
    showBlocks();
    attachMonuments(monuments);
    drawWalls();
    applyFall();
    attachStreets(streetGeometry);
    syncCrowds(next);
    const tChange = performance.now();
    onChange(built.flatMap((b) => b.models));
    const end = performance.now();
    pause();
    work.lastShownAt = end;
    lastRebuild = { ms: Math.round(end - j.t0), towns: j.timed.sort((a, b) => b[1] - a[1]), frames: j.frames, restarts, planMs, finishMs: Math.round(cpu - (end - tFinish)), changeMs: Math.round(end - tChange), swapMs: Math.round(tChange - tFinish) };
  }


  return {
    group,
    /** Is this spot inside a built town's walls (or near its middle, for an open town)? */
    /**
     * The towns built now, for their farmland (farmland.ts): middle, radius,
     * outline, the streets out of their gates and what they set down outside
     * (threshing floors, presses, folds, the well), which no field covers.
     */
    countryside() {
      const SPOTS: Record<string, number> = { "threshing-floor": 14, "olive-press": 9, "wine-press": 9, sheepfold: 12, well: 8, cart: 5 };
      return built.map((b) => ({
        id: b.id,
        key: b.key,
        x: b.center[0],
        z: b.center[1],
        r: b.poly ? Math.max(...b.poly.map(([x, z]) => Math.hypot(x - b.center[0], z - b.center[1]))) : 60 * METER,
        poly: b.poly,
        open: b.open,
        razed: b.razed,
        exits: b.exits.map((e) => ({ points: e.points, width: e.width })),
        spots: b.models.filter((m) => SPOTS[m.model] != null).map((m) => [m.position.x, m.position.z, SPOTS[m.model] * METER] as [number, number, number]),
      }));
    },
    contains(x: number, z: number) {
      return built.some((b) => {
        if (!b.poly) return false;
        // A box first: asked thousands of times a frame by the plants.
        let box = boxes.get(b.poly);
        if (!box) boxes.set(b.poly, (box = b.poly.reduce((m, [px, pz]) => [Math.min(m[0], px), Math.min(m[1], pz), Math.max(m[2], px), Math.max(m[3], pz)], [Infinity, Infinity, -Infinity, -Infinity])));
        return x > box[0] && z > box[1] && x < box[2] && z < box[3] && inside(x, z, b.poly);
      });
    },
    /** Brings a town's walls down: seconds since they gave way, or null standing. */
    fall(id: string, since: number | null) {
      flushWalls(id);
      if (fallen.get(id) === (since ?? undefined)) return;
      if (since != null) fallen.set(id, since);
      else fallen.delete(id);
      applyFall();
    },
    /**
     * A town's walls as pieces to break (debris.ts): each stretch, tower and
     * gate with its size, when it gives way and which way is out. Not the
     * part with Rahab's house, which stood.
     */
    breakables(id: string, color: string): Breakable[] {
      flushWalls(id);
      const b = built.find((t) => t.id === id);
      if (!b) return [];
      // Each stretch of wall (~10 m) and each tower, at the ground under it.
      const out: Breakable[] = (b.wall?.pieces ?? []).map((p) => ({ ...p, color }));
      for (const { inst: p, delay } of b.wallModels) {
        const m = MODELS[p.model].meters;
        const st = p.stretch ?? [1, 1, 1];
        out.push({ x: p.position.x, z: p.position.z, y: p.position.y, yaw: p.yaw, w: m[0] * st[0] * p.scale, h: m[1] * st[1] * p.scale, d: m[2] * st[2] * p.scale, delay, out: [Math.sin(p.yaw), Math.cos(p.yaw)], color });
      }
      return out;
    },
    /** A built town's wall, as world x, z points (none when it isn't built). */
    outline: (id: string) => (flush(), built).find((b) => b.id === id)?.poly ?? null,
    /**
     * What each built town takes on the ground, for what grows round it
     * (read only): its outline, middle, the great buildings' and pools'
     * footprints (half sizes, turned by yaw) and its houses (fields are farmland.ts).
     */
    layouts: () => built.map((b) => ({ id: b.id, outline: b.poly, center: b.center, taken: b.taken, houses: b.houses })),
    /**
     * Where smoke rises in the towns near the camera: a few bread ovens in
     * each town, a campfire in each camp. Key changes when the set changes.
     */
    hearths() {
      const out: { x: number; z: number; camp: boolean }[] = [];
      for (const b of built) {
        if (!isNear(b)) continue;
        const camp = cache.get(b.id)?.models.some((m) => m.model === "tent") ?? false;
        if (camp) out.push({ x: b.center[0], z: b.center[1], camp: true });
        const step = Math.max(1, Math.floor(b.houses.length / 5));
        for (let i = 0; i < b.houses.length && out.length < 40; i += step) out.push({ x: b.houses[i][0], z: b.houses[i][1], camp: false });
      }
      return out;
    },
    /** The towns built at real size now (their symbols step aside). */
    standing: () => new Set(built.map((b) => b.id)),
    /** Where the camera looks: the towns within reach are built. */
    setFocus(x: number, z: number) {
      focus = { x, z };
      if (near && !job && built.some(stale)) rebuild();
      wallDetail();
    },
    onModels(fn: (models: ModelInstance[]) => void) {
      onChange = fn;
    },
    /** The blocks built now (great buildings drawn in code, pools): the name tags find them here (inspect.ts). */
    blocks: () => built.flatMap((b) => b.blocks),
    /** Where a person stands here: the ground, or a town's platform, court or step under them. */
    surfaceAt(x: number, z: number) {
      let y = -Infinity;
      for (const b of built) if (Math.hypot(x - b.center[0], z - b.center[1]) < 3000 * METER) y = Math.max(y, b.surfaceAt(x, z));
      return y;
    },
    setYear(y: number) {
      if (y === year) return;
      year = y;
      // Years coming fast (the timeline dragged): the towns wait for it to
      // rest (BUDGET.settleMs), or at most SETTLE_MAX_MS while it keeps
      // moving. Ten years scrubbed through used to start ten rebuilds, each
      // holding the last one's towns while it built: the peak that made iOS
      // reload the page. A single change still builds at once.
      const now = performance.now();
      const quick = now - lastYearAt < BUDGET.settleMs;
      lastYearAt = now;
      clearTimeout(settleTimer);
      settleTimer = 0;
      if (quick && now - (settleSince || now) < SETTLE_MAX_MS) {
        settleSince ||= now;
        // The rebuild under way is for a year already gone.
        stopJob();
        settleTimer = window.setTimeout(settle, BUDGET.settleMs);
        return;
      }
      settle();
    },
    /** Hidden in Hoy. */
    setShown(on: boolean) {
      if (on === near) return;
      near = on;
      rebuild();
    },
    /** Moves the people and the flocks (seconds since the last call). */
    tick(dt: number) {
      if (!near || !focus) return false;
      let moved = false;
      built.forEach((b, bi) => {
        // Only the towns near where the camera looks: the others stand still.
        if (Math.hypot(b.center[0] - focus!.x, b.center[1] - focus!.z) > REACH) return;
        if (b.crowd) {
          if (gpuCrowds) {
            if (crowdOnGpu(b, dt)) moved = true;
          } else if (b.crowd.step(dt, b.surfaceAt)) moved = true;
        }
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
              const others = crossings[bi]?.get(cellOf(px, pz))?.filter(([s]) => s !== w.street);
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
            w.inst.position.set(x, ctx.groundAt(x, z), z);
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
            p.set(nx, ctx.groundAt(nx, nz), nz);
            // Wandering a little as they go.
            w.heading += (Math.random() - 0.5) * dt * 0.6;
            if (w.range !== Infinity && Math.random() < dt * 0.15) w.wait = 2 + Math.random() * 5;
          }
          w.inst.yaw = w.heading;
          moved = true;
        }
      });
      return moved;
    },
    /**
     * For the walk: whether a body of radius r (world units) at x, z would be
     * inside a house, a great building, a wall or a tower (a gate lets
     * people through, its sides don't).
     */
    blocked(x: number, z: number, r: number) {
      const inBox = (cx: number, cz: number, yaw: number, hw: number, hd: number) => {
        const dx = x - cx;
        const dz = z - cz;
        const lx = dx * Math.cos(yaw) - dz * Math.sin(yaw);
        const lz = dx * Math.sin(yaw) + dz * Math.cos(yaw);
        return Math.abs(lx) < hw + r && Math.abs(lz) < hd + r;
      };
      for (const b of built) {
        if (Math.hypot(b.center[0] - x, b.center[1] - z) > 0.3) continue;
        for (const [hx, hz] of b.houses) if (Math.abs(hx - x) < 5 * METER && Math.abs(hz - z) < 5 * METER && Math.hypot(hx - x, hz - z) < 3.4 * METER + r) return true;
        // Not the footings: low, under what stands on them (and a gate's passage).
        for (const k of b.blocks) if (k.kind !== KIND.footing && (!k.monument || k.monument.height > 1.5)) if (Math.abs(k.x - x) < k.w + k.d && Math.abs(k.z - z) < k.w + k.d && inBox(k.x, k.z, k.yaw, k.w / 2, k.d / 2)) return true;
        if (b.wall && wallBlocks(b.wall.collider, x, z, r)) return true;
        for (const m of [...b.wallModels.map((w) => w.inst), ...(b.wallHouse ? [b.wallHouse] : [])]) {
          const p = m.position;
          if (Math.abs(p.x - x) > 0.004 || Math.abs(p.z - z) > 0.004) continue;
          const size = MODELS[m.model]?.meters ?? [10, 10, 8];
          const sx = (m.stretch?.[0] ?? 1) * m.scale;
          if (m.model === "city-gate") {
            // The two sides of the gate, the way through between them.
            const half = (size[0] * sx * METER) / 2;
            const along = Math.cos(m.yaw);
            const across = -Math.sin(m.yaw);
            for (const side of [-1, 1])
              if (inBox(p.x + along * side * half * 0.7, p.z + across * side * half * 0.7, m.yaw, half * 0.3, (size[2] * METER) / 2)) return true;
            continue;
          }
          if (inBox(p.x, p.z, m.yaw, (size[0] * sx * METER) / 2, (size[2] * m.scale * METER) / 2)) return true;
        }
      }
      return false;
    },
    /** For the walk: the street point nearest x, z in a town close by, if any. */
    streetNear(x: number, z: number) {
      flush();
      let best: [number, number] | null = null;
      let bd = 0.02;
      for (const b of built)
        for (const st of b.streets)
          for (const [px, pz] of st.points) {
            const d = Math.hypot(px - x, pz - z);
            if (d < bd) {
              bd = d;
              best = [px, pz];
            }
          }
      return best;
    },
    /** For the benchmarks: the towns' main-thread time so far, without finishing anything. */
    workStats: () => ({ ...work, longest: Math.round(work.longest * 10) / 10, mainMs: Math.round(work.mainMs), workerMs: Math.round(work.workerMs), workerState, asking: inflight?.todo.id ?? null, unpacking: unpacking.size, log: workerLog.slice(-12) }),
    /**
     * For ?depurar: the worker's copy of the ground (townGround.ts) made
     * here from the same tiles, pads and relief, against the scene's own
     * ground at points round a town: the largest difference (world units)
     * and the points where water differs.
     */
    groundCheck(id: string, points = 4000) {
      if (!ctx.ground) return null;
      const t = allTowns().find((x) => x.id === id);
      if (!t) return null;
      const box = reachOf({ ...t, key: "" });
      const g = ctx.ground();
      const copy = townGround(g.meta, g.wide, g.detail);
      const tiles = tilesOver(box);
      copy.set({ tiles: tiles.map((x) => x.id), add: tiles.map((x) => ({ level: x.level, key: x.key, base: x.ground.base })), pads: [...padMirror], relief: g.relief });
      let ground = 0;
      let base = 0;
      let water = 0;
      for (let i = 0; i < points; i++) {
        const x = box.minX + Math.random() * (box.maxX - box.minX);
        const z = box.minZ + Math.random() * (box.maxZ - box.minZ);
        ground = Math.max(ground, Math.abs(copy.groundAt(x, z) - ctx.groundAt(x, z)));
        base = Math.max(base, Math.abs(copy.baseGroundAt(x, z) - ctx.baseGroundAt(x, z)));
        if (copy.waterAt(x, z) !== ctx.waterAt(x, z)) water++;
      }
      return { tiles: tiles.length, ground, base, water };
    },
    resetLongest() {
      work.longest = 0;
      work.longestName = "";
    },
    /**
     * For the benchmarks: each town shown now, hashed (without finishing
     * anything): `layout` its models' kinds and places on the map, streets,
     * exits, houses, blocks, pads and crowd; `heights` how high each stands;
     * `wall` its wall's mesh. Equal hashes, the same towns.
     */
    fingerprint() {
      const hash = (text: string) => {
        let x = 2166136261;
        for (let i = 0; i < text.length; i++) x = Math.imul(x ^ text.charCodeAt(i), 16777619);
        return (x >>> 0).toString(36);
      };
      const f = (n: number | undefined) => (n == null ? "-" : String(n));
      const towns: Record<string, { models: number; layout: string; heights: string; wall: string; crowd: number }> = {};
      const all: string[] = [];
      for (const b of built) {
        const layout: string[] = [];
        const heights: string[] = [];
        for (const m of b.models) {
          if (m.dynamic) {
            layout.push(m.model);
            continue;
          }
          layout.push(`${m.model} ${f(m.position.x)} ${f(m.position.z)} ${f(m.yaw)} ${f(m.scale)} ${m.stretch?.map(f).join(",") ?? ""} ${m.tilt?.map(f).join(",") ?? ""}`);
          heights.push(f(Math.round(m.position.y * 1e7)));
        }
        for (const st of [...b.streets, ...b.exits]) layout.push(`st ${f(st.width)} ${st.points.map(([x, z]) => `${f(x)},${f(z)}`).join(" ")}`);
        layout.push(`houses ${b.houses.map(([x, z]) => `${f(x)},${f(z)}`).join(" ")}`);
        for (const k of b.blocks) {
          layout.push(`bl ${k.part} ${f(k.x)} ${f(k.z)} ${f(k.w)} ${f(k.d)} ${f(k.yaw)} ${k.color} ${f(k.kind)} ${k.monument ? `${k.monument.id} ${k.monument.height} ${k.monument.slope}` : ""}`);
          heights.push(`${f(Math.round(k.y * 1e7))} ${f(Math.round(k.h * 1e7))}`);
        }
        for (const p of b.pads) layout.push(`pad ${f(p.x)} ${f(p.z)} ${f(p.hw)} ${f(p.hd)} ${f(p.yaw)} ${f(p.y)} ${f(p.limit)}`);
        for (const a of b.crowd?.agents ?? []) layout.push(`ag ${a.role} ${a.home} ${f(a.speed)} ${f(a.lane)} ${a.members.map((m) => `${m.inst.model}/${m.behind}/${m.side}`).join(" ")}`);
        const wall: string[] = [];
        if (b.wall) {
          const pos = b.wall.geometry.getAttribute("position").array as Float32Array;
          let sum = 0;
          for (let i = 0; i < pos.length; i++) sum += pos[i] * ((i % 7) + 1);
          wall.push(`${pos.length} ${b.wall.detailStart} ${b.wall.pieces.length} ${b.wall.gates.map((g) => `${f(g.x)},${f(g.z)}`).join(" ")} ${Math.round(sum)}`);
        }
        const t = { models: b.models.length, layout: hash(layout.join("\n")), heights: hash(heights.join("\n")), wall: hash(wall.join("\n")), crowd: b.crowd?.agents.length ?? 0 };
        towns[b.id] = t;
        all.push(`${b.id} ${t.layout}`);
      }
      const meshSum = (m: THREE.Mesh | null) => {
        if (!m) return "none";
        const pos = m.geometry.getAttribute("position").array as Float32Array;
        let sum = 0;
        for (let i = 0; i < pos.length; i++) sum += Math.round(pos[i] * 1e5) * ((i % 7) + 1);
        return `${pos.length}:${sum}`;
      };
      return { all: hash(all.join("\n")), towns, streets: meshSum(streetMesh), monuments: meshSum(monumentMesh), building: !!job };
    },
    /** For ?depurar: the last rebuild's time and the towns built in it, slowest first (ms). */
    rebuildStats: () => (flush(), lastRebuild),
    /** For the benchmarks: the last rebuild's numbers, finishing nothing. */
    lastRebuild: () => lastRebuild,
    /** For the benchmarks' settle wait: a rebuild under way (here or in the worker) or waiting for the timeline to rest. */
    busy: () => !!job || !!inflight || unpacking.size > 0 || !!settleTimer,
    /** For ?depurar: how a town's streets hold together (parts, share of the largest, gates that reach the market). */
    network: (id: string) => (flush(), built).find((t) => t.id === id)?.network ?? null,
    /** For ?depurar: a town's walls (gates, pieces, triangles) and its mesh. */
    wall(id: string) {
      flush();
      const b = built.find((t) => t.id === id);
      return b?.wall ? { ...b.wall, mesh: wallMeshes.get(b) ?? null, houseModel: b.wallHouse ?? null } : null;
    },
    /** For ?depurar: a town's streets and the roads out of its gates. */
    streets: (id: string) => {
      flush();
      const b = built.find((t) => t.id === id);
      return b ? { streets: b.streets, exits: b.exits } : null;
    },
    /** For ?depurar: the crowds on the GPU (their ground's grid and how far it is from the CPU's, people, arrivals read back). */
    crowds: () => Object.fromEntries([...crowdEntries].map(([b, e]) => [b.id, e.gpu?.report() ?? (e.making ? "making" : "waiting")])),
    /**
     * For ?depurar: a town's crowd watched for `seconds` (every half second):
     * how many walk and how fast, how close they come to each other, how far
     * their feet are from the CPU's surface, how far a group keeps from its
     * leader and how many trips begin, to compare the GPU's stepping with
     * the CPU's (`?gente=cpu`) by their statistics.
     */
    async crowdStats(id: string, seconds = 60) {
      flush();
      const b = built.find((t) => t.id === id);
      if (!b?.crowd) return null;
      const brain = b.crowd.brain;
      const p = brain.people;
      const leaders = p.inst;
      const N = leaders.length;
      const trips0 = brain.trips();
      let last = leaders.map((i) => [i.position.x, i.position.z]);
      const speeds: number[] = [];
      const nearest: number[] = [];
      const feet: number[] = [];
      const groups: number[] = [];
      let walking = 0;
      let samples = 0;
      let close = 0;
      const t0 = performance.now();
      while (performance.now() - t0 < seconds * 1000) {
        await new Promise((r) => setTimeout(r, 500));
        samples++;
        const now = leaders.map((i) => [i.position.x, i.position.z]);
        for (let k = 0; k < N; k++) {
          const d = Math.hypot(now[k][0] - last[k][0], now[k][1] - last[k][1]) / METER;
          if (d > 0.05) {
            walking++;
            speeds.push(d / 0.5);
          }
          let best = Infinity;
          for (let j = 0; j < N; j++) if (j !== k) best = Math.min(best, Math.hypot(now[k][0] - now[j][0], now[k][1] - now[j][1]));
          nearest.push(best / METER);
          if (best < 0.4 * METER) close++;
          for (let m = p.memberStart[k]; m < p.memberStart[k + 1]; m++) groups.push(Math.hypot(p.memberInst[m].position.x - now[k][0], p.memberInst[m].position.z - now[k][1]) / METER);
        }
        for (const inst of b.crowd.all) feet.push(Math.abs(inst.position.y - b.surfaceAt(inst.position.x, inst.position.z)) / METER);
        last = now;
      }
      const q = (a: number[], f: number) => {
        if (!a.length) return null;
        const s = a.slice().sort((x, y) => x - y);
        return Math.round(s[Math.min(s.length - 1, Math.floor(f * s.length))] * 1000) / 1000;
      };
      const mean = (a: number[]) => (a.length ? Math.round((a.reduce((x, y) => x + y, 0) / a.length) * 1000) / 1000 : null);
      return {
        mode: gpuCrowds ? "gpu" : "cpu",
        people: N,
        members: p.memberStart[N],
        seconds,
        tripsPerMinute: Math.round(((brain.trips() - trips0) / seconds) * 60 * 10) / 10,
        walkingShare: Math.round((walking / Math.max(1, samples * N)) * 1000) / 1000,
        speed: { mean: mean(speeds), p10: q(speeds, 0.1), p50: q(speeds, 0.5), p90: q(speeds, 0.9) },
        nearest: { p10: q(nearest, 0.1), p50: q(nearest, 0.5) },
        closerThan40cm: Math.round((close / Math.max(1, samples)) * 10) / 10,
        feet: { mean: mean(feet), p99: q(feet, 0.99), max: q(feet, 1) },
        groupFromLeader: { mean: mean(groups), p90: q(groups, 0.9) },
      };
    },
    /** For ?depurar: the WGSL of a town's crowd pass. */
    crowdShader: (id: string) => [...crowdEntries].find(([b]) => b.id === id)?.[1].gpu?.shader() ?? null,
    /** For ?depurar: the people whose feet are furthest from the CPU's surface (metres): the GPU's place, the surface, the ground, the patch. */
    crowdFeet(id: string, worst = 6) {
      flush();
      const b = built.find((t) => t.id === id);
      const e = b && crowdEntries.get(b);
      if (!b?.crowd || !e?.patch) return null;
      const relief = ctx.ground!().relief || 1;
      const rows = b.crowd.all.map((inst) => {
        const { x, y, z } = inst.position;
        const surface = b.surfaceAt(x, z);
        return { model: inst.model, off: (y - surface) / METER, y: y / METER, surface: surface / METER, ground: ctx.groundAt(x, z) / METER, patch: (patchAt(e.patch!, x - b.center[0], z - b.center[1]) * relief) / METER };
      });
      rows.sort((a, c) => Math.abs(c.off) - Math.abs(a.off));
      return { relief, raised: b.raised.length, worst: rows.slice(0, worst) };
    },
    /** For ?depurar: where a town's crowd is and what each one is doing. */
    people(id: string) {
      flush();
      const b = built.find((t) => t.id === id);
      return b?.crowd?.agents.map((a) => ({ role: a.role, goal: a.goal, model: a.inst.model, x: a.inst.position.x, z: a.inst.position.z, linger: a.linger, inst: a.inst })) ?? [];
    },
    /**
     * The ground changed (relief, fine tiles): build again on it. With
     * `areas` (tiles streamed in or let go, boxes in world units) only the
     * towns that stand on them; the rest keep their ground, and if none
     * does nothing is built (a rebuild of the towns by the camera takes
     * about a second).
     */
    reground(areas?: { min: { x: number; z: number }; max: { x: number; z: number } }[]) {
      epoch++;
      // The streets' ribbons of towns on changed ground are laid again at the next finish.
      const touchedTown = (b: Built) => {
        const r = extentOf(b);
        return !areas || areas.some((a) => Math.hypot(b.center[0] - Math.min(Math.max(b.center[0], a.min.x), a.max.x), b.center[1] - Math.min(Math.max(b.center[1], a.min.z), a.max.z)) <= r);
      };
      for (const b of new Set([...cache.values(), ...(job?.done.values() ?? [])])) if (touchedTown(b)) groundGen.set(b, genOf(b) + 1);
      if (areas) {
        const touched = (b: Built) => {
          const r = extentOf(b);
          return areas.some((a) => Math.hypot(b.center[0] - Math.min(Math.max(b.center[0], a.min.x), a.max.x), b.center[1] - Math.min(Math.max(b.center[1], a.min.z), a.max.z)) <= r);
        };
        // Built on the ground as it still is there: current as they stand.
        // Far from the view (tiles 100 km off come and go as the camera
        // turns), a town on new ground waits until the camera comes near,
        // when it is built again exactly (setFocus): there a few metres of
        // ground are less than a pixel, and regrounding means drawing all
        // the towns' blocks and streets again (~1 s).
        const keep = (b: Built) => {
          if (b.epoch !== epoch - 1) return;
          if (!touched(b)) b.epoch = epoch;
          else if (focus && Math.hypot(b.center[0] - focus.x, b.center[1] - focus.z) > FAR) {
            b.exact = false;
            b.epoch = epoch;
          }
        };
        for (const b of cache.values()) keep(b);
        if (job) for (const b of job.done.values()) keep(b);
        if (!job && built.every((b) => b.epoch === epoch)) return;
      }
      if (near) rebuild();
    },
    dispose() {
      stopJob();
      clearTimeout(readyTimer);
      worker?.terminate();
      worker = null;
      for (const h of unpacking) h.cancel();
      clearTimeout(settleTimer);
      blockLayer.dispose();
      streetMesh?.geometry.dispose();
      streetMaterial.dispose();
      monumentMesh?.geometry.dispose();
      monumentMaterial.dispose();
      for (const g of monumentCache.values()) g.dispose();
      for (const b of cache.values()) dropWall(b);
      wallMaterial.material.dispose();
      for (const f of fallMaterials.values()) f.material.dispose();
      ctx.scene.remove(group);
    },
  };
}
