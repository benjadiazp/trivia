// The water: the sea, the Mar de Galilea and
// the Mar Salado, each a mesh that follows the camera.
//
// The mesh is a clipmap: square rings of the same number of cells, each
// twice as coarse as the one inside it, so the cells look about the same
// size on screen from the camera's feet to the horizon. The finest cell
// follows the camera's height (a few centimetres standing on a boat, metres
// from high up). Each ring snaps to its own cells as the camera moves (so
// the waves don't swim), and near its outer edge its vertices slide onto
// the coarser ring's (so the two meet without cracks). The last ring
// reaches out to the horizon, and every vertex is held inside its water's
// box. Close in, the vertices move with the waves (waterWaves.ts); far
// away the mesh is flat and only the shading shows the waves.
//
// The coast is where the terrain rises through the water: the land is
// always drawn above it and the sea floor below (terrain.ts), so the
// shoreline is the terrain's own, at its resolution. Around the camera a
// small picture of the water's depth and of the distance to the shore is
// taken from the ground as drawn ("shallows", remade as the camera moves
// on); farther out the elevation data stands in. With it:
// - the waves die down over the shallows and never wash over the land;
// - the seabed shows through, its colour taken away with depth (red first:
//   turquoise over sand, deep blue far out), and bent by the waves;
// - breakers roll in toward the shore and foam laps at the waterline.
// And everywhere: the sky reflected (Fresnel), blurred by the waves too
// small to see; the sun's (or moon's) glitter; light through the crests;
// whitecaps from the waves themselves; cloud shadows; the night of a story;
// the sea opening when it opened.
//
// The scene's depth can't be read here (the canvas is multisampled, and its
// depth can't be copied), so the depth comes from the ground itself.
import * as THREE from "three/webgpu";
import {
  Discard,
  Fn,
  If,
  abs,
  attribute,
  clamp,
  dot,
  exp,
  exp2,
  float,
  fract,
  fwidth,
  length,
  mat2,
  max,
  min,
  mix,
  normalize,
  pmremTexture,
  pow,
  reflect,
  round,
  screenUV,
  select,
  sin,
  smoothstep,
  texture,
  uniform,
  uniformArray,
  varying,
  vec2,
  vec3,
  vec4,
  viewportSharedTexture,
} from "three/tsl";
import { METER } from "../units";
import { RIFT_COAST } from "../lakes";
import { LAKES, LAKE_RAISE, drawnSea, jonswap, justCutFar, seaWeatherAt, setSeaWeather, nearShips, waterCuts, type SeaWeather, type WaterBodyId, type WaterContext } from "../water";
import { lifeTime, storyUniforms, cloudUniforms } from "../life";
import { skyUniforms } from "../sky";
import { weatherUniforms } from "../weather";
import { RIM, shared, sharedTexture, skyAt } from "./common";
import { inRift } from "../lakes";
import { watersSeen } from "./waterSeen";
import { PICTURE as WAKE_PICTURE, wakeUniforms } from "../wakes"; // [wakes hook, row 32]
import { fftWaves, gerstnerWaves, type WaveField } from "./waterWaves";
import { createSpray } from "./spray";
import { flood } from "../floodState";
import { REFLECT_BUILT, mirrorAt, reflectUniforms } from "./reflections"; // [reflections hook, row 48]

type N = any;

/** Cells across each ring (a multiple of 4). */
export const GRID = 128;
/** Rings, finest first; the last one reaches to the horizon. */
export const RINGS = 10;
/** How far the last ring's edge is pushed out (it is flat there). */
export const SKIRT = 256;
/** Samples across the shallows picture. */
const NEAR = 256;

/**
 * The rings in cell units: `position` is (column, ring, row). The finest is
 * a full square; each other leaves a hole where the finer one lies (a cell
 * smaller than it, so they overlap by one cell wherever the finer one has
 * snapped; the overlap is cut away in the shader).
 */
export function clipmapGeometry() {
  const H = GRID / 2;
  const hole = GRID / 4 - 1;
  const side = GRID + 1;
  const positions = new Float32Array(side * side * RINGS * 3);
  const index: number[] = [];
  for (let r = 0; r < RINGS; r++) {
    const base = r * side * side;
    for (let j = 0; j <= GRID; j++)
      for (let i = 0; i <= GRID; i++) {
        const o = (base + j * side + i) * 3;
        positions[o] = i - H;
        positions[o + 1] = r;
        positions[o + 2] = j - H;
      }
    for (let j = 0; j < GRID; j++)
      for (let i = 0; i < GRID; i++) {
        const ci = i - H;
        const cj = j - H;
        if (r > 0 && ci >= -hole && ci < hole && cj >= -hole && cj < hole) continue;
        const a = base + j * side + i;
        const b = a + 1;
        const c = a + side;
        const d = c + 1;
        // One diagonal everywhere, so a coarse cell's triangles are its fine ones merged.
        index.push(a, c, d, a, d, b);
      }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  g.setIndex(index);
  return g;
}

const hash = (p: N): N => fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453));
/** Value noise, 0–1. */
const noise = (p: N): N => {
  const i: N = p.floor();
  const f0: N = fract(p);
  const f: N = f0.mul(f0).mul(f0.mul(-2).add(3));
  return mix(mix(hash(i), hash(i.add(vec2(1, 0))), f.x), mix(hash(i.add(vec2(0, 1))), hash(i.add(vec2(1, 1))), f.x), f.y);
};

type Body = {
  id: WaterBodyId;
  mesh: THREE.Mesh;
  /** Level in metres (null: the sea, at 0). */
  level: number | null;
  /** Its box, world x0, z0, x1, z1. */
  box: THREE.Vector4;
  u: { cell: N; origins: N; originsArr: THREE.Vector2[]; camera: N; box: N; origin: N; near: N; relief: N };
};

export type GpuWaterContext = WaterContext & {
  /** The water's depth over the two coarse maps (water.ts depthTexture), made while the map loads; let go of with the water. */
  depths: { wide: THREE.Texture; detail: THREE.Texture };
  renderer: THREE.WebGPURenderer;
  camera: THREE.PerspectiveCamera;
  /** The ground as drawn at a world x/z, at full relief (scene.ts groundFull). */
  groundAt: (x: number, z: number) => number;
  /** The sky's reflection, as a cube or PMREM texture (sky.ts; scene.environment until it has one of its own). */
  environment: () => THREE.Texture | null;
  /** The colour of the horizon now (the fog's, sky.ts). */
  horizon: THREE.Color;
  /** The hour of the day, 0–24. */
  hour: () => number;
};

// How the lakes deepen away from their shores, for their colour: the data
// records only their surface (Galilea some 43 m at most, the Mar Salado
// some 300 m; Perspicacia, "Galilea, Mar de" and "Salado, Mar").
const LAKE_FLOOR: Record<string, { max: number; slope: number }> = { galilea: { max: 43, slope: 0.012 }, salado: { max: 300, slope: 0.04 } };

/** The render the frame was last copied in (three's node frame, one a renderer, and its count of renders). */
const copied = { frame: null as unknown, render: -1 };
/**
 * The picture of the frame drawn so far, bent by the waves. three keeps one
 * texture for it but copies the frame into it once for every material that
 * reads it: with the sea and two lakes in view the whole frame was copied
 * three times, one over the other. Copied once a render here, for the first
 * water drawn; the others lie elsewhere and need nothing of it.
 */
function drawnSoFar(at: N): N {
  const node = viewportSharedTexture(at) as N;
  const copy = node.updateBefore as (this: unknown, frame: { renderId: number }) => void;
  node.updateBefore = function (this: unknown, frame: { renderId: number }) {
    if (copied.frame === frame && copied.render === frame.renderId) return;
    copied.frame = frame;
    copied.render = frame.renderId;
    copy.call(this, frame);
  };
  return node;
}

