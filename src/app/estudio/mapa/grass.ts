// Grass up close, the way terrain engines draw it: tens of thousands of
// blades, one instanced mesh, in a patch that follows the camera. A small
// map of the ground's height and of where grass grows (green land, not in
// the towns, not in water) is filled on the CPU only when the camera has
// moved on; the GPU stands each blade on it, sways it in the wind, and
// shrinks it toward the patch's edge so the patch never shows. Lit by the
// sky's lights, so it follows the hour of the day.
//
// A third layer is the crops of the fields (farmland.ts) up close: tufts of
// stalks with their ears (barley, wheat), flax, garden plants or stubble,
// taller and denser than grass, swaying the same way; where each grows, how
// tall and its colour come from a small map filled with the grass's.
import * as THREE from "three";
import { METER } from "./models";
import { lifeTime } from "./life";
import { BUDGET } from "./memory";
import { createRefill, type FrameWork } from "./frameWork";
import { createPatchChunks, type Around } from "./patchChunks";

export type GrassContext = {
  /** The frame's building budget: the maps are filled in parts. */
  work: FrameWork;
  groundAt: (x: number, z: number) => number;
  /** How much grass grows at a world spot, 0 to 1. */
  densityAt: (x: number, z: number) => number;
  /** The crop at a world spot: how thickly (0-1), how tall (metres), its colour (linear). */
  cropAt?: (x: number, z: number) => { density: number; height: number; r: number; g: number; b: number };
  /** The blades' node material (webgpu/cover.ts). */
  gpu: typeof import("./webgpu/cover").grassNodeMaterial;
  /** Only what this camera sees is drawn. */
  camera: THREE.PerspectiveCamera;
  /** Shadow maps are drawn: the stalks behind the camera cast into the view. */
  casts: boolean;
};

// Two layers: full tufts close by, and beyond them a sparse layer of plain
// blades (a sixth of the triangles), so the grass reaches far without the
// GPU drawing a million blades nobody can tell apart.
const NEAR = { side: 200, patch: 40 * METER, seg: 3 };
const FAR = { side: 170, patch: 120 * METER, seg: 1 };
// The crops: a denser patch of tall stalks, only near (the ground's own
// painting shows the fields beyond).
// On phones (memory.ts) the same density over a smaller square.
const CROPS = BUDGET.tier === "low" ? { side: 150, patch: 33 * METER, seg: 4 } : { side: 210, patch: 46 * METER, seg: 4 };
const PATCH = FAR.patch; // the widest layer
const TEX = 96; // samples of the height and density maps
const SPAN = PATCH * 1.4; // what they cover: more than the patch, so it can move a little

/** One layer of tufts: `SIDE`² of them over a `PATCH`-wide square, blades of `SEG` segments; its copies in chunks (patchChunks.ts). */
function tufts(SIDE: number, PATCH: number, SEG: number) {
  // One tuft: three tapered blades fanned out, 3 segments each, 1 tall
  // and about 1 wide, bent in the shader.
  const blade = new THREE.BufferGeometry();
  const pos: number[] = [];
  // Across the blade (in the tuft's widths, 0 its middle), up it (0-1) and which it is: where the dew's drops hang (webgpu/cover.ts).
  const on: number[] = [];
  const idx: number[] = [];
  for (let b = 0; b < 3; b++) {
    const a = (b / 3) * Math.PI + 0.3;
    const lean = (b - 1) * 0.25;
    const base = pos.length / 3;
    for (let i = 0; i <= SEG; i++) {
      const v = i / SEG;
      const w = 0.16 * (1 - v * 0.9);
      const cx = lean * v * v + (b - 1) * 0.12;
      for (const side of [-1, 1]) {
        pos.push(cx + Math.cos(a) * w * side, v * (0.8 + 0.2 * b / 2), Math.sin(a) * w * side);
        on.push(w * side, v, b);
      }
      if (i < SEG) {
        const k = base + i * 2;
        idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      }
    }
  }
  blade.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  blade.setAttribute("normal", new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  blade.setAttribute("aBlade", new THREE.Float32BufferAttribute(on, 3));
  blade.setIndex(idx);
  const geometry = new THREE.InstancedBufferGeometry().copy(blade as unknown as THREE.InstancedBufferGeometry);
  geometry.instanceCount = 0;
  blade.dispose();
  const offsets = new Float32Array(SIDE * SIDE * 2);
  const rands = new Float32Array(SIDE * SIDE * 4);
  let seed = 12345 + SIDE;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < SIDE; i++)
    for (let j = 0; j < SIDE; j++) {
      const n = i * SIDE + j;
      offsets[n * 2] = ((i + rnd()) / SIDE - 0.5) * PATCH;
      offsets[n * 2 + 1] = ((j + rnd()) / SIDE - 0.5) * PATCH;
      rands[n * 4] = rnd();
      rands[n * 4 + 1] = rnd();
      rands[n * 4 + 2] = rnd() * Math.PI * 2;
      rands[n * 4 + 3] = rnd();
    }
  return { geometry, chunks: createPatchChunks(offsets, rands, PATCH) };
}

