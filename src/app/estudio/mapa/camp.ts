// Israel's camp in the wilderness, at its real size: some three million
// people (Perspicacia «Campamento») in about 300,000 goat-hair tents, laid
// out as Números 2-3 orders it once the tabernacle stood (1512 a.E.C.): the
// tabernacle in its court in the middle, the Levites round it (Moisés,
// Aarón and the priests east, Cohat south, Guersón west, Merarí north), and
// the twelve tribes beyond in four divisions of three, each by its banner.
// Before the tabernacle (1513) the tribes camp in looser clusters. The
// research is in ~/trivia-research-cache/research/stories/camp.md.
//
// Where: each stop has a mask of the ground flat and dry enough for tents,
// worked out once from the terrain (scripts/build-camp-sites.mjs), so the
// camp follows the land (at Sinaí it fills the plain of er-Raha and the wadi
// floors around it) and is laid out the same way whatever tiles are loaded.
//
// Drawing: far too many tents for the model layer (models.ts), so the camp
// draws itself, by distance:
// - beyond ~900 m, a run of five tents along a row is one copy (20
//   triangles; 10 from 2.5 km, 4 from 6 km), and from 2.5 km the blocks of
//   3 km × 3 km are one draw;
// - nearer, each tent is a small ridge (6 triangles);
// - within a few hundred metres, a tent in code (34 triangles);
// - the nearest few dozen are the Meshy tent, with the people walking the
//   lanes (crowd.ts), the flocks in their folds, the tabernacle and the
//   carts going to the model layer like any other copies.
// Each layer is an instanced mesh per block, written once and culled whole,
// so a frame costs a loop over a few hundred blocks.
import * as THREE from "three";
import { METER } from "./units";
import type { ModelInstance } from "./models";
import type { Vfx } from "./vfx";
import { TABLEAUX } from "./tableau";
import { createCrowd, type Poi } from "./crowd";
import { dressOf } from "./cityProfiles";
import { sunAt } from "./sky";
import { runAll, type FrameWork, type WorkHandle } from "./frameWork";
import { BIG_CHUNK, BLOCK, CELL, COURT, LANE, PITCH, SIDES, SITES, STAYS, TRIBES, keyOf, layoutSteps, rng, slotPos, unpackLayout, type LatLon, type Layout, type Stay } from "./campLayout";
import { bannerGeometry, farRun, farTents, midTent, miniTent, rowTents, softSprite } from "./campShapes";
import { campMatrix, createBlockMeshes, type CampBlock, type CampGroup } from "./campBlocks";
import { createPillar } from "./campPillar";

import { bundledWorker } from "./bundledWorker";
import type { CampAnswer, CampAsk } from "./camp.worker";
import { inSpring, oasisPalms, oasisPeople, springMeshes, springs } from "./campOasis";

export { MARCH_ORDER } from "./campLayout";

// --- The camp on the map -------------------------------------------------------

// Distances (metres) at which each way of drawing takes over.
const MID_RANGE = 450;
// Beyond ~900 m the small tents were a dotted grid two pixels wide the
// anti-aliasing smoothed away: the runs of rows read from there on.
const MINI_RANGE = 900;
const FAR_RANGE = 2500;
const FARTHER_RANGE = 6000;
const ROWS_RANGE = 30000;
// The side of a group of blocks drawn as one from afar, in blocks.
const GROUP = 3;
const NEAR_RANGE = 110;
const NEAR_MAX = 40;
// People, flocks and fires around the point the camera looks at.
const PATCH = 220;

type Block = CampBlock;

/**
 * How much of the camp is struck, each 0-1: the tribes to the east, south,
 * west and north, the Levites, and the tabernacle (Números 10:14-28).
 */
export type Struck = { sides: [number, number, number, number]; levites: number; tabernacle: number; cloud?: Cloud };
/** The cloud off its place over the tabernacle (Números 10:11, 34): metres over the ground, and over whom (world x, z). */
export type Cloud = { up: number; at?: [number, number] };

export type CampOptions = {
  scene: THREE.Scene;
  camera: THREE.Camera;
  project: (lat: number, lon: number) => [number, number];
  unproject: (x: number, z: number) => [number, number];
  /** Ground height (world units, current relief) at a world x, z. */
  groundAt: (x: number, z: number) => number;
  /** The ground as drawn now around a point (the terrain's level of detail there); `key` changes with it. */
  drawnGround?: (x: number, z: number) => { key: object | null; at: (x: number, z: number) => number };
  /** Where a place of places.json is. */
  placeAt: (id: string) => LatLon | undefined;
  vfx: Vfx;
  /** The camp changed: its models, and (`ground`) where nothing else should grow. */
  changed: (ground: boolean) => void;
  /**
   * On WebGPU, where THREE.Points are one pixel: points of a size as quads
   * (webgpu/materials.ts pointSprites).
   */
  points?: (geometry: THREE.BufferGeometry, material: THREE.PointsMaterial) => THREE.Mesh;
  /** The building work's frame budget: a new stay is laid out a few ms after each frame. Without it, at once. */
  work?: FrameWork;
};

