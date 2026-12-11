// The 3D models on the WebGPU path (?webgpu): the same copies as models.ts,
// but the GPU picks what to draw. Every copy (its place, facing, size) lives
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
  cameraProjectionMatrix,
  cameraViewMatrix,
  atomicAdd,
  atomicLoad,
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
  instanceIndex,
  int,
  ivec2,
  mat3,
  mat4,
  normalGeometry,
  normalLocal,
  tangentLocal,
  positionGeometry,
  positionLocal,
  renderGroup,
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
} from "three/tsl";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { IMPOSTOR_RANGE, MODELS, LEVELS, STAND_IN, STAND_IN_RANGE, sizeFactor, type ModelInstance } from "../models";
import { COLS, ELEVATIONS, ROWS, bakeImpostorSteps, type Impostor } from "../impostors";
import { runAll, type FrameWork } from "../frameWork";
import { onMasonryMaps } from "../masonry";
import { facade } from "./blocks";
import { u } from "./common";
import { PROCEDURAL } from "../buildings";
import { animTexture, animTime, clipClock, clipState, gaitOf, type AnimData } from "../animation";
import { METER } from "../units";
import { masonryNodeMaterial, standardNodeMaterial } from "./materials";

type Part = { geometry: THREE.BufferGeometry; material: THREE.Material; local: THREE.Matrix4 };
// One draw: a part of a model at a level, drawn from that level's list.
// `seen`: when the GPU last drew copies with it (read back), in seconds.
type Draw = { mesh: THREE.Mesh; counter: number; tris: number; seen: number };
type Level = { parts: Part[]; draws: Draw[]; anim?: AnimData; texture?: THREE.DataTexture };

const MAX_MODELS = 1024;
const MAX_DRAWS = 8192;
const L = LEVELS.length;
// The lists per model: the levels, then the cards (CARD), then the stand-ins (STAND).
const CARD = L;
const STAND = L + 1;
const S = L + 2;
// A copy's flags (info.w).
const SHOWN = 1;
const PLAIN = 2;
const CLIP = 4;
const flagsOf = (inst: ModelInstance) => (inst.visible === false ? 0 : SHOWN) | (inst.stretch ? 0 : PLAIN) | (inst.clip && MODELS[inst.model].anim ? CLIP : 0);

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

// Typed loosely: TSL's node types don't follow chained calls well.
type N = any;

