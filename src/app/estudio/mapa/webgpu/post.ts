// The map's post-processing on WebGPU (row 46): one RenderPipeline over a
// single scene pass, with the effects the Gráficos panel turns on
// (graphics.ts): glow on bright things, anti-aliasing, a colour grade by the
// hour and the weather, the Cine effects (depth of field, grain, vignette,
// motion blur), light shafts and the heat shimmer, plus the screen-space AO
// that came with the shadows (it used to be its own pipeline, ao.ts).
// When none of them has anything to do, the frame is drawn straight to the
// screen as before (render() returns false) and none of this costs anything.
//
// The chain, in linear light: the scene (colour, depth and a glow mask) →
// AO → TRAA → heat shimmer → depth of field or motion blur → light shafts
// and glow added; then to sRGB (renderOutput) → the grade's LUT → SMAA or
// FXAA (they want display colours) → vignette and grain.
//
// - **One scene pass, one layout.** The pass's attachments (colour, depth,
//   the glow mask) never change while the map is open: every scene
//   material is compiled for the render target it draws into, and a new
//   layout would build them all again (hundreds of pipelines). Switches
//   change only the effects after it; the Cine effects and the shafts are
//   gated by uniforms and skip their own passes when idle, so entering Cine
//   builds nothing.
// - **Glow only from what glows**: the pass writes a mask beside the colour,
//   1 for additive materials (fire, sparks, lava, the camps' hearths, the
//   lamps' flames, the lightning) and `userData.glow` where a material says
//   so (the sky's sun disc, the feast hall's windows); bloom reads the
//   colour times the mask. Sunlit limestone is as bright as a flame here
//   (no tone mapping, sun 1.6 + sky 1.4), so a luminance threshold alone
//   could not tell them apart.
// - **TRAA's motion vectors from the depth**: three's `velocity` node
//   compares a vertex with the raw geometry's of the last frame, which is
//   wrong for every material that places its own vertices (`positionNode`:
//   the compute-placed models, grass, water, rain, labels). Instead a small
//   pass rebuilds each pixel's point from the depth and projects it with the
//   last frame's camera: exact for everything that stands still (nearly all
//   the map), while walkers, waves and rain lean on TRAA's colour clamp.
// - **Rendering on demand**: the map draws only when something changes, so
//   after a move TRAA asks for a few more frames (`wantsFrame`) to settle
//   its history; a still map then costs nothing.
// - The place names are not part of the picture: they are drawn after the
//   pipeline, over it, so they are never graded, blurred or jittered.
import * as THREE from "three/webgpu";
import { Fn, If, Loop, abs, clamp, dot, float, fract, getViewPosition, int, ivec2, length, luminance, mix, mrt, output, pass, perspectiveDepthToViewZ, renderOutput, rtt, screenUV, sin, smoothstep, texture, texture3D, uniform, uv, vec2, vec3, vec4 } from "three/tsl";
import { ao as gtao } from "three/examples/jsm/tsl/display/GTAONode.js";
import { traa } from "three/examples/jsm/tsl/display/TRAANode.js";
import { taau } from "three/examples/jsm/tsl/display/TAAUNode.js";
import { bloom } from "three/examples/jsm/tsl/display/BloomNode.js";
import DepthOfFieldNode from "three/examples/jsm/tsl/display/DepthOfFieldNode.js";
import { fxaa } from "three/examples/jsm/tsl/display/FXAANode.js";
import { smaa } from "three/examples/jsm/tsl/display/SMAANode.js";
import { lut3D } from "three/examples/jsm/tsl/display/Lut3DNode.js";
import { METER } from "../units";
import { skyMood, skyUniforms, storyGrade, type StoryGrade } from "../sky";
import { currentWeather, weatherUniforms } from "../weather";
import { lifeTime } from "../life";
import type { Graphics } from "../graphics";
import type { Lens } from "../cinema";
import { drawnScale, type N } from "./common";
import { whenAsked } from "./asyncPipelines";

/** The settings this file reads (graphics.ts). */
export type PostSettings = Pick<Graphics, "bloom" | "aa" | "grade" | "cineFx" | "rays" | "shimmer" | "renderScale"> & { ao: number };

/** What the scene tells the effects each frame. */
export type PostFrame = {
  /** World units from the camera to the point it looks at (1 = 10 km). */
  distance: number;
  /** What the film look's lens is focused on (cinema.ts). */
  lens: Lens;
  /** Shots direct the camera (a story) or Cine is on: the film look. */
  filming: boolean;
  /** Something changed under a still camera, on a map that draws only when asked: gathered again as after a move. */
  changed?: boolean;
};

// --- The glow mask --------------------------------------------------------------
// Decided once per material as it is compiled: additive blending is light
// added to the picture (fire, sparks, hearths, flames, the bolt); a material
// may say otherwise in `userData.glow` (0-1), or give a node of its own in
// `userData.glowNode` (the sky: only the sun's disc).
class GlowMask extends THREE.Node {
  static get type() {
    return "GlowMask";
  }
  constructor() {
    super("float");
  }
  setup(builder: N) {
    const m = builder.material as THREE.Material | undefined;
    if (m?.userData?.glowNode) return m.userData.glowNode;
    const said = m?.userData?.glow;
    return float(typeof said === "number" ? said : m && m.blending === THREE.AdditiveBlending ? 1 : 0);
  }
}

