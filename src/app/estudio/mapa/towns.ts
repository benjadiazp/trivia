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
import type { TownContext } from "./townContext";
import { createTownCatalog, type TownPlan } from "./townCatalog";
import { availableTown, beginTownJob, claim, nextTowns, reconcileTowns, wanted, type TownJob } from "./townJobs";
import { createTownSites, type TownArea } from "./townSites";
import { createTownWorker, type Inflight, type TownResult } from "./townWorkerClient";
import { BUDGET } from "./memory";
import { createTownModels } from "./townModels";
import { runAll, type WorkHandle } from "./frameWork";
import { surfaceOf } from "./townData";
import { buildEraSteps, geometryFrom, inside, monumentKey, unpackBuiltSteps, type Built } from "./townBuild";
import { patchAt } from "./crowdGround";
import { createTownWalls } from "./townWalls";
import { blockedIn, countrysideOf, indexTowns, paintableOf, soiledOf, streetNear, terraceAt, TOWN_REACH } from "./townQueries";
import { sunGroup } from "./sunCasters";
import { createTownMonuments } from "./townMonuments";
import { createTownCrowds } from "./townCrowds";
import { stepWalkers } from "./townWalkers";
import { fingerprintTowns, offGroundOf, watchCrowd } from "./townsDebug";

export { REAL_TOWNS, type TownPlace } from "./townBuild";

export type { OnModels, TownContext } from "./townContext";

