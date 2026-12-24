// The far and middle ways of drawing Israel's camp (camp.ts): one instanced
// mesh of tents, or of runs of tents, per block, and the fires before the
// tents glowing at night.
import * as THREE from "three";
import { METER } from "./units";
import type { Layout } from "./campLayout";
import { TONES } from "./campShapes";

export type CampBlock = {
  key: string;
  tents: Int32Array;
  e0: number;
  s0: number;
  size: number;
  tier: number;
  /** From the eye to its nearest point (metres), as last measured. */
  d?: number;
  mini?: THREE.InstancedMesh;
  rows?: THREE.InstancedMesh;
  mid?: THREE.InstancedMesh;
  glow?: THREE.Points | THREE.Mesh;
  epoch: number;
  /** The ground it was set on (the terrain's level of detail drawn there then). */
  ground?: (x: number, z: number) => number;
  drawnKey?: object | null;
  /** Instance index of each of its tents in its mesh. */
  index?: Map<number, number>;
};

/** The blocks of a square of 3 km, drawn as one from afar. */
export type CampGroup = {
  blocks: CampBlock[];
  mesh?: THREE.InstancedMesh;
  /** The blocks' own runs it was put together from: another one, and it is made again. */
  from?: (THREE.InstancedMesh | undefined)[];
};

/** A tent's (or a run's) instance matrix, turned by `yaw`, scaled, rising along its length by `rise`. */
export const campMatrix = (out: Float32Array, o16: number, x: number, y: number, z: number, yaw: number, sx: number, sy: number, sz: number, rise = 0) => {
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    out[o16] = c * sx;
    // A rise along its length: a long ridge follows the slope of the ground.
    out[o16 + 1] = rise;
    out[o16 + 2] = -s * sx;
    out[o16 + 3] = 0;
    out[o16 + 4] = 0;
    out[o16 + 5] = sy;
    out[o16 + 6] = 0;
    out[o16 + 7] = 0;
    out[o16 + 8] = s * sz;
    out[o16 + 9] = 0;
    out[o16 + 10] = c * sz;
    out[o16 + 11] = 0;
    out[o16 + 12] = x;
    out[o16 + 13] = y;
    out[o16 + 14] = z;
    out[o16 + 15] = 1;
  };

export type BlockMeshesContext = {
  /** The stay laid out now. */
  layout: () => Layout;
  /** World x, z of a point east and south of the camp's centre (metres). */
  world: (e: number, s: number) => [number, number];
  /** The ground a block stands on, as the terrain is drawn there now (sets `b.ground`). */
  groundFor: (b: CampBlock) => (x: number, z: number) => number;
  groundAt: (x: number, z: number) => number;
  /** The tents drawn as Meshy tents now (hidden in the blocks' meshes). */
  nearSet: () => Set<number>;
  material: THREE.Material;
  rows: THREE.BufferGeometry;
  glowMaterial: THREE.PointsMaterial;
  pointsOf: (g: THREE.BufferGeometry, m: THREE.PointsMaterial) => THREE.Points | THREE.Mesh;
};

