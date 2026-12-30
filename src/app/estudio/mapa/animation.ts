// People that walk: a model rigged and animated by Meshy has its clips (walk,
// idle) baked into a small texture of bone matrices (scripts/models/
// blender-anim.py): a row per frame, three texels per bone. Its levels of
// detail keep the 4 bones and weights of each vertex, and the instanced
// shader moves every vertex by them, for the frame each copy is at. So a
// crowd of hundreds walks for one draw call per model and level, with no
// skeleton on the CPU.
//
// Each copy carries its own state (one vec4 per instance): whether it is
// animated at all, where it is in its walk, its own offset in the idle loop
// (so a crowd doesn't breathe in step) and how much it walks rather than
// stands. The walk advances with the distance actually covered, so the feet
// don't slide whatever the pace; the idle plays by the clock.
//
// A copy can also play one clip once (a soldier falling in a battle): a
// second vec4 per instance, `animPlay`, holds the clip's first row, frames
// and seconds, and when it starts on the story's clock (`clipClock`). Before
// that the copy walks or stands as usual; after it, the clip plays and holds
// its last frame. It is a pure function of the clock, so a story scrubbed
// backward stands its fallen up again.
//
// People of the Mixamo family (mixamo.ts) share one file of motions instead
// of a texture each: `family: "mixamo"`, `file` that shared GLB. Their
// texture, in the same layout, is made in the browser from it and the
// skeleton their level carries (`mixamoRig` in its extras), once per model.
// A copy's own clip loops unless it is `once` (talking, praying, at work).
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import MESHY_LEGS from "@/data/meshy-legs.json";
import { OFF_MIDDLE, holdStaff } from "./staff";
import { withCodeClips } from "./codeClips";
import { withHoldWalk } from "./holdWalk";
import { withRow } from "./rowing";
import { withProstrate } from "./prostrate";
import { bakeClipsGently, type ClipSet, type Legs, type Skeleton, type Track, type Upper } from "./mixamo";

/** `once`: baked with its last frame, played a single time and held (a fall). */
export type Clip = { start: number; frames: number; seconds: number; stride: number; once?: boolean };
export type AnimData = { family?: string; file: string; bones: number; fps: number; clips: Record<string, Clip> };

/** The clock of every idle loop (seconds). */
export const animTime = { value: 0 };
/** The story's clock (seconds into the step playing), which per-copy clips start on. */
export const clipClock = { value: 0 };

// The one array clipState writes into: it runs per moving copy per frame,
// and a new array each time was garbage the phones then had to collect.
const clipScratch: [number, number, number, number] = [0, 0, 1, 0];

/**
 * A copy's own clip, as the `animPlay` attribute holds it: first row, frames
 * (negative: it loops), seconds, start (frames 0: none). The array is shared
 * and overwritten by the next call: read or copy it at once.
 */
export function clipState(anim: AnimData | undefined, clip: { name: string; start: number; once?: boolean } | undefined): readonly [number, number, number, number] {
  const c = clip && anim?.clips[clip.name];
  const o = clipScratch;
  if (c) {
    o[0] = c.start;
    o[1] = c.once || clip.once ? c.frames : -c.frames;
    o[2] = c.seconds;
    o[3] = clip.start;
  } else {
    o[0] = 0;
    o[1] = 0;
    o[2] = 1;
    o[3] = 0;
  }
  return o;
}

// A Meshy rig's bones that lead each leg joint (mixamo.ts LEG_JOINTS) and
// the part of the body each bone moves with (its LEG_GROUP): always the same
// 28 in the same order (scripts/models/meshy-legs.mjs checks it).
const MESHY_JOINT_BONES = [0, 18, 19, 20, 23, 24, 25];
const MESHY_GROUPS = Array.from({ length: 28 }, (_, b) => (b === 0 ? 0 : b === 4 ? 8 : b > 4 && b < 8 ? 9 : b < 18 ? 7 : b < 23 ? Math.min(b - 17, 3) : Math.min(b - 19, 6)));
/** Where a Meshy-rigged person's leg joints are at every row: each joint's place at rest, moved by its bone's baked matrix. */
function legsOfBones(data: Uint16Array, bones: number, rows: number, rest: number[][], upper?: number[][]): Legs {
  const joints = new Float32Array(rows * rest.length * 4);
  const at = (i: number) => THREE.DataUtils.fromHalfFloat(data[i]);
  for (let row = 0; row < rows; row++)
    rest.forEach(([x, y, z], j) => {
      const m = (row * bones + MESHY_JOINT_BONES[j]) * 12;
      for (let r = 0; r < 3; r++) joints[(row * rest.length + j) * 4 + r] = at(m + r * 4) * x + at(m + r * 4 + 1) * y + at(m + r * 4 + 2) * z + at(m + r * 4 + 3);
    });
  return { joints, groups: MESHY_GROUPS, restAnkle: Math.min(rest[3][1], rest[6][1]), upper: upper && { bones: [1, 4, 5], rest: upper as Upper["rest"] } };
}

// A renderer can drop the CPU copy after upload. A new renderer needs
// its own textures, even on Back or when opening the model viewer.
export type AnimTextures = Map<string, Promise<THREE.DataTexture | null>>;

const halfTexture = (data: Uint16Array, bones: number, rows: number) => {
  const texture = new THREE.DataTexture(data, bones * 3, rows, THREE.RGBAFormat, THREE.HalfFloatType);
  texture.minFilter = texture.magFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
};

