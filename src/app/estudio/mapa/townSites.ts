// A town is planned on the close-up terrain. Its layout can outlive a zoom,
// a new tile and a new neighbour, all of which can change its footings.
import { regroundWall } from "./cityWalls";
import { reachOf as padReach, type Pad } from "./pads";
import type { FineGround } from "./terrain";
import type { TownPlan } from "./townCatalog";
import type { Built, BuildContext } from "./townData";
import { townGround, type TileLevel } from "./townGround";
import type { TownSiteContext, TownBounds } from "./townContext";
import { METER } from "./units";

export type TownArea = { min: { x: number; z: number }; max: { x: number; z: number } };
export type GroundStamp = { epoch: number; tiles: Set<string> };

// Include what a town can build beyond its wall (flocks, presses, boats).
// The worker and the housing check must start from the same tile coverage.
export function townReach(
  town: Pick<TownPlan, "id" | "era">,
  project: BuildContext["project"],
  centerOf: BuildContext["centerOf"],
): TownBounds {
  const points = town.era.walls.map(([lat, lon]) => project(lat, lon));
  if (!points.length) points.push(project(...(centerOf(town.id) ?? [0, 0])));
  const x = points.reduce((sum, p) => sum + p[0], 0) / points.length;
  const z = points.reduce((sum, p) => sum + p[1], 0) / points.length;
  const radius = Math.max(...points.map((p) => Math.hypot(p[0] - x, p[1] - z)));
  const reach = radius * 3.6 + 400 * METER;
  return { minX: x - reach, maxX: x + reach, minZ: z - reach, maxZ: z + reach };
}

