// Poses the shared motions (mixamo.ts) lack, made in code when they load
// (animation.ts), after `hold-walk`: sitting on the ground.
//
// Each says where a few bones point, from the T-pose: a limb along `to`, with
// its front (the kneecap; for an arm, the thumb) toward `front`. The rest of
// the body is that of a clip of the file.
import { Matrix4, Quaternion, Vector3 } from "three";
import MODELS from "@/data/models.json";
import type { AnimData } from "./animation";
import { HOLD_WALK } from "./holdWalk";
import { poserOf, type ClipSet, type Track } from "./mixamo";

type V = [number, number, number];
type Turns = Record<string, Quaternion>;
/** `body`: the clip the rest of the body is from; `walk`: that clip's own time goes on under it (else held at its start). */
type Made = { body: string; walk?: boolean; seconds: number; frames: number; hips?: V; at: (phase: number) => Turns };

const DEG = Math.PI / 180;
const basis = (to: V, front: V) => {
  const y = new Vector3(...to).normalize();
  const x = y.clone().cross(new Vector3(...front)).normalize();
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, x.clone().cross(y)));
};
const from = (axis: V) => basis(axis, [0, 0, 1]).invert();
const LEG = from([0, -1, 0]);
const ARM = { Left: from([1, 0, 0]), Right: from([-1, 0, 0]) };
const leg = (to: V, front: V) => basis(to, front).multiply(LEG);
const arm = (side: "Left" | "Right", to: V, thumb: V) => basis(to, thumb).multiply(ARM[side]);
/** The body bent forward, turned to its left and leant to its right (degrees). */
const bent = (pitch: number, yaw = 0, roll = 0) =>
  new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw * DEG).multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), pitch * DEG)).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), roll * DEG));
/** The same for both sides, given for the left. */
const both = (f: (side: "Left" | "Right", m: 1 | -1) => Turns): Turns => ({ ...f("Left", 1), ...f("Right", -1) });
const wave = (phase: number, turns = 1, late = 0) => Math.sin((phase * turns + late) * Math.PI * 2);

export const SIT_GROUND = "sit-ground";

const MADE: Record<string, Made> = {
  // Legs crossed: the knees out and near the ground, the shins folded under
  // the robe, the hands on the knees. He breathes.
  [SIT_GROUND]: {
    body: "sit",
    seconds: 4,
    frames: 60,
    hips: [0, -0.74, 0],
    at: (p) => {
      const breath = wave(p) * 0.8;
      return {
        Hips: bent(-6),
        Spine: bent(4 + breath * 0.5),
        Spine1: bent(8 + breath),
        Spine2: bent(10 + breath),
        Neck: bent(6),
        Head: bent(2 + breath * 0.5, wave(p, 1, 0.2) * 3),
        ...both((side, m) => ({
          [`${side}UpLeg`]: leg([0.74 * m, -0.26, 0.7], [0.3 * m, 1, 0.2]),
          [`${side}Leg`]: leg([-0.95 * m, -0.05, -0.1 + 0.14 * m], [0.1 * m, 0.35, 1]),
          [`${side}Foot`]: leg([-0.5 * m, -0.6, 0.3], [-0.6 * m, 0.1, 0.8]),
          [`${side}Arm`]: arm(side, [0.24 * m, -0.95, 0.14], [-0.3 * m, 0.2, 0.9]),
          [`${side}ForeArm`]: arm(side, [0.24 * m, -0.4, 0.88], [-0.7 * m, 0.7, 0.2]),
          [`${side}Hand`]: arm(side, [-0.05 * m, -0.5, 0.86], [-0.9 * m, 0.3, 0.2]),
        })),
      };
    },
  },
};
export const CODE_CLIPS = Object.keys(MADE);

const rowsOf = (clips: Record<string, { start: number; frames: number }>) => Object.values(clips).reduce((n, c) => Math.max(n, c.start + c.frames), 0);
// (holdWalk.ts, imported above, has put its own in first.)
for (const { anim } of Object.values(MODELS as unknown as Record<string, { anim?: AnimData }>)) {
  if (anim?.family !== "mixamo" || !anim.clips[HOLD_WALK]) continue;
  let start = anim.clips[HOLD_WALK].start + anim.clips[HOLD_WALK].frames;
  for (const [name, { seconds, frames, walk, body }] of Object.entries(MADE)) {
    anim.clips[name] = { start, frames, seconds, stride: walk ? anim.clips[body].stride : 0 };
    start += frames;
  }
}

/** The clips with these after them. */
export function withCodeClips(set: ClipSet): ClipSet {
  if (!set.layout[HOLD_WALK]) return set;
  const { pose, hips, hipsBone } = poserOf(set);
  const layout = { ...set.layout };
  const tracks = { ...set.tracks };
  let start = rowsOf(set.layout);
  for (const [name, { body, walk, seconds, frames, hips: moved, at }] of Object.entries(MADE)) {
    layout[name] = { start, frames, seconds, from: 0 };
    start += frames;
    const times = Array.from({ length: frames + 1 }, (_, k) => (k * seconds) / frames);
    const turns: Record<string, number[]> = {};
    for (const t of times) for (const [bone, q] of Object.entries(pose(body, walk ? t : 0, at(t / seconds)))) (turns[bone] ??= []).push(...q.toArray());
    const { from } = set.layout[body];
    const place = moved
      ? { bone: hipsBone, path: "translation" as const, times: [0], values: hips(...moved) }
      : set.tracks[body].filter((t) => t.path === "translation").map((t) => ({ ...t, times: Array.from(t.times, (q) => q - from) }))[0];
    tracks[name] = [...Object.entries(turns).map(([bone, values]): Track => ({ bone, path: "rotation", times, values })), ...(place ? [place] : [])];
  }
  return { ...set, layout, tracks };
}
