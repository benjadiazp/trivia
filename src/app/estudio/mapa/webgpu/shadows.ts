// Real-time shadows: cascaded shadow maps from
// the key light (sky.ts `keyLight`: the sun, or the moon at night, a story's
// held sun included), with three's CSMShadowNode.
//
// The map's units are 10 km, so everything three assumes in metres is set
// here: the cascades are sized by how high the camera is (from a street to a
// few km), the light's margin reaches the hills between a cascade and the
// sun (so they shade the valleys at a low sun), the biases are a few
// centimetres. Cascade sizes change only in steps of a quarter octave, and
// three snaps each cascade to its texels, so shadows don't shimmer while the
// camera moves. The far cascades are drawn again every other frame, by
// turns.
//
// `?sombras=0|1|2`: off (the phones' default); three 1024 maps (the default,
// graphics.ts); three 2048 maps.
// With them comes screen-space AO near the ground (ao.ts). Off, the map
// keeps the baked occlusion and the contact shadows.
//
// They were drawn but never seen until 2026-12-10: the ground's material
// reads 14 textures, the three cascades made 17, past WebGPU's default
// limit of 16 a stage, so its render pipeline failed to build (a WebGPU
// validation error in the console) and no ground with the lookup was ever
// drawn. index.ts
// now asks the device for the adapter's limit; without 17 there are no
// shadows. See plans/estudio.md, "Bakes, shadows and AO".
import * as THREE from "three/webgpu";
import { CSMShadowNode } from "three/examples/jsm/csm/CSMShadowNode.js";
import { Fn, float, interleavedGradientNoise, ivec2, normalWorld, reference, renderGroup, screenCoordinate, step as stepNode, textureLoad, uniform, vec2, vec4 } from "three/tsl";
import { METER } from "../units";
import { BUDGET } from "../memory";

// Typed loosely: TSL's node types don't follow chained calls well.
type N = any;

export type ShadowQuality = 0 | 1 | 2;

/**
 * Where the ground measures itself from to look its shade up: the camera,
 * this frame. A place in the world keeps ~8 cm in 32 bits 700 km from the
 * map's middle (Roma, Éfeso, Babilonia), and near the viewer, where a pixel
 * is a millimetre or two, the shade was looked up by turns on either side of
 * its edge: hard specks of light in it, and of dark in the sun beside it.
 * A material that gives `userData.shadowFrom` (its point from here) has its
 * matrix worked out from here too, on the processor, in 64 bits.
 */
export const shadowOrigin = uniform(new THREE.Vector3()).setGroup(renderGroup);

/** The quality asked for in the address (?sombras=0|1|2), off by default (see the budget in plans/estudio.md). */
export const shadowQuality = (params: URLSearchParams): ShadowQuality => {
  const v = Number(params.get("sombras") ?? 0);
  return v <= 0 ? 0 : v === 1 ? 1 : 2;
};

const CASCADES = 3;
/**
 * The layer of cascade 0's casters, one more for each farther cascade: the
 * models draw into each map only the copies that fall in it, by draws of
 * its own (webgpu/models.ts addCasters).
 */
export const CAST_LAYER = 6;
/** Where each cascade's map lies: its middle and half its side (world units), the light's right and up, its texels a side. */
export type CastBoxes = { at: THREE.Vector4[]; right: THREE.Vector3; up: THREE.Vector3; size: number[] };
// Past this distance from the camera to the ground it looks at (world units),
// shadows are too small to see: the maps stop being drawn.
const OFF_ABOVE = 0.6;

