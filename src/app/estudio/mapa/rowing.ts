// Rowing: where a stroke has the oars (tales.ts draws them), and the clip of
// whoever pulls one (Marcos 6:48, on the lake against the wind).
//
// The shared clips (mixamo.ts) have none, so `row` is made when they load, as
// holdWalk.ts makes its own: the legs of `sit`, the back swinging, and each
// arm bent so that both hands stay on the oar's handle, worked out on the
// clips' own skeleton. He sits with his back to the bow.
import { Matrix4, Quaternion, Vector3 } from "three";
import MODELS from "@/data/models.json";
import type { AnimData } from "./animation";
// (Their rows come first: this clip is put after them.)
import { withCodeClips } from "./codeClips";
import { HOLD_WALK, withHoldWalk } from "./holdWalk";
import { boneKey, prepare, retargeter, type ClipSet, type Track } from "./mixamo";

export const ROW = "row";
const FRAMES = 30;
/** The share of a stroke the blades are in the water. */
const PULL = 0.32;
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
/** Where a stroke is at `at` (0 the blades go in, 1 again): how far back the blade is drawn, and how far out of the water it is. */
export function strokeAt(at: number) {
  const pulls = at < PULL;
  return { back: pulls ? at / PULL : 1 - smooth(PULL, 0.96, at), lift: pulls ? 0 : Math.sin(Math.min(1, (at - PULL) / (1 - PULL)) * Math.PI) ** 0.6 };
}
/** How far behind the oar's place on the rail he sits, toward the bow (metres), and how high his feet are over the boat's floor: he sits on a thwart. */
export const ROWER = { behind: 0.48, up: 0.3 };
/** The handle, from the sitter's place: ahead of him and up (metres), by the oar's own turning on the rail (tales.ts layOars). */
const handleAt = ({ back, lift }: ReturnType<typeof strokeAt>) => new Vector3(0, 0.95 - 0.24 * lift, ROWER.behind + 0.3 * (1 - 2 * back));

const rowsOf = (clips: Record<string, { start: number; frames: number }>) => Object.values(clips).reduce((n, c) => Math.max(n, c.start + c.frames), 0);
const shared = Object.values(MODELS as unknown as Record<string, { anim?: AnimData }>).flatMap(({ anim }) => (anim?.family === "mixamo" ? [anim] : []));
const rows = new Map<string, number>();
for (const { file, clips } of shared) if (clips[HOLD_WALK]) rows.set(file, Math.max(rows.get(file) ?? 0, rowsOf(clips)));
for (const { file, clips } of shared) if (clips.sit && rows.has(file)) clips[ROW] = { start: rows.get(file)!, frames: FRAMES, seconds: 1, stride: 0 };

