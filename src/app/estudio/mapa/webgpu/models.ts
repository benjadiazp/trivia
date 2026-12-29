// The 3D models (models.ts's list): the GPU picks what to draw. Every copy (its place, facing, size) lives
// in a storage buffer, written again only when the copies change (`set`) or,
// for the few that move, their own stretch of it each frame. A compute pass
// then tests each copy against the view, picks its level of detail by
// distance and appends it to that model's list for the level; a second pass
// writes each list's length into the arguments of an indirect draw. So the
// CPU does no work per copy per frame, and nothing waits on the GPU.
//
// Levels load when the GPU first asks for them: it marks the (model, level)
// pairs it wanted, and that small buffer is read back a few times a second.
// Until a level is there, its copies use a lighter one that is.
//
// Past the last level, as in models.ts: a copy is a card (impostors.ts,
// baked on this renderer when the model's lightest level arrives) out to
// IMPOSTOR_RANGE, else a house's plain block with the facade (blocks.ts) out
// to STAND_IN_RANGE: two more lists per model in the same pass.
//
// Differences from models.ts: no shared cap per level (the nearest
// 120 / 1500 / 12000): the level is chosen by distance alone.
import * as THREE from "three/webgpu";
import {
  Fn,
  If,
  atomicAdd,
  atomicLoad,
  atomicOr,
  atomicStore,
  asin,
  atan,
  attribute,
  cameraPosition,
  cross,
  float,
  floor,
  fract,
  select,
  smoothstep,
  mix,
  normalWorld,
  instanceIndex,
  int,
  ivec2,
  mat3,
  mat4,
  normalGeometry,
  normalize,
  normalLocal,
  tangentLocal,
  positionGeometry,
  positionLocal,
  renderGroup,
  screenCoordinate,
  storage,
  texture,
  textureLoad,
  uint,
  uniform,
  uniformArray,
  uv,
  varying,
  vec2,
  vec3,
  vec4,
  max,
} from "three/tsl";
import { modelLoader, pictureLoader } from "../gltf";
import CARDS from "@/data/cards.json";
import { BUDGET } from "../memory";
import { WARM_CAST, WARM_FADE, WARM_FIRST, WARM_KNOWN, WARM_LATER, WARM_NOW, WARM_STORY } from "../sceneWarm";

/** A card baked offline (scripts/bake-cards.mjs): its KTX2, tile (normal budget), size and middle (metres). */
type OfflineCard = { file: string; tile: number; size: number; middle: number; from: string };
import { IMPOSTOR_RANGE, MODELS, LEVELS, PALM_CARDS, PALM_LEVELS, STAND_IN, STAND_IN_RANGE, TRIANGLE_BUDGET, lodScale, sizeFactor, type ModelInstance } from "../models";
import { COLS, ELEVATIONS, ROWS, bakeDepth, bakeImpostorSteps, bakeLight, cardShade, cardTile, type Impostor } from "../impostors";
import { runAll, type FrameWork, type WorkHandle } from "../frameWork";
import { onMasonryMaps } from "../masonry";
import { CAST_LAYER, type CastBoxes } from "./shadows";
import { facade } from "./blocks";
import { bundleTint, cardCode, cardColours, cardDress, dressAlbedo, dressCode, dressable, kitOf, lookOfCode, zoneOf } from "./dress";
import { kitPart, kitShown } from "./kit";
import { sewSteps } from "./garments";
import { baseOf } from "../aliases";
import { u } from "./common";
import { PROCEDURAL } from "../buildings";
import { animTexture, animTime, clipClock, clipState, gaitOf, type AnimData, type AnimTextures } from "../animation";
import { LEG_JOINTS, type Legs } from "../mixamo";
import { LOOKERS, LOOK_ROWS, createGaze, gazeRig, type Rig } from "../gaze";
import { OFF_MIDDLE, boneStaff } from "../staff";
import { METER } from "../units";
import { likeNodeMaterial, masonryNodeMaterial, standardNodeMaterial } from "./materials";
import { snowLies } from "./weather";
import { HOISTED, SAIL_DEEP, YARD, fillSails, frondGreen, plantSway, setSail, windMove, type WindMove } from "./sway";
import { reflectUniforms } from "./reflections";
import { weatherNodes } from "./weather";
import { giCardFactor, withGi } from "./gi"; // [gi hook, row 48]

type Part = { geometry: THREE.BufferGeometry; material: THREE.Material; local: THREE.Matrix4 };
// One draw: a part of a model at a level, drawn from that level's list.
// `seen`: when the GPU last drew copies with it (read back), in seconds.
/** `ready`: its shader is built (drawn before that, it was built inside the frame). */
type Draw = { mesh: THREE.Mesh; counter: number; tris: number; seen: number; ready: boolean };
type Level = { parts: Part[]; draws: Draw[]; anim?: AnimData; texture?: THREE.DataTexture };

const MAX_MODELS = 1024;
const MAX_DRAWS = 8192;
// Room for copies made at once: ~200 bytes a copy, ~50 MB of GPU buffers.
// Growing past it (resize) once made every pass and material anew, a frame
// of 1.0-1.8 s switching to 30 E.C.; now the shaders stay and only the
// buffers they read are swapped (`bind`).
const MIN_CAPACITY = 262144;
const CAPACITY_STEP = 65536;
// Slots kept at least for the still copies that come and go with the camera
// (the plants): over Nazaret they go from 1,400 to 14,000 in a few seconds,
// and with 4,096 the whole list was laid out again on the way.
const LOOSE_ROOM = BUDGET.tier === "low" ? 8192 : 16384;
const L = LEVELS.length;
// The lists per model: the levels, then the cards (CARD), then the stand-ins (STAND).
const CARD = L;
const STAND = L + 1;
// Smooth levels (package 6): a copy within BAND of the way below a level's
// limit is drawn by that level and by the next (or its card) at once, each
// on a dithered share of the pixels, the same pattern for both and
// complementary, so one dissolves into the other as the copy goes through
// the band instead of popping at the limit. Those copies go into the fade
// draws (slot FADE + level), a second draw of each part whose material
// discards the pixels not its own: the plain draws keep no discard (it
// costs Apple's GPUs their hidden-surface removal). A list entry carries,
// above the copy's index, how far through the band it is (7 bits, 0: not
// fading) and whether this draw is the nearer level or the farther one.
const FADE = L + 2;
const VIEW_LISTS = FADE + L;
// With shadow maps (shadows.ts), more lists per model: per cascade, the
// copies whose shadow falls in that cascade's map, by the level that casts.
// Cascade c casts with level c or a lighter one (its texels are larger than
// what the finer levels add), so it has the lists of levels c to L - 1.
const CAST_CASCADES = 3;
const CAST_FROM = Array.from({ length: CAST_CASCADES }, (_, c) => VIEW_LISTS + c * L - (c * (c - 1)) / 2);
const CAST_LISTS = CAST_FROM[CAST_CASCADES - 1] + L - (CAST_CASCADES - 1) - VIEW_LISTS;
// three's AttributeType.STORAGE (renderers/common/Constants.js, not exported).
const STORAGE_BUFFER = 3;
const BAND = 0.1;
// How far ahead of a level's limit it is asked for (its distance times this).
const PREFETCH = BUDGET.tier === "low" ? 1.25 : 1.5;
const ENTRY = 0xffffff;
// ?fundido=0: the levels switch at their limits as before (to compare).
const FADES = typeof location === "undefined" || new URLSearchParams(location.search).get("fundido") !== "0";
// What the GPU asks for, per model: each level, then its card (slot L),
// then each level's fade draw shown (L + 1 + level; FADE), then (with
// shadow maps) each cast list a copy is about to come into.
const WANTS = 2 * L + 1;
// In the loaded mask: the model's card draw is shown (a copy fades into it only then).
const CARD_SHOWN = VIEW_LISTS;
// In the loaded mask too: the model is the date palm, whose levels end nearer (models.ts PALM_LEVELS, PALM_CARDS).
const PALM = 1 << (CARD_SHOWN + 1);
// And there, a bit a level: its draws are shown in this frame (a copy changes level only into those).
const LEVEL_SHOWN = CARD_SHOWN + 2;
// And a bit a cast list (from VIEW_LISTS on), the same for the shadow maps' draws.
const CAST_SHOWN = LEVEL_SHOWN + L;
const REFLECTS = 1 << (CAST_SHOWN + CAST_LISTS);
// What the GPU asks of a level (bits): its file, and its draws shown.
const ASK_LOAD = 1;
const ASK_SHOW = 2;
// A spare bit on level zero. A distant stand-in can appear only
// in a reflection and shouldn't wake the full-detail model.
const ASK_STAND = 4;
// A copy's flags (info.w).
const SHOWN = 1;
const PLAIN = 2;
const CLIP = 4;
const RIDE = 8;
const flagsOf = (inst: ModelInstance) =>
  (inst.visible === false ? 0 : SHOWN) | (inst.stretch && !inst.varied ? 0 : PLAIN) | (inst.clip && MODELS[inst.model].anim ? CLIP : 0) | (inst.ride ? RIDE : 0);


// Typed loosely: TSL's node types don't follow chained calls well.
type N = any;

/** The stand-in for a kind's bones (animation.ts halfTexture: read by the texel, unfiltered). */
const noBones = new THREE.DataTexture(new Uint16Array(4), 1, 1, THREE.RGBAFormat, THREE.HalfFloatType, undefined, undefined, undefined, THREE.NearestFilter, THREE.NearestFilter);
noBones.needsUpdate = true;
/**
 * A picture's coordinates in full numbers: the lighter levels of some people
 * have them in 16 bits and of others in 32, and a pipeline takes one or the
 * other. The same values once read.
 */
const wideUv = (g: THREE.BufferGeometry) => {
  const at = g.getAttribute("uv");
  if (!at?.normalized) return;
  const wide = new Float32Array(at.count * 2);
  for (let i = 0; i < at.count; i++) {
    wide[i * 2] = at.getX(i);
    wide[i * 2 + 1] = at.getY(i);
  }
  g.setAttribute("uv", new THREE.BufferAttribute(wide, 2));
};