export function createTowns(ctx: TownContext) {
  // For the benchmarks: the building's last events, with the time.
  const workerLog: string[] = [];
  const note = (text: string) => {
    workerLog.push(`${Math.round(performance.now())} ${text}`);
    if (workerLog.length > 1000) workerLog.shift();
  };
  const sites = createTownSites(ctx, BUDGET.crowd, note);
  const { buildCtx, reliefNow } = sites;
  const catalog = createTownCatalog(buildCtx, ctx.places, BUDGET.keepYears);
  const { realCenter, placeCenter } = catalog;
  // The relief the towns shown stand on, and the one they are being set on
  // (showSteps). While the ground is drawn at another (the camera zooms) the
  // whole of them is stretched to it: `group` here, their models' copies in
  // their shaders (webgpu/models.ts setRelief).
  let stood = 1;
  let standing = 1;
  /** The ground at the relief the towns are being set on. */
  const groundStood = (x: number, z: number) => (ctx.groundAt(x, z) * standing) / reliefNow();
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
  const resume = () => {
    if (job) continueJob(job);
  };
  const models = createTownModels(ctx.bring, () => built, () => stood, resume);
  // Walls brought down by a story (Jericó): seconds since they gave way.
  // Kept here so a rebuild (new ground, new relief) keeps them down.
  const fallen = new Map<string, number>();
  const breaches = new Map<string, { x: number; z: number; r: number }>();
  // The walls (townWalls.ts): one mesh for each town.
  const { dispose: disposeWalls, wallMaterial, fallMaterials, wallMeshes, dropWall, wallDetail, drawWalls, bringWalls, applyFall } = createTownWalls({ group, wall: () => ctx.gpu.wall(), shadows: ctx.shadows, built: () => built, focus: () => focus, fallen, breaches });
  // The great buildings, each made by monuments.ts, merged into one mesh (townMonuments.ts).
  const monumentMaterial = ctx.gpu.monument();
  const monuments = createTownMonuments(group, monumentMaterial, ctx.shadows, !!ctx.sunShade);
  const { monumentCache, monumentSteps, bringMonuments } = monuments;
  // Where streets cross: a grid of cells listing the street points in each.
  let crossings: Map<string, [number, number][]>[] = [];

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
  const cache = new Map<string, Built>();
  const allTowns = () => near ? catalog.forYear(year) : [];
  // Walls brought down go back up before anything is measured again.
  const raiseWalls = () => {
    for (const b of cache.values()) for (const w of b.wallModels) w.inst.visible = true;
  };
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
    if (!at) return 0;
    // (Asked of every town every frame: Math.hypot makes garbage of its numbers.)
    const dx = b.center[0] - at.x;
    const dz = b.center[1] - at.z;
    return Math.sqrt(dx * dx + dz * dz);
  };
  function* blocksSteps(next: Built[], ground: (x: number, z: number) => number, pause: () => void): Generator<unknown, () => void, undefined> {
    const of = next.filter((b) => focusTo(b) < BLOCKS_REACH);
    const all = of.flatMap((b) => b.blocks);
    const origin = { x: Math.round(aim()?.x ?? 0), z: Math.round(aim()?.z ?? 0) };
    const heights = new Map(all.flatMap((k) => (k.monument ? [[k, k.y] as const] : [])));
    const great = yield* monumentSteps([...heights.keys()], origin, ground, pause);
    const show = yield* blockLayer.prepareSteps(all.filter((k) => !k.monument), origin);
    const showGreat = bringMonuments(great, origin);
    const casters = ctx.sunShade ? [...heights.keys()].flatMap((k) => sunGroup(k) ?? []).sort((a, b) => Math.hypot(a.x - origin.x, a.z - origin.z) - Math.hypot(b.x - origin.x, b.z - origin.z)) : [];
    return () => {
      blocksOf = new Set(of);
      greatAt = heights;
      show();
      showGreat();
      ctx.sunShade?.set(casters);
    };
  }
  /** The blocks of the towns shown, for where the camera has come to. */
  const blocksHere = () => {
    if (blocksTask || models.pending || !ctx.work || !built.some((b) => focusTo(b) < BLOCKS_WITHIN && !blocksOf.has(b))) return;
    const version = builtVersion;
    const steps = function* (): Generator<unknown, void, undefined> {
      const show = yield* blocksSteps(built, groundStood, () => {});
      // (The towns changed meanwhile: they came with their own.)
      if (builtVersion === version) show();
    };
    blocksTask = ctx.work.add("towns blocks", timed("towns blocks", steps()), { drawless: true, onDone: () => (blocksTask = null) });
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
  let job: TownJob | null = null;
  // A cancelled job may already have moved pads or staged walls, even
  // if the timeline returns to the same year before anything was shown.
  let settled = false;
  const skipWallOf = (t: TownPlan) => !wallsAsked.has(t.id) && !wallsWanted(realCenter.get(t.id) ?? placeCenter.get(t.id));

  /** The yards between the houses (townYards.ts) only where they can be seen: a town built from afar gets them on the way in (stale). */
  const skipYardsOf = (t: TownPlan) => {
    const c = cache.get(t.id)?.center ?? realCenter.get(t.id) ?? placeCenter.get(t.id);
    const at = aim();
    // (A margin: a built town's centre is its walls' middle, not the place's point.)
    return !at || !c || Math.hypot(c[0] - at.x, c[1] - at.z) >= REACH * 1.15;
  };

  // Answers being made into towns (frameWork tasks), whatever job they came for.
  const unpacking = new Map<WorkHandle, TownPlan>();

  const worker = createTownWorker(ctx, sites, {
    note,
    receive: onAnswer,
    retry(town) {
      if (!job) return;
      if (town && wanted(job, town)) job.inline.unshift(town);
      continueJob(job);
    },
  });
  // A little: a slow network must not leave the hill empty.
  const GROUND_WAIT_MS = 900;
  /** Asks the worker for the job's next town, with the ground near it and the pads standing. */
  const sendNext = (j: TownJob) => {
    if (worker.pending || j !== job) return;
    // The camera went elsewhere meanwhile: the towns there first.
    const at = aim();
    if (at && (!j.sortedAt || Math.hypot(at.x - j.sortedAt.x, at.z - j.sortedAt.z) > REACH / 2)) nearestFirst(j);
    const t = j.todo[0];
    if (!t) return;
    // Its fine ground is on its way: built on that, once, rather than now and again in a moment.
    if (awayOf(t) < REACH && ctx.groundComing?.(sites.reachOf(t)) && performance.now() - j.since < GROUND_WAIT_MS) {
      retryIn(30);
      return;
    }
    j.todo.shift();
    const center = realCenter.get(t.id);
    if (ctx.bring && center && awayOf(t) < REACH && aimAway() < EARLY_AWAY) models.bringGreat(t, year, center);
    const t0 = performance.now();
    worker.send(t, j.year, skipWallOf(t), skipYardsOf(t), [...monumentCache.keys()]);
    timeMain("towns ask", performance.now() - t0);
  };
  function* unpackSteps(f: Inflight, a: Extract<TownResult, { type: "built" }>): Generator<unknown, void, undefined> {
    const b = yield* unpackBuiltSteps(a.data, ctx.groundAt, f.todo.id);
    sites.settleBuilt(b, f.todo, f);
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
  function onAnswer(f: Inflight, a: TownResult, t0: number) {
    const j = job;
    if (a.type === "failed") {
      // Built here instead; a town that fails here too is left out.
      ctx.work?.fail(`towns worker ${f.todo.id}`, a.error);
      if (j && wanted(j, f.todo)) j.inline.push(f.todo);
    } else {
      // The ground it asked about outside the tiles it was given, where the
      // scene has one: it would differ from a town built here. Built here.
      const box = a.asked;
      const missed = Number.isFinite(box.minX) && sites.tilesOver(box, true).some((x) => !f.tiles.has(x.id) && f.all.has(x.id));
      if (missed) {
        work.missed++;
        if (j && wanted(j, f.todo)) j.inline.push(f.todo);
      } else if (j && wanted(j, f.todo)) {
        sites.stagePads(f.todo.id, a.data.padsIn);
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
  }

  /** The job goes on: the next town asked, the towns to build here started, the finish once all are in. */
  const continueJob = (j: TownJob) => {
    if (j !== job) return;
    showEarly(j);
    if (worker.available) sendNext(j);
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
    if (models.pending || j.finishing || j.todo.length || j.inline.length || j.current || j.inlineHandle || worker.pending || unpacking.size || j.earlyHandle) return;
    // (Both asked for at once.)
    const fields = fieldsIn(j, false);
    if (!filesIn(j, j.list.flatMap((t) => j.done.get(t.id) ?? [])) || !fields) return;
    j.finishing = true;
    const steps = timed("towns", showSteps(j, false));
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
  const bringTown = (b: Built) => {
    if (ctx.bring && isNear(b) && aimAway() < EARLY_AWAY) models.bringTown(b);
  };

  // Recheck the current job if a file, field or tile is still pending.
  // Share a single timer across all three so a newer check replaces it.
  let filesTimer = 0;
  const retryIn = (ms: number) => {
    clearTimeout(filesTimer);
    filesTimer = window.setTimeout(resume, ms);
  };
  const FILES_WAIT_MS = 5000;
  /** Whether these towns' models can be drawn; else the job is gone on with a little later. */
  const filesIn = (j: TownJob, towns: Built[]) => {
    // Nothing of a town shown yet on this page: no earlier one to keep.
    if (!blockGroup.visible) return true;
    if (towns.every((b) => built.includes(b) || models.ready(b))) return true;
    j.filesSince ||= performance.now();
    if (performance.now() - j.filesSince > FILES_WAIT_MS) return true;
    retryIn(50);
    return false;
  };
  // Built on tiles that are ready and not drawn yet, a town would first be
  // stood on the coarser ground and a moment later on its own: it waits for
  // them, this long at most after its year was asked for.
  const TILES_WAIT_MS = 3000;
  const groundIn = (j: TownJob, towns: Built[]) => {
    if (!sites.waitingForTiles(towns) || performance.now() - j.since > TILES_WAIT_MS) return true;
    retryIn(30);
    return false;
  };
  // A year's towns near the camera take the place of the year's before only
  // with their fields (the old town stands on its own meanwhile): never on
  // the last year's, nor on bare land. This long at most.
  const FIELDS_WAIT_MS = 6000;
  let flushing = false;
  let fieldsFor: { key: string; since: number; in: () => boolean } | null = null;
  const fieldsIn = (j: TownJob, early: boolean) => {
    // Nothing of a town shown yet on this page: nothing is held for its fields.
    if (flushing || !ctx.fieldsAhead || !blockGroup.visible || aimAway() > EARLY_AWAY) return true;
    const next = nextTowns(j, early, built, cache);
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
    retryIn(30);
    return false;
  };
  /** How far a town's place is from where the camera looks. */
  const awayOf = (t: { id: string }) => {
    const c = realCenter.get(t.id) ?? cache.get(t.id)?.center ?? placeCenter.get(t.id);
    const at = aim();
    return at && c ? Math.hypot(c[0] - at.x, c[1] - at.z) : Infinity;
  };
  const nearestFirst = (j: TownJob) => {
    const at = new Map(j.todo.map((t) => [t, awayOf(t)] as const));
    j.todo.sort((a, b) => at.get(a)! - at.get(b)!);
    const to = aim();
    j.sortedAt = to && { ...to };
  };
  // Finer ground drawn while the rest of the map's towns are still being built
  // (15-20 s on a fresh page) left those already shown on the coarser one until
  // the last was in: Jerusalén's houses 50 m inside its hill, its Temple in the
  // air. They are stood on it as soon as the tiles rest: the town looked at
  // first, those farther off a little later.
  let lateTimer = 0;
  let epochAt = 0;
  let restoodAt = 0;
  const RESTAND_MS = { near: 400, far: 1500 };
  /** Whether towns on screen stand on ground no longer the one drawn, and it is time to mend it. */
  const sunk = () => {
    const now = performance.now();
    if (now - epochAt < RESTAND_MS.near || now - restoodAt < RESTAND_MS.far) return false;
    const off = built.filter((b) => b.epoch !== sites.epoch && focusTo(b) < FAR);
    return off.some(isNear) || (off.length > 0 && now - epochAt > RESTAND_MS.far);
  };
  // Asked again until they stand: a town coming in from the worker asks too, but
  // on a busy PC one of them (Jerusalén) took 8 s, and Rabá waited 80 m under.
  let mendTimer = 0;
  const mendSoon = () => {
    clearTimeout(mendTimer);
    mendTimer = window.setTimeout(() => {
      if (!job || !built.some((b) => b.epoch !== sites.epoch && focusTo(b) < FAR)) return;
      if (sunk()) showEarly(job);
      mendSoon();
    }, RESTAND_MS.near + 20);
  };
  /**
   * Shows the towns round the camera once they are all in, without waiting
   * for the rest of the map's: until then the far ones stay as they were.
   */
  const showEarly = (j: TownJob) => {
    if (!ctx.work || !focus || aimAway() > EARLY_AWAY || j.earlyHandle || j.finishing || models.pending) return;
    // Nothing left but the finish: it shows them all.
    if (!j.todo.length && !j.inline.length && !j.current && !worker.pending && !unpacking.size) return;
    const around = j.list.filter((t) => awayOf(t) < REACH);
    const mend = sunk();
    // (To mend those shown, whatever is in so far does: with no town by the
    // view's aim, or one of them still to build, the rest stood sunk until the last.)
    if (!around.length && !mend) return;
    const now = around.map((t) => availableTown(j, t, cache)).filter((b): b is Built => !!b);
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
    if (job) {
      job.handle?.cancel();
      job.inlineHandle?.cancel();
      // (What is being shown early goes on: tiles coming in every half second
      // would keep it from ever being seen. It is stood on the new ground after.)
      if (job.year !== year) job.earlyHandle?.cancel();
      restarts++;
    }
    const tPlan = performance.now();
    const list = allTowns();
    planMs = Math.round(performance.now() - tPlan);
    timeMain("plan", performance.now() - tPlan);
    const plans = reconcileTowns(list, job, cache, isNear, stale);
    const { todo, done, old } = plans;
    // Adjacent years often have exactly the same towns, roads and ground.
    // Keep the placement, fields and crowds when nothing is changing.
    if (yearChange && settled && !job && !models.pending && !worker.pending && !unpacking.size && !fieldsFor && !todo.length &&
        list.length === built.length && stood === reliefNow() &&
        built.every((b, i) => b.key === list[i].key && cache.get(b.id) === b && b.epoch === sites.epoch)) {
      note("year: towns unchanged");
      work.unchangedAt = performance.now();
      finishUpdating();
      return;
    }
    settled = false;
    // The town in the worker comes from there, if it is still wanted as it was.
    if (worker.pending && !claim(todo, worker.pending)) worker.cancelBuild();
    job = beginTownJob(plans, year, job, unpacking);
    nearestFirst(job);
    note(`rebuild: ${todo.length} to build, ${done.size} kept, ${old.size} on old ground`);
    if (todo.length) worker.start(realCenter.keys(), placeCenter.keys());
    continueJob(job);
  };
  /** Builds the job's towns to be built here, step by step. */
  function* inlineSteps(j: TownJob): Generator<unknown, void, undefined> {
    for (;;) {
      if (!j.current) {
        const t = j.inline.shift();
        if (!t) break;
        // The ground it is built on: a change while it is built is caught when it is shown.
        j.current = { todo: t, on: sites.groundFor(t), cpu: 0, steps: buildEraSteps(t.id, t.era, j.year, buildCtx, skipWallOf(t), skipYardsOf(t)) };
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
        sites.settleBuilt(b, c.todo, c.on);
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
  const busy = () => !!job || !!models.pending || !!worker.pending || unpacking.size > 0 || !!settleTimer;
  const settle = () => {
    clearTimeout(settleTimer);
    settleTimer = 0;
    settleSince = 0;
    rebuild(true);
    if (near) catalog.pruneGenerated();
  };
  /** A rebuild still under way (or waiting for the timeline to rest) is finished now: what the worker hasn't built is built here. */
  const flush = () => {
    models.showComing();
    if (settleTimer) settle();
    const j = job;
    if (!j) return;
    const t0 = performance.now();
    if (worker.pending && wanted(j, worker.pending)) j.inline.unshift(worker.pending);
    worker.cancelBuild();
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
    models.showComing();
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
  const { gpuCrowds, crowdEntries, driveCrowds, syncCrowds, crowdOnGpu } = createTownCrowds(ctx, models.tellModels);

  /**
   * Shows the job's towns: the heavy part (regrounding, the great buildings'
   * and the streets' meshes) in steps, out of sight; then the houses given to
   * the models' layer, and everything else swapped in the step that swaps
   * them, so no frame shows new streets under old houses.
   * An early swap reveals nearby towns while the job continues.
   */
  function* showSteps(j: TownJob, early: boolean): Generator<unknown, void, undefined> {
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
    const next = nextTowns(j, early, built, cache);
    const nextAreas = indexTowns(next);
    const pads = next.flatMap((b) => b.pads);
    const ground = ctx.groundWith(pads);
    for (const b of next)
      if (sites.needsPlacement(b, relief)) {
        if (isNear(b)) note(`${b.id}: stood again, built ${b.epoch === sites.epoch ? "at another relief" : "on ground " + b.epoch + " of " + sites.epoch}${b.exact ? "" : ", to be built again"}`);
        const steps = sites.regroundOne(b, pads, relief, ground);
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
    const { nextModels, nextCrossings } = yield* models.prepare(next, pause);
    for (const s of bringWalls(next)) {
      pause();
      yield s;
    }
    // The blocks worked out before the swap, put on screen in it.
    const showBlocks = yield* blocksSteps(next, (x, z) => ground(x, z) * relief, pause);
    // What the new towns are: their models moved and given to the models' layer.
    const tGive = performance.now();
    models.showComing();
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
      ctx.sunShade?.stretch(group.scale.y);
      for (const b of dropped) {
        sites.drop(b);
        dropWall(b);
      }
      for (const move of wallMoves) move?.();
      built = next;
      townIndex = nextAreas;
      builtVersion++;
      crossings = nextCrossings;
      // (The worker goes on from the pads of the towns it has built, shown or not.)
      sites.showPads(built, !!job);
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
    models.submit({ built: next, models: nextModels, relief, show });
    pause();
  }


  return {
    group,
    /** The footings, yards and steps: their meshes come here (scene.ts parents). */
    blockGroup,
    /**
     * The towns built now, for their farmland (farmland.ts): middle, radius,
     * outline, the streets out of their gates and what they set down outside
     * (threshing floors, presses, folds, the well), which no field covers.
     */
    countryside: () => countrysideOf(built),
    /** Is this spot inside a built town's walls (or near its middle, for an open town)? */
    contains: (x: number, z: number) => townIndex.contains(x, z),
    /** Grows when the towns standing change (a build finishing): the painted roads redraw their ring against it. */
    version: () => builtVersion,
    /** Every standing town, for the painted roads (roads.ts): its outline, gates and ways out, streets. */
    paintable: () => paintableOf(built),
    soiled: () => soiledOf(built),
    /** What lays shade on the ground (houseShade.ts). */
    casting: () => ({ built, down: fallen }),
    /** Brings a town's walls down: seconds since they gave way, or null standing. True when copies were hidden or shown. */
    fall(id: string, since: number | null, breach?: { x: number; z: number; r: number }) {
      flushWalls(id);
      if (fallen.get(id) === (since ?? undefined)) return false;
      if (since != null) fallen.set(id, since);
      else fallen.delete(id);
      if (since != null && breach) breaches.set(id, breach);
      else breaches.delete(id);
      return applyFall();
    },
    /**
     * A town's walls as pieces to break (debris.ts): each stretch, tower and
     * gate with its size, when it gives way and which way is out. Not the
     * part with Rahab's house, which stood.
     */
    breakables(id: string, color: string, breach?: { x: number; z: number; r: number }): Breakable[] {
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
      return breach ? out.filter((p) => Math.hypot(p.x - breach.x, p.z - breach.z) < breach.r * METER) : out;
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
      // The houses themselves are of these shapes, not only the yards between
      // them: hidden past 2.5 km, most of a town was bare ground with dots.
      for (const part of ["yard", "court", "tiled"]) blockLayer.show(part, away < BLOCKS_REACH);
      // (Built from afar, before the camera came: again as it is seen near by.)
      if (near && !models.pending && (job ? [...job.done.values()].some((b) => isNear(b) && (!b.exact || b.noYards)) : built.some(stale))) rebuild();
      if (near) blocksHere();
      // (Built before the camera came.)
      if (near) for (const b of built) if (!models.requested(b)) bringTown(b);
      wallDetail();
    },
    /** Each frame, until the blocks show: with the houses of the town nearest the view (`ready`: these models can be drawn). */
    showBlocks(ready: (models: Set<string>) => boolean) {
      if (blockGroup.visible || !built.length) return;
      blocksSince ||= performance.now();
      const town = built.reduce((a, b) => (b.houses.length && focusTo(b) < focusTo(a) ? b : a));
      blockGroup.visible = models.housesReady(town, ready) || performance.now() - blocksSince > BLOCKS_ALONE_MS;
    },
    /** The ground is drawn at another height: the towns follow it at once, stretched, until they are set on it (reground). */
    setRelief(k: number) {
      group.scale.y = k / stood;
      ctx.sunShade?.stretch(group.scale.y);
    },
    /** `fn` gets the towns' copies as they change, the relief they stand on, and what it calls in the step that puts them on screen. */
    onModels: models.onModels,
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
        const dx = b.center[0] - focus!.x;
        const dz = b.center[1] - focus!.z;
        if (dx * dx + dz * dz > REACH * REACH) return;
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
    workStats: () => ({ ...work, longest: Math.round(work.longest * 10) / 10, mainMs: Math.round(work.mainMs), workerMs: Math.round(work.workerMs), workerState: worker.state, asking: worker.pending?.id ?? null, unpacking: unpacking.size, log: workerLog.slice() }),
    /**
     * For ?depurar: the worker's copy of the ground (townGround.ts) made
     * here from the same tiles, pads and relief, against the scene's own
     * ground at points round a town: the largest difference (world units)
     * and the points where water differs.
     */
    groundCheck(id: string, points = 4000) {
      if (!ctx.ground) return null;
      return sites.groundCheck(allTowns().find((x) => x.id === id), points);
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
    busy,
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
      return { ...offGroundOf(towns, (x, z) => (ctx.groundAt(x, z) * stood) / reliefNow(), metres), of: towns.length, busy: busy() };
    },
    /** For ?depurar: where a town's crowd is and what each one is doing. */
    people(id: string) {
      flush();
      const b = built.find((t) => t.id === id);
      return b?.crowd?.agents.map((a) => ({ role: a.role, goal: a.goal, model: a.inst.model, x: a.inst.position.x, z: a.inst.position.z, linger: a.linger, inst: a.inst })) ?? [];
    },
    /** Before `reground`, in steps: how far each town of the year reaches, for telling which of them the new ground touches. */
    measureSteps: () => sites.measureSteps([...cache.values(), ...(job?.done.values() ?? []), ...(job?.old.values() ?? [])]),
    /**
     * The ground changed (relief, fine tiles): build again on it. With
     * `areas` (tiles streamed in or let go, boxes in world units) only the
     * towns that stand on them; the rest keep their ground, and if none
     * does nothing is built (a rebuild of the towns by the camera takes
     * about a second).
     */
    reground(areas?: TownArea[], renewed = areas) {
      epochAt = performance.now();
      sites.update(areas, renewed, cache, job, (b) => !!focus && Math.hypot(b.center[0] - focus.x, b.center[1] - focus.z) > FAR);
      if (areas) {
        // Once the tiles rest, the far ones too, all together (a hill's town
        // stood up to 150 m over its new ground until the next zoom).
        clearTimeout(lateTimer);
        if (sites.hasDeferred())
          lateTimer = window.setTimeout(() => {
            sites.expireDeferred();
            if (near) rebuild();
          }, 2500);
        if (!job && (models.pending ?? built).every((b) => b.epoch === sites.epoch)) return;
      }
      if (near) rebuild();
      mendSoon();
    },
    dispose() {
      stopJob();
      blocksTask?.cancel();
      clearTimeout(filesTimer);
      clearTimeout(mendTimer);
      models.dispose();
      clearTimeout(updateTimer);
      clearTimeout(lateTimer);
      worker.dispose();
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
