// The ravens that brought Elías bread and meat morning and evening
// (1 Reyes 17:4-6), and what they brought: props of tableau.ts.
//
// A raven as it is (Perspicacia, «Cuervo»: the largest of the perching birds,
// some 60 cm long, jet black with a sheen, a stout beak): the heavy beak, the shaggy
// throat, long folded wings, a tail like a wedge. How many came, and that the
// food lay on a stone, are ours.
import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";

type V = [number, number, number];
const smooth = THREE.MathUtils.smoothstep;
const rnd = (i: number) => (((Math.sin(i * 127.1 + 3.3) * 43758.5453) % 1) + 1) % 1;

/** One shape with a colour for each vertex, all its faces its own. */
function coloured(g: THREE.BufferGeometry, colour: (p: THREE.Vector3, n: THREE.Vector3) => THREE.Color) {
  g.deleteAttribute("uv");
  const flat = g.index ? g.toNonIndexed() : g;
  const [p, n] = [flat.getAttribute("position"), flat.getAttribute("normal")];
  const [v, m] = [new THREE.Vector3(), new THREE.Vector3()];
  const out = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) colour(v.fromBufferAttribute(p, i), m.fromBufferAttribute(n, i)).toArray(out, i * 3);
  flat.setAttribute("color", new THREE.BufferAttribute(out, 3));
  return flat;
}
const c = new THREE.Color();
const [BLACK, SHEEN, BEAK] = ["#08080a", "#15161f", "#141316"].map((h) => new THREE.Color(h));
/** Black, with the blue of the sky on what looks up. */
const plumage = (_: THREE.Vector3, n: THREE.Vector3) => c.copy(BLACK).lerp(SHEEN, 0.75 * smooth(n.y, 0.1, 0.95));

