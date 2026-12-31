// A donkey that walks, with someone on its back: the entry into Jerusalén
// and the flight to Egipto (riders.ts).
//
// The map's donkey (models.json) has no bones: it stands, and slid along
// wherever a scene took it. Its body is one piece in the file and its packs
// others beside it, so here its own mesh is taken apart when it loads: the
// packs are left out, the legs swing from the shoulder and the hip with the
// ground covered, and cloaks are laid on its back as its back is shaped
// (Mateo 21:7).
import * as THREE from "three";
import { clamp01, painted, smooth } from "./actKit";
import type { StoryContext } from "./story";
import { METER } from "./units";

/** How the donkey lies in its file: its body this far off the z axis (radians). */
const TURN = 38.76 * (Math.PI / 180);
/** Where its legs swing from (metres up) and the knee. */
const HIP = 0.62;
const KNEE = 0.3;
/** Metres it covers with one step of each foot. */
const STRIDE = 1.15;
/** The four feet one after another: near hind, near fore, off hind, off fore (a donkey's walk). */
const BEAT = { hind: [0, 0.5], fore: [0.25, 0.75] } as const;

/** Its body alone: of the pieces welded by position, the one with most points. */
function largest(at: Float32Array, index: ArrayLike<number>) {
  const n = at.length / 3;
  const parent = new Int32Array(n).map((_, i) => i);
  const root = (i: number) => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  const here = new Map<string, number>();
  for (let i = 0; i < n; i++) {
    const key = [0, 1, 2].map((k) => Math.round(at[i * 3 + k] * 1000)).join();
    const same = here.get(key);
    if (same === undefined) here.set(key, i);
    else parent[root(i)] = root(same);
  }
  for (let i = 0; i < index.length; i += 3) for (const k of [1, 2]) parent[root(index[i + k])] = root(index[i]);
  const size = new Map<number, number>();
  for (let i = 0; i < n; i++) size.set(root(i), (size.get(root(i)) ?? 0) + 1);
  const most = [...size].sort((a, b) => b[1] - a[1])[0][0];
  return (i: number) => root(i) === most;
}

export type Donkey = {
  group: THREE.Group;
  /** Metres from its feet to where one sits. */
  seat: number;
  /** Sets it down on the ground at a world x, z, having walked `metres`; gives where one sits (world). */
  put: (x: number, z: number, yaw: number, metres: number) => THREE.Vector3;
  dispose: () => void;
};

