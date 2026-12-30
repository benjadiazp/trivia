// The bare legs of four people, given to their own bones.
//
// Blender's automatic weights failed on them: they are one piece, hidden
// under the clothes up to the hips, and most of it followed one shin.
// Whenever the fisherman bent a knee, his thighs came out through the tunic
// like a brown bag and his right foot went with the left one.
//
// So that piece is bound again as each level loads (webgpu/modelAssets.ts,
// viewer.ts), by where its points are along the bones of their own side.
// The clothes round it were bound well and are left alone.
//
// What of it the clothes hide is left out: clothes and skin bend a little
// differently, and thighs showed through the tunic of whoever sat.
import * as THREE from "three";
import { boneKey, type Skeleton } from "./mixamo";

/** The people whose legs need it (scripts/test-map/legs.test.mjs finds others), and how high their skin is kept: a hand over the hem (metres). */
export const BARE: Record<string, number> = { "israelite-fisherman": 0.62, elias: 0.62, centurion: 0.68, josue: 0.6 };
/** What reaches this low is legs or footwear (the coarsest level cuts them in pieces); clothes end higher, a cape at 0.25 (metres). */
const GROUND = 0.2;
/** Points this near are one point, split only by the texture's seams (metres). */
const WELD = 0.0005;

const smooth = (a: number, b: number, v: number) => THREE.MathUtils.smoothstep(v, a, b);

/** Where each bone is at rest. */
function joints({ parents, rest, base }: Skeleton) {
  const world: THREE.Matrix4[] = [];
  const at = (i: number): THREE.Matrix4 => {
    if (world[i]) return world[i];
    const [x, y, z, qx, qy, qz, qw, sx, sy, sz] = rest[i];
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(qx, qy, qz, qw), new THREE.Vector3(sx, sy, sz));
    return (world[i] = m.premultiply(parents[i] >= 0 ? at(parents[i]) : new THREE.Matrix4().fromArray(base ?? new THREE.Matrix4().elements)));
  };
  return parents.map((_, i) => new THREE.Vector3().setFromMatrixPosition(at(i)));
}

/** The points of the pieces that reach the ground. */
export function grounded(points: THREE.Vector3[], tris: THREE.BufferAttribute) {
  const lead = points.map((_, i) => i);
  const find = (i: number) => {
    while (lead[i] !== i) i = lead[i] = lead[lead[i]];
    return i;
  };
  const same = new Map<string, number>();
  points.forEach((p, i) => {
    const key = `${Math.round(p.x / WELD)},${Math.round(p.y / WELD)},${Math.round(p.z / WELD)}`;
    const other = same.get(key);
    if (other === undefined) same.set(key, i);
    else lead[i] = find(other);
  });
  for (let t = 0; t < tris.count; t += 3) {
    lead[find(tris.getX(t))] = find(tris.getX(t + 1));
    lead[find(tris.getX(t + 1))] = find(tris.getX(t + 2));
  }
  const low = new Set<number>();
  points.forEach((p, i) => p.y < GROUND && low.add(find(i)));
  return points.flatMap((_, i) => (low.has(find(i)) ? [i] : []));
}

/** Binds the legs of one of these people to the bones of their own side. */
export function boneLegs(model: string, geometry: THREE.BufferGeometry, local: THREE.Matrix4, rig: Skeleton | undefined) {
  const index = geometry.getAttribute("skinIndex");
  const weight = geometry.getAttribute("skinWeight");
  if (!(model in BARE) || !rig || !index || !weight || !geometry.index) return;
  const pos = geometry.getAttribute("position") as THREE.BufferAttribute;
  const points = Array.from({ length: pos.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(local));
  const at = joints(rig);
  const bone = (name: string) => rig.names.findIndex((n) => boneKey(n) === name);
  const hips = bone("Hips");
  const sides = ["Left", "Right"].map((side) => ["UpLeg", "Leg", "Foot"].map((part) => bone(side + part)));
  const middle = (at[sides[0][0]].x + at[sides[1][0]].x) / 2;
  const legs = new Set(grounded(points, geometry.index));
  for (const i of legs) {
    const { x, y } = points[i];
    const [thigh, shin, foot] = sides[x > middle ? 0 : 1];
    const all: [number, number][] = [];
    if (y > at[shin].y + 0.1) {
      // The two thighs meet in the middle, and end in the hips.
      const up = smooth(at[thigh].y - 0.04, at[thigh].y + 0.08, y);
      const left = smooth(middle - 0.04, middle + 0.04, x);
      all.push([hips, up], [sides[0][0], (1 - up) * left], [sides[1][0], (1 - up) * (1 - left)]);
    } else {
      const above = smooth(at[shin].y - 0.06, at[shin].y + 0.06, y);
      const below = 1 - smooth(at[foot].y - 0.03, at[foot].y + 0.03, y);
      all.push([thigh, above], [foot, below], [shin, 1 - above - below]);
    }
    const [a, b, c] = all;
    index.setXYZW(i, a[0], b[0], c[0], 0);
    weight.setXYZW(i, a[1], b[1], c[1], 0);
  }
  index.needsUpdate = weight.needsUpdate = true;
  // Left out too: the laces that join the centurion's sandals to each other.
  const tris = geometry.index;
  const kept: number[] = [];
  for (let t = 0; t < tris.count; t += 3) {
    const three = [tris.getX(t), tris.getX(t + 1), tris.getX(t + 2)];
    if (legs.has(three[0])) {
      if (three.every((i) => points[i].y > BARE[model])) continue;
      const xs = three.map((i) => points[i].x - middle);
      if (three.every((i) => points[i].y < GROUND) && Math.min(...xs) < 0 && Math.max(...xs) > 0) continue;
    }
    kept.push(...three);
  }
  geometry.setIndex(kept);
}