/** A surface of `rows` by `columns` through `at` (0-1, 0-1). */
function sheet(rows: number, columns: number, at: (u: number, v: number) => V) {
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= rows; i++)
    for (let j = 0; j <= columns; j++) {
      pos.push(...at(i / rows, j / columns));
      if (i && j) {
        const [a, b] = [(i - 1) * (columns + 1) + j - 1, i * (columns + 1) + j - 1];
        idx.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

// From the rump to the tip of the beak: [ahead, up, half as wide, over its line, under it] (metres).
const BODY: number[][] = [
  [-0.185, 0.178, 0.012, 0.01, 0.01],
  [-0.15, 0.185, 0.036, 0.03, 0.032],
  [-0.09, 0.2, 0.06, 0.055, 0.06],
  [-0.02, 0.22, 0.076, 0.075, 0.08],
  [0.05, 0.248, 0.078, 0.076, 0.086],
  [0.105, 0.29, 0.062, 0.058, 0.074],
  [0.142, 0.332, 0.049, 0.044, 0.062],
  [0.172, 0.36, 0.043, 0.041, 0.048],
  [0.203, 0.368, 0.037, 0.035, 0.034],
  [0.226, 0.366, 0.024, 0.026, 0.022],
  [0.25, 0.364, 0.0155, 0.02, 0.0145],
  [0.285, 0.358, 0.011, 0.015, 0.009],
  [0.312, 0.345, 0.0035, 0.005, 0.003],
  [0.318, 0.338, 0.0004, 0.0004, 0.0004],
];
const along = (u: number) => {
  const x = u * (BODY.length - 1);
  const i = Math.min(BODY.length - 2, Math.floor(x));
  const k = x - i;
  return BODY[i].map((_, n) => {
    const [a, b, d, e] = [BODY[Math.max(0, i - 1)][n], BODY[i][n], BODY[i + 1][n], BODY[Math.min(BODY.length - 1, i + 2)][n]];
    return b + 0.5 * k * (d - a + k * (2 * a - 5 * b + 4 * d - e + k * (3 * (b - d) + e - a)));
  });
};

/** Half how wide the body is at a height and so far ahead; next to nothing over it, under it and behind it. */
const widthAt = (y: number, z: number) => {
  const u = THREE.MathUtils.clamp(BODY.findIndex((b) => b[0] >= z), 1, BODY.length - 1);
  const k = THREE.MathUtils.clamp((z - BODY[u - 1][0]) / (BODY[u][0] - BODY[u - 1][0]), 0, 1);
  const [middle, w, over, under] = [1, 2, 3, 4].map((n) => THREE.MathUtils.lerp(BODY[u - 1][n], BODY[u][n], k));
  const q = (y - middle) / (y > middle ? over : under);
  return Math.max(0.01, w * Math.sqrt(Math.max(0, 1 - q * q)));
};

/** One raven, its beak ahead (+z). `down`: how far it bends to the ground (radians); `turn`: its head to a side. */
function raven({ down = 0, turn = 0, holds = false }: { down?: number; turn?: number; holds?: boolean }) {
  const upper: THREE.BufferGeometry[] = [];
  const body = sheet(38, 14, (u, v) => {
    const [z, y, w, over, under] = along(u);
    const a = v * Math.PI * 2;
    // The throat's long feathers stand out in points; the breast's lie close.
    const shag = smooth(z, 0.07, 0.13) * (1 - smooth(z, 0.17, 0.2)) * Math.max(0, -Math.cos(a));
    const k = 1 + 0.16 * shag * Math.sin(z * 330 + 2 * Math.sin(a * 5)) + 0.018 * Math.sin(z * 190 + a * 4);
    return [Math.sin(a) * w * k, y + Math.cos(a) * (Math.cos(a) > 0 ? over : under) * k, z];
  });
  body.computeVertexNormals();
  upper.push(coloured(body, (p, n) => (p.z > 0.232 ? c.copy(BEAK).multiplyScalar(0.8 + 0.7 * smooth(n.y, 0, 1)) : plumage(p, n))));
  for (const s of [-1, 1]) {
    // The wing, folded along the body, its long feathers crossing over the tail.
    const wing = sheet(18, 10, (u, v) => {
      const z = 0.095 - 0.375 * u;
      const wide = Math.sin(Math.PI * Math.min(1, 0.16 + 0.62 * u ** 0.75)) ** 0.8 * (1 - smooth(u, 0.72, 1.02));
      const middle = 0.262 - 0.098 * u;
      const y = middle + (0.5 - v) * 0.128 * wide;
      // Each feather over the next.
      const feather = ((v * (3 + 4 * u) + u * 1.5) % 1) * 0.005;
      const out = widthAt(y, z) + 0.003 + 0.007 * Math.sin(Math.PI * v) + feather;
      return [s * out, y, z];
    });
    wing.computeVertexNormals();
    upper.push(coloured(wing, (p, n) => {
      const edge = 0.5 + 0.5 * Math.sin(p.y * 420 + p.z * 60);
      return c.copy(BLACK).lerp(SHEEN, 0.25 + 0.45 * smooth(Math.abs(n.y), 0, 0.8) + 0.25 * edge).multiplyScalar(0.72 + 0.4 * edge);
    }));
    const eye = new THREE.SphereGeometry(0.0062, 8, 6).translate(s * 0.0335, 0.377, 0.205);
    upper.push(coloured(eye, () => c.set("#4a3524")));
  }
  // The tail: seven feathers, the middle ones the longest.
  for (let i = -3; i <= 3; i++) {
    const long = 0.19 - 0.014 * Math.abs(i) ** 1.5;
    const quill = sheet(5, 2, (u, v) => {
      const wide = 0.034 * (1 - 0.75 * smooth(u, 0.72, 1.05));
      return [(v - 0.5) * wide, -0.004 * Math.abs(v - 0.5) * 2 - 0.002 * Math.abs(i), -long * u];
    });
    quill.rotateY(i * 0.075).rotateX(-0.16).translate(i * 0.006, 0.186, -0.14).computeVertexNormals();
    upper.push(coloured(quill, (p) => c.copy(BLACK).lerp(SHEEN, 0.35 + 0.2 * Math.sin(i * 2.6 + p.z * 40))));
  }
  if (holds) upper.push(crust(0.075, 0.03, 5).rotateX(0.5).translate(0, 0.335, 0.335));
  const top = mergeGeometries(upper);
  // Its head turned, all along the neck; then the whole bird bent over its legs.
  const [p, n] = [top.getAttribute("position"), top.getAttribute("normal")];
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const a = turn * smooth(z, 0.1, 0.2);
    p.setXYZ(i, x * Math.cos(a) + (z - 0.13) * Math.sin(a), y, 0.13 + (z - 0.13) * Math.cos(a) - x * Math.sin(a));
    n.setXYZ(i, n.getX(i) * Math.cos(a) + n.getZ(i) * Math.sin(a), n.getY(i), n.getZ(i) * Math.cos(a) - n.getX(i) * Math.sin(a));
  }
  top.translate(0, -0.19, 0).rotateX(down).translate(0, 0.19, 0);
  const parts = [top];
  const grey = () => c.set("#17161a");
  for (const s of [-1, 1]) {
    const foot: V = [s * 0.041, 0, 0.01];
    parts.push(coloured(new THREE.CylinderGeometry(0.032, 0.009, 0.1, 9, 3).translate(s * 0.04, 0.132, 0.006), plumage));
    parts.push(coloured(new THREE.CylinderGeometry(0.0062, 0.0072, 0.095, 6).translate(foot[0], 0.052, foot[2]), grey));
    for (const [turned, long] of [[-0.42, 0.055], [0, 0.066], [0.42, 0.055], [Math.PI, 0.042]])
      parts.push(coloured(new THREE.ConeGeometry(0.0068, long, 5).rotateX(Math.PI / 2).translate(0, 0.007, long / 2).rotateY(turned).translate(...foot), grey));
  }
  return mergeGeometries(parts);
}

/** Four ravens on the ground, one with bread still in its beak. */
export function ravens() {
  const birds: [number, number, number, Parameters<typeof raven>[0]][] = [
    [0, 0, 0.3, { holds: true, turn: 0.15 }],
    [0.7, 0.35, 1.2, { turn: -0.7 }],
    [-0.6, 0.5, -0.9, { down: 0.75 }],
    [0.35, 0.95, 2.4, { turn: 0.9 }],
  ];
  return mergeGeometries(birds.map(([x, z, turn, pose]) => raven(pose).rotateY(turn).translate(x, 0, z)));
}
/** Their black, with its gloss. */
export const ravenMaterial = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0, side: THREE.DoubleSide });

