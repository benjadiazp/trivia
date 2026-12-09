// The water on the WebGPU path (?webgpu): the sea, the Mar de Galilea and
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
// shoreline is the terrain's own, at its resolution. Near the shore the
// waves die down with the depth, so they never wash over the land.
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
  max,
  min,
  mix,
  normalize,
  pmremTexture,
  pow,
  reflect,
  round,
  select,
  smoothstep,
  texture,
  uniform,
  uniformArray,
  varying,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import { METER } from "../units";
import { LAKES, depthTexture, seaWeatherAt, setSeaWeather, type WaterBodyId, type WaterContext } from "../water";
import { lifeTime, storyUniforms, cloudUniforms } from "../life";
import { skyUniforms } from "../sky";
import { fftWaves, gerstnerWaves, type WaveField } from "./waterWaves";

type N = any;

/** Cells across each ring (a multiple of 4). */
const GRID = 128;
/** Rings, finest first; the last one reaches to the horizon. */
const RINGS = 10;
/** How far the last ring's edge is pushed out (it is flat there). */
const SKIRT = 256;

/** A shared `{ value }` uniform of the GLSL side, read each frame by a node. */
const shared = <T>(u: { value: T }, initial: T): N => uniform(initial as N).onRenderUpdate(() => u.value as N);

/**
 * The rings in cell units: `position` is (column, ring, row). The finest is
 * a full square; each other leaves a hole where the finer one lies (a cell
 * smaller than it, so they overlap by one cell wherever the finer one has
 * snapped; the overlap is cut away in the shader).
 */
