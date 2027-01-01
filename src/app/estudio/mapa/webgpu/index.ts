// The map's renderer and its node materials, passes and compute work: the
// map draws only with WebGPU (owner, 2026-12-11; where the browser has none,
// BibleMap.tsx shows a message instead). Loaded by scene.ts while the
// terrain downloads, once the browser is known to have WebGPU.
//
// A stock material is converted by the renderer, but an onBeforeCompile
// patch is silently left out, so the map's materials are written in TSL
// (materials.ts and the files beside it).
import * as THREE from "three/webgpu";
import { viewportSharedTexture } from "three/tsl";
import { Line2 } from "three/examples/jsm/lines/webgpu/Line2.js";
import type { LineSegmentsGeometry } from "three/examples/jsm/lines/LineSegmentsGeometry.js";
import { letGo } from "./letGo";
import { releaseLoader } from "../gltf";
import type { SceneLifetime } from "../sceneLifetime";
export { createGpuModels } from "./models";
export { createGpuCrowds } from "./crowd";
export { masonryNodeMaterial, pointSprites, rockNodeMaterial, wallNodeMaterial } from "./materials";
export { groundNodeMaterial, hillsWest, hillsNorth, scrubRound, oasisMiddle, graniteMiddle, prepareGround, roadMaskNodeMaterial, townZones, gridZones, townLand, TOWN_ZONES, groundView, soilTune, type HoleMask } from "./ground";
export { reliefOff, reliefGain } from "./common";
export { skyDomeMaterial } from "./sky";
export { coverNodeMaterial, floraNodeMaterial, grassNodeMaterial } from "./cover";
export { birdsNodeMaterial, cloudLayerNodeMaterial, cloudsNodeMaterial } from "./clouds";
export { vfxNodeMaterial } from "./vfx";
export { labelNodeMaterial } from "./labels";
export { blockNodeMaterial } from "./blocks";
export { createShadows, shadowQuality, type Shadows } from "./shadows";
export { castSunShade, setSunCasters, stretchSunCasters } from "./sunShade";
export { createPost, MIN_RENDER_SCALE, type Post } from "./post";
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
export const routeLine = (geometry: LineSegmentsGeometry, look: { color: string; linewidth: number; transparent: boolean; opacity: number; fog: boolean }) => {
  const material = new RouteLineMaterial(look);
  const line = new Line2(geometry as unknown as ConstructorParameters<typeof Line2>[0], material);
  // three takes the pass's own height for the canvas's: drawn into a smaller
  // target (post.ts: a third of the pixels on a phone), a line of 2 came out
  // some 6 wide. As thick as asked, whatever the pass's size.
  const own = line.onBeforeRender as unknown as (renderer: THREE.WebGPURenderer) => void;
  const size = new THREE.Vector2();
  line.onBeforeRender = (...a) => {
    const renderer = a[0] as unknown as THREE.WebGPURenderer;
    own.call(line, renderer);
    const target = renderer.getRenderTarget();
    material.linewidth = look.linewidth * (target ? target.height / renderer.getDrawingBufferSize(size).y : 1);
  };
  return line as unknown as import("three").Mesh<LineSegmentsGeometry, import("three").Material>;
};
export { createGpuWater } from "./water";
export { floodParts } from "./flood";
export { wakeMaterial } from "./wakes";
export { brookMaterials } from "./brook";
export { leafMaterial } from "./leaf";
export { asyncDraws } from "./asyncPipelines";
export { createPickGlow } from "./pickGlow";

/**
 * A WebGPURenderer on the WebGPU backend (three would silently fall back to
 * WebGL 2 otherwise: then this refuses, and the map shows its message).
 * `timing`: GPU timestamps, for the picture's scale (pictureScale.ts) and the profiler.
 */