export function createGpuModels(
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  renderer: THREE.WebGPURenderer,
  /** `quiet`: nothing has changed, only a read-back is wanted. */
  requestRender: (quiet?: boolean) => void,
  work?: FrameWork,
  /** Compiles pipelines off the frame (scene.ts post.warm): the view's, or into a card bake's target. */
  // `turn`: sceneWarm.ts WARM_FIRST and the rest; a function is asked when a turn is picked.
  warm?: (object: THREE.Object3D, into?: { target: THREE.RenderTarget; camera: THREE.Camera; scene: THREE.Scene }, turn?: number | (() => number)) => Promise<unknown>,
  /** Shadow maps are drawn (shadows.ts): lists and draws of their own per cascade. */
  casts = false
) {
  const S = VIEW_LISTS + (casts ? CAST_LISTS : 0);
  const W = WANTS + (casts ? CAST_LISTS : 0);
  const isFade = (slot: number) => slot >= FADE && slot < VIEW_LISTS;
  const group = new THREE.Group();
  /** The copies' origin (originNode): the group stands here. */
  const originAt = new THREE.Vector3();
  /**
   * What the places in `posYaw` are measured from (x and z, whole units: 10
   * km each), near where the camera was when the list was placed. A 32-bit
   * number at Roma, 2,300 km from the map's middle, moves in steps of 15 cm:
   * from there the people were cut into blocks of that size. Measured from
   * here they are right to a millimetre or so round the camera. The list is
   * placed again when the camera comes down far from it (update).
   */
  const frameAt = new THREE.Vector3();
  const frameC: N = uniform(frameAt);
  const FRAME_REACH = 8;
  /** originAt as the places are measured. */
  const originRel = new THREE.Vector3();
  // The towns' still copies stand on the ground as high as it was drawn when
  // they were last set on it (towns.ts). Zooming draws it higher or lower at
  // once (scene.ts setRelief): until they are set on it again their heights
  // are scaled by the change, in the shaders. Such a copy has its scale and
  // its radius below zero.
  type OnTowns = { count: number; relief: number };
  let onTowns: OnTowns = { count: 0, relief: 1 };
  let stoodAt = 1;
  let reliefNow = 1;
  const standC: N = uniform(1);
  scene.add(group);
  const levels = new Map<string, (Level | "loading" | "failed")[]>();
  const modelIndex = new Map<string, number>();
  const modelNames: string[] = [];
  const indexOf = (model: string) => {
    let i = modelIndex.get(model);
    if (i === undefined) {
      i = modelNames.length;
      if (i >= MAX_MODELS) throw new Error("too many models");
      modelIndex.set(model, i);
      if (model === "date-palm") {
        loadedMask.array[i] |= PALM;
        loadedDirty = true;
      }
      if (reflects(model)) {
        loadedMask.array[i] |= REFLECTS;
        loadedDirty = true;
      }
      modelNames.push(model);
    }
    return i;
  };

  /** The copies that may carry a tint (models.ts `tint`): the houses. */
  const tintable = (model: string) => model.startsWith("house-");

  /** [reflections hook, row 48] Which models the mirror draws: the houses, the great buildings, walls and gates, the boats and ships (not people, animals or trees). */
  const reflects = (model: string) => MODELS[model]?.kind === "hero" || /^(house|rahab-house|wall-|city-gate|fishing-boat|merchant-ship|tent)/.test(model);

  // --- Per model and per draw: small, fixed-size buffers ----------------------------
  const counts = new THREE.StorageBufferAttribute(new Uint32Array(MAX_MODELS * S), 1);
  const wanted = new THREE.StorageBufferAttribute(new Uint32Array(MAX_MODELS * W), 1);
  const loadedMask = new THREE.StorageBufferAttribute(new Uint32Array(MAX_MODELS), 1);
  const offsets = new THREE.StorageBufferAttribute(new Uint32Array(MAX_MODELS), 1);
  const drawCounter = new THREE.StorageBufferAttribute(new Uint32Array(MAX_DRAWS), 1);
  const args = new THREE.IndirectStorageBufferAttribute(new Uint32Array(MAX_DRAWS * 5), 5);
  // Per draw of a model's part: its transform (rows 0-3), inverse (4-7),
  // normal matrix (8-10, padded), then list start, where its kind's rows are
  // (kindRow) and 1 for smooth poses between frames (row 12).
  const DRAW_ROWS = 13;
  // After the draws, what tells one kind of person or beast from another in
  // the shader (kindRow): in numbers read there, not in its text, so all of
  // them are drawn with one pipeline a level of detail. As text, each kind
  // had its own, 0.15-0.4 s of the GPU driver each, and a story's step waited
  // for them all.
  const MAX_KINDS = 512;
  const KIND_ROWS = 4;
  const KINDS_AT = MAX_DRAWS * DRAW_ROWS;
  const drawData = new THREE.StorageBufferAttribute(new Float32Array((KINDS_AT + MAX_KINDS * KIND_ROWS) * 4), 4);
  const drawStore: N = storage(drawData, "vec4", KINDS_AT + MAX_KINDS * KIND_ROWS).toReadOnly();
  const kindRows = new Map<string, number>();
  /**
   * The rows of a kind, written once: [walk's first row, its frames, idle's
   * first row, its frames], [idle's seconds, its colours (dress.ts zoneOf),
   * 1: feet on hills], then each bone's part of the body (makeIk), 4 bits
   * each, 4 bones to a number (exact in a float), 32 bones.
   */
  const kindRow = (data: AnimData, texture: THREE.DataTexture, model: string) => {
    const zone = dressable(model) ? zoneOf(model) : -1;
    const key = `${texture.id}|${zone}`;
    let row = kindRows.get(key);
    if (row === undefined) {
      if (kindRows.size >= MAX_KINDS) throw new Error("too many kinds of people");
      row = KINDS_AT + kindRows.size * KIND_ROWS;
      kindRows.set(key, row);
      const walk = data.clips.walk;
      const idle = data.clips.idle ?? walk;
      const groups = (texture.userData.legs as Legs | undefined)?.groups;
      const packs = Array.from({ length: 8 }, (_, w) => (groups ?? []).slice(w * 4, w * 4 + 4).reduce((sum, g, b) => sum + g * 2 ** (4 * b), 0));
      (drawData.array as Float32Array).set([walk.start, walk.frames, idle.start, idle.frames, idle.seconds, zone, groups ? 1 : 0, 0, ...packs], row * 4);
      drawData.needsUpdate = true;
    }
    return row;
  };
  const writeDraw = (d: number, mesh: THREE.Mesh) => {
    const a = drawData.array as Float32Array;
    const o = d * DRAW_ROWS * 4;
    const ud = mesh.userData;
    if (ud.local) {
      a.set((ud.local as THREE.Matrix4).elements, o);
      a.set((ud.localInverse as THREE.Matrix4).elements, o + 16);
      const n = (ud.localNormal as THREE.Matrix3).elements;
      for (let c = 0; c < 3; c++) {
        a[o + 32 + c * 4] = n[c * 3];
        a[o + 33 + c * 4] = n[c * 3 + 1];
        a[o + 34 + c * 4] = n[c * 3 + 2];
      }
    }
    a[o + 48] = ud.listBase;
    if (ud.anim) {
      a[o + 49] = ud.anim.kind;
      a[o + 50] = ud.anim.smooth ? 1 : 0;
    }
    drawData.needsUpdate = true;
  };
  const draws: Draw[] = [];

  // --- Per copy: grown when the copies outnumber them --------------------------------
  let capacity = 0;
  let posYaw!: THREE.StorageBufferAttribute; // x, y, z, yaw
  let scaleStretch!: THREE.StorageBufferAttribute; // scale (world), stretch x, y, z
  // Lean forward and sideways (radians; models.ts `tilt`), then the tint of
  // its plaster and of its roof (models.ts packTint; 0: none): the tint
  // rides in the lean's buffer, not one more (the vertex stage of an
  // animated material binds 7 of the 8 storage buffers allowed).
  let tilts!: THREE.StorageBufferAttribute;
  // radius, distance scale, model, flags (SHOWN, PLAIN: not stretched, CLIP:
  // plays its own clip). Flags, not more buffers: a compute stage may bind
  // only 8 storage buffers everywhere (Apple GPUs allow 10).
  let info!: THREE.StorageBufferAttribute;
  let animState!: THREE.StorageBufferAttribute; // animation.ts: animated, walk phase, idle offset, walking
  // A clip played once (animation.ts clipState): first row, frames, seconds,
  // start. Written from the CPU only (the gait pass owns animState).
  let play!: THREE.StorageBufferAttribute;
  let list!: THREE.StorageBufferAttribute; // S lists of `capacity`, each split by model
  // The gait, kept on the GPU (animation.ts gaitOf): where each copy was last
  // frame (x, z, known), and, when the copies change, where each one was in
  // the old list (or none) and the state a new one starts with.
  let lastPos!: THREE.StorageBufferAttribute;
  let previous!: THREE.StorageBufferAttribute;
  let startState!: THREE.StorageBufferAttribute;
  let spare!: { anim: THREE.StorageBufferAttribute; pos: THREE.StorageBufferAttribute };
  let vertex!: { pos: N; scale: N; tilt: N; anim: N; play: N; list: N };
  /** posYaw, for the passes that write the driven copies' places (webgpu/crowd.ts). */
  let driving!: N;
  let passes!: { reset: N; cull: N; args: N; gait: N; carry: N; settle: N; ikReset: N; ikPick: N; ikLook: N; ikSolve: N };
  // This frame's compute passes, one array kept (a new one per frame was garbage).
  const frameList: N[] = [];
  // Copies driven from outside (#13, crowds on the GPU): passes that write
  // their places into posYaw, run each frame after the carry and before the
  // gait and the cull; and who wants to know each placement's slots.
  // A pass, or a function giving this frame's passes (null: none), called
  // right before the dispatch: it can hand over the time since it last ran
  // (webgpu/crowd.ts), so a frame that dispatches twice (set() then the
  // frame's own update) doesn't step twice.
  const drivenPasses: (N | (() => N[] | null))[] = [];
  const placedListeners = new Set<(slotOf: (inst: ModelInstance) => number) => void>();
  // Passes that start later than the first frame (the walks and what
  // carries them to a new list, the feet on hills, the occlusion pyramid)
  // are compiled off
  // the frame first (renderer.compileComputeAsync) and run once that is
  // done: compiled in the frame that first ran them, they stopped it while
  // the driver compiled, at whatever distance people or the pyramid first
  // came in (package 6, plans/performance-assessment.md). None may run
  // before: three has no pipeline to give until the compile ends, and the
  // frame threw (a story opened on a fresh page, five frames lost).
  let ikCompiled = false;
  let hizCompiled = false;
  const compileOff = (nodes: N[], done: () => void) => {
    void renderer
      .compileComputeAsync(nodes)
      .catch(() => {})
      .finally(done);
  };
  const strides = new THREE.StorageBufferAttribute(new Float32Array(MAX_MODELS).fill(1.4), 1);
  // Buffers that are made anew when they grow, and every shader node that
  // reads them. A storage array has no length in the shader, and three looks
  // up a node's buffer at each draw and dispatch (Bindings.js: another
  // attribute, a new bind group), so a grown buffer is only handed to its
  // nodes: no pass, material or pipeline is made again.
  const bound: [() => THREE.StorageBufferAttribute, N][] = [];
  /** A node reading the buffer `of` gives now, and any that takes its place (rebind). */
  const bind = (of: () => THREE.StorageBufferAttribute, type: string): N => {
    const node: N = storage(of(), type as never, of().count);
    bound.push([of, node]);
    return node;
  };
  const rebind = () => {
    for (const [of, node] of bound) node.value = of();
  };
  // The buffers a larger one replaced: destroyed a few frames after it, once
  // no frame under way reads them. Left to the garbage collector they stayed
  // for good (2026-12-23). Their arrays are let go too: a hidden draw's
  // bindings keep the old attribute until it is next drawn.
  let retired: { buffers: THREE.StorageBufferAttribute[]; frames: number }[] = [];
  const retire = (buffers: THREE.StorageBufferAttribute[]) => retired.push({ buffers, frames: 3 });
  const releaseRetired = (all = false) => {
    if (!retired.length) return;
    for (const r of retired)
      if (all || --r.frames <= 0)
        for (const b of r.buffers) {
          b.dispose();
          b.array = new Float32Array(4);
        }
    retired = all ? [] : retired.filter((r) => r.frames > 0);
  };

  const eye = uniform(new THREE.Vector3());
  const planes = uniformArray(Array.from({ length: 6 }, () => new THREE.Vector4()), "vec4");
  const pixels = uniform(1000);
  const far = uniform(1000);
  // (The palms' own after the rest's: `limits` picks.)
  const until = uniformArray([...LEVELS.map((l) => l.until), ...PALM_LEVELS], "float");
  const lod = uniform(1);
  // Eased down while the frame draws more than TRIANGLE_BUDGET (read back),
  // back up when well under it.
  let budgetBias = 1;
  let lodNow = 0;
  const dt = uniform(0);
  // Shadows (shadows.ts): where they fall (away from the key light), how far
  // a copy's shadow reaches per metre of its size, and out to what distance
  // from the camera a copy can cast into the view (0: no shadows).
  const sweepDir = uniform(new THREE.Vector3(0, -1, 0));
  const sweepPer = uniform(0);
  const sweepFar = uniform(0);
  // The cascades' maps this frame: each one's middle and half its side, the
  // light's right and up (shared), and each map's texels a side.
  const castBox = uniformArray(Array.from({ length: CAST_CASCADES }, () => new THREE.Vector4(0, 0, 0, 0)), "vec4");
  const castRight = uniform(new THREE.Vector3(1, 0, 0));
  const castUp = uniform(new THREE.Vector3(0, 0, 1));
  const castSize = uniformArray(new Array(CAST_CASCADES).fill(1024), "float");
  const firstMoving = uniform(0, "uint");

  // --- Feet on hills (the hybrid animation; plans/estudio.md) -----------------------
  // The clips are baked on flat ground. For the people nearest the camera,
  // each frame a compute pass works out from the clip's own pose where its
  // feet would land, and how the ground there differs: the hips go down by
  // the lower foot's step, each leg bends to its foot's ground (two-bone
  // IK, the knee kept in the clip's plane), a planted foot tilts to the
  // slope and the body leans into a climb. The result is a rigid
  // correction per part of the body (10 groups: hips, both legs' thigh, shin
  // and foot, the rest above the hips, neck, head), which the vertex stage puts in
  // front of the baked bone matrices: with no correction a person is drawn
  // exactly as before. The Mixamo family's joints are known from the retarget
  // (mixamo.ts LEG_JOINTS), the Meshy people's from their bones
  // (animation.ts legsOfBones); not on the phones.
  const IK_SLOTS = 96;
  // Per slot: 10 groups × 3 rows, then two rows of measures (?depurar).
  const IK_GROUPS = 10;
  const IK_ROWS = IK_GROUPS * 3 + 2;
  const LEG_J = LEG_JOINTS.length;
  // Per model: [first row, walk frames, idle frames, idle seconds], [ankle at rest, ready].
  const LEG_HEAD = 2;
  // Room for the walk and idle rows of ~55 people (329 rows of 7 joints at most each).
  const LEG_CAP = 1 << 17;
  // Out to this far from the camera (metres), eased out over the last 10.
  const IK_FAR = 45;
  const FOOT_SIDE = 256;
  const ikOn = uniform(1);
  // Those who look at something (gaze.ts): the first slots are theirs, filled
  // from here, so whoever plays a clip of its own can look too.
  const lookRows = Array.from({ length: LOOKERS * LOOK_ROWS }, () => new THREE.Vector4());
  const looks = uniformArray(lookRows, "vec4");
  const looking = uniform(0, "uint");
  // ?depurar: metres added to the left and right foot's ground, to see the legs follow.
  const footTest = uniform(new THREE.Vector2());
  // How much more one leg may bend than the other while walking (metres; ?depurar footCap).
  const legCap = uniform(0.2);
  const legs = new THREE.StorageBufferAttribute(new Float32Array((MAX_MODELS * LEG_HEAD + LEG_CAP) * 4), 4);
  let legsUsed = 0;
  const legsReady = new Set<number>();
  const gazeRigs = new Map<number, Rig>();
  // [count, then each chosen copy's index | model << 20] (copies stay under 2^20).
  const ikSlots = new THREE.StorageBufferAttribute(new Uint32Array(1 + IK_SLOTS), 1);
  const ikOut = new THREE.StorageBufferAttribute(new Float32Array(IK_SLOTS * IK_ROWS * 4), 4);
  const ikRead: N = storage(ikOut, "vec4", IK_SLOTS * IK_ROWS).toReadOnly();
  // The ground round the camera (scene.ts setFootGround): heights as drawn
  // (world units, relief included) on a grid from (x0, z0) by (dx, dz),
  // each cell split as the terrain's (crowdGround.ts).
  const footHeights = new THREE.StorageBufferAttribute(new Float32Array(FOOT_SIDE * FOOT_SIDE), 1);
  // (Its corner as the copies' places are measured, frameAt.)
  const footPatch = uniform(new THREE.Vector4());
  const footFrom = new THREE.Vector2();
  const footSize = uniform(new THREE.Vector2());
  // The free clock, for the idle's frame in a compute pass (the vertex
  // stage's node follows the render).
  const animTimeC = uniform(0);
  /** A person's leg joints at its walk and idle rows, into `legs` (once per model). */
  const legsAt = new WeakMap<THREE.DataTexture, { base: number; rig?: Rig }>();
  const addLegs = (m: number, data: AnimData, tex: THREE.DataTexture) => {
    const L = tex.userData.legs as Legs | undefined;
    const walk = data.clips.walk;
    const idle = data.clips.idle ?? walk;
    // Not on the phones: no person has legs, so none of the passes run.
    if (!L || !walk || legsReady.has(m) || BUDGET.tier === "low") return;
    const rows = walk.frames + idle.frames;
    // An alias walks on its base's legs: the same rows.
    let shared = legsAt.get(tex);
    if (shared === undefined && legsUsed + rows * LEG_J > LEG_CAP) return;
    const a = legs.array as Float32Array;
    const base = shared?.base ?? MAX_MODELS * LEG_HEAD + legsUsed;
    const copy = (start: number, frames: number, to: number) => a.set(L.joints.subarray(start * LEG_J * 4, (start + frames) * LEG_J * 4), (base + to * LEG_J) * 4);
    if (shared === undefined) {
      copy(walk.start, walk.frames, 0);
      copy(idle.start, idle.frames, walk.frames);
      legs.addUpdateRange(base * 4, rows * LEG_J * 4);
      legsUsed += rows * LEG_J;
      const image = tex.image as { data: Uint16Array; width: number };
      shared = { base, rig: L.upper && gazeRig(image.data, image.width / 3, L.upper) };
      legsAt.set(tex, shared);
    }
    if (shared.rig) gazeRigs.set(m, shared.rig);
    a.set([base, walk.frames, idle.frames, idle.seconds, L.restAnkle, 1, 0, 0], m * LEG_HEAD * 4);
    legs.addUpdateRange(m * LEG_HEAD * 4, LEG_HEAD * 4);
    legs.needsUpdate = true;
    legsReady.add(m);
  };

  // --- Occlusion (Hi-Z): a pyramid of the last frame's depth --------------------------
  // webgpu/post.ts's scene pass leaves its depth (reversed: 1 near, 0 far
  // and sky). Before the cull, compute passes fold it into a pyramid in one
  // storage buffer, each level keeping the farthest depth (the least) of
  // 2×2 texels of the one below; level 0 is half the depth's size. The cull
  // then tests each copy against the few texels its box covers. A frame
  // late: the camera of the frame that drew it is kept with it, and a jump
  // of the camera, or a frame drawn without the effects, skips the test.
  const HIZ_LEVELS = 14;
  const hizOn = uniform(0);
  /** 1 while the cull runs for the water's mirror (cullFor). */
  const mirrored = uniform(0);
  const lastViewProj = uniform(new THREE.Matrix4());
  const hizSize = uniform(new THREE.Vector2(1, 1));
  // Per level: start in the buffer, width, height.
  const hizLevels = uniformArray(Array.from({ length: HIZ_LEVELS }, () => new THREE.Vector4(0, 1, 1, 0)), "vec4");
  let pyramid = new THREE.StorageBufferAttribute(new Float32Array(4), 1);
  const hiz = (() => {
    let depthTex: THREE.Texture | null = null;
    let key = "";
    let built: N[] = [];
    // The depth and camera of the frame just drawn (afterRender), for the next cull.
    let fresh: THREE.Texture | null = null;
    const viewProj = new THREE.Matrix4();
    // The passes are made once, their sizes in uniforms: a new size (dynamic
    // resolution) only changes numbers, no new pipelines.
    let src: N = null;
    const make = (tex: THREE.Texture, width: number, height: number) => {
      const levels: { start: number; w: number; h: number }[] = [];
      let w = Math.ceil(width / 2);
      let h = Math.ceil(height / 2);
      let total = 0;
      for (let l = 0; l < HIZ_LEVELS; l++) {
        levels.push({ start: total, w, h });
        total += w * h;
        w = Math.max(1, Math.ceil(w / 2));
        h = Math.max(1, Math.ceil(h / 2));
      }
      if (total > pyramid.count) {
        // Filled again whole before the cull reads it, in this same frame.
        retire([pyramid]);
        pyramid = new THREE.StorageBufferAttribute(new Float32Array(Math.ceil(total * 1.25)), 1);
        rebind();
      }
      levels.forEach((lv, l) => (hizLevels.array[l] as THREE.Vector4).set(lv.start, lv.w, lv.h, 0));
      hizSize.value.set(width, height);
      if (!built.length) {
        const out: N = bind(() => pyramid, "float");
        src = texture(tex);
        built = levels.map((_, l) =>
          Fn(() => {
            const lv: N = hizLevels.element(l);
            const lw: N = uint(lv.y);
            const i = instanceIndex;
            const x: N = int(i.mod(lw));
            const y: N = int(i.div(lw));
            const far2: N = float(1).toVar();
            If(i.lessThan(lw.mul(uint(lv.z))), () => {
              for (let k = 0; k < 4; k++) {
                const sx: N = x.mul(2).add(k & 1);
                const sy: N = y.mul(2).add(k >> 1);
                if (l) {
                  const below: N = hizLevels.element(l - 1);
                  const bw: N = int(below.y);
                  const bh: N = int(below.z);
                  far2.assign(far2.min(out.element(uint(sy.min(bh.sub(1)).mul(bw).add(sx.min(bw.sub(1)))).add(uint(below.x)))));
                } else {
                  far2.assign(far2.min((src as N).load(ivec2(sx.min(int(hizSize.x).sub(1)), sy.min(int(hizSize.y).sub(1)))).r));
                }
              }
              out.element(i.add(uint(lv.x))).assign(far2);
            });
          })().compute(1)
        );
        compileOff(built, () => (hizCompiled = true));
      }
      src.value = tex;
      levels.forEach((lv, l) => (built[l].count = lv.w * lv.h));
    };
    return {
      get passes() {
        return built;
      },
      /** After a frame is drawn: its depth (null: not through the effects) and camera. */
      afterRender(tex: THREE.Texture | null) {
        fresh = tex;
        if (tex) viewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      },
      /** Whether this frame's cull can test against the last frame's depth (`jump`: the camera's move since). */
      ready(jump: number) {
        const tex = fresh;
        fresh = null;
        if (!tex || jump > Math.max(0.0005, 0.25 * Math.max(eye.value.y, 1e-4)) || hizOff) return false;
        const img = tex.image as { width: number; height: number };
        const k = `${tex.id}:${img.width}x${img.height}`;
        if (tex !== depthTex || k !== key) {
          depthTex = tex;
          key = k;
          make(tex, img.width, img.height);
        }
        if (!hizCompiled) return false;
        lastViewProj.value.copy(viewProj);
        return true;
      },
    };
  })();
  // ?depurar: `hizOff` turns the test off, to compare.
  let hizOff = false;

  /** The feet on hills' passes on this size of copies: pick the nearest people, then set their feet. */
  const makeIk = (cap: number, cPos: N, cAnim: N, cInfo: N) => {
    const cTilt: N = bind(() => tilts, "vec4");
    const cScale: N = bind(() => scaleStretch, "vec4").toReadOnly();
    const cLegs: N = storage(legs, "vec4", MAX_MODELS * LEG_HEAD + LEG_CAP).toReadOnly();
    const cSlots: N = storage(ikSlots, "uint", 1 + IK_SLOTS).toAtomic();
    const cOut: N = storage(ikOut, "vec4", IK_SLOTS * IK_ROWS);
    const cFoot: N = storage(footHeights, "float", FOOT_SIDE * FOOT_SIDE).toReadOnly();
    const ikReset = Fn(() => {
      atomicStore(cSlots.element(0), looking);
    })().compute(1);
    // Every copy of a person with legs: its slot (1 on) in its lean's third
    // number, which only the houses' tint uses otherwise; 0: drawn as baked.
    const ikPick = Fn(() => {
      const i = instanceIndex;
      const data = cInfo.element(i);
      const m: N = uint(data.z);
      If(cLegs.element(m.mul(LEG_HEAD).add(1)).y.greaterThan(0.5), () => {
        const flags: N = uint(data.w);
        const near: N = cPos.element(i).xyz.add(frameC).sub(eye).length().lessThan(IK_FAR * METER);
        const want: N = ikOn.greaterThan(0.5).and(footSize.x.greaterThan(1.5)).and(flags.bitAnd(SHOWN).notEqual(0)).and(flags.bitAnd(CLIP).equal(0)).and(cAnim.element(i).x.greaterThan(0.5)).and(near);
        const slot: N = uint(0).toVar();
        If(want, () => {
          const at: N = atomicAdd(cSlots.element(0), uint(1));
          If(at.lessThan(IK_SLOTS), () => {
            atomicStore(cSlots.element(at.add(1)), i.bitOr(m.shiftLeft(20)));
            slot.assign(at.add(1));
          });
        });
        const t = cTilt.element(i);
        t.z.assign(float(slot));
      });
    })().compute(cap);

    // Then the lookers', over whatever the pass before gave them.
    const ikLook = Fn(() => {
      const look = looks.element(instanceIndex.mul(LOOK_ROWS));
      const i: N = uint((look as N).x).toVar();
      atomicStore(cSlots.element(instanceIndex.add(1)), i.bitOr(uint(cInfo.element(i).z).shiftLeft(20)));
      cTilt.element(i).z.assign(float(instanceIndex.add(1)));
    })().compute(LOOKERS);

    const ikSolve = Fn(() => {
      const s = instanceIndex;
      const count: N = atomicLoad(cSlots.element(0));
      If(s.lessThan(count.min(uint(IK_SLOTS))), () => {
        const packed: N = atomicLoad(cSlots.element(s.add(1)));
        const i: N = packed.bitAnd(uint(0xfffff));
        const m: N = packed.shiftRight(uint(20));
        const head = cLegs.element(m.mul(LEG_HEAD)).toVar();
        const head1 = cLegs.element(m.mul(LEG_HEAD).add(1));
        const base: N = uint(head.x);
        const st = cAnim.element(i).toVar();
        // The clip's pose as the vertex stage samples it (placeCopy): the
        // walk by its phase, the idle by the clock, blended while starting
        // or stopping; each between two frames.
        const along = (phase: N, frames: N, from: N | number, j: number): N => {
          const f: N = fract(phase).mul(frames);
          const f0: N = floor(f);
          const r0: N = uint(f0).add(uint(from));
          const r1: N = uint(f0.add(1).mod(frames)).add(uint(from));
          const a: N = cLegs.element(base.add(r0.mul(LEG_J)).add(j)).xyz;
          const b: N = cLegs.element(base.add(r1.mul(LEG_J)).add(j)).xyz;
          return mix(a, b, f.sub(f0));
        };
        const w: N = select(st.w.greaterThan(0.99), float(1), select(st.w.greaterThan(0.01), st.w, float(0))).toVar();
        const idlePhase: N = animTimeC.div(head.w).add(st.z);
        const joint = (j: number): N => mix(along(idlePhase, head.z, head.y, j), along(st.y, head.y, 0, j), w).toVar();
        const hips = joint(0);
        const hL = joint(1);
        const kL = joint(2);
        const aL = joint(3);
        const hR = joint(4);
        const kR = joint(5);
        const aR = joint(6);
        // The copy's place (placeCopy without the lean: people stand upright).
        const py = cPos.element(i).toVar();
        const ss = cScale.element(i).toVar();
        const co: N = py.w.cos();
        const sn: N = py.w.sin();
        const kx: N = ss.x.mul(ss.y);
        const ky: N = ss.x.mul(ss.z);
        const kz: N = ss.x.mul(ss.w);
        const toWorld = (q: N): N => vec2(co.mul(q.x).mul(kx).add(sn.mul(q.y).mul(kz)), sn.negate().mul(q.x).mul(kx).add(co.mul(q.y).mul(kz))).add(py.xz);
        const inside: N = float(1).toVar();
        // The ground as drawn at (x, z) in world units.
        const ground = (xz: N): N => {
          const fx: N = xz.x.sub(footPatch.x).div(footPatch.z);
          const fy: N = xz.y.sub(footPatch.y).div(footPatch.w);
          If(fx.lessThan(0).or(fy.lessThan(0)).or(fx.greaterThan(footSize.x.sub(1))).or(fy.greaterThan(footSize.y.sub(1))), () => {
            inside.assign(0);
          });
          const cx: N = fx.clamp(0, footSize.x.sub(1));
          const cy: N = fy.clamp(0, footSize.y.sub(1));
          const xi: N = cx.floor().min(footSize.x.sub(2));
          const yi: N = cy.floor().min(footSize.y.sub(2));
          const u: N = cx.sub(xi);
          const v: N = cy.sub(yi);
          const cols: N = uint(footSize.x);
          const at: N = uint(yi).mul(cols).add(uint(xi));
          const a: N = cFoot.element(at);
          const b: N = cFoot.element(at.add(1));
          const c: N = cFoot.element(at.add(cols));
          const d: N = cFoot.element(at.add(cols).add(1));
          return select(u.add(v).lessThanEqual(1), a.add(b.sub(a).mul(u)).add(c.sub(a).mul(v)), d.add(c.sub(d).mul(u.oneMinus())).add(b.sub(d).mul(v.oneMinus())));
        };
        // Model metres up per world unit of height.
        const perY: N = float(1).div(ky);
        const gc: N = ground(py.xz).toVar();
        // How much to do: near the camera, and only where the copy stands
        // on this ground (not on a raised court, nor on ground changed
        // since the patch was made).
        const dist: N = py.xyz.add(frameC).sub(eye).length().div(METER);
        const off: N = gc.sub(py.y).abs().div(METER);
        const isLooker: N = s.lessThan(looking);
        const lookRow = (r: number): N => looks.element((s as N).min(uint(LOOKERS - 1)).mul(LOOK_ROWS).add(r));
        const look: N = select(isLooker, lookRow(0), vec4(0, 0, 0, 1)).toVar();
        const wgt: N = ikOn.mul(smoothstep(IK_FAR, IK_FAR - 10, dist)).mul(smoothstep(0.3, 0.15, off)).mul(look.w).toVar();
        const rel = (q: N): N => ground(toWorld(q)).sub(gc).mul(perY);
        // Each foot's ground against the middle's (model metres), at most
        // 35 cm: a step or a wall's foot is not climbed by bending a knee.
        const gL0: N = rel(aL.xz).add(footTest.x).clamp(-0.35, 0.35).mul(wgt).toVar();
        const gR0: N = rel(aR.xz).add(footTest.y).clamp(-0.35, 0.35).mul(wgt).toVar();
        // The hips go down by the lower foot's step (up a little for a dip
        // between the feet); the other leg bends, by at most 20 cm more
        // while walking but 2 cm standing: a straight leg 5 cm shorter
        // pushes its knee 15 cm forward, and a long robe skinned to the
        // thighs (the priests') flared out with it. Beyond that, what is
        // left is split: the lower foot stands a little above its ground,
        // the upper one a little in it.
        const cap: N = mix(float(0.02), legCap, w);
        const low: N = gL0.min(gR0);
        const over: N = gL0.max(gR0).sub(low).sub(cap).max(0);
        const drop: N = low.add(over.mul(0.5)).clamp(-0.3, 0.1).toVar();
        const gL: N = gL0.clamp(drop, drop.add(cap));
        const gR: N = gR0.clamp(drop, drop.add(cap));
        If(inside.lessThan(0.5), () => {
          wgt.assign(0);
        });
        const up = vec3(0, 1, 0);
        // The turn taking unit vector a to b (Rodrigues), as a mat3.
        const turn = (a: N, b: N): N => {
          const v: N = cross(a, b).toVar();
          const c: N = a.dot(b).max(-0.99).toVar();
          const k: N = float(1).div(c.add(1));
          return mat3(
            c.add(k.mul(v.x).mul(v.x)), k.mul(v.x).mul(v.y).add(v.z), k.mul(v.x).mul(v.z).sub(v.y),
            k.mul(v.x).mul(v.y).sub(v.z), c.add(k.mul(v.y).mul(v.y)), k.mul(v.y).mul(v.z).add(v.x),
            k.mul(v.x).mul(v.z).add(v.y), k.mul(v.y).mul(v.z).sub(v.x), c.add(k.mul(v.z).mul(v.z))
          );
        };
        const rowAt = (g: number, r: number): N => cOut.element(s.mul(IK_ROWS).add(g * 3 + r));
        /** A group's correction: p -> R (p - from) + to. */
        const put = (g: number, R: N, from: N, to: N) => {
          const t: N = to.sub(R.mul(from)).toVar();
          const c0: N = R.element(0);
          const c1: N = R.element(1);
          const c2: N = R.element(2);
          rowAt(g, 0).assign(vec4(c0.x, c1.x, c2.x, t.x));
          rowAt(g, 1).assign(vec4(c0.y, c1.y, c2.y, t.y));
          rowAt(g, 2).assign(vec4(c0.z, c1.z, c2.z, t.z));
        };
        const lift: N = vec3(0, select(wgt.greaterThan(0), drop, float(0)), 0).toVar();
        const one: N = mat3(1, 0, 0, 0, 1, 0, 0, 0, 1);
        put(0, one, hips, hips.add(lift));
        // Above the hips: leaned into a climb, back going down (the ground
        // a step ahead against a step behind), only while walking.
        const slope: N = rel(vec2(0, 0.5)).sub(rel(vec2(0, -0.5))).clamp(-0.6, 0.6);
        const lean: N = slope.mul(0.3).clamp(-0.08, 0.12).mul(w).mul(wgt).toVar();
        const lc: N = lean.cos();
        const ls: N = lean.sin();
        // Then toward what it looks at (gaze.ts): the head first, the neck
        // with it, and the spine a little once it is far to the side. Each
        // turns about its joint and carries those above it.
        const round: N = look.y;
        const bySpine: N = round.abs().sub(0.4).max(0).mul(0.3).mul(round.sign()).toVar();
        const byNeck: N = round.sub(bySpine).mul(0.35).toVar();
        const byHead: N = round.sub(bySpine).sub(byNeck);
        const toward = (yaw: N, up: N): N => {
          const [cy, sy, cu, su] = [yaw.cos(), yaw.sin(), up.cos(), up.sin()];
          return mat3(cy, 0, sy.negate(), sy.mul(su).negate(), cu, cy.mul(su).negate(), sy.mul(cu), su, cy.mul(cu));
        };
        const spineAt: N = select(isLooker, lookRow(1).xyz, hips).toVar();
        const neckAt: N = select(isLooker, lookRow(2).xyz, hips).toVar();
        const headAt: N = select(isLooker, lookRow(3).xyz, hips).toVar();
        const leaned: N = mat3(1, 0, 0, 0, lc, ls, 0, ls.negate(), lc).toVar();
        const R7: N = leaned.mul(toward(bySpine, float(0))).toVar();
        const spineTo: N = leaned.mul(spineAt.sub(hips)).add(hips).add(lift).toVar();
        put(7, R7, spineAt, spineTo);
        const R8: N = R7.mul(toward(byNeck, look.z.mul(0.4))).toVar();
        const neckTo: N = R7.mul(neckAt.sub(spineAt)).add(spineTo).toVar();
        put(8, R8, neckAt, neckTo);
        put(9, R8.mul(toward(byHead, look.z.mul(0.6))), headAt, R8.mul(headAt.sub(neckAt)).add(neckTo));
        const restAnkle: N = head1.x;
        const leg = (g: number, h: N, k: N, a: N, gy: N) => {
          const h2: N = h.add(lift).toVar();
          const target: N = a.add(vec3(0, select(wgt.greaterThan(0), gy, float(0)), 0));
          const L1: N = k.sub(h).length().toVar();
          const L2: N = a.sub(k).length().toVar();
          const v: N = target.sub(h2).toVar();
          const vl: N = v.length().max(1e-5);
          const u: N = v.div(vl).toVar();
          // As far as the clip's own leg reaches, or almost straight.
          const reach: N = L1.add(L2).mul(0.999).max(a.sub(h).length());
          const d: N = vl.clamp(L1.sub(L2).abs().add(0.001), reach).toVar();
          // The knee stays on the side it bends to in the clip; a leg about
          // straight (standing) bends forward. Its own bend of a few
          // millimetres points anywhere: a standing priest's knee went out
          // sideways and swept his robe's hem with it.
          const u0: N = normalize(a.sub(h));
          const kh: N = k.sub(h).toVar();
          const p0: N = kh.sub(u0.mul(kh.dot(u0))).toVar();
          const ahead: N = vec3(0, 0, 1).sub(u.mul(u.z));
          const own: N = p0.sub(u.mul(p0.dot(u)));
          const pole: N = normalize(mix(normalize(ahead.add(vec3(0, 0, 1e-6))), normalize(own.add(vec3(0, 0, 1e-6))), smoothstep(0.02, 0.05, p0.length())));
          const x: N = d.mul(d).add(L1.mul(L1)).sub(L2.mul(L2)).div(d.mul(2));
          const y: N = L1.mul(L1).sub(x.mul(x)).max(0).sqrt();
          const k2: N = h2.add(u.mul(x)).add(pole.mul(y)).toVar();
          const a2: N = h2.add(u.mul(d)).toVar();
          const R1: N = turn(kh.div(L1), normalize(k2.sub(h2))).toVar();
          const R2: N = turn(normalize(R1.mul(a.sub(k))), normalize(a2.sub(k2)));
          put(g, R1, h, h2);
          put(g + 1, R2.mul(R1), k, k2);
          // A foot on the ground lies along it, at most ~11°: a long robe's
          // hem is partly skinned to the feet, and turned 24° about the
          // ankles (a slope of 0.87) it swept out in a sheet. In the air a
          // foot keeps the clip's turn.
          const e = 0.15;
          const toW = (dx: number, dz: number): N => rel(a.xz.add(vec2(dx, dz)));
          const sx: N = toW(e, 0).sub(toW(-e, 0)).div(2 * e).clamp(-0.2, 0.2);
          const sz: N = toW(0, e).sub(toW(0, -e)).div(2 * e).clamp(-0.2, 0.2);
          const planted: N = smoothstep(0.12, 0.03, a.y.sub(restAnkle));
          const n: N = normalize(mix(up, normalize(vec3(sx.negate(), 1, sz.negate())), planted.mul(wgt)));
          put(g + 2, turn(up, n), a, a2);
          // Measures for ?depurar: a planted foot's sole against the ground
          // (metres; + above it), as baked and now.
          const before: N = py.y.sub(ground(toWorld(a.xz))).div(METER);
          const after: N = before.add(a2.y.sub(a.y).mul(ky).div(METER));
          return vec2(select(planted.greaterThan(0.8), before, float(999)), select(planted.greaterThan(0.8), after, float(999)));
        };
        const mL: N = leg(1, hL, kL, aL, gL);
        const mR: N = leg(4, hR, kR, aR, gR);
        cOut.element(s.mul(IK_ROWS).add(IK_ROWS - 2)).assign(vec4(mL.x, mR.x, mL.y, mR.y));
        cOut.element(s.mul(IK_ROWS).add(IK_ROWS - 1)).assign(vec4(wgt, drop, lean, float(i)));
      });
    })().compute(IK_SLOTS);
    return { ikReset, ikPick, ikLook, ikSolve };
  };

  /** The copies' buffers, with room for `cap`; `filled`: the arrays already written (a list that outgrew the old ones). */
  const makeBuffers = (cap: number, filled?: { posYaw: Float32Array; scaleStretch: Float32Array; tilts: Float32Array; info: Float32Array; startState: Float32Array; play: Float32Array; previous: Uint32Array }) => {
    const four = (a?: Float32Array) => new THREE.StorageBufferAttribute(a ?? new Float32Array(cap * 4), 4);
    // These five attributes are written only by compute passes. Three
    // allocates a distinct GPU buffer for each attribute, but needs only
    // one zeroed CPU allocation for their initial uploads. Never use these
    // views as scratch space or as a readback destination.
    const zeros = new Uint32Array(cap * S);
    const gpuState = () => four(new Float32Array(zeros.buffer, 0, cap * 4));
    return {
      posYaw: four(filled?.posYaw),
      scaleStretch: four(filled?.scaleStretch),
      tilts: four(filled?.tilts),
      info: four(filled?.info),
      animState: gpuState(),
      play: four(filled?.play),
      list: new THREE.StorageBufferAttribute(zeros, 1),
      lastPos: gpuState(),
      previous: new THREE.StorageBufferAttribute(filled?.previous ?? new Uint32Array(cap).fill(0xffffffff), 1),
      startState: four(filled?.startState),
      spareAnim: gpuState(),
      sparePos: gpuState(),
    };
  };
  const setBuffers = (cap: number, b: ReturnType<typeof makeBuffers>) => {
    capacity = cap;
    capU.value = cap;
    ({ posYaw, scaleStretch, tilts, info, animState, play, list, lastPos, previous, startState } = b);
    spare = { anim: b.spareAnim, pos: b.sparePos };
  };
  const copyBuffers = () => [posYaw, scaleStretch, tilts, info, animState, play, list, lastPos, previous, startState, spare.anim, spare.pos];
  // The room in each of the lists the cull fills: a uniform, since it changes when the buffers grow.
  const capU = uniform(0, "uint");
  /** The first buffers, with the passes and nodes on them (once). */
  const build = (cap: number, first: ReturnType<typeof makeBuffers>) => {
    setBuffers(cap, first);
    const cPos: N = bind(() => posYaw, "vec4").toReadOnly();
    const cInfo: N = bind(() => info, "vec4").toReadOnly();
    const cList: N = bind(() => list, "uint");
    const cCounts: N = storage(counts, "uint", MAX_MODELS * S).toAtomic();
    const cWanted: N = storage(wanted, "uint", MAX_MODELS * W).toAtomic();
    const cLoaded: N = storage(loadedMask, "uint", MAX_MODELS).toReadOnly();
    const cOffsets: N = storage(offsets, "uint", MAX_MODELS).toReadOnly();
    const cDrawCounter: N = storage(drawCounter, "uint", MAX_DRAWS).toReadOnly();
    const cArgs: N = storage(args, "uint", MAX_DRAWS * 5);

    const reset = Fn(() => {
      atomicStore(cCounts.element(instanceIndex), uint(0));
    })().compute(MAX_MODELS * S);

    // (No early returns: TSL warns about them in an inline Fn. Each test
    // clears `ok`, and the copy is written only if all passed.)
    const cPyr: N = bind(() => pyramid, "float").toReadOnly();
    const cull = Fn(() => {
      const i = instanceIndex;
      const data = cInfo.element(i).toVar();
      const place = cPos.element(i).toVar();
      const p: N = vec3(place.x.add(frameC.x), place.y.mul(select(data.x.lessThan(0), standC, float(1))), place.z.add(frameC.z)).toVar();
      const r: N = data.x.abs().toVar();
      const flags: N = uint(data.w).toVar();
      const ok: N = flags.bitAnd(SHOWN).notEqual(0).toVar();
      const dist = p.sub(eye).length().max(1e-9).toVar();
      // A copy out of view still casts into it: tested also where its
      // shadow ends (its size times the shadow's length at this sun angle,
      // capped), near enough for the shadow maps to hold it.
      // Without shadow maps the sweep is always zero. Leave the extra
      // plane tests out of the compute shader entirely on that path.
      const tip: N = casts ? p.add(sweepDir.mul(r.mul(sweepPer).min(sweepFar.mul(0.25))).mul(select(dist.lessThan(sweepFar), float(1), float(0)))).toVar() : p;
      // Outside one of the view's four side planes, or past the far plane
      // by distance (the near plane culls nothing that matters, and the
      // far one this way needs no care for the reversed depth).
      for (let k = 0; k < 4; k++) {
        const pl: N = planes.element(k);
        const here = pl.xyz.dot(p).add(pl.w);
        ok.assign(ok.and((casts ? here.max(pl.xyz.dot(tip).add(pl.w)) : here).greaterThanEqual(r.negate())));
      }
      // In the view itself, not only by its shadow: the others go into the
      // cascades' lists alone.
      const inView: N = casts ? float(0).toVar() : null;
      if (casts) {
        let all: N = null;
        for (let k = 0; k < 4; k++) {
          const pl: N = planes.element(k);
          const side: N = pl.xyz.dot(p).add(pl.w).greaterThanEqual(r.negate());
          all = all ? all.and(side) : side;
        }
        inView.assign(select(all, float(1), float(0)));
      }
      ok.assign(ok.and(dist.sub(r).lessThan(far)));
      // Smaller than about a pixel: not drawn.
      ok.assign(ok.and(r.div(dist).mul(pixels).greaterThanEqual(0.7)));
      // Hidden behind what the last frame drew (the depth pyramid): the box
      // round the copy and where its shadow ends, seen with last frame's
      // camera, is farther than the farthest depth over the screen it
      // covers. So neither it nor its shadow can show, and it is drawn in no
      // pass, the shadow maps' included.
      If(ok.and(hizOn.greaterThan(0.5)), () => {
        const lo: N = (casts ? p.min(tip) : p).sub(r);
        const hi: N = (casts ? p.max(tip) : p).add(r);
        const uvMin: N = vec2(1e9, 1e9).toVar();
        const uvMax: N = vec2(-1e9, -1e9).toVar();
        const nearest: N = float(0).toVar();
        const behind: N = float(0).toVar();
        for (let c = 0; c < 8; c++) {
          const corner = vec3(c & 1 ? hi.x : lo.x, c & 2 ? hi.y : lo.y, c & 4 ? hi.z : lo.z);
          const clip: N = lastViewProj.mul(vec4(corner, 1)).toVar();
          If(clip.w.lessThan(1e-7), () => {
            behind.assign(1);
          });
          const ndc: N = clip.xyz.div(clip.w.max(1e-7));
          uvMin.assign(uvMin.min(ndc.xy));
          uvMax.assign(uvMax.max(ndc.xy));
          // Reversed depth: the nearest point has the largest.
          nearest.assign(nearest.max(ndc.z));
        }
        If(behind.lessThan(0.5), () => {
          // Pixels of the depth (y down); off screen, clamped.
          const a: N = vec2(uvMin.x, uvMax.y.negate()).mul(0.5).add(0.5).mul(hizSize).clamp(vec2(0), hizSize.sub(1));
          const b: N = vec2(uvMax.x, uvMin.y.negate()).mul(0.5).add(0.5).mul(hizSize).clamp(vec2(0), hizSize.sub(1));
          const span: N = b.sub(a).max(vec2(1));
          // The level where the box covers at most two texels a side (level
          // l's texel is 2^(l+1) pixels), and one more for a guard band.
          const l: N = (int(span.x.max(span.y).log2().ceil()) as N).min(int(HIZ_LEVELS - 1)).max(int(0)).toVar();
          const level: N = hizLevels.element(l);
          const texel: N = float(2).pow(float(l).add(1));
          const t0: N = ivec2(a.div(texel).floor()).toVar();
          const w: N = int(level.y);
          const h: N = int(level.z);
          const far2: N = float(1).toVar();
          for (let k = 0; k < 4; k++) {
            const x: N = t0.x.add(k & 1).min(w.sub(1)).max(0);
            const y: N = t0.y.add(k >> 1).min(h.sub(1)).max(0);
            far2.assign(far2.min(cPyr.element(uint(level.x).add(uint(y.mul(w).add(x))))));
          }
          // A little margin: the nearest point clearly behind.
          ok.assign(ok.and(nearest.mul(1.002).greaterThanEqual(far2)));
        });
      });
      // By its size on screen (models.ts lodScale, and the triangle budget's bias).
      const d = dist.div(data.y.mul(lod)).toVar();
      // The cards' and stand-ins' ranges by the plain distance: the budget's
      // bias picks lighter levels, it doesn't drop far copies.
      const far0: N = dist.div(data.y).toVar();
      const loadedNow: N = cLoaded.element(uint(data.z)).toVar();
      // The mirror's camera never draws trees, animals or people. Its
      // cull used to request their levels and wake those draws anyway.
      const included: N = mirrored.lessThan(0.5).or(loadedNow.bitAnd(REFLECTS).notEqual(0)).toVar();
      ok.assign(ok.and(included));
      const palm: N = loadedNow.bitAnd(PALM).notEqual(0);
      const limits: N = select(palm, uint(L), uint(0)).toVar();
      // A palm whose card isn't made yet (or not shown yet) keeps its lightest level as far as
      // the rest do: without it the groves were bare ground on arriving.
      const cardless: N = loadedNow.bitAnd(1 << CARD_SHOWN).equal(0).or(flags.bitAnd(PLAIN).equal(0));
      const steep: N = smoothstep(PALM_CARDS.low, PALM_CARDS.high, eye.y.sub(p.y).div(dist));
      const cardFrom: N = select(palm, mix(PALM_CARDS.from, until.element(L - 1) as N, steep), until.element(L - 1)).toVar();
      const last: N = select(cardless, until.element(L - 1), cardFrom).toVar();
      const untilOf = (l: number): N => (l === L - 1 ? last : until.element(limits.add(l)));
      // A copy playing its own clip (a fallen soldier) keeps a real level
      // where others become cards: a card would show it standing.
      If(flags.bitAnd(CLIP).notEqual(0).and(d.greaterThanEqual(last)).and(d.lessThan(IMPOSTOR_RANGE)), () => {
        d.assign(last.mul(0.999));
      });
      const level = uint(L).toVar();
      for (let l = L - 1; l >= 0; l--) If(d.lessThan(untilOf(l)), () => {
          level.assign(l);
        });
      // Its card is wanted within card range, in view or not (so turning
      // round finds it baked): only the kinds near enough get one.
      If(included.and(flags.bitAnd(SHOWN).notEqual(0)).and(flags.bitAnd(PLAIN).notEqual(0)).and(level.greaterThanEqual(L).or(d.greaterThanEqual(cardFrom))).and(far0.lessThan(IMPOSTOR_RANGE)), () => {
        atomicStore(cWanted.element(uint(data.z).mul(W).add(L)), uint(1));
      });
      const put = (m: N, slot: number | N, entry: N = i) => {
        const at: N = atomicAdd(cCounts.element(m.mul(S).add(slot)), uint(1));
        cList.element(uint(slot).mul(capU).add(cOffsets.element(m)).add(at)).assign(entry);
      };
      const append = (m: N, slot: number | N, entry: N = i) => {
        if (casts) If(inView.greaterThan(0.5), () => put(m, slot, entry));
        else put(m, slot, entry);
      };
      // The next nearer level asked for a little before it is needed: loaded
      // by the time the copy reaches it, instead of a lighter one shown
      // meanwhile and swapped as it comes in.
      for (let l = 0; l < L; l++)
        If(ok.and(level.equal(l + 1)).and(d.lessThan(untilOf(l).mul(PREFETCH))), () => {
          atomicOr(cWanted.element(uint(data.z).mul(W).add(l)), uint(ASK_LOAD));
        });
      If(ok.and(level.greaterThanEqual(L)), () => {
        // Past the last level: a card if its model has one and it isn't
        // stretched to fit, else a house's stand-in, near enough.
        const m = uint(data.z);
        const mask = cLoaded.element(m);
        const plain = flags.bitAnd(PLAIN).notEqual(0);
        const card: N = far0.lessThan(IMPOSTOR_RANGE).and(plain);
        If(card.and(mask.bitAnd(1 << CARD_SHOWN).notEqual(0)), () => {
          append(m, CARD);
          // Loaded but not shown yet (asked for above): one just past the
          // last level stays in it, the rest are as they were before the card.
        }).ElseIf(card.and(mask.bitAnd(1 << CARD).notEqual(0)).and(mask.bitAnd(1 << (LEVEL_SHOWN + L - 1)).notEqual(0)).and(d.lessThan(last.mul(1.5))), () => {
          append(m, L - 1);
        }).ElseIf(far0.lessThan(STAND_IN_RANGE).and(mask.bitAnd(1 << STAND).notEqual(0)), () => {
          append(m, STAND);
          If(mirrored.greaterThan(0.5), () => {
            atomicOr(cWanted.element(m.mul(W)), uint(ASK_STAND));
          });
        });
      });
      If(ok.and(level.lessThan(L)), () => {
        const m = uint(data.z);
        atomicOr(cWanted.element(m.mul(W).add(level)), uint(ASK_LOAD));
        // The nearest level that is loaded, at or past the one wanted.
        const mask = cLoaded.element(m);
        const shown = uint(L).toVar();
        for (let l = L - 1; l >= 0; l--) If(level.lessThanEqual(l).and(mask.bitAnd(1 << l).notEqual(0)), () => {
            shown.assign(l);
          });
        // Its draws may be hidden: their list was empty for a while, or the
        // scene still makes their pipelines (sceneWarm.ts). Moved there now
        // the copy would be gone until they show. It asks for them and stays
        // meanwhile in a level that shows: the next lighter one, else a finer
        // one, else its card.
        const lit = (l: number): N => mask.bitAnd(1 << (LEVEL_SHOWN + l)).notEqual(0);
        const asCard: N = float(0).toVar();
        const litShown: N = mask.shiftRight(shown.add(LEVEL_SHOWN)).bitAnd(uint(1)).notEqual(0);
        If(shown.lessThan(L).and(litShown.not()), () => {
          atomicOr(cWanted.element(m.mul(W).add(shown)), uint(ASK_SHOW));
          const other = uint(L).toVar();
          for (let l = 0; l < L; l++) If(level.greaterThan(l).and(lit(l)), () => {
              other.assign(l);
            });
          for (let l = L - 1; l >= 0; l--) If(level.lessThanEqual(l).and(lit(l)), () => {
              other.assign(l);
            });
          If(other.lessThan(L), () => {
            shown.assign(other);
          }).ElseIf(far0.lessThan(IMPOSTOR_RANGE).and(flags.bitAnd(PLAIN).notEqual(0)).and(flags.bitAnd(CLIP).equal(0)).and(mask.bitAnd(1 << CARD_SHOWN).notEqual(0)), () => {
            asCard.assign(1);
          });
          // The water's mirror: the read-back counts the main view's copies
          // only, so what is seen in the mirror alone asks to stay shown.
        }).ElseIf(shown.lessThan(L).and(mirrored.greaterThan(0.5)), () => {
          atomicOr(cWanted.element(m.mul(W).add(shown)), uint(ASK_SHOW));
        });
        // Within the band below its level's limit, and both this level and
        // the next (or the card) loaded as they are, with their fade draws
        // ready: drawn by both, dissolving (FADE). Otherwise as it is.
        const lim: N = select(level.equal(L - 1), last, until.element(limits.add(level)));
        const through: N = d.sub(lim.mul(1 - BAND)).div(lim.mul(BAND));
        const bits: N = uint(through.clamp(0, 1).mul(126).add(1)).shiftLeft(uint(24));
        const nextLevel: N = level.add(1);
        const isLast: N = level.equal(L - 1);
        // A fade draw (or the card) is drawn only while the CPU shows it,
        // and it is hidden while its list stays empty: a copy fades only
        // into draws shown now (their bits in the mask), else it switches
        // at the limit as before and asks for them, shown from the next
        // read-back on (a fifth of a second).
        const has = (bit: N | number) => mask.bitAnd(uint(1).shiftLeft(uint(bit))).notEqual(0);
        const cardCan: N = isLast.and(far0.lessThan(IMPOSTOR_RANGE)).and(flags.bitAnd(PLAIN).notEqual(0)).and(flags.bitAnd(CLIP).equal(0)).and(has(CARD));
        const levelCan: N = isLast.not().and(has(nextLevel));
        const cardNext: N = cardCan.and(has(CARD_SHOWN));
        const levelNext: N = levelCan.and(has(nextLevel.add(FADE)));
        const could: N = through.greaterThan(0).and(shown.equal(level)).and(cardCan.or(levelCan));
        const fading: N = could.and(has(level.add(FADE))).and(cardNext.or(levelNext));
        If(could.and(fading.not().or(mirrored.greaterThan(0.5))), () => {
          atomicStore(cWanted.element(m.mul(W).add(level.add(L + 1))), uint(1));
          If(cardCan, () => {
            atomicStore(cWanted.element(m.mul(W).add(L)), uint(1));
          }).Else(() => {
            atomicStore(cWanted.element(m.mul(W).add(nextLevel.add(L + 1))), uint(1));
          });
        });
        // Its card asked for before the band's end, to fade into.
        If(isLast.and(through.greaterThan(0)).and(far0.lessThan(IMPOSTOR_RANGE)).and(flags.bitAnd(PLAIN).notEqual(0)), () => {
          atomicStore(cWanted.element(m.mul(W).add(L)), uint(1));
        });
        If(fading, () => {
          append(m, level.add(FADE), i.bitOr(bits));
          const farther: N = i.bitOr(bits).bitOr(uint(0x80000000));
          If(cardNext, () => {
            append(m, CARD, farther);
          }).Else(() => {
            append(m, nextLevel.add(FADE), farther);
          });
        }).ElseIf(asCard.greaterThan(0.5), () => {
          append(m, CARD);
        }).ElseIf(shown.lessThan(L), () => {
          append(m, shown);
        });
        // Into each cascade's map its shadow falls in (the copy within the
        // map's square as the light sees it, give or take its size) and
        // where it is at least three texels across.
        if (casts)
          for (let c = 0; c < CAST_CASCADES; c++) {
            const box: N = castBox.element(c);
            const from: N = p.sub(box.xyz).toVar();
            const off: N = from.dot(castRight).abs().max(from.dot(castUp).abs()).sub(r).toVar();
            // A quarter of the map ahead: its draw is shown by the time it comes in.
            If(box.w.greaterThan(0).and(off.lessThan(box.w.mul(1.25))).and(r.mul(castSize.element(c)).greaterThan(box.w.mul(3))), () => {
              const by = uint(L).toVar();
              for (let l = L - 1; l >= c; l--) If(level.lessThanEqual(l).and(mask.bitAnd(1 << l).notEqual(0)), () => {
                  by.assign(l);
                });
              If(by.lessThan(L), () => {
                atomicStore(cWanted.element(m.mul(W).add(by.add(WANTS + CAST_FROM[c] - VIEW_LISTS - c))), uint(1));
                // Not shown yet: its shadow is cast meanwhile by a level that is, as the copy above.
                const castLit = (l: number): N => mask.bitAnd(1 << (CAST_SHOWN + CAST_FROM[c] - VIEW_LISTS - c + l)).notEqual(0);
                If(mask.shiftRight(by.add(CAST_SHOWN + CAST_FROM[c] - VIEW_LISTS - c)).bitAnd(uint(1)).equal(0), () => {
                  for (let l = c; l < L; l++) If(level.greaterThan(l).and(castLit(l)), () => {
                      by.assign(l);
                    });
                  for (let l = L - 1; l >= c; l--) If(level.lessThanEqual(l).and(castLit(l)), () => {
                      by.assign(l);
                    });
                });
                If(off.lessThan(box.w), () => {
                  put(m, by.add(CAST_FROM[c] - c));
                });
              });
            });
          }
      });
    })().compute(cap);

    const argsPass = Fn(() => {
      cArgs.element(instanceIndex.mul(5).add(1)).assign(atomicLoad(cCounts.element(cDrawCounter.element(instanceIndex))));
    })().compute(MAX_DRAWS);

    // The walk of the moving copies (animation.ts gaitOf, on the GPU): the
    // phase moves on by the distance covered over the stride, walking or
    // standing by the speed, eased. Only the stretch of copies that move.
    const cScale: N = bind(() => scaleStretch, "vec4").toReadOnly();
    const cAnim: N = bind(() => animState, "vec4");
    const cLast: N = bind(() => lastPos, "vec4");
    const cStrides: N = storage(strides, "float", MAX_MODELS).toReadOnly();
    const gait = Fn(() => {
      const i = instanceIndex.add(firstMoving);
      const st = cAnim.element(i).toVar();
      const here = cPos.element(i).xz;
      const last = cLast.element(i).toVar();
      If(st.x.greaterThan(0.5).and(last.z.greaterThan(0.5)).and(dt.greaterThan(0)).and(dt.lessThanEqual(0.5)), () => {
        // A passenger's motion is its vehicle's (RIDE): no step taken.
        const riding = uint(cInfo.element(i).w).bitAnd(RIDE).notEqual(0);
        // (A list placed again is measured from elsewhere: no step of 100 m is a walk.)
        const metres = select(riding.or(here.sub(last.xy).length().greaterThan(100 * METER)), float(0), here.sub(last.xy).length().div(cScale.element(i).x));
        const stride = cStrides.element(uint(cInfo.element(i).z));
        st.y.assign(fract(st.y.add(metres.div(stride).min(dt.mul(1.6)))));
        const target = select(metres.div(dt).greaterThan(0.2), float(1), float(0));
        const w = st.w.add(target.sub(st.w).mul(dt.mul(5).min(1))).toVar();
        If(target.sub(w).abs().lessThan(0.01), () => {
          w.assign(target);
        });
        st.w.assign(w);
        cAnim.element(i).assign(st);
      });
      cLast.element(i).assign(vec4(here, 1, 0));
    })().compute(cap);
    // When the copies change: each keeps its walk from the old list.
    const cPrevious: N = bind(() => previous, "uint").toReadOnly();
    const cStart: N = bind(() => startState, "vec4").toReadOnly();
    const cSpareAnim: N = bind(() => spare.anim, "vec4");
    const cSparePos: N = bind(() => spare.pos, "vec4");
    const carry = Fn(() => {
      const from = cPrevious.element(instanceIndex);
      const kept = from.notEqual(uint(0xffffffff));
      const j = select(kept, from, instanceIndex);
      const start = cStart.element(instanceIndex);
      // Not animated now, or new: its own starting state.
      cSpareAnim.element(instanceIndex).assign(select(kept.and(start.x.greaterThan(0.5)), cAnim.element(j), start));
      cSparePos.element(instanceIndex).assign(select(kept, cLast.element(j), vec4(0)));
    })().compute(cap);
    const settle = Fn(() => {
      cAnim.element(instanceIndex).assign(cSpareAnim.element(instanceIndex));
      cLast.element(instanceIndex).assign(cSparePos.element(instanceIndex));
    })().compute(cap);

    const ik = makeIk(cap, cPos, cAnim, cInfo);
    passes = { reset, cull, args: argsPass, gait, carry, settle, ...ik };
    compileOff([gait, carry, settle, ik.ikReset, ik.ikPick, ik.ikLook, ik.ikSolve], () => (ikCompiled = true));
    vertex = {
      pos: bind(() => posYaw, "vec4").toReadOnly(),
      scale: bind(() => scaleStretch, "vec4").toReadOnly(),
      tilt: bind(() => tilts, "vec4").toReadOnly(),
      anim: bind(() => animState, "vec4").toReadOnly(),
      play: bind(() => play, "vec4").toReadOnly(),
      list: bind(() => list, "uint").toReadOnly(),
    };
    driving = bind(() => posYaw, "vec4");
  };
  /** Larger buffers made on the GPU and not in use yet (a placement dropped before its swap leaves them here). */
  let coming: THREE.StorageBufferAttribute[] = [];
  const dropComing = () => {
    for (const a of coming) a.dispose();
    coming = [];
  };
  /**
   * Larger buffers in the old ones' place, already written (`filled`), each
   * made on the GPU in a step of its own: some 10 MB apiece at 30 E.C., all
   * twelve in the first frame that read them took 150 ms. The gait starts
   * again: the old list's was only on the GPU, in the old ones.
   */
  function* resizeSteps(cap: number, filled: Parameters<typeof makeBuffers>[1]): Generator<unknown, void, undefined> {
    const made = makeBuffers(cap, filled);
    // three's own list of buffers: without it (another version), the first frame makes them.
    const gpuBuffers = (renderer as unknown as { _attributes?: { update(a: THREE.StorageBufferAttribute, type: number): void } })._attributes;
    dropComing();
    for (const a of Object.values(made)) {
      gpuBuffers?.update(a, STORAGE_BUFFER);
      coming.push(a);
      yield "buffers";
    }
    coming = [];
    retire(copyBuffers());
    setBuffers(cap, made);
    rebind();
  }

  // --- List entries: the copy's index, and its fade (FADE) ---------------------------
  /** This instance's copy in the list starting at `listBase` (the fade bits taken off). */
  const copyAt = (listBase: N): N => vertex.list.element(listBase.add(instanceIndex)).bitAnd(uint(ENTRY));
  /**
   * Whether this pixel is the draw's own, for a copy fading between two
   * levels (true for one that isn't): the farther level takes the pixels
   * whose dither is under how far the copy is through the band, the nearer
   * one the rest. Interleaved gradient noise on the pixel (of the view, or
   * of the shadow map in its pass): both draws see the same value.
   */
  const fadeKeep = (listBase: N): N => {
    const e: N = vertex.list.element(listBase.add(instanceIndex));
    const q: N = varying(float(e.shiftRight(uint(24)).bitAnd(uint(127))));
    const farther: N = varying(float(e.shiftRight(uint(31))));
    return Fn(() => {
      const px: N = screenCoordinate.xy.floor();
      const noise: N = fract(fract(px.x.mul(0.06711056).add(px.y.mul(0.00583715))).mul(52.9829189));
      const t: N = q.sub(1).div(126);
      return q.lessThan(0.5).or(select(farther.greaterThan(0.5), noise.lessThan(t), noise.greaterThanEqual(t)));
    })();
  };

  // --- Materials: one node material per source material and animation -----------------
  const nodeMaterials = new Map<string, THREE.Material>();
  const sourceIds = new WeakMap<THREE.Material, number>();
  let nextSource = 0;
  /**
   * The copy's place in the vertex stage: its index from the level's list,
   * then the part's own transform, the animation, its size, facing and place.
   * The per-part values come from the mesh (one material serves many parts).
   * `picked`: that one copy instead of the list's (pickGlow.ts).
   * `anim`: the bones' texture, or "own": each draw's own (its userData.anim),
   * for a shader many kinds share.
   */
  const placeCopy = (anim: { texture: THREE.DataTexture } | "own" | null, wind: WindMove | null = null, picked?: N) => {
    // The part's values come from the draws' storage buffer (drawData), by
    // one per-object number: three updated four uniforms (three of them
    // matrices) per draw per render, each compared and written on its own.
    // (A shared shader's bones change with the draw, in the same call. The stand-in is of the same kind as the real ones.)
    const bones: N = anim ? texture(anim === "own" ? noBones : anim.texture, ivec2(0, 0)).setSampler(false) : null;
    const at: N = uniform(0, "uint").onObjectUpdate(({ object }: N) => {
      if (anim === "own") bones.value = object.userData.anim.texture;
      return object.userData.draw;
    });
    const row = (k: number): N => drawStore.element(at.mul(DRAW_ROWS).add(k));
    return Fn((builder: N) => {
      const listBase: N = uint(row(12).x);
      const local: N = mat4(row(0), row(1), row(2), row(3));
      const localInverse: N = mat4(row(4), row(5), row(6), row(7));
      const localNormal: N = mat3(row(8).xyz, row(9).xyz, row(10).xyz);
      // A level with a baked normal map carries tangents: they turn with the copy too.
      const tangents = builder.hasGeometryAttribute("tangent") as boolean;
      const idx = picked ?? copyAt(listBase);
      const { py, ss } = standing(idx);
      const p = vec4(positionLocal, 1).toVar();
      // What a person carries (webgpu/kit.ts): the pieces this copy doesn't
      // fold to nothing.
      if (builder.hasGeometryAttribute("kit")) {
        const code: N = vertex.tilt.element(idx).w;
        const shown: N = kitShown(kitOf(code), uint(attribute("kit", "float")), lookOfCode(code));
        p.assign(select(shown, p, vec4(0, 0, 0, 1)));
      }
      const n = vec3(normalLocal).toVar();
      const tg: N = tangents ? vec3(tangentLocal).toVar() : null;
      if (anim) {
        // animation.ts, in TSL: the bones of the frame each copy is at.
        const kindAt: N = uint(row(12).y).toVar();
        const smooth: N = row(12).z.greaterThan(0.5);
        const clips: N = drawStore.element(kindAt).toVar();
        const more: N = drawStore.element(kindAt.add(1)).toVar();
        const walk = { start: clips.x, frames: clips.y };
        const idle = { start: clips.z, frames: clips.w, seconds: more.x };
        const state = vertex.anim.element(idx);
        const skinIndex: N = attribute("skinIndex", "uvec4");
        const skinWeight: N = attribute("skinWeight", "vec4");
        const bone = (b: N, row: N) => {
          const x = int(b).mul(3);
          const a = bones.load(ivec2(x, row)) as N;
          const bb = bones.load(ivec2(x.add(1), row)) as N;
          const c = bones.load(ivec2(x.add(2), row)) as N;
          return mat4(a.x, bb.x, c.x, 0, a.y, bb.y, c.y, 0, a.z, bb.z, c.z, 0, a.w, bb.w, c.w, 1);
        };
        const pose = (row: N) =>
          bone(skinIndex.x, row)
            .mul(skinWeight.x)
            .add(bone(skinIndex.y, row).mul(skinWeight.y))
            .add(bone(skinIndex.z, row).mul(skinWeight.z))
            .add(bone(skinIndex.w, row).mul(skinWeight.w));
        const clip = (phase: N, start: N, frames: N) => {
          const f = phase.fract().mul(frames);
          const f0 = f.floor();
          const m: N = pose(int(f0.add(start))).toVar();
          const t = f.sub(f0);
          If(smooth.and(t.greaterThan(0.01)), () => {
            m.assign(m.mul(t.oneMinus()).add(pose(int(f0.add(1).mod(frames).add(start))).mul(t)));
          });
          return m;
        };
        // A copy's own clip from its start: played once and held at its last
        // frame, or (negative frames) looped.
        const own: N = vertex.play.element(idx);
        const once = () => {
          const frames: N = own.y.abs();
          const loops: N = own.y.lessThan(0);
          const last: N = frames.sub(1);
          // A loop runs on the free clock (a worker at it all day), a clip
          // played once on the story's.
          const along: N = select(loops, float(animTimeNode), float(clipClockNode)).sub(own.w).div(own.z);
          const f: N = select(loops, along.fract().mul(frames), along.clamp(0, 1).mul(last));
          const f0 = f.floor();
          const m: N = pose(int(f0.add(own.x))).toVar();
          const t = f.sub(f0);
          If(smooth.and(t.greaterThan(0.01)), () => {
            const next: N = select(loops, f0.add(1).mod(frames), f0.add(1).min(last));
            m.assign(m.mul(t.oneMinus()).add(pose(int(next.add(own.x))).mul(t)));
          });
          return m;
        };
        const animM: N = mat4(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1).toVar();
        If(state.x.greaterThan(0.5), () => {
          const w = state.w;
          const m: N = mat4(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1).toVar();
          // Its own clip (a loop always, one played once from its start); else walking or standing, and
          // only while starting or stopping are both clips read.
          If(own.y.lessThan(-0.5).or(own.y.greaterThan(0.5).and(float(clipClockNode).greaterThanEqual(own.w))), () => {
            m.assign(once());
          }).ElseIf(w.greaterThan(0.99), () => {
            m.assign(clip(state.y, walk.start, walk.frames));
          }).Else(() => {
            m.assign(clip(float(animTimeNode).div(idle.seconds).add(state.z), idle.start, idle.frames));
            If(w.greaterThan(0.01), () => {
              m.assign(m.mul(w.oneMinus()).add(clip(state.y, walk.start, walk.frames).mul(w)));
            });
          });
          // Feet on hills (makeIk): a person near the camera has a slot,
          // and each bone's part of the body its correction, blended by
          // the vertex's weights and put in front of the clip's pose.
          const lean0: N = vertex.tilt.element(idx);
          If(lean0.z.greaterThan(0.5).and(more.z.greaterThan(0.5)), () => {
            const at: N = uint(lean0.z).sub(1).mul(IK_ROWS);
            const rows = [vec4(0).toVar(), vec4(0).toVar(), vec4(0).toVar()];
            const weights = [skinWeight.x, skinWeight.y, skinWeight.z, skinWeight.w];
            [skinIndex.x, skinIndex.y, skinIndex.z, skinIndex.w].forEach((b: N, k: number) => {
              const bi: N = uint(b);
              // (Each bone's group: kindRow.)
              const four: N = drawStore.element(kindAt.add(2).add(bi.shiftRight(uint(4)))).element(bi.shiftRight(uint(2)).bitAnd(uint(3)));
              const g: N = uint(four).shiftRight(bi.bitAnd(uint(3)).mul(4)).bitAnd(uint(15));
              const o: N = at.add(g.mul(3));
              for (let r = 0; r < 3; r++) rows[r].addAssign(ikRead.element(o.add(r)).mul(weights[k]));
            });
            const sum: N = skinWeight.x.add(skinWeight.y).add(skinWeight.z).add(skinWeight.w).max(1e-4);
            const [a, b, c] = rows.map((r) => r.div(sum));
            m.assign(mat4(a.x, b.x, c.x, 0, a.y, b.y, c.y, 0, a.z, b.z, c.z, 0, a.w, b.w, c.w, 1).mul(m));
          });
          // The bone matrices work in the model's metres.
          animM.assign(localInverse.mul(m).mul(local));
        });
        p.assign(animM.mul(p));
        n.assign(mat3(animM).mul(n));
        if (tg) tg.assign(mat3(animM).mul(tg));
      }
      // The part's own transform, then the copy's size, stretch, lean,
      // facing and place (models.ts: rotation (lean forward, yaw, sideways) in
      // the order YXZ).
      const at0: N = local.mul(p).xyz;
      const nm: N = localNormal.mul(n);
      // The wind (webgpu/sway.ts): a ship's sails in its own axes; a plant after it is placed.
      const sails = wind?.kind === "sail" || wind?.kind === "set";
      const metres: N = sails ? at0.toVar() : at0;
      const facing: N = sails ? nm.toVar() : nm;
      const c = py.w.cos();
      const s = py.w.sin();
      const lean: N = vertex.tilt.element(idx);
      if (sails) {
        const blows: N = weatherNodes.wind;
        const own: N = vec2(c.mul(blows.x).sub(s.mul(blows.y)), s.mul(blows.x).add(c.mul(blows.y)));
        if (wind?.kind === "set") setSail(metres, facing, lean.z.negate().clamp(0, 1), own);
        else fillSails(metres, facing, own, lean.z.negate().clamp(0, 1));
      }
      const q0 = metres.mul(ss.yzw).mul(ss.x);
      const cx = lean.x.cos();
      const sx = lean.x.sin();
      const cz = lean.y.cos();
      const sz = lean.y.sin();
      const tilt = (v: N) => {
        const a = vec3(cz.mul(v.x).sub(sz.mul(v.y)), sz.mul(v.x).add(cz.mul(v.y)), v.z);
        return vec3(a.x, cx.mul(a.y).sub(sx.mul(a.z)), sx.mul(a.y).add(cx.mul(a.z)));
      };
      const turn = (v: N) => vec3(c.mul(v.x).add(s.mul(v.z)), v.y, s.negate().mul(v.x).add(c.mul(v.z)));
      const stands: N = turn(tilt(q0)).add(py.xyz);
      // In the water's mirror a hull ends at the water: seen from under it,
      // what is below stood in the reflection as a dark hood over the boat.
      const placed: N = sails ? vec3(stands.x, max(stands.y, reflectUniforms.clipY), stands.z) : stands;
      const world: N = wind?.kind === "plant" ? placed.add(plantSway(wind.height, metres, py.xyz.add(frameNode), ss.x)) : placed;
      const nl = facing.div(ss.yzw);
      normalLocal.assign(turn(tilt(nl)).normalize());
      if (tg) {
        const tl: N = mat3(local).mul(tg).mul(ss.yzw);
        tangentLocal.assign(turn(tilt(tl)).normalize());
      }
      return world.sub(originNode);
    })();
  };
  // Where the copies are measured from: a point near the camera, the group
  // standing there (update). A copy placed at its absolute place on the GPU
  // kept only ~8 cm of precision ~750 km out (Nínive, Babilonia): the
  // pieces of a house snapped apart and into each other there, dark
  // slashes and slits that flickered as the camera moved. Placed relative
  // to it, the group's matrix (worked out on the CPU in doubles) adds the
  // rest.
  const originNode: N = uniform(new THREE.Vector3()).setGroup(renderGroup).onRenderUpdate(() => originRel);
  const frameNode: N = uniform(new THREE.Vector3()).setGroup(renderGroup).onRenderUpdate(() => frameAt);
  const standNode: N = uniform(1).setGroup(renderGroup).onRenderUpdate(() => standC.value);
  /** A copy's place (x and z from frameAt) and facing, and its size and stretch, in the vertex stage. */
  const standing = (idx: N): { py: N; ss: N } => {
    const at: N = vertex.pos.element(idx);
    const size: N = vertex.scale.element(idx);
    return { py: vec4(at.x, at.y.mul(select(size.x.lessThan(0), standNode, float(1))), at.z, at.w), ss: vec4(size.x.abs(), size.yzw) };
  };
  // In the render's shared group, not copied into each draw's own buffer.
  const animTimeNode: N = uniform(0).setGroup(renderGroup).onRenderUpdate(() => animTime.value);
  const clipClockNode: N = uniform(0).setGroup(renderGroup).onRenderUpdate(() => clipClock.value);
  // --- A house's tint (models.ts packTint): plaster and roof, read per copy ----------
  /** A packed tint as a multiplier (0: none, white). */
  const decodeTint = (p: N): N => {
    const q: N = uint(p);
    const c: N = vec3(float(q.bitAnd(uint(255))), float(q.shiftRight(uint(8)).bitAnd(uint(255))), float(q.shiftRight(uint(16)).bitAnd(uint(255)))).div(128);
    return select(p.lessThan(0.5), vec3(1), c);
  };
  /** The copy's plaster and roof tints, worked out in the vertex stage (from the draw's list, as placeCopy). */
  const copyTint = (listBaseOf?: N, dress = false) => {
    const at: N = uniform(0, "uint").onObjectUpdate(({ object }: N) => object.userData.draw);
    const listBase: N = listBaseOf ?? uint(drawStore.element(at.mul(DRAW_ROWS).add(12)).x);
    const t: N = vertex.tilt.element(copyAt(listBase));
    const own = { plaster: decodeTint(t.z), roof: decodeTint(t.w) };
    const { plaster, roof } = dress ? cardColours(t.w, own.plaster, own.roof) : own;
    return { plaster: varying(plaster), roof: varying(roof) };
  };
  /**
   * The tint on a colour: the roof's where `roofness` (what faces up), the
   * plaster's elsewhere, only on the light parts of the picture (plaster,
   * whitewash, rolled clay): doors, timber, openings and shadowed recesses
   * keep their own colour.
   */
  const tintAlbedo = (rgb: N, plaster: N, roof: N, roofness: N): N => {
    const light: N = smoothstep(0.1, 0.32, rgb.dot(vec3(0.2126, 0.7152, 0.0722)));
    return rgb.mul(mix(vec3(1), mix(plaster, roof, roofness), light));
  };
  /** The copy's second tint as it is (a person's dress code when negative: webgpu/dress.ts), and its kind's colours there. */
  const copyDress = () => {
    const at: N = uniform(0, "uint").onObjectUpdate(({ object }: N) => object.userData.draw);
    const row = (k: number): N => drawStore.element(at.mul(DRAW_ROWS).add(k));
    const local: N = mat4(row(0), row(1), row(2), row(3));
    return {
      // Flat: blended across a face, a number this long loses its last bits,
      // and the cloth came out speckled with other people's colours.
      code: (varying(vertex.tilt.element(copyAt(uint(row(12).x))).w) as N).setInterpolation(THREE.InterpolationSamplingType.FLAT),
      zone: (varying(drawStore.element(uint(row(12).y).add(1)).y) as N).setInterpolation(THREE.InterpolationSamplingType.FLAT),
      // Where on the body, in the model's metres and its own pose (the face is not dyed).
      at: varying(local.mul(vec4(positionGeometry, 1)).xyz),
    };
  };
  // The people's and beasts' materials (all that have bones): one set of
  // nodes for those with the same kinds of pictures, so one shader and one
  // pipeline; a kind's pictures are its own material's, its bones and clips
  // the draw's (placeCopy "own", kindRow).
  const bodies = new Map<string, THREE.NodeMaterial>();
  const bodyMaterial = (source: THREE.MeshStandardMaterial, fade: boolean) => {
    const kit = source.userData.kit === true;
    const { map, normalMap, roughnessMap, metalnessMap, aoMap, emissiveMap, alphaMap, alphaTest, vertexColors, side, transparent } = source;
    // (Two maps in one picture are one binding in the shader.)
    const oneAo = !!aoMap && aoMap === roughnessMap;
    const shape = [kit, fade, !!map, !!normalMap, !!roughnessMap, !!metalnessMap, roughnessMap === metalnessMap, oneAo && source.aoMapIntensity, vertexColors, side, transparent].join();
    // Pictures none of them has today would be read as the first one's: its own nodes then.
    const plain = (!aoMap || oneAo) && !emissiveMap && !alphaMap && !(alphaTest > 0);
    const known = plain ? bodies.get(shape) : undefined;
    if (known) return likeNodeMaterial(source, known);
    const albedo = kit ? kitCloth() : bodyDress();
    const node = standardNodeMaterial(source, albedo);
    node.positionNode = placeCopy("own");
    if (fade) node.maskNode = drawFade();
    if (plain) bodies.set(shape, node);
    return node;
  };
  /** Each person's own bundle cloth (its vertices are white). */
  const kitCloth = () => {
    const at: N = uniform(0, "uint").onObjectUpdate(({ object }: N) => object.userData.draw);
    const cloth: N = varying(bundleTint(vertex.tilt.element(copyAt(uint(drawStore.element(at.mul(DRAW_ROWS).add(12)).x))).w, uint(attribute("kit", "float"))));
    return (rgb: N) => rgb.mul(cloth);
  };
  const bodyDress = () => {
    const dress = copyDress();
    return (rgb: N) => dressAlbedo(dress.zone, rgb, dress.code, dress.at);
  };
  const drawFade = () => {
    const at: N = uniform(0, "uint").onObjectUpdate(({ object }: N) => object.userData.draw);
    return fadeKeep(uint(drawStore.element(at.mul(DRAW_ROWS).add(12)).x));
  };
  const materialFor = (source: THREE.Material, boned: boolean, tinted = false, fade = false, wind: WindMove | null = null) => {
    let id = sourceIds.get(source);
    if (id === undefined) sourceIds.set(source, (id = nextSource++));
    const key = `${id}-${boned ? "a" : "s"}${tinted ? "-t" : ""}${fade ? "-f" : ""}${wind ? `-w${wind.kind === "plant" ? wind.height : ""}` : ""}`;
    let m = nodeMaterials.get(key);
    if (!m && boned) nodeMaterials.set(key, (m = bodyMaterial(source as THREE.MeshStandardMaterial, fade)));
    if (!m) {
      const masonry = source.userData.masonry as number | undefined;
      // Only the houses carry a tint: trees' pipelines stay as they were.
      const tint = tinted ? copyTint() : null;
      const albedo = tint ? (rgb: N) => tintAlbedo(rgb, tint.plaster, tint.roof, smoothstep(0.6, 0.85, normalWorld.y)) : source.userData.fronds ? frondGreen : undefined;
      const node = masonry !== undefined ? masonryNodeMaterial(masonry, { dressed: source.userData.masonryDressed === true }) : standardNodeMaterial(source as THREE.MeshStandardMaterial, albedo, tinted, wind?.kind === "plant");
      if (masonry !== undefined && albedo && node.colorNode) {
        const c: N = node.colorNode;
        node.colorNode = vec4(albedo(c.rgb), c.a);
      }
      node.positionNode = placeCopy(null, wind);
      if (fade) node.maskNode = drawFade();
      nodeMaterials.set(key, (m = node));
    }
    return m;
  };

  // --- Loading levels (as models.ts) -----------------------------------------------
  let loadedDirty = false;
  let disposed = false;
  // Asked for by name (bring): their pipelines go before the rest's.
  const sooner = new Set<string>();
  const markLoaded = (model: string, level: number) => {
    loadedMask.array[indexOf(model)] |= 1 << level;
    loadedDirty = true;
  };
  // Builds the draws' shaders off the frame, then lets them be drawn. The
  // warm compiles stand-ins (the same geometry, material and per-draw data,
  // always visible, under a parent of their own that compileAsync walks):
  // the draws themselves are hidden until then, and compileAsync skips
  // what is hidden. They share the draws' cache key (shareShaders,
  // webgpu/index.ts), so the frame finds the shaders made.
  /** What a story's step needs first (`prefer`): each model's turn among the warms. */
  let asked = new Map<string, number>();
  const turnOf = (model: string) => Math.min(asked.get(model) ?? WARM_NOW, model.startsWith("house-") || sooner.has(model) ? WARM_FIRST : Infinity);
  /**
   * The lightest level of each, and of those a shot comes close to the finest
   * too, at once: read meanwhile if there is no list to draw them from yet.
   * A thing's (a tree's) finest first: its lightest is a cloud of flat shards from near.
   */
  // (And what a town asked for before there was a list, `bring`.)
  const early: [string, number][] = [];
  const loadEarly = (model: string, level: number) => {
    if (capacity) return load(model, level);
    early.push([model, level]);
    if (MODELS[model] && !PROCEDURAL[model]) loadedParts(baseOf(model), level).catch(() => {});
  };
  const loadAsked = () => {
    if (capacity) for (const [model, level] of early.splice(0)) load(model, level);
    const get = (model: string, level: number) => {
      if (capacity) load(model, level);
      else if (MODELS[model] && !PROCEDURAL[model]) loadedParts(baseOf(model), level).catch(() => {});
    };
    // Whom the step names, in one level each before anybody's second, then its crowd, then the next step's.
    const of = (turn: number) => [...asked.keys()].filter((model) => asked.get(model) === turn);
    const both = (named: string[]) => {
      for (const model of named) get(model, MODELS[model]?.anim ? L - 1 : 0);
      for (const model of named) get(model, MODELS[model]?.anim ? 0 : L - 1);
    };
    both(of(WARM_STORY));
    for (const model of of(WARM_CAST)) get(model, L - 1);
    both(of(WARM_LATER));
  };
  /**
   * What the pipelines of these draws are told apart by: materials of the same
   * nodes (bodyMaterial), and the same kinds of numbers for each vertex.
   */
  const sameAs = (meshes: THREE.Mesh[]) =>
    meshes.map(
      ({ geometry, material }) =>
        `${(material as THREE.NodeMaterial).positionNode?.id}|${Object.entries(geometry.attributes)
          .map(([name, a]) => `${name}:${a.array.constructor.name}${a.itemSize}${a.normalized}`)
          .sort()}`
    );
  /** Those whose warm has begun: another like them need not wait its turn. */
  const begun = new Set<string>();
  const warmDraws = (meshes: THREE.Mesh[], turn: () => number, capMs = 10000): Promise<unknown> => {
    const same = sameAs(meshes);
    const holder = new THREE.Group();
    holder.matrixWorldAutoUpdate = false;
    holder.children = meshes.map((mesh) => {
      const c = new THREE.Mesh(mesh.geometry, mesh.material);
      c.count = mesh.count;
      c.userData = mesh.userData;
      c.castShadow = mesh.castShadow;
      c.receiveShadow = mesh.receiveShadow;
      c.frustumCulled = false;
      c.matrixWorldAutoUpdate = false;
      return c;
    });
    holder.userData.begun = () => same.forEach((k) => begun.add(k));
    const ready = () => {
      for (const mesh of meshes) {
        const d = draws[mesh.userData.draw as number];
        if (d?.mesh !== mesh) continue;
        d.ready = true;
        // Shown from now: the cull puts the copies in this level's list with
        // the next frame, and a draw made more than 2 s ago was taken for an
        // empty one till a read-back found them: gone meanwhile.
        d.seen = performance.now() / 1000;
      }
    };
    // A warm that never settles must not keep them hidden for good: past
    // 10 s they are drawn anyway (built in the frame, as before). The fades,
    // last in line and missed by nobody, may wait for all the others.
    const late = new Promise((resolve) => lates.push(window.setTimeout(resolve, capMs)));
    return Promise.race([Promise.all([warm!(holder, undefined, () => (same.every((k) => begun.has(k)) ? WARM_KNOWN : turn()))]), late]).catch(() => {}).finally(ready);
  };
  /**
   * The draws that cast a part's shadow: one per cascade this level casts
   * in, of that cascade's list alone. Before, every draw of the view went
   * into all three maps, with every copy in the view placed again for each
   * (kilometres of houses for a map 80 m wide), only to be thrown away.
   */
  const addCasters = (lvl: Level, level: number, main: THREE.Mesh) => {
    const from = draws[main.userData.draw as number];
    const m = main.userData.model as number;
    for (let c = 0; c <= Math.min(level, CAST_CASCADES - 1); c++) {
      const d = draws.length;
      if (d >= MAX_DRAWS) return;
      const slot = CAST_FROM[c] + level - c;
      const g = new THREE.BufferGeometry();
      for (const [name, a] of Object.entries(main.geometry.attributes)) g.setAttribute(name, a);
      if (main.geometry.index) g.setIndex(main.geometry.index);
      args.array.set([from.tris * 3, 0, 0, 0, 0], d * 5);
      g.setIndirect(args, d * 20);
      drawCounter.array[d] = m * S + slot;
      const mesh = new THREE.Mesh(g, main.material);
      mesh.frustumCulled = false;
      mesh.castShadow = true;
      mesh.count = capacity;
      // Seen by that cascade's camera alone (shadows.ts).
      mesh.layers.set(CAST_LAYER + c);
      mesh.userData = { ...main.userData, listBase: slot * capacity + offsets.array[m], level: slot, draw: d, reflect: false };
      writeDraw(d, mesh);
      group.add(mesh);
      // Not drawn until the GPU says a copy is near its map.
      draws.push({ mesh, counter: m * S + slot, tris: from.tris, seen: -Infinity, ready: true });
      lvl.draws.push(draws[d]);
    }
  };
  const addDraws = (model: string, level: number, lvl: Level) => {
    const m = indexOf(model);
    const fades: THREE.Mesh[] = [];
    const mains: THREE.Mesh[] = [];
    for (const fade of FADES ? [false, true] : [false])
    lvl.parts.forEach((p) => {
      const d = draws.length;
      if (d >= MAX_DRAWS) return;
      const slot = fade ? FADE + level : level;
      // Its own geometry object (the indirect arguments hang on it), the
      // same buffers on the GPU.
      const g = new THREE.BufferGeometry();
      for (const [name, a] of Object.entries(p.geometry.attributes)) g.setAttribute(name, a);
      if (p.geometry.index) g.setIndex(p.geometry.index);
      const count = p.geometry.index ? p.geometry.index.count : p.geometry.getAttribute("position").count;
      args.array.set([count, 0, 0, 0, 0], d * 5);
      g.setIndirect(args, d * 20);
      drawCounter.array[d] = m * S + slot;
      const anim = lvl.anim && lvl.texture && p.geometry.getAttribute("skinIndex") ? { texture: lvl.texture, kind: kindRow(lvl.anim, lvl.texture, model), smooth: level === 0 } : null;
      const wind = windMove(model);
      const mesh = new THREE.Mesh(g, materialFor(p.material, !!anim, tintable(model), fade, wind));
      mesh.frustumCulled = false;
      // Its shadow is cast by the draws of the cascades' own lists (below).
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      // The instance count comes from the arguments; this marks it
      // instanced, as in the test it was proven with.
      mesh.count = capacity;
      mesh.userData = {
        // One shader for every draw of this material (webgpu/index.ts shareShaders).
        sharedShader: true,
        anim,
        listBase: slot * capacity + offsets.array[m],
        // The list it draws (FADE + level for a fade draw).
        level: slot,
        model: m,
        local: p.local.clone(),
        localInverse: p.local.clone().invert(),
        localNormal: new THREE.Matrix3().getNormalMatrix(p.local),
        draw: d,
        // [reflections hook, row 48] In the water's mirror or not (whatever its material says).
        reflect: reflects(model),
        // A step's own: hidden till its warm below, not a second time for the scene's (sceneWarm.ts).
        // (What the water mirrors still needs the scene's, which makes the mirror's too.)
        warmed: !!warm && asked.has(model) && !reflects(model),
      };
      writeDraw(d, mesh);
      group.add(mesh);
      draws.push({ mesh, counter: m * S + slot, tris: count / 3, seen: performance.now() / 1000, ready: !warm });
      lvl.draws.push(draws[d]);
      (fade ? fades : mains).push(mesh);
    });
    if (casts) for (const mesh of mains) addCasters(lvl, level, mesh);
    args.needsUpdate = true;
    drawCounter.needsUpdate = true;
    // The level is drawn only once its shaders are built, off the frame: the
    // cull keeps the copies on the level, card or stand-in already in until
    // then. Built in the frame that first drew them, the people's and
    // houses' shaders (30-80 ms each on the phone proxy, TSL to WGSL on the
    // CPU) stopped the picture for seconds after the map loaded (owner,
    // 2026-12-18, the iPhone).
    // Its draws stay hidden until then too: three builds the shader of any
    // mesh it is asked to draw, even with no copies in its list.
    if (warm && mains.length) {
      void warmDraws(mains, () => turnOf(model)).finally(() => {
        if (disposed) return;
        markLoaded(model, level);
        requestRender();
      });
    } else markLoaded(model, level);
    // Its copies fade only once the fade draws' pipelines are made, off the
    // frame: made in it, they stopped the frame; skipped until made (the
    // scene's draws, scene.ts drawAsync), a copy in the band blinked out.
    const fadeReady = () => {
      fadesReady.add(m * L + level);
      requestRender();
    };
    if (!FADES) {
      // No fade draws: the cull never finds this level's fade bit.
    } else if (warm && fades.length) void warmDraws(fades, () => WARM_FADE, 40000).finally(fadeReady);
    else fadeReady();
    if (level === L - 1 && cardWanted.has(model)) cardFor(model, lvl.parts);
    requestRender();
  };
  // --- Cards and stand-ins, past the last level ---------------------------------------
  // One draw each per model, from its CARD or STAND list.
  const addOne = (model: string, slot: number, geometry: THREE.BufferGeometry, material: THREE.Material, data: Record<string, unknown>) => {
    const m = indexOf(model);
    const d = draws.length;
    if (d >= MAX_DRAWS) return;
    const count = geometry.index ? geometry.index.count : geometry.getAttribute("position").count;
    args.array.set([count, 0, 0, 0, 0], d * 5);
    geometry.setIndirect(args, d * 20);
    drawCounter.array[d] = m * S + slot;
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.receiveShadow = slot === STAND;
    mesh.count = capacity;
    mesh.userData = { ...data, sharedShader: true, listBase: slot * capacity + offsets.array[m], level: slot, model: m, draw: d, reflect: reflects(model) /* [reflections hook, row 48] */ };
    writeDraw(d, mesh);
    group.add(mesh);
    draws.push({ mesh, counter: m * S + slot, tris: count / 3, seen: performance.now() / 1000, ready: true });
    args.needsUpdate = true;
    drawCounter.needsUpdate = true;
    loadedMask.array[m] |= 1 << slot;
    loadedDirty = true;
    requestRender();
  };
  // The copy's turn about the vertical (its yaw), as placeCopy.
  const turnBy = (yaw: N) => {
    const c = yaw.cos();
    const s = yaw.sin();
    return (v: N) => vec3(c.mul(v.x).add(s.mul(v.z)), v.y, s.negate().mul(v.x).add(c.mul(v.z)));
  };
  // --- Card pages: the cards share array textures ---------------------------------------
  // A page is one array texture of a tile size, a model's card one layer of
  // it: one material (one pipeline, one binding) per page instead of one per
  // model kind, and the memory only of the kinds near enough to be cards.
  // Baked here (`target`, RGBA8), or baked offline (scripts/bake-cards.mjs:
  // KTX2, kept compressed; `key` their format and size, layers written in
  // place).
  type Page = { tile: number; layers: number; used: number; texture: THREE.Texture; target?: THREE.RenderTarget; key?: string };
  const pages: Page[] = [];
  /** A compressed page with room for a card of this format and size. */
  const compressedPage = (tex: THREE.CompressedTexture, mips: { data: ArrayBufferView; width: number; height: number }[]) => {
    const key = `${tex.format}:${tex.type}:${mips[0].width}x${mips[0].height}:${mips.length}`;
    let page = pages.find((p) => p.key === key && p.used < p.layers);
    if (!page) {
      const tile = mips[0].height / ROWS;
      const layers = tile >= 128 ? 8 : 16;
      const levels = mips.map((m) => ({ data: new Uint8Array(m.data.byteLength * layers), width: m.width, height: m.height }));
      const arr = new THREE.CompressedArrayTexture(levels as never, mips[0].width, mips[0].height, layers, tex.format as THREE.CompressedPixelFormat, tex.type);
      arr.colorSpace = tex.colorSpace;
      arr.minFilter = THREE.LinearMipmapLinearFilter;
      arr.magFilter = THREE.LinearFilter;
      arr.generateMipmaps = false;
      arr.name = `cards-${tile}-ktx2`;
      arr.needsUpdate = true;
      page = { tile, layers, used: 0, texture: arr, key };
      pages.push(page);
    }
    return page;
  };
  /** Copies an offline card's pictures into a layer of its page. */
  const placeCompressed = (page: Page, layer: number, mips: { data: ArrayBufferView; width: number; height: number }[]) => {
    const arr = page.texture as THREE.CompressedArrayTexture;
    mips.forEach((m, i) => {
      const bytes = new Uint8Array(m.data.buffer, m.data.byteOffset, m.data.byteLength);
      ((arr.mipmaps as unknown as { data: Uint8Array }[])[i].data).set(bytes, layer * bytes.byteLength);
    });
    arr.addLayerUpdate(layer);
    arr.needsUpdate = true;
  };
  const pageFor = (tile: number) => {
    let page = pages.find((p) => p.target && p.tile === tile && p.used < p.layers);
    if (!page) {
      // Fewer layers of the larger tile: a page of houses is 17 MB, of people 8 MB.
      const layers = tile >= 128 ? 8 : 16;
      const target = new THREE.RenderTarget(COLS * tile, ROWS * tile, {
        depth: layers,
        generateMipmaps: true,
        minFilter: THREE.LinearMipmapLinearFilter,
        magFilter: THREE.LinearFilter,
        depthTexture: bakeDepth(renderer as unknown as Parameters<typeof bakeDepth>[0], tile),
      });
      target.texture.name = `cards-${tile}`;
      page = { tile, layers, used: 0, texture: target.texture, target };
      pages.push(page);
    }
    return page;
  };
  const pageMaterials = new Map<Page, THREE.Material>();
  /** impostors.ts's card in TSL: faces the camera, shows the baked view nearest to it, from its layer of the page. */
  const pageMaterial = (page: Page) => {
    let m = pageMaterials.get(page) as THREE.MeshBasicNodeMaterial | undefined;
    if (m) return m;
    m = new THREE.MeshBasicNodeMaterial({ alphaTest: 0.45, side: THREE.DoubleSide });
    const listBase: N = uniform(0, "uint").onObjectUpdate(({ object }: N) => object.userData.listBase);
    const size: N = uniform(1).onObjectUpdate(({ object }: N) => object.userData.cardSize);
    const lift: N = uniform(0).onObjectUpdate(({ object }: N) => object.userData.cardMiddle);
    const layer: N = uniform(0, "int").onObjectUpdate(({ object }: N) => object.userData.cardLayer);
    // A kind drawn darker than baked (impostors.ts cardShade: the houses in their towns).
    const shade: N = uniform(new THREE.Vector3(1, 1, 1)).onObjectUpdate(({ object }: N) => object.userData.cardShade);
    const idx = copyAt(listBase);
    const { py, ss } = standing(idx);
    const ground: N = py.xz.add(frameNode.xz);
    const scale: N = ss.x;
    const middle: N = py.xyz.add(vec3(0, scale.mul(lift).mul(ss.z), 0));
    const dir: N = cameraPosition.sub(frameNode).sub(middle).normalize();
    // A house with its own proportions (townStanding.ts houseShape): the card
    // as tall as it is, and as wide as the sides the camera sees of it.
    const lx: N = dir.x.mul(py.w.cos()).sub(dir.z.mul(py.w.sin())).abs();
    const lz: N = dir.x.mul(py.w.sin()).add(dir.z.mul(py.w.cos())).abs();
    const across: N = lz.mul(ss.y).add(lx.mul(ss.w)).div(lx.add(lz).add(1e-4));
    const near: N = middle.sub(originNode);
    // The view nearest to where the camera stands, around and above.
    const around: N = atan(dir.x, dir.z).sub(py.w).div((Math.PI * 2) / COLS).add(0.5).floor();
    const col = around.sub(floor(around.div(COLS)).mul(COLS));
    const elev: N = asin(dir.y.clamp(-1, 1));
    const deg = Math.PI / 180;
    const row = select(elev.lessThan(((ELEVATIONS[0] + ELEVATIONS[1]) / 2) * deg), float(0), select(elev.lessThan(((ELEVATIONS[1] + ELEVATIONS[2]) / 2) * deg), float(1), float(2)));
    const right: N = cross(vec3(0, 1, 0), dir).normalize();
    const up: N = cross(dir, right);
    m.positionNode = near.add(right.mul(positionLocal.x.mul(across)).add(up.mul(positionLocal.y.mul(ss.z))).mul(scale.mul(size)));
    // A page baked here holds its rows top first (impostors.ts), a loaded one
    // bottom first: read unflipped, the cards baked here stood on their heads.
    const cell: N = vec2(col, row).add(uv()).div(vec2(COLS, ROWS));
    const atlas: N = (texture(page.texture, varying(page.target ? vec2(cell.x, cell.y.oneMinus()) : cell)) as N).depth(layer);
    // A house's tint, as its model has it: the card shows the roof more the
    // higher the view it was baked from (the roof's share of the picture).
    const tint = copyTint(listBase, true);
    // A person of the crowd in the colours they wear near by (webgpu/dress.ts).
    const rgb: N = cardDress(atlas.rgb, tint.plaster, tint.roof, tintAlbedo(atlas.rgb, tint.plaster, tint.roof, varying(row.mul(0.25).add(0.2))));
    // Baked in daylight: the light of the hour tints them (dusk, night).
    // [gi hook, row 48] And the light of the land at the copy's foot, as the
    // models round it get it: no step at the hand-off in a valley.
    const land: N = giCardFactor(ground);
    // Snow on it (weather.ts), lit as the ground's is. The picture has no
    // depth to say what faces up, so a house's roof is worked out as a box's,
    // seen from the same side and height: all that shows above the top of its near walls.
    // A plant has a little on its crown, as its model does in clumps (a dark
    // tree on the white ground, not a pale speck). The rest keep their picture.
    const body: N = uniform(new THREE.Vector4()).onObjectUpdate(({ object }: N) => object.userData.cardBody);
    const at: N = varying(positionGeometry.xy.mul(size));
    const side: N = varying(col.mul((Math.PI * 2) / COLS));
    const eye: N = varying(select(row.lessThan(0.5), float(ELEVATIONS[0]), select(row.lessThan(1.5), float(ELEVATIONS[1]), float(ELEVATIONS[2]))).mul(deg));
    // (For the fishing boat, how far its sail is set: a card has no room for one more varying.)
    const lies: N = varying(select(body.w.greaterThan(2.5), vertex.tilt.element(idx).z.negate(), snowLies(py.y, ground)));
    const snow: N = Fn(() => {
      const k: N = float(0).toVar();
      If(lies.greaterThan(0.01).and(body.w.greaterThan(0.5)).and(body.w.lessThan(2.5)), () => {
        const fx: N = side.sin();
        const fz: N = side.cos();
        // How far the box reaches toward the camera along this column of the picture.
        const front: N = body.x.sub(fx.sign().mul(at.x).mul(fz)).div(fx.abs().max(1e-3)).min(body.z.add(fz.sign().mul(at.x).mul(fx)).div(fz.abs().max(1e-3)));
        const eave: N = body.y.mul(eye.cos()).sub(front.mul(eye.sin()));
        const roof: N = smoothstep(eave.sub(0.25), eave.add(0.25), at.y);
        const crown: N = smoothstep(-0.2, 0.7, at.y.div(body.y).add(eye.sin().mul(0.3))).mul(0.3);
        k.assign(select(body.w.lessThan(1.5), roof, crown).mul(lies));
      });
      return k;
    })();
    const white: N = vec3(0.86, 0.89, 0.94).mul(u.sunDirection.y.max(0).mul(0.5).add(0.62));
    // The fishing boat's sail, set (sway.ts setSail): its picture was baked
    // with the sail rolled on the lowered yard, just where the sheet's foot
    // hangs. Drawn over it: a sheet across the boat, as wide as this side shows it.
    const sail: N = body.w.greaterThan(2.5).and(lies.greaterThan(0.3))
      .and(at.x.abs().lessThan(side.cos().abs().max(0.35).mul(YARD.half)))
      .and(at.y.lessThan(float(HOISTED).sub(lift).mul(eye.cos())))
      .and(at.y.greaterThan(float(HOISTED).sub(lift).sub(lies.mul(SAIL_DEEP)).mul(eye.cos())));
    const pale: N = vec3(0.47, 0.41, 0.31).mul(at.x.mul(11).sin().mul(0.18).add(0.9)); // (its folds)
    const lit: N = mix(select(sail, pale, rgb).mul(shade), white, snow.mul(0.92)).mul(u.tint);
    m.colorNode = vec4(land ? lit.mul(land) : lit, select(sail, float(1), atlas.a));
    // A card coming in as its model's last level goes (FADE): it already
    // discards (alphaTest), so it takes its fade in its own draw.
    m.maskNode = fadeKeep(listBase);
    pageMaterials.set(page, m);
    return m;
  };
  /** For the snow on a card: half its model's width, height and depth in metres (a house's height to its roof, under the parapet), and what it is (1 a house, 2 a plant, 3 a boat whose sail is set or rolled, 0 none of them). */
  const cardBody = (model: string) => {
    const [x, y, z] = MODELS[model].meters;
    const house = /^(house-(?!shell)|rahab-house)/.test(model);
    return new THREE.Vector4(x / 2, (y / 2) * (house ? 0.8 : 1), z / 2, house ? 1 : windMove(model)?.kind === "plant" ? 2 : windMove(model)?.kind === "set" ? 3 : 0);
  };
  /** A house's plain block (models.ts STAND_IN) with the facade (blocks.ts). */
  const standMaterial = () => {
    const m = new THREE.MeshLambertNodeMaterial();
    const listBase: N = uniform(0, "uint").onObjectUpdate(({ object }: N) => object.userData.listBase);
    const meters: N = uniform(new THREE.Vector3()).onObjectUpdate(({ object }: N) => object.userData.meters);
    const colour: N = uniform(new THREE.Color()).onObjectUpdate(({ object }: N) => object.userData.colour);
    const kind: N = uniform(0).onObjectUpdate(({ object }: N) => object.userData.kind);
    const idx = copyAt(listBase);
    const { py, ss } = standing(idx);
    const ground: N = py.xz.add(frameNode.xz);
    const size: N = meters.mul(ss.x).mul(ss.yzw).mul(vec3(0.92, 0.85, 0.92));
    m.positionNode = Fn(() => {
      const turn = turnBy(py.w);
      normalLocal.assign(turn(normalLocal));
      return turn(positionLocal.mul(size)).add(py.xyz.sub(originNode));
    })();
    // Its plaster's tint on the block (a stand-in shows no roof).
    const tint = copyTint(listBase);
    m.colorNode = vec4(facade(colour, varying(positionGeometry.mul(size)), varying(normalGeometry), varying(size), kind).mul(tint.plaster), 1);
    // Snow on its flat top (weather.ts).
    const onTop: N = varying(normalGeometry.y.max(0).mul(snowLies(py.y, ground)));
    const block: N = m.colorNode;
    m.colorNode = vec4(mix(block.rgb, vec3(0.9, 0.92, 0.96), onTop.mul(0.95)), 1);
    return withGi(m); // [gi hook, row 48]
  };
  const addStandIn = (model: string) => {
    const look = STAND_IN[model];
    const mask = loadedMask.array[indexOf(model)];
    if (!look || mask & (1 << STAND)) return;
    const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    addOne(model, STAND, box, standMaterial(), { meters: new THREE.Vector3(...MODELS[model].meters), colour: new THREE.Color(look.color), kind: look.kind });
  };
  // The parts' materials for baking: masonry by its node material, the rest as they are.
  const bakeMaterials = new Map<THREE.Material, THREE.Material>();
  // A palm's fronds in the green its model has (sway.ts frondGreen): baked from
  // the plain material the card kept the picture's grey tips, and a grove
  // turned blue-grey where its cards began. Not standardNodeMaterial: its
  // weather reads the place, and a bake stands nowhere on the map (it snowed).
  const frondBake = (src: THREE.MeshStandardMaterial) => {
    const m = new THREE.MeshStandardNodeMaterial();
    m.copy(src as never);
    if (src.map) m.colorNode = vec4(frondGreen((texture(src.map) as N).rgb), 1);
    return m;
  };
  // A row of views a step on the frame budget (frameWork.ts), one atlas
  // finished before the next starts (they share one depth texture).
  function* bakeCardSteps(model: string, parts: Part[]): Generator<unknown, void, undefined> {
    const object = new THREE.Group();
    // An alias's card in its own clothes (its first look), not its base's.
    const code = dressable(model) ? cardCode(model) : 0;
    const own: THREE.Material[] = [];
    for (const p of parts) {
      let mat = bakeMaterials.get(p.material);
      if (code && !p.material.userData.kit) {
        const at: N = varying((uniform(p.local.clone()) as N).mul(vec4(positionGeometry, 1)).xyz);
        own.push((mat = standardNodeMaterial(p.material as THREE.MeshStandardMaterial, (rgb: N) => dressAlbedo(float(zoneOf(model)), rgb, float(code), at))));
      } else if (!mat) {
        const masonry = p.material.userData.masonry as number | undefined;
        mat = masonry !== undefined ? masonryNodeMaterial(masonry, { dressed: p.material.userData.masonryDressed === true }) : p.material.userData.fronds ? frondBake(p.material as THREE.MeshStandardMaterial) : p.material;
        bakeMaterials.set(p.material, mat);
      }
      const mesh = new THREE.Mesh(p.geometry, mat);
      mesh.matrixAutoUpdate = false;
      mesh.matrix.copy(p.local);
      object.add(mesh);
    }
    const tile = cardTile(MODELS[model].meters);
    const page = pageFor(tile);
    const layer = page.used++;
    const imp = yield* bakeImpostorSteps(renderer as unknown as Parameters<typeof bakeImpostorSteps>[0], object as never, {
      tile,
      into: { target: page.target!, layer },
      light: bakeLight(scene),
      warm: warm ? (into) => warm(object, into as never) : undefined,
    });
    for (const m of own) m.dispose();
    cards.set(model, imp);
    // Its own geometry: the indirect arguments hang on it.
    addOne(model, CARD, new THREE.PlaneGeometry(1, 1), pageMaterial(page), { cardSize: imp.size, cardMiddle: imp.middle, cardLayer: layer, cardShade: new THREE.Vector3(...cardShade(model)), cardBody: cardBody(model) });
  }
  const cards = new Map<string, Impostor>();
  // Models whose card the GPU asked for (before their lightest level was in, for those baked here).
  const cardWanted = new Set<string>();
  const offlineMissing = new Set<string>();
  // ?depurar and scripts/bake-cards.mjs: every card baked here, not loaded.
  let offlineOff = false;
  const wantCard = (model: string) => {
    if (cards.has(model) || cardWanted.has(model)) return;
    cardWanted.add(model);
    if (MODELS[model].kind === "hero") return;
    // Baked offline: its KTX2, else baked here as before.
    const baked = (CARDS as Record<string, OfflineCard>)[model];
    if (baked && !offlineOff && !offlineMissing.has(model)) {
      cardsPending++;
      pictureLoader(renderer)
        .loadAsync(baked.file)
        .then((tex) => {
          let mips = tex.mipmaps as unknown as { data: ArrayBufferView; width: number; height: number }[];
          // The phones' budget: the next level down (half the tile).
          if (BUDGET.cardTile < baked.tile && mips.length > 1) mips = mips.slice(1);
          const page = compressedPage(tex as THREE.CompressedTexture, mips);
          const layer = page.used++;
          placeCompressed(page, layer, mips);
          tex.dispose();
          const imp: Impostor = { texture: page.texture, layer, size: baked.size, middle: baked.middle, dispose: () => {} };
          cards.set(model, imp);
          addOne(model, CARD, new THREE.PlaneGeometry(1, 1), pageMaterial(page), { cardSize: imp.size, cardMiddle: imp.middle, cardLayer: layer, cardShade: new THREE.Vector3(...cardShade(model)), cardBody: cardBody(model) });
        })
        .catch(() => {
          // Not there (an older file): baked here instead.
          cardWanted.delete(model);
          offlineMissing.add(model);
          wantCard(model);
        })
        .finally(() => cardsPending--);
      return;
    }
    const lvl = levels.get(model)?.[L - 1];
    if (typeof lvl === "object") cardFor(model, lvl.parts);
    else load(model, L - 1);
  };
  /** The lightest level is in: its card is baked (after masonry's pictures, for those made in code). */
  // Cards waiting to be baked (the benchmarks wait for none before measuring).
  let cardsPending = 0;
  const queuedCards = new Set<string>();
  const cardFor = (model: string, parts: Part[]) => {
    if (MODELS[model].kind === "hero" || cards.has(model)) return;
    cardsPending++;
    // Queued once: a second call for the same model before it is baked finds it here.
    if (queuedCards.has(model)) {
      cardsPending--;
      return;
    }
    queuedCards.add(model);
    const steps = function* () {
      if (!cards.has(model)) yield* bakeCardSteps(model, parts);
    };
    const done = () => {
      cardsPending--;
      queuedCards.delete(model);
    };
    const go = () => {
      if (work) work.add(`card ${model}`, steps(), { priority: 2, onDone: done });
      else
        setTimeout(() => {
          runAll(steps());
          done();
        }, 0);
    };
    if (PROCEDURAL[model]) onMasonryMaps(go);
    else go();
  };

  const load = (model: string, level: number) => {
    if (!MODELS[model]) return;
    const list = levels.get(model) ?? [];
    levels.set(model, list);
    if (list[level]) return;
    list[level] = "loading";
    const made = PROCEDURAL[model];
    if (made) {
      const parts = made.build(level);
      MODELS[model].tris[level] = parts.reduce((t, p) => t + p.geometry.getAttribute("position").count / 3, 0);
      const lvl: Level = { parts, draws: [] };
      list[level] = lvl;
      addDraws(model, level, lvl);
      return;
    }
    const { anim } = MODELS[model];
    void loadedParts(baseOf(model), level).then(
      ({ parts: body, texture }) => {
        if (disposed) return;
        if (texture && anim) addLegs(indexOf(model), anim, texture);
        const parts = [...body];
        const put = (kit: Part | null) => {
          if (disposed) return;
          if (kit) parts.push(kit);
          const lvl: Level = { parts, draws: [], anim: texture ? anim : undefined, texture: texture ?? undefined };
          list[level] = lvl;
          addDraws(model, level, lvl);
        };
        // What a generic person may carry, on the near levels (webgpu/kit.ts), or an alias wears on all of them.
        if (!texture || !dressable(model)) return put(null);
        const height = MODELS[model].meters[1];
        if (baseOf(model) === model) return put(level < L - 1 ? kitPart(height, body, false, OFF_MIDDLE[model]) : null);
        // Before the towns' own work: somebody is waiting to be seen.
        const sew = function* () {
          put(yield* sewSteps(model, height, body, level));
        };
        if (work) work.add(`sew ${model}`, sew(), { priority: -2, drawless: true });
        else runAll(sew());
      },
      () => (list[level] = "failed")
    );
  };
  /**
   * A level's file, read once: an alias (aliases.ts) draws its base's own
   * geometry, pictures and bones, so a Philistine costs no memory beside the
   * Greek man he is made from.
   */
  const animations: AnimTextures = new Map();
  const files = new Map<string, Promise<{ parts: Part[]; texture: THREE.DataTexture | null }>>();
  const loadedParts = (model: string, level: number) => {
    const key = `${model}#${level}`;
    let p = files.get(key);
    if (!p) {
      const { anim, files: levelFiles } = MODELS[model];
      // A Mixamo person's texture is made from its level's skeleton (animation.ts).
      const mixamo = anim?.family === "mixamo";
      const clips = anim && !mixamo ? animTexture(animations, anim, undefined, model) : Promise.resolve(null);
      p = modelLoader(renderer)
        .loadAsync(levelFiles[level])
        .then(async (gltf) => {
          const texture = mixamo ? await animTexture(animations, anim!, gltf.scene.userData.mixamoRig, model) : await clips;
          // Immutable for this renderer. addLegs saves the CPU joints before
          // the first draw. Other levels and aliases share the GPU texture.
          if (texture && texture.image.data?.length) {
            texture.onUpdate = () => {
              texture.image.data = new Uint16Array(0);
              texture.onUpdate = null;
            };
          }
          const parts: Part[] = [];
          gltf.scene.updateMatrixWorld(true);
          gltf.scene.traverse((o) => {
            const mesh = o as THREE.Mesh;
            if (!mesh.isMesh) return;
            const material = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.MeshStandardMaterial;
            material.envMapIntensity = 0.6;
            // Its fronds' grey tips, green (webgpu/sway.ts).
            if (model === "date-palm") material.userData.fronds = true;
            if ("metalness" in material) material.metalness = Math.min(material.metalness, 0.3);
            boneStaff(model, mesh.geometry, mesh.matrixWorld);
            if (anim && level > 0) wideUv(mesh.geometry);
            parts.push({ geometry: mesh.geometry, material, local: mesh.matrixWorld.clone() });
          });
          return { parts, texture };
        });
      files.set(key, p);
    }
    return p;
  };

  // --- The copies ----------------------------------------------------------------
  // By slot. null: room kept for the loose copies, not drawn (its flags are 0).
  let instances: (ModelInstance | null)[] = [];
  let carryPending = false;
  // Those that move, at the end of the buffers: only that stretch is sent each frame.
  let firstDynamic = 0;
  // The copies from here on are driven from outside (inst.driven): their places come from a registered pass.
  let firstDriven = 0;
  let lastUpdate = 0;
  // Written element by element: no small arrays made per copy (they ran
  // for every moving copy that grew or shrank, every frame). Into the
  // buffers' own arrays, or a placement's staging copies (placeSteps).
  const write = (n: number, inst: ModelInstance, p = posYaw.array, s = scaleStretch.array, t = tilts.array, from = frameAt, town = false) => {
    const o = n * 4;
    p[o] = inst.position.x - from.x;
    p[o + 1] = inst.position.y;
    p[o + 2] = inst.position.z - from.z;
    p[o + 3] = inst.yaw;
    const st = inst.stretch;
    s[o] = town ? -inst.scale * METER : inst.scale * METER;
    s[o + 1] = st ? st[0] : 1;
    s[o + 2] = st ? st[1] : 1;
    s[o + 3] = st ? st[2] : 1;
    t[o] = inst.tilt ? inst.tilt[0] : 0;
    t[o + 1] = inst.tilt ? inst.tilt[1] : 0;
    // (A set sail below zero, where a tint reads as none.)
    t[o + 2] = inst.tint ? inst.tint[0] : inst.sail ? -inst.sail : 0;
    t[o + 3] = inst.tint ? inst.tint[1] : dressCode(inst.model, inst);
  };
  // What a copy's info needs of its model, looked up once a model (the
  // spread Math.max over its metres ran for every copy of every placement).
  type ModelRec = { index: number; reach: number; factor: number; anim?: AnimData };
  const modelRecs = new Map<string, ModelRec>();
  const recOf = (model: string) => {
    let r = modelRecs.get(model);
    if (!r) {
      const m = MODELS[model].meters;
      r = { index: indexOf(model), reach: Math.max(m[0], m[1], m[2]), factor: sizeFactor(model), anim: MODELS[model].anim };
      modelRecs.set(model, r);
    }
    return r;
  };
  const writeInfo = (n: number, inst: ModelInstance, a = info.array, r = recOf(inst.model), town = false) => {
    const st = inst.stretch;
    const o = n * 4;
    a[o] = (town ? -1 : 1) * r.reach * inst.scale * METER * (st ? Math.max(st[0], st[1], st[2]) : 1);
    a[o + 1] = r.factor * inst.scale;
    a[o + 2] = r.index;
    a[o + 3] = flagsOf(inst);
  };
  /** The state a copy starts with (its walk then goes on on the GPU). */
  const writeStart = (n: number, inst: ModelInstance, now: number, a = startState.array, r = recOf(inst.model)) => {
    const o = n * 4;
    const anim = r.anim;
    if (!anim) {
      a[o] = a[o + 1] = a[o + 2] = a[o + 3] = 0;
      return;
    }
    strides.array[r.index] = anim.clips.walk.stride || 1.4;
    const g = gaitOf(inst, inst.position.x, inst.position.z, 1 / (METER * inst.scale), anim.clips.walk.stride || 1.4, now);
    a[o] = 1;
    a[o + 1] = g.phase;
    a[o + 2] = g.idle;
    // A passenger moves with its vehicle, not on its legs.
    a[o + 3] = inst.ride ? 0 : g.walking;
  };
  /** Its own clip, if any; true if that changed. */
  const writePlay = (n: number, inst: ModelInstance, a = play.array as Float32Array, r = recOf(inst.model)) => {
    const v = clipState(r.anim, inst.clip);
    const o = n * 4;
    if (a[o] === v[0] && a[o + 1] === v[1] && a[o + 2] === Math.fround(v[2]) && a[o + 3] === Math.fround(v[3])) return false;
    a[o] = v[0];
    a[o + 1] = v[1];
    a[o + 2] = v[2];
    a[o + 3] = v[3];
    return true;
  };
  // Added to what already waits to be sent (three clears the ranges once it
  // has sent them): a placement's whole list may still be among it. A buffer
  // no pass read for a while would gather ranges without end: past a few,
  // one that covers them all.
  const upload = (a: THREE.StorageBufferAttribute, from: number, to: number) => {
    if (to <= from) return;
    let start = from * a.itemSize;
    let end = to * a.itemSize;
    if (a.updateRanges.length >= 8) {
      for (const r of a.updateRanges) {
        start = Math.min(start, r.start);
        end = Math.max(end, r.start + r.count);
      }
      a.clearUpdateRanges();
    }
    a.addUpdateRange(start, end - start);
    a.needsUpdate = true;
  };
  // --- Placing a new list of copies ----------------------------------------------
  // A year change hands over ~100,000 copies (the towns, trees, fields'
  // crews…): written in one go, that was a frame of 90-120 ms on the Mac and
  // ~350-390 ms on the phones (package 3's towns.mjs year). Now the copies
  // are written a few thousand a step on the frame budget (frameWork.ts)
  // into staging copies of the buffers, while the GPU keeps drawing the old
  // list; the last step copies them in and sends only the stretch in use.
  // A town placement used to build a Map of up to 435,000 object keys.
  // Towns from the worker keep the slot on each copy instead. Only commit
  // the new side at the swap. A cancelled placement leaves the other side
  // untouched. Inline towns and shared objects still use a map per scene.
  let side: "slotA" | "slotB" = "slotA";
  let slotOf = new Map<ModelInstance, number>();
  let townSlots = 0;
  // The loose copies' (setLoose), apart: a few thousand come and go at each
  // change, and in one map of 435,000 the engine laid the whole table out
  // again every few changes (a frame of 15-20 ms, 2026-12-23).
  let looseSlots = new Map<ModelInstance, number>();
  const baseSlot = (inst: ModelInstance) => {
    const k = inst[side];
    // A cached or removed town can still remember a slot from an older
    // placement. It only belongs to this copy if the list agrees.
    return k === undefined ? slotOf.get(inst) : instances[k] === inst ? k : undefined;
  };
  const slotAt = (inst: ModelInstance) => baseSlot(inst) ?? looseSlots.get(inst);
  const gaze = createGaze(slotAt, (model) => gazeRigs.get(indexOf(model)) ?? null);
  let stagingIdle = 0;
  /** The caps of the warms (`late`), cleared on leaving: a page put away for the Back button keeps its timers, and they the scene. */
  const lates: number[] = [];
  let placing: WorkHandle | null = null;
  const staging = new Map<THREE.StorageBufferAttribute, Float32Array | Uint32Array>();
  const stagingOf = (a: THREE.StorageBufferAttribute, cap: number) => {
    let s = staging.get(a);
    const length = cap * a.itemSize;
    if (!s || s.length !== length) staging.set(a, (s = a.array instanceof Uint32Array ? new Uint32Array(length) : new Float32Array(length)));
    return s;
  };
  // The staging copies (~100 bytes a slot, 59 MB at 30 E.C.) go when no other
  // list follows soon: a year or a town brings several in a row. Set as a
  // list starts, not as it ends (a short list may cancel it): one still being
  // placed then is given 5 s more.
  const letStagingGo = () => {
    clearTimeout(stagingIdle);
    stagingIdle = window.setTimeout(() => (placing ? letStagingGo() : staging.clear()), 5000);
  };
  // Copies a step: ~1-2 ms on the Mac, a few on a phone.
  const PLACE_CHUNK = BUDGET.tier === "low" ? 1500 : 4000;
  // The loose copies (setLoose): the plants, travellers and field workers
  // round the camera, a few thousand that come and go several times a second
  // as it moves. Each change placed the whole list again (435,000 copies and
  // 50 MB sent at 30 E.C.), and on a slow device a newer change could cancel
  // it before it was ever shown. They have a stretch of their own after the
  // still copies and another after the moving ones, each with room to grow,
  // so a change writes only those (patch) and no other copy changes slot.
  let baseList: ModelInstance[] = [];
  let baseCounts = new Map<number, number>();
  let looseList: ModelInstance[] = [];
  /** Where each stretch starts; it ends at firstDynamic, firstDriven. */
  let looseStill = 0;
  let looseMoving = 0;
  /** `previous` says every copy stays in its slot, but in the loose stretches. */
  let staysPut = false;
  /** The loose copies asked for and not placed yet (update does it). */
  let looseWanted: ModelInstance[] | null = null;
  /** Those already put into the list drawn while another is placed. */
  let looseShown: ModelInstance[] | null = null;
  const roomFor = (n: number, least: number) => Math.max(least, n * 2);
  function* placeSteps(base: ModelInstance[], loose: ModelInstance[], staged: boolean, towns = onTowns, shown?: () => void): Generator<unknown, void, undefined> {
    const from = new THREE.Vector3(Math.round(camera.position.x), 0, Math.round(camera.position.z));
    // The towns' still copies come first among the still ones.
    let townStill = 0;
    const statics: (ModelInstance | null)[] = [];
    const moving: (ModelInstance | null)[] = [];
    // Driven from outside: last, so the moving copies' upload stops short of them.
    const driven: ModelInstance[] = [];
    // Sorted a stretch a step too: the whole list at once was the step's
    // 40 ms on a slow device (package 6). The old list is drawn meanwhile.
    const sortChunk = PLACE_CHUNK * 8;
    const sortPart = (start: number, end: number) => {
      for (let k = start; k < end; k++) {
        const i = base[k];
        if (MODELS[i.model]) (i.driven ? driven : i.dynamic ? moving : statics).push(i);
        if (k < towns.count) townStill = statics.length;
      }
    };
    for (let start = 0; start < base.length; start += sortChunk) {
      const end = Math.min(base.length, start + sortChunk);
      sortPart(start, end);
      if (staged && end - start === sortChunk) yield "sort";
    }
    const stillFrom = statics.length;
    const movingFrom = moving.length;
    for (const i of loose) if (MODELS[i.model]) (i.dynamic ? moving : statics).push(i);
    // A short list is placed whole at once anyway: no room kept.
    if (base.length + loose.length >= PLACE_CHUNK * 2) {
      const still = statics.length - stillFrom;
      const move = moving.length - movingFrom;
      // Room alone doesn't make the buffers again (~200 bytes a slot) while
      // what they have left is still a fair share of it.
      const spare = capacity - statics.length - moving.length - driven.length;
      const fits = spare >= 8192 ? spare : Infinity;
      const stillRoom = Math.min(roomFor(still, LOOSE_ROOM) - still, Math.floor(fits * 0.8));
      const moveRoom = Math.min(roomFor(move, 1024) - move, Math.floor(fits * 0.2));
      for (let k = 0; k < stillRoom; k++) statics.push(null);
      for (let k = 0; k < moveRoom; k++) moving.push(null);
    }
    const next = statics.concat(moving, driven);
    if (staged && next.length > PLACE_CHUNK * 8) yield "sort";
    const n = next.length;
    // A quarter more than is needed, to the next 65,536: a copy costs about
    // 200 bytes of buffers, and doubling at 419,431 copies (a year with a
    // few more towns) took 103 MB for room nothing used (2026-12-23). The
    // quarter is of the copies: the plants' empty slots are room already.
    // (An empty first list too: a story with no land opened at once made buffers of no size, which WebGPU refuses.)
    const room = n > capacity || !capacity ? Math.max(MIN_CAPACITY, Math.ceil(Math.max(n, (base.length + loose.length) * 1.25) / CAPACITY_STEP) * CAPACITY_STEP) : capacity;
    // Even the first list may have tens of thousands of copies. Fill its
    // own arrays in steps, then bind the complete buffers to prepare draws.
    const first = capacity ? null : makeBuffers(room);
    const grows = !first && room > capacity;
    const target = (a: THREE.StorageBufferAttribute) => (!first && (staged || grows) ? stagingOf(a, room) : a.array);
    const p = target(first?.posYaw ?? posYaw) as Float32Array;
    const sc = target(first?.scaleStretch ?? scaleStretch) as Float32Array;
    const t = target(first?.tilts ?? tilts) as Float32Array;
    const inf = target(first?.info ?? info) as Float32Array;
    const st = target(first?.startState ?? startState) as Float32Array;
    const pl = target(first?.play ?? play) as Float32Array;
    const prev = target(first?.previous ?? previous) as Uint32Array;
    // The first buffers already contain this sentinel. Larger ones also
    // start every walk afresh, since the old walks live only on the GPU.
    if (!first && (grows || !instances.length)) prev.fill(0xffffffff, 0, n);
    const keepWalks = !first && !grows && instances.length > 0;
    if (staged) yield "allocate";
    // Written over in place below: where the list drawn now has its walks, while they still wait to be carried.
    const asked = !staged && !grows && carryPending ? prev.slice(0, instances.length) : null;
    const slots = new Map<ModelInstance, number>();
    const nextSide = side === "slotA" ? "slotB" : "slotA";
    let indexed = 0;
    const looseNew = new Map<ModelInstance, number>();
    // Count by the model's dense index, retaining first-use order for
    // offsets and draw requests without a pair of map lookups per copy.
    const totals = new Uint32Array(MAX_MODELS);
    const order: number[] = [];
    const now = performance.now() / 1000;
    // Keep the per-copy loop synchronous. The scheduler only needs a
    // yield between chunks, never a remainder test for every object.
    const writeChunk = (start: number, end: number) => {
      for (let k = start; k < end; k++) {
        const inst = next[k];
        if (inst) {
          const r = recOf(inst.model);
          // The loose ones are counted apart (setOffsets).
          const isLoose = (k >= stillFrom && k < statics.length) || (k >= statics.length + movingFrom && k < statics.length + moving.length);
          if (!isLoose && totals[r.index]++ === 0) order.push(r.index);
          write(k, inst, p, sc, t, from, k < townStill);
          writeInfo(k, inst, inf, r, k < townStill);
          if (r.anim) {
            writeStart(k, inst, now, st, r);
            writePlay(k, inst, pl, r);
          } else {
            // Reused slots may have held a walker or a clip before.
            const o = k * 4;
            st[o] = st[o + 1] = st[o + 2] = st[o + 3] = 0;
            pl[o] = pl[o + 1] = pl[o + 3] = 0;
            pl[o + 2] = 1;
          }
          // Staged loose copies are looked up at the swap, after any patch.
          if (keepWalks && !(isLoose && staged)) prev[k] = slotAt(inst) ?? 0xffffffff;
          if (isLoose) looseNew.set(inst, k);
          else if (inst.slotA !== undefined) {
            inst[nextSide] = k;
            indexed++;
          } else slots.set(inst, k);
        } else {
          clearInfo(k, inf);
          if (keepWalks) prev[k] = 0xffffffff;
        }
      }
    };
    for (let k = 0; k < n; k += PLACE_CHUNK) {
      writeChunk(k, Math.min(n, k + PLACE_CHUNK));
      if (staged) yield "write";
    }
    // Start the first pipelines separately from preparing the models.
    // The draws have no copies until the swap. A newer list can reuse
    // these buffers and draws even if it cancels this placement.
    if (first) {
      build(room, first);
      if (staged) yield "pipelines";
    }
    if (staged)
      for (const m of order) {
        const model = modelNames[m];
        if (levels.get(model)?.[L - 1] && (!STAND_IN[model] || loadedMask.array[m] & (1 << STAND))) continue;
        load(model, L - 1);
        addStandIn(model);
        yield "draws";
      }
    // The loose ones may have changed slots meanwhile (update: patch).
    if (staged && keepWalks)
      for (const [from, to] of [[stillFrom, statics.length], [statics.length + movingFrom, statics.length + moving.length]])
        for (let k = from; k < to; k++) {
          const inst = next[k];
          prev[k] = inst ? (slotAt(inst) ?? 0xffffffff) : 0xffffffff;
        }
    // The list drawn now never had its walks carried in (its pipelines were
    // still compiling, or both lists came between two frames): its slots hold
    // the state of the list before it, or nothing, and a copy that took its
    // walk from there never walked again. So each looks where that one would have.
    if (keepWalks && carryPending) {
      const before = asked ?? (previous.array as Uint32Array);
      for (let k = 0; k < n; k++) if (prev[k] !== 0xffffffff) prev[k] = before[prev[k]];
    }
    // The swap, in one step: the new list goes in whole.
    if (grows) {
      yield* resizeSteps(room, { posYaw: p, scaleStretch: sc, tilts: t, info: inf, startState: st, play: pl, previous: prev });
      // They are the buffers' own now.
      staging.clear();
    } else if (staged && !first)
      for (const [a, arr] of [[posYaw, p], [scaleStretch, sc], [tilts, t], [info, inf], [startState, st], [play, pl], [previous, prev]] as const)
        (a.array as Float32Array | Uint32Array).set(arr.subarray(0, n * a.itemSize));
    frameAt.copy(from);
    onTowns = towns;
    stoodAt = towns.relief;
    instances = next;
    firstDynamic = statics.length;
    firstDriven = statics.length + moving.length;
    slotOf = slots;
    side = nextSide;
    townSlots = indexed;
    looseSlots = looseNew;
    for (const listener of placedListeners) listener((inst) => baseSlot(inst) ?? -1);
    baseList = base;
    baseCounts = new Map(order.map((m) => [m, totals[m]]));
    looseList = loose;
    looseStill = stillFrom;
    looseMoving = firstDynamic + movingFrom;
    staysPut = false;
    setOffsets();
    carryPending = true;
    if (touchAgain) {
      touchAgain = false;
      touched = true;
    }
    // New copies: every draw may be needed until the GPU says otherwise.
    for (const d of draws) d.seen = now;
    strides.needsUpdate = true;
    // Only the stretch in use is sent (the buffers have room for 1.25-2.5x
    // as many); past it the cull never reads.
    // Grown ones are sent whole as they are made on the GPU.
    if (!grows)
      for (const a of [posYaw, scaleStretch, tilts, info, startState, previous, play]) {
        a.clearUpdateRanges();
        a.addUpdateRange(0, Math.max(1, n) * a.itemSize);
        a.needsUpdate = true;
      }
    shown?.();
    requestRender();
  }
  /** An empty slot: no flags, so the cull passes over it. */
  const clearInfo = (n: number, a = info.array) => {
    const o = n * 4;
    a[o] = a[o + 1] = a[o + 2] = a[o + 3] = 0;
  };
  /** Each model's stretch of the lists the cull fills, from how many copies it has. */
  const setOffsets = () => {
    const counts = new Map(baseCounts);
    for (const i of looseList) {
      if (!MODELS[i.model]) continue;
      const m = recOf(i.model).index;
      counts.set(m, (counts.get(m) ?? 0) + 1);
    }
    let offset = 0;
    for (const [m, count] of counts) {
      offsets.array[m] = offset;
      offset += count;
    }
    offsets.needsUpdate = true;
    draws.forEach((d, i) => {
      d.mesh.userData.listBase = d.mesh.userData.level * capacity + offsets.array[d.mesh.userData.model];
      writeDraw(i, d.mesh);
    });
    // The lightest level of every model at once (the GPU asks for nearer ones).
    for (const model of counts.keys()) {
      load(modelNames[model], L - 1);
      addStandIn(modelNames[model]);
    }
    loadAsked();
  };
  /**
   * The loose copies replaced in their own stretches: all of them written
   * again (their fields change in place too: plants stood on new ground, a
   * crew gone still), the rest of the buffers left as they are. False when
   * they don't fit: the whole list is placed again, with more room.
   */
  const patch = (list: ModelInstance[]): boolean => {
    const still: ModelInstance[] = [];
    const moving: ModelInstance[] = [];
    for (const i of list) if (MODELS[i.model]) (i.dynamic ? moving : still).push(i);
    if (still.length > firstDynamic - looseStill || moving.length > firstDriven - looseMoving) return false;
    const now = performance.now() / 1000;
    const prev = previous.array as Uint32Array;
    if (!staysPut) {
      for (let k = 0; k < instances.length; k++) prev[k] = k;
      previous.clearUpdateRanges();
      upload(previous, 0, instances.length);
      staysPut = true;
    }
    const stretches = [
      [looseStill, firstDynamic, still],
      [looseMoving, firstDriven, moving],
    ] as const;
    const added = new Set<string>();
    // Where each one was, before any slot is written over.
    for (const [from, , copies] of stretches)
      copies.forEach((inst, k) => {
        const at = looseSlots.get(inst);
        prev[from + k] = at ?? 0xffffffff;
        if (at === undefined) added.add(inst.model);
      });
    looseSlots.clear();
    for (const [from, end, copies] of stretches) {
      copies.forEach((inst, k) => {
        const n = from + k;
        const r = recOf(inst.model);
        write(n, inst);
        writeInfo(n, inst, info.array, r);
        writeStart(n, inst, now, startState.array, r);
        writePlay(n, inst, play.array as Float32Array, r);
        instances[n] = inst;
        looseSlots.set(inst, n);
      });
      // The slots the last ones filled past these.
      let to = from + copies.length;
      for (; to < end && instances[to]; to++) {
        instances[to] = null;
        clearInfo(to);
      }
      for (const a of [posYaw, scaleStretch, tilts, info, startState, previous, play]) upload(a, from, to);
    }
    strides.needsUpdate = true;
    looseList = list;
    setOffsets();
    carryPending = true;
    // The new ones' draws may be needed until the GPU says otherwise.
    for (const d of draws) if (added.has(modelNames[d.mesh.userData.model])) d.seen = now;
    return true;
  };
  /** The loose copies of a list there is room for: those shown already, then the new ones in their order. */
  const fitting = (list: ModelInstance[]) => {
    let still = firstDynamic - looseStill;
    let moving = firstDriven - looseMoving;
    const kept: ModelInstance[] = [];
    for (const shown of [true, false])
      for (const i of list) if (looseSlots.has(i) === shown && (i.dynamic ? moving-- : still--) > 0) kept.push(i);
    return kept;
  };
  const place = (base: ModelInstance[], loose: ModelInstance[], towns = onTowns, shown?: () => void) => {
    placing?.cancel();
    placing = null;
    dropComing();
    // These loose copies are the newest.
    looseWanted = null;
    // A short list (a story's few copies, the start) at once; a large one
    // over a few frames.
    if (!work || base.length + loose.length < PLACE_CHUNK * 2) {
      runAll(placeSteps(base, loose, false, towns, shown));
      return;
    }
    letStagingGo();
    const handle: WorkHandle = work.add("models place", placeSteps(base, loose, true, towns, shown), {
      priority: -1,
      drawless: true,
      onDone: () => {
        if (placing === handle) placing = null;
      },
    });
    placing = handle;
  };
  let touched = false;
  // Touched while a list was being placed: its copies may have been staged
  // with their old flags, so they are looked at again after the swap.
  let touchAgain = false;

  // --- Reading back what the GPU wanted, and what it drew ----------------------------
  let reading = false;
  let lastRead = 0;
  const stats = { draws: 0, tris: 0, copies: 0 };
  // Read back into two buffers kept for good, and only the models known: a
  // new buffer per read (and the whole 160 kB of draw arguments, 5 times a
  // second) was most of this file's garbage. The lists' lengths (`counts`)
  // say the same as the arguments: each draw's count is its list's.
  const wantedBack = new THREE.ReadbackBuffer(wanted.array.byteLength);
  const countsBack = new THREE.ReadbackBuffer(counts.array.byteLength);
  wantedBack.name = "models-wanted";
  countsBack.name = "models-counts";
  const counted = new Uint8Array(MAX_MODELS * S);
  // ?depurar: the copies each draw had at the last read-back, the models
  // hidden by hand and a level-of-detail scale set by hand (to look at a
  // card and its model side by side).
  let lastDrawn: number[] = [];
  let hidden: Set<string> | null = null;
  /** The models drawn at least once (`seen`). */
  const seenOnce = new Set<string>();
  let lodByHand: number | null = null;
  const readBack = async () => {
    reading = true;
    const since = jumpAt;
    const models = modelNames.length;
    try {
      const [w, c] = await Promise.all([
        renderer.getArrayBufferAsync(wanted, wantedBack as never, 0, Math.max(1, models * W) * 4),
        renderer.getArrayBufferAsync(counts, countsBack as never, 0, Math.max(1, models * S) * 4),
      ]);
      const want = new Uint32Array((w as unknown as THREE.ReadbackBuffer).buffer as ArrayBuffer);
      let any = false;
      for (let m = 0; m < models; m++) {
        for (let l = 0; l < L; l++)
          if (want[m * W + l]) {
            any = true;
            if (want[m * W + l] & (ASK_LOAD | ASK_SHOW)) load(modelNames[m], l);
          }
        if (want[m * W + L]) {
          any = true;
          wantCard(modelNames[m]);
        }
        for (let l = L + 1; l < W; l++) if (want[m * W + l]) any = true;
      }
      if (any) {
        wanted.array.fill(0);
        wanted.needsUpdate = true;
      }
      const drawn = new Uint32Array((c as unknown as THREE.ReadbackBuffer).buffer as ArrayBuffer);
      lastDrawn = draws.map((d) => (d.counter < drawn.length ? drawn[d.counter] : 0));
      let dc = 0;
      let tris = 0;
      let copies = 0;
      counted.fill(0);
      const at = performance.now() / 1000;
      // Asleep (update) until now: the map may be still, so draw again to show it.
      const wake = (d: Draw) => {
        if (d.ready && at - d.seen >= 2) requestRender();
        d.seen = at;
      };
      // Fade draws and cards asked to be shown (the cull's FADE bits).
      for (const d of draws) {
        const ud = d.mesh.userData;
        const slot = ud.level as number;
        if (slot >= VIEW_LISTS ? want[ud.model * W + WANTS + slot - VIEW_LISTS] : slot >= FADE ? want[ud.model * W + L + 1 + slot - FADE] : slot === CARD && want[ud.model * W + L]) wake(d);
        else if (slot === STAND && want[ud.model * W] & ASK_STAND) wake(d);
        // And a level some copy asked to go to, or is fading into or out of: it is the one drawn as the fade ends.
        else if (slot < L && (want[ud.model * W + slot] & ASK_SHOW || want[ud.model * W + L + 1 + slot] || drawn[ud.model * S + FADE + slot])) wake(d);
      }
      for (const d of draws) {
        const n = d.counter < drawn.length ? drawn[d.counter] : 0;
        if (!n) continue;
        wake(d);
        // The shadow maps' draws are not the view's (the triangle budget is for those).
        if ((d.mesh.userData.level as number) >= VIEW_LISTS) continue;
        dc++;
        tris += n * d.tris;
        if (!counted[d.counter]) {
          counted[d.counter] = 1;
          copies += n;
        }
      }
      // The draws a jump woke (update) that two read-backs begun since found
      // empty: hidden again. Not those of a step's own models, few and moving
      // in and out of the picture.
      if (since === jumpAt && ++jumpReads === 2)
        for (const d of draws) if (d.seen === jumpAt && (asked.get(modelNames[d.mesh.userData.model]) ?? WARM_LATER) === WARM_LATER) d.seen = -Infinity;
      stats.draws = dc;
      stats.tris = tris;
      stats.copies = copies;
      const was = budgetBias;
      if (tris > TRIANGLE_BUDGET) budgetBias = Math.max(0.35, budgetBias * 0.85);
      else if (tris < TRIANGLE_BUDGET * 0.75 && budgetBias < 1) budgetBias = Math.min(1, budgetBias * 1.08);
      if (budgetBias !== was) requestRender();
    } catch {
      // The renderer went away meanwhile (the page closed).
    } finally {
      // Mapped until released, and a mapped one can't be read into again.
      wantedBack.release();
      countsBack.release();
      reading = false;
    }
  };

  const frustum = new THREE.Frustum();
  const projScreen = new THREE.Matrix4();
  const update = () => {
    const now = performance.now() / 1000;
    animTime.value = now;
    // The copies' origin by the camera (originNode), in step with the group.
    // Down near the ground far from where the places are measured from: placed again, measured from here.
    if (capacity && !placing && camera.position.y < 0.5 && Math.max(Math.abs(camera.position.x - frameAt.x), Math.abs(camera.position.z - frameAt.z)) > FRAME_REACH) place(baseList, looseWanted ?? looseList);
    originAt.set(Math.round(camera.position.x * 100) / 100, 0, Math.round(camera.position.z * 100) / 100);
    if (!group.position.equals(originAt)) {
      group.position.copy(originAt);
      group.updateMatrixWorld();
    }
    // No copies are published while the first draws are being prepared.
    if (!capacity || (placing && !instances.length)) return;
    // The loose copies asked for since. While a list is placed (up to a
    // second at 30 E.C.) they go into the one still drawn, and again into the
    // new one, made before them. A frame after a change, its walks carried over.
    if (looseWanted && (!placing || looseWanted !== looseShown)) {
      if (carryPending) requestRender();
      else if (placing) {
        looseShown = looseWanted;
        if (!patch(looseWanted)) patch(fitting(looseWanted));
      } else {
        looseShown = null;
        const wanted = looseWanted;
        looseWanted = null;
        if (!patch(wanted)) {
          // What fits is shown now: the whole list, with more room, takes up to a second.
          patch(fitting(wanted));
          place(baseList, wanted);
        }
      }
    }
    // The moving copies: their stretch of the buffers.
    let resized = false;
    let played = false;
    let leaned = false;
    // Not the driven ones (51,000 of the 56,000 at 30 E.C.): the GPU writes
    // their places, and nothing else of theirs changes between placements
    // (models.ts `driven`; pollCheck() counts any that did).
    if (firstDynamic < firstDriven) {
      const a = posYaw.array;
      for (let n = firstDynamic; n < firstDriven; n++) {
        const inst = instances[n];
        if (!inst) continue;
        const o = n * 4;
        a[o] = inst.position.x - frameAt.x;
        a[o + 1] = inst.position.y;
        a[o + 2] = inst.position.z - frameAt.z;
        a[o + 3] = inst.yaw;
        // A fallen soldier's lean (gabaon.ts) comes and goes.
        const t = tilts.array;
        const tx = inst.tilt?.[0] ?? 0;
        const tz = inst.tilt?.[1] ?? 0;
        const set = inst.sail === undefined ? t[o + 2] : -inst.sail;
        if (t[o] !== Math.fround(tx) || t[o + 1] !== Math.fround(tz) || t[o + 2] !== Math.fround(set)) {
          t[o] = tx;
          t[o + 1] = tz;
          t[o + 2] = set;
          leaned = true;
        }
        // Grown or shrunk in place (a story's people seen from afar).
        if (scaleStretch.array[o] !== Math.fround(inst.scale * METER)) {
          write(n, inst);
          writeInfo(n, inst);
          resized = true;
        }
        // The story's pooled copies change roles: a clip given or taken.
        if (writePlay(n, inst)) {
          played = true;
          resized = true;
        }
        // Shown, hidden, boarded or landed in place (a tale's throw, a
        // boat's passengers): flags written at placement go stale here.
        const f = flagsOf(inst);
        if (info.array[o + 3] !== f) {
          info.array[o + 3] = f;
          resized = true;
        }
      }
      if (played) upload(play, firstDynamic, firstDriven);
      upload(posYaw, firstDynamic, firstDriven);
      if (leaned) upload(tilts, firstDynamic, firstDriven);
      if (resized) {
        upload(scaleStretch, firstDynamic, firstDriven);
        upload(info, firstDynamic, firstDriven);
      }
    }
    originRel.subVectors(originAt, frameAt);
    footPatch.value.x = footFrom.x - frameAt.x;
    footPatch.value.y = footFrom.y - frameAt.z;
    standC.value = reliefNow / stoodAt;
    dt.value = lastUpdate ? now - lastUpdate : 0;
    lastUpdate = now;
    firstMoving.value = firstDynamic;
    if (touched) {
      touched = false;
      let from = instances.length;
      let to = 0;
      for (let n = 0; n < instances.length; n++) {
        const inst = instances[n];
        if (!inst) continue;
        const f = flagsOf(inst);
        if (info.array[n * 4 + 3] === f) continue;
        info.array[n * 4 + 3] = f;
        from = Math.min(from, n);
        to = n + 1;
      }
      upload(info, from, to);
    }
    camera.getWorldPosition(eye.value);
    camera.updateMatrixWorld();
    projScreen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(projScreen, camera.coordinateSystem, camera.reversedDepth);
    for (let k = 0; k < 6; k++) {
      const p = frustum.planes[k];
      (planes.array[k] as THREE.Vector4).set(p.normal.x, p.normal.y, p.normal.z, p.constant);
    }
    far.value = camera.far;
    pixels.value = renderer.domElement.clientHeight / (2 * Math.tan((camera.fov * Math.PI) / 360));
    // Eased toward the scale wanted (~0.4 s): the triangle budget's steps
    // and dynamic resolution's moved every limit at once, and everything
    // near one popped together; eased, copies go through their fade bands.
    const lodWanted = lodByHand ?? lodScale(renderer as unknown as Parameters<typeof lodScale>[0], camera.fov) * budgetBias;
    if (lodByHand !== null || !lodNow) lodNow = lodWanted;
    else {
      lodNow += (lodWanted - lodNow) * (1 - Math.exp(-Math.min(dt.value, 0.25) / 0.4));
      if (Math.abs(lodWanted - lodNow) > lodWanted * 0.002) requestRender();
      else lodNow = lodWanted;
    }
    lod.value = lodNow;
    passes.cull.count = Math.max(1, instances.length);
    passes.reset.count = Math.max(1, modelNames.length * S);
    passes.args.count = Math.max(1, draws.length);
    passes.gait.count = Math.max(1, instances.length - firstDynamic);
    passes.carry.count = passes.settle.count = Math.max(1, instances.length);
    const jump = eye.value.distanceTo(lastEye);
    // Each draw costs the renderer some 50 µs of CPU even when the GPU's
    // list for it is empty; most are (the levels and cards of models out
    // of view or range). A draw whose list was empty in the read-backs of
    // the last two seconds is left out; it comes back with the first
    // read-back that finds copies in it or asking for it (a fifth of a second
    // later at most). Before the cull, which must know what this frame shows.
    // (Seconds with frames: after a rest of the map, with life off, all would
    // be two seconds old at once and gone from its first frame. Half a second
    // of a long frame still counts, or a slow machine would never let a draw
    // sleep; and the jump's mark moves with its draws, which readBack tells
    // by it.)
    if (dt.value > 0.5) {
      const rest = dt.value - 0.5;
      for (const d of draws) d.seen = Math.min(now, d.seen + rest);
      jumpAt = Math.min(now, jumpAt + rest);
    }
    // A jump of the camera (a cut in a story's shots, a seek, the end of a
    // flight) needs draws the last views didn't: all are shown again until
    // two read-backs have told which (readBack).
    if (jump > Math.max(0.0005, 0.25 * Math.max(eye.value.y, 1e-4))) {
      for (const d of draws) d.seen = now;
      jumpAt = now;
      jumpReads = 0;
    }
    lastEye.copy(eye.value);
    // The levels, fade draws and cards shown now, for the cull. (`waits`: hidden by the scene, sceneWarm.ts.)
    shownBits.fill(0);
    hiddenBits.fill(0);
    for (const d of draws) {
      const ud = d.mesh.userData;
      d.mesh.visible = d.ready && now - d.seen < 2 && !hidden?.has(modelNames[ud.model]);
      const slot = ud.level as number;
      const on = d.mesh.visible && !ud.waits;
      if (slot < L) (on ? shownBits : hiddenBits)[ud.model] |= 1 << (LEVEL_SHOWN + slot);
      else if (slot >= VIEW_LISTS) (on ? shownBits : hiddenBits)[ud.model] |= 1 << (CAST_SHOWN + slot - VIEW_LISTS);
      else if (!on) continue;
      else if (isFade(slot) && fadesReady.has(ud.model * L + slot - FADE)) shownBits[ud.model] |= 1 << slot;
      else if (slot === CARD) shownBits[ud.model] |= 1 << CARD_SHOWN;
    }
    const keep = ~(((1 << L) - 1) << FADE) & ~(1 << CARD_SHOWN) & ~(((1 << L) - 1) << LEVEL_SHOWN) & ~(((1 << CAST_LISTS) - 1) << CAST_SHOWN);
    const lm = loadedMask.array as Uint32Array;
    for (let m = 0; m < modelNames.length; m++) {
      // (A level of several parts: all of them.)
      const next = ((lm[m] & keep) | (shownBits[m] & ~hiddenBits[m])) >>> 0;
      if (next !== lm[m]) {
        lm[m] = next;
        loadedDirty = true;
      }
    }
    if (loadedDirty) {
      loadedDirty = false;
      loadedMask.needsUpdate = true;
    }
    frameList.length = 0;
    // (The walks wait for their pipelines, a moment after the first list.)
    const carried = carryPending && ikCompiled;
    if (carried) frameList.push(passes.carry, passes.settle);
    if (instances.length > firstDriven)
      for (const p of drivenPasses) {
        if (typeof p !== "function") frameList.push(p);
        else {
          const list = p();
          if (list) for (const q of list) frameList.push(q);
        }
      }
    if (ikCompiled && instances.length > firstDynamic) frameList.push(passes.gait);
    if (legsReady.size && ikCompiled) {
      animTimeC.value = animTime.value;
      passes.ikPick.count = Math.max(1, instances.length);
      const { count, moving } = gaze.update(now, eye.value, lookRows);
      looking.value = count;
      frameList.push(passes.ikReset, passes.ikPick);
      if (count) {
        passes.ikLook.count = count;
        frameList.push(passes.ikLook);
      }
      if (moving) requestRender();
      frameList.push(passes.ikSolve);
    }
    hizOn.value = 0;
    if (hiz.ready(jump)) {
      for (const pass of hiz.passes) frameList.push(pass);
      hizOn.value = 1;
    }
    frameList.push(passes.reset, passes.cull, passes.args);
    renderer.compute(frameList);
    if (carried) carryPending = false;
    else if (carryPending) requestRender();
    if (!reading && now - lastRead > 0.2) {
      lastRead = now;
      readBack();
    } else if (!trailing) {
      // A frame that read nothing back: one more a little later does, so
      // the map comes to rest with the draws its last view needs.
      trailing = window.setTimeout(() => {
        trailing = 0;
        requestRender(true);
      }, 250);
    }
  };
  let trailing = 0;
  // The last jump of the camera (s), and the read-backs begun since.
  let jumpAt = -1;
  let jumpReads = 0;
  const fadesReady = new Set<number>();
  const shownBits = new Uint32Array(MAX_MODELS);
  const hiddenBits = new Uint32Array(MAX_MODELS);
  const lastEye = new THREE.Vector3(Infinity, 0, 0);

  // [reflections hook, row 48] The water's mirror (webgpu/reflections.ts)
  // draws the houses, the great buildings and the boats from the mirrored
  // camera: their lists are the view's, so the cull runs once more for the
  // mirrored view (no occlusion test: the depth is the main view's), the
  // mirror is drawn, and the cull runs again for the main view (the
  // occlusion pyramid this frame's update built is still there). Three
  // small dispatches; the GPU keeps them in order with the two renders.
  const mirrorPasses: N[] = [];
  const kept = { eye: new THREE.Vector3(), planes: Array.from({ length: 6 }, () => new THREE.Vector4()), hiz: 0, active: false };
  const cullFor = (cam: THREE.Camera | null) => {
    if (!capacity || !passes || (placing && !instances.length)) return;
    const p = planes.array as THREE.Vector4[];
    if (cam) {
      if (!kept.active) {
        kept.eye.copy(eye.value);
        p.forEach((v, k) => kept.planes[k].copy(v));
        kept.hiz = hizOn.value;
        kept.active = true;
      }
      cam.updateMatrixWorld();
      cam.getWorldPosition(eye.value);
      projScreen.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
      frustum.setFromProjectionMatrix(projScreen, camera.coordinateSystem, camera.reversedDepth);
      for (let k = 0; k < 6; k++) {
        const q = frustum.planes[k];
        p[k].set(q.normal.x, q.normal.y, q.normal.z, q.constant);
      }
      hizOn.value = 0;
      mirrored.value = 1;
    } else {
      if (!kept.active) return;
      kept.active = false;
      mirrored.value = 0;
      eye.value.copy(kept.eye);
      p.forEach((v, k) => v.copy(kept.planes[k]));
      hizOn.value = kept.hiz;
    }
    mirrorPasses.length = 0;
    mirrorPasses.push(passes.reset, passes.cull, passes.args);
    renderer.compute(mirrorPasses);
  };

  return {
    group,
    /**
     * Shadows: `toLight` the key light's direction (null: none), `reach` how
     * far from the camera the shadow maps go (world units), `boxes` where
     * each cascade's map lies (shadows.ts).
     */
    setShadows(toLight: THREE.Vector3 | null, reach: number, boxes: CastBoxes) {
      castRight.value.copy(boxes.right);
      castUp.value.copy(boxes.up);
      boxes.at.forEach((b, c) => {
        (castBox.array[c] as THREE.Vector4).copy(b);
        castSize.array[c] = boxes.size[c];
      });
      if (!toLight || toLight.y <= 0.02) {
        sweepFar.value = 0;
        return;
      }
      sweepDir.value.copy(toLight).negate();
      // A thing as tall as its radius x2 throws a shadow 2r/tan(elevation) long.
      sweepPer.value = Math.min(12, (2 * Math.sqrt(1 - toLight.y * toLight.y)) / toLight.y);
      sweepFar.value = reach;
    },
    /**
     * The copies on the map, shown from the next update() on. `loose`: those
     * that come and go as the camera moves, never driven; setLoose changes
     * them alone. `towns`: how many of the first are the towns', and the
     * relief of the ground they stand on (setRelief). `shown`: called in the
     * step that puts this list on screen (never, if a newer one comes first).
     */
    set(base: ModelInstance[], loose: ModelInstance[] = [], towns: OnTowns = { count: 0, relief: 1 }, shown?: () => void) {
      place(base, loose, towns, shown);
    },
    /**
     * Asks for the files of copies about to come: each model's lightest level,
     * and the one the camera would see from here. The function returned says
     * whether all can be drawn (a file that failed isn't waited for).
     * `eye`: where the camera will be, when it is on its way.
     */
    bring(copies: Iterable<Pick<ModelInstance, "model" | "position" | "scale">>, eye: THREE.Vector3 = camera.position) {
      const nearest = new Map<string, number>();
      for (const { model, position, scale } of copies) {
        if (!MODELS[model]) continue;
        const d = position.distanceTo(eye) / (recOf(model).factor * scale);
        if (d < (nearest.get(model) ?? Infinity)) nearest.set(model, d);
      }
      for (const [model, d] of nearest) {
        sooner.add(model);
        loadEarly(model, L - 1);
        const level = LEVELS.findIndex((l) => d < l.until * lod.value);
        if (level >= 0) loadEarly(model, level);
      }
      return () =>
        [...nearest.keys()].every((model) => {
          const list = levels.get(model) ?? [];
          if (list[L - 1] === "failed") return true;
          // One of its levels in, and its draws not kept hidden while their pipelines are made (sceneWarm.ts).
          return list.some((lvl, l) => typeof lvl === "object" && loadedMask.array[indexOf(model)] & (1 << l) && lvl.draws.every((d) => !d.mesh.userData.waits));
        });
    },
    /** The ground's height factor as drawn now: the towns' still copies follow it until they come standing on it. */
    setRelief(k: number) {
      reliefNow = k;
    },
    /** The loose copies alone replaced, by the next update(). */
    setLoose(loose: ModelInstance[]) {
      looseWanted = loose;
      requestRender();
    },
    /**
     * A story's step begins: the people it names (`named`) have their files
     * read and their pipelines made before anything else, then the rest of
     * its scene (`cast`). `ahead`: the next step's people, after all the rest.
     */
    prefer(named: string[], cast: string[]) {
      asked = new Map([...cast.map((m) => [m, WARM_CAST] as const), ...named.map((m) => [m, WARM_STORY] as const)]);
      loadAsked();
    },
    ahead(named: string[]) {
      // (One asked for already, by this step or the town, keeps its turn.)
      for (const m of named) if (!asked.has(m) && !levels.has(m)) asked.set(m, WARM_LATER);
      loadAsked();
    },
    /** Whether a copy can be seen: it has its place in the list drawn, and its model has been on screen. */
    seen(inst: ModelInstance) {
      if (slotAt(inst) === undefined) return false;
      if (seenOnce.has(inst.model)) return true;
      const m = indexOf(inst.model);
      if (!((loadedMask.array as Uint32Array)[m] & ~REFLECTS)) return false;
      const drawn = draws.some(({ mesh }, i) => lastDrawn[i] > 0 && mesh.visible && mesh.userData.model === m && (mesh.userData.level as number) <= CARD);
      if (drawn) seenOnce.add(inst.model);
      return drawn;
    },
    touch() {
      touched = true;
      touchAgain = !!placing;
    },
    update,
    /**
     * The ground round the camera for the feet on hills (null: none): a grid
     * from (x0, z0) by (dx, dz), world units, heights as drawn (relief included).
     */
    setFootGround(g: { x0: number; z0: number; dx: number; dz: number; cols: number; rows: number; heights: Float32Array } | null) {
      if (!g || g.cols > FOOT_SIDE || g.rows > FOOT_SIDE || g.cols < 2 || g.rows < 2) {
        footSize.value.set(0, 0);
        return;
      }
      (footHeights.array as Float32Array).set(g.heights);
      footHeights.clearUpdateRanges();
      footHeights.addUpdateRange(0, g.cols * g.rows);
      footHeights.needsUpdate = true;
      footFrom.set(g.x0, g.z0);
      footPatch.value.set(g.x0 - frameAt.x, g.z0 - frameAt.z, g.dx, g.dz);
      footSize.value.set(g.cols, g.rows);
      requestRender();
    },
    /** ?depurar: metres added to every left and right foot's ground. */
    footTest(left: number, right: number) {
      footTest.value.set(left, right);
      requestRender();
    },
    /** ?depurar: how much more one leg may bend than the other while walking (metres). */
    set footCap(m: number) {
      legCap.value = m;
      requestRender();
    },
    /** ?depurar: the feet on hills on (1) or off (0). */
    set feetOn(k: number) {
      ikOn.value = k;
      requestRender();
    },
    /**
     * ?depurar: the people whose feet are set now, read back: per person its
     * weight, hips' drop, lean and copy, and each planted foot's sole against
     * the ground as baked and now (metres, + above it).
     */
    async feet() {
      const [count, out] = await Promise.all([renderer.getArrayBufferAsync(ikSlots), renderer.getArrayBufferAsync(ikOut)]);
      const n = Math.min(IK_SLOTS, new Uint32Array(count as ArrayBuffer)[0]);
      const f = new Float32Array(out as ArrayBuffer);
      const people = [];
      // A person eased out entirely (weight 0) must get no correction at all.
      let idle = 0;
      for (let k = 0; k < n; k++) {
        // A looker's head is turned whatever its feet do.
        if (f[(k * IK_ROWS + IK_ROWS - 1) * 4] > 0 || k < looking.value) continue;
        for (let g = 0; g < IK_GROUPS; g++)
          for (let r = 0; r < 3; r++)
            for (let c = 0; c < 4; c++) idle = Math.max(idle, Math.abs(f[((k * IK_ROWS + g * 3 + r) * 4 + c)] - (r === c ? 1 : 0)));
      }
      for (let k = 0; k < n; k++) {
        const o = (k * IK_ROWS + IK_ROWS - 2) * 4;
        const [bl, br, al, ar, w, drop, lean, copy] = f.subarray(o, o + 8);
        const feet = [[bl, al], [br, ar]].filter(([b]) => b < 900);
        people.push({ copy, model: modelNames[instances[copy]?.model ? indexOf(instances[copy].model) : 0], weight: w, drop, lean, feet });
      }
      return { ground: footSize.value.toArray(), patch: footPatch.value.toArray(), on: ikOn.value, legs: [...legsReady].map((m) => modelNames[m]), picked: new Uint32Array(count as ArrayBuffer)[0], idleError: idle, people };
    },
    /** ?depurar: who looks at something, and how far each has turned (degrees). */
    looks: () => ({ drawn: looking.value, ...gaze.state() }),
    placementMemory: () => ({ capacity, townSlots, otherSlots: slotOf.size, sharedBytes: capacity * 4 * 4 * 4 }),
    clipMemory: () => {
      const textures = new Set<THREE.DataTexture>();
      for (const list of levels.values()) for (const lvl of list) if (typeof lvl === "object" && lvl.texture) textures.add(lvl.texture);
      let original = 0;
      let pending = 0;
      let gaze = 0;
      for (const tex of textures) {
        original += tex.image.width * tex.image.height * 4 * 2;
        pending += tex.image.data?.byteLength ?? 0;
        gaze += legsAt.get(tex)?.rig?.data.byteLength ?? 0;
      }
      return { textures: textures.size, original, pending, gaze };
    },
    /** ?depurar: where the copies of these models are now (read back: the crowds walk on the GPU). */
    async whereAre(models: string[]) {
      const data = new Float32Array((await renderer.getArrayBufferAsync(posYaw)) as ArrayBuffer);
      const out: { copy: number; model: string; x: number; y: number; z: number; yaw: number }[] = [];
      instances.forEach((inst, n) => {
        if (inst && models.includes(inst.model)) out.push({ copy: n, model: inst.model, x: data[n * 4] + frameAt.x, y: data[n * 4 + 1], z: data[n * 4 + 2] + frameAt.z, yaw: data[n * 4 + 3] });
      });
      return out;
    },
    /** [reflections hook, row 48] The cull for the water's mirror (`cam`), then back to the view's (null). */
    cullFor,
    /** After each frame is drawn: the scene pass's depth (post.depth()), for the next frame's occlusion test. */
    afterRender(depth: THREE.Texture | null) {
      hiz.afterRender(depth);
      releaseRetired();
    },
    /** ?depurar: the occlusion test on or off. */
    setOcclusion(on: boolean) {
      hizOff = !on;
      requestRender();
    },
    triangles: () => stats.tris,
    /**
     * scripts/bake-cards.mjs: bakes one model's card here (its lightest level
     * loaded first), at the normal budget's tile, and returns its pixels
     * (RGBA, rows as in the target) with its size and middle. Null for a
     * model that has no card (a great building).
     */
    async bakeCard(model: string) {
      offlineOff = true;
      if (!MODELS[model] || MODELS[model].kind === "hero") return null;
      indexOf(model);
      load(model, L - 1);
      for (let i = 0; i < 600 && typeof levels.get(model)?.[L - 1] !== "object"; i++) {
        if (levels.get(model)?.[L - 1] === "failed") return null;
        await new Promise((r) => setTimeout(r, 100));
      }
      const lvl = levels.get(model)?.[L - 1];
      if (typeof lvl !== "object") return null;
      if (PROCEDURAL[model]) await new Promise<void>((r) => onMasonryMaps(r));
      const object = new THREE.Group();
      for (const p of lvl.parts) {
        const masonry = p.material.userData.masonry as number | undefined;
        const mat = masonry !== undefined ? masonryNodeMaterial(masonry, { dressed: p.material.userData.masonryDressed === true }) : p.material.userData.fronds ? frondBake(p.material as THREE.MeshStandardMaterial) : p.material;
        const mesh = new THREE.Mesh(p.geometry, mat);
        mesh.matrixAutoUpdate = false;
        mesh.matrix.copy(p.local);
        object.add(mesh);
      }
      const tile = cardTile(MODELS[model].meters, "normal");
      // In the map's daylight (bakeLight): scripts/bake-cards.mjs checks the page is in it.
      const light = bakeLight(scene);
      if (!light) throw new Error("bakeCard: the map is not in daylight (or its sky's reflection isn't made yet)");
      const imp = runAll(bakeImpostorSteps(renderer as unknown as Parameters<typeof bakeImpostorSteps>[0], object as never, { tile, light }));
      const target = imp.target as THREE.RenderTarget;
      const pixels = (await renderer.readRenderTargetPixelsAsync(target, 0, 0, target.width, target.height)) as Uint8Array;
      imp.dispose();
      let text = "";
      for (let i = 0; i < pixels.length; i += 0x8000) text += String.fromCharCode(...pixels.subarray(i, i + 0x8000));
      return { width: target.width, height: target.height, tile, size: imp.size, middle: imp.middle, rgba: btoa(text) };
    },
    /**
     * Copies driven from outside (plans/performance-assessment.md #13:
     * crowds stepped on the GPU). Mark them `driven` (and `dynamic`) before
     * set(): update() then sends nothing for them, and a pass added here
     * writes their places into `places()` (x, y, z, yaw a slot), at the
     * slots `slotOf` gives once their list is placed (`onPlaced` says when:
     * a large list is placed over a few frames). The passes run each frame
     * after the carry and before the gait and the cull. The buffers are made
     * anew when the copies outgrow them: `places` (to write) and `placed`
     * (to read) are the nodes of whichever is in use.
     */
    driven: {
      places: (): N => driving,
      placed: (): N => vertex.pos,
      /** What `places` measures x and z from (now, and as a node), and the group and origin (from there) its copies are drawn in. */
      from: frameAt,
      fromNode: frameNode,
      group,
      originNode,
      slotOf: (inst: ModelInstance) => slotAt(inst) ?? -1,
      onPlaced(listener: (slotOf: (inst: ModelInstance) => number) => void) {
        placedListeners.add(listener);
        return () => void placedListeners.delete(listener);
      },
      addPass(pass: N | (() => N[] | null)) {
        drivenPasses.push(pass);
        requestRender();
        return () => {
          const i = drivenPasses.indexOf(pass);
          if (i >= 0) drivenPasses.splice(i, 1);
        };
      },
      renderer,
    },
    /** One copy by itself, for the glow on what is picked (pickGlow.ts). */
    picked: {
      group,
      slotOf: (inst: ModelInstance) => slotAt(inst) ?? -1,
      // The picked copy alone, without the wind's sway (a glow a frame behind a swaying tree is not seen).
      place: (anim: Parameters<typeof placeCopy>[0], picked?: N) => placeCopy(anim, null, picked),
      /** The parts of the loaded level nearest `level`, the finer first. */
      parts(inst: ModelInstance, level: number) {
        const loaded = (levels.get(inst.model) ?? []).map((lvl, i) => ({ lvl, i })).filter((e): e is { lvl: Level; i: number } => typeof e.lvl === "object" && e.lvl.draws.length > 0);
        loaded.sort((a, b) => Math.abs(a.i - level) - Math.abs(b.i - level) || a.i - b.i);
        const lvl = loaded[0]?.lvl;
        // A level's first draws are its parts in order; its fade draws follow.
        return lvl ? lvl.parts.slice(0, lvl.draws.length).map((p, k) => ({ geometry: p.geometry, source: p.material, anim: lvl.draws[k].mesh.userData.anim, draw: lvl.draws[k].mesh.userData.draw as number })) : null;
      },
    },
    /**
     * ?depurar: the driven copies' path checked on the live list: up to
     * `count` moving copies driven by a pass that writes a known place for
     * each, read back, then given back to the CPU. True if every driven slot
     * holds its place and every other moving copy its own.
     */
    async drivenCheck(count = 64) {
      const chosen = instances.slice(firstDynamic, looseMoving).filter((i) => i !== null).slice(0, count);
      if (!chosen.length) return { ok: false, why: "no moving copies" };
      for (const i of chosen) i.driven = true;
      runAll(placeSteps(baseList, looseList, false));
      const slots = new THREE.StorageBufferAttribute(Uint32Array.from(chosen, (i) => slotAt(i)!), 1);
      const n = chosen.length;
      const cSlots: N = storage(slots, "uint", n).toReadOnly();
      const cOut: N = storage(posYaw, "vec4", capacity);
      const pass = Fn(() => {
        If(instanceIndex.lessThan(uint(n)), () => {
          const s = cSlots.element(instanceIndex);
          const f = float(s);
          cOut.element(s).assign(vec4(f.mul(0.5), float(1), f.negate(), float(0.25)));
        });
      })().compute(n);
      const remove = this.driven.addPass(pass);
      update();
      // What update() sent for the others (the crowds may step before the read comes back).
      const sent = new Float32Array(posYaw.array.subarray(firstDynamic * 4, firstDriven * 4));
      const data = new Float32Array((await renderer.getArrayBufferAsync(posYaw)) as ArrayBuffer);
      remove();
      let bad = 0;
      for (const i of chosen) {
        const s = slotAt(i)!;
        if (data[s * 4] !== Math.fround(s * 0.5) || data[s * 4 + 1] !== 1 || data[s * 4 + 2] !== -s || data[s * 4 + 3] !== 0.25) bad++;
      }
      // The other moving copies: as the CPU sent them (none written by the pass).
      let other = 0;
      for (let k = firstDynamic; k < firstDriven; k++) {
        const o = (k - firstDynamic) * 4;
        if (data[k * 4] !== sent[o] || data[k * 4 + 2] !== sent[o + 2]) other++;
      }
      const report = { ok: bad === 0 && other === 0, driven: n, wrong: bad, othersChanged: other, moving: firstDriven - firstDynamic };
      for (const i of chosen) delete i.driven;
      runAll(placeSteps(baseList, looseList, false));
      return report;
    },
    /**
     * ?depurar: the driven copies whose lean, size, clip or flags no longer
     * match what the GPU was sent at their placement. update() doesn't look
     * at them, so this must be 0: anything else is a change never drawn.
     */
    pollCheck() {
      let stale = 0;
      for (let n = firstDriven; n < instances.length; n++) {
        const inst = instances[n];
        if (!inst) continue;
        const o = n * 4;
        const c = clipState(recOf(inst.model).anim, inst.clip);
        const same =
          tilts.array[o] === Math.fround(inst.tilt?.[0] ?? 0) &&
          tilts.array[o + 1] === Math.fround(inst.tilt?.[1] ?? 0) &&
          scaleStretch.array[o] === Math.fround(inst.scale * METER) &&
          info.array[o + 3] === flagsOf(inst) &&
          c.every((v, k) => play.array[o + k] === Math.fround(v));
        if (!same) stale++;
      }
      return { polled: firstDriven - firstDynamic, driven: instances.length - firstDriven, stale };
    },
    /**
     * ?depurar: the buffers on the GPU against the copies they should hold
     * (after a patch above all): copies in the wrong slot, the still ones not
     * where they stand, any with another model or other flags, empty slots
     * that would draw, and people left without a walk (one that was carried
     * from a slot never filled stood stiff for good). All but the counts must be 0.
     */
    async slotsCheck() {
      if (placing || looseWanted || carryPending) return { busy: true };
      const at = instances.slice();
      const still = firstDynamic;
      const start = (startState.array as Float32Array).slice(0, at.length * 4);
      const [p, f, walk] = (await Promise.all([posYaw, info, animState].map((a) => renderer.getArrayBufferAsync(a)))).map((b) => new Float32Array(b as ArrayBuffer));
      const wrong = { slot: 0, place: 0, model: 0, flags: 0, empty: 0, walk: 0, twice: at.length - new Set(at).size };
      let empty = 0;
      at.forEach((inst, n) => {
        const o = n * 4;
        if (!inst) {
          empty++;
          if (f[o + 3]) wrong.empty++;
          return;
        }
        if (instances[n] === inst && slotAt(inst) !== n) wrong.slot++;
        if (n < still && (p[o] !== Math.fround(inst.position.x - frameAt.x) || p[o + 2] !== Math.fround(inst.position.z - frameAt.z) || p[o + 3] !== Math.fround(inst.yaw))) wrong.place++;
        if (f[o + 2] !== modelIndex.get(inst.model)) wrong.model++;
        if (f[o + 3] !== flagsOf(inst)) wrong.flags++;
        if (start[o] > 0.5 !== walk[o] > 0.5) wrong.walk++;
      });
      wrong.twice -= Math.max(0, empty - 1);
      return { copies: at.length - empty, empty, loose: looseList.length, slots: townSlots + slotOf.size + looseSlots.size, wrong };
    },
    /** ?depurar: what each draw holds (model, slot: 0-2 levels, 3 card, 4 stand-in; copies at the last read-back). */
    drawn: () => draws.map((d, i) => ({ model: modelNames[d.mesh.userData.model], slot: d.mesh.userData.level as number, copies: lastDrawn[i] ?? 0, tris: (lastDrawn[i] ?? 0) * d.tris })).filter((d) => d.copies > 0),
    /** Whether half of these models are in, one of their levels or their card (the rest may never be asked for by this view). */
    ready(models: Set<string>) {
      const mask = loadedMask.array as Uint32Array;
      const bits = ((1 << L) - 1) | (1 << CARD);
      let n = 0;
      modelNames.forEach((name, m) => {
        if (models.has(name) && mask[m] & bits) n++;
      });
      return n * 2 >= models.size;
    },
    /** ?depurar: these models not drawn (null: all drawn again). */
    hide(models: string[] | null) {
      hidden = models ? new Set(models) : null;
      requestRender();
    },
    /** ?depurar: the level-of-detail scale by hand (tiny: every copy a card; null: as measured). */
    setLodScale(scale: number | null) {
      lodByHand = scale;
      requestRender();
    },
    /** ?depurar: the kinds that may have cards. */
    cardKinds: () => Object.keys(MODELS).filter((m) => MODELS[m].kind !== "hero"),
    /** Cards still to bake (for the benchmarks' settle wait). */
    cardsPending: () => cardsPending,
    /** What the last read back says was drawn (indirect draws don't reach renderer.info). */
    stats: () => stats,
    /** For ?depurar: the models known, and each draw's model, level and copies (last read back). */
    copiesOf: (model: string) =>
      instances.flatMap((inst, n) => (inst?.model === model ? [{ n, inst, pos: Array.from(posYaw.array.slice(n * 4, n * 4 + 4)), scale: Array.from(scaleStretch.array.slice(n * 4, n * 4 + 4)), info: Array.from(info.array.slice(n * 4, n * 4 + 4)) }] : [])),
    inspect: async () => {
      const a = new Uint32Array((await renderer.getArrayBufferAsync(args)) as ArrayBuffer);
      return draws.map((d, i) => ({ model: modelNames[d.mesh.userData.model], level: d.mesh.userData.level, copies: a[i * 5 + 1], tris: d.tris }));
    },
    dispose() {
      disposed = true;
      clearTimeout(stagingIdle);
      clearTimeout(trailing);
      for (const id of lates) clearTimeout(id);
      for (const d of draws) {
        d.mesh.geometry.dispose();
      }
      for (const m of nodeMaterials.values()) m.dispose();
      for (const imp of cards.values()) imp.dispose();
      for (const page of pages) (page.target ?? page.texture).dispose();
      for (const m of pageMaterials.values()) m.dispose();
      for (const list of levels.values())
        for (const lvl of list)
          if (typeof lvl === "object") for (const p of lvl.parts) p.geometry.dispose();
      scene.remove(group);
      releaseRetired(true);
      dropComing();
      for (const a of [counts, wanted, loadedMask, offsets, drawCounter, args, drawData, strides, legs, ikSlots, ikOut, footHeights, pyramid, ...(capacity ? copyBuffers() : [])]) a.dispose();
      wantedBack.dispose();
      countsBack.dispose();
    },
  };
}