// --- Colour grades, made in code -------------------------------------------------
// Each mood is a function of a display colour (sRGB, 0-1). The moods in
// force are mixed by their weights into one 32³ LUT on the CPU when the
// weights move, so each pixel pays a single lookup.
type RGB = [number, number, number];
type Mood = "warm" | "golden" | "night" | "storm" | "dust";
const MOODS: Mood[] = ["warm", "golden", "night", "storm", "dust"];
const lum = (c: RGB) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const sat = (c: RGB, s: number): RGB => {
  const l = lum(c);
  return [l + (c[0] - l) * s, l + (c[1] - l) * s, l + (c[2] - l) * s];
};
const contrast = (c: RGB, k: number, pivot = 0.45): RGB => [(c[0] - pivot) * k + pivot, (c[1] - pivot) * k + pivot, (c[2] - pivot) * k + pivot];
const scale = (c: RGB, m: RGB): RGB => [c[0] * m[0], c[1] * m[1], c[2] * m[2]];
/** Shadows toward one colour, highlights toward another (split toning). */
const split = (c: RGB, shadow: RGB, light: RGB, k: number): RGB => {
  const l = Math.min(1, Math.max(0, lum(c)));
  const s = (1 - l) * (1 - l) * k;
  const h = l * l * k;
  return [c[0] + (shadow[0] - 1) * s * c[0] + (light[0] - 1) * h * c[0], c[1] + (shadow[1] - 1) * s * c[1] + (light[1] - 1) * h * c[1], c[2] + (shadow[2] - 1) * s * c[2] + (light[2] - 1) * h * c[2]];
};
const lift = (c: RGB, amount: number, tint: RGB): RGB => [c[0] * (1 - amount) + amount * tint[0], c[1] * (1 - amount) + amount * tint[1], c[2] * (1 - amount) + amount * tint[2]];
const GRADES: Record<Mood, (c: RGB) => RGB> = {
  // A warm afternoon: a touch warmer and richer.
  warm: (c) => contrast(sat(scale(c, [1.035, 1.0, 0.94]), 1.07), 1.04),
  // Golden hour: amber light, cool shade, more colour.
  golden: (c) => contrast(sat(split(scale(c, [1.08, 1.0, 0.84]), [0.94, 0.98, 1.1], [1.06, 0.99, 0.86], 0.6), 1.12), 1.06),
  // Night: cool, less colour, the blacks a little blue; but what lamps and
  // fires light (the bright and warm, like the feast hall) keeps its warmth.
  night: (c) => {
    const g = lift(sat(scale(c, [0.9, 0.98, 1.1]), 0.72), 0.03, [0.3, 0.4, 0.7]);
    const l = lum(c);
    const t = Math.min(1, Math.max(0, (l - 0.3) / 0.4));
    const lit = t * t * (3 - 2 * t) * 0.85 * (c[0] >= c[2] ? 1 : 0.4);
    return [g[0] + (c[0] - g[0]) * lit, g[1] + (c[1] - g[1]) * lit, g[2] + (c[2] - g[2]) * lit];
  },
  // A grey storm or overcast: flat light, little colour, harder contrast.
  storm: (c) => contrast(sat(scale(c, [0.96, 0.99, 1.03]), 0.7), 1.08, 0.4),
  // Dust haze (the east wind): yellowed, washed, blacks lifted.
  dust: (c) => lift(contrast(sat(scale(c, [1.07, 1.0, 0.8]), 0.82), 0.9), 0.05, [1, 0.82, 0.55]),
};
const LUT = 32;

/** A story's own look (sky.ts setStoryGrade) as a grade. */
const storyLook = (g: StoryGrade) => {
  if (g.mood) return GRADES[g.mood];
  const tint = g.tint ?? [1, 1, 1];
  return (c: RGB) => contrast(sat(scale(c, tint), g.saturation ?? 1), g.contrast ?? 1);
};

/** `story`: a step's own look laid over the moods' mix, and how much of it. */
function bakeLut(data: Uint8Array, weights: Record<Mood, number>, story: StoryGrade | null, amount: number) {
  const told = story && amount > 0.005 ? storyLook(story) : null;
  const active = MOODS.filter((m) => weights[m] > 0.005);
  const rest = Math.max(0, 1 - active.reduce((s, m) => s + weights[m], 0));
  let i = 0;
  const c: RGB = [0, 0, 0];
  for (let b = 0; b < LUT; b++)
    for (let g = 0; g < LUT; g++)
      for (let r = 0; r < LUT; r++) {
        c[0] = r / (LUT - 1);
        c[1] = g / (LUT - 1);
        c[2] = b / (LUT - 1);
        let o0 = c[0] * rest;
        let o1 = c[1] * rest;
        let o2 = c[2] * rest;
        for (const m of active) {
          const w = weights[m];
          const o = GRADES[m]([c[0], c[1], c[2]]);
          o0 += o[0] * w;
          o1 += o[1] * w;
          o2 += o[2] * w;
        }
        if (told) {
          const o = told([o0, o1, o2]);
          o0 += (o[0] - o0) * amount;
          o1 += (o[1] - o1) * amount;
          o2 += (o[2] - o2) * amount;
        }
        data[i++] = Math.round(255 * Math.min(1, Math.max(0, o0)));
        data[i++] = Math.round(255 * Math.min(1, Math.max(0, o1)));
        data[i++] = Math.round(255 * Math.min(1, Math.max(0, o2)));
        data[i++] = 255;
      }
}

/** The moods' weights now: by the hour (sky.ts) and the weather (weather.ts); a story's night and cover come through both. */
export function moodWeights(): Record<Mood, number> {
  const w = currentWeather();
  const dark = skyMood.dark;
  const day = 1 - dark;
  const storm = Math.min(1, Math.max(skyMood.cover, w.rain * 0.8, w.storm * 0.8)) * (1 - 0.5 * dark);
  const dust = Math.min(1, Math.max(weatherUniforms.wDust.value, skyMood.haze, w.haze)) * day;
  const golden = skyMood.gold * (1 - storm) * (1 - dust * 0.5);
  const h = skyMood.hour;
  const afternoon = THREE.MathUtils.smoothstep(h, 11, 14) * (1 - THREE.MathUtils.smoothstep(h, 17.5, 19));
  const warm = afternoon * day * (1 - skyMood.gold) * (1 - storm) * (1 - dust);
  const out: Record<Mood, number> = { warm: warm * 0.8, golden: golden * 0.85, night: dark * 0.7, storm: storm * 0.8, dust: dust * 0.85 };
  const sum = MOODS.reduce((s, m) => s + out[m], 0);
  if (sum > 1) for (const m of MOODS) out[m] /= sum;
  return out;
}

// --- The pipeline -----------------------------------------------------------------

const FULL_AO_BELOW = 0.015;
const AO_OFF_ABOVE = 0.05;
/** Frames TRAA draws after the camera stops, to settle its history. */
const SETTLE_FRAMES = 24;
/**
 * The same for TAAU (upsampling): it keeps more of its history each frame
 * (three's current-frame weight 0.025 against TRAA's ~0.05) to fill the
 * finer grid, so a still picture takes longer to come sharp.
 */
const SETTLE_FRAMES_UP = 48;
/** The longest a warm (compileAsync) may hold the map's frames. */
const WARM_HOLD_MS = 3000;
/** The smallest share of the canvas the scene pass is drawn at (dynamic resolution on the pass). */
export const MIN_RENDER_SCALE = 0.5;
/**
 * The effects that work at a lower resolution of their own (glow, light
 * shafts, AO) are sized in CSS pixels, not device pixels: at 2× or 3× the
 * device pixels add nothing to a blur but cost 4-9× as much.
 */
const cssScale = (scale: number, ratio: number) => Math.min(scale, scale / Math.max(1, ratio));

