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
import { Fn, If, float, fract, select, instanceIndex, storage, uint, uniform, vec4 } from "three/tsl";
import { MODELS, lodScale, type ModelInstance } from "../models";
import { runAll, type FrameWork, type WorkHandle } from "../frameWork";
import type { N } from "./common";
import { animTime, clipState } from "../animation";
import { createGaze } from "../gaze";
import { METER } from "../units";
import { type Level, MAX_MODELS, type WarmModel, type ModelVertex, RIDE, flagsOf } from "./modelLayout";
import { createModelBuffers, upload } from "./modelBuffers";
import { createModelCulling, cameraJump } from "./modelCulling";
import { createModelPose } from "./modelPose";
import { createModelMaterials } from "./modelMaterials";
import { createModelDraws } from "./modelDraws";
import { createCopyWriter, partitionCopies, PLACE_CHUNK } from "./modelCopies";

export function createGpuModels(
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  renderer: THREE.WebGPURenderer,
  /** `quiet`: nothing has changed, only a read-back is wanted. */
  requestRender: (quiet?: boolean) => void,
  work?: FrameWork,
  /** Compiles pipelines off the frame (scene.ts post.warm): the view's, or into a card bake's target. */
  // `turn`: sceneWarm.ts WARM_FIRST and the rest; a function is asked when a turn is picked.
  warm?: WarmModel,
  /** Shadow maps are drawn (shadows.ts): lists and draws of their own per cascade. */
  casts = false
) {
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
  const buffers = createModelBuffers(renderer, casts);
  const { S, current, strides, makeBuffers, resizeSteps, dropComing, bind } = buffers;
  let capacity = 0;
  const vertex = {} as ModelVertex;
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
  const compileOff = (nodes: N[], done: () => void) => {
    void renderer
      .compileComputeAsync(nodes)
      .catch(() => {})
      .finally(done);
  };

  const culling = createModelCulling(camera, renderer, buffers, frameC, standC, compileOff);
  const { eye, lod } = culling;
  const pose = createModelPose(renderer, requestRender, frameAt, frameC, eye);
  const materials = createModelMaterials(vertex, buffers.drawStore, pose.ikRead, originRel, frameAt, standC);
  const { placeCopy, originNode, frameNode } = materials;
  const registry = createModelDraws({ scene, renderer, group, buffers, materials, addLegs: pose.addLegs, requestRender, work, warm });
  const { draws, modelNames, modelIndex, indexOf, levels, stats } = registry;
  const { recOf, write, writeInfo, writePlay, writeStart, clearInfo, updateMoving, updateFlags } = createCopyWriter(buffers, frameAt, indexOf);
  let lodNow = 0;
  const dt = uniform(0);
  const firstMoving = uniform(0, "uint");

  /** The first buffers, with the passes and nodes on them (once). */
  const build = (cap: number, first: ReturnType<typeof makeBuffers>) => {
    buffers.publish(cap, first);
    capacity = cap;
    const cPos: N = bind(() => current.posYaw, "vec4").toReadOnly();
    const cInfo: N = bind(() => current.info, "vec4").toReadOnly();
    const cList: N = bind(() => current.list, "uint");
    const visible = culling.build(cap, cPos, cInfo, cList);

    // The walk of the moving copies (animation.ts gaitOf, on the GPU): the
    // phase moves on by the distance covered over the stride, walking or
    // standing by the speed, eased. Only the stretch of copies that move.
    const cScale: N = bind(() => current.scaleStretch, "vec4").toReadOnly();
    const cAnim: N = bind(() => current.animState, "vec4");
    const cLast: N = bind(() => current.lastPos, "vec4");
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
    const cPrevious: N = bind(() => current.previous, "uint").toReadOnly();
    const cStart: N = bind(() => current.startState, "vec4").toReadOnly();
    const cSpareAnim: N = bind(() => current.spareAnim, "vec4");
    const cSparePos: N = bind(() => current.sparePos, "vec4");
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

    const ik = pose.makeIk(cap, cPos, cAnim, cInfo, bind(() => current.tilts, "vec4"), bind(() => current.scaleStretch, "vec4").toReadOnly());
    passes = { ...visible, gait, carry, settle, ...ik };
    compileOff([gait, carry, settle, ik.ikReset, ik.ikPick, ik.ikLook, ik.ikSolve], () => (ikCompiled = true));
    Object.assign(vertex, {
      pos: bind(() => current.posYaw, "vec4").toReadOnly(),
      scale: bind(() => current.scaleStretch, "vec4").toReadOnly(),
      tilt: bind(() => current.tilts, "vec4").toReadOnly(),
      anim: bind(() => current.animState, "vec4").toReadOnly(),
      play: bind(() => current.play, "vec4").toReadOnly(),
      list: bind(() => current.list, "uint").toReadOnly(),
    });
    driving = bind(() => current.posYaw, "vec4");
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
  const gaze = createGaze(slotAt, (model) => pose.rig(indexOf(model)));
  let stagingIdle = 0;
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
  function* placeSteps(base: ModelInstance[], loose: ModelInstance[], staged: boolean, towns = onTowns, shown?: () => void): Generator<unknown, void, undefined> {
    const from = new THREE.Vector3(Math.round(camera.position.x), 0, Math.round(camera.position.z));
    const { next, room, townStill, stillFrom, movingFrom, firstDynamic: nextDynamic, firstDriven: nextDriven } =
      yield* partitionCopies(base, loose, towns.count, capacity, staged);
    const n = next.length;
    // Even the first list may have tens of thousands of copies. Fill its
    // own arrays in steps, then bind the complete buffers to prepare draws.
    const first = capacity ? null : makeBuffers(room);
    const grows = !first && room > capacity;
    const target = (a: THREE.StorageBufferAttribute) => (!first && (staged || grows) ? stagingOf(a, room) : a.array);
    const p = target(first?.posYaw ?? current.posYaw) as Float32Array;
    const sc = target(first?.scaleStretch ?? current.scaleStretch) as Float32Array;
    const t = target(first?.tilts ?? current.tilts) as Float32Array;
    const inf = target(first?.info ?? current.info) as Float32Array;
    const st = target(first?.startState ?? current.startState) as Float32Array;
    const pl = target(first?.play ?? current.play) as Float32Array;
    const prev = target(first?.previous ?? current.previous) as Uint32Array;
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
          const isLoose = (k >= stillFrom && k < nextDynamic) || (k >= nextDynamic + movingFrom && k < nextDriven);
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
    if (staged) for (const m of order) if (registry.stage(m)) yield "draws";
    // The loose ones may have changed slots meanwhile (update: patch).
    if (staged && keepWalks)
      for (const [from, to] of [[stillFrom, nextDynamic], [nextDynamic + movingFrom, nextDriven]])
        for (let k = from; k < to; k++) {
          const inst = next[k];
          prev[k] = inst ? (slotAt(inst) ?? 0xffffffff) : 0xffffffff;
        }
    // The list drawn now never had its walks carried in (its pipelines were
    // still compiling, or both lists came between two frames): its slots hold
    // the state of the list before it, or nothing, and a copy that took its
    // walk from there never walked again. So each looks where that one would have.
    if (keepWalks && carryPending) {
      const before = asked ?? (current.previous.array as Uint32Array);
      for (let k = 0; k < n; k++) if (prev[k] !== 0xffffffff) prev[k] = before[prev[k]];
    }
    // The swap, in one step: the new list goes in whole.
    if (grows) {
      yield* resizeSteps(room, { posYaw: p, scaleStretch: sc, tilts: t, info: inf, startState: st, play: pl, previous: prev });
      // They are the buffers' own now.
      capacity = room;
      staging.clear();
    } else if (staged && !first)
      for (const [a, arr] of [[current.posYaw, p], [current.scaleStretch, sc], [current.tilts, t], [current.info, inf], [current.startState, st], [current.play, pl], [current.previous, prev]] as const)
        (a.array as Float32Array | Uint32Array).set(arr.subarray(0, n * a.itemSize));
    frameAt.copy(from);
    onTowns = towns;
    stoodAt = towns.relief;
    instances = next;
    firstDynamic = nextDynamic;
    firstDriven = nextDriven;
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
      for (const a of [current.posYaw, current.scaleStretch, current.tilts, current.info, current.startState, current.previous, current.play]) {
        a.clearUpdateRanges();
        a.addUpdateRange(0, Math.max(1, n) * a.itemSize);
        a.needsUpdate = true;
      }
    shown?.();
    requestRender();
  }
  /** Each model's stretch of the lists the cull fills, from how many copies it has. */
  const setOffsets = () => {
    const counts = new Map(baseCounts);
    for (const i of looseList) {
      if (!MODELS[i.model]) continue;
      const m = recOf(i.model).index;
      counts.set(m, (counts.get(m) ?? 0) + 1);
    }
    registry.setOffsets(counts);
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
    const prev = current.previous.array as Uint32Array;
    if (!staysPut) {
      for (let k = 0; k < instances.length; k++) prev[k] = k;
      current.previous.clearUpdateRanges();
      upload(current.previous, 0, instances.length);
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
        writeInfo(n, inst, current.info.array, r);
        writeStart(n, inst, now, current.startState.array, r);
        writePlay(n, inst, current.play.array as Float32Array, r);
        instances[n] = inst;
        looseSlots.set(inst, n);
      });
      // The slots the last ones filled past these.
      let to = from + copies.length;
      for (; to < end && instances[to]; to++) {
        instances[to] = null;
        clearInfo(to);
      }
      for (const a of [current.posYaw, current.scaleStretch, current.tilts, current.info, current.startState, current.previous, current.play]) upload(a, from, to);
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

  const lastEye = new THREE.Vector3(Infinity, 0, 0);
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
    updateMoving(instances, firstDynamic, firstDriven);
    originRel.subVectors(originAt, frameAt);
    pose.moveGround();
    standC.value = reliefNow / stoodAt;
    dt.value = lastUpdate ? now - lastUpdate : 0;
    lastUpdate = now;
    firstMoving.value = firstDynamic;
    if (touched) {
      touched = false;
      updateFlags(instances);
    }
    culling.project();
    const { lodByHand, budgetBias } = registry;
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
    registry.prepare(now, dt.value, cameraJump(jump, eye.value.y));
    lastEye.copy(eye.value);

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
    if (ikCompiled) pose.queue(frameList, passes, gaze, now, instances.length);
    culling.queueDepth(frameList, jump);
    frameList.push(passes.reset, passes.cull, passes.args);
    renderer.compute(frameList);
    if (carried) carryPending = false;
    else if (carryPending) requestRender();
    registry.read(now);
  };

  return {
    group,
    setShadows: culling.setShadows,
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
      return registry.bring(nearest, lod.value);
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
    /** A model's own shapes, for a scene that cuts them up (wreck.ts). */
    partsOf: (model: string, level: number) => registry.partsOf(model, level),
    prefer: registry.prefer,
    ahead: registry.ahead,
    /** Whether a copy can be seen: it has its place in the list drawn, and its model has been on screen. */
    seen(inst: ModelInstance) {
      if (slotAt(inst) === undefined) return false;
      return registry.seen(inst.model);
    },
    touch() {
      touched = true;
      touchAgain = !!placing;
    },
    update,
    setFootGround: pose.setFootGround,
    footTest: pose.footTest,
    set footCap(m: number) { pose.setFootCap(m); },
    set feetOn(k: number) { pose.setFeetOn(k); },
    feet: () => pose.feet(modelNames, (copy) => instances[copy]?.model ?? modelNames[0]),
    /** ?depurar: who looks at something, and how far each has turned (degrees). */
    looks: () => ({ drawn: pose.gazeCount(), ...gaze.state() }),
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
        gaze += pose.gazeBytes(tex);
      }
      return { textures: textures.size, original, pending, gaze };
    },
    /** ?depurar: where the copies of these models are now (read back: the crowds walk on the GPU). */
    async whereAre(models: string[]) {
      const data = new Float32Array((await renderer.getArrayBufferAsync(current.posYaw)) as ArrayBuffer);
      const out: { copy: number; model: string; x: number; y: number; z: number; yaw: number }[] = [];
      instances.forEach((inst, n) => {
        if (inst && models.includes(inst.model)) out.push({ copy: n, model: inst.model, x: data[n * 4] + frameAt.x, y: data[n * 4 + 1], z: data[n * 4 + 2] + frameAt.z, yaw: data[n * 4 + 3] });
      });
      return out;
    },
    /** [reflections hook, row 48] The cull for the water's mirror (`cam`), then back to the view's (null). */
    cullFor(cam: THREE.Camera | null) {
      if (!capacity || !passes || (placing && !instances.length)) return;
      culling.cullFor(cam, passes);
    },
    /** After each frame is drawn: the scene pass's depth (post.depth()), for the next frame's occlusion test. */
    afterRender(depth: THREE.Texture | null) {
      culling.afterRender(depth);
      buffers.releaseRetired();
    },
    /** ?depurar: the occlusion test on or off. */
    setOcclusion(on: boolean) {
      culling.setOcclusion(on);
      requestRender();
    },
    triangles: () => stats.tris,
    bakeCard: registry.bakeCard,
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
      const cOut: N = storage(current.posYaw, "vec4", capacity);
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
      const sent = new Float32Array(current.posYaw.array.subarray(firstDynamic * 4, firstDriven * 4));
      const data = new Float32Array((await renderer.getArrayBufferAsync(current.posYaw)) as ArrayBuffer);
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
          current.tilts.array[o] === Math.fround(inst.tilt?.[0] ?? 0) &&
          current.tilts.array[o + 1] === Math.fround(inst.tilt?.[1] ?? 0) &&
          current.scaleStretch.array[o] === Math.fround(inst.scale * METER) &&
          current.info.array[o + 3] === flagsOf(inst) &&
          c.every((v, k) => current.play.array[o + k] === Math.fround(v));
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
      const start = (current.startState.array as Float32Array).slice(0, at.length * 4);
      const [p, f, walk] = (await Promise.all([current.posYaw, current.info, current.animState].map((a) => renderer.getArrayBufferAsync(a)))).map((b) => new Float32Array(b as ArrayBuffer));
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
    drawn: registry.drawn,
    ready: registry.ready,
    hide: registry.hide,
    setLodScale: registry.setLodScale,
    /** ?depurar: the kinds that may have cards. */
    cardKinds: () => Object.keys(MODELS).filter((m) => MODELS[m].kind !== "hero"),
    /** Cards still to bake (for the benchmarks' settle wait). */
    cardsPending: registry.cardsPending,
    /** What the last read back says was drawn (indirect draws don't reach renderer.info). */
    stats: () => stats,
    /** For ?depurar: the models known, and each draw's model, level and copies (last read back). */
    copiesOf: (model: string) =>
      instances.flatMap((inst, n) => (inst?.model === model ? [{ n, inst, pos: Array.from(current.posYaw.array.slice(n * 4, n * 4 + 4)), scale: Array.from(current.scaleStretch.array.slice(n * 4, n * 4 + 4)), info: Array.from(current.info.array.slice(n * 4, n * 4 + 4)) }] : [])),
    inspect: registry.inspect,
    dispose() {
      clearTimeout(stagingIdle);
      registry.dispose();
      scene.remove(group);
      buffers.dispose();
      pose.dispose();
      culling.dispose();
    },
  };
}