export function createGpuWater(ctx: GpuWaterContext) {
  const group = new THREE.Group();
  group.name = "water";
  const box = (lat: readonly number[], lon: readonly number[]) => {
    const [x0, z0] = ctx.project(lat[1], lon[0]);
    const [x1, z1] = ctx.project(lat[0], lon[1]);
    return new THREE.Vector4(x0, z0, x1, z1);
  };
  const wideBox = box(ctx.wide.lat, ctx.wide.lon);
  const detailBox = box(ctx.detail.lat, ctx.detail.lon);
  const riftBox = box(ctx.rift.lat, ctx.rift.lon);
  const { wide: depthWide, detail: depthDetail } = ctx.depths;
  // A metre of real height in the scene at full relief (the relief is drawn 7× higher).
  const RISE = ctx.lakeY(1);

  const params = new URLSearchParams(window.location.search);
  // ?olas=gerstner: the fallback waves, to compare.
  const waves: WaveField = params.get("olas") === "gerstner" ? gerstnerWaves() : fftWaves(ctx.renderer);

  // The sky's reflection: whatever the sky offers now (re-read every frame:
  // it is made again when the hour moves on). One node per material.
  const envNodes: N[] = [];
  let envSet: THREE.Texture | null = null;
  // The sky seen in the water, in one place: the sky's cube map for the
  // hour (sky.ts skyEnvironment, with its clouds), blurrier with rougher
  // water (its mip levels). ?reflejo=sonda: the models' probe instead.
  const probe = params.get("reflejo") === "sonda";
  const skyReflection = (env: THREE.Texture, dir: N, rough: N): N => {
    if (probe) {
      const n: N = pmremTexture(env, dir, rough);
      envNodes.push(n);
      return n;
    }
    return skyAt(dir, rough.mul(6));
  };

  const time = shared(lifeTime, 0);
  const sunDirection = shared(skyUniforms.sunDirection, new THREE.Vector3());
  const sunColor = shared(skyUniforms.sunColor, new THREE.Color());
  const tint = shared(storyUniforms.tint, new THREE.Color());
  const partA = shared(storyUniforms.partA, new THREE.Vector2());
  const partB = shared(storyUniforms.partB, new THREE.Vector2());
  const partWidth = shared(storyUniforms.partWidth, 0);
  const partAmount = shared(storyUniforms.partAmount, 0);
  const cloudOffset = shared(cloudUniforms.cloudOffset, new THREE.Vector2());
  const cloudShade = shared(cloudUniforms.cloudShade, 1);
  const wakeBox = shared(wakeUniforms.wakeBox, new THREE.Vector4(0, 0, 1, 0)); // [wakes hook, row 32]
  const flash = shared(weatherUniforms.wFlash, 0);
  const strike = shared(weatherUniforms.wStrike, new THREE.Vector3());
  const storm = uniform(0);
  // The wind where the camera looks: direction (x, z) and speed (m/s), for the far sea's streaks.
  const farWind = uniform(new THREE.Vector3(1, 0, 6));
  const farOn = uniform(1);
  // The far sea's drift (km, along the wind and a second layer at an angle),
  // added up here a frame at a time at a speed set by how much sea a pixel
  // covers: a few pixels a second at any height. (A speed in real metres
  // moved less than a pixel a minute from the atlas; worked out in the
  // shader from each pixel's size, it would shear the pattern over time.)
  const farDrift = uniform(new THREE.Vector4(0, 0, 0, 0));
  let farLast = 0;
  const view_: N = uniform(0);

  // --- The shallows: depth and distance to the shore around the camera ---------
  // A new texture each time (its nodes are pointed at it): rewriting a data
  // texture in place didn't reach the GPU on this path.
  const nearTexture = (data: Uint16Array) => {
    const t = new THREE.DataTexture(data, NEAR, NEAR, THREE.RGBAFormat, THREE.HalfFloatType);
    t.magFilter = t.minFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    return t;
  };
  let nearData = new Uint16Array(NEAR * NEAR * 4);
  let nearTex = nearTexture(nearData);
  const nearNodes: N[] = [];
  // x0, z0 (world), size (world), on (0/1).
  const nearBox = uniform(new THREE.Vector4(0, 0, 1, 0));
  let nearBody: WaterBodyId | null = null;
  let latLonOf: ((x: number, z: number) => [number, number]) | null = null;
  type Job = { x0: number; z0: number; size: number; body: Body; water: number; row: number; depth: Float32Array; /** The ground as drawn, where that is another depth. */ floor: Float32Array };
  let job: Job | null = null;
  let nearAt: { x: number; z: number; size: number; body: Body; relief: number; depth: Float32Array; water: number; checked: number } | null = null;
  // Finer terrain tiles stream in after the picture was taken: a few of its
  // samples are checked now and then, and it is taken again if the ground moved.
  const groundMoved = (a: NonNullable<typeof nearAt>) => {
    const step = a.size / NEAR;
    const x0 = a.x - a.size / 2;
    const z0 = a.z - a.size / 2;
    for (let j = 8; j < NEAR; j += 16)
      for (let i = 8; i < NEAR; i += 16) {
        const d = (a.water - ctx.groundAt(x0 + (i + 0.5) * step, z0 + (j + 0.5) * step)) / RISE;
        if (Math.abs(d) >= 0.05 && Math.abs(d - a.depth[j * NEAR + i]) > 0.5) return true;
      }
    return false;
  };
  /** A box blur over the picture's samples, along the rows and then the columns. */
  const blur = (a: Float32Array, radius: number) => {
    const line = new Float32Array(NEAR);
    for (const [step, next] of [[1, NEAR], [NEAR, 1]])
      for (let l = 0; l < NEAR; l++) {
        const at = (i: number) => a[l * next + Math.max(0, Math.min(NEAR - 1, i)) * step];
        let sum = 0;
        for (let i = -radius; i <= radius; i++) sum += at(i);
        for (let i = 0; i < NEAR; i++) {
          line[i] = sum / (2 * radius + 1);
          sum += at(i + radius + 1) - at(i - radius);
        }
        for (let i = 0; i < NEAR; i++) a[l * next + i * step] = line[i];
      }
  };
  const runJob = (j: Job, rows: number) => {
    const step = j.size / NEAR;
    for (let end = Math.min(NEAR, j.row + rows); j.row < end; j.row++) {
      const z = j.z0 + (j.row + 0.5) * step;
      for (let i = 0; i < NEAR; i++) {
        const x = j.x0 + (i + 0.5) * step;
        let d = (j.water - ctx.groundAt(x, z)) / RISE;
        let floor = d;
        // Where no fine tile is loaded the coarse ground stops at sea level
        // (terrain.ts): there the elevation data says how deep the sea is.
        if (Math.abs(d) < 0.05 && j.body.level === null && latLonOf) {
          const [lat, lon] = latLonOf(x, z);
          // The ground is drawn from every other sample of that data: land one
          // of the others alone has (by Cauda, 2 km of it) is sea to the eye,
          // and as land it was a flat white sheet of foam on the water.
          floor = ctx.floorAt(lat, lon);
          d = ctx.depthAt(lat, lon) || floor || d;
        }
        j.depth[j.row * NEAR + i] = d;
        j.floor[j.row * NEAR + i] = floor;
      }
    }
    if (j.row < NEAR) return false;
    const metres = (j.size / METER) / NEAR;
    // Which side of the shoreline each sample is on, positive in the water.
    // The sea's is the ground's own. A lake's basin is in whole metres in the
    // data, with a shelf tens of metres wide at the very height of the
    // surface round it (and round the pools): neither lake nor land, drawn as
    // a flat sheet of foam with the straight edges of the ground's triangles.
    // The two sides blurred together put the shoreline along the middle of
    // that shelf, and round its corners off.
    const side = new Float32Array(j.depth);
    if (j.body.level !== null) {
      for (let k = 0; k < side.length; k++) side[k] = Math.max(-1, Math.min(1, side[k]));
      const radius = Math.max(1, Math.min(4, Math.round(24 / metres)));
      if (metres < 60) for (let pass = 0; pass < 2; pass++) blur(side, radius);
    }
    // Distance to the shore, metres: to where the line crosses between two
    // samples, then two passes of a chamfer from there (from whole samples,
    // the foam along the shore went in steps).
    const dist = new Float32Array(NEAR * NEAR);
    for (let y = 0; y < NEAR; y++)
      for (let x = 0; x < NEAR; x++) {
        const k = y * NEAR + x;
        const s = side[k];
        let d = 1e9;
        if (s > 0) {
          if (x > 0 && side[k - 1] <= 0) d = Math.min(d, s / (s - side[k - 1]));
          if (x < NEAR - 1 && side[k + 1] <= 0) d = Math.min(d, s / (s - side[k + 1]));
          if (y > 0 && side[k - NEAR] <= 0) d = Math.min(d, s / (s - side[k - NEAR]));
          if (y < NEAR - 1 && side[k + NEAR] <= 0) d = Math.min(d, s / (s - side[k + NEAR]));
        }
        dist[k] = d;
      }
    const D = 1.4142;
    for (let y = 0; y < NEAR; y++)
      for (let x = 0; x < NEAR; x++) {
        const k = y * NEAR + x;
        let d = dist[k];
        if (x > 0) d = Math.min(d, dist[k - 1] + 1);
        if (y > 0) {
          d = Math.min(d, dist[k - NEAR] + 1);
          if (x > 0) d = Math.min(d, dist[k - NEAR - 1] + D);
          if (x < NEAR - 1) d = Math.min(d, dist[k - NEAR + 1] + D);
        }
        dist[k] = d;
      }
    for (let y = NEAR - 1; y >= 0; y--)
      for (let x = NEAR - 1; x >= 0; x--) {
        const k = y * NEAR + x;
        let d = dist[k];
        if (x < NEAR - 1) d = Math.min(d, dist[k + 1] + 1);
        if (y < NEAR - 1) {
          d = Math.min(d, dist[k + NEAR] + 1);
          if (x < NEAR - 1) d = Math.min(d, dist[k + NEAR + 1] + D);
          if (x > 0) d = Math.min(d, dist[k + NEAR - 1] + D);
        }
        dist[k] = d;
      }
    const half = THREE.DataUtils.toHalfFloat;
    nearData = new Uint16Array(NEAR * NEAR * 4);
    for (let k = 0; k < dist.length; k++) {
      nearData[k * 4] = half(Math.max(-50, Math.min(4000, j.depth[k])));
      nearData[k * 4 + 1] = half(side[k] <= 0 ? 0 : Math.min(60000, dist[k] * metres));
      nearData[k * 4 + 2] = half(Math.max(-10, Math.min(10, side[k])));
      nearData[k * 4 + 3] = half(Math.max(0, Math.min(4000, j.floor[k])));
    }
    const old = nearTex;
    nearTex = nearTexture(nearData);
    for (const n of nearNodes) n.value = nearTex;
    old.dispose();
    (nearBox.value as THREE.Vector4).set(j.x0, j.z0, j.size, 1);
    nearBody = j.body.id;
    return true;
  };

  /** How deep the water is at a world x/z, metres (from the elevation data). */
  const dataDepth = (w: N): N => {
    const d: N = w.sub(vec2(detailBox.x, detailBox.y)).div(vec2(detailBox.z - detailBox.x, detailBox.w - detailBox.y));
    const inDetail = d.x.greaterThan(0).and(d.x.lessThan(1)).and(d.y.greaterThan(0)).and(d.y.lessThan(1));
    const a: N = (texture(depthDetail, d) as N).level(0).r;
    const b: N = (texture(depthWide, w.sub(vec2(wideBox.x, wideBox.y)).div(vec2(wideBox.z - wideBox.x, wideBox.w - wideBox.y))) as N).level(0).r;
    const r: N = select(inDetail, a, b);
    return r.mul(r).mul(1500);
  };

  /**
   * At a world x/z: the water's depth as drawn (real metres), the depth for
   * its colour (the lakes' beds deepen away from their shores), and the
   * distance to the shore (metres).
   */
  const waterAt = (w: N, useNear: N, lake?: { max: number; slope: number }) => {
    const data = dataDepth(w);
    const uvN: N = w.sub(nearBox.xy).div(nearBox.z);
    const n: N = (texture(nearTex, uvN) as N).level(0);
    nearNodes.push(n);
    const inside = min(min(uvN.x, uvN.x.oneMinus()), min(uvN.y, uvN.y.oneMinus()));
    const k: N = smoothstep(0, 0.06, inside).mul(nearBox.w).mul(useNear);
    const depth: N = mix(data, n.x, k);
    // Away from the picture: the coast is some way off, the slope of a shelf.
    const shore: N = mix(data.mul(40).add(60), n.y, k);
    // The lakes' data depth is made up (their beds aren't in the data): their
    // colour deepens with the distance to the shore instead.
    const colour: N = lake ? max(n.x.mul(k), min(lake.max, max(shore.mul(lake.slope), min(shore.mul(0.035), 4)))) : max(depth, data.mul(k.oneMinus()));
    // Where the picture knows the lake's shoreline: which side of it this is.
    return { depth, floor: min(depth, mix(data, n.w, k)) as N, colour, shore, data, near: k, side: n.z, debug: vec3(k, n.x.div(10), n.y.div(500)) };
  };

  const geometry = clipmapGeometry();
  // Waves die down over the shallows (metres of water).
  const shoal = (deep: N) => smoothstep(0.2, 5, deep);
  const cloudMap = cloudUniforms.cloudMap.value;

  // The cuts in the waves (water.ts waterCuts), shared by every water:
  // hulls as (x, z, cos, sin of the yaw) and (half length, half width, top,
  // gunwale; none where the half length is 0); feet as (x, z, radius, height). World units.
  const HULLS = 6;
  const FEET = 4;
  const hullAArr = Array.from({ length: HULLS }, () => new THREE.Vector4());
  const hullBArr = Array.from({ length: HULLS }, () => new THREE.Vector4());
  // How much each hull rises toward its bow and its left side.
  const hullCArr = Array.from({ length: HULLS }, () => new THREE.Vector2());
  const feetArr = Array.from({ length: FEET }, () => new THREE.Vector4());
  const hullA: N = uniformArray(hullAArr, "vec4");
  const hullB: N = uniformArray(hullBArr, "vec4");
  const hullC: N = uniformArray(hullCArr, "vec2");
  const feetU: N = uniformArray(feetArr, "vec4");
  const writeCuts = (target: THREE.Vector3) => {
    // A story's boats first, then the ships under way near the view.
    const cuts = waterCuts.hulls.concat(nearShips(target.x, target.z));
    for (let i = 0; i < HULLS; i++) {
      const c = cuts[i];
      if (c) {
        hullAArr[i].set(c.x, c.z, Math.cos(c.yaw), Math.sin(c.yaw));
        hullBArr[i].set(c.halfLength, c.halfWidth, c.top, c.gunwale);
        hullCArr[i].set(c.bow, c.side);
      } else hullBArr[i].set(0, 0, 0, 0);
    }
    for (let i = 0; i < FEET; i++) {
      const c = waterCuts.feet[i];
      if (c) feetArr[i].set(c.x, c.z, c.r, c.y);
      else feetArr[i].set(0, 0, 0, 0);
    }
  };

  const makeBody = (env: THREE.Texture, id: WaterBodyId, level: number | null, bodyBox: THREE.Vector4, mineral: number): Body => {
    const originsArr = Array.from({ length: RINGS }, () => new THREE.Vector2());
    const u = {
      cell: uniform(1),
      origins: uniformArray(originsArr, "vec2"),
      originsArr,
      // The camera from the mesh origin (world units; y above the water).
      camera: uniform(new THREE.Vector3()),
      // The water's box from the mesh origin.
      box: uniform(new THREE.Vector4()),
      // The mesh origin, world units.
      origin: uniform(new THREE.Vector3()),
      // Whether the shallows picture is of this water.
      near: uniform(0),
      relief: uniform(1),
    };
    const lake = LAKE_FLOOR[id];
    const meshOrigin: N = u.origin;
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: true });
    const g: N = attribute("position");
    const ring = g.y;
    const cell = u.cell.mul(exp2(ring));
    const origin: N = u.origins.element(ring);
    // Near the outer edge, odd vertices slide onto the coarser ring's grid.
    const r = max(abs(g.x), abs(g.z)).div(GRID / 2);
    const last = ring.greaterThan(RINGS - 1.5);
    const morph = smoothstep(0.7, 0.92, r).mul(select(last, 0, 1));
    const odd = fract(g.xz.mul(0.5)).mul(2);
    const grid = g.xz.sub(odd.mul(morph));
    // The last ring's edge out to the horizon.
    const skirt = select(last.and(r.greaterThan(0.999)), SKIRT, 1);
    const flat: N = clamp(origin.add(grid.mul(cell).mul(skirt)), u.box.xy, u.box.zw);
    const vFlat: N = varying(flat, "vWaterFlat");
    const far = length(vec3(flat.x.sub(u.camera.x), u.camera.y, flat.y.sub(u.camera.z))).div(METER);
    // Waves die down where the water is shallow, so they never climb the
    // shore, and their troughs never sink below the bed as drawn.
    const at = waterAt(flat.add(meshOrigin.xz), u.near, lake);
    const disp0: N = waves.displacement(flat.div(METER), far).mul(shoal(at.colour));
    // (Never over still water: on land the depth is negative, and the sea
    // rose with the ground, through it in flat white patches with ruled edges
    // all along the coast.)
    // As drawn: the coarse ground slopes down from the last land over
    // hundreds of metres, where the data has the sea 6 m deep at once. Each
    // trough off Malta's beach laid 100 m of sand bare.
    const bed = max(at.floor, 0).mul(u.relief).mul(7).mul(0.85);
    // Where the water gives way (water.ts waterCuts): no waves inside a
    // boat's hull, the surface held at the feet of who stands on it.
    // Taken where the waves have carried each point to: they also move it
    // sideways, and a cut left behind let the water over the hull.
    const w: N = flat.add(disp0.xz.mul(METER)).add(meshOrigin.xz);
    let dy: N = max(disp0.y, bed.negate());
    for (let i = 0; i < HULLS; i++) {
      const a: N = hullA.element(i);
      const h: N = hullB.element(i);
      const rel: N = w.sub(a.xy);
      // Along the hull (its bow toward sin, cos of its yaw) and across it.
      const ahead: N = rel.x.mul(a.w).add(rel.y.mul(a.z));
      const aside: N = rel.x.mul(a.z).sub(rel.y.mul(a.w));
      const along: N = ahead.div(max(h.x, 1e-9));
      const across: N = aside.div(max(h.y, 1e-9));
      // Its deck and rail lean with it.
      const lean: N = hullC.element(i);
      const rise: N = ahead.mul(lean.x).add(aside.mul(lean.y)).sub(meshOrigin.y);
      const q: N = along.mul(along).add(across.mul(across));
      const on: N = select(h.x.greaterThan(0), 1, 0);
      // Round the hull, under its gunwale (out to nearly three times its
      // size: nearer, a crest just outside hid those aboard from a camera at
      // its side), then inside it under its floor.
      // Most of what rises over it is taken away, not all: cut off flat, the
      // waves round a boat ended in a wall with their foam smeared down it.
      const near: N = smoothstep(2, 7, q).oneMinus().mul(on);
      dy = dy.sub(max(dy.sub(h.w.add(rise).div(METER)), 0).mul(near).mul(0.75));
      // (Its rail is wider than its waterline: cut to the rail, a dry trough ran round it.)
      // A fishing boat (short for its width) is pointed at both ends: cut round
      // as a ship is, the lake fell away under its quarters down to the keel.
      const lens: N = across.abs().div(max(along.mul(along).oneMinus(), 0.02)).add(smoothstep(0.75, 1, along.abs()).mul(1.1));
      const inside: N = select(h.x.lessThan(h.y.mul(3)), smoothstep(0.8, 1.02, lens), smoothstep(0.5, 0.85, q)).oneMinus().mul(on);
      dy = mix(dy, min(dy, h.z.add(rise).div(METER)), inside);
    }
    for (let i = 0; i < FEET; i++) {
      const f: N = feetU.element(i);
      const r: N = max(f.z, 1e-9);
      const held: N = smoothstep(r.mul(0.25), r, length(w.sub(f.xy))).oneMinus().mul(select(f.z.greaterThan(0), 1, 0));
      dy = mix(dy, f.w.sub(meshOrigin.y).div(METER), held);
    }
    const disp: N = vec3(disp0.x, dy, disp0.z);
    const vHeight: N = varying(disp.y, "vWaterHeight");
    m.positionNode = vec3(flat.x, 0, flat.y).add(disp.mul(METER));

    m.colorNode = Fn(() => {
      const ringF: N = round(varying(ring, "vWaterRing"));
      const p: N = vFlat;
      // Where a finer ring lies, it draws instead.
      If(ringF.greaterThan(0.5), () => {
        const inner: N = u.origins.element(ringF.sub(1));
        const half: N = u.cell.mul(exp2(ringF.sub(1))).mul(GRID / 2);
        const q: N = abs(p.sub(inner));
        If(q.x.lessThan(half).and(q.y.lessThan(half)), () => {
          Discard();
        });
      });
      const w: N = p.add(meshOrigin.xz);
      const here = waterAt(w, u.near, lake);
      // The sea doesn't reach into the rift: its lakes have their own surfaces.
      if (level === null) {
        const r0 = vec2(Math.min(riftBox.x, riftBox.z), Math.min(riftBox.y, riftBox.w));
        const r1 = vec2(Math.max(riftBox.x, riftBox.z), Math.max(riftBox.y, riftBox.w));
        // (But for the coast in the box's north-west corner: lakes.ts RIFT_COAST.)
        const [coastX, coastZ] = ctx.project(RIFT_COAST.lat, RIFT_COAST.lon);
        const coast = w.x.lessThan(coastX).and(w.y.lessThan(coastZ));
        If(w.x.greaterThan(r0.x).and(w.x.lessThan(r1.x)).and(w.y.greaterThan(r0.y)).and(w.y.lessThan(r1.y)).and(coast.not()), () => {
          Discard();
        });
      } else {
        // A lake only over its own basin (the valley around it lies lower);
        // in the shallows picture the ground as drawn says where it is.
        If(dataDepth(w).lessThan(0.5).and(here.near.lessThan(0.5).or(here.depth.lessThan(-0.5))), () => {
          Discard();
        });
      }
      // The lakes' shoreline (the shallows picture's), wandering a little as a
      // beach does, and the wet shingle on its land side, drawn by the
      // water's mesh, which lies just over the ground there.
      let shoreline: N = float(1);
      let wet: N = float(0);
      if (lake) {
        const wander: N = noise(p.div(METER).mul(0.05)).sub(0.5).mul(0.3).add(noise(p.div(METER).mul(0.22)).sub(0.5).mul(0.12));
        const s: N = mix(float(1), here.side.add(wander), smoothstep(0.3, 0.7, here.near));
        const soft: N = max(fwidth(s), 0.02);
        shoreline = smoothstep(0, soft.mul(1.5), s);
        wet = smoothstep(-0.45, -0.05, s).mul(shoreline.oneMinus());
        If(s.lessThan(-0.45), () => {
          Discard();
        });
      }
      // The sea opened: no water in the corridor.
      If(partAmount.greaterThan(0.001), () => {
        const ab = partB.sub(partA);
        const h = clamp(dot(w.sub(partA), ab).div(dot(ab, ab)), 0, 1);
        If(length(w.sub(partA).sub(ab.mul(h))).lessThan(partWidth.mul(partAmount).mul(0.95)), () => {
          Discard();
        });
      });
      const t = time;
      const pm: N = p.div(METER);
      // How much ground a pixel covers (metres), for fading what is too small to see.
      const px = max(length(fwidth(p)), 1e-9).div(METER);
      const deep: N = here.colour;
      const surf = waves.surface(pm, px);
      // The sea from afar (a pixel tens of metres and more, the camera some
      // kilometres up): the waves are far below a pixel, and their average
      // alone left one even blue. What a sea shows from a plane is how its
      // roughness varies: streaks laid along the wind, glassy slicks between
      // them (mirroring more sky, and the sun more sharply), gusty patches,
      // whitecaps by the thousand on a windy day. Drifting with the wind,
      // faster than real so the eye catches it from up there.
      const farK = smoothstep(10, 60, px).mul(smoothstep(0.2, 1.5, u.camera.y)).mul(farOn);
      const wd: N = farWind.xy;
      const km: N = w.div(METER * 1000);
      // In the wind's frame (along, across), km. Two layers drift at
      // different speeds, so the pattern changes as it goes rather than
      // sliding by like a picture; both bent by a slow warp, which also
      // hides the value noise's grid.
      const q: N = vec2(dot(km, wd), dot(km, vec2(wd.y.negate(), wd.x)));
      const warpAt: N = q.mul(0.035).sub(farDrift.zw.mul(0.035));
      const warp: N = vec2(noise(warpAt), noise(warpAt.add(vec2(7.1, 3.3)))).sub(0.5).mul(14);
      const qa: N = q.add(warp).sub(vec2(farDrift.x, 0));
      const qb: N = q.add(warp.mul(0.6)).sub(farDrift.zw);
      const streaks = noise(qa.mul(vec2(0.09, 0.3)))
        .mul(0.6)
        .add(noise(qb.mul(vec2(0.22, 0.6)).add(4.4)).mul(0.4));
      const slick = smoothstep(0.5, 0.82, streaks).mul(farK);
      // Rougher lanes between the slicks, where the gusts run.
      const gust = smoothstep(0.5, 0.2, streaks);
      const calmShore = shoal(deep).mul(0.75).add(0.25);
      // [wakes hook, row 32] The waves the boats raise and the foam they
      // leave (wakes.ts).
      const wakeUv: N = w.sub(wakeBox.xy).div(wakeBox.z);
      const wakeIn = smoothstep(0, 0.04, min(min(wakeUv.x, wakeUv.x.oneMinus()), min(wakeUv.y, wakeUv.y.oneMinus())));
      const wake: N = float(0).toVar();
      const wakeSlope: N = vec2(0).toVar();
      const wakeHigh: N = float(0).toVar();
      If(wakeBox.w.mul(wakeIn).greaterThan(0), () => {
        const at = (dx: number, dy: number): N => sharedTexture(wakeUniforms.wakeMap, wakeUv.add(vec2(dx, dy).div(WAKE_PICTURE)), { level: float(0) }) as N;
        // A storm's waves soon tear a wake apart.
        const here0: N = at(0, 0).toVar();
        wake.assign(here0.r.mul(wakeIn).mul(storm.mul(-0.6).add(1)));
        wakeHigh.assign(here0.g);
        // Its waves by their slopes: two texels apart, in metres.
        const step: N = wakeBox.z.div(METER).mul(2 / WAKE_PICTURE);
        wakeSlope.assign(vec2(at(1, 0).g.sub(at(-1, 0).g), at(0, 1).g.sub(at(0, -1).g)).div(step).mul(wakeIn).mul(storm.mul(-0.5).add(1)));
      });
      // Water a boat has churned has lost its ripples: a smooth way across the lake.
      const slope: N = surf.slope.mul(calmShore).mul(smoothstep(0.02, 0.13, wake).mul(-0.6).add(1)).add(wakeSlope);
      const nrm = normalize(vec3(slope.x.negate(), 1, slope.y.negate()));
      const view = normalize(u.camera.sub(vec3(p.x, 0, p.y)));
      // Fresnel (water's index 1.33: 2 % head-on, all at grazing angles).
      // From atlas heights (10-40 km up) it eases away: a far flat view is
      // all grazing angles, and under an overcast sky the whole sea
      // mirrored it paper-white. The sea settles into its own deep blue
      // (the scatter below), which every weather lights but none whitens.
      const atlas = smoothstep(1, 4, u.camera.y);
      const cosV = clamp(dot(nrm, view), 0, 1);
      // A stormy water is all slopes: the backs of its waves hide its far
      // reach, and it never mirrors the whole sky at a grazing angle as a
      // calm one does (Bruneton et al. 2010's mean Fresnel). Without it the
      // far lake under a storm was a pale sheet.
      const spread = min(surf.variance.add(storm.mul(0.05)), 0.12).sqrt();
      const fresRough = float(0.02).add(float(0.98).mul(pow(float(1).sub(cosV), exp(spread.mul(-2.69)).mul(5))).div(pow(spread, 1.5).mul(22.7).add(1)));
      const fresRaw = mix(float(0.02).add(float(0.98).mul(pow(float(1).sub(cosV), 5))), fresRough, storm);
      // The slicks give back some of the sky the atlas fade took away: pale
      // lines on the blue, never a white sheet.
      const fres = fresRaw.mul(float(1).sub(atlas.mul(0.85))).add(fresRaw.mul(atlas).mul(slick).mul(0.15));
      // The sky reflected, blurred by the waves too small to see; from afar
      // smoother in the slicks, rougher in the gusts.
      const roughFar = mix(float(1), mix(float(1.25), float(0.5), slick).mul(gust.mul(0.3).add(1)), farK);
      const rough = clamp(surf.variance.mul(3).add(0.03).add(storm.mul(0.1)).mul(roughFar), 0.03, 0.6);
      const R = reflect(view.negate(), nrm);
      let sky: N = skyReflection(env, vec3(R.x, abs(R.y), R.z), rough);
      // [reflections hook, row 48] The land and the buildings mirrored in this
      // water (webgpu/reflections.ts), bent by the waves; the sky's cube map
      // where the mirror drew nothing, or was drawn for another water.
      // How much of the reflection is sky, not mirrored land (the lightning lights the sky).
      let skyShare: N = float(1);
      if (REFLECT_BUILT) {
        const mir: N = mirrorAt(slope.mul(0.012)).toVar();
        // Waves this high break the hills' picture up: pulled out long down
        // the screen by their slopes, and most of it lost. So does the open
        // sea's swell on any day: off Regio the coast stood in it whole, and
        // ended at a line as straight as a step. By the shore it is calmer.
        const broken: N = (lake ? storm : max(storm, calmShore.mul(0.7))).toVar();
        If(broken.greaterThan(0.02), () => {
          const jitter: N = noise(p.div(METER).mul(vec2(0.11, 0.35))).sub(0.5).mul(0.05);
          const sum: N = vec4(0).toVar();
          for (const [off, w] of [[-0.05, 0.15], [-0.025, 0.25], [0, 0.25], [0.03, 0.2], [0.065, 0.15]]) {
            const s: N = mirrorAt(slope.mul(0.03).add(vec2(0, jitter.add(off).mul(broken))));
            sum.addAssign(vec4(s.rgb.mul(s.a), s.a).mul(w));
          }
          mir.assign(mix(mir, vec4(sum.rgb.div(max(sum.a, 1e-3)), sum.a.mul(0.45)), broken));
        });
        const k = mir.a.mul(reflectUniforms.on).mul(float(1).sub(smoothstep(1e-6, 1e-5, abs(meshOrigin.y.sub(reflectUniforms.plane))))).clamp(0, 1);
        sky = mix(sky, mir.rgb, k.mul(float(1).sub(rough.mul(0.8))));
        skyShare = k.oneMinus();
      }
      // Under the surface: the seabed, bent by the waves, its light taken
      // away with the depth (red first, then green), and the water's own
      // blue scattered back in.
      const lightK = clamp(sunDirection.y.mul(1.5).add(0.25), 0.05, 1);
      // From afar: the shelf's water paler and greener (silt stirred off the
      // bottom, not the bottom itself: it lies too deep to show), and the
      // streaks a faint few per cent in the blue away from the sun's glint,
      // where a real sea seen from high up is nearly even.
      // The depth is the data's there, inside the shallows picture and out:
      // the ground as drawn, which the picture holds, is less deep than the
      // data off the coast, and the picture's square showed in the sea.
      const bedAt: N = lake ? here.colour : mix(here.colour, max(here.data, 0), farK);
      const shelf = float(1).sub(smoothstep(10, 260, bedAt)).mul(farK);
      const scatterBase = mix(mix(vec3(0.01, 0.06, 0.13), vec3(0.03, 0.13, 0.16), shelf.mul(0.55)), vec3(0.045, 0.17, 0.24), mineral);
      const scatter = scatterBase.mul(mix(float(1), streaks.mul(0.08).add(0.96), farK)).mul(sunColor).mul(lightK).mul(storm.mul(-0.4).add(1)).mul(tint);
      const path = bedAt.div(max(cosV, 0.2));
      // Pure water takes red away first; a little silt takes some of everything.
      const absorb = mix(vec3(0.42, 0.1, 0.07), vec3(0.12, 0.05, 0.05), mineral).add(0.02).mul(storm.add(1));
      const trans = exp(absorb.mul(path).negate());
      const bend = slope.mul(0.03).mul(clamp(here.colour.div(3), 0, 1)).div(max(length(u.camera), 1e-6).div(METER).mul(0.002).add(1));
      const seabed: N = drawnSoFar(screenUV.add(bend)).rgb;
      // Caustics on the bed of the shallows (row 46): the waves gather the
      // sunlight into a moving web of bright lines. Three wavy line sets a
      // third of a turn apart, the brightest of them kept; seen only within
      // a couple of metres of water, close in, under a sun that shines.
      const causticK = exp(here.colour.div(-1.6))
        .mul(smoothstep(0.03, 0.25, here.colour))
        .mul(float(1).sub(smoothstep(0.08, 0.35, px)))
        .mul(smoothstep(0.02, 0.2, sunDirection.y))
        .mul(storm.oneMinus());
      const caustic: N = float(0).toVar();
      If(causticK.greaterThan(0.01), () => {
        const q: N = pm.mul(1.3).add(slope.mul(4));
        const lines = (dir: [number, number], speed: number, phase: number) => {
          const along: N = dot(q, vec2(dir[0], dir[1]));
          const across: N = dot(q, vec2(-dir[1], dir[0]));
          return pow(float(1).sub(abs(sin(along.add(sin(across.mul(0.83).add(t.mul(speed))).mul(1.7)).add(t.mul(speed * 0.7)).add(phase)))), 7);
        };
        caustic.assign(max(lines([1, 0], 0.9, 0), max(lines([-0.5, 0.866], 0.75, 1.3), lines([-0.5, -0.866], 1.05, 2.6))).mul(causticK));
      });
      // Along the lakes' shores the ground's paint is no bed: grass up to the
      // photo's own shore, then its blue, with a straight edge between them
      // seen through the shallows. Shingle instead, darker as it goes down.
      const beach: N = mix(vec3(0.3, 0.26, 0.2), vec3(0.42, 0.38, 0.31), noise(pm.mul(1.9)).mul(0.6).add(noise(pm.mul(0.31)).mul(0.4))).mul(1 + 0.5 * mineral).mul(sunColor.mul(lightK).mul(0.75).add(0.1)).mul(tint);
      const bottom: N = lake ? mix(beach.mul(0.85), seabed, smoothstep(1.5, 5, here.colour)) : seabed;
      const lit: N = bottom.mul(caustic.mul(sunColor).mul(lightK).mul(tint).mul(0.9).add(1));
      const under = lit.mul(trans).add(scatter.mul(trans.oneMinus()));
      const col: N = mix(under, sky, fres).toVar();
      // Light through the crests, toward the sun.
      const toSun = normalize(vec3(sunDirection.x, 0, sunDirection.z));
      const back = pow(clamp(dot(vec3(view.x.negate(), 0, view.z.negate()), toSun), 0, 1), 3);
      const crest = smoothstep(0, max(waves.height.mul(0.35), 0.05), vHeight);
      col.addAssign(vec3(0.05, 0.3, 0.26).mul(sunColor).mul(crest).mul(back.mul(0.8).add(0.2)).mul(fres.oneMinus()).mul(lightK).mul(0.5).mul(tint).mul(storm.mul(-0.7).add(1)));
      // The sun's glitter, as rough as the waves are.
      const Hh = normalize(sunDirection.add(view));
      const nh = clamp(dot(nrm, Hh), 0.001, 1);
      const m2 = rough.mul(rough).add(0.0015);
      const tan2 = float(1).sub(nh.mul(nh)).div(nh.mul(nh));
      const beck = exp(tan2.negate().div(m2)).div(m2.mul(3.14159).mul(pow(nh, 4)));
      // (With the Fresnel before the atlas fade: the sun's glint is what a
      // far sea shows most, and it is never the overcast's white.)
      // From afar the glint is the sea's brightest part, a broad patch where
      // the slicks and streaks show as bright and dark lanes: stronger there.
      col.addAssign(sunColor.mul(beck).mul(mix(fres, fresRaw, atlas)).mul(mix(float(0.25), float(0.9), farK)).mul(clamp(dot(nrm, sunDirection), 0, 1)).mul(smoothstep(-0.02, 0.05, sunDirection.y)).mul(storm.oneMinus()));
      // Foam: whitecaps from the waves, breakers rolling in over the
      // shallows, and the wash at the waterline, coming and going. Its
      // texture: blotches and streaks, finer close in.
      const shore = here.shore;
      const hs = waves.height;
      const fn = noise(pm.mul(0.35)).mul(0.55).add(noise((mat2(0.8, -0.6, 0.6, 0.8) as N).mul(pm).mul(1.7).add(t.mul(0.05))).mul(0.45));
      // A breaker every ~25 m, rolling in; each crest broken along its length
      // (where its wave is high enough to break), and only the last few
      // before the shore.
      const band = fract(shore.div(25).add(t.div(7)).add(noise(pm.mul(0.015)).mul(1.2)));
      const surfZone = float(1).sub(smoothstep(8, max(hs.mul(30), 12).add(18), shore)).mul(smoothstep(0, 3, shore));
      const broken = smoothstep(0.35, 0.7, noise(pm.mul(0.03).add(vec2(shore.div(25).floor().mul(7.3), 0))));
      // Water thrown forward leaves holes in its foam, and thins out along the crest.
      const torn = smoothstep(0.25, 0.75, noise(pm.mul(0.16).add(t.mul(0.03)))).mul(0.7).add(0.3);
      const breaker = smoothstep(0.86, 0.96, band).add(pow(band, 10).mul(0.4)).mul(surfZone).mul(broken).mul(torn).mul(clamp(hs.mul(1.2), 0.15, 1));
      const lap = sin(t.mul(0.9).add(shore.mul(0.08)).add(noise(pm.mul(0.05)).mul(6))).mul(0.5).add(0.5);
      // The wash runs farther up in some places than others and leaves a lace
      // that thins out seaward, not a painted strip; only its very edge is white.
      // A lake's ripples barely foam: at the sea's strength, a calm lake's
      // shores and its ponds' had solid white patches with ruled edges.
      const reach = lap.mul(6).add(3).mul(clamp(hs, 0.3, 1.5)).mul(noise(pm.mul(0.09).add(17)).mul(1.3).add(0.35));
      const wash = float(1).sub(smoothstep(0, reach, shore)).mul(0.62).add(float(1).sub(smoothstep(0.2, 1.4, shore)).mul(0.28)).mul(lake ? clamp(hs.mul(1.2), 0.1, 1) : 1);
      const amount = max(max(surf.foam, breaker.mul(0.9)), wash.mul(0.9)).mul(float(1).sub(mineral * 0.4));
      const foam = smoothstep(float(1).sub(amount), float(1).sub(amount).add(0.35), fn.add(amount.mul(0.35)));
      // Far away the foam's texture averages into a paler sea.
      const foamK = mix(foam, amount.mul(0.6), smoothstep(0.3, 3, px));
      const foamC = mix(vec3(0.9, 0.94, 0.95), vec3(0.95, 0.94, 0.88), mineral).mul(sunColor.mul(lightK).mul(0.8).add(0.2)).mul(tint);
      col.assign(mix(col, foamC, clamp(foamK, 0, 1).mul(0.9)));
      // [wakes hook, row 32] A boat's foam is thinner than a breaking
      // wave's: webs of bubbles round holes of dark water, closing where it
      // is thick (filled in evenly it lay on the water in flat patches).
      If(wake.greaterThan(0.004), () => {
        const web = (at: N): N => noise(at).mul(2).sub(1).abs().oneMinus();
        const wide: N = pm.add(vec2(noise(pm.mul(1.7)), noise(pm.mul(1.7).add(23))).mul(0.5));
        const lace = web(wide.mul(3.4)).mul(0.5).add(web((mat2(0.8, -0.6, 0.6, 0.8) as N).mul(wide).mul(7.9)).mul(0.3)).add(noise(pm.mul(14)).mul(0.2));
        const thick: N = smoothstep(0.12, 0.9, wake);
        // Farther off (or at a low angle), a wider web.
        const loose: N = web(wide.mul(1.25)).mul(0.65).add(web((mat2(0.8, -0.6, 0.6, 0.8) as N).mul(wide).mul(2.7)).mul(0.35));
        // Bubbles too small to see from up there: their share of the water.
        const bubbles = mix(smoothstep(mix(0.92, 0.3, thick), mix(1.1, 0.8, thick), mix(lace, loose, smoothstep(0.02, 0.07, px))), thick.mul(0.75), smoothstep(0.015, 0.2, px).mul(0.9));
        // Under them the water is milky with air.
        col.assign(mix(col, foamC.mul(vec3(0.5, 0.68, 0.7)), thick.mul(0.28)));
        // The last of it is thin, speckled with water: whole, its few scraps looked like petals.
        const speck = smoothstep(0.3, 0.7, noise(pm.mul(23))).mul(0.5).add(0.5);
        col.assign(mix(col, foamC.mul(lace.mul(0.45).add(0.6)), bubbles.mul(mix(speck.mul(0.5), 0.85, smoothstep(0.05, 0.5, thick)))));
      });
      // From afar on a windy day: whitecaps too small to see one by one, a
      // pale haze thicker in the gusts, none in the slicks.
      const caps = clamp(farWind.z.sub(5).div(12), 0, 1).mul(gust).mul(farK).mul(0.08);
      col.assign(mix(col, foamC.mul(0.85), caps));
      // Cloud shadows, as on the land.
      if (cloudMap) {
        const a = w.add(vec2(0.6, 0.4)).sub(cloudOffset).div(41);
        const b2 = (mat2(0.8, -0.6, 0.6, 0.8) as N).mul(w.add(vec2(0.6, 0.4)).sub(cloudOffset.mul(vec2(0.7, 1.4)))).div(17.3).add(0.37);
        const cl = smoothstep(0.55, 0.75, (texture(cloudMap, a) as N).r.mul(0.6).add((texture(cloudMap, b2) as N).r.mul(0.4)));
        col.mulAssign(float(1).sub(cl.mul(0.14).mul(cloudShade)));
      }
      // Lightning: the clouds lit up over the whole sky, mirrored (the sky's
      // cube is not redrawn for a flash), a little of it scattered back from
      // under the surface and off the foam; and under the bolt its own
      // glitter, a broken streak toward the eye.
      If(flash.greaterThan(0.002), () => {
        const lit: N = vec3(0.75, 0.82, 1).mul(flash);
        col.addAssign(lit.mul(fresRaw.mul(skyShare).mul(0.38).add(0.03).add(foamK.mul(0.3))));
        const toBolt = normalize(strike.sub(vec3(w.x, meshOrigin.y, w.y)));
        const nb = clamp(dot(nrm, normalize(toBolt.add(view))), 0.001, 1);
        const tb = float(1).sub(nb.mul(nb)).div(nb.mul(nb));
        // Tall and near, the bolt's streak is wider than the sun's disc would make it.
        // (And wide enough to fade out over the waves: narrower, it was a lit
        // patch cut off along the facets of the smallest ones.)
        const mb = m2.add(0.05);
        const streak = exp(tb.negate().div(mb)).div(mb.mul(3.14159).mul(pow(nb, 4)));
        const glow = streak.mul(fresRaw);
        col.addAssign(lit.mul(glow.div(glow.mul(0.35).add(1))).mul(skyShare.mul(0.3).add(0.1)));
      });
      // Fades into the sky at the edges of the map, like the land.
      const e = w.sub(vec2(wideBox.x, wideBox.y)).div(vec2(wideBox.z - wideBox.x, wideBox.w - wideBox.y));
      const edge = smoothstep(...RIM, min(min(e.x, e.x.oneMinus()), min(e.y, e.y.oneMinus()).mul(1.4)));
      // ?depurar: one part of the shading alone (water.view = 1 under, 2 sky, 3 foam,
      // 4 whitecaps, 5 breakers, 6 wash, 7 shore distance, 8 shallows picture,
      // 9 the far sea: slicks red, gusts green, shelf blue; 10 the wakes' picture: foam red, raised green, sunk blue).
      const shown: N = select(view_.equal(1), under, select(view_.equal(2), sky, select(view_.equal(3), vec3(foamK), select(view_.equal(4), vec3(surf.foam), select(view_.equal(5), vec3(breaker), select(view_.equal(6), vec3(wash), select(view_.equal(7), vec3(shore.div(500)), select(view_.equal(8), here.debug, select(view_.equal(9), vec3(slick, gust.mul(farK), shelf), select(view_.equal(10), vec3(wake, wakeHigh.mul(4).max(0), wakeHigh.mul(-4).max(0)), col))))))))));
      if (!lake) return vec4(shown, edge);
      const drawn: N = mix(beach, shown, shoreline);
      const alpha: N = max(wet.mul(0.7), shoreline);
      return vec4(drawn, alpha.mul(edge));
    })();
    const mesh = new THREE.Mesh(geometry, m);
    mesh.frustumCulled = false;
    mesh.renderOrder = 1;
    mesh.name = `water-${id}`;
    group.add(mesh);
    return { id, mesh, level, box: bodyBox, u };
  };

  // Made once the sky has its first reflection (their shaders sample it).
  const bodies: Body[] = [];
  const makeBodies = (env: THREE.Texture) => {
    bodies.push(makeBody(env, "mar", null, wideBox, 0), ...LAKES.map((l) => makeBody(env, l.id, l.level, box(l.lat, l.lon), l.mineral)));
  };

  // The storm's spray, off the crests of the water the camera looks at.
  const nearOf = uniform(0);
  const spray = createSpray(waves, (w) => waterAt(w, nearOf).depth);
  group.add(spray.mesh);

  let relief = 1;
  const yOf = (b: Body) => (b.level === null ? 0 : ctx.lakeY(b.level) * relief + LAKE_RAISE);

  // What hides behind the hills isn't drawn (waterSeen.ts).
  const sight = watersSeen(ctx.groundAt, (x, z, i) => i === 0 && inRift(...latLonOf!(x, z)));
  const frustum = new THREE.Frustum();
  const projScreen = new THREE.Matrix4();
  const bounds = new THREE.Box3();
  const bodyOf = (x: number, z: number): Body => {
    for (const b of bodies) {
      if (b.level === null) continue;
      const x0 = Math.min(b.box.x, b.box.z);
      const x1 = Math.max(b.box.x, b.box.z);
      const z0 = Math.min(b.box.y, b.box.w);
      const z1 = Math.max(b.box.y, b.box.w);
      if (x > x0 && x < x1 && z > z0 && z < z1) return b;
    }
    return bodies[0];
  };
  let lastTime = NaN;
  let lastOrigin = [NaN, NaN];
  // The weather moves toward what it should be over some seconds.
  let weather: SeaWeather | null = null;
  let lastClock = performance.now();

  return {
    group,
    waves,
    /** For ?depurar: a story's weather (water.ts setSeaWeather), and the waves' compute on or off (to measure it). */
    setWeather: setSeaWeather,
    computeOn: true,
    /** ?depurar: off, every water in the view is drawn, hidden by hills or not (waterSeen.ts). */
    sightOn: true,
    set view(v: number) {
      view_.value = v;
    },
    /** For ?depurar: the far sea's streaks, slicks and glint (0 off, 1 on), to compare. */
    set far(k: number) {
      farOn.value = k;
    },
    /** For ?depurar: the shallows picture (depth, distance to the shore) at its texel i, j. */
    shallows: (i: number, j: number) => ({ box: (nearBox.value as THREE.Vector4).toArray(), body: nearBody, depth: THREE.DataUtils.fromHalfFloat(nearData[(j * NEAR + i) * 4]), shore: THREE.DataUtils.fromHalfFloat(nearData[(j * NEAR + i) * 4 + 1]) }),
    setRelief(k: number) {
      relief = k;
    },
    /** Once a frame, before drawing. `target`: where the camera looks (for the weather and the shallows). */
    update(target: THREE.Vector3, latLon: (x: number, z: number) => [number, number]) {
      latLonOf = latLon;
      const env = ctx.environment();
      if (!env) return;
      if (!bodies.length) makeBodies(env);
      if (env !== envSet) {
        for (const n of envNodes) n.value = env;
        envSet = env;
      }
      const cam = ctx.camera;
      projScreen.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
      frustum.setFromProjectionMatrix(projScreen);
      drawnSea.eye.x = cam.position.x;
      drawnSea.eye.z = cam.position.z;
      const galilea = bodies.find((b) => b.id === "galilea");
      if (galilea) drawnSea.galilea = yOf(galilea);
      const here = bodyOf(target.x, target.z);
      const [lat, lon] = latLon(target.x, target.z);
      const goal = seaWeatherAt(here.id, lat, lon, ctx.hour());
      const now = performance.now();
      // Cut to a calmer water far away, seen close: it is calm at once. Eased,
      // the storm of Malta went on over Siracusa's still harbour, and its waves
      // hid the ship. A sea that rises still takes its time: at Cauda
      // the whole gale at once hid the ship too.
      const calmed = !!weather && goal.wind < weather.wind && justCutFar();
      const k = weather && !calmed ? 1 - Math.exp(-Math.min(0.5, (now - lastClock) / 1000) / 1.5) : 1;
      lastClock = now;
      if (!weather) weather = { ...goal };
      else {
        const near = (a: number, b: number) => (Math.abs(a - b) < 1e-3 ? b : a + (b - a) * k);
        let dd = goal.direction - weather.direction;
        dd = Math.atan2(Math.sin(dd), Math.cos(dd));
        weather = { wind: near(weather.wind, goal.wind), fetch: near(weather.fetch, goal.fetch), swell: near(weather.swell, goal.swell), storm: near(weather.storm, goal.storm), direction: Math.abs(dd) < 1e-3 ? goal.direction : weather.direction + dd * k };
      }
      storm.value = weather.storm;
      (farWind.value as THREE.Vector3).set(Math.cos(weather.direction), Math.sin(weather.direction), weather.wind);
      {
        // Metres a pixel covers straight below the camera, and the drift at
        // ~4 pixels a second (the second layer slower, at an angle).
        const fov = (cam as THREE.PerspectiveCamera).fov ?? 45;
        const pxm = (Math.max(cam.position.y, 0) / METER) * (2 * Math.tan(((fov / 2) * Math.PI) / 180)) / Math.max(1, window.innerHeight);
        const dt = farLast ? Math.min(0.1, (now - farLast) / 1000) : 0;
        farLast = now;
        const v = (4 * pxm * dt) / 1000;
        const f = farDrift.value as THREE.Vector4;
        f.x += v * (0.6 + 0.04 * weather.wind);
        f.z += v * 0.45;
        f.w += v * 0.3;
      }

      // The shallows picture: around where the camera looks, about as wide
      // as the view close in, made again (over a few frames) when the
      // camera has moved on.
      const dist = cam.position.distanceTo(target);
      const size = Math.min(6, Math.max(0.16, dist * 3));
      const water = here.level === null ? 0 : ctx.lakeY(here.level);
      if (!job) {
        const stale =
          !nearAt ||
          (now - nearAt.checked > 1500 && ((nearAt.checked = now), groundMoved(nearAt))) ||
          nearAt.body !== here ||
          Math.abs(nearAt.relief - relief) > 0.05 ||
          size / nearAt.size > 1.6 ||
          size / nearAt.size < 0.5 ||
          Math.max(Math.abs(target.x - nearAt.x), Math.abs(target.z - nearAt.z)) > nearAt.size * 0.25;
        if (stale) {
          const s = size / NEAR;
          const x = Math.round(target.x / s) * s;
          const z = Math.round(target.z / s) * s;
          const depth = new Float32Array(NEAR * NEAR);
          nearAt = { x, z, size, body: here, relief, depth, water, checked: now };
          job = { x0: x - size / 2, z0: z - size / 2, size, body: here, water, row: 0, depth, floor: new Float32Array(NEAR * NEAR) };
        }
      }
      if (job && runJob(job, 48)) job = null;

      // One origin for every water, near the camera (to the nearest 5 km):
      // positions from it stay small, so precise, anywhere on the map.
      const ox = Math.round(cam.position.x * 2) / 2;
      const oz = Math.round(cam.position.z * 2) / 2;
      let anyShown = false;
      writeCuts(target);
      const inSight = this.sightOn
        ? sight.look(
            cam.position,
            bodies.map((b) => ({ y: yOf(b), x0: Math.min(b.box.x, b.box.z), z0: Math.min(b.box.y, b.box.w), x1: Math.max(b.box.x, b.box.z), z1: Math.max(b.box.y, b.box.w) })),
            relief,
            now,
          )
        : null;
      for (const [i, b] of bodies.entries()) {
        const y = yOf(b);
        bounds.min.set(Math.min(b.box.x, b.box.z), y - 0.01, Math.min(b.box.y, b.box.w));
        bounds.max.set(Math.max(b.box.x, b.box.z), y + 0.01, Math.max(b.box.y, b.box.w));
        // (Under the Flood's sheet there is no other water: webgpu/flood.ts.)
        b.mesh.visible = flood.level === null && frustum.intersectsBox(bounds) && (inSight?.[i] ?? true);
        if (!b.mesh.visible) continue;
        anyShown = true;
        // The finest cell: some 1/48 of the camera's height over the water.
        const h = Math.max(2, Math.abs(cam.position.y - y) / METER);
        const cell = Math.pow(2, Math.floor(Math.log2(h / 48))) * METER;
        b.mesh.position.set(ox, y, oz);
        (b.u.origin.value as THREE.Vector3).set(ox, y, oz);
        b.u.cell.value = cell;
        b.u.near.value = nearBody === b.id ? 1 : 0;
        b.u.relief.value = relief;
        for (let r = 0; r < RINGS; r++) {
          const s = cell * Math.pow(2, r) * 2;
          b.u.originsArr[r].set(Math.floor(cam.position.x / s) * s - ox, Math.floor(cam.position.z / s) * s - oz);
        }
        (b.u.camera.value as THREE.Vector3).set(cam.position.x - ox, cam.position.y - y, cam.position.z - oz);
        (b.u.box.value as THREE.Vector4).set(Math.min(b.box.x, b.box.z) - ox, Math.min(b.box.y, b.box.w) - oz, Math.max(b.box.x, b.box.z) - ox, Math.max(b.box.y, b.box.w) - oz);
      }
      // The waves are worked out once a frame for the water nearest the
      // camera; nothing to do while the clock stands still, nor while no
      // water is in view (only the water bodies read them; the waves are a
      // function of the clock, so they pick up where they should).
      const t = lifeTime.value;
      if (this.computeOn && (anyShown || flood.level !== null) && (t !== lastTime || ox !== lastOrigin[0] || oz !== lastOrigin[1])) {
        lastTime = t;
        lastOrigin = [ox, oz];
        waves.update(weather, t, ox / METER, oz / METER);
        // For the boats riding them (water.ts rideHeight).
        drawnSea.hs = waves.height.value;
        drawnSea.peak = jonswap(weather).peak;
        drawnSea.heightAt ??= (x, z) => waves.heightAt(x / METER, z / METER, lifeTime.value);
      }
      nearOf.value = nearBody === here.id ? 1 : 0;
      if (anyShown) spray.update(cam, target, { x: ox, y: yOf(here), z: oz }, { ...weather, peak: jonswap(weather).peak });
      else spray.mesh.visible = false;
    },
    dispose() {
      // The frame leads to its renderer and the whole scene: not held once the map is left.
      copied.frame = null;
      drawnSea.hs = NaN;
      drawnSea.galilea = NaN;
      drawnSea.heightAt = null;
      geometry.dispose();
      for (const b of bodies) (b.mesh.material as THREE.Material).dispose();
      depthWide.dispose();
      depthDetail.dispose();
      nearTex.dispose();
      waves.dispose();
      spray.dispose();
    },
  };
}