export function createBlockMeshes(ctx: BlockMeshesContext) {
  const { world, groundFor, material, glowMaterial, pointsOf } = ctx;
  const matrix = campMatrix;
  const tentMesh = (b: CampBlock, geometry: THREE.BufferGeometry) => {
    const l = ctx.layout();
    const n = b.tents.length;
    const mesh = new THREE.InstancedMesh(geometry, material, n);
    const arr = mesh.instanceMatrix.array as Float32Array;
    const colors = new Float32Array(n * 3);
    const [bx, bz] = world(b.e0, b.s0);
    const ground = groundFor(b);
    const index = new Map<number, number>();
    b.tents.forEach((t, k) => {
      const [x, z] = world(l.e[t], l.s[t]);
      const sc = METER * l.size[t];
      const hidden = ctx.nearSet().has(t);
      matrix(arr, k * 16, x - bx, ground(x, z), z - bz, l.yaw[t], hidden ? 0 : sc, hidden ? 0 : sc, hidden ? 0 : sc);
      const c = TONES[l.tone[t]];
      colors.set([c.r, c.g, c.b], k * 3);
      index.set(t, k);
    });
    mesh.instanceColor = new THREE.InstancedBufferAttribute(colors, 3);
    mesh.position.set(bx, 0, bz);
    mesh.computeBoundingSphere();
    b.index = index;
    return mesh;
  };
  const rowsMesh = (b: CampBlock) => {
    const l = ctx.layout();
    // Runs of neighbours along a row: in the east and west the rows run
    // north-south, in the north and south east-west.
    const along = (t: number) => Math.abs(Math.sin(l.yaw[t])) > 0.7;
    const sorted = [...b.tents].sort((p, q) => {
      const ap = along(p) ? 1 : 0;
      const aq = along(q) ? 1 : 0;
      if (ap !== aq) return ap - aq;
      const rp = ap ? l.si[p] : l.sj[p];
      const rq = aq ? l.si[q] : l.sj[q];
      if (rp !== rq) return rp - rq;
      return (ap ? l.sj[p] - l.sj[q] : l.si[p] - l.si[q]);
    });
    const runs: number[][] = [];
    for (const t of sorted) {
      const run = runs[runs.length - 1];
      const last = run?.[run.length - 1];
      const a = along(t);
      if (
        run &&
        run.length < 5 &&
        along(last) === a &&
        (a ? l.si[last] === l.si[t] && l.sj[t] - l.sj[last] === 1 : l.sj[last] === l.sj[t] && l.si[t] - l.si[last] === 1)
      )
        run.push(t);
      else runs.push([t]);
    }
    const mesh = new THREE.InstancedMesh(ctx.rows, material, runs.length);
    const arr = mesh.instanceMatrix.array as Float32Array;
    const colors = new Float32Array(runs.length * 3);
    const [bx, bz] = world(b.e0, b.s0);
    const ground = groundFor(b);
    runs.forEach((run, k) => {
      const a = run[0];
      const z1 = run[run.length - 1];
      const [x0, zz0] = world(l.e[a], l.s[a]);
      const [x1, zz1] = world(l.e[z1], l.s[z1]);
      const len = Math.hypot(x1 - x0, zz1 - zz0) / METER + 10;
      const yaw = run.length > 1 ? Math.atan2(-(zz1 - zz0), x1 - x0) : l.yaw[a] + Math.PI / 2;
      const mx = (x0 + x1) / 2;
      const mz = (zz0 + zz1) / 2;
      // Laid along the ground from its first tent to its last.
      const y0 = ground(x0, zz0);
      const y1 = ground(x1, zz1);
      const rise = run.length > 1 ? ((y1 - y0) * len) / (len - 10) : 0;
      // Lifted a little: the block's ground is the chunk drawn at its middle,
      // and where a coarser one is drawn toward its edges the rows sank out
      // of sight (Sinaí's camp from 3 km). Seen only from 900 m on, where
      // a metre and a half is under a pixel.
      matrix(arr, k * 16, mx - bx, Math.max((y0 + y1) / 2, ground(mx, mz) - 0.5 * METER) + 1.5 * METER, mz - bz, yaw, len * METER, METER, METER, rise);
      const c = TONES[l.tone[a] % 6];
      colors.set([c.r, c.g, c.b], k * 3);
    });
    mesh.instanceColor = new THREE.InstancedBufferAttribute(colors, 3);
    mesh.position.set(bx, 0, bz);
    mesh.computeBoundingSphere();
    return mesh;
  };
  /** The runs of a group's blocks (all built) in one mesh: one draw for up to nine. */
  const groupMesh = (g: CampGroup, geometry: THREE.BufferGeometry) => {
    const parts = g.blocks.map((b) => b.rows!);
    const mesh = new THREE.InstancedMesh(geometry, material, parts.reduce((n, m) => n + m.instanceMatrix.count, 0));
    const arr = mesh.instanceMatrix.array as Float32Array;
    const colors = new Float32Array(mesh.count * 3);
    mesh.position.copy(parts[0].position);
    const sphere = new THREE.Sphere().makeEmpty();
    const own = new THREE.Sphere();
    let at = 0;
    for (const m of parts) {
      arr.set(m.instanceMatrix.array, at * 16);
      colors.set(m.instanceColor!.array, at * 3);
      const dx = m.position.x - mesh.position.x;
      const dz = m.position.z - mesh.position.z;
      const end = at + m.instanceMatrix.count;
      for (; at < end; at++) {
        arr[at * 16 + 12] += dx;
        arr[at * 16 + 14] += dz;
      }
      own.copy(m.boundingSphere!);
      own.center.x += dx;
      own.center.z += dz;
      sphere.union(own);
    }
    mesh.instanceColor = new THREE.InstancedBufferAttribute(colors, 3);
    mesh.boundingSphere = sphere;
    g.from = parts;
    return mesh;
  };
  /** The fires before every third tent, glowing at night. */
  const glowPoints = (b: CampBlock) => {
    const l = ctx.layout();
    const pts: number[] = [];
    const [bx, bz] = world(b.e0, b.s0);
    for (const t of b.tents) {
      if (t % 3) continue;
      const fe = l.e[t] + Math.sin(l.yaw[t]) * 5;
      const fs = l.s[t] + Math.cos(l.yaw[t]) * 5;
      const [x, z] = world(fe, fs);
      pts.push(x - bx, (b.ground ?? ctx.groundAt)(x, z) + 0.6 * METER, z - bz);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    g.computeBoundingSphere();
    const p = pointsOf(g, glowMaterial);
    p.position.set(bx, 0, bz);
    return p;
  };
  /**
   * Strikes a block's tents, `k` 0 (all standing) to 1 (none), from its last
   * to its first: they are simply no longer drawn, but with `fold` (near
   * enough to see one) each sinks to the ground first, its cloth drawn in
   * from the sides (only lowered, it left a dark sliver on the ground). Only the tents coming
   * down are written, and any k can follow any other (a seek).
   */
  const strike = (b: CampBlock, mesh: THREE.InstancedMesh, k: number, fold: boolean) => {
    // Nothing moved since it was last drawn (a held frame): no upload.
    if (mesh.userData.struck === k) {
      if (!mesh.count) mesh.visible = false;
      return;
    }
    mesh.userData.struck = k;
    const total = mesh.instanceMatrix.count;
    const wave = fold ? Math.max(4, total * 0.15) : 0;
    // Those before `head` stand; from there on they are lower and lower.
    const head = (total + wave) * (1 - k) - wave;
    const count = Math.min(total, Math.max(0, Math.ceil(head + wave)));
    if (fold) {
      const l = ctx.layout();
      const arr = mesh.instanceMatrix.array as Float32Array;
      const from = Math.max(0, Math.floor(head));
      const folded = (mesh.userData.folded as number | undefined) ?? total;
      for (let i = Math.min(from, folded); i < count; i++) {
        const t = b.tents[i];
        const down = Math.min(1, Math.max(0, (i - head) / wave));
        const hidden = ctx.nearSet().has(t);
        arr[i * 16 + 5] = hidden ? 0 : METER * l.size[t] * (1 - down * down);
        const width = hidden ? 0 : METER * l.size[t] * (1 - Math.min(1, Math.max(0, (down - 0.35) / 0.6)) ** 1.5);
        const c = Math.cos(l.yaw[t]);
        const s = Math.sin(l.yaw[t]);
        arr[i * 16] = c * width;
        arr[i * 16 + 2] = -s * width;
        arr[i * 16 + 8] = s * width;
        arr[i * 16 + 10] = c * width;
      }
      if (from < total || folded < total) mesh.instanceMatrix.needsUpdate = true;
      mesh.userData.folded = from;
    }
    mesh.count = count;
    if (!count) mesh.visible = false;
  };
  return { tentMesh, rowsMesh, groupMesh, glowPoints, strike };
}