export function createCamp(o: CampOptions) {
  const group = new THREE.Group();
  group.name = "camp";
  o.scene.add(group);
  const [ox, oz] = o.project(30, 35);
  const [, dz] = o.project(30.001, 35);
  const [dx] = o.project(30, 35.001);
  // Degrees per world metre (the projection is linear).
  const perMeter = { lat: 0.001 / ((dz - oz) / METER), lon: 0.001 / ((dx - ox) / METER) };

  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 });
  const geometries = { mid: midTent(), mini: miniTent(), miniWide: miniTent(true), rows: rowTents(), far: farTents(), farther: farRun() };
  const glowMaterial = new THREE.PointsMaterial({ size: 8 * METER, map: softSprite(1), color: "#ffb35c", transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 });
  const bannerMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide });
  const mannaMaterial = new THREE.PointsMaterial({ size: 2, sizeAttenuation: false, color: "#f6f3ea", transparent: true, opacity: 0, depthWrite: false });

  // Elim's pools (campOasis.ts).
  const poolMaterial = new THREE.MeshStandardMaterial({ color: "#35605c", roughness: 0.12, metalness: 0.1 });
  const bankMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  let pools: THREE.Mesh[] = [];
  // The ground they were set on, as the terrain was drawn then.
  let poolsOn: object | null = null;
  // Its palms, there whatever the year; the story's camp adds the people.
  let palms: ModelInstance[] = [];
  const OASIS_RANGE = 9000;
  const dropPools = () => {
    for (const m of pools) {
      group.remove(m);
      m.geometry.dispose();
    }
    pools = [];
  };

  // The pillar of cloud and fire (campPillar.ts).
  const pillar = createPillar(group, o.camera);

  let year = NaN;
  let story: { to: LatLon; year: number } | null = null;
  let shown = true;
  // The camp being struck by a story (tales.ts march), and whether the blocks still show it.
  let struck: Struck | null = null;
  let strikeDrawn = false;
  let layout: Layout | null = null;
  const cache = new Map<string, Layout>();
  let blocks: Block[] = [];
  let allBlocks: Block[] = [];
  let groups: CampGroup[] = [];
  let cellBlocks = new Map<string, Block>();
  let epoch = 0;
  let banners: THREE.Mesh | null = null;
  let manna: THREE.Points | THREE.Mesh | null = null;
  const pointsOf = (g: THREE.BufferGeometry, m: THREE.PointsMaterial) => {
    if (!o.points) return new THREE.Points(g, m);
    const p = o.points(g, m);
    g.dispose();
    return p;
  };
  let near: ModelInstance[] = [];
  let fixed: ModelInstance[] = [];
  let nearSet = new Set<number>();
  let patch: { x: number; z: number } | null = null;
  let crowd: ReturnType<typeof createCrowd> | null = null;
  let fires: (() => void)[] = [];
  let fireAt: { x: number; z: number } | null = null;
  let altarSmoke: (() => void) | null = null;
  const eye = new THREE.Vector3();
  const world = (e: number, s: number): [number, number] => [layout!.cx + e * METER, layout!.cz + s * METER];
  const groundLocal = (e: number, s: number) => o.groundAt(layout!.cx + e * METER, layout!.cz + s * METER);
  /** The ground a block stands on: as the terrain is drawn there now. */
  const groundFor = (b: Block) => {
    const [x, z] = world(b.e0 + b.size / 2, b.s0 + b.size / 2);
    const g = o.drawnGround?.(x, z);
    b.drawnKey = g?.key ?? null;
    b.ground = g?.at ?? o.groundAt;
    return b.ground;
  };

  const stayFor = (step = story, y = year): { stay: Stay; year: number } | null => {
    // A step of the Éxodo being shown decides, while the timeline is on its year.
    if (step && step.year === y) {
      for (const st of STAYS)
        for (const p of st.story) {
          const at = o.placeAt(p.place);
          if (at && p.year === step.year && Math.hypot(at[0] - step.to[0], at[1] - step.to[1]) < 0.01) return { stay: st, year: step.year };
        }
      return null;
    }
    const st = STAYS.find((s) => s.years.includes(y));
    return st ? { stay: st, year: y } : null;
  };

  const disposeBlock = (b: Block) => {
    for (const m of [b.mini, b.rows, b.mid]) if (m) {
      group.remove(m);
      m.dispose();
    }
    if (b.glow) {
      group.remove(b.glow);
      b.glow.geometry.dispose();
    }
    b.mini = b.rows = b.mid = b.glow = undefined;
  };
  const dropGroup = (g: CampGroup) => {
    if (!g.mesh) return;
    group.remove(g.mesh);
    g.mesh.dispose();
    g.mesh = g.from = undefined;
  };
  const clear = () => {
    for (const g of groups) dropGroup(g);
    groups = [];
    for (const b of blocks) disposeBlock(b);
    for (const b of cellBlocks.values()) disposeBlock(b);
    blocks = [];
    allBlocks = [];
    cellBlocks = new Map();
    if (banners) {
      group.remove(banners);
      banners.geometry.dispose();
      banners = null;
    }
    if (manna) {
      group.remove(manna);
      manna.geometry.dispose();
      manna = null;
    }
    stopFires();
    altarSmoke?.();
    altarSmoke = null;
    crowd = null;
    patch = null;
    near = [];
    fixed = [];
    nearSet = new Set();
    // Nothing writes it until the next camp is laid out: the last one's would stand there alone.
    pillar.hide();
  };
  const stopFires = () => {
    for (const f of fires) f();
    fires = [];
    fireAt = null;
  };

  /** Chooses the stay for the year or the story step, and lays it out. */
  // The camp is laid out only once the camera comes within this distance of
  // it (metres): seen from further, it is under a pixel.
  const LAYOUT_RANGE = 45000;
  let pending: { stay: Stay; year: number } | null = null;
  const siteXZ = (st: Stay) => o.project(...SITES[st.site].center);
  const choose = () => {
    const pick = stayFor();
    const key = pick ? `${pick.stay.id}:${pick.year >= pick.stay.orderFrom ? 1 : 0}:${pick.year >= pick.stay.censusFrom ? 1 : 0}` : "";
    if ((layout?.key ?? laying?.key ?? (pending ? keyOfPick(pending) : "")) === key) return;
    clear();
    stopLaying();
    layout = null;
    pending = pick;
    if (pick) {
      o.camera.getWorldPosition(eye);
      const [sx, sz] = siteXZ(pick.stay);
      // Also when out of range if it was already being worked out ahead (the step frames it from afar).
      if (Math.hypot(eye.x - sx, eye.z - sz) / METER < LAYOUT_RANGE || preparing?.key === key) lay();
    }
    o.changed(true);
  };
  const keyOfPick = (pick: { stay: Stay; year: number }) => `${pick.stay.id}:${pick.year >= pick.stay.orderFrom ? 1 : 0}:${pick.year >= pick.stay.censusFrom ? 1 : 0}`;
  // Layouts being worked out in the frames' spare time (frameWork): the one
  // the view waits for (`laying`, first in the queue) and the next story
  // step's, worked out ahead in idle time (`preparing`, prepare()).
  type Job = { key: string; pick: { stay: Stay; year: number }; task: Generator<unknown, void, undefined>; made: Layout | null; handle: Pick<WorkHandle, "cancel"> | null };
  let laying: Job | null = null;
  let preparing: Job | null = null;
  const stop = (job: Job | null) => job?.handle?.cancel();
  const stopLaying = () => {
    stop(laying);
    laying = null;
  };
  const cacheLayout = (key: string, l: Layout) => {
    if (cache.has(key)) return;
    cache.set(key, l);
    if (cache.size > 3) cache.delete(cache.keys().next().value!);
  };
  const newJob = (key: string, pick: { stay: Stay; year: number }): Job => {
    const steps = layoutSteps(pick.stay, pick.year, o.project, perMeter);
    const job: Job = { key, pick, task: null!, made: null, handle: null };
    job.task = (function* () {
      job.made = yield* steps;
    })();
    return job;
  };
  // The worker that lays camps out (camp.worker.ts), started with the first
  // one; without it (it failed), the frames' spare time does the work.
  let worker: Worker | null = null;
  let workerOff = typeof Worker === "undefined";
  let seq = 0;
  const asked = new Map<number, Job>();
  const workerFailed = () => {
    workerOff = true;
    worker?.terminate();
    worker = null;
    const waiting = [...asked.values()];
    asked.clear();
    for (const job of waiting) if (job === laying || job === preparing) schedule(job, job === preparing);
  };
  const askWorker = (job: Job) => {
    if (!worker) {
      try {
        worker = bundledWorker(() => new Worker(new URL("./camp.worker.ts", import.meta.url), { type: "module" }));
      } catch {
        workerOff = true;
        schedule(job, job === preparing);
        return;
      }
      worker.onmessage = ({ data }: MessageEvent<CampAnswer>) => {
        const done = asked.get(data.seq);
        if (!done) return;
        if ("error" in data) return workerFailed();
        asked.delete(data.seq);
        done.made = unpackLayout(data.layout);
        finish(done);
      };
      worker.onerror = workerFailed;
    }
    const { stay, year } = job.pick;
    const at = ++seq;
    asked.set(at, job);
    const ask: CampAsk = { seq: at, stay: stay.id, year, center: siteXZ(stay), meeting: stay.meeting && o.project(...stay.meeting), perMeter };
    worker.postMessage(ask);
    job.handle = { cancel: () => void asked.delete(at) };
  };
  /** A job is done: its layout cached, and shown if the view waits for it. */
  const finish = (job: Job) => {
    if (preparing === job) preparing = null;
    // A step that threw (frameWork logs it) leaves no layout: no camp.
    if (job.made) cacheLayout(job.key, job.made);
    if (laying !== job) return;
    laying = null;
    if (!job.made) return;
    adopt(job.key, job.made);
    o.changed(true);
  };
  /**
   * Has a job done by the worker, or queues its steps: ahead in idle time, or first in the queue (again,
   * for a job worked out ahead once the view waits for it: the same
   * generator goes on). When done it is cached, and shown if the view waits for it.
   */
  const schedule = (job: Job, ahead: boolean) => {
    if (!workerOff) {
      // Already with the worker: it comes when it comes.
      if (!job.handle) askWorker(job);
      return;
    }
    job.handle?.cancel();
    job.handle = o.work!.add("camp layout", job.task, {
      priority: ahead ? 10 : -1,
      // Not idle: in a story there is always other work queued, and idle tasks wait for none.
      idle: false,
      onDone: () => finish(job),
    });
  };
  /** Lays out the chosen stay (or takes it from the cache); new ones in budgeted steps when there is a frameWork. */
  const lay = () => {
    const pick = pending;
    pending = null;
    stopLaying();
    if (!pick) return;
    const key = keyOfPick(pick);
    const cached = cache.get(key);
    if (cached || !o.work) {
      adopt(key, cached ?? runAll(layoutSteps(pick.stay, pick.year, o.project, perMeter)));
      return;
    }
    // Being worked out ahead: that one goes on, now first in the queue.
    if (preparing?.key === key) {
      laying = preparing;
      preparing = null;
    } else laying = newJob(key, pick);
    schedule(laying, false);
  };
  const adopt = (key: string, l: Layout) => {
    cacheLayout(key, l);
    layout = l;
    for (const [key, tents] of l.chunks) {
      const [a, b] = key.split(",").map(Number);
      blocks.push({ key, tents, e0: a * BIG_CHUNK, s0: b * BIG_CHUNK, size: BIG_CHUNK, tier: 0, epoch: -1 });
    }
    const squares = new Map<string, CampGroup>();
    for (const b of blocks) {
      const k = keyOf(b.e0, b.s0, BIG_CHUNK * GROUP);
      const g = squares.get(k);
      if (g) g.blocks.push(b);
      else squares.set(k, { blocks: [b] });
    }
    groups = [...squares.values()];
    for (const [key, tents] of l.cells) {
      const [a, b] = key.split(",").map(Number);
      cellBlocks.set(key, { key, tents, e0: a * CELL, s0: b * CELL, size: CELL, tier: 0, epoch: -1 });
    }
    // The same blocks and cells are visited each frame until the next stay.
    allBlocks = [...blocks, ...cellBlocks.values()];
    placeFixed();
  };

  /** The tabernacle, the Levites' carts and oxen, the tent of meeting, the banners. */
  const placeFixed = () => {
    if (!layout) return;
    const l = layout;
    fixed = [];
    const at = (e: number, s: number, model: string, yaw: number, scale = 1, stretch?: [number, number, number]): ModelInstance => {
      const [x, z] = world(e, s);
      return { model, position: new THREE.Vector3(x, o.groundAt(x, z), z), yaw, scale, stretch };
    };
    if (l.ordered) {
      // The court, 44.5 × 22.2 m, its gate to the east (Números 3:38); the
      // model is 26.6 m wide and its tent 6.7 m high (the tent was 10 codos,
      // 4.5 m, Perspicacia «Tabernáculo»).
      fixed.push(at(0, 0, "tabernacle", Math.PI / 2, 1, [COURT[1] / 26.591, 0.8, 1]));
      // The Guersonitas' 2 carts and 4 oxen west, the Meraritas' 4 carts and
      // 8 oxen north (Números 7:6-8).
      for (const [side, carts] of [
        [2, 2],
        [3, 4],
      ] as const) {
        const [dx, dz] = SIDES[side];
        for (let k = 0; k < carts; k++) {
          const across = (k - (carts - 1) / 2) * 7;
          const e = dx * 48 + (dz ? across : 0);
          const s = dz * 48 + (dx ? across : 0);
          const yaw = Math.atan2(dx, dz);
          fixed.push(at(e, s, "cart", yaw));
          for (const side2 of [-0.8, 0.8]) fixed.push(at(e + Math.cos(yaw) * side2 + Math.sin(yaw) * 3.6, s - Math.sin(yaw) * side2 + Math.cos(yaw) * 3.6, "ox", yaw));
        }
      }
      banners = new THREE.Mesh(bannerGeometry(l.banners, groundLocal), bannerMaterial);
      banners.position.set(l.cx, 0, l.cz);
      group.add(banners);
    } else if (l.meeting) {
      // "The tent of meeting", larger, facing the camp.
      fixed.push(at(l.meeting[0], l.meeting[1], "tent", Math.atan2(-l.meeting[0], -l.meeting[1]), 1.5));
    }
    if (l.stay.oasis) {
      fixed.push(...oasisPeople(world, o.drawnGround?.(l.cx, l.cz).at ?? o.groundAt));
    }
  };

  // --- Elim's springs and palms (Éxodo 15:27), also outside its story ---
  const [oasisX, oasisZ] = o.project(...SITES.elim.center);
  const atOasis = (e: number, s: number): [number, number] => [oasisX + e * METER, oasisZ + s * METER];
  const standOasis = () => {
    const drawn = o.drawnGround?.(oasisX, oasisZ);
    const ground = drawn?.at ?? o.groundAt;
    poolsOn = drawn?.key ?? null;
    palms = oasisPalms(atOasis, ground);
    dropPools();
    const g = springMeshes((e, s) => ground(...atOasis(e, s)) / METER);
    pools = [new THREE.Mesh(g.bank, bankMaterial), new THREE.Mesh(g.water, poolMaterial)];
    for (const m of pools) {
      m.position.set(oasisX, 0, oasisZ);
      m.scale.setScalar(METER);
      group.add(m);
    }
  };
  /** Set down when the camera comes near, and again when the ground under it is drawn at another level. True when it changed. */
  const keepOasis = () => {
    const near = Math.hypot(eye.x - oasisX, eye.z - oasisZ) < OASIS_RANGE * METER;
    if (!near && !pools.length) return false;
    if (!near) {
      dropPools();
      palms = [];
    } else if (pools.length && (o.drawnGround?.(oasisX, oasisZ).key ?? null) === poolsOn) return false;
    else {
      standOasis();
      if (layout?.stay.oasis) placeFixed();
    }
    o.changed(false);
    return true;
  };

  // --- Building the blocks' meshes ---
  const matrix = campMatrix;
  // The blocks' meshes (campBlocks.ts).
  const { tentMesh, rowsMesh, groupMesh, glowPoints, strike } = createBlockMeshes({
    layout: () => layout!,
    world,
    groundFor,
    groundAt: o.groundAt,
    nearSet: () => nearSet,
    material,
    rows: geometries.rows,
    glowMaterial,
    pointsOf,
  });

  // --- The near patch: Meshy tents, people, flocks, fires, manna ---
  const nearestTents = (x: number, z: number, range: number) => {
    const l = layout!;
    const e = (x - l.cx) / METER;
    const s = (z - l.cz) / METER;
    const out: { t: number; d: number }[] = [];
    for (let a = Math.floor((e - range) / CELL); a <= Math.floor((e + range) / CELL); a++)
      for (let b = Math.floor((s - range) / CELL); b <= Math.floor((s + range) / CELL); b++)
        for (const t of l.cells.get(`${a},${b}`) ?? []) {
          const d = Math.hypot(l.e[t] - e, l.s[t] - s);
          if (d < range) out.push({ t, d });
        }
    return out.sort((p, q) => p.d - q.d);
  };
  /** Hides (or shows again) a tent in its far and mid meshes while the Meshy tent stands there. */
  const setHidden = (t: number, hide: boolean) => {
    const l = layout!;
    const key = keyOf(l.e[t], l.s[t], BIG_CHUNK);
    for (const b of [blocks.find((q) => q.key === key), cellBlocks.get(keyOf(l.e[t], l.s[t], CELL))]) {
      if (!b || (!b.mini && !b.mid)) continue;
      // Blocks are filled in tent order. Only the handful of tents that
      // switch to or from a close model ever need their index.
      let k = 0, hi = b.tents.length;
      while (k < hi) {
        const mid = (k + hi) >> 1;
        if (b.tents[mid] < t) k = mid + 1;
        else hi = mid;
      }
      if (b.tents[k] !== t) continue;
      for (const m of [b.mini, b.mid]) {
        if (!m) continue;
        const arr = m.instanceMatrix.array as Float32Array;
        const [x, z] = world(l.e[t], l.s[t]);
        const [bx, bz] = world(b.e0, b.s0);
        const sc = hide ? 0 : METER * l.size[t];
        matrix(arr, k * 16, x - bx, (b.ground ?? o.groundAt)(x, z), z - bz, l.yaw[t], sc, sc, sc);
        m.instanceMatrix.needsUpdate = true;
      }
    }
  };
  const lastNear = new THREE.Vector3(Infinity, 0, 0);
  const updateNear = () => {
    const l = layout!;
    const cand = !struck && eye.y - o.groundAt(eye.x, eye.z) < NEAR_RANGE * METER ? nearestTents(eye.x, eye.z, NEAR_RANGE).slice(0, NEAR_MAX) : [];
    const next = new Set(cand.map((c) => c.t));
    if (next.size === nearSet.size && [...next].every((t) => nearSet.has(t))) return false;
    const before = nearSet;
    nearSet = next;
    for (const t of before) if (!next.has(t)) setHidden(t, false);
    for (const t of next) if (!before.has(t)) setHidden(t, true);
    near = [...next].map((t) => {
      const [x, z] = world(l.e[t], l.s[t]);
      // The Meshy tent (8 × 5.9 m) has its open side toward -z: turned to face the middle.
      return { model: "tent", position: new THREE.Vector3(x, o.groundAt(x, z), z), yaw: l.yaw[t] + Math.PI, scale: l.size[t] };
    });
    return true;
  };

  const buildPatch = (x: number, z: number) => {
    const l = layout!;
    const random = rng(Math.floor(x * 1e4) ^ Math.floor(z * 1e4));
    const ce = (x - l.cx) / METER;
    const cs = (z - l.cz) / METER;
    // The lanes and the gaps between every other row, as streets.
    const streets: { points: [number, number][]; width: number }[] = [];
    const ks = (c: number) => {
      const out: number[] = [];
      const k0 = Math.round(c / (PITCH + LANE / BLOCK));
      for (let k = k0 - 22; k <= k0 + 22; k++) {
        const between = (slotPos(k) + slotPos(k + 1)) / 2;
        if (Math.abs(between - c) < PATCH && (k % 2 === 0 || Math.abs(k + 1) % BLOCK === 0)) out.push(between);
      }
      return out;
    };
    const open = (e: number, s: number) => (l.stay.oasis ? !inSpring(e, s) : Math.max(Math.abs(e), Math.abs(s)) > 40) && occupiedAt(e, s);
    for (const [axis, lines] of [
      [0, ks(cs)],
      [1, ks(ce)],
    ] as const)
      for (const line of lines) {
        let pts: [number, number][] = [];
        for (let u = -PATCH; u <= PATCH; u += 6) {
          const e = axis === 0 ? ce + u : line;
          const s = axis === 0 ? line : cs + u;
          if (open(e, s)) pts.push(world(e, s));
          else {
            if (pts.length > 2) streets.push({ points: pts, width: 3 * METER });
            pts = [];
          }
        }
        if (pts.length > 2) streets.push({ points: pts, width: 3 * METER });
      }
    const homes: [number, number][] = [];
    const pois: Poi[] = [];
    const tents = nearestTents(x, z, PATCH);
    for (const { t } of tents) {
      if (t % 4 === 0) homes.push(world(l.e[t] + Math.sin(l.yaw[t]) * 5, l.s[t] + Math.cos(l.yaw[t]) * 5));
      // Water jars and the day's chores at some of the crossings.
      if (t % 97 === 0) pois.push({ kind: "well", ...xz(world(l.e[t] + Math.sin(l.yaw[t]) * 6, l.s[t] + Math.cos(l.yaw[t]) * 6)) });
    }
    for (const b of l.banners) if (Math.hypot(b.e - ce, b.s - cs) < PATCH) pois.push({ kind: "market", ...xz(world(b.e, b.s)) });
    // Drawing water at the springs.
    if (l.stay.oasis) for (const q of springs()) if (Math.hypot(q.e - ce, q.s - cs) < PATCH) pois.push({ kind: "well", ...xz(world(q.e, q.s + q.r + 2)) });
    if (l.ordered && Math.hypot(ce, cs) < PATCH + 60) pois.push({ kind: "temple", ...xz(world(COURT[0] / 2 + 6, 0)) });
    const dress = dressOf("hill", -1500, false);
    crowd = streets.length
      ? createCrowd({
          streets,
          pois,
          roles: { resident: 6, child: 3, water: 2, elder: 1, priest: l.ordered && Math.hypot(ce, cs) < 600 ? 2 : 0 },
          count: Math.min(160, 30 + tents.length / 3),
          random,
          model: (kind, px, pz, yaw) => ({ model: kind, position: new THREE.Vector3(px, o.groundAt(px, pz), pz), yaw, scale: 1 }),
          guard: "israelite-man",
          houses: homes,
          dress,
        })
      : null;
    crowd?.settle([], o.groundAt);
    // Flocks in the folds near by.
    const animals: ModelInstance[] = [];
    for (const p of l.pens) {
      if (Math.hypot(p.e - ce, p.s - cs) > PATCH * 1.6) continue;
      const k = p.big ? 1 : 0.6;
      const [px, pz] = world(p.e, p.s);
      animals.push({ model: "sheepfold", position: new THREE.Vector3(px, o.groundAt(px, pz), pz), yaw: p.yaw, scale: k });
      const count = p.big ? 26 : 10;
      for (let a = 0; a < count; a++) {
        const r = Math.sqrt(random()) * 6.5 * k;
        const ang = random() * 6.28;
        const [ax, az] = world(p.e + Math.cos(ang) * r, p.s + Math.sin(ang) * r);
        const kind = p.big && a % 9 === 0 ? "ox" : random() < 0.65 ? "sheep" : "goat";
        animals.push({ model: kind, position: new THREE.Vector3(ax, o.groundAt(ax, az), az), yaw: random() * 6.28, scale: 0.9 + random() * 0.2 });
      }
    }
    patchModels = [...(crowd?.all ?? []), ...animals];
    // The manna: "fine as the frost on the ground" round the camp in the
    // morning (Éxodo 16:14; Números 11:9).
    if (manna) {
      group.remove(manna);
      manna.geometry.dispose();
      manna = null;
    }
    if (l.stay.manna) {
      const pts: number[] = [];
      for (let k = 0; k < 9000; k++) {
        const e = ce + (random() - 0.5) * 300;
        const s = cs + (random() - 0.5) * 300;
        const [px, pz] = world(e, s);
        pts.push(px - x, o.groundAt(px, pz) + 0.03 * METER, pz - z);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
      g.computeBoundingSphere();
      manna = pointsOf(g, mannaMaterial);
      manna.position.set(x, 0, z);
      group.add(manna);
    }
    patch = { x, z };
  };
  let patchModels: ModelInstance[] = [];
  const xz = ([x, z]: [number, number]) => ({ x, z });
  const occupiedAt = (e: number, s: number) => {
    const q = layout!.occupied;
    const a = Math.floor((e - q.e0) / 25);
    const b = Math.floor((s - q.s0) / 25);
    return a >= 0 && b >= 0 && a < q.w && b < q.h && q.bits[b * q.w + a] === 1;
  };

  // None by a scene set out in the camp: at Meribá one burned behind a man's head.
  const scenes = Object.values(TABLEAUX).map((t) => o.project(...t.at));
  const lightFires = (x: number, z: number) => {
    const l = layout!;
    stopFires();
    fireAt = { x, z };
    for (const { t } of nearestTents(x, z, 260).filter(({ t }) => t % 3 === 0).slice(0, 22)) {
      const [fx, fz] = world(l.e[t] + Math.sin(l.yaw[t]) * 5, l.s[t] + Math.cos(l.yaw[t]) * 5);
      if (scenes.some((c) => Math.hypot(c[0] - fx, c[1] - fz) < 45 * METER)) continue;
      const at = new THREE.Vector3(fx, o.groundAt(fx, fz) + 0.3 * METER, fz);
      fires.push(o.vfx.source("fire", at, 6, 0.4, 0.55), o.vfx.source("smoke", at, 1.2, 0.4, 1.2));
    }
  };

  const writePillar = (now: number, night: number) => {
    if (layout!.stay.noPillar) return pillar.hide();
    const cloud = struck?.cloud;
    const [px, pz] = cloud?.at ?? world(...layout!.pillar);
    pillar.write(now, night, px, pz, o.groundAt(px, pz) + (cloud?.up ?? 0) * METER);
  };

  /** How much of a block is struck: its side's share, some blocks a little before others. */
  const struckOf = (b: Block) => {
    if (!struck) return 0;
    const tribe = layout!.tribe[b.tents[b.tents.length >> 1]];
    const k = tribe < 0 ? struck.levites : struck.sides[TRIBES[tribe].side];
    const late = Math.abs(Math.sin(b.e0 * 0.013 + b.s0 * 0.029)) * 0.4;
    return Math.min(1, Math.max(0, k * 1.4 - late));
  };
  const drawStruck = () => {
    if (!struck && !strikeDrawn) return;
    strikeDrawn = !!struck;
    for (const b of allBlocks) {
      if (!b.mini && !b.rows && !b.mid) continue;
      const k = struckOf(b);
      if (b.mini) strike(b, b.mini, k, false);
      if (b.rows) strike(b, b.rows, k, false);
      if (b.mid) strike(b, b.mid, k, true);
      if (b.glow && k > 0.5) b.glow.visible = false;
    }
    // A tribe's banner goes ahead of it (the march carries its own): they
    // were built side by side in the order the sides leave.
    if (banners && layout) {
      const each = banners.geometry.getAttribute("position").count / Math.max(1, layout.banners.length);
      const gone = struck ? layout.banners.filter((b) => struck!.sides[TRIBES[b.tribe].side] > 0.15).length : 0;
      banners.geometry.setDrawRange(gone * each, Infinity);
    }
  };

  let eyeHeight = 0;
  let check = 0;
  const tierOf = (b: Block, current: number) => {
    // From the camera to the nearest point of the block.
    const [x0, z0] = world(b.e0, b.s0);
    const s = b.size * METER;
    const dx = Math.max(x0 - eye.x, 0, eye.x - (x0 + s));
    const dzz = Math.max(z0 - eye.z, 0, eye.z - (z0 + s));
    const d = Math.hypot(dx, dzz, eyeHeight) / METER;
    b.d = d;
    // A little give, so a block on the edge doesn't flip back and forth.
    const give = (limit: number, tier: number) => limit * (current === tier ? 1.1 : 1);
    if (b.size === CELL) return d < give(MID_RANGE, 1) ? 1 : 0;
    return d < give(MINI_RANGE, 1) ? 1 : d < give(FAR_RANGE, 2) ? 2 : d < give(ROWS_RANGE, 3) ? 3 : 0;
  };

  const api = {
    group,
    setYear(y: number) {
      year = y;
      choose();
    },
    /** A story step plays (its place and year), or none (null). */
    setStory(to: LatLon | null, y?: number) {
      story = to && y != null ? { to, year: y } : null;
      choose();
    },
    /**
     * The next story step (its place and year): its camp, if it has one,
     * laid out ahead in idle time, so the step shows it at once (Sinaí's
     * camp takes ~0.45 s of work on the Mac, several seconds of budgeted
     * steps on a phone).
     */
    prepare(to: LatLon, y: number) {
      if (!o.work) return;
      const pick = stayFor({ to, year: y }, y);
      const key = pick ? keyOfPick(pick) : "";
      if (!pick || cache.has(key) || laying?.key === key || preparing?.key === key) return;
      stop(preparing);
      preparing = newJob(key, pick);
      schedule(preparing, true);
    },
    setShown(on: boolean) {
      if (on === shown) return;
      shown = on;
      group.visible = on;
      if (!on) stopFires();
      o.changed(true);
    },
    /**
     * A story strikes the camp (null: it stands again). Its near tents, its
     * people and flocks are the march's now, so the camp draws none.
     */
    strike(k: Struck | null) {
      const before = struck;
      struck = k;
      if (!!before !== !!k) lastNear.set(Infinity, 0, 0);
      if ((before?.tabernacle ?? 0) >= 1 !== (k?.tabernacle ?? 0) >= 1) o.changed(false);
    },
    /** The ground changed (a fine tile came, the relief changed): stand everything on it again. */
    reground() {
      if (pools.length) {
        standOasis();
        if (!layout) o.changed(false);
      }
      if (!layout) return;
      epoch++;
      // The near tents are placed again on the new ground.
      for (const t of nearSet) setHidden(t, false);
      nearSet = new Set();
      near = [];
      lastNear.set(Infinity, 0, 0);
      if (banners) {
        group.remove(banners);
        banners.geometry.dispose();
        banners = null;
      }
      placeFixed();
      patch = null;
      stopFires();
      o.changed(false);
    },
    /** The copies for the model layer: the tabernacle, the nearest tents, the people and the flocks. */
    instances(): ModelInstance[] {
      if (!shown) return [];
      if (!layout) return palms;
      // The tabernacle taken down, and its carts gone with it (Números 10:17).
      return [...((struck?.tabernacle ?? 0) >= 1 ? [] : fixed), ...palms, ...near, ...patchModels];
    },
    /** Whether a world point is inside the camp (no trees or grass there). */
    contains(x: number, z: number) {
      if (!shown) return false;
      const e = (x - oasisX) / METER;
      const s = (z - oasisZ) / METER;
      if (Math.abs(e) < 90 && Math.abs(s) < 90 && inSpring(e, s)) return true;
      if (!layout) return false;
      return occupiedAt((x - layout.cx) / METER, (z - layout.cz) / METER);
    },
    /**
     * Each frame: which way each block is drawn, the near tents, the people,
     * the fires and the pillar. `focus` is the point the camera looks at.
     * Returns true when something moved.
     */
    update(focus: THREE.Vector3, hour: number, alive: boolean, dt: number) {
      if (pending && shown) {
        o.camera.getWorldPosition(eye);
        const [sx, sz] = siteXZ(pending.stay);
        if (Math.hypot(eye.x - sx, eye.z - sz) / METER < LAYOUT_RANGE) {
          lay();
          o.changed(true);
        }
      }
      if (!shown) return false;
      o.camera.getWorldPosition(eye);
      const moved = keepOasis();
      if (!layout) return moved;
      const l = layout;
      const now = performance.now() / 1000;
      const night = 1 - THREE.MathUtils.smoothstep(sunAt(hour).y, -0.18, 0.02);
      let changed = moved;
      const start = performance.now();
      eyeHeight = Math.max(0, eye.y - o.groundAt(eye.x, eye.z));
      // Blocks: the far ones as rows, nearer as small tents, the cells near
      // the camera as tents in code. Building is spread over the frames.
      // A block whose ground is now drawn at another level of detail is set again.
      if (o.drawnGround) {
        const all = allBlocks.length;
        for (let k = 0; k < 12 && all; k++) {
          check = (check + 1) % all;
          const b = allBlocks[check];
          if (b.epoch !== epoch || (!b.mini && !b.rows && !b.mid)) continue;
          const [x, z] = world(b.e0 + b.size / 2, b.s0 + b.size / 2);
          if (o.drawnGround(x, z).key !== b.drawnKey) b.epoch = -1;
        }
      }
      const want: { b: Block; tier: number; d: number }[] = [];
      for (const b of allBlocks) {
        const tier = tierOf(b, b.tier);
        const built = tier === 0 || (b.epoch === epoch && (b.size === CELL ? !!b.mid : tier === 1 ? !!b.mini : !!b.rows));
        if (built) {
          if (b.tier !== tier) {
            b.tier = tier;
            changed = true;
          }
          continue;
        }
        const [x, z] = world(b.e0 + b.size / 2, b.s0 + b.size / 2);
        want.push({ b, tier, d: Math.hypot(x - eye.x, z - eye.z) });
      }
      want.sort((p, q) => p.d - q.d);
      let builtOne = false;
      for (const { b, tier } of want) {
        // On a slow PC even finding the nearest missing block can take
        // the budget. Always finish one so the camp keeps filling in.
        if (builtOne && performance.now() - start > 2.5) break;
        builtOne = true;
        if (b.epoch !== epoch) disposeBlock(b);
        b.epoch = epoch;
        if (b.size === CELL) {
          b.mid = tentMesh(b, geometries.mid);
          group.add(b.mid);
        } else if (tier === 1) {
          b.mini = tentMesh(b, geometries.mini);
          group.add(b.mini);
        } else {
          b.rows = rowsMesh(b);
          group.add(b.rows);
        }
        b.tier = tier;
        changed = true;
      }
      for (const b of blocks) {
        if (b.mini) {
          b.mini.visible = b.tier === 1;
          // Wider small tents once the block has no near tents (those stand inside the small ones).
          const g = (b.d ?? 0) > MID_RANGE * 1.2 ? geometries.miniWide : geometries.mini;
          if (b.mini.geometry !== g) {
            b.mini.geometry = g;
            changed = true;
          }
        }
        if (b.rows) {
          b.rows.visible = b.tier >= 2;
          const g = b.tier !== 3 ? geometries.rows : (b.d ?? 0) > FARTHER_RANGE ? geometries.farther : geometries.far;
          if (b.rows.geometry !== g) {
            b.rows.geometry = g;
            changed = true;
          }
        }
        // The fires are invisible by day. Prepare them as dusk starts,
        // in the same budget as tents, including on a direct jump to night.
        if (night > 0 && b.tier > 0 && !b.glow && (!builtOne || performance.now() - start < 2.5)) {
          b.glow = glowPoints(b);
          group.add(b.glow);
          builtOne = changed = true;
        }
        if (b.glow) b.glow.visible = b.tier > 0 && night > 0.02;
        // Far ones not needed for a while are let go.
        if (b.tier === 0 && (b.mini || b.rows)) disposeBlock(b);
      }
      // The blocks far away, some nine to a draw. Not while the camp is struck: each goes in its own time.
      for (const g of groups) {
        const together = !struck && g.blocks.every((b) => b.tier === 3 && b.rows && b.epoch === epoch);
        if (together && (!g.mesh || g.blocks.some((b, k) => b.rows !== g.from![k])) && performance.now() - start < 3) {
          dropGroup(g);
          g.mesh = groupMesh(g, geometries.far);
          group.add(g.mesh);
          changed = true;
        }
        if (!g.mesh) continue;
        if (g.blocks.some((b) => b.tier === 0)) {
          dropGroup(g);
          continue;
        }
        // One put together from runs since set on newer ground is shown until it is made again.
        g.mesh.visible = together;
        if (!together) continue;
        g.mesh.geometry = g.blocks.every((b) => b.d! > FARTHER_RANGE) ? geometries.farther : geometries.far;
        for (const b of g.blocks) b.rows!.visible = false;
      }
      for (const b of cellBlocks.values()) {
        if (b.mid) b.mid.visible = b.tier === 1;
        if (b.tier === 0 && b.mid) disposeBlock(b);
      }
      drawStruck();
      glowMaterial.opacity = night * 0.9;
      // The nearest tents, as the Meshy model.
      if (eye.distanceTo(lastNear) > 6 * METER) {
        lastNear.copy(eye);
        if (updateNear()) {
          changed = true;
          o.changed(false);
        }
      }
      // People, flocks and manna around the point looked at, when it is low and inside the camp.
      const close = !struck && eye.distanceTo(focus) < 700 * METER && api.contains(focus.x, focus.z);
      if (close && (!patch || Math.hypot(focus.x - patch.x, focus.z - patch.z) > 110 * METER)) {
        buildPatch(focus.x, focus.z);
        o.changed(false);
        changed = true;
      } else if (!close && patch) {
        patch = null;
        crowd = null;
        patchModels = [];
        if (manna) manna.visible = false;
        o.changed(false);
      }
      if (crowd && alive && crowd.step(Math.min(0.1, dt), o.groundAt)) changed = true;
      // Morning manna, melting as the sun grows hot (Éxodo 16:21).
      if (manna) {
        const m = THREE.MathUtils.smoothstep(hour, 5, 6.2) * (1 - THREE.MathUtils.smoothstep(hour, 8.5, 10));
        mannaMaterial.opacity = m * 0.9;
        manna.visible = !!patch && m > 0.01;
      }
      // Cooking fires and their smoke near the camera.
      if (alive && close) {
        if (!fireAt || Math.hypot(focus.x - fireAt.x, focus.z - fireAt.z) > 60 * METER) lightFires(focus.x, focus.z);
      } else if (fires.length) stopFires();
      // Smoke from the altar of burnt offering, inside the gate (Éxodo 29:38-42).
      const altarNear = alive && l.ordered && !struck && eye.distanceTo(new THREE.Vector3(l.cx, eye.y, l.cz)) < 3000 * METER;
      if (altarNear && !altarSmoke) {
        const [ax, az] = world(COURT[0] / 2 - 9, 0);
        altarSmoke = o.vfx.source("smoke", new THREE.Vector3(ax, o.groundAt(ax, az) + 1.5 * METER, az), 2.5, 1, 2);
      } else if (!altarNear && altarSmoke) {
        altarSmoke();
        altarSmoke = null;
      }
      writePillar(now, night);
      return changed || alive;
    },
    /** For ?depurar: which stay is shown, waited for, worked out ahead, cached. */
    state: () => ({ shown, layout: layout?.key ?? null, pending: pending ? keyOfPick(pending) : null, laying: laying?.key ?? null, preparing: preparing?.key ?? null, cached: [...cache.keys()], story, year }),
    debug() {
      if (!layout) return null;
      const l = layout;
      const ll = (e: number, s: number) => o.unproject(...world(e, s)).map((v) => +v.toFixed(4));
      let tris = 0;
      let draws = 0;
      for (const b of allBlocks)
        for (const [m, per] of [
          [b.mini, 6],
          [b.rows, b.tier < 3 ? 20 : b.d! > FARTHER_RANGE ? 4 : 10],
          [b.mid, 34],
        ] as const)
          if (m?.visible) {
            tris += m.count * per;
            draws++;
          }
      for (const { mesh } of groups)
        if (mesh?.visible) {
          tris += (mesh.count * mesh.geometry.getAttribute("position").count) / 3;
          draws++;
        }
      return {
        stay: l.stay.id,
        ordered: l.ordered,
        site: SITES[l.stay.site].name,
        centre: ll(0, 0),
        tents: l.n,
        wanted: l.wanted,
        people: l.people,
        sides: l.sides.map((s) => ({ ...s, at: ll(s.e, s.s) })),
        banners: l.banners.length,
        pens: l.pens.length,
        meeting: l.meeting && ll(...l.meeting),
        near: nearSet.size,
        crowd: crowd?.all.length ?? 0,
        blocks: blocks.length,
        placed: blocks.filter((b) => b.tier > 0).length,
        fires: blocks.filter((b) => b.glow?.visible).length,
        cells: cellBlocks.size,
        drawn: { tris, draws },
        // Some blocks drawn as rows or small tents: where (world), the ground they were set on and the samples there (metres).
        rows: blocks
          .filter((b) => b.rows?.visible || b.mini?.visible)
          .slice(0, 6)
          .map((b) => {
            const [x, z] = world(b.e0 + b.size / 2, b.s0 + b.size / 2);
            return { x, z, tier: b.tier, set: +((b.ground ?? o.groundAt)(x, z) / METER).toFixed(1), samples: +(o.groundAt(x, z) / METER).toFixed(1), keyed: !!b.drawnKey };
          }),
      };
    },
    dispose() {
      clear();
      dropPools();
      stopLaying();
      stop(preparing);
      worker?.terminate();
      for (const g of Object.values(geometries)) g.dispose();
      for (const m of [material, glowMaterial, bannerMaterial, mannaMaterial, poolMaterial, bankMaterial, pillar.cloudMaterial, pillar.fireMaterial]) m.dispose();
      glowMaterial.map?.dispose();
      pillar.puff.dispose();
      pillar.geometry.dispose();
      o.scene.remove(group);
    },
  };
  return api;
}

export type Camp = ReturnType<typeof createCamp>;
