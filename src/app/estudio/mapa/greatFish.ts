// The great fish that swallowed Jonás (Jonás 1:17), made in code. What kind it
// was the Bible does not say, so it is no known one: a long scaled body, dark
// above and pale below, a mouth wide enough for a man, an eye, a gill and
// fins, so that it is read as a fish at a glance and never as a whale or a
// shark. In metres, its head toward +x, its back up.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/** Where the jaws turn, and the middle of the open mouth ahead of it. */
const HINGE = 4.6;
export const MOUTH = 6.2;
// Along it, from the snout to the root of the tail: x, how high its back is,
// how deep its belly, half its breadth.
const SHAPE: [number, number, number, number][] = [
  // (Closed at the end: cut off, its jaws were open tubes.)
  [7.66, 0, 0, 0],
  [7.6, 0.16, 0.13, 0.2],
  [7.4, 0.32, 0.26, 0.42],
  [6.9, 0.8, 0.65, 0.85],
  [6, 1.25, 1.05, 1.15],
  [4.6, 1.65, 1.5, 1.4],
  [2.6, 1.95, 1.95, 1.5],
  [0, 1.95, 2.05, 1.4],
  [-3, 1.5, 1.6, 1.05],
  [-5.6, 0.9, 0.95, 0.6],
  [-7.4, 0.5, 0.5, 0.28],
  [-8.4, 0.52, 0.52, 0.16],
];
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const shapeAt = (x: number) => {
  let i = 0;
  while (i < SHAPE.length - 2 && x < SHAPE[i + 1][0]) i++;
  const [a, b] = [SHAPE[i], SHAPE[i + 1]];
  const k = smooth(0, 1, (a[0] - x) / (a[0] - b[0]));
  return [1, 2, 3].map((j) => mix(a[j], b[j], k));
};
const BACK = new THREE.Color("#2f4448");
const SIDE = new THREE.Color("#8fa09a");
const BELLY = new THREE.Color("#dcd7c4");
const THROAT = new THREE.Color("#5b2523");
const skin = new THREE.Color();
/** Its colour at a point: dark back, silver side in rows of scales with bars, pale belly, the gill's dark crescent. */
const paint = (x: number, up: number) => {
  skin.copy(SIDE).lerp(BACK, smooth(0.1, 0.62, up + 0.1 * Math.sin(x * 2.1)));
  skin.lerp(BELLY, smooth(-0.25, -0.7, up));
  const scales = x < 3.6 ? 0.86 + 0.14 * Math.sin(x * 9 + (Math.floor(up * 9) % 2) * Math.PI) * Math.sin(up * 28) : 1;
  const bars = x < 2.8 ? 1 - 0.22 * smooth(0.3, 0.9, Math.sin(x * 2.4 + up)) * smooth(-0.5, 0.1, up) : 1;
  const gill = 1 - 0.7 * smooth(0.16, 0.03, Math.abs(x - (3.35 - 0.75 * (1 - up * up)))) * smooth(0.85, 0.6, Math.abs(up));
  return skin.multiplyScalar(scales * bars * gill);
};
/** A stretch of its skin from `x0` back to `x1`, from the angle `a0` round to `a1` (0 its left side, a quarter turn its back). */
function skinOf(x0: number, x1: number, a0: number, a1: number, rows: number, across: number) {
  const g = new THREE.PlaneGeometry(1, 1, across, rows);
  const p = g.getAttribute("position");
  const colours = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = mix(x0, x1, Math.floor(i / (across + 1)) / rows);
    const a = mix(a0, a1, (i % (across + 1)) / across);
    const [top, bottom, half] = shapeAt(x);
    const up = Math.sin(a);
    p.setXYZ(i, x, up * (up > 0 ? top : bottom), Math.cos(a) * half);
    paint(x, up).toArray(colours, i * 3);
  }
  g.setAttribute("color", new THREE.BufferAttribute(colours, 3));
  g.computeVertexNormals();
  return g;
}
/** The roof or the floor of its mouth: from side to side along a jaw, back into the dark of the throat. (The floor nearly flat: hollow, the sea lay in it as if through a hole.) */
function mouthOf(sign: number) {
  const g = new THREE.PlaneGeometry(1, 1, 8, 10);
  const p = g.getAttribute("position");
  const colours = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = mix(7.62, HINGE - 1.4, Math.floor(i / 9) / 10);
    const q = (i % 9) / 4 - 1;
    const [top, bottom, half] = shapeAt(x);
    p.setXYZ(i, x, sign * (0.02 + (sign > 0 ? 0.5 * top : 0.12 * bottom) * (1 - q * q)), q * half * 0.97);
    skin.copy(THROAT).multiplyScalar(mix(0.12, 1, smooth(HINGE - 0.6, 7, x))).toArray(colours, i * 3);
  }
  g.setAttribute("color", new THREE.BufferAttribute(colours, 3));
  g.computeVertexNormals();
  return g;
}
/** Its tongue, filling the back of its mouth from side to side: between the jaws half closed, the sea was seen on the other side. */
function tongueOf() {
  const g = new THREE.PlaneGeometry(1, 1, 10, 12);
  const p = g.getAttribute("position");
  const colours = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = mix(7.25, HINGE - 1, Math.floor(i / 11) / 12);
    const a = ((i % 11) / 10) * Math.PI;
    const [, , half] = shapeAt(x);
    const high = 0.75 * smooth(7.3, 5.4, x);
    p.setXYZ(i, x, Math.sin(a) * high - 0.2, Math.cos(a) * half * 0.86);
    skin.copy(THROAT).multiplyScalar(mix(0.12, 1.25, smooth(HINGE - 0.6, 7, x))).toArray(colours, i * 3);
  }
  g.setAttribute("color", new THREE.BufferAttribute(colours, 3));
  g.computeVertexNormals();
  return g;
}
/** A fin: a fan of rays from its root (a line of points) to its edge, dark between the rays. */
function finOf(root: [number, number, number][], edge: [number, number, number][], rays: number) {
  const steps = rays * 4;
  const along = (line: [number, number, number][], t: number) => {
    const f = t * (line.length - 1);
    const i = Math.min(line.length - 2, Math.floor(f));
    return line[i].map((v, k) => mix(v, line[i + 1][k], f - i)) as [number, number, number];
  };
  const g = new THREE.PlaneGeometry(1, 1, steps, 3);
  const p = g.getAttribute("position");
  const colours = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const t = (i % (steps + 1)) / steps;
    const out = Math.floor(i / (steps + 1)) / 3;
    const [a, b] = [along(root, t), along(edge, t)];
    // Its edge runs in points, a ray's end each.
    const reach = out * (0.9 + 0.1 * Math.cos(t * rays * Math.PI * 2));
    p.setXYZ(i, mix(a[0], b[0], reach), mix(a[1], b[1], reach), mix(a[2], b[2], reach));
    skin.set("#51645f").multiplyScalar(0.62 + 0.38 * Math.cos(t * rays * Math.PI * 2)).toArray(colours, i * 3);
  }
  g.setAttribute("color", new THREE.BufferAttribute(colours, 3));
  g.computeVertexNormals();
  return g;
}

