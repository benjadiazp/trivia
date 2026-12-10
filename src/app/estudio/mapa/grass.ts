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
import { weatherUniforms } from "./weather";
import { BUDGET } from "./memory";

export type GrassContext = {
  groundAt: (x: number, z: number) => number;
  /** How much grass grows at a world spot, 0 to 1. */
  densityAt: (x: number, z: number) => number;
  /** The crop at a world spot: how thickly (0-1), how tall (metres), its colour (linear). */
  cropAt?: (x: number, z: number) => { density: number; height: number; r: number; g: number; b: number };
  /** On the WebGPU path: the blades' node material (webgpu/cover.ts). */
  gpu?: typeof import("./webgpu/cover").grassNodeMaterial;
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

/** One layer of tufts: `SIDE`² of them over a `PATCH`-wide square, blades of `SEG` segments. */
function tufts(SIDE: number, PATCH: number, SEG: number) {
  // One tuft: three tapered blades fanned out, 3 segments each, 1 tall
  // and about 1 wide, bent in the shader.
  const blade = new THREE.BufferGeometry();
  const pos: number[] = [];
  const idx: number[] = [];
  for (let b = 0; b < 3; b++) {
    const a = (b / 3) * Math.PI + 0.3;
    const lean = (b - 1) * 0.25;
    const base = pos.length / 3;
    for (let i = 0; i <= SEG; i++) {
      const v = i / SEG;
      const w = 0.16 * (1 - v * 0.9);
      const cx = lean * v * v + (b - 1) * 0.12;
      for (const side of [-1, 1]) pos.push(cx + Math.cos(a) * w * side, v * (0.8 + 0.2 * b / 2), Math.sin(a) * w * side);
      if (i < SEG) {
        const k = base + i * 2;
        idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      }
    }
  }
  blade.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  blade.setAttribute("normal", new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  blade.setIndex(idx);
  const geometry = new THREE.InstancedBufferGeometry().copy(blade as unknown as THREE.InstancedBufferGeometry);
  geometry.instanceCount = SIDE * SIDE;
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
  geometry.setAttribute("aOffset", new THREE.InstancedBufferAttribute(offsets, 2));
  geometry.setAttribute("aRand", new THREE.InstancedBufferAttribute(rands, 4));

  return geometry;
}

/** Tufts of crop stalks: four thin stems, each with its ear at the top (0.7-1 of its height). */
function cropTufts(SIDE: number, PATCH: number, SEG: number) {
  const pos: number[] = [];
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
      for (const side of [-1, 1]) pos.push(ox + lean + Math.cos(a) * w * side, v, oz + Math.sin(a) * w * side);
      if (i < SEG) {
        const k = base + i * 2;
        idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      }
    }
  }
  const stalk = new THREE.BufferGeometry();
  stalk.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  stalk.setAttribute("normal", new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  stalk.setIndex(idx);
  const geometry = tufts(SIDE, PATCH, 1);
  geometry.setIndex(stalk.getIndex());
  geometry.setAttribute("position", stalk.getAttribute("position"));
  geometry.setAttribute("normal", stalk.getAttribute("normal"));
  return geometry;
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
    lifeTime,
  };
  const makeLayer = (layer: { side: number; patch: number; seg: number }, hole: number, crops = false) => {
  const geometry = crops ? cropTufts(layer.side, layer.patch, layer.seg) : tufts(layer.side, layer.patch, layer.seg);
  const own = { grassPatch: { value: layer.patch }, grassHole: { value: hole }, grassEdge: { value: crops ? 0.2 : hole > 0 ? 0.12 : 0.3 } };
  if (ctx.gpu) {
    const mesh = new THREE.Mesh(geometry, ctx.gpu(uniforms, layer.patch, hole, own.grassEdge.value, crops) as unknown as THREE.Material);
    mesh.frustumCulled = false;
    return mesh;
  }
  const material = new THREE.MeshLambertMaterial({ vertexColors: false, side: THREE.DoubleSide });
  material.customProgramCacheKey = () => `grass-${layer.seg}-${crops}`;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, own, { wWind: weatherUniforms.wWind });
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
attribute vec2 aOffset;
attribute vec4 aRand;
uniform vec2 grassCenter;
uniform vec2 grassTexCenter;
uniform vec2 wWind;
uniform float grassPatch;
uniform float grassHole;
uniform float grassEdge;
uniform float grassSpan;
uniform sampler2D grassHeight;
uniform sampler2D grassDensity;
uniform sampler2D grassCrop;
uniform sampler2D grassCropColor;
uniform float grassFade;
uniform float lifeTime;
varying float vTip;
varying vec3 vGrassColor;`
      )
      .replace(
        "#include <begin_vertex>",
        `
        // Each blade keeps its spot on the ground: the patch wraps around the
        // camera's target, so blades only come and go at its edge.
        vec2 world = aOffset + grassPatch * floor((grassCenter - aOffset) / grassPatch + 0.5);
        vec2 rel = (world - grassCenter) / grassPatch;
        vec2 uvG = (world - grassTexCenter) / grassSpan + 0.5;
        float dens = texture2D(grassDensity, uvG).r;
        // Shrink toward the patch's edge, so it never shows.
        float edge = 1.0 - smoothstep(grassEdge, 0.5, length(rel) + (aRand.y - 0.5) * 0.12);
        // The far layer leaves out what the near one covers, blending across.
        float fromEye = length(world - grassCenter);
        edge *= grassHole > 0.0 ? smoothstep(grassHole * 0.8, grassHole, fromEye + (aRand.x - 0.5) * grassHole * 0.2) : 1.0;
        ${
          crops
            ? `// The crop here: how thickly, how tall (metres), its colour.
        vec4 cropHere = texture2D(grassCrop, uvG);
        float grow = step(aRand.x, cropHere.r) * edge * grassFade;
        float h = cropHere.g * (0.8 + 0.35 * aRand.y) * ${METER.toFixed(6)} * grow;
        float w = (0.8 + 0.4 * aRand.w) * ${METER.toFixed(6)} * grow;`
            : `float grow = step(aRand.x, dens) * edge * grassFade;
        float h = (0.25 + 0.45 * aRand.y * aRand.y) * ${METER.toFixed(6)} * grow;
        float w = (0.35 + 0.3 * aRand.w) * ${METER.toFixed(6)} * grow;`
        }
        float ground = texture2D(grassHeight, uvG).r;
        float c = cos(aRand.z), s = sin(aRand.z);
        vec3 transformed = vec3((position.x * c - position.z * s) * w, position.y * h, (position.x * s + position.z * c) * w);
        // The wind: gusts rolling across, and each blade's own flutter.
        float gust = sin(world.x * 2200.0 + lifeTime * 1.6) * 0.5 + sin(world.y * 1700.0 + lifeTime * 1.1) * 0.5;
        // Stronger and faster with the weather's wind (weather.ts), bent the way it blows.
        float windS = length(wWind);
        vec2 lean = normalize(wWind + vec2(1.0, 0.4) * 0.6);
        float bend = (0.25 + 0.35 * gust + 0.15 * sin(lifeTime * (4.0 + 0.4 * windS) + aRand.z * 7.0)) * (0.55 + 0.09 * windS) * position.y * position.y;
        transformed.x += bend * h * 0.65 * lean.x;
        transformed.z += bend * h * 0.65 * lean.y;
        transformed += vec3(world.x, ground, world.y);
        vTip = position.y;
        ${
          crops
            ? `// Stems greener below, the ears the crop's colour.
        vGrassColor = texture2D(grassCropColor, uvG).rgb * (0.85 + 0.3 * aRand.w);`
            : `// Greener and drier blades, mixed.
        vGrassColor = mix(vec3(0.16, 0.2, 0.05), vec3(0.42, 0.36, 0.13), aRand.w * 0.8 + aRand.y * 0.2);`
        }
        `
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vTip;\nvarying vec3 vGrassColor;")
      .replace(
        "#include <color_fragment>",
        crops
          ? "#include <color_fragment>\ndiffuseColor.rgb = mix(vGrassColor * vec3(0.55, 0.75, 0.45), vGrassColor, smoothstep(0.45, 0.8, vTip)) * (0.5 + 0.6 * vTip);"
          : "#include <color_fragment>\ndiffuseColor.rgb = vGrassColor * (0.45 + 0.75 * vTip);"
      );
  };
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  return mesh;
  };
  const near = makeLayer(NEAR, 0);
  // The near layer thins from 12 m to 20 m out; the far one takes over from about 15 m.
  const far = makeLayer(FAR, NEAR.patch * 0.45);
  const crops = makeLayer(CROPS, 0, true);
  // The stalks stand tall enough to cast (webgpu/shadows.ts); the grass only receives.
  crops.userData.casts = true;
  const mesh = new THREE.Group();
  mesh.add(near, far, crops);
  mesh.visible = false;

  let filled: { x: number; z: number } | null = null;
  // No field in the patch: the stalks' layer isn't drawn at all.
  let anyCrop = false;
  const fill = (cx: number, cz: number) => {
    anyCrop = false;
    for (let j = 0; j < TEX; j++)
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
    heightTex.needsUpdate = true;
    densityTex.needsUpdate = true;
    cropTex.needsUpdate = true;
    crops.visible = anyCrop;
    cropColorTex.needsUpdate = true;
    uniforms.grassTexCenter.value.set(cx, cz);
    filled = { x: cx, z: cz };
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
      if (!mesh.visible) return false;
      uniforms.grassCenter.value.set(target.x, target.z);
      if (filled && Math.hypot(target.x - filled.x, target.z - filled.z) < PATCH * 0.15) return false;
      fill(target.x, target.z);
      return true;
    },
    /** The ground changed (relief, finer tiles): stand the blades on it again. */
    reground() {
      if (filled) fill(filled.x, filled.z);
    },
    dispose() {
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
