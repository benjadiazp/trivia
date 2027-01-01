// The staff in the hand of those whose model has one: the generic man, the
// shepherd and the elder. Meshy bound it to the forearm, and the walk swings
// that arm: the staff went out level behind them at every step.
//
// So when their clips load (animation.ts), that arm is held as it hangs when
// they stand, swinging a little from the shoulder, and the staff gets a bone
// of its own, one of the rig's that leads nothing (the hand's end): it is
// planted as the other foot comes down, stays where it stands while the body
// goes by it, and is lifted forward again. It passes through the hand at
// every moment. Their levels' staff vertices are given to that bone as they load
// (webgpu/models.ts, viewer.ts). Nothing is worked out per copy or per frame.
import * as THREE from "three";
import type { AnimData } from "./animation";

type Point = [number, number, number];
/**
 * Where the staff is on each model as made (metres): its foot, its top and
 * the middle of the fist round it; how far from that line it still is the
 * staff, and how far where it bends (only what a face joins to it); and above which height all of it is (a crook).
 */
export const STAFFS: Record<string, { foot: Point; top: Point; fist: Point; radius: number; bends: number; crook?: number }> = {
  "israelite-man": { foot: [0.257, 0.005, 0.205], top: [0.298, 1.125, 0.262], fist: [0.29, 0.955, 0.27], radius: 0.045, bends: 0.055 },
  "israelite-shepherd": { foot: [0.235, 0.0, 0.05], top: [0.32, 1.2, 0.185], fist: [0.3, 1.05, 0.19], radius: 0.05, bends: 0.06, crook: 1.13 },
  "israelite-elder": { foot: [0.99, 0.7, 0.37], top: [0.06, 1.24, -0.06], fist: [0.16, 1.05, -0.025], radius: 0.045, bends: 0.2 },
};
// Meshy's rig (scripts/models/meshy-legs.mjs): the chest, the left arm from the shoulder down, and the hand's end.
const CHEST = 3;
const ARM = [8, 9, 10, 11];
export const STAFF = 12;
const OTHER_FOOT = 25;

/** How far a model's body stands from its own middle, x and z (the elder's staff counts in his box): taken off its bones as they load. */
export const OFF_MIDDLE: Record<string, [number, number]> = { "israelite-elder": [-0.413, -0.124] };

/**
 * Pablo's staff is bound to his left forearm (a Mixamo person: mixamo.ts). In
 * the clips that need both hands it stood out of an embrace, went through
 * those he knelt with and crossed his work: there he has put it down. It gets
 * the bone of that hand, which hardly leads anything on his model (the fist
 * goes with the forearm).
 */
const HIS = { model: "pablo", bone: 9, forearm: 8 };
const EMPTY_HANDED = new Set(["bound", "kneel-hug", "sew", "embrace", "lead-walk", "led-left", "led-right", "sit-ground", "tell-ground", "weep", "rise", "kneel", "pray", "face-to-knees"]);
function boneHis(geometry: THREE.BufferGeometry, local: THREE.Matrix4) {
  const [index, weight, pos] = ["skinIndex", "skinWeight", "position"].map((n) => geometry.getAttribute(n) as THREE.BufferAttribute);
  const tris = geometry.index;
  if (!index || !weight || !tris) return;
  // Its own pieces: whatever is joined, by a face or by lying at the same point.
  const part = Array.from({ length: pos.count }, (_, i) => i);
  const find = (i: number): number => (part[i] === i ? i : (part[i] = find(part[i])));
  const v = new THREE.Vector3();
  const first = new Map<string, number>();
  const at = part.map((i) => {
    const p = v.fromBufferAttribute(pos, i).applyMatrix4(local).clone();
    const key = p.toArray().map((x) => x.toFixed(4)).join();
    const same = first.get(key);
    if (same === undefined) first.set(key, i);
    else part[i] = same;
    return p;
  });
  for (let t = 0; t < tris.count; t += 3) for (const k of [1, 2]) part[find(tris.getX(t + k))] = find(tris.getX(t));
  // The staff's are all in the line of it, and go below or above the hand.
  const pieces = new Map<number, THREE.Box3>();
  at.forEach((p, i) => pieces.set(find(i), (pieces.get(find(i)) ?? new THREE.Box3()).expandByPoint(p)));
  const staff = new Set([...pieces].filter(([, b]) => b.min.x > 0.25 && b.max.x < 0.38 && b.min.z > 0.1 && b.max.z < 0.2 && (b.min.y < 0.9 || b.max.y > 1.3)).map(([i]) => i));
  for (let i = 0; i < pos.count; i++) {
    for (let c = 0; c < 4; c++) if (index.getComponent(i, c) === HIS.bone) index.setComponent(i, c, HIS.forearm);
    if (!staff.has(find(i))) continue;
    index.setXYZW(i, HIS.bone, 0, 0, 0);
    weight.setXYZW(i, 1, 0, 0, 0);
  }
  index.needsUpdate = weight.needsUpdate = true;
}
/** His staff in his baked clips: with his forearm, or in one point (nothing is drawn of it) where he has put it down. */
export function stowStaff(model: string, data: Uint16Array, bones: number, clips: Record<string, { start: number; frames: number }>) {
  if (model !== HIS.model) return;
  for (const [name, { start, frames }] of Object.entries(clips))
    for (let row = start; row < start + frames; row++) {
      const to = (row * bones + HIS.bone) * 12;
      const from = (row * bones + HIS.forearm) * 12;
      if (EMPTY_HANDED.has(name)) data.fill(0, to, to + 12);
      else data.copyWithin(to, from, from + 12);
    }
}