export function createGreatFish() {
  const material = new THREE.MeshPhongMaterial({ vertexColors: true, side: THREE.DoubleSide, shininess: 24, specular: "#27302f" });
  const eyeMaterial = new THREE.MeshPhongMaterial({ color: "#d9b65a", shininess: 90, specular: "#ffffff" });
  const pupilMaterial = new THREE.MeshPhongMaterial({ color: "#0b0d0e", shininess: 120, specular: "#ffffff" });
  // One draw for each part that moves by itself, and one for each other material.
  const mesh = (parts: THREE.BufferGeometry[], m: THREE.Material = material) => {
    const one = new THREE.Mesh(mergeGeometries(parts)!, m);
    for (const g of parts) g.dispose();
    return one;
  };
  const group = new THREE.Group();
  const jaw = (sign: number) => {
    const turn = mesh([skinOf(7.66, HINGE - 0.5, sign > 0 ? 0 : -Math.PI, sign > 0 ? Math.PI : 0, 22, 28), mouthOf(sign), ...(sign < 0 ? [tongueOf()] : [])].map((g) => g.translate(-HINGE, 0, 0)));
    turn.position.x = HINGE;
    group.add(turn);
    return turn;
  };
  const [upper, lower] = [jaw(1), jaw(-1)];
  const both = (make: (s: number) => THREE.BufferGeometry) => [1, -1].map(make);
  upper.add(
    mesh(both((s) => new THREE.SphereGeometry(0.27, 18, 12).translate(5.75 - HINGE, 0.62, s * 0.92)), eyeMaterial),
    mesh(both((s) => new THREE.SphereGeometry(0.16, 14, 10).translate(5.79 - HINGE, 0.63, s * 1.07)), pupilMaterial),
  );
  group.add(
    mesh([
      skinOf(HINGE + 0.15, -8.4, 0, Math.PI * 2, 90, 48),
      // The tail, upright and forked, as a fish's is and a whale's is not.
      finOf([[-8.2, 0.5, 0], [-8.4, 0, 0], [-8.2, -0.5, 0]], [[-11.6, 3, 0], [-9.9, 0, 0], [-11.4, -2.7, 0]], 12),
      finOf([[2.4, 1.85, 0], [-1, 1.75, 0], [-4.4, 1.1, 0]], [[1.4, 3.5, 0], [-2.4, 3, 0], [-5.8, 1.7, 0]], 13),
      finOf([[-3, -1.5, 0], [-5.4, -0.9, 0]], [[-4.4, -2.7, 0], [-6.4, -1.5, 0]], 7),
      ...both((s) => finOf([[2.5, -0.35, s * 1.42], [2.1, -1.1, s * 1.3]], [[-0.6, -0.4, s * 2.9], [0.6, -2.3, s * 2.3]], 8)),
    ]),
  );
  return {
    group,
    /** How far its mouth is open, 0-1. */
    gape(k: number) {
      upper.rotation.z = 0.42 * k;
      lower.rotation.z = -0.62 * k;
    },
    dispose() {
      group.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
      for (const m of [material, eyeMaterial, pupilMaterial]) m.dispose();
    },
  };
}

