// People animated with Mixamo's motions (the map-models skill, "Mixamo").
//
// Meshy's people each carry their own baked texture of bone matrices
// (animation.ts). The Mixamo family shares one file of motions instead
// (public/models/mixamo-clips-<hash>.glb: walk, idle, talk, pray...), made on
// one stock Mixamo skeleton in a T-pose, and every person is rigged in
// Blender with the same bone names in its own pose (scripts/models/
// autorig.py: arms hanging, as the model was made). So the motions are
// retargeted here, when a person's first level loads, into the same texture
// layout Meshy's use: the shaders don't know the difference.
//
// The retarget works in world space, against a T-pose on both sides: each
// skeleton's reference is its rest pose with the arms and legs swung to the
// T-pose's directions (arms out sideways, legs straight down). A motion's
// turn of each bone from its own reference is applied to the person's
// reference: the hanging arms then move as Mixamo's T-posed arms do, and a
// bone's own axes (which differ between Blender's rig and Mixamo's) don't
// matter. The hips' movement is scaled by the ratio of hip heights.
//
// Pure math on plain arrays (only three's maths), so scripts/import-mixamo.mjs
// runs the same code to measure each person's stride.
import { DataUtils, Matrix4, Quaternion, Vector3 } from "three";

/** A skeleton: per bone its parent (-1 for a root) and rest [tx,ty,tz, qx,qy,qz,qw, sx,sy,sz], a root's in world space after `base`. */
export type Skeleton = { names: string[]; parents: number[]; rest: number[][]; base?: number[] };
export type Track = { bone: string; path: "rotation" | "translation"; times: ArrayLike<number>; values: ArrayLike<number> };
/** Where each clip sits in the texture, and where it starts in its own file. */
export type ClipLayout = Record<string, { start: number; frames: number; seconds: number; from: number; once?: boolean }>;
export type ClipSet = { fps: number; skeleton: Skeleton; layout: ClipLayout; tracks: Record<string, Track[]> };

/** Bone names compared without Mixamo's prefix ("mixamorig:", "mixamorig7:", three's "mixamorigHips"). */
export const boneKey = (n: string) => n.replace(/^mixamorig\d*[:_]?/i, "");

// T-pose directions (glTF: Y up, facing +Z, the character's left at +X) of the
// bones whose rest pose differs most between a person and Mixamo's.
const CANON: Record<string, [string, [number, number, number]]> = {
  LeftArm: ["LeftForeArm", [1, 0, 0]],
  LeftForeArm: ["LeftHand", [1, 0, 0]],
  RightArm: ["RightForeArm", [-1, 0, 0]],
  RightForeArm: ["RightHand", [-1, 0, 0]],
  LeftUpLeg: ["LeftLeg", [0, -1, 0]],
  LeftLeg: ["LeftFoot", [0, -1, 0]],
  RightUpLeg: ["RightLeg", [0, -1, 0]],
  RightLeg: ["RightFoot", [0, -1, 0]],
};

type Prepared = {
  keys: string[];
  order: number[];
  parents: number[];
  localQ: Quaternion[];
  localT: Vector3[];
  /** Rest world matrices, and their rotations. */
  world: Matrix4[];
  worldQ: Quaternion[];
  /** World rotations of the T-pose reference. */
  ref: Quaternion[];
  baseQ: Quaternion;
  base: Matrix4;
};