/** Gives the staff's vertices of one of these models to its own bone. */
export function boneStaff(model: string, geometry: THREE.BufferGeometry, local: THREE.Matrix4) {
  if (model === HIS.model) return boneHis(geometry, local);
  const s = STAFFS[model];
  const index = geometry.getAttribute("skinIndex");
  const weight = geometry.getAttribute("skinWeight");
  if (!s || !index || !weight) return;
  const line = new THREE.Line3(new THREE.Vector3(...s.foot), new THREE.Vector3(...s.top));
  const pos = geometry.getAttribute("position");
  const v = new THREE.Vector3();
  const on = new THREE.Vector3();
  const mine = new Uint8Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    let lead = 0;
    for (let c = 1; c < 4; c++) if (weight.getComponent(i, c) > weight.getComponent(i, lead)) lead = c;
    if (index.getComponent(i, lead) !== ARM[2]) continue;
    v.fromBufferAttribute(pos as THREE.BufferAttribute, i).applyMatrix4(local);
    if (!(s.crook && v.y > s.crook && v.z > s.fist[2] - 0.1) && line.closestPointToPoint(v, true, on).distanceTo(v) > s.radius) continue;
    mine[i] = 1;
  }
  // It isn't quite straight, and its foot may follow a man's: clear of the hand, what a face joins to it is staff too.
  const tris = geometry.index;
  const fist = new THREE.Vector3(...s.fist);
  if (tris)
    for (let round = 0, more = true; more && round < 12; round++) {
      more = false;
      for (let t = 0; t < tris.count; t += 3) {
        const c = [tris.getX(t), tris.getX(t + 1), tris.getX(t + 2)];
        const n = mine[c[0]] + mine[c[1]] + mine[c[2]];
        if (n === 0 || n === 3 || c.some((i) => v.fromBufferAttribute(pos as THREE.BufferAttribute, i).applyMatrix4(local).distanceTo(fist) < 0.18)) continue;
        for (const i of c) {
          v.fromBufferAttribute(pos as THREE.BufferAttribute, i).applyMatrix4(local);
          if (mine[i] || line.closestPointToPoint(v, true, on).distanceTo(v) > s.bends) continue;
          mine[i] = 1;
          more = true;
        }
      }
    }
  for (let i = 0; i < pos.count; i++)
    if (mine[i]) {
      index.setXYZW(i, STAFF, 0, 0, 0);
      weight.setXYZW(i, 1, 0, 0, 0);
    }
  index.needsUpdate = weight.needsUpdate = true;
}