/** Its way as it takes him: seconds from then, how far its mouth is past him, how high over the sea, and how steeply it points up. */
const WAY: [number, number, number, number][] = [
  [-1.5, -10, -6.5, 0.5],
  [-0.7, -4.6, -2.4, 0.5],
  [0, 0, 0.1, 0.4],
  [0.7, 1.4, 0.3, 0.2],
  [1.6, 4, -1.3, -0.22],
  [2.7, 7.6, -5, -0.5],
  [4, 12.5, -10.5, -0.6],
];
/** Where the middle of its mouth is and how it points, `t` seconds from when it has him; null while it is not there. */
export function fishAt(t: number): { x: number; y: number; pitch: number; gape: number } | null {
  if (t <= WAY[0][0] || t >= WAY[WAY.length - 1][0]) return null;
  let i = 0;
  while (t >= WAY[i + 1][0]) i++;
  const [p0, p1, p2, p3] = [WAY[Math.max(0, i - 1)], WAY[i], WAY[i + 1], WAY[Math.min(WAY.length - 1, i + 2)]];
  const [d, k] = [p2[0] - p1[0], (t - p1[0]) / (p2[0] - p1[0])];
  // A smooth curve through them all, its speed never broken.
  const at = (j: number) => {
    const m1 = ((p2[j] - p0[j]) / (p2[0] - p0[0] || 1)) * d;
    const m2 = ((p3[j] - p1[j]) / (p3[0] - p1[0] || 1)) * d;
    return (2 * k ** 3 - 3 * k ** 2 + 1) * p1[j] + (k ** 3 - 2 * k ** 2 + k) * m1 + (3 * k ** 2 - 2 * k ** 3) * p2[j] + (k ** 3 - k ** 2) * m2;
  };
  return { x: at(1), y: at(2), pitch: at(3), gape: smooth(-1.2, -0.4, t) * (1 - smooth(0.2, 0.75, t)) };
}