export function prepare(s: Skeleton): Prepared {
  const n = s.names.length;
  const keys = s.names.map(boneKey);
  // Parents before children.
  const order: number[] = [];
  const seen = new Uint8Array(n);
  const visit = (i: number) => {
    if (seen[i]) return;
    if (s.parents[i] >= 0) visit(s.parents[i]);
    seen[i] = 1;
    order.push(i);
  };
  for (let i = 0; i < n; i++) visit(i);
  const base = new Matrix4().fromArray(s.base ?? new Matrix4().elements);
  const localQ = s.rest.map((r) => new Quaternion(r[3], r[4], r[5], r[6]));
  const localT = s.rest.map((r) => new Vector3(r[0], r[1], r[2]));
  const world: Matrix4[] = [];
  const worldQ: Quaternion[] = [];
  const local = new Matrix4();
  let baseQ = new Quaternion();
  const rest = () => {
    baseQ = new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(base));
    for (const i of order) {
      const r = s.rest[i];
      local.compose(localT[i], localQ[i], new Vector3(r[7], r[8], r[9]));
      world[i] = s.parents[i] >= 0 ? world[s.parents[i]].clone().multiply(local) : base.clone().multiply(local);
      worldQ[i] = s.parents[i] >= 0 ? worldQ[s.parents[i]].clone().multiply(localQ[i]) : baseQ.clone().multiply(localQ[i]);
    }
  };
  rest();
  // Facing +Z, as the map's people do: a skeleton facing elsewhere (where
  // its toes point) is turned about the vertical first, or every turn of
  // its motions would be applied about the wrong side.
  const fwd = new Vector3();
  for (const side of ["Left", "Right"]) {
    const foot = keys.indexOf(`${side}Foot`);
    const toe = keys.indexOf(`${side}ToeBase`);
    if (foot >= 0 && toe >= 0) fwd.add(new Vector3().setFromMatrixPosition(world[toe]).sub(new Vector3().setFromMatrixPosition(world[foot])));
  }
  const yaw = Math.atan2(fwd.x, fwd.z);
  if (fwd.x ** 2 + fwd.z ** 2 > 1e-12 && Math.abs(yaw) > 0.03) {
    base.premultiply(new Matrix4().makeRotationY(-yaw));
    rest();
  }
  // The T-pose reference: down the chain, each bone keeps its rest turn from
  // its parent, then the swung bones turn the shortest way to their T-pose
  // direction.
  const ref: Quaternion[] = [];
  const dir = new Vector3();
  const to = new Vector3();
  const swing = new Quaternion();
  for (const i of order) {
    const p = s.parents[i];
    ref[i] = p >= 0 ? ref[p].clone().multiply(localQ[i]) : worldQ[i].clone();
    const c = CANON[keys[i]];
    const child = c ? keys.indexOf(c[0]) : -1;
    if (c && child >= 0 && s.parents[child] === i) {
      // The child's offset scaled as the world matrix scales it (the clip's armature is in centimetres).
      dir.copy(localT[child]).applyQuaternion(ref[i]).normalize();
      to.set(...c[1]);
      if (dir.lengthSq() > 0.5) ref[i].premultiply(swing.setFromUnitVectors(dir, to));
    }
  }
  return { keys, order, parents: s.parents, localQ, localT, world, worldQ, ref, baseQ, base };
}

/** A track's value at time t (clamped to its ends): slerp for rotations, lerp for places. */
function sample(tr: Track, t: number, out: number[]) {
  const T = tr.times;
  const V = tr.values;
  const w = tr.path === "rotation" ? 4 : 3;
  let lo = 0;
  let hi = T.length - 1;
  if (t <= T[0]) hi = 0;
  else if (t >= T[hi]) lo = hi;
  else
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (T[m] <= t) lo = m;
      else hi = m;
    }
  if (lo === hi || T[hi] === T[lo]) {
    for (let k = 0; k < w; k++) out[k] = V[lo * w + k];
    return;
  }
  const a = (t - T[lo]) / (T[hi] - T[lo]);
  if (w === 4) Quaternion.slerpFlat(out, 0, V as number[], lo * 4, V as number[], hi * 4, a);
  else for (let k = 0; k < 3; k++) out[k] = V[lo * 3 + k] * (1 - a) + V[hi * 3 + k] * a;
}

/**
 * A retargeter from the clips' skeleton to one person's: `pose(clip, t)`
 * fills the person's bone world matrices at t seconds into the clip.
 */
