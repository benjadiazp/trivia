// What lies and grows on the bare land around the camera, placed by the
// GPU like the grass (grass.ts): stones everywhere there is land, more on
// the rocky and dry ground, and low thorny shrubs (the burnet and
// broom of the hills, the "thorns" of the Bible's fields) where it isn't
// sand or water. Each is one instanced mesh over a square patch that wraps
// around the camera's target; a small map of the ground's height and of
// what the land is tells the GPU where each one stands, how big, or that
// it isn't there at all. The CPU only refills those maps when the camera
// has moved a fair way.
import * as THREE from "three";
import { METER } from "./units";
import { lifeTime } from "./life";
import { createRefill, type FrameWork } from "./frameWork";
import { createPatchChunks, type Around } from "./patchChunks";

export type GroundCoverContext = {
  /** The frame's building budget: the maps are filled in parts. */
  work: FrameWork;
  groundAt: (x: number, z: number) => number;
  /** What the land is at a world point: green (0-1, moist scrubland), sand (0-1), water, and open (0-1: not a tilled field). */
  landAt: (x: number, z: number) => { green: number; sand: number; water: boolean; open: number };
  /** Inside a town's buildings and streets: nothing grows there. */
  inTown: (x: number, z: number) => boolean;
  /** Told each frame where the patch is, how far it reaches (world units) and how much of it shows: the ground paints the shrubs beyond it. */
  round: (x: number, z: number, reach: number, shown: number) => void;
  /** The stones' and shrubs' node material (webgpu/cover.ts). */
  gpu: typeof import("./webgpu/cover").coverNodeMaterial;
  /** Only what this camera sees is drawn. */
  camera: THREE.PerspectiveCamera;
  /** Shadow maps are drawn: what lies behind the camera casts into the view. */
  casts: boolean;
};

const TEX = 96;
const PATCH = 140 * METER;
const SPAN = PATCH * 1.4;

/** A rough stone: a low icosahedron pushed about, flatter than tall. */
function stoneGeometry() {
  const g = new THREE.IcosahedronGeometry(0.5, 0);
  const p = g.attributes.position;
  let s = 3;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  // Same corner, same push (the icosahedron repeats its corners per face).
  const moved = new Map<string, [number, number, number]>();
  for (let i = 0; i < p.count; i++) {
    const key = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
    let m = moved.get(key);
    if (!m) moved.set(key, (m = [0.75 + rnd() * 0.5, 0.45 + rnd() * 0.3, 0.75 + rnd() * 0.5]));
    p.setXYZ(i, p.getX(i) * m[0], p.getY(i) * m[1] + 0.12, p.getZ(i) * m[2]);
  }
  g.computeVertexNormals();
  return g;
}