/** `size`: 1 as in its file (1.55 m to the tips of the ears). `cloaks`: their colours, the lowest first. */
export function createDonkey(ctx: StoryContext, { size, cloaks }: { size: number; cloaks: string[] }): Donkey {
  const group = new THREE.Group();
  group.rotation.order = "YXZ";
  group.scale.setScalar(METER * size);
  const made: { dispose: () => void }[] = [];
  const ground = (x: number, z: number) => ctx.standAt?.(x, z) ?? ctx.groundAt(x, z);
  const seatAt = new THREE.Vector3();
  const legs: { position: THREE.BufferAttribute; rest: Float32Array; moved: number[] }[] = [];
  let step = NaN;

  const swing = (metres: number) => {
    const phase = metres / (STRIDE * size);
    if (Math.abs(phase - step) < 1e-4) return;
    step = phase;
    for (const { position, rest, moved } of legs) {
      for (const i of moved) {
        const [x, y, z] = [rest[i * 3], rest[i * 3 + 1], rest[i * 3 + 2]];
        const fore = z > -0.2;
        const p = (phase + BEAT[fore ? "fore" : "hind"][x > 0 ? 0 : 1]) * Math.PI * 2;
        const [a, b] = [Math.sin(p) * 0.3, Math.max(0, Math.cos(p)) * (fore ? 0.55 : -0.45)];
        // (Soft at the top, so that the shoulder and the haunch go with it.)
        const k = 1 - smooth(HIP - 0.22, HIP, y);
        const low = 1 - smooth(KNEE - 0.07, KNEE + 0.07, y);
        const from = fore ? 0.14 : -0.66;
        // The shin about the knee, then all of it about the shoulder or the hip.
        let [dy, dz] = [y - KNEE, z - from];
        [dy, dz] = [dy * Math.cos(b * low) + dz * Math.sin(b * low), dz * Math.cos(b * low) - dy * Math.sin(b * low)];
        dy += KNEE - HIP;
        position.setXYZ(i, x, HIP + dy * Math.cos(a * k) + dz * Math.sin(a * k), from + dz * Math.cos(a * k) - dy * Math.sin(a * k));
      }
      position.needsUpdate = true;
    }
  };

  const build = (parts: { geometry: THREE.BufferGeometry; material: THREE.Material; local: THREE.Matrix4 }[]) => {
    const v = new THREE.Vector3();
    const upright = new THREE.Matrix4().makeRotationY(-TURN);
    const skinOf: number[][] = [];
    for (const part of parts) {
      const local = upright.clone().multiply(part.local);
      const turn = new THREE.Matrix3().getNormalMatrix(local);
      const [from, fromN] = [part.geometry.getAttribute("position"), part.geometry.getAttribute("normal")];
      const at = new Float32Array(from.count * 3);
      const facing = new Float32Array(from.count * 3);
      for (let i = 0; i < from.count; i++) {
        v.fromBufferAttribute(from, i).applyMatrix4(local).toArray(at, i * 3);
        v.fromBufferAttribute(fromN, i).applyMatrix3(turn).normalize().toArray(facing, i * 3);
      }
      const index = part.geometry.index?.array ?? Array.from({ length: from.count }, (_, i) => i);
      const body = largest(at, index);
      const kept: number[] = [];
      for (let i = 0; i < index.length; i += 3) if (body(index[i])) kept.push(index[i], index[i + 1], index[i + 2]);
      const g = new THREE.BufferGeometry();
      for (const [name, attribute] of Object.entries(part.geometry.attributes)) if (name !== "position" && name !== "normal") g.setAttribute(name, attribute);
      const position = new THREE.BufferAttribute(at.slice(), 3);
      g.setAttribute("position", position);
      g.setAttribute("normal", new THREE.BufferAttribute(facing, 3));
      g.setIndex(kept);
      const moved: number[] = [];
      for (let i = 0; i < from.count; i++) {
        if (!body(i)) continue;
        if (at[i * 3 + 1] < HIP) moved.push(i);
        if (at[i * 3 + 1] > 0.5) skinOf.push([at[i * 3], at[i * 3 + 1], at[i * 3 + 2]]);
      }
      legs.push({ position, rest: at, moved });
      const skin = part.material.clone();
      made.push(g, skin);
      const mesh = new THREE.Mesh(g, skin);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      group.add(mesh);
    }
    // The cloaks: how far its flanks reach at each angle round its back, and a little over it.
    const [ALONG, ROUND] = [18, 24];
    const cloth = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    made.push(cloth);
    cloaks.forEach((hex, n) => {
      const [z0, z1] = [[-0.62, 0.12], [-0.5, 0.02]][n % 2];
      const hang = [1.95, 1.6][n % 2];
      const p: number[] = [];
      const [cx, cy] = [0.02, 0.86];
      const reach = Array.from({ length: ALONG + 1 }, (_, i) =>
        Array.from({ length: ROUND + 1 }, (_, j) => {
          const z = z0 + ((z1 - z0) * i) / ALONG;
          const a = ((j / ROUND) * 2 - 1) * hang;
          let far = 0.2;
          for (const [x, y, zz] of skinOf) if (Math.abs(zz - z) < 0.06 && Math.abs(Math.atan2(x - cx, y - cy) - a) < 0.14) far = Math.max(far, Math.hypot(x - cx, y - cy));
          return far;
        }),
      );
      for (let i = 0; i <= ALONG; i++)
        for (let j = 0; j <= ROUND; j++) {
          let sum = 0;
          let of = 0;
          for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (reach[i + a]?.[j + b] !== undefined) (sum += reach[i + a][j + b]), of++;
          const side = (j / ROUND) * 2 - 1;
          const a = side * hang + 0.05 * Math.sin(i * 0.9 + n * 2) * Math.abs(side);
          const fold = 0.012 * Math.sin(i * 1.7 + n) * Math.abs(side) + 0.006 * Math.sin(i * 0.8 + j * 1.1);
          const r = Math.max(sum / of, reach[i][j]) + 0.018 + 0.014 * n + fold;
          p.push(cx + Math.sin(a) * r, cy + Math.cos(a) * r, z0 + ((z1 - z0) * i) / ALONG + 0.02 * Math.sin(j * 0.8 + n));
        }
      const index: number[] = [];
      const w = ROUND + 1;
      for (let i = 0; i < ALONG; i++) for (let j = 0; j < ROUND; j++) index.push(i * w + j, (i + 1) * w + j, i * w + j + 1, i * w + j + 1, (i + 1) * w + j, (i + 1) * w + j + 1);
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
      g.setIndex(index);
      g.computeVertexNormals();
      const flat = painted(g, hex, n);
      made.push(flat);
      const mesh = new THREE.Mesh(flat, cloth);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      group.add(mesh);
    });
    step = NaN;
    ctx.requestRender();
  };
  let asked = false;
  const seat = 1.13 * size;
  return {
    group,
    seat,
    put(x, z, yaw, metres) {
      if (!asked) {
        asked = true;
        void ctx.modelParts?.("donkey", 0).then(build, () => {});
      }
      const [s, c] = [Math.sin(yaw) * METER, Math.cos(yaw) * METER];
      // On the slope: between its fore feet and its hind ones.
      const [ahead, behind] = [ground(x + s * 0.2, z + c * 0.2), ground(x - s * 0.7, z - c * 0.7)];
      const bob = 0.012 * Math.sin((metres / (STRIDE * size)) * Math.PI * 4) * clamp01(metres);
      group.position.set(x, ground(x, z) + bob * METER, z);
      group.rotation.set(-Math.atan((ahead - behind) / (0.9 * METER)), yaw, 0);
      swing(metres);
      return seatAt.set(0.02, 1.13, -0.22).applyEuler(group.rotation).multiplyScalar(METER * size).add(group.position);
    },
    dispose() {
      for (const o of made) o.dispose();
    },
  };
}
