// CPU-side instance data. Full placements, partial patches and animated
// updates write the same packed records into staging or live attributes.

import type * as THREE from "three/webgpu";
import { BUDGET } from "../memory";
import { MODELS, sizeFactor, type ModelInstance } from "../models";
import { dressCode } from "./dress";
import { clipState, gaitOf, type AnimData } from "../animation";
import { METER } from "../units";
import { flagsOf } from "./modelLayout";
import { type ModelBuffers, upload } from "./modelBuffers";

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
export const PLACE_CHUNK = BUDGET.tier === "low" ? 1500 : 4000;
const roomFor = (n: number, least: number) => Math.max(least, n * 2);

/** Partition a placement without touching the slots still being drawn. */
export function* partitionCopies(
  base: ModelInstance[],
  loose: ModelInstance[],
  townCount: number,
  capacity: number,
  staged: boolean,
) {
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
      if (k < townCount) townStill = statics.length;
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
  return { next, room, townStill, stillFrom, movingFrom, firstDynamic: statics.length, firstDriven: statics.length + moving.length };
}

export function createCopyWriter(buffers: ModelBuffers, frameAt: THREE.Vector3, indexOf: (model: string) => number) {
  const { current, strides } = buffers;
  // Written element by element: no small arrays made per copy (they ran
  // for every moving copy that grew or shrank, every frame). Into the
  // buffers' own arrays, or a placement's staging copies (placeSteps).
  const write = (n: number, inst: ModelInstance, p = current.posYaw.array, s = current.scaleStretch.array, t = current.tilts.array, from = frameAt, town = false) => {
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
  const writeInfo = (n: number, inst: ModelInstance, a = current.info.array, r = recOf(inst.model), town = false) => {
    const st = inst.stretch;
    const o = n * 4;
    a[o] = (town ? -1 : 1) * r.reach * inst.scale * METER * (st ? Math.max(st[0], st[1], st[2]) : 1);
    a[o + 1] = r.factor * inst.scale;
    a[o + 2] = r.index;
    a[o + 3] = flagsOf(inst);
  };
  /** The state a copy starts with (its walk then goes on on the GPU). */
  const writeStart = (n: number, inst: ModelInstance, now: number, a = current.startState.array, r = recOf(inst.model)) => {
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
  const writePlay = (n: number, inst: ModelInstance, a = current.play.array as Float32Array, r = recOf(inst.model)) => {
    const v = clipState(r.anim, inst.clip);
    const o = n * 4;
    if (a[o] === v[0] && a[o + 1] === v[1] && a[o + 2] === Math.fround(v[2]) && a[o + 3] === Math.fround(v[3])) return false;
    a[o] = v[0];
    a[o + 1] = v[1];
    a[o + 2] = v[2];
    a[o + 3] = v[3];
    return true;
  };
  /** An empty slot: no flags, so the cull passes over it. */
  const clearInfo = (n: number, a = current.info.array) => {
    const o = n * 4;
    a[o] = a[o + 1] = a[o + 2] = a[o + 3] = 0;
  };

  /** Refresh only the CPU-driven range. Crowds move entirely on the GPU. */
  const updateMoving = (instances: (ModelInstance | null)[], firstDynamic: number, firstDriven: number) => {
    if (firstDynamic >= firstDriven) return;
    const { posYaw, scaleStretch, tilts, info, play } = current;
    let resized = false;
    let played = false;
    let leaned = false;
    // Not the driven ones (51,000 of the 56,000 at 30 E.C.): the GPU writes
    // their places, and nothing else of theirs changes between placements
    // (models.ts `driven`; pollCheck() counts any that did).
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
  };
  const updateFlags = (instances: (ModelInstance | null)[]) => {
    const { info } = current;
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
  };

  return { recOf, write, writeInfo, writeStart, writePlay, clearInfo, updateMoving, updateFlags };
}