function clipmapGeometry() {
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

type Body = {
  id: WaterBodyId;
  mesh: THREE.Mesh;
  /** Level in metres (null: the sea, at 0). */
  level: number | null;
  /** Its box, world x0, z0, x1, z1. */
  box: THREE.Vector4;
  u: {
    cell: N;
    origins: N;
    originsArr: THREE.Vector2[];
    camera: N;
    box: N;
    origin: N;
  };
};

export type GpuWaterContext = WaterContext & {
  renderer: THREE.WebGPURenderer;
  camera: THREE.PerspectiveCamera;
  /** The sky's reflection, as a cube or PMREM texture (sky.ts; scene.environment until it has one of its own). */
  environment: () => THREE.Texture | null;
  /** The hour of the day, 0–24. */
  hour: () => number;
};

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
  const depthWide = depthTexture(ctx.wide, ctx.depthAt, 1);
  const depthDetail = depthTexture(ctx.detail, ctx.depthAt, 1);

  const params = new URLSearchParams(window.location.search);
  // ?olas=gerstner: the fallback waves, to compare.
  const waves: WaveField = params.get("olas") === "gerstner" ? gerstnerWaves() : fftWaves(ctx.renderer);

  // The sky's reflection: whatever the sky offers now (re-read every frame:
  // it is made again when the hour moves on). One node per material.
  const envNodes: N[] = [];
  let envSet: THREE.Texture | null = null;

  const time = shared(lifeTime, 0);
  const sunDirection = shared(skyUniforms.sunDirection, new THREE.Vector3());
  const sunColor = shared(skyUniforms.sunColor, new THREE.Color());
  const tint = shared(storyUniforms.tint, new THREE.Color());
  const partA = shared(storyUniforms.partA, new THREE.Vector2());
  const partB = shared(storyUniforms.partB, new THREE.Vector2());
  const partWidth = shared(storyUniforms.partWidth, 0);
  const partAmount = shared(storyUniforms.partAmount, 0);
  const cloudOffset = shared(cloudUniforms.cloudOffset, new THREE.Vector2());
  void time;
  void cloudOffset;

  /** How deep the water is at a world x/z, metres (from the elevation data). */
  const dataDepth = (w: N): N => {
    const d: N = w.sub(vec2(detailBox.x, detailBox.y)).div(vec2(detailBox.z - detailBox.x, detailBox.w - detailBox.y));
    const inDetail = d.x.greaterThan(0).and(d.x.lessThan(1)).and(d.y.greaterThan(0)).and(d.y.lessThan(1));
    const a: N = (texture(depthDetail, d) as N).level(0).r;
    const b: N = (texture(depthWide, w.sub(vec2(wideBox.x, wideBox.y)).div(vec2(wideBox.z - wideBox.x, wideBox.w - wideBox.y))) as N).level(0).r;
    const r: N = select(inDetail, a, b);
    return r.mul(r).mul(1500);
  };

  const geometry = clipmapGeometry();
  // Waves die down over the shallows (metres of water).
  const shoal = (deep: N) => smoothstep(0.3, 6, deep);

  const makeBody = (env: THREE.Texture, id: WaterBodyId, level: number | null, bodyBox: THREE.Vector4, calm: number, mineral: number): Body => {
    const originsArr = Array.from({ length: RINGS }, () => new THREE.Vector2());
    const u = {
      cell: uniform(1),
      origins: uniformArray(originsArr, "vec2"),
      originsArr,
      // The camera from the mesh origin (world units).
      camera: uniform(new THREE.Vector3()),
      // The water's box from the mesh origin.
      box: uniform(new THREE.Vector4()),
      // The mesh origin, world units.
      origin: uniform(new THREE.Vector3()),
    };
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
    // Waves die down where the water is shallow, so they never climb the shore.
    const depthM = dataDepth(flat.add(meshOrigin.xz));
    const disp: N = waves.displacement(flat.div(METER), far).mul(shoal(depthM));
    m.positionNode = vec3(flat.x, 0, flat.y).add(disp.mul(METER));
    void calm;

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
      const deep = dataDepth(w);
      // The sea doesn't reach into the rift: its lakes have their own surfaces.
      if (level === null) {
        const r0 = vec2(Math.min(riftBox.x, riftBox.z), Math.min(riftBox.y, riftBox.w));
        const r1 = vec2(Math.max(riftBox.x, riftBox.z), Math.max(riftBox.y, riftBox.w));
        If(w.x.greaterThan(r0.x).and(w.x.lessThan(r1.x)).and(w.y.greaterThan(r0.y)).and(w.y.lessThan(r1.y)), () => {
          Discard();
        });
      } else {
        // A lake only over its own basin (the valley around it lies lower).
        If(deep.lessThan(0.5), () => {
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
      // How much ground a pixel covers, for fading what is too small to see.
      const px = max(length(fwidth(p)), 1e-9).div(METER);
      const surf = waves.surface(p.div(METER), px);
      const slope: N = surf.slope.mul(shoal(deep).mul(0.7).add(0.3));
      const nrm = normalize(vec3(slope.x.negate(), 1, slope.y.negate()));
      const view = normalize(u.camera.sub(vec3(p.x, 0, p.y)));
      // Fresnel (water's index 1.33: 2 % head-on, all at grazing angles).
      const cosV = clamp(dot(nrm, view), 0, 1);
      const fres = float(0.02).add(float(0.98).mul(pow(float(1).sub(cosV), 5)));
      // The sky reflected, blurred by the waves too small to see.
      const rough = clamp(surf.variance.mul(4).add(0.04), 0.04, 0.6);
      const R = reflect(view.negate(), nrm);
      const Rup = vec3(R.x, abs(R.y), R.z);
      const sky: N = pmremTexture(env, Rup, rough);
      envNodes.push(sky);
      // The water's own colour: turquoise over sand in the shallows, deep blue far out.
      const shallowC = mix(vec3(0.04, 0.32, 0.4), vec3(0.3, 0.6, 0.55), mineral);
      const deepC = mix(vec3(0.01, 0.07, 0.16), vec3(0.12, 0.36, 0.42), mineral);
      const body = mix(shallowC, deepC, smoothstep(2, 60, deep)).mul(tint);
      const col: N = mix(body, sky, fres).toVar();
      // The sun's glitter, as rough as the waves are.
      const Hh = normalize(sunDirection.add(view));
      const nh = clamp(dot(nrm, Hh), 0.001, 1);
      const m2 = rough.mul(rough).add(0.0015);
      const tan2 = float(1).sub(nh.mul(nh)).div(nh.mul(nh));
      const beck = exp(tan2.negate().div(m2)).div(m2.mul(3.14159).mul(pow(nh, 4)));
      col.addAssign(sunColor.mul(beck).mul(fres).mul(0.25).mul(clamp(dot(nrm, sunDirection), 0, 1)).mul(smoothstep(-0.02, 0.05, sunDirection.y)));
      // Whitecaps.
      col.assign(mix(col, vec3(0.92, 0.95, 0.97).mul(tint), clamp(surf.foam, 0, 1).mul(0.85)));
      const alpha = mix(0.55, 0.97, smoothstep(1, 25, deep)).max(fres);
      // Fades into the sky at the edges of the map, like the land.
      const e = w.sub(vec2(wideBox.x, wideBox.y)).div(vec2(wideBox.z - wideBox.x, wideBox.w - wideBox.y));
      const edge = smoothstep(0, 0.06, min(min(e.x, e.x.oneMinus()), min(e.y, e.y.oneMinus()).mul(1.4)));
      return vec4(col, alpha.mul(edge));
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
    bodies.push(makeBody(env, "mar", null, wideBox, 0, 0), ...LAKES.map((l) => makeBody(env, l.id, l.level, box(l.lat, l.lon), l.calm, l.mineral)));
  };

  let relief = 1;
  const yOf = (b: Body) => (b.level === null ? 0 : ctx.lakeY(b.level) * relief + 0.00005);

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

  return {
    group,
    waves,
    /** For ?depurar: a story's weather (water.ts setSeaWeather), and the waves' compute on or off (to measure it). */
    setWeather: setSeaWeather,
    computeOn: true,
    setRelief(k: number) {
      relief = k;
    },
    /** Once a frame, before drawing. `target`: where the camera looks (for the weather). */
    update(target: THREE.Vector3, latLon: (x: number, z: number) => [number, number]) {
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
      const here = bodyOf(target.x, target.z);
      const [lat, lon] = latLon(target.x, target.z);
      const weather = seaWeatherAt(here.id, lat, lon, ctx.hour());
      // One origin for every water, near the camera (to the nearest 5 km):
      // positions from it stay small, so precise, anywhere on the map.
      const ox = Math.round(cam.position.x * 2) / 2;
      const oz = Math.round(cam.position.z * 2) / 2;
      for (const b of bodies) {
        const y = yOf(b);
        bounds.min.set(Math.min(b.box.x, b.box.z), y - 0.01, Math.min(b.box.y, b.box.w));
        bounds.max.set(Math.max(b.box.x, b.box.z), y + 0.01, Math.max(b.box.y, b.box.w));
        b.mesh.visible = frustum.intersectsBox(bounds);
        if (!b.mesh.visible) continue;
        // The finest cell: some 1/48 of the camera's height over the water.
        const h = Math.max(2, Math.abs(cam.position.y - y) / METER);
        const cell = Math.pow(2, Math.floor(Math.log2(h / 48))) * METER;
        b.mesh.position.set(ox, y, oz);
        (b.u.origin.value as THREE.Vector3).set(ox, y, oz);
        b.u.cell.value = cell;
        for (let r = 0; r < RINGS; r++) {
          const s = cell * Math.pow(2, r) * 2;
          b.u.originsArr[r].set(Math.floor(cam.position.x / s) * s - ox, Math.floor(cam.position.z / s) * s - oz);
        }
        (b.u.camera.value as THREE.Vector3).set(cam.position.x - ox, cam.position.y - y, cam.position.z - oz);
        (b.u.box.value as THREE.Vector4).set(Math.min(b.box.x, b.box.z) - ox, Math.min(b.box.y, b.box.w) - oz, Math.max(b.box.x, b.box.z) - ox, Math.max(b.box.y, b.box.w) - oz);
      }
      // The waves are worked out once a frame for the water nearest the
      // camera; nothing to do while the clock stands still.
      const t = lifeTime.value;
      if (this.computeOn && (t !== lastTime || ox !== lastOrigin[0] || oz !== lastOrigin[1])) {
        lastTime = t;
        lastOrigin = [ox, oz];
        waves.update(weather, t, ox / METER, oz / METER);
      }
    },
    dispose() {
      geometry.dispose();
      for (const b of bodies) (b.mesh.material as THREE.Material).dispose();
      depthWide.dispose();
      depthDetail.dispose();
      waves.dispose();
    },
  };
}
