// Walking with something held in front in both hands: a basket, a bier's poles.
//
// The shared clips (mixamo.ts) have none: in `carry-walk` one arm hangs and
// the other is bent at the hip, and `carry`, with both hands out, stands. So
// a clip of its own, `hold-walk`, is made of the two when they load
// (animation.ts): the arms of `carry`, held still, on the body of
// `carry-walk`. It takes 41 rows more in each person's texture.
import MODELS from "@/data/models.json";
import type { AnimData } from "./animation";
import { boneKey, type ClipSet } from "./mixamo";

export const HOLD_WALK = "hold-walk";
const rowsOf = (clips: Record<string, { start: number; frames: number }>) => Object.values(clips).reduce((n, c) => Math.max(n, c.start + c.frames), 0);

// After every clip of the file: a few people (David, Faraón, Adán) list only some of them.
const shared = Object.values(MODELS as unknown as Record<string, { anim?: AnimData }>).flatMap(({ anim }) => (anim?.family === "mixamo" ? [anim] : []));
const rows = new Map<string, number>();
for (const { file, clips } of shared) rows.set(file, Math.max(rows.get(file) ?? 0, rowsOf(clips)));
for (const { file, clips } of shared) if (clips["carry-walk"] && clips.carry) clips[HOLD_WALK] = { ...clips["carry-walk"], start: rows.get(file)! };

/** The clips with this one after them. */
export function withHoldWalk(set: ClipSet): ClipSet {
  const { "carry-walk": walk, carry } = set.layout;
  if (!walk || !carry) return set;
  const isArm = (bone: string) => /^(Left|Right)(Shoulder|Arm|ForeArm|Hand)/.test(boneKey(bone));
  const arms = set.tracks.carry
    .filter((t) => t.path === "rotation" && isArm(t.bone))
    .map((t) => {
      let k = 0;
      while (k < t.times.length - 1 && t.times[k + 1] <= carry.from + 1e-6) k++;
      return { ...t, times: [0], values: Array.from(t.values).slice(k * 4, k * 4 + 4) };
    });
  return {
    ...set,
    layout: { ...set.layout, [HOLD_WALK]: { ...walk, start: rowsOf(set.layout) } },
    tracks: { ...set.tracks, [HOLD_WALK]: [...set.tracks["carry-walk"].filter((t) => !isArm(t.bone)), ...arms] },
  };
}