export function retargeter(person: Skeleton, clips: ClipSet) {
  const P = prepare(person);
  const S = prepare(clips.skeleton);
  const n = person.names.length;
  const srcOf = P.keys.map((k) => S.keys.indexOf(k));
  const hips = P.keys.indexOf("Hips");
  const srcHips = S.keys.indexOf("Hips");
  const hipsRest = new Vector3().setFromMatrixPosition(P.world[hips] ?? new Matrix4());
  const srcHipsRest = new Vector3().setFromMatrixPosition(S.world[srcHips] ?? new Matrix4());
  const ratio = srcHipsRest.y > 1e-6 ? hipsRest.y / srcHipsRest.y : 1;
  const refInv = S.ref.map((q) => q.clone().invert());
  const byClip: Record<string, { rot: (Track | undefined)[]; pos?: Track }> = {};
  for (const [name, tracks] of Object.entries(clips.tracks)) {
    const rot: (Track | undefined)[] = [];
    let pos: Track | undefined;
    for (const tr of tracks) {
      const i = S.keys.indexOf(boneKey(tr.bone));
      if (i < 0) continue;
      if (tr.path === "rotation") rot[i] = tr;
      else if (i === srcHips) pos = tr;
    }
    byClip[name] = { rot, pos };
  }
  const srcQ = S.localQ.map(() => new Quaternion());
  const q = new Quaternion();
  const v4 = [0, 0, 0, 0];
  const wq = P.localQ.map(() => new Quaternion());
  const wp = P.localT.map(() => new Vector3());
  const out = P.world.map(() => new Matrix4());
  const one = new Vector3(1, 1, 1);
  const hipsAt = new Vector3();
  return {
    /** The person's bone world matrices at t seconds into a clip (shared arrays, overwritten next call). */
    pose(clip: string, t: number) {
      const c = byClip[clip];
      const at = t + (clips.layout[clip]?.from ?? 0);
      // The clip's skeleton, its world rotations.
      for (const i of S.order) {
        const tr = c?.rot[i];
        if (tr) {
          sample(tr, at, v4);
          q.set(v4[0], v4[1], v4[2], v4[3]);
        } else q.copy(S.localQ[i]);
        const p = clips.skeleton.parents[i];
        srcQ[i].copy(p >= 0 ? srcQ[p] : S.baseQ).multiply(q);
      }
      if (c?.pos) {
        sample(c.pos, at, v4);
        hipsAt.set(v4[0], v4[1], v4[2]).applyMatrix4(S.base).sub(srcHipsRest).multiplyScalar(ratio);
      } else hipsAt.set(0, 0, 0);
      for (const i of P.order) {
        const p = P.parents[i];
        const s = srcOf[i];
        if (s >= 0) wq[i].copy(srcQ[s]).multiply(refInv[s]).multiply(P.ref[i]);
        else wq[i].copy(p >= 0 ? wq[p] : P.baseQ).multiply(P.localQ[i]);
        if (p >= 0) wp[i].copy(P.localT[i]).applyQuaternion(wq[p]).add(wp[p]);
        else {
          wp[i].setFromMatrixPosition(P.world[i]);
          if (i === hips) wp[i].add(hipsAt);
        }
        out[i].compose(wp[i], wq[i], one);
      }
      return out;
    },
    /**
     * Each bone's skinning matrix: from its rest place to its place at t.
     * `joints`: where the leg joints are then (LEG_JOINTS, model metres) are
     * written there at `at` (4 floats each), for the feet on hills.
     */
    skin(clip: string, t: number, joints?: { idx: number[]; out: Float32Array; at: number }) {
      const w = this.pose(clip, t);
      if (joints)
        joints.idx.forEach((b, j) => {
          const e = b >= 0 ? w[b].elements : null;
          const o = joints.at + j * 4;
          joints.out[o] = e ? e[12] : 0;
          joints.out[o + 1] = e ? e[13] : 0;
          joints.out[o + 2] = e ? e[14] : 0;
        });
      for (let i = 0; i < n; i++) w[i].multiply(inverse(P.world, i));
      return w;
    },
    keys: P.keys,
    /** The rest pose's bone world matrices. */
    rest: P.world,
  };
}

/**
 * For the clips made in code (codeClips.ts): the clips' own skeleton as
 * `clip` has it at t, but for the bones `turned` names: each is turned that
 * much, in the world, from the T-pose (or a `share` of the way there). What hangs from them follows. Returns
 * the turn of every bone as a track holds it, by name.
 */
