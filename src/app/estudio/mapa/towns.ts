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
import { createBlockLayer, type Instance } from "./cities";
import { METER, MODELS, type ModelInstance } from "./models";
import type { Breakable } from "./debris";
import { reachOf as padReach, type Pad } from "./pads";
import { regroundWall } from "./cityWalls";
import { guardOf, planKey } from "./townPlan";
import { BUDGET } from "./memory";
import { houseTint } from "./cityProfiles";
import { runAll, type FrameWork, type WorkHandle } from "./frameWork";
import { surfaceOf } from "./townData";
import { RUINED, TOWNS, buildEraSteps, generatedEra, geometryFrom, inside, monumentKey, unpackBuiltSteps, type BuildContext, type Built, type BuiltData, type Era, type LatLon, type TownPlace } from "./townBuild";
import { townGround, type TileData, type TileLevel } from "./townGround";
import { patchAt } from "./crowdGround";
import type { GpuCrowds } from "./webgpu/crowd";
import type { TerrainMeta, FineGround } from "./terrain";
import type { TownsAnswer, TownsAsk } from "./towns.worker";
import { createTownWalls } from "./townWalls";
import { blockedIn, countrysideOf, indexTowns, paintableOf, streetNear, terraceAt, TOWN_REACH } from "./townQueries";
import { createTownMonuments } from "./townMonuments";
import { createTownCrowds } from "./townCrowds";
import { bundledWorker } from "./bundledWorker";
import { crossingsOf, stepWalkers } from "./townWalkers";
import { fingerprintTowns, offGroundOf, watchCrowd } from "./townsDebug";

export { REAL_TOWNS, type TownPlace } from "./townBuild";

/** The towns' worker, started from a Blob (bundledWorker.ts says why). */
const townsWorker = () => bundledWorker(() => new Worker(new URL("./towns.worker.ts", import.meta.url), { type: "module" }));