export function createTownSites(ctx: TownSiteContext, crowdCap: number, note: (message: string) => void) {
  let epoch = 0;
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
  const scalePads = (pads: Pad[], k: number) => pads.map((p) => ({ ...p, y: p.y * k }));

  const mirror = (id: string, kept: Pad[]) => {
    if (kept.length) padMirror.set(id, kept);
    else padMirror.delete(id);
    return kept;
  };
  const atCurrentRelief = (pads: Pad[]) => scalePads(pads, reliefNow() / NEAR);
  const buildCtx: BuildContext = {
    project: ctx.project,
    groundAt: (x, z) => (ctx.groundAt(x, z) * NEAR) / reliefNow(),
    baseGroundAt: (x, z) => (ctx.baseGroundAt(x, z) * NEAR) / reliefNow(),
    roads: ctx.roads,
    centerOf: ctx.centerOf,
    unproject: ctx.unproject,
    waterAt: ctx.waterAt,
    crowdCap,
    clearings: ctx.clearings,
    setPads: (id, pads) => mirror(id, ctx.setPads(id, atCurrentRelief(pads))),
  };

  // A worker result affects the next build immediately. The visible town
  // still needs its old ground until all its new buildings are ready.
  const stagePads = (id: string, pads: Pad[]) => mirror(id, ctx.padsKept(atCurrentRelief(pads)));
  const showPads = (built: Built[], building: boolean) => {
    const ahead = building ? [...padMirror] : [];
    const pads = new Map(built.map((b) => [b.id, b.pads]));
    ctx.keepPads(pads);
    padMirror.clear();
    for (const [id, list] of pads) if (list.length) padMirror.set(id, list);
    for (const [id, list] of ahead) padMirror.set(id, list);
  };

  const reachOf = (t: TownPlan) => townReach(t, ctx.project, ctx.centerOf);
  const NONE = new Map<string, FineGround>();
  // The loaded tiles (ids level/key, groundOf's order) over a box in world x, z.
  // `ahead`: with those about to be drawn too.
  const tilesOver = (box: TownBounds, ahead: boolean) => {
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

  const stoodAt = new WeakMap<Built, number>();
  // The finer tiles each town was built on, and those it stands on now (their
  // ids), with the box it asked the ground about. The same tiles are the same
  // ground: a town built on tiles that were ready but not drawn yet (`ahead`)
  // is right as it is once they are, and is not built again for them.
  const grounded = new WeakMap<Built, { box: TownBounds; built: string; stands: string }>();
  const tilesKey = (box: TownBounds, ahead: boolean) =>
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
  const settleBuilt = (b: Built, t: TownPlan, was: GroundStamp) => {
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
  const groundFor = (t: TownPlan) => ({ epoch, tiles: new Set(ctx.ground ? tilesOver(reachOf(t), false).map((x) => x.id) : []) });
  // How far a town reaches from its centre (streets, houses, blocks, walls,
  // the roads out of its gates), for telling which ground it stands on.
  const extents = new WeakMap<Built, number>();
  const extentOf = (b: Built) => {
    const cached = extents.get(b);
    if (cached !== undefined) return cached;
    // Squared: a new year asks for all its towns at once, some 400,000
    // points, and Math.hypot took 21 ms of one frame over them.
    const [cx, cz] = b.center;
    let square = 0;
    const reach = (x: number, z: number) => {
      const d = (x - cx) * (x - cx) + (z - cz) * (z - cz);
      if (d > square) square = d;
    };
    for (const st of b.streets) for (const p of st.points) reach(p[0], p[1]);
    for (const st of b.exits) for (const p of st.points) reach(p[0], p[1]);
    for (const h of b.houses) reach(h[0], h[1]);
    for (const k of b.blocks) reach(k.x, k.z);
    for (const m of b.models) reach(m.position.x, m.position.z);
    for (const p of b.poly ?? []) reach(p[0], p[1]);
    // A margin for the pads and anything placed past the last point.
    const r = Math.sqrt(square) + 0.02;
    extents.set(b, r);
    return r;
  };
  /**
   * Measures the towns not measured yet, about a millisecond a step: the
   * first `update` after a new year wants every town's reach at once.
   */
  function* measureSteps(towns: Iterable<Built>): Generator<unknown, void, undefined> {
    let since = performance.now();
    for (const b of towns) {
      if (extents.has(b)) continue;
      extentOf(b);
      if (performance.now() - since < 1) continue;
      yield "measure";
      since = performance.now();
    }
  }

  const waitingForTiles = (towns: Built[]) => {
    if (!ctx.ground) return false;
    let waits = false;
    for (const b of towns) {
      if (b.epoch === epoch || !b.exact) continue;
      groundsOf(b);
      const g = grounded.get(b);
      waits ||= !!g && b.exact && tilesKey(g.box, false) !== g.built;
    }
    return waits;
  };

  // Far towns whose ground changed since they were last stood on it (reground).
  const late = new Set<Built>();
  // The ground under each of a town's models and blocks at full relief, kept:
  // while zooming only the relief changes, a dozen times a second at worst,
  // and reading it again for every copy took ~1.1 s of a 16 s zoom, up to
  // 25 ms of it in one frame. Read again (a batch a step) once new tiles or
  // pads changed it. `tiles`: those it was read from (tilesKey), empty when
  // they changed meanwhile.
  const footings = new WeakMap<Built, { pads: string; tiles: string; y: Float64Array }>();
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

  // Blocks are copied into staging meshes first. Model heights change
  // when that list is submitted, and walls only when it reaches the screen.
  function* regroundOne(b: Built, pads: Pad[], relief: number, ground: (x: number, z: number) => number): Generator<unknown, () => (() => void) | null | undefined, undefined> {
    const at = epoch;
    const box = grounded.get(b)?.box;
    const tiles = box ? tilesKey(box, false) : "";
    const under = padsUnder(b, pads);
    let full = footings.get(b);
    // (New tiles are drawn a moment before `update` hears of them: a town stood
    // on its old heights in between, and set down as standing on the new
    // tiles, was passed over by that update and stayed up to 86 m off.)
    if (!full || full.pads !== under || full.tiles !== tiles) {
      full = { pads: under, tiles, y: new Float64Array(b.models.length + b.blocks.length) };
      let n = 0;
      for (const { position } of b.models) {
        full.y[n] = ground(position.x, position.z);
        if (++n % 64 === 0) yield "reground";
      }
      for (const p of b.blocks) {
        full.y[n] = ground(p.x, p.z);
        if (++n % 64 === 0) yield "reground";
      }
      if (box && tilesKey(box, false) !== tiles) full.tiles = "";
      // Kept only if the ground stayed as it was meanwhile.
      if (epoch === at) footings.set(b, full);
    }
    late.delete(b);
    const { y, tiles: stands } = full;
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

  // Ground updates may touch only a handful of towns. A town can keep
  // standing on unchanged tiles even if the global epoch has advanced.
  const update = (
    areas: TownArea[] | undefined,
    renewed: TownArea[] | undefined,
    cache: Map<string, Built>,
    job: { done: Map<string, Built>; old: Map<string, Built> } | null,
    far: (b: Built) => boolean,
  ) => {
    epoch++;
    const on = (list: TownArea[], b: Built) => {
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
        const stamp = grounded.get(b);
        if (!touched(b) || (stamp && tilesKey(stamp.box, false) === stamp.stands)) b.epoch = epoch;
        else if (far(b)) {
          b.epoch = epoch;
          late.add(b);
        }
      };
      for (const b of cache.values()) keep(b);
      if (job) for (const b of job.done.values()) keep(b);
    }
  };

  // Compare the worker's terrain sampler to the scene's for ?depurar.
  const groundCheck = (t: TownPlan | undefined, points: number) => {
    if (!ctx.ground || !t) return null;
    const box = reachOf(t);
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
  };

  return {
    buildCtx, reliefNow, stagePads, showPads,
    pads: () => [...padMirror],
    reachOf, tilesOver, groundFor, settleBuilt, waitingForTiles, groundCheck,
    get epoch() { return epoch; },
    needsPlacement: (b: Built, relief: number) => b.epoch !== epoch || stoodAt.get(b) !== relief,
    regroundOne, update, measureSteps,
    drop: (b: Built) => late.delete(b),
    hasDeferred: () => late.size > 0,
    expireDeferred() {
      for (const b of late) b.epoch = -1;
      late.clear();
    },
  };
}

export type TownSites = ReturnType<typeof createTownSites>;
