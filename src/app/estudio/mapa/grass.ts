// Grass up close, the way terrain engines draw it: tens of thousands of
// blades, one instanced mesh, in a patch that follows the camera. A small
// map of the ground's height and of where grass grows (green land, not in
// the towns, not in water) is filled on the CPU only when the camera has
// moved on; the GPU stands each blade on it, sways it in the wind, and
// shrinks it toward the patch's edge so the patch never shows. Lit by the
// sky's lights, so it follows the hour of the day.
import * as THREE from "three";
import { METER } from "./models";
import { lifeTime } from "./life";

export type GrassContext = {
  groundAt: (x: number, z: number) => number;
  /** How much grass grows at a world spot, 0 to 1. */
  densityAt: (x: number, z: number) => number;
  /** On the WebGPU path: the blades' node material (webgpu/cover.ts). */
  gpu?: typeof import("./webgpu/cover").grassNodeMaterial;
};

// Two layers: full tufts close by, and beyond them a sparse layer of plain
// blades (a sixth of the triangles), so the grass reaches far without the
// GPU drawing a million blades nobody can tell apart.
const NEAR = { side: 200, patch: 40 * METER, seg: 3 };
const FAR = { side: 170, patch: 120 * METER, seg: 1 };
const PATCH = FAR.patch; // the widest layer
const TEX = 72; // samples of the height and density maps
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

export function createGrass(ctx: GrassContext) {
  const heights = new Float32Array(TEX * TEX);
  const density = new Float32Array(TEX * TEX);
  const heightTex = new THREE.DataTexture(heights, TEX, TEX, THREE.RedFormat, THREE.FloatType);
  const densityTex = new THREE.DataTexture(density, TEX, TEX, THREE.RedFormat, THREE.FloatType);
  for (const t of [heightTex, densityTex]) {
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearFilter;
  }
  const uniforms = {
    grassCenter: { value: new THREE.Vector2() },
    grassTexCenter: { value: new THREE.Vector2() },
    grassSpan: { value: SPAN },
    grassHeight: { value: heightTex },
    grassDensity: { value: densityTex },
    grassFade: { value: 1 },
    lifeTime,
  };
  const makeLayer = (layer: { side: number; patch: number; seg: number }, hole: number) => {
  const geometry = tufts(layer.side, layer.patch, layer.seg);
  const own = { grassPatch: { value: layer.patch }, grassHole: { value: hole }, grassEdge: { value: hole > 0 ? 0.12 : 0.3 } };
  if (ctx.gpu) {
    const mesh = new THREE.Mesh(geometry, ctx.gpu(uniforms, layer.patch, hole, own.grassEdge.value) as unknown as THREE.Material);
    mesh.frustumCulled = false;
    return mesh;
  }
  const material = new THREE.MeshLambertMaterial({ vertexColors: false, side: THREE.DoubleSide });
  material.customProgramCacheKey = () => `grass-${layer.seg}`;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, own);
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
attribute vec2 aOffset;
attribute vec4 aRand;
uniform vec2 grassCenter;
uniform vec2 grassTexCenter;
uniform float grassPatch;
uniform float grassHole;
uniform float grassEdge;
uniform float grassSpan;
uniform sampler2D grassHeight;
uniform sampler2D grassDensity;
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
        float grow = step(aRand.x, dens) * edge * grassFade;
        float h = (0.25 + 0.45 * aRand.y * aRand.y) * ${METER.toFixed(6)} * grow;
        float w = (0.35 + 0.3 * aRand.w) * ${METER.toFixed(6)} * grow;
        float ground = texture2D(grassHeight, uvG).r;
        float c = cos(aRand.z), s = sin(aRand.z);
        vec3 transformed = vec3((position.x * c - position.z * s) * w, position.y * h, (position.x * s + position.z * c) * w);
        // The wind: gusts rolling across, and each blade's own flutter.
        float gust = sin(world.x * 2200.0 + lifeTime * 1.6) * 0.5 + sin(world.y * 1700.0 + lifeTime * 1.1) * 0.5;
        float bend = (0.25 + 0.35 * gust + 0.15 * sin(lifeTime * 4.0 + aRand.z * 7.0)) * position.y * position.y;
        transformed.x += bend * h * 0.6;
        transformed.z += bend * h * 0.25;
        transformed += vec3(world.x, ground, world.y);
        vTip = position.y;
        // Greener and drier blades, mixed.
        vGrassColor = mix(vec3(0.16, 0.2, 0.05), vec3(0.42, 0.36, 0.13), aRand.w * 0.8 + aRand.y * 0.2);
        `
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vTip;\nvarying vec3 vGrassColor;")
      .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb = vGrassColor * (0.45 + 0.75 * vTip);");
  };
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  return mesh;
  };
  const near = makeLayer(NEAR, 0);
  // The near layer thins from 12 m to 20 m out; the far one takes over from about 15 m.
  const far = makeLayer(FAR, NEAR.patch * 0.45);
  const mesh = new THREE.Group();
  mesh.add(near, far);
  mesh.visible = false;

  let filled: { x: number; z: number } | null = null;
  const fill = (cx: number, cz: number) => {
    for (let j = 0; j < TEX; j++)
      for (let i = 0; i < TEX; i++) {
        const x = cx + (i / (TEX - 1) - 0.5) * SPAN;
        const z = cz + (j / (TEX - 1) - 0.5) * SPAN;
        heights[j * TEX + i] = ctx.groundAt(x, z);
        density[j * TEX + i] = ctx.densityAt(x, z);
      }
    heightTex.needsUpdate = true;
    densityTex.needsUpdate = true;
    uniforms.grassTexCenter.value.set(cx, cz);
    filled = { x: cx, z: cz };
  };

  return {
    mesh,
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
      for (const m of [near, far]) {
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      }
      heightTex.dispose();
      densityTex.dispose();
    },
  };
}