export function createPost(o: { renderer: THREE.WebGPURenderer; scene: THREE.Scene; camera: THREE.PerspectiveCamera; settings: PostSettings; overlay: THREE.Object3D[] }) {
  const { renderer, scene, camera } = o;
  let settings = { ...o.settings };
  // The place names: their own small pass over a clear background, laid
  // over the finished picture (a second render straight to the canvas
  // would resolve the canvas's multisampled buffer over the pipeline's).
  const overlayScene = new THREE.Scene();
  const overlayPass: N = pass(overlayScene, camera, { samples: 0, depthBuffer: false });
  {
    const run = overlayPass.updateBefore.bind(overlayPass);
    const clear = new THREE.Color();
    const size = new THREE.Vector2();
    // Its picture is empty already: with no name in view (a street, a
    // story's shot) the pass would only clear it again every frame (#12c).
    let blank = false;
    const shows = (obj: THREE.Object3D) => {
      const n = (obj as THREE.Mesh<THREE.InstancedBufferGeometry>).geometry?.instanceCount;
      return obj.visible && n !== 0;
    };
    overlayPass.updateBefore = (frame: N) => {
      const none = !o.overlay.some(shows);
      renderer.getDrawingBufferSize(size);
      const target = overlayPass.renderTarget;
      if (none && blank && target.width === size.x && target.height === size.y) return;
      blank = none;
      const alpha = renderer.getClearAlpha();
      renderer.getClearColor(clear);
      renderer.setClearColor(0x000000, 0);
      run(frame);
      renderer.setClearColor(clear, alpha);
    };
  }
  // Names in display colours over black: 8 bits a channel are plenty (half the memory of half floats).
  // (PassNode's setup() sets the renderer's half floats: set again after it.)
  overlayPass.renderTarget.texture.type = THREE.UnsignedByteType;
  {
    const setup = overlayPass.setup.bind(overlayPass);
    overlayPass.setup = (builder: N) => {
      const out = setup(builder);
      overlayPass.renderTarget.texture.type = THREE.UnsignedByteType;
      return out;
    };
  }
  const overlayColor: N = overlayPass.getTextureNode("output");

  // The scene pass: no MSAA (TRAA, SMAA or FXAA smooth the edges instead,
  // and a multisampled depth can't be read back), colour, depth, glow mask.
  const scenePass: N = pass(scene, camera, { samples: 0 });
  scenePass.setMRT(mrt({ output, glow: new GlowMask() }));
  const glowTexture = scenePass.getTexture("glow");
  // One 8-bit channel: the mask is a single 0-1 number.
  glowTexture.type = THREE.UnsignedByteType;
  glowTexture.format = THREE.RedFormat;
  const color: N = scenePass.getTextureNode("output");
  const glow: N = scenePass.getTextureNode("glow");
  const depth: N = scenePass.getTextureNode("depth");
  let drewPass = false;

  // The camera's own numbers (a quad pass has a camera of its own).
  const near: N = uniform(1);
  const far: N = uniform(1000);
  const projInverse: N = uniform(new THREE.Matrix4()).onRenderUpdate(() => camera.projectionMatrixInverse);
  const viewToWorld: N = uniform(new THREE.Matrix4());
  const unjittered: N = uniform(new THREE.Matrix4());
  const toLastClip: N = uniform(new THREE.Matrix4());
  const lastViewProj = new THREE.Matrix4();
  let hasLast = false;
  const viewZAt = (d: N) => perspectiveDepthToViewZ(d, near, far);

  // Motion vectors from the depth (see the header): this frame's point,
  // projected now and with the last frame's camera, both unjittered.
  const velocity: N = rtt(
    Fn(() => {
      const d: N = depth.sample(uv()).r;
      const p: N = vec4(getViewPosition(uv(), d, projInverse), 1);
      const now: N = unjittered.mul(p);
      const was: N = toLastClip.mul(p);
      return vec4(now.xy.div(now.w).sub(was.xy.div(was.w)), 0, 1);
    })(),
    null,
    null,
    // Two channels: a motion vector is x and y (half the memory of RGBA).
    { type: THREE.HalfFloatType, format: THREE.RGFormat, depthBuffer: false }
  );

  // --- AO (was ao.ts): GTAO over the pass's depth, normals rebuilt from it,
  // only near the ground (fully within 150 m of what the camera looks at,
  // gone by 500 m), its reach following the distance.
  const aoStrength: N = uniform(0);
  let aoNode: N = null;
  let aoOn = false;
  const aoState = { enabled: true };
  // The AO's own resolution, in CSS pixels (cssScale).
  let aoScale = 0.5;
  const makeAO = (quality: number) => {
    const node: N = gtao(depth, null as N, camera);
    aoScale = quality === 2 ? 0.75 : 0.5;
    node.resolutionScale = aoScale;
    node.samples.value = quality === 2 ? 12 : 8;
    node.distanceExponent.value = 1;
    node.scale.value = 1.6;
    gate(node, () => aoOn);
    return node;
  };

  // --- Effects that draw passes of their own skip them when idle.
  function gate(node: N, on: () => boolean) {
    const run = node.updateBefore.bind(node);
    node.updateBefore = (frame: N) => (on() || forceGates > 0 ? run(frame) : undefined);
    gated.push({ node, on });
  }
  const gated: { node: N; on: () => boolean }[] = [];
  /**
   * After a warm (warmPasses) the targets of the effects that are not on
   * shrink to a texel: their pipelines stay made, and each effect sizes its
   * targets again on its next run (a texture is quick to make; a pipeline is
   * what froze). Shrunk, not disposed: the final quad still binds the depth
   * of field's picture, and a disposed one was made again at full size at
   * once. Without this the depth of field alone kept ~150 MB at 2× for a
   * Cine never opened. Nested effects (its blur) too.
   */
  const shrink = (node: N, depth: number) => {
    for (const v of Object.values(node) as N[]) {
      if (v?.isRenderTarget) v.setSize(1, 1);
      else if (Array.isArray(v)) {
        for (const x of v) if (x?.isRenderTarget) x.setSize(1, 1);
      } else if (depth > 0 && v?.isNode && v !== node && typeof v.updateBefore === "function") shrink(v, depth - 1);
    }
  };
  const releaseIdle = () => {
    for (const { node, on } of gated) if (!on()) shrink(node, 2);
  };
  // Frames left with every gated pass run (warmPasses).
  let forceGates = 0;
  // Warms under way (warm) that hold the frames.
  let warming = 0;
  // Warms under way while frames go on, and the target and outputs a frame starts from meanwhile.
  let unheldCount = 0;
  let unheld: { target: THREE.RenderTarget | null; mrt: ReturnType<THREE.WebGPURenderer["getMRT"]> } | null = null;
  const restoreTargets = () => {
    if (!unheld) return;
    renderer.setRenderTarget(unheld.target);
    renderer.setMRT(unheld.mrt);
  };
  // Which compiles a warm still waits for when it runs past WARM_HOLD_MS
  // (scene.debug().warmStalls): the GPU pipelines asked for and not yet
  // made (createRenderPipelineAsync, by label), and the warm's progress.
  const pipelinesPending = new Map<object, { label: string; at: number }>();
  const warmStalls: { target: string; loaded: number; total: number; pending: string[]; at: number; took: number }[] = [];
  let tracking = false;
  const trackPipelines = () => {
    if (tracking) return;
    tracking = true;
    const device = (renderer as unknown as { backend?: { device?: GPUDevice } }).backend?.device;
    if (!device) return;
    const make = device.createRenderPipelineAsync.bind(device);
    device.createRenderPipelineAsync = (descriptor: GPURenderPipelineDescriptor) => {
      const key = {};
      pipelinesPending.set(key, { label: descriptor.label ?? "?", at: performance.now() });
      const done = () => pipelinesPending.delete(key);
      const made = make(descriptor);
      made.then(done, done);
      return made;
    };
  };

  // Bloom of the masked colour.
  const bloomStrength: N = uniform(0);
  // Glow is drawn only where something may glow: at night, with the sun on
  // screen, in a lightning flash, or in a story (fire, lamps, lava); the
  // daylight streets pay nothing for it.
  let bloomOn = false;
  // Cine: depth of field, grain, vignette; motion blur on fast moves.
  const film: N = uniform(0);
  // How much of the depth of field shows: none in a landscape.
  const soft: N = uniform(0);
  let lensAmount = 0;
  const blur: N = uniform(0);
  const focus: N = uniform(0.01);
  const focusRange: N = uniform(0.01);
  // Light shafts and the shimmer.
  const sunUV: N = uniform(new THREE.Vector2(0.5, 0.5));
  const rayStrength: N = uniform(0);
  const raySun: N = uniform(new THREE.Color(1, 0.9, 0.7));
  const shimmer: N = uniform(0);
  const time: N = uniform(0).onRenderUpdate(() => lifeTime.value);
  const sizeU: N = uniform(new THREE.Vector2(1, 1));

  // The grade's LUT.
  const lutData = new Uint8Array(LUT * LUT * LUT * 4);
  const lutTexture = new THREE.Data3DTexture(lutData, LUT, LUT, LUT);
  lutTexture.format = THREE.RGBAFormat;
  lutTexture.type = THREE.UnsignedByteType;
  lutTexture.minFilter = lutTexture.magFilter = THREE.LinearFilter;
  lutTexture.wrapS = lutTexture.wrapT = lutTexture.wrapR = THREE.ClampToEdgeWrapping;
  lutTexture.unpackAlignment = 1;
  let lastWeights: Record<Mood, number> | null = null;
  let lastBake = -Infinity;
  const lastStory: typeof storyGrade = { look: null, amount: 0 };
  const gradeStrength: N = uniform(1);

  /** Built from the settings: what runs, and the pipeline's output. */
  type Built = { pipeline: THREE.RenderPipeline; output: N; nodes: N[]; usesVelocity: boolean; raysNode: N | null; bloomNode: N | null; aoBase: N | null; dof: N | null; any: boolean; upscale: boolean };
  let built: Built | null = null;

  // --- Upsampling (TAAU): the scene pass drawn below the canvas's size and
  // rebuilt at full size by three's TAAUNode, which gathers the jittered
  // frames on the finer grid (like FSR 2). Only with «Temporal». The canvas,
  // the names and every effect after it keep the full size; the pass, the
  // motion vectors and the AO's input follow the scale. `renderScale` 0 lets
  // dynamic resolution move the scale (scene.ts setRatio), a number holds it.
  // «Automático» only where dynamic resolution can lower the pass: on a 1×
  // screen it never goes below 1, and TAAU at 1 would only blur motion more.
  // (As the map was opened, like the canvas's own sharpness in scene.ts: the
  // window may move to another screen, and the chain is not built again for it.)
  const dense = window.devicePixelRatio > 1;
  const upscaleWanted = () => settings.aa === "traa" && settings.renderScale !== 1 && (settings.renderScale > 0 || dense);
  let autoScale = 1;
  let passScale = 1;
  const applyScale = () => {
    const want = !built?.upscale ? 1 : settings.renderScale > 0 ? THREE.MathUtils.clamp(settings.renderScale, MIN_RENDER_SCALE, 1) : autoScale;
    if (want === passScale) return;
    passScale = want;
    drawnScale.value = want;
    scenePass.setResolutionScale(want);
    velocity.setResolutionScale(want);
    built?.aoBase?.setResolutionScale(want);
    // A still view gathers its detail again at the new size.
    settle = SETTLE_FRAMES_UP;
  };

  const build = (): Built => {
    const s = settings;
    const nodes: N[] = [];
    let base: N = color;
    aoNode = s.ao > 0 ? makeAO(s.ao) : null;
    if (aoNode) {
      nodes.push(aoNode);
      // A small blur over the AO's own noise: four bilinear taps a texel and
      // a half of the AO map apart.
      const aoMap: N = aoNode.getTextureNode();
      const texel: N = vec2(1.5).div(aoNode._resolution);
      const occlusion: N = aoMap
        .sample(screenUV.add(texel.mul(vec2(-1, -1))))
        .r.add(aoMap.sample(screenUV.add(texel.mul(vec2(1, -1)))).r)
        .add(aoMap.sample(screenUV.add(texel.mul(vec2(-1, 1)))).r)
        .add(aoMap.sample(screenUV.add(texel.mul(vec2(1, 1)))).r)
        .mul(0.25);
      base = rtt(vec4(color.rgb.mul(mix(1, occlusion, aoStrength)), color.a), null, null, { type: THREE.HalfFloatType, resolutionScale: passScale, depthBuffer: false });
      nodes.push(base);
    }
    const aoBase: N = aoNode ? base : null;
    const usesVelocity = s.aa === "traa" || s.cineFx;
    const upscale = upscaleWanted();
    if (s.aa === "traa") {
      const t: N = upscale ? taau(base, depth, velocity, camera) : traa(base, depth, velocity, camera);
      nodes.push(t);
      base = t.getTextureNode();
    }
    // `base` is a texture from here: the effects below sample it.
    let c: N = base.sample(uv());
    if (s.shimmer) {
      const src = base;
      c = Fn(() => {
        const out: N = vec4(src.sample(uv())).toVar();
        If(shimmer.greaterThan(0.001), () => {
          // Hot air over the ground far off: the pixels of land a few
          // hundred metres away and more, near the horizon, swim upward.
          const d: N = depth.sample(uv()).r;
          const dist: N = viewZAt(d).negate();
          const ground: N = float(1).sub(smoothstep(far.mul(0.9), far.mul(0.97), dist));
          const viewDir: N = getViewPosition(uv(), d, projInverse).normalize();
          const down: N = viewToWorld.mul(vec4(viewDir, 0)).y;
          const grazing: N = float(1).sub(smoothstep(0.02, 0.22, down.negate())).mul(smoothstep(-0.02, 0.0, down.negate()).max(0.35));
          const amount: N = smoothstep(float(60 * METER), float(600 * METER), dist).mul(ground).mul(grazing).mul(shimmer);
          const p: N = uv().mul(sizeU);
          const wobble: N = vec2(
            sin(p.y.mul(0.9).add(time.mul(9)).add(sin(p.x.mul(0.07).add(time.mul(1.7))).mul(2.5))),
            sin(p.x.mul(0.31).add(time.mul(5.3)).add(p.y.mul(0.43)))
          ).mul(vec2(3.2, 2.2));
          // With TRAA, chaining sample().level() clones the pass twice
          // and drops the first clone's UV. Set UV and mip together.
          out.assign(texture(src, uv().add(wobble.mul(amount).div(sizeU)), 0));
        });
        return out;
      })();
    }
    let dof: N = null;
    if (s.cineFx) {
      dof = new DepthOfFieldNode(base, scenePass.getViewZNode(), focus, focusRange, uniform(2.2));
      gate(dof, () => soft.value > 0.01);
      nodes.push(dof);
      const src = base;
      const sharp = c;
      const dofNode = dof;
      c = Fn(() => {
        const out: N = vec4(sharp).toVar();
        If(blur.greaterThan(0.01), () => {
          // Motion blur along the camera's motion (8 taps, half a frame's shutter).
          // At most two pixels between taps, even on a slow device.
          const shift: N = texture(velocity, uv(), 0).xy.mul(vec2(0.5, -0.5)).mul(blur).mul(0.5);
          // Read velocity once, outside the eight colour samples.
          const v: N = vec2(0).toVar();
          v.assign(shift.mul(float(14).div(length(shift.mul(sizeU)).max(14))));
          const sum: N = vec4(0).toVar();
          Loop({ start: int(0), end: int(8), type: "int" }, ({ i }: N) => {
            sum.addAssign(texture(src, uv().add(v.mul(float(i).div(7).sub(0.5))), 0));
          });
          out.assign(sum.div(8));
        }).ElseIf(soft.greaterThan(0.01), () => {
          out.assign(mix(out, dofNode, soft));
        });
        return out;
      })();
    }
    let raysNode: N = null;
    let bloomNode: N = null;
    if (s.rays) {
      // Light shafts (crepuscular rays): from each pixel, march toward the
      // sun on screen and gather the bright sky seen through the gaps of the
      // land, the walls and the clouds; added in the sun's colour.
      raysNode = rtt(
        Fn(() => {
          const start: N = uv();
          const toSun: N = sunUV.sub(start);
          const steps = 28;
          const stepUV: N = toSun.div(steps);
          const size: N = vec2(depth.size(int(0)));
          const sum: N = float(0).toVar();
          const decay: N = float(1).toVar();
          Loop({ start: int(0), end: int(steps), type: "int" }, ({ i }: N) => {
            const at: N = clamp(start.add(stepUV.mul(float(i).add(0.5))), vec2(0), vec2(1));
            const texel: N = ivec2(at.mul(size));
            const d: N = depth.load(texel).r;
            const sky: N = smoothstep(far.mul(0.93), far.mul(0.99), viewZAt(d).negate());
            const bright: N = luminance(color.load(texel).rgb).sub(0.35).max(0);
            const near2: N = float(1).sub(smoothstep(0.0, 0.45, length(at.sub(sunUV).mul(vec2(sizeU.x.div(sizeU.y), 1)))));
            sum.addAssign(sky.mul(bright).mul(near2).mul(decay));
            decay.mulAssign(0.955);
          });
          return vec4(sum.div(steps).mul(3), 0, 0, 1);
        })(),
        null,
        null,
        // One channel (the gathered light); its size is set each frame (cssScale).
        { type: THREE.HalfFloatType, format: THREE.RedFormat, resolutionScale: 0.5, depthBuffer: false }
      );
      nodes.push(raysNode);
      c = c.add(vec4(raySun.mul(raysNode.sample(uv()).r).mul(rayStrength), 0));
    }
    if (s.bloom) {
      // The sun's disc is ~80 in linear light: held to 8, or its glow would fill the sky.
      const b: N = bloom(color.rgb.mul(glow.r).min(vec3(8)), 1, 0.45, 0.12);
      b.strength = bloomStrength;
      gate(b, () => bloomOn);
      nodes.push(b);
      bloomNode = b;
      c = c.add(vec4(b.rgb, 0));
    }
    // To display colours.
    let out: N = renderOutput(c);
    if (s.grade) out = lut3D(out, texture3D(lutTexture), LUT, gradeStrength);
    if (s.aa === "smaa") out = smaa(out);
    else if (s.aa === "fxaa") out = fxaa(out);
    if (s.cineFx) {
      const graded = out;
      out = Fn(() => {
        const o2: N = vec4(graded).toVar();
        If(film.greaterThan(0.01), () => {
          // A soft vignette and a fine grain, darker parts grainier.
          const centred: N = uv().sub(0.5).mul(vec2(sizeU.x.div(sizeU.y), 1));
          const v: N = float(1).sub(smoothstep(0.42, 1.05, length(centred)).mul(0.38).mul(film));
          const p: N = uv().mul(sizeU).floor();
          const n: N = fract(sin(dot(p.add(fract(time.mul(7.13)).mul(vec2(113.1, 71.7))), vec2(12.9898, 78.233))).mul(43758.5453)).sub(0.5);
          const g: N = n.mul(0.045).mul(film).mul(float(1).sub(luminance(o2.rgb).mul(0.6)));
          o2.assign(vec4(o2.rgb.mul(v).add(g), o2.a));
        });
        return o2;
      })();
    }
    // The names over it all, in display colours (the pass holds them over black).
    const labels = out;
    out = Fn(() => {
      const l: N = overlayColor.sample(uv());
      const shown: N = renderOutput(vec4(l.rgb.div(l.a.max(0.0001)), 1));
      return vec4((mix as N)(labels.rgb, shown.rgb, l.a), 1);
    })();
    const pipeline = new THREE.RenderPipeline(renderer, out);
    pipeline.outputColorTransform = false;
    const any = s.bloom || s.aa !== "off" || s.grade || s.cineFx || s.rays || s.shimmer || s.ao > 0;
    return { pipeline, output: out, nodes, usesVelocity, raysNode, bloomNode, aoBase, dof, any, upscale };
  };

  /** The map was left. */
  let closed = false;
  const dropBuilt = () => {
    if (!built) return;
    // The gated effects were this chain's; build() gates the new chain's.
    gated.length = 0;
    built.pipeline.dispose();
    for (const n of built.nodes) n.dispose?.();
    built = null;
  };

  // Overlays: in the scene when it draws straight, after the pipeline when not.
  const overlayTo = (parent: THREE.Object3D) => {
    for (const obj of o.overlay) if (obj.parent !== parent) parent.add(obj);
  };

  // TRAA's settling: frames still wanted after a move.
  let settle = 0;
  const lastCamera = new THREE.Matrix4();
  const lastProj = new THREE.Matrix4();
  const forward = new THREE.Vector3();
  const lastForward = new THREE.Vector3();
  const lastPos = new THREE.Vector3();
  const sunNdc = new THREE.Vector3();
  const tmp = new THREE.Matrix4();
  let lastFrameTime = 0;

  const update = (f: PostFrame) => {
    const s = settings;
    // AO near the ground.
    const k = 1 - THREE.MathUtils.smoothstep(f.distance, FULL_AO_BELOW, AO_OFF_ABOVE);
    aoOn = !!aoNode && aoState.enabled && k > 0.01;
    aoStrength.value = aoOn ? k : 0;
    if (aoNode) {
      const reach = THREE.MathUtils.clamp(f.distance * 0.02, 2.5 * METER, 12 * METER);
      aoNode.radius.value = reach;
      aoNode.thickness.value = reach;
    }
    near.value = camera.near;
    far.value = camera.far;
    camera.updateMatrixWorld();
    viewToWorld.value.copy(camera.matrixWorld);
    unjittered.value.copy(camera.projectionMatrix);
    // From this frame's view to the last frame's clip space (camera-relative, so precise).
    if (!hasLast) lastViewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    toLastClip.value.multiplyMatrices(lastViewProj, camera.matrixWorld);
    lastViewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    hasLast = true;
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    sizeU.value.copy(size);
    // The effects with a resolution of their own, in CSS pixels; the pass at its scale.
    const ratio = renderer.getPixelRatio();
    if (aoNode) aoNode.resolutionScale = cssScale(aoScale, ratio);
    const half = cssScale(0.5, ratio);
    if (built?.raysNode && built.raysNode.getResolutionScale() !== half) built.raysNode.setResolutionScale(half);
    if (built?.bloomNode && built.bloomNode.getResolutionScale() !== half) built.bloomNode.setResolutionScale(half);
    applyScale();

    // How fast the view turns or travels, for the settling and the blur.
    camera.getWorldDirection(forward);
    const now = performance.now();
    const dt = lastFrameTime ? Math.min(0.1, (now - lastFrameTime) / 1000) : 1 / 60;
    lastFrameTime = now;
    const angle = forward.angleTo(lastForward);
    const step = camera.position.distanceTo(lastPos) / Math.max(1e-6, f.distance);
    const turn = angle / Math.max(dt, 1 / 120);
    const travel = step / Math.max(dt, 1 / 120);
    lastForward.copy(forward);
    lastPos.copy(camera.position);
    const moved = !tmp.copy(camera.matrixWorld).equals(lastCamera) || !camera.projectionMatrix.equals(lastProj);
    lastCamera.copy(camera.matrixWorld);
    lastProj.copy(camera.projectionMatrix);
    if (moved || f.changed) settle = built?.upscale ? SETTLE_FRAMES_UP : SETTLE_FRAMES;
    else if (settle > 0) settle--;

    // Cine.
    const filming = s.cineFx && f.filming ? 1 : 0;
    film.value += (filming - film.value) * 0.15;
    if (Math.abs(film.value - filming) < 0.01) film.value = filming;
    // Motion blur only on fast camera moves (turning over ~40° a second, or
    // travelling over ~1.5 view distances a second), and only filming.
    // A hard cut has no intermediate views to blur together.
    const cut = angle > 0.25 || step > 0.35;
    blur.value = cut ? 0 : filming * Math.max(THREE.MathUtils.smoothstep(turn, 0.7, 2), THREE.MathUtils.smoothstep(travel, 1.5, 4));
    // While the film look fades out the lens stays as it was: the camera is on its way elsewhere.
    if (filming) {
      focus.value = f.lens.depth;
      focusRange.value = f.lens.range;
      lensAmount = f.lens.amount;
    }
    soft.value = film.value * lensAmount;

    // Where the sun is on screen (0 off it, 1 on it).
    const sun = skyUniforms.sun.value;
    sunNdc.copy(camera.position).addScaledVector(sun, camera.far * 0.9).project(camera);
    const facing = forward.dot(sun);
    const onScreen = facing > 0 ? 1 - THREE.MathUtils.smoothstep(Math.max(Math.abs(sunNdc.x), Math.abs(sunNdc.y)), 1.1, 1.8) : 0;
    const sunUp = THREE.MathUtils.smoothstep(sun.y, -0.03, 0.03);
    bloomOn = s.bloom && (skyMood.dark > 0.15 || onScreen * sunUp * (1 - skyMood.cover) > 0.01 || weatherUniforms.wFlash.value > 0.01 || f.filming);
    const target = bloomOn ? 0.9 : 0;
    bloomStrength.value += (target - bloomStrength.value) * 0.25;
    if (Math.abs(bloomStrength.value - target) < 0.02) bloomStrength.value = target;
    if (bloomStrength.value > 0) bloomOn = s.bloom;
    // Light shafts: strongest at dawn and dusk and through dust or mist; the
    // sun above the horizon and not far off the screen.
    if (s.rays) {
      const w = currentWeather();
      const haze = Math.max(skyMood.haze, weatherUniforms.wMist.value, w.fog, weatherUniforms.wDust.value);
      const strength = sunUp * onScreen * (1 - skyMood.dark) * (1 - 0.85 * skyMood.cover) * (0.25 + 0.75 * skyMood.gold + 0.7 * haze);
      rayStrength.value = Math.min(1.2, strength);
      sunUV.value.set(sunNdc.x * 0.5 + 0.5, 0.5 - sunNdc.y * 0.5);
      raySun.value.copy(skyUniforms.sunColor.value);
    }
    // Heat shimmer: midday sun, hot dry air, near the ground.
    if (s.shimmer) {
      const w = currentWeather();
      const sunY = skyUniforms.sun.value.y;
      const hot = THREE.MathUtils.smoothstep(w.temp, 24, 33);
      const midday = THREE.MathUtils.smoothstep(sunY, 0.5, 0.8);
      const low = 1 - THREE.MathUtils.smoothstep(f.distance, 0.2, 0.6);
      shimmer.value = hot * midday * low * (1 - w.rain) * (1 - w.wet) * (1 - skyMood.cover);
    }
    // The grade: baked again when the moods' weights move.
    if (s.grade && now - lastBake > (storyGrade.look ? 80 : 250)) {
      const weights = moodWeights();
      const story = storyGrade.look !== lastStory.look || Math.abs(storyGrade.amount - lastStory.amount) > 0.01;
      if (story || !lastWeights || MOODS.some((m) => Math.abs(weights[m] - lastWeights![m]) > 0.01)) {
        bakeLut(lutData, weights, storyGrade.look, storyGrade.amount);
        lastStory.look = storyGrade.look;
        lastStory.amount = storyGrade.amount;
        lutTexture.needsUpdate = true;
        lastWeights = weights;
      }
      lastBake = now;
    }
    if (built) {
      if (built.raysNode) built.raysNode.autoUpdate = rayStrength.value > 0.005 || forceGates > 0;
      velocity.autoUpdate = s.aa === "traa" || blur.value > 0.01 || forceGates > 0;
    }
  };

  return {
    /** For ?depurar: `ao.enabled = false` turns the AO off without a reload. */
    ao: aoState,
    get settings() {
      return settings;
    },
    /** Upsampling with the scale left to dynamic resolution (renderScale 0, «Temporal»): scene.ts moves the pass, not the canvas. */
    get upscaling() {
      return settings.renderScale === 0 && settings.aa === "traa" && dense;
    },
    /** Dynamic resolution's share of the canvas for the scene pass (MIN_RENDER_SCALE-1), when `upscaling`. */
    setRenderScale(scale: number) {
      autoScale = THREE.MathUtils.clamp(scale, MIN_RENDER_SCALE, 1);
    },
    /** New switches: the effects after the scene pass are built again (the pass itself stays). */
    setSettings(next: PostSettings) {
      const changed = (Object.keys(next) as (keyof PostSettings)[]).some((k) => next[k] !== settings[k]);
      settings = { ...next };
      if (changed) {
        dropBuilt();
        // The new chain's passes that wait for their moment (glow, shafts,
        // depth of field, AO) are made in the frame the switch was pressed,
        // where a pause is expected, not later in a flash or a story's shot.
        forceGates = 2;
      }
    },
    /**
     * Draws the frame through the effects; false when none has anything to
     * do (the caller then draws straight to the screen).
     */
    render(f: PostFrame) {
      if (!built) built = build();
      restoreTargets();
      update(f);
      const onlyAO = !(settings.bloom || settings.aa !== "off" || settings.grade || settings.cineFx || settings.rays || settings.shimmer);
      drewPass = false;
      if (!built.any || (onlyAO && !aoOn)) {
        overlayTo(scene);
        return false;
      }
      overlayTo(overlayScene);
      built.pipeline.render();
      drewPass = true;
      if (forceGates > 0 && --forceGates === 0) releaseIdle();
      return true;
    },
    /**
     * Prepares the pipelines `target` (the whole scene by default) will need,
     * without drawing (renderer.compileAsync, whose pipelines three creates
     * with createRenderPipelineAsync and whose node builds yield between
     * frames): drawn for the first time later, they no longer stop the frame
     * while the GPU driver compiles them (a storm, a story, a model's first
     * draw). Compiled for the scene pass's own target and outputs, or for the
     * screen when no effect runs, so the pipelines are the ones a frame uses.
     * `reveal` makes hidden things visible for the moment the scene is
     * walked (synchronously, at the call) and gives back how to hide them.
     *
     * While it runs (`warming`) no frame may be drawn: three keeps the pass's
     * target and outputs set on the renderer between the compile's steps,
     * and a frame drawn then goes to the wrong target (seen: the output
     * quad compiled for the glow output too, the depth copied between
     * formats that don't match). scene.ts holds its frames and frameWork
     * its steps meanwhile; so it is used only behind «Cargando» and when the
     * map is idle. `hold` false lets the frames go on (what is compiled stays
     * hidden meanwhile, the caller's part): each frame then starts from the
     * renderer's own target and outputs (render), and `compiling` is set.
     * `written`: called once all its shaders are written and only the driver's
     * work is left (the meshes of `target`, each drawn once): another warm may
     * start then, not before (three keeps one state for the compile under way).
     */
    async warm(target: THREE.Object3D = scene, reveal?: () => () => void, hold = true, into?: { target: THREE.RenderTarget; camera: THREE.Camera; scene?: THREE.Scene } | null, written?: () => void) {
      if (!built) built = build();
      const r = renderer as unknown as { _initialized: boolean; init(): Promise<unknown> };
      if (!r._initialized) await r.init();
      const onlyAO = !(settings.bloom || settings.aa !== "off" || settings.grade || settings.cineFx || settings.rays || settings.shimmer);
      const direct = !built.any || (onlyAO && !aoOn);
      // (Another warm may be between two of its steps, its own outputs still set.)
      restoreTargets();
      const currentTarget = renderer.getRenderTarget();
      const currentMRT = renderer.getMRT();
      let pending: Promise<unknown> = Promise.resolve();
      trackPipelines();
      const progress = { loaded: 0, total: 0 };
      const onProgress = (e: ProgressEvent) => {
        progress.loaded = e.loaded;
        progress.total = e.total;
      };
      if (hold) warming++;
      // Frames drawn while this compile still runs (not held, or past the
      // cap): render() puts the renderer's own target and outputs back first.
      let goingOn = false;
      const goOn = () => {
        if (goingOn) return;
        goingOn = true;
        unheldCount++;
        unheld = { target: currentTarget, mrt: currentMRT };
      };
      if (!hold) goOn();
      // Everything from here to the call's first await runs now: three walks
      // the scene and takes the target before it awaits anything, so the
      // target is put back before any frame can be drawn in between.
      const hide = reveal?.();
      try {
        overlayTo(direct ? scene : overlayScene);
        if (into) {
          // [reflections hook, row 48] For another pass's target (the water's
          // mirror, webgpu/reflections.ts): its format, no outputs, its camera
          // (whose layers say what it draws).
          renderer.setRenderTarget(into.target);
          renderer.setMRT(null);
        } else if (!direct) {
          const size = renderer.getDrawingBufferSize(new THREE.Vector2());
          scenePass.setSize(size.width, size.height);
          // The target set up as the pass's own setup() does before its first
          // frame: made now with three's defaults, its depth stayed 24-bit
          // where the pass reads a 32-bit float one (reversed depth).
          const target = scenePass.renderTarget as THREE.RenderTarget;
          const r2 = renderer as unknown as { reversedDepthBuffer?: boolean; getOutputBufferType(): THREE.TextureDataType };
          target.samples = 0;
          target.texture.type = r2.getOutputBufferType();
          if (r2.reversedDepthBuffer && target.depthTexture) target.depthTexture.type = THREE.FloatType;
          renderer.setRenderTarget(scenePass.renderTarget);
          renderer.setMRT(scenePass.getMRT());
        }
        if (written) whenAsked(renderer, target, written);
        const eye = into?.camera ?? camera;
        // `into.scene`: compiled with that scene's lights and environment
        // (a card bake's own), which are part of the pipelines' keys.
        pending = target === scene ? renderer.compileAsync(scene, eye, null, onProgress) : renderer.compileAsync(target, eye, into?.scene ?? scene, onProgress);
      } finally {
        renderer.setRenderTarget(currentTarget);
        renderer.setMRT(currentMRT);
        hide?.();
      }
      // A cap on the hold: in the storm scene a warm was seen to keep
      // `warming` set for 20 s and more. That has not been seen again; the one
      // stall caught since (2026-12-22, a busy machine) had 107 of 109 done
      // and its last pipelines ~0.1 s old: a long list, not a stuck one. A
      // frozen map is worse than a frame drawn while a
      // compile still runs, so frames go on after WARM_HOLD_MS (the compile
      // itself goes on, and `took` says when it ended).
      let held = hold;
      const release = () => {
        if (!held) return;
        held = false;
        warming--;
        goOn();
      };
      const started = performance.now();
      let stall: (typeof warmStalls)[number] | null = null;
      const cap = setTimeout(() => {
        const now = performance.now();
        stall = {
          target: target.name || target.type,
          loaded: progress.loaded,
          total: progress.total,
          pending: [...pipelinesPending.values()].map((q) => `${q.label} (${Math.round(now - q.at)} ms)`),
          at: Math.round(now),
          took: 0,
        };
        if (warmStalls.length < 10) warmStalls.push(stall);
        console.warn(`post.warm: still compiling after ${WARM_HOLD_MS} ms; frames go on`, JSON.stringify(stall));
        renderer.setRenderTarget(currentTarget);
        renderer.setMRT(currentMRT);
        release();
      }, WARM_HOLD_MS);
      try {
        // Left half way (stopCompiles): nothing more to wait for.
        await pending.catch((e: unknown) => {
          if (!closed) throw e;
        });
      } finally {
        clearTimeout(cap);
        if (stall) (stall as (typeof warmStalls)[number]).took = Math.round(performance.now() - started);
        // three put the pass's outputs back after each step it compiled:
        // undone here too when frames went on (what runs next, a bake or the
        // road mask in a budgeted step, would draw to them). Not under another
        // warm still writing its shaders: the last one does it.
        if (held || (goingOn && unheldCount === 1)) {
          renderer.setRenderTarget(currentTarget);
          renderer.setMRT(currentMRT);
        }
        release();
        if (goingOn && --unheldCount === 0) unheld = null;
      }
    },
    /** Warms that ran past WARM_HOLD_MS, and what they waited for. */
    warmStalls,
    /**
     * While a warm lets frames go on (warm's `hold` false), three puts the
     * pass's outputs back after each step it compiles (its _finishPreCompile
     * restores the MRT taken at the call): a frame calls this before it
     * draws anything (the road mask, bakes, the scene), so it starts from
     * the renderer's own target and outputs. Seen without it: every other
     * target's pipelines made for the pass's outputs, and failing.
     */
    restore: () => restoreTargets(),
    /** A warm that lets frames go on is compiling (budgeted building that draws, card bakes, waits for it). */
    get compiling() {
      return unheldCount > 0;
    },
    /** A warm (compileAsync) is under way: draw nothing until it ends. */
    get warming() {
      return warming > 0;
    },
    /**
     * The next frame runs every effect's passes that wait for their moment
     * (glow, depth of field, motion blur, light shafts, AO) at their present
     * strengths, so their pipelines are made then, in a frame chosen for it,
     * rather than in a lightning flash or a story's first shot.
     */
    warmPasses() {
      forceGates = 2;
    },
    /**
     * (Perf package 1 hook, for package 5's `post.depth()`.) The scene pass's
     * depth of the last frame drawn through the effects, or null when the
     * last frame went straight to the screen: webgpu/models.ts's occlusion
     * test reads it. At the pass's own size (below the canvas when
     * upsampling, «Reescalado»), drawn with TRAA's jitter (under a pixel).
     */
    depth(): THREE.Texture | null {
      return drewPass ? (scenePass.getTexture("depth") as THREE.Texture) : null;
    },
    /** More frames wanted: TRAA settling after a move, or the film's grain running. */
    wantsFrame() {
      return (settings.aa === "traa" && settle > 0 && !!built?.any) || (film.value > 0.01 && film.value < 0.99);
    },
    /** ?depurar: show one of the pass's pictures as it is ("color", "glow", "velocity"), or null for the effects. */
    show(name: "color" | "glow" | "velocity" | null) {
      if (!built) return;
      built.pipeline.outputNode = name === "color" ? color : name === "glow" ? vec4(glow.r.mul(10)) : name === "velocity" ? vec4((abs as N)((velocity as N).sample(uv()).xy).mul(50), 0, 1) : built.output;
      built.pipeline.needsUpdate = true;
    },
    /** For ?depurar and the benchmarks. */
    debug: () => ({ settings, aoOn, film: film.value, lens: [focus.value / METER, focusRange.value / METER, soft.value], blur: blur.value, rays: rayStrength.value, shimmer: shimmer.value, weights: lastWeights, settle, passScale, upscale: !!built?.upscale, bloomOn }),
    dispose() {
      closed = true;
      dropBuilt();
      velocity.dispose?.();
      scenePass.dispose();
      lutTexture.dispose();
      overlayTo(scene);
      overlayPass.dispose();
    },
  };
}

export type Post = ReturnType<typeof createPost>;