export function createShadows(o: { renderer: THREE.WebGPURenderer; camera: THREE.PerspectiveCamera; light: THREE.DirectionalLight; quality: ShadowQuality; requestRender: () => void }) {
  const { renderer, camera, light, quality } = o;
  if (quality === 0) return null;
  // The ground needs 17 textures a stage with them (webgpu/index.ts), the
  // light of the land's two included (webgpu/gi.ts; counted in its shaders
  // 2026-12-11: 14 without shadows, 17 with them at either quality).
  const device = (renderer.backend as unknown as { device?: GPUDevice }).device;
  if (device && device.limits.maxSampledTexturesPerShaderStage < 17) return null;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const size = Math.min(BUDGET.shadowMap, quality === 2 ? 2048 : 1024);
  // ?sombraslejos=512: the farthest cascade's map at another size (to measure).
  const farSize = Number(new URLSearchParams(location.search).get("sombraslejos")) || size;
  const sizes = Array.from({ length: CASCADES }, (_, c) => (c === CASCADES - 1 ? Math.min(size, farSize) : size));
  light.castShadow = true;
  light.shadow.mapSize.set(size, size);
  // Soft edges: the filter's five taps spread over a few texels.
  light.shadow.radius = quality === 2 ? 2.5 : 1.8;
  const cam = light.shadow.camera as THREE.OrthographicCamera;
  // Each cascade's camera sits `lightMargin` toward the light from the
  // slice it covers: up to 6 km of hills in between, and as much beyond.
  cam.near = 0;
  cam.far = 1.6;
  // In the depth buffer's 0..1 over `far`: about 3 cm, more for each farther
  // cascade (CSMShadowNode multiplies it by the cascade's number).
  light.shadow.bias = (-0.03 * METER) / cam.far;
  // The maps see layer 1 too: the ground's casting twins (scene.ts), which
  // the view's camera doesn't.
  cam.layers.enable(1);

  // The ends of the cascades (world units), by the camera's distance to
  // what it looks at, in steps: 1.5×, 4× and 10× that distance, at least
  // 24 m, 100 m and 500 m (at 50 m and 200 m a person's shadow, seen from
  // 8 m, was soft and stood off the feet), at most 10 km.
  let ends = [0, 0, 0];
  const csm = new CSMShadowNode(light, {
    cascades: CASCADES,
    maxFar: 1,
    mode: "custom",
    customSplitsCallback: (_n: number, _near: number, far: number, out: number[]) => {
      for (const e of ends) out.push(Math.min(1, e / far));
    },
  });
  csm.lightMargin = 0.6;
  csm.fade = true;
  light.shadow.shadowNode = csm;
  // Soft edges: our own filter on each cascade (three's PCF compares in the
  // sampler): taps on a rotated Vogel disc, each map texel read and compared
  // by hand, so the depth convention is the one the lookup uses.
  const reversed = renderer.reversedDepthBuffer;
  const taps = quality === 2 ? 8 : 5;
  const filter = Fn(({ depthTexture, shadowCoord, shadow }: N) => {
    const side = (shadow as THREE.LightShadow).mapSize.x;
    const mapSize = vec2(side, side);
    const radius = float((shadow as THREE.LightShadow).radius);
    const phi: N = interleavedGradientNoise(screenCoordinate.xy).mul(6.28318530718);
    const sum: N = float(0).toVar();
    for (let i = 0; i < taps; i++) {
      const r = Math.sqrt((i + 0.5) / taps);
      const a: N = phi.add(i * 2.39996323);
      const uv = shadowCoord.xy.add(vec2(a.cos(), a.sin()).mul(r).mul(radius).div(mapSize));
      const texel = ivec2(uv.mul(mapSize).floor().clamp(vec2(0), mapSize.sub(1)));
      const stored = textureLoad(depthTexture, texel).x;
      sum.addAssign(reversed ? stepNode(stored, shadowCoord.z) : stepNode(shadowCoord.z, stored));
    }
    return sum.div(taps);
  });
  // A kind of thing that has never cast shade has its shaders written the
  // first time it does, some 10 ms each, and a story's cut brings a dozen in
  // one frame (0.2 s). Past FIRST_MS the rest wait for the next frames: their
  // shade comes a moment later, as it does while the driver makes it
  // (asyncPipelines.ts). Not in the first frames, seen with the shade whole.
  const FIRST_MS = 4;
  const FIRST_FRAMES = 30;
  const written = new WeakSet<object>();
  let writing = 0;
  const waiting = new Array(CASCADES).fill(false);
  // (After this frame: asked for within it, it would be this one.)
  const again = () => queueMicrotask(o.requestRender);
  type Caster = (object: THREE.Object3D, scene: unknown, camera: unknown, geometry: unknown, material: object, ...rest: unknown[]) => void;
  const inTurn = (cascade: number, draw: Caster): Caster => (object, scene, view, geometry, material, ...rest) => {
    if (written.has(material)) return draw(object, scene, view, geometry, material, ...rest);
    if (!object.castShadow) return;
    if (frame > FIRST_FRAMES && writing > FIRST_MS) {
      waiting[cascade] = true;
      again();
      return;
    }
    const from = performance.now();
    draw(object, scene, view, geometry, material, ...rest);
    writing += performance.now() - from;
    written.add(material);
  };
  // The cascades' shadows are made when the node is first built.
  const inner = csm as unknown as { _init: (builder: unknown) => void };
  const init = inner._init.bind(csm);
  inner._init = (builder: unknown) => {
    init(builder);
    csm.lights.forEach((l, i) => {
      const shadow = l.shadow!;
      (shadow as unknown as { filterNode: unknown }).filterNode = filter;
      shadow.mapSize.set(sizes[i], sizes[i]);
      shadow.camera.layers.enable(CAST_LAYER + i);
      type Lookup = { setupShadowCoord(builder: N, position: N): N; getShadowRenderObjectFunction(renderer: unknown, shadow: unknown): Caster };
      const node = (csm as unknown as { _shadowNodes: Lookup[] })._shadowNodes[i];
      const casters = node.getShadowRenderObjectFunction.bind(node);
      let three: Caster | null = null;
      let ours: Caster | null = null;
      node.getShadowRenderObjectFunction = (r, s) => {
        const now = casters(r, s);
        if (now !== three || !ours) [three, ours] = [now, inTurn(i, now)];
        return ours;
      };
      const usual = node.setupShadowCoord.bind(node);
      const here = new THREE.Matrix4();
      const fromHere: N = uniform(new THREE.Matrix4())
        .setGroup(renderGroup)
        .onRenderUpdate(() => here.makeTranslation(shadowOrigin.value).premultiply(shadow.matrix));
      // (Off the surface by the cascade's texel, as three does before this: without it the ground shades itself in stripes.)
      const offset: N = (normalWorld as N).mul((reference("normalBias", "float", shadow) as N).setGroup(renderGroup));
      node.setupShadowCoord = (builder, position) => {
        const own: N = builder.material.userData.shadowFrom;
        return usual(builder, own ? fromHere.mul(vec4(own.add(offset), 1)) : position);
      };
    });
  };

  let step = NaN;
  let aspect = NaN;
  let fov = NaN;
  let frame = 0;
  let on = true;
  // Cached far cascades: what each map was last drawn for (the view's
  // camera, the light, the cascades' ends) and how many frames ago.
  const viewKey = new Float64Array(20);
  const drawnFor: Float64Array[] = Array.from({ length: CASCADES }, () => new Float64Array(20).fill(NaN));
  const age = new Array(CASCADES).fill(0);
  /** Frames a far map may be kept while nothing moves (walkers and smoke move in it). */
  const MAX_AGE = 8;
  let skipped = 0;
  let fitted = false;
  const refit = (distance: number) => {
    const s = Math.round(Math.log2(Math.max(distance, 1e-4)) * 4);
    if (s === step && camera.aspect === aspect && camera.fov === fov) return false;
    step = s;
    aspect = camera.aspect;
    fov = camera.fov;
    const d = 2 ** (s / 4);
    ends = [Math.max(24 * METER, 1.5 * d), Math.max(100 * METER, 4 * d), Math.min(1, Math.max(500 * METER, 10 * d))];
    csm.maxFar = ends[2];
    // Not before the first frame built it (it needs the camera from there).
    if (csm.camera) {
      csm.updateFrustums();
      // The normal offset follows each cascade's texel: about one and a half.
      csm.lights.forEach((l, i) => {
        const c = l.shadow!.camera as THREE.OrthographicCamera;
        l.shadow!.normalBias = ((c.right - c.left) / sizes[i]) * 1.5;
      });
    }
    return true;
  };

  const boxes: CastBoxes = { at: Array.from({ length: CASCADES }, () => new THREE.Vector4(0, 0, 0, 0)), right: new THREE.Vector3(1, 0, 0), up: new THREE.Vector3(0, 0, 1), size: sizes };
  const basis = new THREE.Matrix4();
  return {
    /** For ?depurar: off without a reload (the maps stop being drawn). */
    enabled: true,
    /** The shadow factor for materials that light themselves (the ground). */
    node: csm,
    /**
     * Before each frame: `distance` from the camera to the ground it looks at.
     */
    update(distance: number) {
      // (As the shader has it: in 32 bits.)
      shadowOrigin.value.set(Math.fround(camera.position.x), Math.fround(camera.position.y), Math.fround(camera.position.z));
      // Built with the first frame: fitted again then, with the biases.
      if (csm.camera && !fitted) {
        fitted = true;
        step = NaN;
      }
      const changed = refit(distance);
      const want = this.enabled && distance < OFF_ABOVE && light.shadow.intensity > 0.01;
      frame++;
      writing = 0;
      // The far maps are kept while the view, the light and the cascades
      // stay as they were drawn for (a still camera, TRAA settling, a story
      // holding a shot): the map draws only when something changes, and each
      // of those frames used to draw every cascade again, though nothing had moved.
      camera.matrixWorld.elements.forEach((e, k) => (viewKey[k] = e));
      viewKey[16] = light.position.x - light.target.position.x;
      viewKey[17] = light.position.y - light.target.position.y;
      viewKey[18] = light.position.z - light.target.position.z;
      viewKey[19] = ends[2] + camera.fov * 1e-3 + camera.aspect * 1e-6;
      csm.lights.forEach((l, i) => {
        const shadow = l.shadow!;
        // Something was left out of it: drawn again, though nothing moved.
        if (waiting[i]) drawnFor[i].fill(NaN);
        shadow.intensity = light.shadow.intensity;
        shadow.autoUpdate = false;
        // The nearest every frame; the others every other frame, by turns,
        // also while moving: a far map a frame late is not seen (its lookup
        // keeps the matrix it was drawn with), and they cost the most.
        let draw = want && (i === 0 || changed || (frame + i) % 2 === 0);
        const same = drawnFor[i].every((v, k) => v === viewKey[k]);
        if (draw && i > 0 && same && age[i] < MAX_AGE) {
          draw = false;
          skipped++;
        }
        shadow.needsUpdate = draw;
        if (waiting[i] && !draw && want) again();
        else waiting[i] = false;
        if (draw) {
          drawnFor[i].set(viewKey);
          age[i] = 0;
        } else age[i]++;
        if (!want) {
          shadow.intensity = 0;
          drawnFor[i].fill(NaN);
        }
      });
      on = want;
    },
    get active() {
      return on;
    },
    /** The cascades' maps, for a pass that must not draw them (the water's mirror). */
    maps: () => csm.lights.map((l) => l.shadow!),
    /**
     * Where this frame's cascades lie, for the models' cull, which runs
     * before the frame is drawn: they are placed now (CSMShadowNode does it
     * again, to the same place, as the frame begins).
     */
    boxes(): CastBoxes {
      if (!csm.camera) return boxes;
      camera.updateMatrixWorld();
      (csm as unknown as { updateBefore(): void }).updateBefore();
      basis.lookAt(light.position, light.target.position, THREE.Object3D.DEFAULT_UP);
      basis.extractBasis(boxes.right, boxes.up, new THREE.Vector3());
      csm.lights.forEach((l, i) => {
        const c = l.shadow!.camera as THREE.OrthographicCamera;
        boxes.at[i].set(l.position.x, l.position.y, l.position.z, on ? (c.right - c.left) / 2 : 0);
      });
      return boxes;
    },
    /** How far from the camera the shadow maps reach (world units). */
    get reach() {
      return ends[2];
    },
    /** For ?depurar: the cascades' ends and texel sizes, in metres. */
    report: () => ({
      ends: ends.map((e) => Math.round(e / METER)),
      texels: csm.lights.map((l) => {
        const c = l.shadow!.camera as THREE.OrthographicCamera;
        return +((c.right - c.left) / l.shadow!.mapSize.x / METER).toFixed(3);
      }),
      size: sizes,
      on,
      /** Far-map draws saved by the cache since the start. */
      skipped,
    }),
    dispose() {
      csm.dispose();
      light.castShadow = false;
    },
  };
}

export type Shadows = NonNullable<ReturnType<typeof createShadows>>;
