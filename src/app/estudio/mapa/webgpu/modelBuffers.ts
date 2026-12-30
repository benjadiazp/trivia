// Fixed draw records and resizable copy storage share the same lifetime.
// When capacity changes, shaders keep their nodes and follow the new buffers.

import * as THREE from "three/webgpu";
import { storage, uniform } from "three/tsl";
import { dressable, zoneOf } from "./dress";
import type { N } from "./common";
import type { AnimData } from "../animation";
import type { Legs } from "../mixamo";
import { MAX_MODELS, MAX_DRAWS, VIEW_LISTS, CAST_LISTS, WANTS, DRAW_ROWS } from "./modelLayout";

// three's AttributeType.STORAGE (renderers/common/Constants.js, not exported).
const STORAGE_BUFFER = 3;

export function createModelBuffers(renderer: THREE.WebGPURenderer, casts: boolean) {
  const S = VIEW_LISTS + (casts ? CAST_LISTS : 0);
  const W = WANTS + (casts ? CAST_LISTS : 0);

  // --- Per model and per draw: small, fixed-size buffers ----------------------------
  const counts = new THREE.StorageBufferAttribute(new Uint32Array(MAX_MODELS * S), 1);
  const wanted = new THREE.StorageBufferAttribute(new Uint32Array(MAX_MODELS * W), 1);
  const loadedMask = new THREE.StorageBufferAttribute(new Uint32Array(MAX_MODELS), 1);
  const offsets = new THREE.StorageBufferAttribute(new Uint32Array(MAX_MODELS), 1);
  const drawCounter = new THREE.StorageBufferAttribute(new Uint32Array(MAX_DRAWS), 1);
  const args = new THREE.IndirectStorageBufferAttribute(new Uint32Array(MAX_DRAWS * 5), 5);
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
      posYaw: four(filled?.posYaw), // x, y, z, yaw
      scaleStretch: four(filled?.scaleStretch), // scale (world), stretch x, y, z
      // Lean forward and sideways (radians; models.ts `tilt`), then the tint of
      // its plaster and of its roof (models.ts packTint; 0: none): the tint
      // rides in the lean's buffer, not one more (the vertex stage of an
      // animated material binds 7 of the 8 storage buffers allowed).
      tilts: four(filled?.tilts),
      // radius, distance scale, model, flags (SHOWN, PLAIN: not stretched, CLIP:
      // plays its own clip). Flags, not more buffers: a compute stage may bind
      // only 8 storage buffers everywhere (Apple GPUs allow 10).
      info: four(filled?.info),
      animState: gpuState(), // animated, walk phase, idle offset, walking
      // A clip played once (animation.ts clipState): first row, frames, seconds,
      // start. Written from the CPU only (the gait pass owns animState).
      play: four(filled?.play),
      list: new THREE.StorageBufferAttribute(zeros, 1), // S lists of capacity, split by model
      // The gait, kept on the GPU (animation.ts gaitOf): where each copy was last
      // frame (x, z, known), and, when the copies change, where each one was in
      // the old list (or none) and the state a new one starts with.
      lastPos: gpuState(),
      previous: new THREE.StorageBufferAttribute(filled?.previous ?? new Uint32Array(cap).fill(0xffffffff), 1),
      startState: four(filled?.startState),
      spareAnim: gpuState(),
      sparePos: gpuState(),
    };
  };
  // The room in each of the lists the cull fills: a uniform, since it changes when the buffers grow.
  const capU = uniform(0, "uint");

  // Only a completed placement can replace these. Compute and vertex
  // bindings read through this reference, including during a resize.
  const current = {} as ReturnType<typeof makeBuffers>;
  const publish = (cap: number, made: ReturnType<typeof makeBuffers>) => {
    if (capU.value) retire(Object.values(current));
    Object.assign(current, made);
    capU.value = cap;
    rebind();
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
    publish(cap, made);
  }

  return {
    S, W, casts,
    counts, wanted, loadedMask, offsets, drawCounter, args, strides, drawStore,
    kindRow, writeDraw, bind, rebind, retire, releaseRetired,
    capU, makeBuffers, publish, resizeSteps, dropComing,
    current,
    dispose() {
      releaseRetired(true);
      dropComing();
      for (const a of [counts, wanted, loadedMask, offsets, drawCounter, args, drawData, strides]) a.dispose();
      for (const a of Object.values(current)) a.dispose();
    },
  };
}

export type ModelBuffers = ReturnType<typeof createModelBuffers>;

// Added to what already waits to be sent (three clears the ranges once it
// has sent them): a placement's whole list may still be among it. A buffer
// no pass read for a while would gather ranges without end: past a few,
// one that covers them all.
export const upload = (a: THREE.StorageBufferAttribute, from: number, to: number) => {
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
