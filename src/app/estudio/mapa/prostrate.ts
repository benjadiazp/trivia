// Falling face down (1 Reyes 18:39), for the people whose files only walk and
// stand (Meshy's rigs): they were leaned over from the feet like a board.
//
// A clip of their own, `prostrate`, added after the ones in their file when
// it loads (animation.ts): down on the knees, then the body forward and the
// brow and the hands on the ground. Every bone only pitches, about the
// joints scripts/models/meshy-legs.mjs works out, so it needs no skeleton.
// Played once and held, as a soldier's fall. A staff in the hand is laid
// down in front.
import * as THREE from "three";
import MODELS from "@/data/models.json";
import MESHY_LEGS from "@/data/meshy-legs.json";
import type { AnimData } from "./animation";
import { STAFFS, STAFF } from "./staff";

type Joints = { rest: number[][]; upper: number[][]; arms: number[][] };
const FRAMES = 40;
export const PROSTRATE = "prostrate";
for (const id of Object.keys(MESHY_LEGS)) {
  const anim = (MODELS as unknown as Record<string, { anim: AnimData }>)[id]?.anim;
  // (The soldiers have falls of their own.)
  if (!anim || anim.clips[PROSTRATE] || id.startsWith("soldier")) continue;
  const start = Object.values(anim.clips).reduce((n, c) => Math.max(n, c.start + c.frames), 0);
  anim.clips[PROSTRATE] = { start, frames: FRAMES, seconds: 1.5, stride: 0, once: true } as AnimData["clips"][string];
}