/** Tufts of crop stalks: four thin stems, each with its ear at the top (0.7-1 of its height). */
function cropTufts(SIDE: number, PATCH: number, SEG: number) {
  const pos: number[] = [];
  // Across the blade (in the tuft's widths, 0 its middle), up it (0-1) and which it is: where the dew's drops hang (webgpu/cover.ts).
  const on: number[] = [];
  const idx: number[] = [];
  for (let b = 0; b < 4; b++) {
    const a = (b / 4) * Math.PI + 0.4;
    const ox = (b % 2 ? 0.12 : -0.1) + (b > 1 ? 0.05 : -0.04);
    const oz = (b > 1 ? 0.1 : -0.1) + (b % 2 ? -0.03 : 0.04);
    const base = pos.length / 3;
    for (let i = 0; i <= SEG; i++) {
      const v = i / SEG;
      // A thin stem, then the ear: wider, narrowing to its tip.
      const w = v < 0.7 ? 0.03 : 0.075 * (1 - (v - 0.7) / 0.3) + 0.02;
      const lean = (b - 1.5) * 0.06 * v * v;
      for (const side of [-1, 1]) {
        pos.push(ox + lean + Math.cos(a) * w * side, v, oz + Math.sin(a) * w * side);
        on.push(w * side, v, b);
      }
      if (i < SEG) {
        const k = base + i * 2;
        idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      }
    }
  }
  const stalk = new THREE.BufferGeometry();
  stalk.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  stalk.setAttribute("normal", new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  stalk.setAttribute("aBlade", new THREE.Float32BufferAttribute(on, 3));
  stalk.setIndex(idx);
  const { geometry, chunks } = tufts(SIDE, PATCH, 1);
  geometry.setIndex(stalk.getIndex());
  geometry.setAttribute("position", stalk.getAttribute("position"));
  geometry.setAttribute("normal", stalk.getAttribute("normal"));
  geometry.setAttribute("aBlade", stalk.getAttribute("aBlade"));
  return { geometry, chunks };
}

export function createGrass(ctx: GrassContext) {
  const heights = new Float32Array(TEX * TEX);
  const density = new Float32Array(TEX * TEX);
  // The crops: density and height; and their colour.
  const crop = new Float32Array(TEX * TEX * 4);
  const cropColor = new Uint8Array(TEX * TEX * 4);
  const heightTex = new THREE.DataTexture(heights, TEX, TEX, THREE.RedFormat, THREE.FloatType);
  const densityTex = new THREE.DataTexture(density, TEX, TEX, THREE.RedFormat, THREE.FloatType);
  const cropTex = new THREE.DataTexture(crop, TEX, TEX, THREE.RGBAFormat, THREE.FloatType);
  const cropColorTex = new THREE.DataTexture(cropColor, TEX, TEX, THREE.RGBAFormat);
  for (const t of [heightTex, densityTex, cropTex, cropColorTex]) {
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearFilter;
  }
  const uniforms = {
    grassCenter: { value: new THREE.Vector2() },
    grassTexCenter: { value: new THREE.Vector2() },
    grassSpan: { value: SPAN },
    grassHeight: { value: heightTex },
    grassDensity: { value: densityTex },
    grassCrop: { value: cropTex },
    grassCropColor: { value: cropColorTex },
    grassFade: { value: 1 },
    grassNear: { value: 1 },
    lifeTime,
  };
  const makeLayer = (layer: { side: number; patch: number; seg: number }, hole: number, crops = false) => {
  const { geometry, chunks } = crops ? cropTufts(layer.side, layer.patch, layer.seg) : tufts(layer.side, layer.patch, layer.seg);
  const own = { grassPatch: { value: layer.patch }, grassHole: { value: hole }, grassEdge: { value: crops ? 0.2 : hole > 0 ? 0.12 : 0.3 } };
  const mesh = new THREE.Mesh(geometry, ctx.gpu(uniforms, chunks.copies, layer.patch, hole, own.grassEdge.value, crops) as unknown as THREE.Material);
  mesh.frustumCulled = false;
  return { mesh, chunks, geometry };
  };
  const nearLayer = makeLayer(NEAR, 0);
  // The near layer thins out all the way to 20 m; the far one comes in under it from about 8 m.
  const farLayer = makeLayer(FAR, NEAR.patch * 0.25);
  const cropLayer = makeLayer(CROPS, 0, true);
  const near = nearLayer.mesh;
  const far = farLayer.mesh;
  const crops = cropLayer.mesh;
  // The stalks stand tall enough to cast (webgpu/shadows.ts); the grass only receives.
  crops.userData.casts = true;
  const mesh = new THREE.Group();
  mesh.add(near, far, crops);
  mesh.visible = false;

  // What the GPU's maps hold, for choosing the copies that may show: the
  // arrays above are written over while the next maps are being filled.
  const shown = { center: uniforms.grassTexCenter.value, span: SPAN, tex: TEX, version: 0 };
  const shownHeights = new Float32Array(TEX * TEX);
  const shownDensity = new Float32Array(TEX * TEX);
  const shownCrop = new Float32Array(TEX * TEX);
  const largest = (of: Float32Array, a: Around) => {
    let top = 0;
    for (let j = a.j0; j <= a.j1; j++) for (let i = a.i0; i <= a.i1; i++) top = Math.max(top, of[j * TEX + i]);
    return top;
  };
  // The thickest a layer may grow there: webgpu/cover.ts's own thinning
  // toward the patch's edge, at the blade nearest the middle (its random
  // part, and patchChunks.ts's hundredth, taken in the grass's favour).
  const thinned = (from: number, d: number) => 1 - THREE.MathUtils.smoothstep(d - 0.13, from, 0.5) ** 0.6 * 0.95;
  const PAST = 0.58; // of the patch: everything has shrunk to nothing
  const nearMost = (a: Around, d: number) => (d > PAST ? 0 : largest(shownDensity, a) * thinned(0.06, d) * uniforms.grassNear.value);
  // (Under the near layer the far one leaves a hole.)
  const farMost = (a: Around, d: number, to: number) => (d > PAST || to + 0.02 < (uniforms.grassNear.value * NEAR.patch * 0.25 * 0.7) / FAR.patch ? 0 : largest(shownDensity, a) * thinned(0.14, d));
  const cropMost = (a: Around, d: number) => (d > PAST ? 0 : largest(shownCrop, a));

  // No field in the patch: the stalks' layer isn't drawn at all.
  // The GPU keeps the old maps until the last step sends the new ones whole.
  function* fillSteps(cx: number, cz: number): Generator<unknown, void, undefined> {
    let anyCrop = false;
    for (let j = 0; j < TEX; j++) {
      if (j && j % 6 === 0) yield;
      for (let i = 0; i < TEX; i++) {
        const x = cx + (i / (TEX - 1) - 0.5) * SPAN;
        const z = cz + (j / (TEX - 1) - 0.5) * SPAN;
        const n = j * TEX + i;
        heights[n] = ctx.groundAt(x, z);
        density[n] = ctx.densityAt(x, z);
        const c = ctx.cropAt?.(x, z);
        crop[n * 4] = c?.density ?? 0;
        if (crop[n * 4] > 0) anyCrop = true;
        crop[n * 4 + 1] = c?.height ?? 0;
        if (c) {
          cropColor[n * 4] = Math.min(255, Math.round(c.r * 255));
          cropColor[n * 4 + 1] = Math.min(255, Math.round(c.g * 255));
          cropColor[n * 4 + 2] = Math.min(255, Math.round(c.b * 255));
          cropColor[n * 4 + 3] = 255;
        }
      }
    }
    heightTex.needsUpdate = true;
    densityTex.needsUpdate = true;
    cropTex.needsUpdate = true;
    crops.visible = cropsHere = anyCrop;
    cropColorTex.needsUpdate = true;
    uniforms.grassTexCenter.value.set(cx, cz);
    shownHeights.set(heights);
    shownDensity.set(density);
    for (let n = 0; n < shownCrop.length; n++) shownCrop[n] = crop[n * 4];
    shown.version++;
  }
  let cropsHere = true;
  const refill = createRefill(ctx.work, "grass", fillSteps);
  let nearWas = -1;
  /** The copies that may show from here; a layer with none isn't drawn. */
  const pick = () => {
    // (How much of the near layer is out counts in its bounds: worked out again when it changes.)
    if (nearWas !== uniforms.grassNear.value) {
      nearWas = uniforms.grassNear.value;
      shown.version++;
    }
    const center = uniforms.grassCenter.value;
    const { camera } = ctx;
    if (near.visible) near.visible = (nearLayer.geometry.instanceCount = nearLayer.chunks.pick({ center, maps: shown, heights: shownHeights, camera, most: nearMost })) > 0;
    far.visible = (farLayer.geometry.instanceCount = farLayer.chunks.pick({ center, maps: shown, heights: shownHeights, camera, most: farMost })) > 0;
    crops.visible = cropsHere && (cropLayer.geometry.instanceCount = cropLayer.chunks.pick({ center, maps: shown, heights: shownHeights, camera: ctx.casts ? null : camera, most: cropMost })) > 0;
  };

  return {
    mesh,
    /** The ground's height round the target and where it lies (the weather's splashes stand on it). */
    heights: { tex: uniforms.grassHeight, texCenter: uniforms.grassTexCenter, span: uniforms.grassSpan, fade: uniforms.grassFade },
    /** Each frame: the camera's target and its distance. Returns true when it changed. */
    update(target: THREE.Vector3, distance: number) {
      // From some 250 m down, fully from 120 m.
      const fade = 1 - THREE.MathUtils.smoothstep(distance, 0.012, 0.025);
      mesh.visible = fade > 0.01;
      uniforms.grassFade.value = fade;
      // The thick grass near by only from low down: from some 70 m its 20 m
      // were a green disc on the sparser grass round it.
      uniforms.grassNear.value = 1 - THREE.MathUtils.smoothstep(distance, 0.0028, 0.0065);
      near.visible = uniforms.grassNear.value > 0.01;
      if (!mesh.visible) return false;
      uniforms.grassCenter.value.set(target.x, target.z);
      refill.near(target.x, target.z, PATCH * 0.15);
      // After a cut the maps are another place's: nothing until these are in.
      if (!refill.covers(target.x, target.z, PATCH * 0.35)) mesh.visible = false;
      else pick();
      return false;
    },
    /** The ground changed (relief, finer tiles): stand the blades on it again. */
    reground() {
      refill.again();
    },
    dispose() {
      refill.dispose();
      for (const l of [nearLayer, farLayer, cropLayer]) l.chunks.copies.free();
      for (const m of [near, far, crops]) {
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      }
      heightTex.dispose();
      densityTex.dispose();
      cropTex.dispose();
      cropColorTex.dispose();
    },
  };
}
