// The map's renderer and its node materials, passes and compute work: the
// map draws only with WebGPU (owner, 2026-12-11; where the browser has none,
// BibleMap.tsx shows a message instead). Loaded by scene.ts while the
// terrain downloads, once the browser is known to have WebGPU.
//
// A stock material is converted by the renderer, but an onBeforeCompile
// patch is silently left out, so the map's materials are written in TSL
// (materials.ts and the files beside it).
import * as THREE from "three/webgpu";
import { Line2 } from "three/examples/jsm/lines/webgpu/Line2.js";
import type { LineGeometry } from "three/examples/jsm/lines/LineGeometry.js";
export { createGpuModels } from "./models";
export { createGpuCrowds } from "./crowd";
export { masonryNodeMaterial, pointSprites, wallNodeMaterial } from "./materials";
export { groundNodeMaterial, roadMaskNodeMaterial, townZones, TOWN_ZONES, groundView, soilTune, type HoleMask } from "./ground";
export { reliefOff, reliefGain } from "./common";
export { skyDomeMaterial } from "./sky";
export { coverNodeMaterial, floraNodeMaterial, grassNodeMaterial } from "./cover";
export { birdsNodeMaterial, cloudLayerNodeMaterial, cloudsNodeMaterial } from "./clouds";
export { vfxNodeMaterial } from "./vfx";
export { labelNodeMaterial } from "./labels";
export { blockNodeMaterial } from "./blocks";
export { createShadows, shadowQuality, type Shadows } from "./shadows";
export { createPost, type Post } from "./post";
export { createGi, GI_BUILT, PROBES_BUILT, type Gi } from "./gi"; // row 48
export { createReflections, mirrorWaterMaterial, REFLECT_BUILT, type Reflections } from "./reflections"; // row 48

/**
 * A journey's line, see-through by blending. three's own see-through wide
 * line mixes itself with a copy of the frame drawn so far, with mips
 * (viewportOpaqueMipTexture): a full-screen copy and mip chain every frame,
 * ~47 MB at 2×, for a few thin lines. Here the line's colour and alpha go
 * out as they are and the GPU blends them; it is still drawn with the
 * see-through things (after the ground, farthest first).
 */
class RouteLineMaterial extends THREE.Line2NodeMaterial {
  constructor(look: ConstructorParameters<typeof THREE.Line2NodeMaterial>[0]) {
    super(look);
    this.blending = THREE.NormalBlending;
  }
  setupDiffuseColor(builder: Parameters<THREE.Line2NodeMaterial["setupDiffuseColor"]>[0]) {
    // Not see-through for this step only: three's mix with the frame's copy is skipped.
    const see = this.transparent;
    this.transparent = false;
    try {
      super.setupDiffuseColor(builder);
    } finally {
      this.transparent = see;
    }
  }
}

/** A journey's arc as a wide line (scene.ts setRoutes): Line2 with its node material. */
export const routeLine = (geometry: LineGeometry, look: { color: string; linewidth: number; transparent: boolean; opacity: number; fog: boolean }) =>
  new Line2(geometry as unknown as ConstructorParameters<typeof Line2>[0], new RouteLineMaterial(look)) as unknown as import("three").Object3D;
export { createGpuWater } from "./water";

/**
 * A WebGPURenderer on the WebGPU backend (three would silently fall back to
 * WebGL 2 otherwise: then this refuses, and the map shows its message).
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
  releaseWithGeometry(renderer);
  return renderer;
}

/**
 * three r187 frees a geometry's GPU buffers on `geometry.dispose()`, but the
 * render object of each mesh that drew it (its pipeline, bindings, and the
 * geometry with all its arrays) stays in the renderer until the mesh or the
 * material is disposed. The map rebuilds the towns' streets, monuments and
 * walls and the road strips on every year change, on materials that live as
 * long as the map, so each change kept the old meshes' arrays: the JS heap,
 * after a forced collection, grew 40-90 MB every round of five years
 * (bench:mapa's year switch) while the GPU memory stayed flat. Here a geometry's dispose also lets go of the render
 * objects drawing it; a mesh drawn again gets a new one (its pipeline is
 * cached), as three did before.
 */
function releaseWithGeometry(renderer: THREE.WebGPURenderer) {
  type RO = { geometry: THREE.EventDispatcher<{ dispose: object }>; onGeometryDispose: () => void; dispose: () => void };
  const objects = (renderer as unknown as { _objects?: { createRenderObject: (...a: unknown[]) => RO } })._objects;
  if (!objects?.createRenderObject) return;
  const create = objects.createRenderObject;
  objects.createRenderObject = function (...a: unknown[]) {
    const ro = create.apply(this, a);
    const own = ro.onGeometryDispose;
    ro.geometry.removeEventListener("dispose", own);
    // setGeometry moves this same function to a new geometry.
    ro.onGeometryDispose = () => {
      own();
      ro.dispose();
    };
    ro.geometry.addEventListener("dispose", ro.onGeometryDispose);
    return ro;
  };
}

/** The sky's reflection probe on this renderer. */
export const pmremFor = (renderer: THREE.WebGPURenderer) => new THREE.PMREMGenerator(renderer);

/** The sky's cube map (sky.ts skyEnvironment) on this renderer. */
export const skyCubeTarget = (size: number) =>
  new THREE.CubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });

export type Gpu = typeof import("./index");
export { createWeatherView, weatherFogNode } from "./weather";