export type TownContext = Omit<BuildContext, "crowdCap"> & {
  scene: THREE.Scene;
  /** The pads of the towns built now (as setPads gave them back); others' are let go. */
  keepPads: (pads: Map<string, Pad[]>) => void;
  /** Pads as setPads would keep them (full relief, `limit` from metres), without levelling anything. */
  padsKept: (pads: Pad[]) => Pad[];
  /** The ground as drawn (full relief) as it will be once these pads are the ones standing. */
  groundWith: (pads: Pad[]) => (x: number, z: number) => number;
  /** Every other place on the map, to be given a town of its own. */
  places: TownPlace[];
  /** The node materials (webgpu/materials.ts) for the walls, the great buildings and the streets. */
  gpu: {
    wall: () => { material: THREE.Material; since: { value: number } };
    monument: () => THREE.Material;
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
  ground?: () => { meta: TerrainMeta; wide: Int16Array; detail: Int16Array; relief: number; ultra: Map<string, FineGround>; fine: Map<string, FineGround>; /** Tiles made but not drawn yet: they take the coarser ground's place in a moment. */ ahead: { ultra: Map<string, FineGround>; fine: Map<string, FineGround> } };
  /** Whether finer ground is still on its way over a box in world x, z (sceneGround.ts). */
  groundComing?: (box: { minX: number; maxX: number; minZ: number; maxZ: number }) => boolean;
  /** The relief near the ground (scene.ts), that every town is built for whatever it is now. */
  nearRelief: number;
  /** Asks for the files of models about to come (webgpu/models.ts bring); the function returned says when they can be drawn. */
  bring?: (copies: Iterable<Pick<ModelInstance, "model" | "position" | "scale">>) => () => boolean;
  /**
   * Lays the fields of towns about to take earlier ones' place, out of sight
   * (scene.ts); the function returned says whether they are in. `showFields`
   * brings them, in the step that shows those towns.
   */
  fieldsAhead?: (next: Built[]) => () => boolean;
  showFields?: (shown: Built[]) => void;
  /**
   * [crowds hook, #13] The crowds stepped on the GPU (webgpu/crowd.ts);
   * without it (`?gente=cpu`) here, as before. Needs `ground` too.
   */
  crowds?: GpuCrowds;
};

/** The towns' copies, the relief they stand on, and what to call once they are on screen. */
export type OnModels = (models: ModelInstance[], relief: number, shown: () => void) => void;

type Box = { minX: number; maxX: number; minZ: number; maxZ: number };

export function createTowns(ctx: TownContext) {
  // The pads standing, as the scene keeps them (same order: the order their
  // pulls are summed in), for the worker's copy of the ground.
  const padMirror = new Map<string, Pad[]>();
  // Every town is built on the ground as it is drawn near by (1.5 times its
  // height; from afar the relief goes up to 7), whatever the relief is now,
  // and then stood on the ground as it is (regroundOne). A flight begins far
  // up: built for the relief there, Jerusalén's platforms and footings were
  // nearly five times too tall when the camera landed, the camera was lifted
  // onto them (116 m), and the town was built a second time for the ground it
  // now stood on.
  const NEAR = ctx.nearRelief;
  const reliefNow = () => ctx.ground?.().relief || NEAR;
  const atNear = (pads: Pad[], k: number) => pads.map((p) => ({ ...p, y: p.y * k }));
  // The relief the towns shown stand on, and the one they are being set on
  // (showSteps). While the ground is drawn at another (the camera zooms) the
  // whole of them is stretched to it: `group` here, their models' copies in
  // their shaders (webgpu/models.ts setRelief).
  let stood = 1;
  let standing = 1;
  const stoodAt = new WeakMap<Built, number>();
  /** The ground at the relief the towns are being set on. */
  const groundStood = (x: number, z: number) => (ctx.groundAt(x, z) * standing) / reliefNow();
  const buildCtx: BuildContext = {
    project: ctx.project,
    groundAt: (x, z) => (ctx.groundAt(x, z) * NEAR) / reliefNow(),
    baseGroundAt: (x, z) => (ctx.baseGroundAt(x, z) * NEAR) / reliefNow(),
    roads: ctx.roads,
    centerOf: ctx.centerOf,
    unproject: ctx.unproject,
    waterAt: ctx.waterAt,
    crowdCap: BUDGET.crowd,
    clearings: ctx.clearings,
    setPads: (id, pads) => {
      const kept = ctx.setPads(id, atNear(pads, reliefNow() / NEAR));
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
  // On a fresh page the towns are built some 10 s before their houses' models
  // are in: footings and yards alone looked like ruins. Out of sight until
  // the nearest town's houses can be drawn (scene.ts), BLOCKS_ALONE_MS at most.
  const blockGroup = new THREE.Group();
  blockGroup.visible = false;
  group.add(blockGroup);
  const BLOCKS_ALONE_MS = 20000;
  let blocksSince = 0;
  const blockLayer = createBlockLayer(blockGroup, { shadows: ctx.shadows, stone: true });
  let year = NaN;
  let near = false;
  let built: Built[] = [];
  // Grows when `built` is swapped: the painted roads' ring keys on it.
  let builtVersion = 0;
  let onChange: OnModels = () => {};
  let onShown: (models: ModelInstance[]) => void = () => {};
  // The timeline moves at once. Report a slow change until the towns in
  // view catch up, even if towns elsewhere are still being built.
  let onUpdating: (waiting: boolean) => void = () => {};
  let updateTimer = 0;
  let updating = false;
  const finishUpdating = () => {
    clearTimeout(updateTimer);
    updateTimer = 0;
    if (updating) onUpdating(false);
    updating = false;
  };
  // Towns whose houses are being put into the models' layer (up to half a
  // second for a year's 400,000 copies), not on screen yet. Their walls,
  // yards, great buildings, streets and ground come with the houses, in the
  // same frame («show»): at once, the new walls stood for a second among the
  // old houses.
  let coming: { built: Built[]; models: ModelInstance[]; relief: number; show: () => void } | null = null;
  // Longer than this (the list started again and again by other changes), what is ready is shown.
  const COMING_MAX_MS = 3000;
  let comingTimer = 0;
  const showComing = () => {
    const c = coming;
    if (!c) return;
    clearTimeout(comingTimer);
    coming = null;
    c.show();
    if (job) continueJob(job);
  };
  /** Hands the models' layer the towns' copies: those of the towns coming, if any. */
  const tellModels = () => {
    // The scene keeps this callback until the next swap. Capture only
    // the list it already holds: the swap itself still owns the old towns.
    const list = coming?.models ?? built.flatMap((b) => b.models);
    onChange(list, coming?.relief ?? stood, () => {
      if (coming?.models === list) showComing();
    });
  };
  // Walls brought down by a story (Jericó): seconds since they gave way.
  // Kept here so a rebuild (new ground, new relief) keeps them down.
  const fallen = new Map<string, number>();
  // The walls (townWalls.ts): one mesh for each town.
  const { dispose: disposeWalls, wallMaterial, fallMaterials, wallMeshes, dropWall, wallDetail, drawWalls, bringWalls, applyFall } = createTownWalls({ group, wall: () => ctx.gpu.wall(), shadows: ctx.shadows, built: () => built, focus: () => focus, fallen });
  // The great buildings, each made by monuments.ts, merged into one mesh (townMonuments.ts).
  const monumentMaterial = ctx.gpu.monument();
  const monuments = createTownMonuments(group, monumentMaterial, ctx.shadows);
  const { monumentCache, monumentSteps, bringMonuments } = monuments;
  // Where streets cross: a grid of cells listing the street points in each.
  let crossings: Map<string, [number, number][]>[] = [];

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
  let townIndex = indexTowns(built);
  let focus: { x: number; z: number } | null = null;
  // How far the camera is from there, and up to where the towns round it are shown before the rest (30 km).
  let focusAway = Infinity;
  const EARLY_AWAY = 3;
  // Where the camera is going, from the moment it is known (setBound): the
  // towns there count as the nearest. On a fresh page a flight or a story's
  // cut gets there 1-2 s later, and what was built meanwhile, for a camera
  // far away (no yards), was built again on arriving.
  let bound: { x: number; z: number } | null = null;
  const aim = () => bound ?? focus;
  const aimAway = () => (bound ? 0 : focusAway);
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
  // The ground under each of a town's models and blocks at full relief, kept:
  // while zooming only the relief changes, a dozen times a second at worst,
  // and reading it again for every copy took ~1.1 s of a 16 s zoom, up to
  // 25 ms of it in one frame. Read again (a batch a step) once new tiles or
  // pads changed it.
  // Far towns whose ground changed since they were last stood on it (reground).
  const late = new Set<Built>();
  let lateTimer = 0;
  const footings = new WeakMap<Built, { pads: string; y: Float64Array }>();
  /** The pads that level the ground a town stands on, its own and its neighbours', to tell whether they changed. */
  const padsUnder = (b: Built, pads: Pad[]) => {
    const r = extentOf(b);
    const [x, z] = b.center;
    return pads
      .filter((p) => {
        const a = padReach(p);
        return a.maxX >= x - r && a.minX <= x + r && a.maxZ >= z - r && a.minZ <= z + r;
      })
      .map((p) => [p.x, p.z, p.hw, p.hd, p.yaw, p.y, p.limit].join())
      .join(";");
  };
  /**
   * Sets a town on the ground at the relief `standing`: the ground as it will
   * be with `pads`, those of the towns about to be shown with it. The scene
   * levels it under them only in the swap (keepPads); read as it was before,
   * under the pads of the town shown until then, 76 of Jerusalén's houses
   * stayed 20-34 m deep in the slopes round its great buildings. The function returned moves its models and gives back what moves its walls (seen at once). */
  function* regroundOne(b: Built, pads: Pad[], ground: (x: number, z: number) => number): Generator<unknown, () => (() => void) | null | undefined, undefined> {
    const at = epoch;
    const box = grounded.get(b)?.box;
    const stands = box ? tilesKey(box, false) : "";
    const under = padsUnder(b, pads);
    let full = footings.get(b);
    if (!full || full.pads !== under) {
      full = { pads: under, y: new Float64Array(b.models.length + b.blocks.length) };
      let n = 0;
      for (const list of [b.models.map((m) => m.position), b.blocks])
        for (const p of list) {
          full.y[n] = ground(p.x, p.z);
          if (++n % 64 === 0) yield "reground";
        }
      // Kept only if the ground stayed as it was meanwhile.
      if (epoch === at) footings.set(b, full);
    }
    late.delete(b);
    const relief = standing;
    const { y } = full;
    // (Drawn from a copy of their own, made after this: nothing moves yet.)
    b.blocks.forEach((k, i) => (k.y = y[b.models.length + i] * relief + b.blockOff[i]));
    if (b.wall) yield "reground";
    // The walls, each part with the ground at its own place along them.
    const moveWall = b.wall && regroundWall(b.wall, (x, z) => ground(x, z) * relief);
    return () => {
      b.models.forEach((m, i) => (m.position.y = y[i] * relief + b.modelOff[i]));
      b.epoch = at;
      stoodAt.set(b, relief);
      const g = grounded.get(b);
      if (g) g.stands = stands;
      return moveWall;
    };
  }
  // The blocks (footings, steps, yards) and the great buildings are drawn for
  // the towns this near where the camera looks (30 km): every town's of the
  // year were ~34,000 blocks, all of them in each draw. Worked out again when
  // the camera comes within BLOCKS_WITHIN of a town that has none.
  const BLOCKS_REACH = 3;
  const BLOCKS_WITHIN = 2;
  let blocksOf = new Set<Built>();
  /** What `courtsDrawn` last looked at. */
  const courts = { mesh: null as THREE.Mesh | null, drawn: false, since: 0 };
  /** The height each great building has in the mesh on screen (its block's own moves before the mesh does: regroundOne). */
  let greatAt = new Map<Instance, number>();
  let blocksTask: WorkHandle | null = null;
  const focusTo = (b: Built) => {
    const at = aim();
    return at ? Math.hypot(b.center[0] - at.x, b.center[1] - at.z) : 0;
  };
  function* blocksSteps(next: Built[], ground: (x: number, z: number) => number, pause: () => void): Generator<unknown, () => void, undefined> {
    const of = next.filter((b) => focusTo(b) < BLOCKS_REACH);
    const all = of.flatMap((b) => b.blocks);
    const origin = { x: Math.round(aim()?.x ?? 0), z: Math.round(aim()?.z ?? 0) };
    const heights = new Map(all.flatMap((k) => (k.monument ? [[k, k.y] as const] : [])));
    const great = yield* monumentSteps([...heights.keys()], origin, ground, pause);
    const show = yield* blockLayer.prepareSteps(all.filter((k) => !k.monument), origin);
    const showGreat = bringMonuments(great, origin);
    return () => {
      blocksOf = new Set(of);
      greatAt = heights;
      show();
      showGreat();
    };
  }
  /** The blocks of the towns shown, for where the camera has come to. */
  const blocksHere = () => {
    if (blocksTask || coming || !ctx.work || !built.some((b) => focusTo(b) < BLOCKS_WITHIN && !blocksOf.has(b))) return;
    const version = builtVersion;
    const steps = function* (): Generator<unknown, void, undefined> {
      const show = yield* blocksSteps(built, groundStood, () => {});
      // (The towns changed meanwhile: they came with their own.)
      if (builtVersion === version) show();
    };
    blocksTask = ctx.work.add("towns blocks", timed("towns blocks", steps()), { drawless: true, onDone: () => (blocksTask = null) });
  };
  // The finer tiles each town was built on, and those it stands on now (their
  // ids), with the box it asked the ground about. The same tiles are the same
  // ground: a town built on tiles that were ready but not drawn yet (`ahead`)
  // is right as it is once they are, and is not built again for them.
  const grounded = new WeakMap<Built, { box: Box; built: string; stands: string }>();
  const tilesKey = (box: Box, ahead: boolean) =>
    tilesOver(box, ahead)
      .map((x) => x.id)
      .sort()
      .join();
  /** Whether it is built on the ground there is, or is about to be (`exact`), and stands on the one drawn now (its `epoch`). */
  const groundsOf = (b: Built) => {
    const g = grounded.get(b);
    if (!g) return;
    b.exact = tilesKey(g.box, true) === g.built;
    if (tilesKey(g.box, false) === g.stands) b.epoch = epoch;
    else if (b.epoch === epoch) b.epoch = -1;
  };
  /** A town just built, on these tiles. */
  const settleBuilt = (b: Built, t: Todo, was: { epoch: number; tiles: Set<string> }) => {
    b.key = t.key;
    b.epoch = was.epoch;
    stoodAt.set(b, NEAR);
    if (ctx.ground) {
      const built = [...was.tiles].sort().join();
      grounded.set(b, { box: reachOf(t), built, stands: built });
      groundsOf(b);
    }
    if (b.epoch !== epoch || !b.exact) note(`${b.id}: ${b.exact ? "its ground not drawn yet" : "other ground now"}`);
  };
  /** What a town about to be built here stands on (settleBuilt): the ground as drawn. */
  const groundFor = (t: Todo) => ({ epoch, tiles: new Set(ctx.ground ? tilesOver(reachOf(t), false).map((x) => x.id) : []) });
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
  // The towns whose smoke was last listed, and the list (hearths()).
  let hearthTowns: Built[] = [];
  let hearthList: { x: number; z: number; camp: boolean }[] = [];
  const isNear = (b: Built) => !!focus && focusTo(b) < REACH;
  // Phones (memory.ts): a town past WALL_REACH (15 km) is built without its
  // walls (their geometry and relief were ~175 MB for every walled town on
  // the map), and again with them once the camera is within 14 km of it (a
  // margin: a built town's centre is its walls' middle, not the place's
  // point the first build measured from), or when a story brings them down.
  const WALL_REACH = 1.5;
  const wallsAsked = new Set<string>();
  const wallsWanted = (c: [number, number] | undefined, reach = WALL_REACH) => BUDGET.tier !== "low" || !focus || !c || Math.hypot(c[0] - aim()!.x, c[1] - aim()!.z) < reach;
  const stale = (b: Built) => (isNear(b) && (!b.exact || b.noYards)) || (b.noWall && (wallsAsked.has(b.id) || wallsWanted(b.center, WALL_REACH - 0.1)));

  // For ?depurar: how long the last rebuild took, and each town built in it (ms).
  let lastRebuild = { ms: 0, towns: [] as [string, number][], frames: 0, restarts: 0, planMs: 0, finishMs: 0, changeMs: 0, swapMs: 0 };
  // For the benchmarks (scripts/bench-map/perf/towns.mjs), read without
  // finishing anything: the main thread's time in the towns' building
  // (planning, steps, the swap and what it calls), the longest single piece
  // of it, and how many towns were built in the worker or here.
  const work = { mainMs: 0, longest: 0, longestName: "", worker: 0, inline: 0, firstShownAt: 0, lastShownAt: 0, unchangedAt: 0, workerMs: 0, missed: 0 };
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
  // are built, so what is drawn is the same as building them at once; those
  // round the camera already before that, as soon as they are in (earlySteps):
  // the last of ~150 towns comes some 15 s after the first.
  // Anything that must see the new towns at once (a story's walls,
  // ?depurar) finishes it first (flush): what is left is built here then.
  type Todo = { id: string; era: Era; key: string };
  // The town being built here when a rebuild came (new ground streaming in):
  // it goes on from where it was rather than starting again, so a stream of
  // tiles can't keep a great town from ever being finished. It is regrounded
  // at the end, and built again exactly once the ground rests (stale).
  type Current = { todo: Todo; steps: Generator<unknown, Built, undefined>; on: ReturnType<typeof groundFor>; cpu: number };
  type Job = {
    list: Todo[];
    /** To ask the worker for, nearest first. */
    todo: Todo[];
    /** To build here (no worker, or the worker couldn't). */
    inline: Todo[];
    done: Map<string, Built>;
    /** Near towns built on ground that has changed since: shown early only if theirs on the new ground is long in coming. */
    old: Map<string, Built>;
    /** When this year's towns were first asked for (a rebuild for new ground keeps it). */
    since: number;
    /** When the files of towns otherwise ready were first waited for (filesIn). */
    filesSince: number;
    /** Showing the towns round the camera before the rest are built. */
    earlyHandle: WorkHandle | null;
    /** Where the camera looked when `todo` was sorted. */
    sortedAt: { x: number; z: number } | null;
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
  // A cancelled job may already have moved pads or staged walls, even
  // if the timeline returns to the same year before anything was shown.
  let settled = false;
  const wanted = (j: Job, t: Todo) => !j.done.has(t.id) && j.list.some((x) => x.id === t.id && x.key === t.key);
  const skipWallOf = (t: Todo) => !wallsAsked.has(t.id) && !wallsWanted(realCenter.get(t.id) ?? placeCenter.get(t.id));

  /** The yards between the houses (townYards.ts) only where they can be seen: a town built from afar gets them on the way in (stale). */
  const skipYardsOf = (t: Todo) => {
    const c = cache.get(t.id)?.center ?? realCenter.get(t.id) ?? placeCenter.get(t.id);
    const at = aim();
    // (A margin: a built town's centre is its walls' middle, not the place's point.)
    return !at || !c || Math.hypot(c[0] - at.x, c[1] - at.z) >= REACH * 1.15;
  };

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
  type Inflight = { seq: number; todo: Todo; epoch: number; tiles: Set<string>; /** Every tile there was then. */ all: Set<string>; at: number };
  let inflight: Inflight | null = null;
  // The tiles the worker holds a copy of, and the highways it was last sent.
  const workerTiles = new Set<string>();
  let workerRoads = "";
  // Answers being made into towns (frameWork tasks), whatever job they came for.
  const unpacking = new Map<WorkHandle, Todo>();
  // For the benchmarks: the building's last events, with the time.
  const workerLog: string[] = [];
  const note = (text: string) => {
    workerLog.push(`${Math.round(performance.now())} ${text}`);
    if (workerLog.length > 1000) workerLog.shift();
  };
  const post = (m: TownsAsk, transfer: Transferable[] = []) => {
    note(`post ${m.type}${m.type === "build" ? ` ${m.id}` : ""}`);
    worker?.postMessage(m, transfer);
  };
  const cancelBuild = () => {
    if (!inflight) return;
    // The answer may already be in transit. Retire its sequence first
    // so onAnswer cannot install stale pads or monument geometry.
    const seq = inflight.seq;
    inflight = null;
    post({ type: "cancel", seq });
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
    post({ type: "init", meta: g.meta, wide: g.wide, detail: g.detail, centers, crowdCap: BUDGET.crowd, clearings: ctx.clearings, vary: new URLSearchParams(location.search).get("variar") !== "0" });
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
  const NONE = new Map<string, FineGround>();
  // The loaded tiles (ids level/key, groundOf's order) over a box in world x, z.
  // `ahead`: with those about to be drawn too.
  const tilesOver = (box: Box, ahead: boolean) => {
    const g = ctx.ground!();
    const [la0, lo0] = ctx.unproject(box.minX, box.minZ);
    const [la1, lo1] = ctx.unproject(box.maxX, box.maxZ);
    const lat = [Math.min(la0, la1), Math.max(la0, la1)];
    const lon = [Math.min(lo0, lo1), Math.max(lo0, lo1)];
    const out: { id: string; level: TileLevel; key: string; ground: FineGround }[] = [];
    for (const [level, map] of [["ultra", g.ultra], ["ultra", ahead ? g.ahead.ultra : NONE], ["fine", g.fine], ["fine", ahead ? g.ahead.fine : NONE]] as const)
      for (const [key, ground] of map) {
        const gr = ground.grid;
        if (gr.lon[1] < lon[0] || gr.lon[0] > lon[1] || gr.lat[1] < lat[0] || gr.lat[0] > lat[1]) continue;
        out.push({ id: `${level}/${key}`, level, key, ground });
      }
    return out;
  };
  // A little: a slow network must not leave the hill empty.
  const GROUND_WAIT_MS = 900;
  /** Asks the worker for the job's next town, with the ground near it and the pads standing. */
  const sendNext = (j: Job) => {
    if (inflight || !worker || j !== job) return;
    // The camera went elsewhere meanwhile: the towns there first.
    const at = aim();
    if (at && (!j.sortedAt || Math.hypot(at.x - j.sortedAt.x, at.z - j.sortedAt.z) > REACH / 2)) nearestFirst(j);
    const t = j.todo[0];
    if (!t) return;
    // Its fine ground is on its way: built on that, once, rather than now and again in a moment.
    if (awayOf(t) < REACH && ctx.groundComing?.(reachOf(t)) && performance.now() - j.since < GROUND_WAIT_MS) {
      clearTimeout(filesTimer);
      filesTimer = window.setTimeout(() => job && continueJob(job), 30);
      return;
    }
    j.todo.shift();
    bringGreat(t);
    const t0 = performance.now();
    const g = ctx.ground!();
    const roads = ctx.roads();
    if (roads.key !== workerRoads) {
      workerRoads = roads.key;
      post({ type: "roads", key: roads.key, list: roads.list });
    }
    // Tiles the scene has let go are dropped there too.
    const loaded = new Set<string>();
    for (const map of [g.ultra, g.ahead.ultra]) for (const k of map.keys()) loaded.add(`ultra/${k}`);
    for (const map of [g.fine, g.ahead.fine]) for (const k of map.keys()) loaded.add(`fine/${k}`);
    const gone = [...workerTiles].filter((id) => !loaded.has(id));
    if (gone.length) {
      for (const id of gone) workerTiles.delete(id);
      post({ type: "drop", ids: gone });
    }
    const tiles = tilesOver(reachOf(t), true);
    const add: TileData[] = [];
    for (const x of tiles)
      if (!workerTiles.has(x.id)) {
        workerTiles.add(x.id);
        add.push({ level: x.level, key: x.key, base: x.ground.base.slice() });
      }
    inflight = { seq: ++seq, todo: t, epoch, tiles: new Set(tiles.map((x) => x.id)), all: loaded, at: performance.now() };
    post(
      { type: "build", seq: inflight.seq, id: t.id, era: t.era, year: j.year, skipWall: skipWallOf(t), skipYards: skipYardsOf(t), tiles: tiles.map((x) => x.id), add, pads: [...padMirror], relief: NEAR, monuments: [...monumentCache.keys()] },
      add.map((a) => a.base.buffer as ArrayBuffer)
    );
    timeMain("towns ask", performance.now() - t0);
  };
  function* unpackSteps(f: Inflight, a: Extract<TownsAnswer, { type: "built" }>): Generator<unknown, void, undefined> {
    const b = yield* unpackBuiltSteps(a.data, ctx.groundAt, f.todo.id);
    settleBuilt(b, f.todo, f);
    bringTown(b);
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
      const missed = Number.isFinite(box.minX) && tilesOver(box, true).some((x) => !f.tiles.has(x.id) && f.all.has(x.id));
      if (missed) {
        work.missed++;
        if (j && wanted(j, f.todo)) j.inline.push(f.todo);
      } else if (j && wanted(j, f.todo)) {
        // Its pads, for the next town to be asked with them standing. Not
        // in the scene's ground yet: the town now shown still stands on the
        // old one until the swap (keepPads), a second or two later. Levelled
        // now, a year change left the old houses above a lowered slope, up
        // to 13 m in the air on the Kidron at Jerusalén.
        const kept = ctx.padsKept(atNear(a.data.padsIn, reliefNow() / NEAR));
        if (kept.length) padMirror.set(f.todo.id, kept);
        else padMirror.delete(f.todo.id);
        for (const [key, g] of a.monuments) if (!monumentCache.has(key)) monumentCache.set(key, geometryFrom(g));
        const name = `towns unpack ${f.todo.id}`;
        const h = ctx.work!.add(name, timed(name, unpackSteps(f, a)), {
          // (None of the towns' tasks draws: they go on while pipelines compile.
          // Held, the first answer waited 6-8 s after a flight on a fresh page.)
          drawless: true,
          // On a slow CPU a town we just flew to can be behind dozens
          // of answers for towns nowhere near the camera.
          priority: awayOf(f.todo) < REACH && aimAway() < EARLY_AWAY ? -1 : 0,
          onDone: () => {
            unpacking.delete(h);
            if (job) continueJob(job);
          },
        });
        unpacking.set(h, f.todo);
      }
    }
    timeMain("towns answer", performance.now() - t0);
    if (j) continueJob(j);
  };

  /** The job goes on: the next town asked, the towns to build here started, the finish once all are in. */
  const continueJob = (j: Job) => {
    if (j !== job) return;
    showEarly(j);
    if (worker && workerState !== "slow") sendNext(j);
    else if (j.todo.length) {
      j.inline.push(...j.todo);
      j.todo = [];
    }
    if ((j.inline.length || j.current) && !j.inlineHandle) {
      const steps = timed("towns", inlineSteps(j));
      if (ctx.work) j.inlineHandle = ctx.work.add("towns", steps, { drawless: true, onDone: () => ((j.inlineHandle = null), continueJob(j)) });
      else {
        runAll(steps);
        j.inlineHandle = null;
      }
    }
    // (One set of towns at a time: these follow once those coming are shown.)
    if (coming || j.finishing || j.todo.length || j.inline.length || j.current || j.inlineHandle || inflight || unpacking.size || j.earlyHandle) return;
    // (Both asked for at once.)
    const fields = fieldsIn(j, false);
    if (!filesIn(j, j.list.flatMap((t) => j.done.get(t.id) ?? [])) || !fields) return;
    j.finishing = true;
    const steps = timed("towns", finishSteps(j));
    if (ctx.work) j.handle = ctx.work.add("towns", steps, { drawless: true });
    else runAll(steps);
  };
  const stopJob = () => {
    job?.handle?.cancel();
    job?.inlineHandle?.cancel();
    job?.earlyHandle?.cancel();
    for (const h of unpacking.keys()) h.cancel();
    unpacking.clear();
    job = null;
  };
  // The files of a town coming near the camera (its houses' models, the
  // temple, the palaces) are asked for as soon as it is built, not once a copy
  // of it is seen; and it takes an earlier town's place only when they can be
  // drawn (FILES_WAIT_MS at most): its yards and platforms stood bare meanwhile.
  const broughtBy = new WeakMap<Built, () => boolean>();
  const FILES_WAIT_MS = 5000;
  const bringTown = (b: Built) => {
    if (!ctx.bring || !isNear(b) || aimAway() >= EARLY_AWAY) return;
    // The kinds most of its houses are of first: the town shows once half of
    // its houses can be drawn (showBlocks).
    const kinds = houseKinds(b);
    // Sort the handful of frequencies instead of thousands of houses.
    // Keep the order within each frequency, including the heroes last.
    const groups = new Map<number, ModelInstance[]>();
    for (const m of b.models) {
      const count = kinds.get(m.model);
      if (!count && MODELS[m.model]?.kind !== "hero") continue;
      const group = groups.get(count ?? 0);
      if (group) group.push(m);
      else groups.set(count ?? 0, [m]);
    }
    const wanted = function* () {
      for (const count of [...groups.keys()].sort((a, b) => b - a)) yield* groups.get(count)!;
    };
    broughtBy.set(b, ctx.bring(wanted()));
  };
  /** How many houses of each model a town has. */
  const kindsOf = new WeakMap<Built, Map<string, number>>();
  const houseKinds = (b: Built) => {
    let kinds = kindsOf.get(b);
    if (!kinds) {
      kinds = new Map();
      for (const { model } of b.models) if (model.startsWith("house-")) kinds.set(model, (kinds.get(model) ?? 0) + 1);
      kindsOf.set(b, kinds);
    }
    return kinds;
  };
  /** The same for its great buildings, known before the town is built. */
  const bringGreat = (t: Todo) => {
    const c = realCenter.get(t.id);
    if (!ctx.bring || !c || awayOf(t) >= REACH || aimAway() >= EARLY_AWAY) return;
    const position = new THREE.Vector3(c[0], 0, c[1]);
    ctx.bring(t.era.buildings.flatMap((b) => (b.model && (b.from == null || year >= b.from) && (b.until == null || year < b.until) ? { model: b.model, position, scale: 1 } : [])));
  };
  /** Whether these towns' models can be drawn; else the job is gone on with a little later. */
  const filesIn = (j: Job, towns: Built[]) => {
    // Nothing of a town shown yet on this page: no earlier one to keep.
    if (!blockGroup.visible) return true;
    if (towns.every((b) => built.includes(b) || broughtBy.get(b)?.() !== false)) return true;
    j.filesSince ||= performance.now();
    if (performance.now() - j.filesSince > FILES_WAIT_MS) return true;
    clearTimeout(filesTimer);
    filesTimer = window.setTimeout(() => job && continueJob(job), 50);
    return false;
  };
  let filesTimer = 0;
  // Built on tiles that are ready and not drawn yet, a town would first be
  // stood on the coarser ground and a moment later on its own: it waits for
  // them, this long at most after its year was asked for.
  const TILES_WAIT_MS = 3000;
  const groundIn = (j: Job, towns: Built[]) => {
    if (!ctx.ground) return true;
    let waits = false;
    for (const b of towns) {
      if (b.epoch === epoch || !b.exact) continue;
      groundsOf(b);
      const g = grounded.get(b);
      waits ||= !!g && b.exact && tilesKey(g.box, false) !== g.built;
    }
    if (!waits || performance.now() - j.since > TILES_WAIT_MS) return true;
    clearTimeout(filesTimer);
    filesTimer = window.setTimeout(() => job && continueJob(job), 30);
    return false;
  };
  /** The towns on screen once those in so far are shown (`early`), or all of the job's. */
  const nextOf = (j: Job, early: boolean) => {
    const now = new Map(built.map((b) => [b.id, b] as const));
    return j.list.map((x) => (early ? (soFar(j, x) ?? now.get(x.id)) : (j.done.get(x.id) ?? cache.get(x.id)))).filter((b): b is Built => !!b);
  };
  // A year's towns near the camera take the place of the year's before only
  // with their fields (the old town stands on its own meanwhile): never on
  // the last year's, nor on bare land. This long at most.
  const FIELDS_WAIT_MS = 6000;
  let flushing = false;
  let fieldsFor: { key: string; since: number; in: () => boolean } | null = null;
  const fieldsIn = (j: Job, early: boolean) => {
    // Nothing of a town shown yet on this page: nothing is held for its fields.
    if (flushing || !ctx.fieldsAhead || !blockGroup.visible || aimAway() > EARLY_AWAY) return true;
    const next = nextOf(j, early);
    const now = new Map(built.map((b) => [b.id, b.key] as const));
    const changes = next.some((b) => awayOf(b) < REACH && now.get(b.id) !== b.key) || built.some((b) => awayOf(b) < REACH && !next.some((n) => n.id === b.id));
    if (!changes) return true;
    // (The far ones go on coming in meanwhile.)
    const key = next.filter((b) => awayOf(b) < REACH).map((b) => `${b.id}|${b.key}`).join(";");
    if (fieldsFor?.key !== key) {
      note("fields: begun");
      fieldsFor = { key, since: performance.now(), in: ctx.fieldsAhead(next) };
    }
    if (fieldsFor.in() || performance.now() - fieldsFor.since > FIELDS_WAIT_MS) return true;
    clearTimeout(filesTimer);
    filesTimer = window.setTimeout(() => job && continueJob(job), 30);
    return false;
  };
  /** How far a town's place is from where the camera looks. */
  const awayOf = (t: { id: string }) => {
    const c = realCenter.get(t.id) ?? cache.get(t.id)?.center ?? placeCenter.get(t.id);
    const at = aim();
    return at && c ? Math.hypot(c[0] - at.x, c[1] - at.z) : Infinity;
  };
  const nearestFirst = (j: Job) => {
    const at = new Map(j.todo.map((t) => [t, awayOf(t)] as const));
    j.todo.sort((a, b) => at.get(a)! - at.get(b)!);
    const to = aim();
    j.sortedAt = to && { ...to };
  };
  // A near town whose ground changed while it was built is built again on the
  // new one, and shown then: at once it would be seen to change. Longer than
  // this after the year was asked for, it is shown as it is, stood on the ground now.
  const EARLY_WAIT_MS = 8000;
  /** The town to show now for one on the job's list: the year's own if it is in, else what stands there. */
  const soFar = (j: Job, t: Todo) => {
    const kept = cache.get(t.id);
    return j.done.get(t.id) ?? (performance.now() - j.since > EARLY_WAIT_MS ? j.old.get(t.id) : undefined) ?? (kept?.key === t.key ? kept : undefined);
  };
  // Finer ground drawn while the rest of the map's towns are still being built
  // (15-20 s on a fresh page) left those already shown on the coarser one until
  // the last was in: Jerusalén's houses 50 m inside its hill, its Temple in the
  // air. They are stood on it as soon as the tiles rest: the town looked at
  // first, those farther off a little later.
  let epochAt = 0;
  let restoodAt = 0;
  const RESTAND_MS = { near: 400, far: 1500 };
  /** Whether towns on screen stand on ground no longer the one drawn, and it is time to mend it. */
  const sunk = () => {
    const now = performance.now();
    if (now - epochAt < RESTAND_MS.near || now - restoodAt < RESTAND_MS.far) return false;
    const off = built.filter((b) => b.epoch !== epoch && focusTo(b) < FAR);
    return off.some(isNear) || (off.length > 0 && now - epochAt > RESTAND_MS.far);
  };
  // Asked again until they stand: a town coming in from the worker asks too, but
  // on a busy PC one of them (Jerusalén) took 8 s, and Rabá waited 80 m under.
  let mendTimer = 0;
  const mendSoon = () => {
    clearTimeout(mendTimer);
    mendTimer = window.setTimeout(() => {
      if (!job || !built.some((b) => b.epoch !== epoch && focusTo(b) < FAR)) return;
      if (sunk()) showEarly(job);
      mendSoon();
    }, RESTAND_MS.near + 20);
  };
  /**
   * Shows the towns round the camera once they are all in, without waiting
   * for the rest of the map's: until then the far ones stay as they were.
   */
  const showEarly = (j: Job) => {
    if (!ctx.work || !focus || aimAway() > EARLY_AWAY || j.earlyHandle || j.finishing || coming) return;
    // Nothing left but the finish: it shows them all.
    if (!j.todo.length && !j.inline.length && !j.current && !inflight && !unpacking.size) return;
    const around = j.list.filter((t) => awayOf(t) < REACH);
    const mend = sunk();
    // (To mend those shown, whatever is in so far does: with no town by the
    // view's aim, or one of them still to build, the rest stood sunk until the last.)
    if (!around.length && !mend) return;
    const now = around.map((t) => soFar(j, t)).filter((b): b is Built => !!b);
    if (!mend && (now.length < around.length || now.every((b) => built.includes(b)))) return;
    const fields = fieldsIn(j, true);
    if (!groundIn(j, now) || !filesIn(j, now) || !fields) return;
    note(mend ? "early: begun, ground changed under those shown" : "early: begun");
    if (mend) restoodAt = performance.now();
    const handle: WorkHandle = ctx.work.add("towns early", timed("towns early", showSteps(j, true)), {
      drawless: true,
      // Before the far towns still coming from the worker, as their fields
      // (scene.ts fieldsAhead): on a phone those held a year's town for seconds.
      priority: -1,
      onDone: () => {
        // (The job may be a newer one by now.)
        if (job?.earlyHandle !== handle) return;
        job.earlyHandle = null;
        continueJob(job);
      },
    });
    j.earlyHandle = handle;
  };
  const rebuild = (yearChange = false) => {
    // Towns a rebuild still under way has built already are kept, if still
    // wanted: a new ground (tiles streaming in) only regrounds those away
    // from the focus, as it would have done had they been built at once.
    const carried = job?.done ?? new Map<string, Built>();
    const going = job?.current ?? null;
    if (job) {
      job.handle?.cancel();
      job.inlineHandle?.cancel();
      // (What is being shown early goes on: tiles coming in every half second
      // would keep it from ever being seen. It is stood on the new ground after.)
      if (job.year !== year) job.earlyHandle?.cancel();
      restarts++;
    }
    const tPlan = performance.now();
    const list = allTowns().map((t) => ({ ...t, key: keyOf(t.id, t.era) }));
    planMs = Math.round(performance.now() - tPlan);
    timeMain("plan", performance.now() - tPlan);
    const done = new Map<string, Built>();
    const old = new Map<string, Built>();
    const todo = list.filter((t) => {
      const c = carried.get(t.id) ?? job?.old.get(t.id);
      if (c && c.key === t.key && ((c.exact && !c.noYards) || !isNear(c))) {
        done.set(t.id, c);
        return false;
      }
      if (c && c.key === t.key) old.set(t.id, c);
      const b = cache.get(t.id);
      return !b || b.key !== t.key || stale(b);
    });
    // Adjacent years often have exactly the same towns, roads and ground.
    // Keep the placement, fields and crowds when nothing is changing.
    if (yearChange && settled && !job && !coming && !inflight && !unpacking.size && !fieldsFor && !todo.length &&
        list.length === built.length && stood === reliefNow() &&
        built.every((b, i) => b.key === list[i].key && cache.get(b.id) === b && b.epoch === epoch)) {
      note("year: towns unchanged");
      work.unchangedAt = performance.now();
      finishUpdating();
      return;
    }
    settled = false;
    // The town in the worker comes from there, if it is still wanted as it was.
    const asked = inflight && todo.find((t) => t.id === inflight!.todo.id && t.key === inflight!.todo.key);
    if (asked) todo.splice(todo.indexOf(asked), 1);
    else cancelBuild();
    // Nor one whose answer is being made into copies: it was asked for twice.
    for (const [h, u] of unpacking) {
      const i = todo.findIndex((t) => t.id === u.id && t.key === u.key);
      if (i >= 0) todo.splice(i, 1);
      else {
        // Another year has overtaken this answer. Drop the transferred
        // buffers without making all its copies on the main thread.
        h.cancel();
        unpacking.delete(h);
      }
    }
    // The town half built here goes on first, if it is still wanted as it was.
    const keep = going && todo.find((t) => t.id === going.todo.id && t.key === going.todo.key);
    if (keep) todo.splice(todo.indexOf(keep), 1);
    const since = job && job.year === year ? job.since : performance.now();
    job = { list, todo, inline: [], done, old, since, filesSince: job?.year === year ? job.filesSince : 0, earlyHandle: job?.year === year ? job.earlyHandle : null, sortedAt: null, t0: performance.now(), timed: [], year, frames: 0, handle: null, inlineHandle: null, current: keep ? going : null, finishing: false };
    nearestFirst(job);
    note(`rebuild: ${todo.length} to build, ${done.size} kept, ${old.size} on old ground`);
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
        j.current = { todo: t, on: groundFor(t), cpu: 0, steps: buildEraSteps(t.id, t.era, j.year, buildCtx, skipWallOf(t), skipYardsOf(t)) };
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
        // (Built on this thread: its people stand on the ground as it is, not as built on.)
        b.surfaceAt = surfaceOf(b.raised, ctx.groundAt);
        settleBuilt(b, c.todo, c.on);
        bringTown(b);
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
    rebuild(true);
    if (near) pruneGenerated();
  };
  /** A rebuild still under way (or waiting for the timeline to rest) is finished now: what the worker hasn't built is built here. */
  const flush = () => {
    showComing();
    if (settleTimer) settle();
    const j = job;
    if (!j) return;
    const t0 = performance.now();
    if (inflight && wanted(j, inflight.todo)) j.inline.unshift(inflight.todo);
    cancelBuild();
    j.inline.push(...j.todo);
    j.todo = [];
    for (const h of [...unpacking.keys()]) h.drain();
    j.earlyHandle?.cancel();
    j.earlyHandle = null;
    if (j.inlineHandle) j.inlineHandle.drain();
    else if (j.inline.length || j.current) runAll(inlineSteps(j));
    j.inlineHandle = null;
    j.filesSince = -Infinity;
    flushing = true;
    continueJob(j);
    flushing = false;
    j.handle?.drain();
    showComing();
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
  /**
   * Shows the job's towns: the heavy part (regrounding, the great buildings'
   * and the streets' meshes) in steps, out of sight; then the houses given to
   * the models' layer, and everything else swapped in the step that swaps
   * them, so no frame shows new streets under old houses.
   */
  const tinted = new WeakSet<Built>();
  // ?tinte=0: the houses as modelled, without their land's palette (to compare).
  const tintOff = typeof location !== "undefined" && new URLSearchParams(location.search).get("tinte") === "0";

  // [crowds hook, #13] The crowds on the GPU (townCrowds.ts).
  const { gpuCrowds, crowdEntries, driveCrowds, syncCrowds, crowdOnGpu } = createTownCrowds(ctx, tellModels);
  const finishSteps = (j: Job) => showSteps(j, false);
  /** `early`: only the towns that are in so far (showEarly), the job going on after. */
  function* showSteps(j: Job, early: boolean): Generator<unknown, void, undefined> {
    let cpu = 0;
    let t = performance.now();
    const pause = () => {
      cpu += performance.now() - t;
      t = performance.now();
    };
    // (A town that failed to build is left out.)
    // A run for the blocks alone would set them on the relief this one ends.
    blocksTask?.cancel();
    blocksTask = null;
    standing = reliefNow();
    const relief = standing;
    const moves: (() => (() => void) | null | undefined)[] = [];
    const next = nextOf(j, early);
    const nextAreas = indexTowns(next);
    const pads = next.flatMap((b) => b.pads);
    const ground = ctx.groundWith(pads);
    for (const b of next)
      if (b.epoch !== epoch || stoodAt.get(b) !== relief) {
        if (isNear(b)) note(`${b.id}: stood again, built ${b.epoch === epoch ? "at another relief" : "on ground " + b.epoch + " of " + epoch}${b.exact ? "" : ", to be built again"}`);
        const steps = regroundOne(b, pads, ground);
        for (;;) {
          const r = steps.next();
          pause();
          if (r.done) {
            moves.push(r.value);
            break;
          }
          yield r.value;
        }
        yield "finish";
      }
    // [palette hook, row 2] The houses' plaster and roof in their land's
    // colours (cityProfiles.ts houseTint), once per town built, here on the
    // main thread for a town from the worker or built here alike.
    for (const b of next)
      if (!tintOff && !tinted.has(b)) {
        tinted.add(b);
        for (const m of b.models) m.tint = houseTint(m.model, b.id, m.position.x, m.position.z);
        // A step a town: all of a year's towns in one took 60-115 ms on a slow phone.
        pause();
        yield "finish";
      }
    // Both the model layer and the inspector need the same list. Gather it
    // one town at a time instead of flattening it twice during the swap.
    const nextModels = new Array<ModelInstance>(next.reduce((n, b) => n + b.models.length, 0));
    let index = 0;
    const nextCrossings: Map<string, [number, number][]>[] = [];
    for (const b of next) {
      for (const m of b.models) nextModels[index++] = m;
      nextCrossings.push(crossingsOf(b));
      pause();
      yield "finish";
    }
    for (const s of bringWalls(next)) {
      pause();
      yield s;
    }
    // The blocks worked out before the swap, put on screen in it.
    const showBlocks = yield* blocksSteps(next, (x, z) => ground(x, z) * relief, pause);
    // What the new towns are: their models moved and given to the models' layer.
    const tGive = performance.now();
    showComing();
    if (!early && job === j) job = null;
    raiseWalls();
    const wallMoves = moves.map((move) => move());
    const shown = early ? new Map(next.map((b) => [b.id, b] as const)) : j.done;
    // (Still on screen until the swap: their walls are let go in it.)
    const dropped: Built[] = [];
    for (const x of j.list) {
      const fresh = shown.get(x.id);
      if (!fresh) continue;
      const old = cache.get(x.id);
      if (old && old !== fresh) dropped.push(old);
      cache.set(x.id, fresh);
    }
    // On phones (memory.ts) only the towns standing now are kept: going back
    // to a year builds its towns again rather than holding every town seen.
    if (BUDGET.tier === "low" && !early) {
      const standing = new Set(j.list.map((x) => x.id));
      for (const [id, b] of cache)
        if (!standing.has(id)) {
          dropped.push(b);
          cache.delete(id);
        }
    }
    applyFall(next);
    driveCrowds(next);
    const givenAt = performance.now();
    const giveMs = givenAt - tGive;
    // The swap, at once, in the step that puts their copies on screen.
    const show = () => {
      const tFinish = performance.now();
      // For the bench (towns.mjs --mode year): what each part of it takes.
      let tPart = tFinish;
      const part = (name: string) => {
        performance.measure?.(`swap:${name}`, { start: tPart });
        tPart = performance.now();
      };
      note(`shown${early ? " early" : ""}: ${next.length}`);
      stood = relief;
      group.scale.y = reliefNow() / stood;
      for (const b of dropped) {
        late.delete(b);
        dropWall(b);
      }
      for (const move of wallMoves) move?.();
      built = next;
      townIndex = nextAreas;
      builtVersion++;
      crossings = nextCrossings;
      // (The worker goes on from the pads of the towns it has built, shown or not.)
      const ahead = job ? [...padMirror] : [];
      keepPads(new Map(built.map((b) => [b.id, b.pads])));
      for (const [id, pads] of ahead) padMirror.set(id, pads);
      part("keep");
      showBlocks();
      part("blocks");
      drawWalls(cache);
      applyFall();
      part("walls");
      syncCrowds(next);
      part("crowds");
      ctx.showFields?.(next);
      fieldsFor = null;
      part("fields");
      onShown(nextModels);
      if ((updating || updateTimer) && j.year === year &&
          (!early || j.list.every((t) => awayOf(t) >= REACH || next.some((b) => b.id === t.id && b.key === t.key)))) {
        finishUpdating();
      }
      const end = performance.now();
      timeMain("towns swap", end - tFinish);
      if (!work.firstShownAt && early) work.firstShownAt = end;
      if (early) return;
      settled = !job;
      work.lastShownAt = end;
      lastRebuild = { ms: Math.round(end - j.t0), towns: j.timed.sort((a, b) => b[1] - a[1]), frames: j.frames, restarts, planMs, finishMs: Math.round(cpu), changeMs: Math.round(giveMs), swapMs: Math.round(end - tFinish) };
    };
    coming = { built: next, models: nextModels, relief, show };
    comingTimer = window.setTimeout(showComing, COMING_MAX_MS);
    tellModels();
    pause();
  }


  return {
    group,
    /** The footings, yards and steps: their meshes come here (scene.ts parents). */
    blockGroup,
    /** Is this spot inside a built town's walls (or near its middle, for an open town)? */
    /**
     * The towns built now, for their farmland (farmland.ts): middle, radius,
     * outline, the streets out of their gates and what they set down outside
     * (threshing floors, presses, folds, the well), which no field covers.
     */
    countryside: () => countrysideOf(built),
    contains: (x: number, z: number) => townIndex.contains(x, z),
    /** Grows when the towns standing change (a build finishing): the painted roads redraw their ring against it. */
    version: () => builtVersion,
    /** Every standing town, for the painted roads (roads.ts): its outline, gates and ways out, streets. */
    paintable: () => paintableOf(built),
    /** Brings a town's walls down: seconds since they gave way, or null standing. True when copies were hidden or shown. */
    fall(id: string, since: number | null) {
      flushWalls(id);
      if (fallen.get(id) === (since ?? undefined)) return false;
      if (since != null) fallen.set(id, since);
      else fallen.delete(id);
      return applyFall();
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
     * The middle of the town standing at a place whose name (at world x, z) is
     * written outside it, built or still to be built: the names stand on the
     * place's own point, 300-400 m from Belén's houses. Null when the name is
     * over the town, or there is none.
     */
    middleBeside(id: string, x: number, z: number): [number, number] | null {
      const at = built.find((b) => b.id === id);
      const poly = at ? at.poly : allTowns().find((t) => t.id === id)?.era.walls.map(([lat, lon]) => ctx.project(lat, lon));
      if (!poly?.length || inside(x, z, poly)) return null;
      return [poly.reduce((a, p) => a + p[0], 0) / poly.length, poly.reduce((a, p) => a + p[1], 0) / poly.length];
    },
    /**
     * What each built town takes on the ground, for what grows round it
     * (read only): its outline, middle, the great buildings' and pools'
     * footprints (half sizes, turned by yaw) and its houses (fields are farmland.ts).
     */
    layouts: () => built.map((b) => ({ id: b.id, outline: b.poly, center: b.center, taken: b.taken, houses: b.houses })),
    /**
     * Where smoke rises in the towns near the camera: a few bread ovens in
     * each town, a campfire in each camp. Asked every frame at street level:
     * the same list comes back until the towns near the camera change (a
     * rebuilt town is a new object), and only then are they looked through.
     */
    hearths() {
      let n = 0;
      let same = true;
      for (const b of built) if (isNear(b)) same = hearthTowns[n++] === b && same;
      if (same && n === hearthTowns.length) return hearthList;
      hearthTowns = built.filter(isNear);
      const out: { x: number; z: number; camp: boolean }[] = [];
      for (const b of hearthTowns) {
        const camp = b.models.some((m) => m.model === "tent");
        if (camp) out.push({ x: b.center[0], z: b.center[1], camp: true });
        const step = Math.max(1, Math.floor(b.houses.length / 5));
        for (let i = 0; i < b.houses.length && out.length < 40; i += step) out.push({ x: b.houses[i][0], z: b.houses[i][1], camp: false });
      }
      return (hearthList = out);
    },
    /** The towns built at real size now (their symbols step aside). */
    standing: () => new Set(built.map((b) => b.id)),
    /** The age (its plan's id) a town is shown in now, null where none stands: the year before's until a change of year is built. */
    eraShown: (id: string) => built.find((b) => b.id === id)?.key.split("|")[1] ?? null,
    /** Where the camera is going, once known (null: it is there, or someone took hold of it): the towns there are built first, as seen near by. */
    setBound(at: { x: number; z: number } | null) {
      bound = at;
      if (at && job) nearestFirst(job);
    },
    /** Where the camera looks (and from how far, in world units): the towns within reach are built. */
    setFocus(x: number, z: number, away = 0) {
      focus = { x, z };
      focusAway = away;
      // The steps up to the houses' doors, thousands of them, are under a
      // pixel past 2 km.
      blockLayer.show("steps", away < 2000 * METER);
      blockLayer.show("yard", away < 2500 * METER);
      // (Built from afar, before the camera came: again as it is seen near by.)
      if (near && !coming && (job ? [...job.done.values()].some((b) => isNear(b) && (!b.exact || b.noYards)) : built.some(stale))) rebuild();
      if (near) blocksHere();
      // (Built before the camera came.)
      if (near) for (const b of built) if (!broughtBy.has(b)) bringTown(b);
      wallDetail();
    },
    /** Each frame, until the blocks show: with the houses of the town nearest the view (`ready`: these models can be drawn). */
    showBlocks(ready: (models: Set<string>) => boolean) {
      if (blockGroup.visible || !built.length) return;
      blocksSince ||= performance.now();
      const town = built.reduce((a, b) => (b.houses.length && focusTo(b) < focusTo(a) ? b : a));
      // Half of its houses, not half of its kinds: a town of six kinds waited for
      // a third and fourth model when two were most of what one sees.
      let all = 0;
      let drawable = 0;
      for (const [model, n] of houseKinds(town)) {
        all += n;
        if (ready(new Set([model]))) drawable += n;
      }
      blockGroup.visible = drawable * 2 >= all || performance.now() - blocksSince > BLOCKS_ALONE_MS;
    },
    /** The ground is drawn at another height: the towns follow it at once, stretched, until they are set on it (reground). */
    setRelief(k: number) {
      group.scale.y = k / stood;
    },
    /** `fn` gets the towns' copies as they change, the relief they stand on, and what it calls in the step that puts them on screen. */
    onModels(fn: OnModels) {
      onChange = fn;
    },
    /**
     * Whether the courts and platforms at a place are drawn. `surfaceAt` knows
     * them before: the mesh may still be the last place's great buildings
     * (`blocksOf`), or hidden while its pipeline is made (sceneWarm.ts).
     */
    courtsDrawn(x: number, z: number) {
      const mesh = monuments.mesh();
      if (!mesh || !group.visible || !mesh.visible) return false;
      if (built.some((b) => !blocksOf.has(b) && Math.hypot(x - b.center[0], z - b.center[1]) < 3000 * METER)) return false;
      if (mesh !== courts.mesh) {
        // The first one, or the first after none: its pipeline may be still to make.
        if (!mesh.userData.warmed || !courts.mesh) {
          courts.drawn = false;
          (mesh.material as THREE.Material).userData.drawnFirst = () => (courts.drawn = true); // asyncPipelines.ts
        }
        courts.mesh = mesh;
        courts.since = performance.now();
      }
      // Built before the ground's finer tiles came, a court is drawn tens of
      // metres under where `surfaceAt` has it by now (the Temple's, 36 m: the
      // boy Jesus sat on a bare hill), until its town is built again: 10 s at most.
      const old = (b: Built) => b.blocks.some((k, i) => k.monument && Math.hypot(x - k.x, z - k.z) < (k.w + k.d) / 2 && Math.abs(ctx.groundAt(k.x, k.z) + b.blockOff[i] - (greatAt.get(k) ?? Infinity) * group.scale.y) > METER);
      if (performance.now() - courts.since < 10_000 && built.some((b) => Math.hypot(x - b.center[0], z - b.center[1]) < 3000 * METER && old(b))) return false;
      // (After 4 s it is taken for drawn, whatever asyncPipelines.ts says.)
      return courts.drawn || performance.now() - courts.since > 4000;
    },
    /** Hears when the towns on screen have changed (their copies, for the names and the fields round them). */
    onShown(fn: (models: ModelInstance[]) => void) {
      onShown = fn;
    },
    onUpdating(fn: (waiting: boolean) => void) {
      onUpdating = fn;
    },
    /** The blocks built now (great buildings drawn in code, pools): the name tags find them here (inspect.ts). */
    blocks: () => built.flatMap((b) => b.blocks),
    /** A great building's own shape, in metres (the glow on a picked one). */
    shapeOf: (block: Instance) => (block.monument ? monumentCache.get(monumentKey(block)) : undefined),
    /** Where a person stands here: the ground, or a town's platform, court or step under them. */
    surfaceAt(x: number, z: number) {
      let y = -Infinity;
      for (const b of townIndex.near(x, z)) if (Math.hypot(x - b.center[0], z - b.center[1]) < TOWN_REACH) y = Math.max(y, b.surfaceAt(x, z));
      return y;
    },
    setYear(y: number) {
      if (y === year) return;
      if (Number.isFinite(year) && !updateTimer && !updating) {
        updateTimer = window.setTimeout(() => {
          updateTimer = 0;
          if (aimAway() > EARLY_AWAY) return;
          updating = true;
          onUpdating(true);
        }, 800);
      }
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
            if (crowdOnGpu(b, dt) || (crowdEntries.get(b)?.onCpu && b.crowd.step(dt, b.surfaceAt))) moved = true;
          } else if (b.crowd.step(dt, b.surfaceAt)) moved = true;
        }
        if (stepWalkers(b, crossings[bi], dt, ctx.groundAt)) moved = true;
      });
      return moved;
    },
    /**
     * For the walk: whether a body of radius r (world units) at x, z would be
     * inside a house, a great building, a wall or a tower (a gate lets
     * people through, its sides don't); `feet`: the height it stands at, `from`: where.
     */
    blocked: (x: number, z: number, r: number, feet?: number, from?: { x: number; z: number }) => blockedIn(townIndex.near(x, z), x, z, r, feet, from),
    /** For the walk: the top of a house's terrace or of its steps at a point, or -Infinity. */
    terraceAt: (x: number, z: number) => terraceAt(townIndex.near(x, z), x, z),
    /** For the walk: the street point nearest x, z in a town close by where a walker can stand, if any; `now`: of the towns as they stand, without finishing what is being built. */
    streetNear(x: number, z: number, now = false) {
      if (!now) flush();
      return streetNear(built, x, z);
    },
    /** For the benchmarks: the towns' main-thread time so far, without finishing anything. */
    workStats: () => ({ ...work, longest: Math.round(work.longest * 10) / 10, mainMs: Math.round(work.mainMs), workerMs: Math.round(work.workerMs), workerState, asking: inflight?.todo.id ?? null, unpacking: unpacking.size, log: workerLog.slice() }),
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
      const tiles = tilesOver(box, false);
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
    fingerprint: () => fingerprintTowns(built, monuments.mesh(), !!job),
    /** For ?depurar: the last rebuild's time and the towns built in it, slowest first (ms). */
    rebuildStats: () => (flush(), lastRebuild),
    /** For the benchmarks: the last rebuild's numbers, finishing nothing. */
    lastRebuild: () => lastRebuild,
    /** For the benchmarks' settle wait: a rebuild under way (here or in the worker) or waiting for the timeline to rest. */
    busy: () => !!job || !!coming || !!inflight || unpacking.size > 0 || !!settleTimer,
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
    crowds: () => Object.fromEntries([...crowdEntries].map(([b, e]) => [b.id, e.gpu?.report() ?? (e.onCpu ? "cpu" : e.making ? "making" : "waiting")])),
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
      return watchCrowd(b as Built & { crowd: NonNullable<Built["crowd"]> }, gpuCrowds ? "gpu" : "cpu", seconds);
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
    /**
     * For ?depurar and whoever merges: what of a town (or of every town within
     * 30 km of the view) stands off the ground drawn now by over `metres`,
     * finishing nothing. All 0 once `busy` is false; a town further off waits
     * for the tiles to rest (reground).
     */
    offGround(id?: string, metres = 1) {
      const towns = built.filter((b) => (id ? b.id === id : focusTo(b) < FAR));
      return { ...offGroundOf(towns, (x, z) => (ctx.groundAt(x, z) * stood) / reliefNow(), metres), of: towns.length, busy: !!job || !!coming || !!inflight || unpacking.size > 0 || !!settleTimer };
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
    reground(areas?: { min: { x: number; z: number }; max: { x: number; z: number } }[], renewed = areas) {
      epoch++;
      epochAt = performance.now();
      const on = (list: NonNullable<typeof areas>, b: Built) => {
        const r = extentOf(b);
        return list.some((a) => Math.hypot(b.center[0] - Math.min(Math.max(b.center[0], a.min.x), a.max.x), b.center[1] - Math.min(Math.max(b.center[1], a.min.z), a.max.z)) <= r);
      };
      // `renewed`: where the ground's own heights changed, not only the relief.
      // Built again there once the camera is near; for a new relief alone a town is only stood on it.
      if (renewed?.length)
        for (const list of [cache.values(), job?.done.values() ?? [], job?.old.values() ?? []])
          for (const b of list)
            if (on(renewed, b)) {
              footings.delete(b);
              if (grounded.has(b)) groundsOf(b);
              else b.exact = false;
            }
      if (areas) {
        const touched = (b: Built) => on(areas, b);
        // Built on the ground as it still is there: current as they stand.
        // Far from the view (tiles 100 km off come and go as the camera
        // turns), a town on new ground waits until the camera comes near,
        // when it is built again exactly (setFocus): there a few metres of
        // ground are less than a pixel, and regrounding means drawing all
        // the towns' blocks and streets again (~1 s).
        const keep = (b: Built) => {
          if (b.epoch !== epoch - 1) return;
          if (!touched(b) || (grounded.has(b) && tilesKey(grounded.get(b)!.box, false) === grounded.get(b)!.stands)) b.epoch = epoch;
          else if (focus && Math.hypot(b.center[0] - focus.x, b.center[1] - focus.z) > FAR) {
            b.epoch = epoch;
            late.add(b);
          }
        };
        for (const b of cache.values()) keep(b);
        if (job) for (const b of job.done.values()) keep(b);
        // Once the tiles rest, the far ones too, all together (a hill's town
        // stood up to 150 m over its new ground until the next zoom).
        clearTimeout(lateTimer);
        if (late.size)
          lateTimer = window.setTimeout(() => {
            for (const b of late) b.epoch = -1;
            late.clear();
            if (near) rebuild();
          }, 2500);
        if (!job && (coming?.built ?? built).every((b) => b.epoch === epoch)) return;
      }
      if (near) rebuild();
      mendSoon();
    },
    dispose() {
      stopJob();
      blocksTask?.cancel();
      clearTimeout(readyTimer);
      clearTimeout(filesTimer);
      clearTimeout(mendTimer);
      clearTimeout(comingTimer);
      clearTimeout(updateTimer);
      coming = null;
      clearTimeout(lateTimer);
      worker?.terminate();
      worker = null;
      clearTimeout(settleTimer);
      blockLayer.dispose();
      monuments.mesh()?.geometry.dispose();
      monumentMaterial.dispose();
      for (const g of monumentCache.values()) g.dispose();
      for (const b of cache.values()) dropWall(b);
      disposeWalls();
      wallMaterial.material.dispose();
      for (const f of fallMaterials.values()) f.material.dispose();
      ctx.scene.remove(group);
    },
  };
}