export function poserOf(clips: ClipSet) {
  const S = prepare(clips.skeleton);
  const hips = S.keys.indexOf("Hips");
  const rest = new Vector3().setFromMatrixPosition(S.world[hips]);
  const back = S.base.clone().invert();
  return {
    pose(clip: string, t: number, turned: Record<string, Quaternion>, share = 1) {
      const at = t + clips.layout[clip].from;
      const world: Quaternion[] = [];
      const out: Record<string, Quaternion> = {};
      for (const i of S.order) {
        const p = S.parents[i];
        const parent = p >= 0 ? world[p] : S.baseQ;
        const track = clips.tracks[clip].find((k) => k.path === "rotation" && boneKey(k.bone) === S.keys[i]);
        const own = [...S.localQ[i].toArray()] as number[];
        if (track) sample(track, at, own);
        const turn = turned[S.keys[i]];
        world[i] = parent.clone().multiply(new Quaternion(...(own as [number, number, number, number])));
        if (turn) world[i].slerp(turn.clone().multiply(S.ref[i]), share);
        out[clips.skeleton.names[i]] = parent.clone().invert().multiply(world[i]);
      }
      return out;
    },
    /** The hips' track value for hips moved by this much of their own height. */
    hips: (x: number, y: number, z: number) => new Vector3(x, y, z).multiplyScalar(rest.y).add(rest).applyMatrix4(back).toArray(),
    hipsBone: clips.skeleton.names[hips],
  };
}

const inverses = new WeakMap<Matrix4[], Matrix4[]>();
function inverse(world: Matrix4[], i: number) {
  let inv = inverses.get(world);
  if (!inv) {
    inv = world.map((m) => m.clone().invert());
    inverses.set(world, inv);
  }
  return inv[i];
}

/** Rows a clip takes: a loop leaves out its last frame (the first again), a clip played once keeps it. */
export const framesOf = (seconds: number, fps: number, once?: boolean) => Math.max(2, Math.round(seconds * fps)) + (once ? 1 : 0);

/**
 * The leg joints the feet on hills follow (webgpu/models.ts), in this order:
 * where each is at every row of the texture comes with the bake.
 */
export const LEG_JOINTS = ["Hips", "LeftUpLeg", "LeftLeg", "LeftFoot", "RightUpLeg", "RightLeg", "RightFoot"] as const;

/**
 * Which part of the body each bone moves with when the feet are set on the
 * ground: 0 the hips (lowered), 1-3 the left thigh, shin and foot, 4-6 the
 * right ones, 7 the rest above the hips (leaned), 8 the neck and 9 the head
 * (turned toward what the person looks at: webgpu/gaze.ts).
 */
const LEG_GROUP: Record<string, number> = { Hips: 0, LeftUpLeg: 1, LeftLeg: 2, LeftFoot: 3, LeftToeBase: 3, RightUpLeg: 4, RightLeg: 5, RightFoot: 6, RightToeBase: 6, Neck: 8, Head: 9, HeadTop_End: 9 };

/**
 * Where a person bends to look at something: the bones of the spine (above
 * the hips), the neck and the head, and each one's joint at rest (model metres).
 */
export type Upper = { bones: [number, number, number]; rest: [number[], number[], number[]] };

/** A person's legs for the feet on hills: joints per row (LEG_JOINTS, 4 floats each), each bone's group, the ankles' rest height; and the joints it looks round with. */
export type Legs = { joints: Float32Array; groups: number[]; restAnkle: number; upper?: Upper };

/**
 * Every clip of the set retargeted to a person, as animation.ts's texture
 * holds them: a row per frame, three texels (the matrix's rows) per bone,
 * half floats.
 */
export function bakeClips(person: Skeleton, clips: ClipSet) {
  const data = new Uint16Array(rowsOf(clips) * person.names.length * 12);
  const r = retargeter(person, clips);
  for (const name of Object.keys(clips.layout)) bakeClip(r, person, clips, name, data);
  return data;
}

