// Split firewood laid crosswise for an altar: wedges of a trunk, bark on
// their round side and pale where the axe went through (Génesis 22:3; 1 Reyes
// 18:33: Elías set the wood in order on the altar).
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

const rnd = (n: number) => (((Math.sin(n * 127.1 + 3.3) * 43758.5453) % 1) + 1) % 1;

/** One log along x: a wedge of a trunk of radius `r`, its split edge up or to a side (`turn`). */
function splitLog(long: number, r: number, turn: number, seed: number) {
  const open = 1.7 + 0.7 * rnd(seed);
  const ARC = 5;
  const RUN = 4;
  // Its section: the heart of the trunk, then round the bark.
  const section = [[0, 0.12 * r], ...Array.from({ length: ARC + 1 }, (_, i) => {
    const a = -Math.PI / 2 - open / 2 + (open * i) / ARC;
    const k = r * (0.94 + 0.12 * rnd(seed * 7 + i));
    return [Math.cos(a) * k, Math.sin(a) * k + 0.5 * r];
  })];
  const n = section.length;
  const [bark, split, end] = [["#5b4632", "#6a523a", "#4e3c2b"][seed % 3], ["#b08d5c", "#a37f50", "#bb9a69"][seed % 3], "#c6a675"].map((h) => new THREE.Color(h));
  const at: number[] = [];
  const paint: number[] = [];
  const bend = (rnd(seed + 40) - 0.5) * 0.12;
  const point = (j: number, i: number) => {
    const u = j / RUN - 0.5;
    const k = 1 + 0.07 * Math.sin(j * 2.3 + i + seed);
    const [z, y] = [section[i % n][0] * k + bend * (0.25 - u * u) * 4 * long * 0.3, section[i % n][1] * k];
    return [u * long * (1 + 0.03 * Math.sin(i * 2 + seed)), y * Math.cos(turn) - z * Math.sin(turn), y * Math.sin(turn) + z * Math.cos(turn)];
  };
  const face = (p: number[][], c: THREE.Color, dim: number) => {
    for (const q of p) at.push(...q);
    for (let i = 0; i < 3; i++) paint.push(c.r * dim, c.g * dim, c.b * dim);
  };
  for (let j = 0; j < RUN; j++)
    for (let i = 0; i < n; i++) {
      const cut = i === 0 || i === n - 1;
      const [a, b, c, d] = [point(j, i), point(j + 1, i), point(j + 1, i + 1), point(j, i + 1)];
      // Fibres torn along the cut, ridges along the bark.
      const dim = 0.82 + 0.3 * rnd(seed + i * 5 + (cut ? j : 0));
      face([a, c, b], cut ? split : bark, dim);
      face([a, d, c], cut ? split : bark, dim * 0.95);
    }
  for (const j of [0, RUN])
    for (let i = 1; i < n - 1; i++) face(j ? [point(j, 0), point(j, i + 1), point(j, i)] : [point(j, 0), point(j, i), point(j, i + 1)], end, 0.85 + 0.15 * rnd(i + seed));
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(paint, 3));
  g.computeVertexNormals();
  return g;
}

/** A pile some 1.8 x 1.2 m and 0.6 m high, its foot at y = 0: four layers, each across the one below, no two logs alike. `offering`: an animal in pieces laid on it (1 Reyes 18:23, 33). */
export function logPile(offering = false) {
  const parts: THREE.BufferGeometry[] = [];
  const STEP = 0.145;
  for (let layer = 0; layer < 4; layer++) {
    const across = layer % 2 === 1;
    const count = [6, 8, 5, 6][layer];
    const [long, wide] = across ? [1.2, 1.62] : [1.75, 1.05];
    for (let i = 0; i < count; i++) {
      const s = layer * 10 + i + 1;
      const g = splitLog(long * (0.84 + 0.28 * rnd(s)), 0.1 + 0.035 * rnd(s + 9), rnd(s + 20) < 0.5 ? (rnd(s + 21) - 0.5) * 0.7 : Math.PI + (rnd(s + 22) - 0.5) * 0.7, s);
      g.rotateY((across ? Math.PI / 2 : 0) + (rnd(s + 30) - 0.5) * 0.3);
      const off = (i / (count - 1) - 0.5) * wide * (1 - layer * 0.07) + (rnd(s + 50) - 0.5) * 0.05;
      const slip = (rnd(s + 60) - 0.5) * 0.18;
      parts.push(g.translate(across ? off : slip, 0.08 + layer * STEP + 0.02 * rnd(s + 70), across ? slip : off));
    }
  }
  if (offering)
    for (let i = 0; i < 7; i++) {
      const g = new THREE.IcosahedronGeometry(1, 2);
      g.deleteAttribute("uv");
      const p = g.getAttribute("position");
      const paint = new Float32Array(p.count * 3);
      const [flesh, fat] = [new THREE.Color("#8c4336"), new THREE.Color("#cbb296")];
      const c = new THREE.Color();
      const [w, h, d] = [0.17 + 0.09 * rnd(i + 200), 0.09 + 0.03 * rnd(i + 210), 0.11 + 0.05 * rnd(i + 220)];
      for (let v = 0; v < p.count; v++) {
        const [x, y, z] = [p.getX(v), p.getY(v), p.getZ(v)];
        const k = 1 + 0.13 * Math.sin(x * 3 + i * 2) + 0.09 * Math.sin(z * 5 + y * 3 + i);
        p.setXYZ(v, x * w * k, y * h * k, z * d * k);
        c.copy(flesh).lerp(fat, THREE.MathUtils.smoothstep(Math.sin(x * 4 + i) * Math.cos(z * 3 - y * 4 + i * 2), 0.45, 0.8)).toArray(paint, v * 3);
      }
      g.setAttribute("color", new THREE.BufferAttribute(paint, 3));
      g.computeVertexNormals();
      parts.push(g.rotateY(rnd(i + 230) * 6).translate(((i % 4) - 1.5) * 0.33 + 0.16 * Math.floor(i / 4), 4 * STEP + 0.12 + 0.02 * rnd(i + 240), (Math.floor(i / 4) - 0.5) * 0.36));
    }
  return mergeGeometries(parts);
}