/** A shrub: three crossed cards with a painted thorny bush. */
function shrubGeometry() {
  const parts: number[] = [];
  const uvs: number[] = [];
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI;
    const c = Math.cos(a) * 0.5;
    const s = Math.sin(a) * 0.5;
    parts.push(-c, 0, -s, c, 0, s, c, 1, s, -c, 0, -s, c, 1, s, -c, 1, -s);
    uvs.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(parts, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  // Lit from above, like a soft round bush.
  g.setAttribute("normal", new THREE.Float32BufferAttribute(parts.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  return g;
}

/** The shrub pictures: two kinds side by side, dark olive and grey-green. */
function shrubTexture() {
  const W = 256;
  const c = document.createElement("canvas");
  c.width = W * 2;
  c.height = W;
  const g = c.getContext("2d")!;
  let s = 9;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let k = 0; k < 2; k++) {
    const ox = k * W;
    const tones = k === 0 ? ["#4a5326", "#5f6a2e", "#3a4220", "#727a3a"] : ["#6f7a5a", "#86907060", "#5b6449", "#9aa182"];
    // A dome of twiggy tufts, densest low and in the middle.
    for (let i = 0; i < 900; i++) {
      const a = rnd() * Math.PI;
      const r = Math.sqrt(rnd());
      const x = ox + W / 2 + Math.cos(a) * r * W * 0.46 * (rnd() < 0.5 ? -1 : 1);
      const y = W - Math.sin(a) * r * W * 0.8 - 4;
      g.fillStyle = tones[Math.floor(rnd() * tones.length)];
      g.beginPath();
      g.arc(x, y, 2 + rnd() * 5, 0, Math.PI * 2);
      g.fill();
    }
    // Twigs and thorns poking out.
    g.strokeStyle = "#4a3b28";
    for (let i = 0; i < 60; i++) {
      const x = ox + W / 2 + (rnd() - 0.5) * W * 0.8;
      const y = W - rnd() * W * 0.75;
      g.lineWidth = 1 + rnd();
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + (rnd() - 0.5) * 20, y - rnd() * 16);
      g.stroke();
    }
    // Yellow flowers on the broom in spring, a few.
    if (k === 0)
      for (let i = 0; i < 70; i++) {
        g.fillStyle = "#d9b52c";
        g.beginPath();
        g.arc(ox + W / 2 + (rnd() - 0.5) * W * 0.7, W - rnd() * W * 0.7, 2, 0, Math.PI * 2);
        g.fill();
      }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** One layer: `side`² copies over the patch, with random values per copy, in chunks (patchChunks.ts). */
function layer(geometry: THREE.BufferGeometry, side: number) {
  const g = new THREE.InstancedBufferGeometry().copy(geometry as unknown as THREE.InstancedBufferGeometry);
  g.instanceCount = 0;
  const offsets = new Float32Array(side * side * 2);
  const rands = new Float32Array(side * side * 4);
  let seed = 4242 + side;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < side; i++)
    for (let j = 0; j < side; j++) {
      const n = i * side + j;
      offsets[n * 2] = ((i + rnd()) / side - 0.5) * PATCH;
      offsets[n * 2 + 1] = ((j + rnd()) / side - 0.5) * PATCH;
      for (let k = 0; k < 4; k++) rands[n * 4 + k] = rnd();
    }
  return { geometry: g, chunks: createPatchChunks(offsets, rands, PATCH) };
}

export function createGroundCover(ctx: GroundCoverContext) {
  const heights = new Float32Array(TEX * TEX);
  // r: green, g: sand, b: land (0 water or town), a: open (0 in a field).
  const land = new Uint8Array(TEX * TEX * 4);
  const heightTex = new THREE.DataTexture(heights, TEX, TEX, THREE.RedFormat, THREE.FloatType);
  const landTex = new THREE.DataTexture(land, TEX, TEX, THREE.RGBAFormat);
  for (const t of [heightTex, landTex]) {
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearFilter;
  }
  const uniforms = {
    coverCenter: { value: new THREE.Vector2() },
    coverTexCenter: { value: new THREE.Vector2() },
    coverPatch: { value: PATCH },
    coverSpan: { value: SPAN },
    coverHeight: { value: heightTex },
    coverLand: { value: landTex },
    coverFade: { value: 1 },
    lifeTime,
  };
  const makeMaterial = (kind: "stone" | "shrub", of: ReturnType<typeof layer>, map?: THREE.Texture): THREE.Material => ctx.gpu(uniforms, of.chunks.copies, kind, map ?? null, TEX) as unknown as THREE.Material;
  const stoneGeo = stoneGeometry();
  const shrubGeo = shrubGeometry();
  const shrubMap = shrubTexture();
  const stoneLayer = layer(stoneGeo, 190);
  const shrubLayer = layer(shrubGeo, 130);
  const stones = new THREE.Mesh(stoneLayer.geometry, makeMaterial("stone", stoneLayer));
  const shrubs = new THREE.Mesh(shrubLayer.geometry, makeMaterial("shrub", shrubLayer, shrubMap));
  const group = new THREE.Group();
  for (const m of [stones, shrubs]) {
    m.frustumCulled = false;
    group.add(m);
  }
  group.visible = false;

  // What the GPU's maps hold, for choosing the copies that may show: the
  // arrays above are written over while the next maps are being filled.
  const shown = { center: uniforms.coverTexCenter.value, span: SPAN, tex: TEX, version: 0 };
  const shownHeights = new Float32Array(TEX * TEX);
  const shownLand = new Uint8Array(TEX * TEX * 4);
  /** How steep the ground is at each sample, as webgpu/cover.ts measures it. */
  const shownSlope = new Float32Array(TEX * TEX);
  const measureSlopes = () => {
    const h = (i: number, j: number) => shownHeights[Math.min(TEX - 1, Math.max(0, j)) * TEX + Math.min(TEX - 1, Math.max(0, i))];
    for (let j = 0; j < TEX; j++) for (let i = 0; i < TEX; i++) shownSlope[j * TEX + i] = Math.hypot(h(i + 1, j) - h(i - 1, j), h(i, j + 1) - h(i, j - 1)) / ((SPAN * 2) / TEX);
  };
  // The most land there, the most open, the steepest, the least green and sand
  // (each its own extreme: the GPU blends the samples before it multiplies them).
  const ends = { land: 0, open: 0, green: 0, sand: 0, slope: 0 };
  const extremes = (a: Around) => {
    ends.land = ends.open = ends.slope = 0;
    ends.green = ends.sand = 255;
    for (let j = a.j0; j <= a.j1; j++)
      for (let i = a.i0; i <= a.i1; i++) {
        const n = (j * TEX + i) * 4;
        ends.green = Math.min(ends.green, shownLand[n]);
        ends.sand = Math.min(ends.sand, shownLand[n + 1]);
        ends.land = Math.max(ends.land, shownLand[n + 2]);
        ends.open = Math.max(ends.open, shownLand[n + 3]);
        ends.slope = Math.max(ends.slope, shownSlope[n / 4]);
      }
    for (const k of ["land", "open", "green", "sand"] as const) ends[k] /= 255;
  };
  // The thickest each may lie or grow there: webgpu/cover.ts's `want` (the
  // shrubs' as if the ground were flat).
  const PAST = 0.64; // of the patch: everything has shrunk to nothing
  const stoneMost = (a: Around, d: number) => {
    if (d > PAST) return 0;
    extremes(a);
    return ends.land * ((1 - ends.green) * 0.25 + 0.12 + THREE.MathUtils.smoothstep(ends.slope, 0.08, 0.35) * 0.9 + 0.01) * (1 - ends.sand * 0.7) * (ends.open * 0.65 + 0.35);
  };
  const shrubMost = (a: Around, d: number) => {
    if (d > PAST) return 0;
    extremes(a);
    return ends.land * ends.open * (1 - ends.sand) * 0.47 * (1 - THREE.MathUtils.smoothstep(d - 0.14, 0.08, 0.5));
  };

  // The GPU keeps the old maps until the last step sends the new ones whole.
  function* fillSteps(cx: number, cz: number): Generator<unknown, void, undefined> {
    for (let j = 0; j < TEX; j++) {
      if (j && j % 6 === 0) yield;
      for (let i = 0; i < TEX; i++) {
        const x = cx + (i / (TEX - 1) - 0.5) * SPAN;
        const z = cz + (j / (TEX - 1) - 0.5) * SPAN;
        const n = j * TEX + i;
        heights[n] = ctx.groundAt(x, z);
        const l = ctx.landAt(x, z);
        land[n * 4] = Math.round(l.green * 255);
        land[n * 4 + 1] = Math.round(l.sand * 255);
        land[n * 4 + 2] = l.water || ctx.inTown(x, z) ? 0 : 255;
        land[n * 4 + 3] = Math.round(l.open * 255);
      }
    }
    heightTex.needsUpdate = true;
    landTex.needsUpdate = true;
    uniforms.coverTexCenter.value.set(cx, cz);
    shownHeights.set(heights);
    measureSlopes();
    shownLand.set(land);
    shown.version++;
  }
  const refill = createRefill(ctx.work, "ground cover", fillSteps);

  return {
    group,
    /** Each frame: the camera's target and distance. True when it changed. */
    update(target: THREE.Vector3, distance: number) {
      // From some 300 m down, fully from 150 m.
      const fade = 1 - THREE.MathUtils.smoothstep(distance, 0.015, 0.03);
      group.visible = fade > 0.01;
      ctx.round(target.x, target.z, PATCH, 0);
      uniforms.coverFade.value = fade;
      if (!group.visible) return false;
      uniforms.coverCenter.value.set(target.x, target.z);
      refill.near(target.x, target.z, PATCH * 0.15);
      // After a cut the maps are another place's: nothing until these are in.
      if (!refill.covers(target.x, target.z, PATCH * 0.35)) group.visible = false;
      else {
        ctx.round(target.x, target.z, PATCH, fade);
        const view = { center: uniforms.coverCenter.value, maps: shown, heights: shownHeights, camera: ctx.casts ? null : ctx.camera };
        stones.visible = (stoneLayer.geometry.instanceCount = stoneLayer.chunks.pick({ ...view, most: stoneMost })) > 0;
        shrubs.visible = (shrubLayer.geometry.instanceCount = shrubLayer.chunks.pick({ ...view, most: shrubMost })) > 0;
      }
      return false;
    },
    /** The ground changed (finer tiles, relief): stand everything on it again. */
    reground() {
      refill.again();
    },
    dispose() {
      refill.dispose();
      for (const l of [stoneLayer, shrubLayer]) l.chunks.copies.free();
      for (const m of [stones, shrubs]) {
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      }
      stoneGeo.dispose();
      shrubGeo.dispose();
      shrubMap.dispose();
      heightTex.dispose();
      landTex.dispose();
    },
  };
}