// --- What they brought -----------------------------------------------------------

/** A flat round loaf, baked on hot stones: a swollen rim, blistered and browned on top. */
function crust(r: number, h: number, seed: number) {
  const g = new THREE.SphereGeometry(1, 26, 14);
  const p = g.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const d = Math.hypot(x, z);
    const a = Math.atan2(z, x);
    const round = 1 + 0.05 * Math.sin(a * 2 + seed) + 0.03 * Math.sin(a * 5 + seed * 2);
    const blister = 0.12 * Math.sin(x * 9 + seed) * Math.sin(z * 8 + seed * 3);
    p.setXYZ(i, x * r * round, h * (y > 0 ? y * (0.62 + 0.5 * smooth(d, 0.4, 0.85) + blister) : y * 0.45), z * r * round);
  }
  g.computeVertexNormals();
  const [pale, brown, burnt] = ["#d9b273", "#a96a2f", "#5f3516"].map((hex) => new THREE.Color(hex));
  return coloured(g, (v) => {
    const spots = Math.sin((v.x / r) * 11 + seed * 5) * Math.sin((v.z / r) * 12 + seed) + 0.4 * Math.sin((v.x / r) * 27) * Math.sin((v.z / r) * 23 + seed);
    return c.copy(pale).lerp(brown, smooth(spots, -0.5, 0.6)).lerp(burnt, 0.75 * smooth(spots, 0.55, 1.1));
  });
}
/** A piece of roast meat: browned outside, streaked. */
function meat(size: V, seed: number) {
  const g = mergeVertices(new THREE.IcosahedronGeometry(1, 5).deleteAttribute("uv").deleteAttribute("normal"), 1e-4);
  const p = g.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const k = 1 + 0.16 * Math.sin(x * 2.6 + seed) * Math.cos(z * 3.1 + seed) + 0.06 * Math.sin(x * 7 + y * 6 + seed * 2) + 0.025 * Math.sin(z * 26 + x * 5);
    p.setXYZ(i, Math.sign(x) * Math.abs(x) ** 0.8 * k * size[0], Math.sign(y) * Math.abs(y) ** 0.75 * k * size[1], Math.sign(z) * Math.abs(z) ** 0.8 * k * size[2]);
  }
  g.computeVertexNormals();
  const [seared, red, fat] = ["#4d2614", "#a3603c", "#d8b48c"].map((hex) => new THREE.Color(hex));
  return coloured(g, (v) => {
    const grain = 0.5 + 0.5 * Math.sin((v.z / size[2]) * 13 + 2 * Math.sin((v.x / size[0]) * 4 + seed));
    const streak = smooth(Math.sin((v.z / size[2]) * 5.2 + 1.4 * Math.sin((v.x / size[0]) * 3) + seed), 0.9, 1);
    return c.copy(seared).lerp(red, 0.2 + 0.6 * grain * smooth(v.y / size[1], -0.4, 0.9)).lerp(fat, 0.7 * streak);
  });
}
/** Bread and meat on a flat stone (1 Reyes 17:6). */
export function ravenFood() {
  const slab = mergeVertices(new THREE.IcosahedronGeometry(1, 7).deleteAttribute("uv").deleteAttribute("normal"), 1e-4);
  const p = slab.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const a = Math.atan2(z, x);
    const edge = 1 + 0.09 * Math.sin(a * 3 + 1) + 0.06 * Math.sin(a * 5) + 0.03 * Math.sin(a * 11 + 2);
    p.setXYZ(i, Math.sign(x) * Math.abs(x) ** 0.8 * 0.42 * edge, 0.02 + Math.sign(y) * Math.abs(y) ** 0.42 * (0.062 + 0.006 * Math.sin(x * 7 + z * 5) + 0.003 * Math.sin(x * 23 + z * 31)), Math.sign(z) * Math.abs(z) ** 0.8 * 0.3 * edge);
  }
  slab.computeVertexNormals();
  const [light, dark] = ["#b5a78c", "#7d715c"].map((hex) => new THREE.Color(hex));
  const stone = coloured(slab, (v) => c.copy(light).lerp(dark, 0.35 + 0.3 * Math.sin(v.x * 19 + v.z * 13) * Math.sin(v.z * 31) + 0.25 * (1 - smooth(v.y, 0.02, 0.075))));
  const loaves: [number, number, number, number, number][] = [[-0.19, 0.093, 0.04, 0.115, 0.05], [-0.13, 0.128, -0.035, 0.108, 0.3], [-0.03, 0.098, 0.13, 0.085, -0.1]];
  const joints: [V, V, number][] = [[[0.17, 0.112, 0.05], [0.105, 0.036, 0.062], 0.5], [[0.13, 0.106, -0.1], [0.088, 0.031, 0.055], 2.1], [[0.24, 0.103, -0.045], [0.052, 0.027, 0.036], 1.1]];
  return mergeGeometries([
    stone,
    ...loaves.map(([x, y, z, r, lean], i) => crust(r, 0.036, i * 2 + 1).rotateX(lean * 0.5).rotateZ(-lean * 0.6).translate(x, y, z)),
    ...joints.map(([at, size, turn], i) => meat(size, i * 3 + 1 + rnd(i)).rotateY(turn).translate(...at)),
  ]);
}