/** Holds the arm and moves the staff in the model's baked bones (written in place). */
export function holdStaff(model: string, data: Uint16Array, anim: AnimData, shoulder: number[]) {
  const s = STAFFS[model];
  if (!s) return;
  const { bones } = anim;
  const { fromHalfFloat, toHalfFloat } = THREE.DataUtils;
  const read = (row: number, bone: number, m = new THREE.Matrix4()) => {
    const at = (i: number) => fromHalfFloat(data[(row * bones + bone) * 12 + i]);
    return m.set(at(0), at(1), at(2), at(3), at(4), at(5), at(6), at(7), at(8), at(9), at(10), at(11), 0, 0, 0, 1);
  };
  const write = (row: number, bone: number, m: THREE.Matrix4) => {
    for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) data[(row * bones + bone) * 12 + r * 4 + c] = toHalfFloat(m.elements[c * 4 + r]);
  };
  const { walk, idle = walk } = anim.clips;
  // The arm as it is standing, against the chest.
  const chest = read(idle.start, CHEST).invert();
  const held = ARM.map((b) => chest.clone().multiply(read(idle.start, b)));
  const foot = new THREE.Vector3(...s.foot);
  const along = new THREE.Vector3(...s.top).sub(foot).normalize();
  // The step on which the other foot is farthest ahead: the staff comes down with it.
  const ankle = new THREE.Vector3();
  const forward = Array.from({ length: walk.frames }, (_, k) => ankle.set(-shoulder[0], 0.1, 0).applyMatrix4(read(walk.start + k, OTHER_FOOT)).z);
  const first = forward.indexOf(Math.max(...forward));
  // A slow walk's clip holds several strides: how many times that foot passes its middle going forward.
  const middle = (Math.max(...forward) + Math.min(...forward)) / 2;
  const strides = Math.max(1, forward.filter((z, k) => z > middle && forward[(k || walk.frames) - 1] <= middle).length);
  const DOWN = 0.55; // of the stride it stands on the ground
  const reach = ((walk.stride || 1.4) / strides * DOWN) / 2;
  const body = new THREE.Matrix4();
  const m = new THREE.Matrix4();
  const swing = new THREE.Matrix4();
  const at = new THREE.Vector3();
  const fist = new THREE.Vector3();
  const base = new THREE.Vector3();
  const up = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const one = new THREE.Vector3(1, 1, 1);
  const pose = (row: number, dz: number, lift: number) => {
    read(row, CHEST, body);
    // The hand goes a third of the way with the staff's foot, from the shoulder.
    at.set(shoulder[0], shoulder[1], shoulder[2]).applyMatrix4(m.multiplyMatrices(body, held[0]));
    fist.set(...s.fist).applyMatrix4(m.multiplyMatrices(body, held[3]));
    const still = fist.z;
    const arm = Math.max(0.3, at.y - fist.y);
    swing.makeRotationX(-Math.asin(Math.max(-0.5, Math.min(0.5, (dz * 0.35) / arm))));
    const turn = new THREE.Matrix4().makeTranslation(at).multiply(swing).multiply(new THREE.Matrix4().makeTranslation(-at.x, -at.y, -at.z));
    held.forEach((h, i) => {
      m.multiplyMatrices(body, h);
      if (i) m.premultiply(turn);
      write(row, ARM[i], m);
    });
    fist.set(...s.fist).applyMatrix4(m);
    base.set(fist.x + 0.03, lift, still + 0.02 + dz);
    up.subVectors(fist, base).normalize();
    q.setFromUnitVectors(along, up);
    m.compose(at.set(0, 0, 0), q, one);
    m.setPosition(base.sub(at.copy(foot).applyQuaternion(q)));
    write(row, STAFF, m);
  };
  for (let k = 0; k < idle.frames; k++) if (idle !== walk) pose(idle.start + k, 0.04, 0);
  for (let k = 0; k < walk.frames; k++) {
    const p = ((((k - first) * strides) / walk.frames) % 1 + 1) % 1;
    if (p < DOWN) pose(walk.start + k, reach * (1 - (2 * p) / DOWN), 0);
    else {
      const f = (p - DOWN) / (1 - DOWN);
      pose(walk.start + k, reach * (2 * f * f * (3 - 2 * f) - 1), 0.09 * Math.sin(Math.PI * f));
    }
  }
}