/** The legs' part of a bake, its joints to be filled row by row. */
function legsFor(r: ReturnType<typeof retargeter>, rows: number): Legs & { idx: number[] } {
  const idx = LEG_JOINTS.map((k) => r.keys.indexOf(k));
  const ankle = (k: string) => {
    const i = r.keys.indexOf(k);
    return i >= 0 ? r.rest[i].elements[13] : 0;
  };
  const bones = ["Spine", "Neck", "Head"].map((k) => r.keys.indexOf(k)) as Upper["bones"];
  return {
    idx,
    upper: bones.every((b) => b >= 0) ? { bones, rest: bones.map((b) => r.rest[b].elements.slice(12, 15)) as Upper["rest"] } : undefined,
    joints: new Float32Array(rows * LEG_JOINTS.length * 4),
    groups: r.keys.map((k) => LEG_GROUP[k] ?? 7),
    restAnkle: Math.min(ankle("LeftFoot"), ankle("RightFoot")),
  };
}

const rowsOf = (clips: ClipSet) => Object.values(clips.layout).reduce((m, c) => Math.max(m, c.start + c.frames), 0);

/**
 * The same, a clip at a time with a pause for the page between them: a
 * person's ~20 clips take 15-30 ms on the main thread, a frame's worth or
 * two, when it comes into view.
 */
export async function bakeClipsGently(person: Skeleton, clips: ClipSet) {
  const rows = rowsOf(clips);
  const data = new Uint16Array(rows * person.names.length * 12);
  const r = retargeter(person, clips);
  const legs = legsFor(r, rows);
  for (const name of Object.keys(clips.layout)) {
    bakeClip(r, person, clips, name, data, legs);
    await new Promise((done) => setTimeout(done, 0));
  }
  return { data, legs: { joints: legs.joints, groups: legs.groups, restAnkle: legs.restAnkle, upper: legs.upper } as Legs };
}

function bakeClip(r: ReturnType<typeof retargeter>, person: Skeleton, clips: ClipSet, name: string, data: Uint16Array, legs?: Legs & { idx: number[] }) {
  const bones = person.names.length;
  const c = clips.layout[name];
  const loops = c.once ? c.frames - 1 : c.frames;
  for (let k = 0; k < c.frames; k++) {
    const mats = r.skin(name, (k * c.seconds) / loops, legs && { idx: legs.idx, out: legs.joints, at: (c.start + k) * LEG_JOINTS.length * 4 });
    let o = (c.start + k) * bones * 12;
    for (let b = 0; b < bones; b++) {
      const e = mats[b].elements;
      for (let row = 0; row < 3; row++) for (let col = 0; col < 4; col++) data[o++] = DataUtils.toHalfFloat(e[col * 4 + row]);
    }
  }
}

/**
 * A walk's stride (metres per loop) on this person: a planted foot slides
 * back as fast as the body would go forward, so the lower foot's backward
 * speed is the pace (as scripts/models/blender-anim.py measures Meshy's).
 */
export function strideOf(person: Skeleton, clips: ClipSet, clip: string) {
  const c = clips.layout[clip];
  if (!c) return 0;
  const r = retargeter(person, clips);
  const L = r.keys.indexOf("LeftFoot");
  const R = r.keys.indexOf("RightFoot");
  if (L < 0 || R < 0) return 0;
  const n = c.frames;
  const feet: [Vector3, Vector3][] = [];
  for (let k = 0; k <= n; k++) {
    const w = r.pose(clip, (k * c.seconds) / n);
    feet.push([new Vector3().setFromMatrixPosition(w[L]), new Vector3().setFromMatrixPosition(w[R])]);
  }
  const speeds: number[] = [];
  for (let k = 1; k < feet.length; k++) {
    const low = feet[k][0].y < feet[k][1].y ? 0 : 1;
    speeds.push(((feet[k - 1][low].z - feet[k][low].z) * n) / c.seconds);
  }
  speeds.sort((a, b) => a - b);
  const speed = speeds[speeds.length >> 1] ?? 0;
  return Math.max(0, speed) * c.seconds;
}