/** The clips with this one after them. */
export function withRow(set: ClipSet): ClipSet {
  if (!set.layout.sit) return set;
  const S = prepare(set.skeleton);
  const index = (k: string) => S.keys.indexOf(k);
  const sat = retargeter(set.skeleton, set).pose("sit", 0).map((m) => new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(m)));
  const at = S.world.map((m) => new Vector3().setFromMatrixPosition(m));
  const hips = index("Hips");
  const place = set.tracks.sit.find((t) => t.path === "translation" && boneKey(t.bone) === "Hips");
  // How much of the swing each part of the back has: the head stays nearly up.
  const share: Record<string, number> = { Hips: 0.25, Spine: 0.55, Spine1: 0.8, Spine2: 1, Neck: 0.6, Head: 0.3 };
  const X = new Vector3(1, 0, 0);
  const turns: number[][] = S.keys.map(() => []);
  // The hips, seated, as the clip has them at its start.
  const seat = at[hips].clone();
  if (place) {
    const k = Array.from(place.times).findIndex((t) => t >= (set.layout.sit.from ?? 0) - 1e-6);
    seat.fromArray(Array.from(place.values), Math.max(0, k) * 3).applyMatrix4(S.base);
  }
  for (let f = 0; f <= FRAMES; f++) {
    const stroke = strokeAt((f % FRAMES) / FRAMES);
    const lean = ((mix(32, -14, stroke.back) * Math.PI) / 180);
    const world: Quaternion[] = [];
    const pos: Vector3[] = [];
    const handle = handleAt(stroke);
    const arm: Record<string, Quaternion> = {};
    for (const i of S.order) {
      const p = S.parents[i];
      const key = S.keys[i];
      // Where it is: its rest offset, turned as its parent is.
      pos[i] = i === hips ? seat : p < 0 ? at[i] : at[i].clone().sub(at[p]).applyQuaternion(S.worldQ[p].clone().invert()).applyQuaternion(world[p]).add(pos[p]);
      const part = /^(Left|Right)(Shoulder|Arm|ForeArm|Hand)/.exec(key);
      if (part && part[2] !== "Shoulder") {
        const side = part[1] === "Left" ? 1 : -1;
        if (part[2] === "Arm") {
          const fore = index(`${part[1]}ForeArm`);
          const [upper, lower] = [at[i].distanceTo(at[fore]), at[fore].distanceTo(at[index(`${part[1]}Hand`)])];
          const goal = handle.clone().setX(side * 0.09).sub(pos[i]);
          const far = Math.min(goal.length(), (upper + lower) * 0.985);
          goal.normalize();
          // The elbow down and a little out.
          const pole = new Vector3(side * 0.55, -1, -0.1);
          pole.addScaledVector(goal, -pole.dot(goal)).normalize();
          const a = Math.acos(Math.min(1, Math.max(-1, (upper ** 2 + far ** 2 - lower ** 2) / (2 * upper * far))));
          const up = goal.clone().multiplyScalar(Math.cos(a)).addScaledVector(pole, Math.sin(a));
          const down = goal.clone().multiplyScalar(far).addScaledVector(up, -upper).normalize();
          const out = new Vector3(side, 0, 0);
          arm[`${part[1]}Arm`] = new Quaternion().setFromUnitVectors(out, up);
          arm[`${part[1]}ForeArm`] = new Quaternion().setFromUnitVectors(up, down).multiply(arm[`${part[1]}Arm`]);
        }
        // (The hand and its fingers go on from the forearm.)
        world[i] = (part[2] === "Arm" ? arm[`${part[1]}Arm`] : arm[`${part[1]}ForeArm`]).clone().multiply(S.ref[i]);
      } else {
        const k = part ? 1 : share[key];
        world[i] = k === undefined ? sat[i].clone() : new Quaternion().setFromAxisAngle(X, lean * k).multiply(sat[i]);
      }
      const parent = p < 0 ? S.baseQ : world[p];
      const local = parent.clone().invert().multiply(world[i]).normalize();
      const last = turns[i].slice(-4);
      if (last.length && last[0] * local.x + last[1] * local.y + last[2] * local.z + last[3] * local.w < 0) local.set(-local.x, -local.y, -local.z, -local.w);
      turns[i].push(local.x, local.y, local.z, local.w);
    }
  }
  const times = Array.from({ length: FRAMES + 1 }, (_, f) => f / FRAMES);
  const tracks: Track[] = set.skeleton.names.map((bone, i) => ({ bone, path: "rotation", times, values: turns[i] }));
  if (place) {
    const k = Math.max(0, Array.from(place.times).findIndex((t) => t >= (set.layout.sit.from ?? 0) - 1e-6));
    tracks.push({ ...place, times: [0], values: Array.from(place.values).slice(k * 3, k * 3 + 3) });
  }
  return { ...set, layout: { ...set.layout, [ROW]: { start: rowsOf(set.layout), frames: FRAMES, seconds: 1, from: 0 } }, tracks: { ...set.tracks, [ROW]: tracks } };
}
/**
 * The clips of a file with all those made in code after them. In the order
 * the three modules put them into models.json's lists as they load (each
 * imports the one before): in another, a clip plays the rows of its neighbour.
 */
export const withMadeClips = (set: ClipSet) => withRow(withCodeClips(withHoldWalk(set)));
