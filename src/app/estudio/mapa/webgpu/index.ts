// The WebGPU path of the map (graphics.ts: ?webgpu or the Gráficos panel):
// loaded only when chosen and the browser has WebGPU, so the WebGL path
// never downloads three/webgpu.
//
// Each module that draws with a GLSL patch on WebGL has its node material
// here (materials.ts and the files beside it), picked by scene.ts when `gpu`
// is set. Nothing is hidden on this path: a stock material is converted by
// the renderer, but an onBeforeCompile patch is silently left out, so new
// materials are written in TSL.
import * as THREE from "three/webgpu";
import { Line2 } from "three/examples/jsm/lines/webgpu/Line2.js";
import type { LineGeometry } from "three/examples/jsm/lines/LineGeometry.js";
export { createGpuModels } from "./models";
export { masonryNodeMaterial, pointSprites, streetNodeMaterial, wallNodeMaterial } from "./materials";
export { groundNodeMaterial, type HoleMask } from "./ground";
export { skyDomeMaterial } from "./sky";
export { coverNodeMaterial, floraNodeMaterial, grassNodeMaterial } from "./cover";
export { birdsNodeMaterial, cloudLayerNodeMaterial, cloudsNodeMaterial } from "./clouds";
export { vfxNodeMaterial } from "./vfx";
export { labelNodeMaterial } from "./labels";
export { blockNodeMaterial } from "./blocks";
export { createShadows, shadowQuality, type Shadows } from "./shadows";
export { createPost, type Post } from "./post";

/** A journey's arc as a wide line (scene.ts setRoutes): Line2 with its node material. */
export const routeLine = (geometry: LineGeometry, look: { color: string; linewidth: number; transparent: boolean; opacity: number; fog: boolean }) =>
  new Line2(geometry as unknown as ConstructorParameters<typeof Line2>[0], new THREE.Line2NodeMaterial(look)) as unknown as import("three").Object3D;
export { createGpuWater } from "./water";

/**
 * A WebGPURenderer on the WebGPU backend (three would silently fall back to
 * WebGL 2 otherwise: then this path refuses, and the map uses WebGL).
 * `timing`: GPU timestamps for the profiler (?depurar).
 */
export async function createRenderer(timing: boolean) {
  if (!("gpu" in navigator)) return null;
  // The ground samples 14 textures; the shadows' three cascades make 17,
  // past WebGPU's default of 16 a stage, and its pipeline would fail (it
  // then drew without its shadows). Most GPUs allow far more (Apple: 48):
  // ask for what the adapter has, up to 32.
  const adapter = await navigator.gpu.requestAdapter().catch(() => null);
  const textures = Math.min(32, adapter?.limits.maxSampledTexturesPerShaderStage ?? 16);
  const renderer = new THREE.WebGPURenderer({ antialias: true, reversedDepthBuffer: true, trackTimestamp: timing, requiredLimits: { maxSampledTexturesPerShaderStage: textures } } as ConstructorParameters<typeof THREE.WebGPURenderer>[0]);
  try {
    await renderer.init();
  } catch {
    renderer.dispose();
    return null;
  }
  const backend = renderer.backend as unknown as { isWebGPUBackend?: boolean };
  if (!backend.isWebGPUBackend) {
    renderer.dispose();
    return null;
  }
  return renderer;
}

/** The sky's reflection probe on this renderer. */
export const pmremFor = (renderer: THREE.WebGPURenderer) => new THREE.PMREMGenerator(renderer);

/** The sky's cube map (sky.ts skyEnvironment) on this renderer. */
export const skyCubeTarget = (size: number) =>
  new THREE.CubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });

export type Gpu = typeof import("./index");
export { createWeatherView, weatherFogNode } from "./weather";