/**
 * The model's clips as a texture of half floats (made once per model). A
 * Mixamo person's needs its level's skeleton (`rig`, the scene's
 * `mixamoRig` extras) and its model id (`key`): the file is shared.
 */
export function animTexture(textures: AnimTextures, anim: AnimData, rig?: unknown, key?: string) {
  const mixamo = anim.family === "mixamo";
  const id = mixamo ? `${anim.file}#${key}` : anim.file;
  let p = textures.get(id);
  if (!p) {
    const rows = Object.values(anim.clips).reduce((n, c) => Math.max(n, c.start + c.frames), 0);
    const made: Promise<THREE.DataTexture> = mixamo
      ? rig
        ? mixamoClips(anim.file).then(async (set) => {
            const all = Object.values(set.layout).reduce((n, c) => Math.max(n, c.start + c.frames), 0);
            const { data, legs } = await bakeClipsGently(rig as Skeleton, set);
            const texture = halfTexture(data, (rig as Skeleton).names.length, all);
            // Where the legs are at every row, for the feet on hills (webgpu/models.ts).
            texture.userData.legs = legs;
            return texture;
          })
        : Promise.reject(new Error("no skeleton"))
      : fetch(anim.file)
          .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.statusText))))
          .then((buffer) => {
            let data = new Uint16Array(buffer);
            const joints = key ? (MESHY_LEGS as Record<string, { rest: number[][]; upper?: number[][]; arms: number[][] }>)[key] : undefined;
            if (key && joints) {
              holdStaff(key, data, anim, joints.arms[0]);
              data = withProstrate(key, data, anim);
              // One whose model stands beside its own middle is brought to it.
              const off = OFF_MIDDLE[key];
              if (off) for (let m = 0; m < data.length; m += 12) for (const [i, d] of [[3, off[0]], [11, off[1]]]) data[m + i] = THREE.DataUtils.toHalfFloat(THREE.DataUtils.fromHalfFloat(data[m + i]) - d);
            }
            const texture = halfTexture(data, anim.bones, rows);
            if (joints) texture.userData.legs = legsOfBones(data, anim.bones, rows, joints.rest, joints.upper);
            return texture;
          });
    // Without its clips the model still stands, as before.
    p = made.catch(() => null);
    textures.set(id, p);
  }
  return p;
}

const clipSets = new Map<string, Promise<ClipSet>>();

/** The shared Mixamo motions (scripts/import-mixamo.mjs), loaded once. */
function mixamoClips(file: string) {
  let p = clipSets.get(file);
  if (!p) {
    p = new GLTFLoader().loadAsync(file).then((gltf) => {
      const tracks: Record<string, Track[]> = {};
      for (const clip of gltf.animations)
        tracks[clip.name] = clip.tracks.flatMap((t): Track[] => {
          const dot = t.name.lastIndexOf(".");
          const prop = t.name.slice(dot + 1);
          const path = prop === "quaternion" ? "rotation" : prop === "position" ? "translation" : null;
          return path ? [{ bone: t.name.slice(0, dot), path, times: t.times, values: t.values }] : [];
        });
      return withCodeClips(withRow(withHoldWalk({ ...(gltf.scene.userData.mixamo as Omit<ClipSet, "tracks">), tracks })));
    });
    clipSets.set(file, p);
  }
  return p;
}

/** Steps a second at most: a story's people cross the map faster than anyone walks. */
const BRISK = 1.6;

/**
 * A walking clip as far into its steps as `metres` covered in `time` seconds
 * take it, so the feet don't slide. `now` is the story's clock (`clipClock`).
 */
export function steppedClip(anim: AnimData, name: string, metres: number, time: number, now: number) {
  const c = anim.clips[name];
  const steps = Math.min(metres / c.stride, time * BRISK);
  // Played once, from as far back as this step has got: a loop runs on the
  // free clock, and would walk on the spot while the story is paused.
  return { name, start: now - (steps % 1) * c.seconds, once: true };
}

/** A copy's gait: where it was, how far into its walk, how much it walks. */
type Gait = { x: number; z: number; t: number; phase: number; idle: number; walking: number };
const gaits = new WeakMap<object, Gait>();

/**
 * Moves a copy's gait on to `now` (seconds) from how far it went since:
 * the walk's phase by distance over the stride, walking or standing by its
 * speed. Called once per frame per drawn copy (again within the same frame
 * changes nothing). A copy unseen for a while takes no step when it comes
 * back.
 */
export function gaitOf(key: object, x: number, z: number, metresPerUnit: number, stride: number, now: number) {
  let g = gaits.get(key);
  if (!g) {
    g = { x, z, t: now, phase: Math.random(), idle: Math.random(), walking: 0 };
    gaits.set(key, g);
    return g;
  }
  const dt = now - g.t;
  if (dt <= 0) return g;
  const metres = Math.hypot(x - g.x, z - g.z) * metresPerUnit;
  g.x = x;
  g.z = z;
  g.t = now;
  if (dt > 0.5) return g;
  // A story's people cross the map faster than anyone walks (and a seek
  // jumps them): the legs then keep a brisk natural cadence instead of
  // whirling.
  g.phase = (g.phase + Math.min(metres / stride, dt * BRISK)) % 1;
  // Walking above a slow shuffle; eased so starting and stopping blend.
  const target = metres / dt > 0.2 ? 1 : 0;
  g.walking += (target - g.walking) * Math.min(1, dt * 5);
  if (Math.abs(target - g.walking) < 0.01) g.walking = target;
  return g;
}