export async function createRenderer(lifetime: SceneLifetime, timing: boolean, requested?: GPUAdapter) {
  if (!("gpu" in navigator)) return null;
  // The ground samples 14 textures; the shadows' three cascades make 17,
  // past WebGPU's default of 16 a stage, and its pipeline would fail (it
  // then drew without its shadows). Most GPUs allow far more (Apple: 48):
  // ask for what the adapter has, up to 32.
  const adapter = requested ?? await navigator.gpu.requestAdapter().catch(() => null);
  if (!adapter || lifetime.disposed) return null;
  const textures = Math.min(32, adapter.limits.maxSampledTexturesPerShaderStage ?? 16);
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
  // The map and model viewer share the same teardown, including a device
  // delivered after navigation or the startup timeout.
  lifetime.onStop(() => stopCompiles(renderer));
  lifetime.onRelease(
    () => releaseLoader(renderer),
    () => endRenderer(renderer),
    () => renderer.domElement.remove(),
  );
  if (lifetime.disposed) return null;
  releaseWithGeometry(renderer);
  keepPipelines(renderer);
  shareShaders(renderer);
  freshFramebufferCopy();
  return renderer;
}

/**
 * The picture of the frame so far that the water bends (viewportSharedTexture)
 * is one texture for the whole page in three, and outlives the renderer. Its
 * GPU format is that of the target set when it is made, and it is made again
 * only when its size changes. The map opened a second time found it already
 * at the right size: made then for the canvas, it was never made again for
 * the scene pass, and every frame's copy failed («copyFramebufferToTexture:
 * Source and destination formats do not match»). So each renderer starts
 * with one that has no size yet, as the first did.
 */
function freshFramebufferCopy() {
  const shared = (viewportSharedTexture() as unknown as { getTextureForReference(): THREE.FramebufferTexture }).getTextureForReference();
  shared.dispose();
  const image = shared.image as { width: number; height: number };
  image.width = image.height = 0;
}

/**
 * Ends the compiles (compileAsync) still running when the map is left: three
 * can't stop one, and it went on making pipelines for targets already
 * disposed («Async render pipeline creation failed ... depthStencil»). Its
 * next step throws instead; post.warm takes that quietly.
 */
function stopCompiles(renderer: THREE.WebGPURenderer) {
  const r = renderer as unknown as { _objects?: { get: unknown }; _pipelines?: { getForRender: unknown } };
  const stop = () => {
    throw new Error("The map was closed while it compiled");
  };
  if (r._objects) r._objects.get = stop;
  if (r._pipelines) r._pipelines.getForRender = stop;
}

/**
 * The map is left: its renderer goes, and its device with all its memory now.
 * three destroys the device last, after waiting for its timestamps to come
 * back (?depurar), and a page put away for the Back button never gets there.
 */
function endRenderer(renderer: THREE.WebGPURenderer) {
  const device = (renderer.backend as unknown as { device?: GPUDevice | null }).device;
  // A cached page can keep the canvas after the device goes. Release its
  // presentation textures too, but only if this device still owns it.
  // renderer.getContext() would configure even a canvas never drawn to.
  const context = renderer.domElement.getContext("webgpu") as GPUCanvasContext | null;
  if (device && context?.getConfiguration?.()?.device === device) context.unconfigure();
  void renderer.dispose();
  device?.destroy();
  // post.ts puts its own in the device's place: it leads to the scene, and the
  // device is still held by three's wait for its loss in a page put away.
  if (device) delete (device as Partial<GPUDevice>).createRenderPipelineAsync;
  letGo(renderer);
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
 * cached, keepPipelines), as three did before.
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

/**
 * three frees a pipeline, and its shader programs, as soon as nothing draws
 * with it. The map often throws a geometry away just before it draws the
 * next one with the same material: the roads' near mask while zooming (it
 * is redrawn at every ×1.5 of the distance), a town's swap, a line. So each
 * time, the shader was compiled again inside a frame, which on an iPad's
 * Safari is a pause of tens to hundreds of milliseconds: 27 of them in one
 * zoom from 20 km to the street (package 6, plans/performance-assessment.md).
 * Here a pipeline or program with no users is kept, ready for the next
 * user. Only past RETIRED_CAP of them are the oldest still unused let go,
 * so shaders made once and never again don't pile up for good.
 */