const DEG = Math.PI / 180;
const ease = (a: number, b: number, t: number) => {
  const k = Math.max(0, Math.min(1, (t - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
/** The pitch (degrees, forward) a part has at `t` (0 to 1): upright, on the knees, down. */
const at = (t: number, knees: number, down: number) => knees * ease(0, 0.5, t) + (down - knees) * ease(0.45, 1, t);

/** The clips with this one after them. */
export function withProstrate(model: string, data: Uint16Array, anim: AnimData): Uint16Array<ArrayBuffer> {
  const { bones } = anim;
  const clip = anim.clips[PROSTRATE];
  if (!clip) return data as Uint16Array<ArrayBuffer>;
  const out = new Uint16Array((clip.start + clip.frames) * bones * 12);
  out.set(data.subarray(0, clip.start * bones * 12));
  const { rest, upper, arms } = (MESHY_LEGS as unknown as Record<string, Joints>)[model];
  const P = (p: number[]) => new THREE.Vector3(...(p as [number, number, number]));
  const [hips, lHip, lKnee, lAnkle, rHip, rKnee, rAnkle] = rest.map(P);
  const [spine, neck, head] = upper.map(P);
  const [lArm, lElbow, lHand, rArm, rElbow, rHand] = arms.map(P);
  const m = new THREE.Matrix4();
  const idle = (anim.clips.idle ?? anim.clips.walk).start;
  const write = (row: number, bone: number) => {
    // Out of the way they were standing, in the first moments.
    const own = ease(0, 0.22, (row - clip.start) / (FRAMES - 1));
    for (let r = 0; r < 3; r++)
      for (let c = 0; c < 4; c++) {
        const i = bone * 12 + r * 4 + c;
        const stood = THREE.DataUtils.fromHalfFloat(data[idle * bones * 12 + i]);
        out[row * bones * 12 + i] = THREE.DataUtils.toHalfFloat(stood + (m.elements[c * 4 + r] - stood) * own);
      }
  };
  for (let k = 0; k < FRAMES; k++) {
    const t = k / (FRAMES - 1);
    const row = clip.start + k;
    /** Where a place at rest goes, pitched `deg` about `joint`, which is now at `to`. */
    const turned = (p: THREE.Vector3, joint: THREE.Vector3, to: THREE.Vector3, deg: number) => p.clone().sub(joint).applyAxisAngle(new THREE.Vector3(1, 0, 0), deg * DEG).add(to);
    const set = (list: number[], joint: THREE.Vector3, to: THREE.Vector3, deg: number) => {
      m.makeRotationX(deg * DEG).setPosition(turned(new THREE.Vector3(), joint, to, deg));
      for (const b of list) write(row, b);
    };
    /** The pitch that brings the line from `a` to `b` to `aim` (degrees from straight down, forward), by `share`. */
    const toward = (a: THREE.Vector3, b: THREE.Vector3, aim: number, share: number) => {
      const own = Math.atan2(b.z - a.z, a.y - b.y) / DEG;
      return (own - aim) * share;
    };
    const kneel = ease(0, 0.5, t);
    const bow = ease(0.45, 1, t);
    // From straight down: the thigh to the front, the shin flat behind.
    const legs = [
      { hip: lHip, knee: lKnee, ankle: lAnkle, b: 18 },
      { hip: rHip, knee: rKnee, ankle: rAnkle, b: 23 },
    ].map((l) => {
      const thigh = toward(l.hip, l.knee, 8, kneel) + (toward(l.hip, l.knee, 66, 1) - toward(l.hip, l.knee, 8, 1)) * bow;
      const shin = toward(l.knee, l.ankle, -88, kneel);
      return { ...l, thigh, shin, foot: shin * 1.75 };
    });
    const trunk = at(t, 6, 76);
    // The hips where the knees, or the feet until they are down, rest on the ground.
    const drop = legs.map((l) => {
      const hip = turned(l.hip, hips, new THREE.Vector3(), trunk * 0.5);
      const knee = turned(l.knee, l.hip, hip, l.thigh);
      const ankle = turned(l.ankle, l.knee, knee, l.shin);
      const toes = turned(new THREE.Vector3(l.ankle.x, 0.01, l.ankle.z + 0.15), l.ankle, ankle, l.foot);
      return { y: Math.max(0.075 - knee.y, 0.055 - ankle.y, 0.01 - toes.y), z: l.ankle.z - ankle.z };
    });
    const root = new THREE.Vector3(hips.x, Math.max(drop[0].y, drop[1].y), (drop[0].z + drop[1].z) / 2);
    set([0], hips, root, trunk * 0.5);
    for (const l of legs) {
      const hip = turned(l.hip, hips, root, trunk * 0.5);
      const knee = turned(l.knee, l.hip, hip, l.thigh);
      const ankle = turned(l.ankle, l.knee, knee, l.shin);
      set([l.b], l.hip, hip, l.thigh);
      set([l.b + 1], l.knee, knee, l.shin);
      set([l.b + 2, l.b + 3, l.b + 4], l.ankle, ankle, l.foot);
    }
    // The back bends along its length: three parts, each about its own foot.
    const back = [0, 1 / 3, 2 / 3, 1].map((s) => spine.clone().lerp(neck, s));
    let foot = turned(spine, hips, root, trunk * 0.5);
    const bend = [trunk, at(t, 6, 92), at(t, 6, 104)];
    bend.forEach((deg, i) => {
      set([1 + i], back[i], foot, deg);
      foot = turned(back[i + 1], back[i], foot, deg);
    });
    const chest = bend[2];
    const nape = foot;
    const onChest = (p: THREE.Vector3) => turned(p, neck, nape, chest);
    const nod = at(t, 12, 122);
    set([4], neck, nape, (chest + nod) / 2);
    set([5, 6, 7], head, turned(head, neck, nape, (chest + nod) / 2), nod);
    for (const [b, arm, elbow, hand] of [[8, lArm, lElbow, lHand], [13, rArm, rElbow, rHand]] as const) {
      set([b], neck, nape, chest);
      const shoulder = onChest(arm);
      const up = toward(arm, elbow, 25, kneel) + (toward(arm, elbow, 62, 1) - toward(arm, elbow, 25, 1)) * bow;
      const bent = turned(elbow, arm, shoulder, up);
      // The hands on the ground, however high this one's elbows are.
      const long = elbow.distanceTo(hand);
      const reach = Math.acos(Math.max(-1, Math.min(1, (bent.y - 0.05) / long))) / DEG;
      const fore = toward(elbow, hand, 45, kneel) + (toward(elbow, hand, reach, 1) - toward(elbow, hand, 45, 1)) * bow;
      set([b + 1], arm, shoulder, up);
      set([b + 2, b + 3], elbow, bent, fore);
      if (!(b === 8 && STAFFS[model])) set([b + 4], elbow, bent, fore);
    }
    const s = STAFFS[model];
    if (s) {
      // Let go, it is on the ground in front before their knees are.
      const low = P(s.foot);
      const lean = (4 + 85 * ease(0.1, 0.4, t)) * DEG;
      const q = new THREE.Quaternion().setFromUnitVectors(P(s.top).sub(low).normalize(), new THREE.Vector3(0, Math.cos(lean), Math.sin(lean)));
      m.makeRotationFromQuaternion(q).setPosition(new THREE.Vector3(s.fist[0] + 0.03, 0.025, s.fist[2]).sub(low.applyQuaternion(q)));
      write(row, STAFF);
    }
  }
  return out;
}