export function createGpuModels(scene: THREE.Scene, camera: THREE.PerspectiveCamera, renderer: THREE.WebGPURenderer, requestRender: () => void, work?: FrameWork) {
  const group = new THREE.Group();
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
      modelNames.push(model);
    }
    return i;
  };

  // --- Per model and per draw: small, fixed-size buffers ----------------------------
  const counts = new THREE.StorageBufferAttribute(new Uint32Array(MAX_MODELS * S), 1);
  const wanted = new THREE.StorageBufferAttribute(new Uint32Array(MAX_MODELS * L), 1);
  const loadedMask = new THREE.StorageBufferAttribute(new Uint32Array(MAX_MODELS), 1);
  const offsets = new THREE.StorageBufferAttribute(new Uint32Array(MAX_MODELS), 1);
  const drawCounter = new THREE.StorageBufferAttribute(new Uint32Array(MAX_DRAWS), 1);
  const args = new THREE.IndirectStorageBufferAttribute(new Uint32Array(MAX_DRAWS * 5), 5);
  const draws: Draw[] = [];

  // --- Per copy: grown when the copies outnumber them --------------------------------
  let capacity = 0;
  let posYaw!: THREE.StorageBufferAttribute; // x, y, z, yaw
  let scaleStretch!: THREE.StorageBufferAttribute; // scale (world), stretch x, y, z
  let tilts!: THREE.StorageBufferAttribute; // lean forward and sideways (radians; models.ts `tilt`)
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
  let passes!: { reset: N; cull: N; args: N; gait: N; carry: N; settle: N };
  let computeList: N[][] = [];
  const strides = new THREE.StorageBufferAttribute(new Float32Array(MAX_MODELS).fill(1.4), 1);

  const eye = uniform(new THREE.Vector3());
  const planes = uniformArray(Array.from({ length: 6 }, () => new THREE.Vector4()), "vec4");
  const pixels = uniform(1000);
  const far = uniform(1000);
  const until = uniformArray(LEVELS.map((l) => l.until), "float");
  const dt = uniform(0);
  // Shadows (shadows.ts): where they fall (away from the key light), how far
  // a copy's shadow reaches per metre of its size, and out to what distance
  // from the camera a copy can cast into the view (0: no shadows).
  const sweepDir = uniform(new THREE.Vector3(0, -1, 0));
  const sweepPer = uniform(0);
  const sweepFar = uniform(0);
  const firstMoving = uniform(0, "uint");

  const build = (cap: number) => {
    capacity = cap;
    posYaw = new THREE.StorageBufferAttribute(new Float32Array(cap * 4), 4);
    scaleStretch = new THREE.StorageBufferAttribute(new Float32Array(cap * 4), 4);
    tilts = new THREE.StorageBufferAttribute(new Float32Array(cap * 2), 2);
    info = new THREE.StorageBufferAttribute(new Float32Array(cap * 4), 4);
    animState = new THREE.StorageBufferAttribute(new Float32Array(cap * 4), 4);
    play = new THREE.StorageBufferAttribute(new Float32Array(cap * 4), 4);
    list = new THREE.StorageBufferAttribute(new Uint32Array(cap * S), 1);
    lastPos = new THREE.StorageBufferAttribute(new Float32Array(cap * 4), 4);
    previous = new THREE.StorageBufferAttribute(new Uint32Array(cap).fill(0xffffffff), 1);
    startState = new THREE.StorageBufferAttribute(new Float32Array(cap * 4), 4);
    spare = { anim: new THREE.StorageBufferAttribute(new Float32Array(cap * 4), 4), pos: new THREE.StorageBufferAttribute(new Float32Array(cap * 4), 4) };
    const cPos: N = storage(posYaw, "vec4", cap).toReadOnly();
    const cInfo: N = storage(info, "vec4", cap).toReadOnly();
    const cList: N = storage(list, "uint", cap * S);
    const cCounts: N = storage(counts, "uint", MAX_MODELS * S).toAtomic();
    const cWanted: N = storage(wanted, "uint", MAX_MODELS * L).toAtomic();
    const cLoaded: N = storage(loadedMask, "uint", MAX_MODELS).toReadOnly();
    const cOffsets: N = storage(offsets, "uint", MAX_MODELS).toReadOnly();
    const cDrawCounter: N = storage(drawCounter, "uint", MAX_DRAWS).toReadOnly();
    const cArgs: N = storage(args, "uint", MAX_DRAWS * 5);

    const reset = Fn(() => {
      atomicStore(cCounts.element(instanceIndex), uint(0));
    })().compute(MAX_MODELS * S);

    // (No early returns: TSL warns about them in an inline Fn. Each test
    // clears `ok`, and the copy is written only if all passed.)
    const cull = Fn(() => {
      const i = instanceIndex;
      const data = cInfo.element(i).toVar();
      const p = cPos.element(i).xyz.toVar();
      const r = data.x;
      const flags: N = uint(data.w).toVar();
      const ok: N = flags.bitAnd(SHOWN).notEqual(0).toVar();
      const dist = p.sub(eye).length().max(1e-9).toVar();
      // A copy out of view still casts into it: tested also where its
      // shadow ends (its size times the shadow's length at this sun angle,
      // capped), near enough for the shadow maps to hold it.
      const sweep: N = sweepDir.mul(r.mul(sweepPer).min(sweepFar.mul(0.25))).mul(select(dist.lessThan(sweepFar), float(1), float(0))).toVar();
      const tip = p.add(sweep).toVar();
      // Outside one of the view's four side planes, or past the far plane
      // by distance (the near plane culls nothing that matters, and the
      // far one this way needs no care for the reversed depth).
      for (let k = 0; k < 4; k++) {
        const pl: N = planes.element(k);
        ok.assign(ok.and(pl.xyz.dot(p).add(pl.w).max(pl.xyz.dot(tip).add(pl.w)).greaterThanEqual(r.negate())));
      }
      ok.assign(ok.and(dist.sub(r).lessThan(far)));
      // Smaller than about a pixel: not drawn.
      ok.assign(ok.and(r.div(dist).mul(pixels).greaterThanEqual(0.7)));
      const d = dist.div(data.y).toVar();
      const last = LEVELS[L - 1].until;
      // A copy playing its own clip (a fallen soldier) keeps a real level
      // where others become cards: a card would show it standing.
      If(flags.bitAnd(CLIP).notEqual(0).and(d.greaterThanEqual(last)).and(d.lessThan(IMPOSTOR_RANGE)), () => {
        d.assign(last * 0.999);
      });
      const level = uint(L).toVar();
      for (let l = L - 1; l >= 0; l--) If(d.lessThan(until.element(l)), () => {
          level.assign(l);
        });
      const append = (m: N, slot: number | N) => {
        const at: N = atomicAdd(cCounts.element(m.mul(S).add(slot)), uint(1));
        cList.element(uint(slot).mul(cap).add(cOffsets.element(m)).add(at)).assign(i);
      };
      If(ok.and(level.greaterThanEqual(L)), () => {
        // Past the last level: a card if its model has one and it isn't
        // stretched to fit, else a house's stand-in, near enough.
        const m = uint(data.z);
        const mask = cLoaded.element(m);
        const plain = flags.bitAnd(PLAIN).notEqual(0);
        If(d.lessThan(IMPOSTOR_RANGE).and(plain).and(mask.bitAnd(1 << CARD).notEqual(0)), () => {
          append(m, CARD);
        }).ElseIf(d.lessThan(STAND_IN_RANGE).and(mask.bitAnd(1 << STAND).notEqual(0)), () => {
          append(m, STAND);
        });
      });
      If(ok.and(level.lessThan(L)), () => {
        const m = uint(data.z);
        atomicStore(cWanted.element(m.mul(L).add(level)), uint(1));
        // The nearest level that is loaded, at or past the one wanted.
        const mask = cLoaded.element(m);
        const shown = uint(L).toVar();
        for (let l = L - 1; l >= 0; l--) If(level.lessThanEqual(l).and(mask.bitAnd(1 << l).notEqual(0)), () => {
            shown.assign(l);
          });
        If(shown.lessThan(L), () => {
          append(m, shown);
        });
      });
    })().compute(cap);

    const argsPass = Fn(() => {
      cArgs.element(instanceIndex.mul(5).add(1)).assign(atomicLoad(cCounts.element(cDrawCounter.element(instanceIndex))));
    })().compute(MAX_DRAWS);

    // The walk of the moving copies (animation.ts gaitOf, on the GPU): the
    // phase moves on by the distance covered over the stride, walking or
    // standing by the speed, eased. Only the stretch of copies that move.
    const cScale: N = storage(scaleStretch, "vec4", cap).toReadOnly();
    const cAnim: N = storage(animState, "vec4", cap);
    const cLast: N = storage(lastPos, "vec4", cap);
    const cStrides: N = storage(strides, "float", MAX_MODELS).toReadOnly();
    const gait = Fn(() => {
      const i = instanceIndex.add(firstMoving);
      const st = cAnim.element(i).toVar();
      const here = cPos.element(i).xz;
      const last = cLast.element(i).toVar();
      If(st.x.greaterThan(0.5).and(last.z.greaterThan(0.5)).and(dt.greaterThan(0)).and(dt.lessThanEqual(0.5)), () => {
        const metres = here.sub(last.xy).length().div(cScale.element(i).x);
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
    const cPrevious: N = storage(previous, "uint", cap).toReadOnly();
    const cStart: N = storage(startState, "vec4", cap).toReadOnly();
    const cSpareAnim: N = storage(spare.anim, "vec4", cap);
    const cSparePos: N = storage(spare.pos, "vec4", cap);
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

    passes = { reset, cull, args: argsPass, gait, carry, settle };
    computeList = [
      [reset, cull, argsPass],
      [gait, reset, cull, argsPass],
      [carry, settle, reset, cull, argsPass],
      [carry, settle, gait, reset, cull, argsPass],
    ];
    vertex = {
      pos: storage(posYaw, "vec4", cap).toReadOnly(),
      scale: storage(scaleStretch, "vec4", cap).toReadOnly(),
      tilt: storage(tilts, "vec2", cap).toReadOnly(),
      anim: storage(animState, "vec4", cap).toReadOnly(),
      play: storage(play, "vec4", cap).toReadOnly(),
      list: storage(list, "uint", cap * S).toReadOnly(),
    };
    // The materials read the old buffers: made again.
    nodeMaterials.clear();
    for (const d of draws) {
      (d.mesh.material as THREE.Material).dispose();
      d.mesh.material = d.mesh.userData.remake ? d.mesh.userData.remake() : materialFor(d.mesh.userData.source, d.mesh.userData.anim);
    }
  };

  // --- Materials: one node material per source material and animation -----------------
  const nodeMaterials = new Map<string, THREE.Material>();
  const sourceIds = new WeakMap<THREE.Material, number>();
  let nextSource = 0;
  /**
   * The copy's place in the vertex stage: its index from the level's list,
   * then the part's own transform, the animation, its size, facing and place.
   * The per-part values come from the mesh (one material serves many parts).
   */
  const placeCopy = (anim: { texture: THREE.DataTexture; data: AnimData; smooth: boolean } | null) => {
    const listBase: N = uniform(0, "uint").onObjectUpdate(({ object }: N) => object.userData.listBase);
    const local: N = uniform(new THREE.Matrix4()).onObjectUpdate(({ object }: N) => object.userData.local);
    const localNormal: N = uniform(new THREE.Matrix3()).onObjectUpdate(({ object }: N) => object.userData.localNormal);
    const localInverse: N = uniform(new THREE.Matrix4()).onObjectUpdate(({ object }: N) => object.userData.localInverse);
    return Fn((builder: N) => {
      // A level with a baked normal map carries tangents: they turn with the copy too.
      const tangents = builder.hasGeometryAttribute("tangent") as boolean;
      const idx = vertex.list.element(listBase.add(instanceIndex));
      const py = vertex.pos.element(idx);
      const ss = vertex.scale.element(idx);
      const p = vec4(positionLocal, 1).toVar();
      const n = vec3(normalLocal).toVar();
      const tg: N = tangents ? vec3(tangentLocal).toVar() : null;
      if (anim) {
        // animation.ts, in TSL: the bones of the frame each copy is at.
        const walk = anim.data.clips.walk;
        const idle = anim.data.clips.idle ?? walk;
        const state = vertex.anim.element(idx);
        const skinIndex: N = attribute("skinIndex", "uvec4");
        const skinWeight: N = attribute("skinWeight", "vec4");
        const bone = (b: N, row: N) => {
          const x = int(b).mul(3);
          const a = textureLoad(anim.texture, ivec2(x, row)) as N;
          const bb = textureLoad(anim.texture, ivec2(x.add(1), row)) as N;
          const c = textureLoad(anim.texture, ivec2(x.add(2), row)) as N;
          return mat4(a.x, bb.x, c.x, 0, a.y, bb.y, c.y, 0, a.z, bb.z, c.z, 0, a.w, bb.w, c.w, 1);
        };
        const pose = (row: N) =>
          bone(skinIndex.x, row)
            .mul(skinWeight.x)
            .add(bone(skinIndex.y, row).mul(skinWeight.y))
            .add(bone(skinIndex.z, row).mul(skinWeight.z))
            .add(bone(skinIndex.w, row).mul(skinWeight.w));
        const clip = (phase: N, start: number, frames: number) => {
          const f = phase.fract().mul(frames);
          const f0 = f.floor();
          const m: N = pose(int(f0).add(start)).toVar();
          if (anim.smooth) {
            const t = f.sub(f0);
            If(t.greaterThan(0.01), () => {
              m.assign(m.mul(t.oneMinus()).add(pose(int(f0.add(1).mod(frames)).add(start)).mul(t)));
            });
          }
          return m;
        };
        // A clip played once from its start on the story's clock, held at its last frame.
        const own: N = vertex.play.element(idx);
        const once = () => {
          const last: N = own.y.sub(1);
          const f: N = float(clipClockNode).sub(own.w).div(own.z).clamp(0, 1).mul(last);
          const f0 = f.floor();
          const m: N = pose(int(f0.add(own.x))).toVar();
          if (anim.smooth) {
            const t = f.sub(f0);
            If(t.greaterThan(0.01), () => {
              m.assign(m.mul(t.oneMinus()).add(pose(int(f0.add(1).min(last).add(own.x))).mul(t)));
            });
          }
          return m;
        };
        const animM: N = mat4(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1).toVar();
        If(state.x.greaterThan(0.5), () => {
          const w = state.w;
          const m: N = mat4(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1).toVar();
          // Its own clip once it has started; else walking or standing, and
          // only while starting or stopping are both clips read.
          If(own.y.greaterThan(0.5).and(float(clipClockNode).greaterThanEqual(own.w)), () => {
            m.assign(once());
          }).ElseIf(w.greaterThan(0.99), () => {
            m.assign(clip(state.y, walk.start, walk.frames));
          }).Else(() => {
            m.assign(clip(float(animTimeNode).div(idle.seconds).add(state.z), idle.start, idle.frames));
            If(w.greaterThan(0.01), () => {
              m.assign(m.mul(w.oneMinus()).add(clip(state.y, walk.start, walk.frames).mul(w)));
            });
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
      const q0 = local.mul(p).xyz.mul(ss.yzw).mul(ss.x);
      const c = py.w.cos();
      const s = py.w.sin();
      const lean: N = vertex.tilt.element(idx);
      const cx = lean.x.cos();
      const sx = lean.x.sin();
      const cz = lean.y.cos();
      const sz = lean.y.sin();
      const tilt = (v: N) => {
        const a = vec3(cz.mul(v.x).sub(sz.mul(v.y)), sz.mul(v.x).add(cz.mul(v.y)), v.z);
        return vec3(a.x, cx.mul(a.y).sub(sx.mul(a.z)), sx.mul(a.y).add(cx.mul(a.z)));
      };
      const turn = (v: N) => vec3(c.mul(v.x).add(s.mul(v.z)), v.y, s.negate().mul(v.x).add(c.mul(v.z)));
      const world = turn(tilt(q0)).add(py.xyz);
      const nl = localNormal.mul(n).div(ss.yzw);
      normalLocal.assign(turn(tilt(nl)).normalize());
      if (tg) {
        const tl: N = mat3(local).mul(tg).mul(ss.yzw);
        tangentLocal.assign(turn(tilt(tl)).normalize());
      }
      return world;
    })();
  };
  // In the shadow maps (shadows.ts): every draw is the view's list, so each
  // cascade would place every copy in the view, kilometres of houses for a
  // map 80 m wide. A copy is placed only if it falls in the map being drawn
  // (its centre in the shadow camera's box, give or take its size) and is
  // at least three texels across there; the rest collapse to a point, which draws
  // nothing, without the bones or the placing.
  const shadowMapSize = uniform(1024);
  const castCopy = (place: N) => {
    const listBase: N = uniform(0, "uint").onObjectUpdate(({ object }: N) => object.userData.listBase);
    const radius: N = uniform(1).onObjectUpdate(({ object }: N) => object.userData.radius);
    return Fn(() => {
      const idx = vertex.list.element(listBase.add(instanceIndex));
      const py = vertex.pos.element(idx);
      const ss = vertex.scale.element(idx);
      const r = radius.mul(ss.x).mul(ss.y.max(ss.z).max(ss.w));
      const clip: N = cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(py.xyz, 1));
      const sx: N = (cameraProjectionMatrix as N).element(0).x.abs();
      const sy: N = (cameraProjectionMatrix as N).element(1).y.abs();
      const inside = clip.x.abs().lessThan(r.mul(sx).add(1)).and(clip.y.abs().lessThan(r.mul(sy).add(1)));
      const seen = r.mul(sx).mul(shadowMapSize).greaterThan(3);
      const out: N = vec3(0).toVar();
      If(inside.and(seen), () => {
        out.assign(place);
      });
      return out;
    })();
  };
  // In the render's shared group, not copied into each draw's own buffer.
  const animTimeNode: N = uniform(0).setGroup(renderGroup).onRenderUpdate(() => animTime.value);
  const clipClockNode: N = uniform(0).setGroup(renderGroup).onRenderUpdate(() => clipClock.value);
  const materialFor = (source: THREE.Material, anim: { texture: THREE.DataTexture; data: AnimData; smooth: boolean } | null) => {
    let id = sourceIds.get(source);
    if (id === undefined) sourceIds.set(source, (id = nextSource++));
    const key = `${id}-${anim ? (anim.smooth ? "a1" : "a0") : "s"}`;
    let m = nodeMaterials.get(key);
    if (!m) {
      const masonry = source.userData.masonry as number | undefined;
      const node = masonry !== undefined ? masonryNodeMaterial(masonry, { dressed: source.userData.masonryDressed === true }) : standardNodeMaterial(source as THREE.MeshStandardMaterial);
      node.positionNode = placeCopy(anim);
      node.castShadowPositionNode = castCopy(node.positionNode);
      nodeMaterials.set(key, (m = node));
    }
    return m;
  };

  // --- Loading levels (as models.ts) -----------------------------------------------
  let loadedDirty = false;
  const markLoaded = (model: string, level: number) => {
    loadedMask.array[indexOf(model)] |= 1 << level;
    loadedDirty = true;
  };
  // How far a part reaches from its model's origin (metres, unscaled).
  const partRadius = (p: Part) => {
    if (!p.geometry.boundingSphere) p.geometry.computeBoundingSphere();
    const b = p.geometry.boundingSphere!.clone().applyMatrix4(p.local);
    return b.center.length() + b.radius;
  };
  const addDraws = (model: string, level: number, lvl: Level) => {
    const m = indexOf(model);
    lvl.parts.forEach((p) => {
      const d = draws.length;
      if (d >= MAX_DRAWS) return;
      // Its own geometry object (the indirect arguments hang on it), the
      // same buffers on the GPU.
      const g = new THREE.BufferGeometry();
      for (const [name, a] of Object.entries(p.geometry.attributes)) g.setAttribute(name, a);
      if (p.geometry.index) g.setIndex(p.geometry.index);
      const count = p.geometry.index ? p.geometry.index.count : p.geometry.getAttribute("position").count;
      args.array.set([count, 0, 0, 0, 0], d * 5);
      g.setIndirect(args, d * 20);
      drawCounter.array[d] = m * S + level;
      const anim = lvl.anim && lvl.texture && p.geometry.getAttribute("skinIndex") ? { texture: lvl.texture, data: lvl.anim, smooth: level === 0 } : null;
      const mesh = new THREE.Mesh(g, materialFor(p.material, anim));
      mesh.frustumCulled = false;
      mesh.castShadow = mesh.receiveShadow = true;
      // The instance count comes from the arguments; this marks it
      // instanced, as in the test it was proven with.
      mesh.count = capacity;
      mesh.userData = {
        source: p.material,
        anim,
        listBase: level * capacity + offsets.array[m],
        level,
        model: m,
        local: p.local.clone(),
        localInverse: p.local.clone().invert(),
        localNormal: new THREE.Matrix3().getNormalMatrix(p.local),
        radius: partRadius(p),
      };
      group.add(mesh);
      draws.push({ mesh, counter: m * S + level, tris: count / 3, seen: performance.now() / 1000 });
      lvl.draws.push(draws[d]);
    });
    args.needsUpdate = true;
    drawCounter.needsUpdate = true;
    markLoaded(model, level);
    if (level === L - 1) cardFor(model, lvl.parts);
    requestRender();
  };
  // --- Cards and stand-ins, past the last level ---------------------------------------
  // One draw each per model, from its CARD or STAND list.
  const addOne = (model: string, slot: number, geometry: THREE.BufferGeometry, remake: () => THREE.Material, data: Record<string, unknown>) => {
    const m = indexOf(model);
    const d = draws.length;
    if (d >= MAX_DRAWS) return;
    const count = geometry.index ? geometry.index.count : geometry.getAttribute("position").count;
    args.array.set([count, 0, 0, 0, 0], d * 5);
    geometry.setIndirect(args, d * 20);
    drawCounter.array[d] = m * S + slot;
    const mesh = new THREE.Mesh(geometry, remake());
    mesh.frustumCulled = false;
    mesh.receiveShadow = slot === STAND;
    mesh.count = capacity;
    mesh.userData = { ...data, remake, listBase: slot * capacity + offsets.array[m], level: slot, model: m };
    group.add(mesh);
    draws.push({ mesh, counter: m * S + slot, tris: count / 3, seen: performance.now() / 1000 });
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
  /** impostors.ts's card in TSL: faces the camera, shows the baked view nearest to it. */
  const cardMaterial = (imp: Impostor) => {
    const m = new THREE.MeshBasicNodeMaterial({ alphaTest: 0.45, side: THREE.DoubleSide });
    const listBase: N = uniform(0, "uint").onObjectUpdate(({ object }: N) => object.userData.listBase);
    const idx = vertex.list.element(listBase.add(instanceIndex));
    const py: N = vertex.pos.element(idx);
    const scale: N = vertex.scale.element(idx).x;
    const middle: N = py.xyz.add(vec3(0, scale.mul(imp.middle), 0));
    const dir: N = cameraPosition.sub(middle).normalize();
    // The view nearest to where the camera stands, around and above.
    const around: N = atan(dir.x, dir.z).sub(py.w).div((Math.PI * 2) / COLS).add(0.5).floor();
    const col = around.sub(floor(around.div(COLS)).mul(COLS));
    const elev: N = asin(dir.y.clamp(-1, 1));
    const deg = Math.PI / 180;
    const row = select(elev.lessThan(((ELEVATIONS[0] + ELEVATIONS[1]) / 2) * deg), float(0), select(elev.lessThan(((ELEVATIONS[1] + ELEVATIONS[2]) / 2) * deg), float(1), float(2)));
    const right: N = cross(vec3(0, 1, 0), dir).normalize();
    const up: N = cross(dir, right);
    m.positionNode = middle.add(right.mul(positionLocal.x).add(up.mul(positionLocal.y)).mul(scale.mul(imp.size)));
    const atlas: N = texture(imp.texture, varying(vec2(col, row).add(uv()).div(vec2(COLS, ROWS))));
    // Baked in daylight: the light of the hour tints them (dusk, night).
    m.colorNode = vec4(atlas.rgb.mul(u.tint), atlas.a);
    return m;
  };
  /** A house's plain block (models.ts STAND_IN) with the facade (blocks.ts). */
  const standMaterial = () => {
    const m = new THREE.MeshLambertNodeMaterial();
    const listBase: N = uniform(0, "uint").onObjectUpdate(({ object }: N) => object.userData.listBase);
    const meters: N = uniform(new THREE.Vector3()).onObjectUpdate(({ object }: N) => object.userData.meters);
    const colour: N = uniform(new THREE.Color()).onObjectUpdate(({ object }: N) => object.userData.colour);
    const kind: N = uniform(0).onObjectUpdate(({ object }: N) => object.userData.kind);
    const idx = vertex.list.element(listBase.add(instanceIndex));
    const py: N = vertex.pos.element(idx);
    const size: N = meters.mul(vertex.scale.element(idx).x).mul(vec3(0.92, 0.85, 0.92));
    m.positionNode = Fn(() => {
      const turn = turnBy(py.w);
      normalLocal.assign(turn(normalLocal));
      return turn(positionLocal.mul(size)).add(py.xyz);
    })();
    m.colorNode = vec4(facade(colour, varying(positionGeometry.mul(size)), varying(normalGeometry), varying(size), kind), 1);
    return m;
  };
  const addStandIn = (model: string) => {
    const look = STAND_IN[model];
    const mask = loadedMask.array[indexOf(model)];
    if (!look || mask & (1 << STAND)) return;
    const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    addOne(model, STAND, box, standMaterial, { meters: new THREE.Vector3(...MODELS[model].meters), colour: new THREE.Color(look.color), kind: look.kind });
  };
  // The parts' materials for baking: masonry by its node material, the rest as they are.
  const bakeMaterials = new Map<THREE.Material, THREE.Material>();
  // A row of views a step on the frame budget (frameWork.ts), one atlas
  // finished before the next starts (they share one depth texture).
  function* bakeCardSteps(model: string, parts: Part[]): Generator<unknown, void, undefined> {
    const object = new THREE.Group();
    for (const p of parts) {
      let mat = bakeMaterials.get(p.material);
      if (!mat) {
        const masonry = p.material.userData.masonry as number | undefined;
        mat = masonry !== undefined ? masonryNodeMaterial(masonry, { dressed: p.material.userData.masonryDressed === true }) : p.material;
        bakeMaterials.set(p.material, mat);
      }
      const mesh = new THREE.Mesh(p.geometry, mat);
      mesh.matrixAutoUpdate = false;
      mesh.matrix.copy(p.local);
      object.add(mesh);
    }
    const imp = yield* bakeImpostorSteps(renderer as unknown as Parameters<typeof bakeImpostorSteps>[0], object as never);
    cards.set(model, imp);
    addOne(model, CARD, new THREE.PlaneGeometry(1, 1), () => cardMaterial(imp), {});
  }
  const cards = new Map<string, Impostor>();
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
    const anim = MODELS[model].anim;
    const clips = anim ? animTexture(anim) : Promise.resolve(null);
    loader.load(
      MODELS[model].files[level],
      async (gltf) => {
        const texture = await clips;
        const parts: Part[] = [];
        gltf.scene.updateMatrixWorld(true);
        gltf.scene.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh) return;
          const material = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.MeshStandardMaterial;
          material.envMapIntensity = 0.6;
          if ("metalness" in material) material.metalness = Math.min(material.metalness, 0.3);
          parts.push({ geometry: mesh.geometry, material, local: mesh.matrixWorld.clone() });
        });
        const lvl: Level = { parts, draws: [], anim: texture ? anim : undefined, texture: texture ?? undefined };
        list[level] = lvl;
        addDraws(model, level, lvl);
      },
      undefined,
      () => (list[level] = "failed")
    );
  };

  // --- The copies ----------------------------------------------------------------
  let instances: ModelInstance[] = [];
  let carryPending = false;
  // Those that move, at the end of the buffers: only that stretch is sent each frame.
  let firstDynamic = 0;
  let lastUpdate = 0;
  // Written element by element: no small arrays made per copy (they ran
  // for every moving copy that grew or shrank, every frame).
  const write = (n: number, inst: ModelInstance) => {
    const o = n * 4;
    const p = posYaw.array;
    p[o] = inst.position.x;
    p[o + 1] = inst.position.y;
    p[o + 2] = inst.position.z;
    p[o + 3] = inst.yaw;
    const s = scaleStretch.array;
    const st = inst.stretch;
    s[o] = inst.scale * METER;
    s[o + 1] = st ? st[0] : 1;
    s[o + 2] = st ? st[1] : 1;
    s[o + 3] = st ? st[2] : 1;
    const t = tilts.array;
    t[n * 2] = inst.tilt ? inst.tilt[0] : 0;
    t[n * 2 + 1] = inst.tilt ? inst.tilt[1] : 0;
  };
  const writeInfo = (n: number, inst: ModelInstance) => {
    const m = MODELS[inst.model].meters;
    const st = inst.stretch;
    const radius = Math.max(m[0], m[1], m[2]) * inst.scale * METER * (st ? Math.max(st[0], st[1], st[2]) : 1);
    const a = info.array;
    const o = n * 4;
    a[o] = radius;
    a[o + 1] = sizeFactor(inst.model) * inst.scale;
    a[o + 2] = indexOf(inst.model);
    a[o + 3] = flagsOf(inst);
  };
  /** The state a copy starts with (its walk then goes on on the GPU). */
  const writeStart = (n: number, inst: ModelInstance, now: number) => {
    const anim = MODELS[inst.model].anim;
    if (!anim) {
      startState.array.set([0, 0, 0, 0], n * 4);
      return;
    }
    strides.array[indexOf(inst.model)] = anim.clips.walk.stride || 1.4;
    const g = gaitOf(inst, inst.position.x, inst.position.z, 1 / (METER * inst.scale), anim.clips.walk.stride || 1.4, now);
    startState.array.set([1, g.phase, g.idle, g.walking], n * 4);
  };
  /** Its own clip, if any; true if that changed. */
  const writePlay = (n: number, inst: ModelInstance) => {
    const v = clipState(MODELS[inst.model].anim, inst.clip);
    const a = play.array as Float32Array;
    const o = n * 4;
    if (a[o] === v[0] && a[o + 1] === v[1] && a[o + 2] === Math.fround(v[2]) && a[o + 3] === Math.fround(v[3])) return false;
    a[o] = v[0];
    a[o + 1] = v[1];
    a[o + 2] = v[2];
    a[o + 3] = v[3];
    return true;
  };
  // Buffers whose whole contents wait to be sent (a range would cut that short).
  const whole = new Set<THREE.StorageBufferAttribute>();
  const upload = (a: THREE.StorageBufferAttribute, from: number, to: number) => {
    if (to <= from) return;
    if (whole.has(a)) {
      a.needsUpdate = true;
      return;
    }
    a.clearUpdateRanges();
    a.addUpdateRange(from * a.itemSize, (to - from) * a.itemSize);
    a.needsUpdate = true;
  };
  const place = (list: ModelInstance[]) => {
    const before = new Map<ModelInstance, number>();
    instances.forEach((inst, n) => before.set(inst, n));
    const known = list.filter((i) => MODELS[i.model]);
    instances = [...known.filter((i) => !i.dynamic), ...known.filter((i) => i.dynamic)];
    firstDynamic = instances.length - known.filter((i) => i.dynamic).length;
    if (instances.length > capacity) {
      build(Math.max(4096, 2 ** Math.ceil(Math.log2(instances.length * 1.25))));
      // New buffers: nothing to carry over.
      before.clear();
    }
    // Each model's stretch of every level's list.
    const perModel = new Map<number, number>();
    for (const inst of instances) {
      const m = indexOf(inst.model);
      perModel.set(m, (perModel.get(m) ?? 0) + 1);
    }
    let offset = 0;
    for (const [m, n] of perModel) {
      offsets.array[m] = offset;
      offset += n;
    }
    offsets.needsUpdate = true;
    const now = performance.now() / 1000;
    instances.forEach((inst, n) => {
      write(n, inst);
      writeInfo(n, inst);
      writeStart(n, inst, now);
      writePlay(n, inst);
      previous.array[n] = before.get(inst) ?? 0xffffffff;
    });
    carryPending = true;
    // New copies: every draw may be needed until the GPU says otherwise.
    for (const d of draws) d.seen = performance.now() / 1000;
    strides.needsUpdate = true;
    for (const a of [posYaw, scaleStretch, tilts, info, startState, previous, play]) {
      a.clearUpdateRanges();
      a.needsUpdate = true;
      whole.add(a);
    }
    for (const d of draws) d.mesh.userData.listBase = d.mesh.userData.level * capacity + offsets.array[d.mesh.userData.model];
    // The lightest level of every model at once (the GPU asks for nearer ones).
    for (const model of perModel.keys()) {
      load(modelNames[model], L - 1);
      addStandIn(modelNames[model]);
    }
  };
  let touched = false;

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
  const readBack = async () => {
    reading = true;
    const models = modelNames.length;
    try {
      const [w, c] = await Promise.all([
        renderer.getArrayBufferAsync(wanted, wantedBack as never, 0, Math.max(1, models * L) * 4),
        renderer.getArrayBufferAsync(counts, countsBack as never, 0, Math.max(1, models * S) * 4),
      ]);
      const want = new Uint32Array((w as unknown as THREE.ReadbackBuffer).buffer as ArrayBuffer);
      let any = false;
      for (let m = 0; m < models; m++)
        for (let l = 0; l < L; l++)
          if (want[m * L + l]) {
            any = true;
            load(modelNames[m], l);
          }
      if (any) {
        wanted.array.fill(0);
        wanted.needsUpdate = true;
      }
      const drawn = new Uint32Array((c as unknown as THREE.ReadbackBuffer).buffer as ArrayBuffer);
      let dc = 0;
      let tris = 0;
      let copies = 0;
      counted.fill(0);
      const at = performance.now() / 1000;
      for (const d of draws) {
        const n = d.counter < drawn.length ? drawn[d.counter] : 0;
        if (!n) continue;
        // Hidden until now: the map may be still, so draw again to show it.
        if (!d.mesh.visible) requestRender();
        d.seen = at;
        dc++;
        tris += n * d.tris;
        if (!counted[d.counter]) {
          counted[d.counter] = 1;
          copies += n;
        }
      }
      stats.draws = dc;
      stats.tris = tris;
      stats.copies = copies;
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
    if (!capacity) return;
    // The moving copies: their stretch of the buffers.
    let resized = false;
    let played = false;
    let leaned = false;
    if (firstDynamic < instances.length) {
      for (let n = firstDynamic; n < instances.length; n++) {
        const inst = instances[n];
        const o = n * 4;
        const a = posYaw.array;
        a[o] = inst.position.x;
        a[o + 1] = inst.position.y;
        a[o + 2] = inst.position.z;
        a[o + 3] = inst.yaw;
        // A fallen soldier's lean (gabaon.ts) comes and goes.
        const t = tilts.array;
        const tx = inst.tilt?.[0] ?? 0;
        const tz = inst.tilt?.[1] ?? 0;
        if (t[n * 2] !== Math.fround(tx) || t[n * 2 + 1] !== Math.fround(tz)) {
          t[n * 2] = tx;
          t[n * 2 + 1] = tz;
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
          info.array[o + 3] = flagsOf(inst);
          resized = true;
        }
      }
      if (played) upload(play, firstDynamic, instances.length);
      upload(posYaw, firstDynamic, instances.length);
      if (leaned) upload(tilts, firstDynamic, instances.length);
      if (resized) {
        upload(scaleStretch, firstDynamic, instances.length);
        upload(info, firstDynamic, instances.length);
      }
    }
    dt.value = lastUpdate ? now - lastUpdate : 0;
    lastUpdate = now;
    firstMoving.value = firstDynamic;
    if (touched) {
      touched = false;
      instances.forEach((inst, n) => (info.array[n * 4 + 3] = flagsOf(inst)));
      info.clearUpdateRanges();
      info.needsUpdate = true;
    }
    if (loadedDirty) {
      loadedDirty = false;
      loadedMask.needsUpdate = true;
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
    passes.cull.count = Math.max(1, instances.length);
    passes.reset.count = Math.max(1, modelNames.length * S);
    passes.args.count = Math.max(1, draws.length);
    passes.gait.count = Math.max(1, instances.length - firstDynamic);
    passes.carry.count = passes.settle.count = Math.max(1, instances.length);
    // The same few arrays each frame (a new one per frame was garbage too).
    renderer.compute(computeList[(carryPending ? 2 : 0) + (instances.length > firstDynamic ? 1 : 0)]);
    carryPending = false;
    // Sent with that dispatch.
    whole.clear();
    // Each draw costs the renderer some 50 µs of CPU even when the GPU's
    // list for it is empty; most are (the levels and cards of models out
    // of view or range). A draw whose list was empty in the read-backs of
    // the last two seconds is left out; it comes back with the first
    // read-back that finds copies in it (a fifth of a second later at most).
    // A jump of the camera (a cut in a story's shots, a seek, the end of a
    // flight) needs draws the last views didn't: all are shown again until
    // the read-backs catch up.
    const step = eye.value.distanceTo(lastEye);
    if (step > Math.max(0.0005, 0.25 * Math.max(eye.value.y, 1e-4))) for (const d of draws) d.seen = now;
    lastEye.copy(eye.value);
    for (const d of draws) d.mesh.visible = now - d.seen < 2;
    if (!reading && now - lastRead > 0.2) {
      lastRead = now;
      readBack();
    } else if (!trailing) {
      // A frame that read nothing back: one more a little later does, so
      // the map comes to rest with the draws its last view needs.
      trailing = window.setTimeout(() => {
        trailing = 0;
        requestRender();
      }, 250);
    }
  };
  let trailing = 0;
  const lastEye = new THREE.Vector3(Infinity, 0, 0);

  return {
    group,
    /**
     * Shadows: `toLight` the key light's direction (null: none), `reach` how
     * far from the camera the shadow maps go (world units).
     */
    setShadows(toLight: THREE.Vector3 | null, reach: number, mapSize = 1024) {
      shadowMapSize.value = mapSize;
      if (!toLight || toLight.y <= 0.02) {
        sweepFar.value = 0;
        return;
      }
      sweepDir.value.copy(toLight).negate();
      // A thing as tall as its radius x2 throws a shadow 2r/tan(elevation) long.
      sweepPer.value = Math.min(12, (2 * Math.sqrt(1 - toLight.y * toLight.y)) / toLight.y);
      sweepFar.value = reach;
    },
    set(list: ModelInstance[]) {
      place(list);
      update();
    },
    touch() {
      touched = true;
    },
    update,
    triangles: () => stats.tris,
    /** Cards still to bake (for the benchmarks' settle wait). */
    cardsPending: () => cardsPending,
    /** What the last read back says was drawn (indirect draws don't reach renderer.info). */
    stats: () => stats,
    /** For ?depurar: the models known, and each draw's model, level and copies (last read back). */
    copiesOf: (model: string) =>
      instances.flatMap((inst, n) => (inst.model === model ? [{ n, inst, pos: Array.from(posYaw.array.slice(n * 4, n * 4 + 4)), scale: Array.from(scaleStretch.array.slice(n * 4, n * 4 + 4)), info: Array.from(info.array.slice(n * 4, n * 4 + 4)) }] : [])),
    inspect: async () => {
      const a = new Uint32Array((await renderer.getArrayBufferAsync(args)) as ArrayBuffer);
      return draws.map((d, i) => ({ model: modelNames[d.mesh.userData.model], level: d.mesh.userData.level, copies: a[i * 5 + 1], tris: d.tris }));
    },
    dispose() {
      for (const d of draws) {
        d.mesh.geometry.dispose();
      }
      for (const m of nodeMaterials.values()) m.dispose();
      for (const imp of cards.values()) imp.dispose();
      for (const list of levels.values())
        for (const lvl of list)
          if (typeof lvl === "object") for (const p of lvl.parts) p.geometry.dispose();
      scene.remove(group);
    },
  };
}