const RETIRED_CAP = 400;
function keepPipelines(renderer: THREE.WebGPURenderer) {
  type Program = { usedTimes: number };
  type Pipeline = { usedTimes: number; cacheKey: string };
  type Pipelines = { _releasePipeline(p: Pipeline): void; _releaseProgram(p: Program): void; caches: Map<string, Pipeline> };
  const pipelines = (renderer as unknown as { _pipelines?: Pipelines })._pipelines;
  if (!pipelines?._releasePipeline || !pipelines._releaseProgram) return;
  const releasePipeline = pipelines._releasePipeline.bind(pipelines);
  const releaseProgram = pipelines._releaseProgram.bind(pipelines);
  // In the order they were last let go; one used again is skipped when its turn comes.
  const retired = new Map<Pipeline | Program, "pipeline" | "program">();
  pipelines._releasePipeline = (p) => {
    retired.delete(p);
    retired.set(p, "pipeline");
    trim();
  };
  pipelines._releaseProgram = (p) => {
    retired.delete(p);
    retired.set(p, "program");
    trim();
  };
  const trim = () => {
    if (retired.size <= RETIRED_CAP) return;
    for (const [p, kind] of retired) {
      if (retired.size <= RETIRED_CAP * 0.75) break;
      retired.delete(p);
      if (p.usedTimes > 0) continue;
      // A pipeline still cached under its key is the one let go; a program
      // goes only once no kept pipeline holds it (they go first, in order).
      if (kind === "pipeline") {
        if (pipelines.caches.get((p as Pipeline).cacheKey) === p) releasePipeline(p as Pipeline);
      } else releaseProgram(p);
    }
  };
}

/**
 * three r187 builds a material's shader (TSL to WGSL, on the CPU) once per
 * cache key, but a plain Mesh with `count > 1` puts its own id in the key
 * (RenderObject.getMaterialCacheKey). The models' draws are such meshes
 * (webgpu/models.ts: drawn indirect, `count` the capacity), so the 35
 * draws of one shared material built 35 identical shaders, each 30-75 ms on
 * the phone proxy, back to back in the frame where they first showed: frames
 * of 2-4 s after loading (owner, 2026-12-18: the iPhone "keeps frozen").
 * Their per-draw values are object uniforms (`onObjectUpdate`), so one
 * shader serves them all: for a mesh marked `userData.sharedShader`, the
 * key is three's own with the count taken as 1, which leaves the id out.
 */
function shareShaders(renderer: THREE.WebGPURenderer) {
  type RO = { object: THREE.Mesh; initialCacheKey: number; getCacheKey(): number };
  type Nodes = { getForRenderCacheKey(ro: RO): number };
  const nodes = (renderer as unknown as { _nodes?: Nodes })._nodes;
  if (!nodes?.getForRenderCacheKey) return;
  const base = nodes.getForRenderCacheKey.bind(nodes);
  const keys = new WeakMap<RO, number>();
  nodes.getForRenderCacheKey = (ro) => {
    const o = ro.object;
    if (!o.userData?.sharedShader || o.count <= 1) return base(ro);
    let key = keys.get(ro);
    if (key === undefined) {
      const count = o.count;
      o.count = 1;
      try {
        key = ro.getCacheKey();
      } finally {
        o.count = count;
      }
      keys.set(ro, key);
    }
    return key;
  };
}

/** The sky's reflection probe on this renderer. */
export const pmremFor = (renderer: THREE.WebGPURenderer) => new THREE.PMREMGenerator(renderer);

/** The sky's cube map (sky.ts skyEnvironment) on this renderer. */
export const skyCubeTarget = (size: number) =>
  new THREE.CubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });

export type Gpu = typeof import("./index");
export { createWeatherView, weatherFogNode } from "./weather";
