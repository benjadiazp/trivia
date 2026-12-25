// The top of the mountains the ark comes to rest on (Génesis 8:4, 5), made in
// code. The map has one height every 2.2 km there: its mountain is a bare
// pyramid with no place on it for a thing 133 m long, and no other summit
// near. This stands on the map's highest ground at «Montañas de Ararat»: a
// shelf for the ark and summits round it, every one lower than her floor, so
// that she touches ground while all of them are still under water. Their
// shapes are illustration.
//
// Metres of the spot (floodSpots.ts): x along the ark, z out from her door,
// the shelf at 0.
import * as THREE from "three";

const hash = (i: number, j: number) => {
  const h = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
  return h - Math.floor(h);
};
const noise = (x: number, z: number) => {
  const [i, j] = [Math.floor(x), Math.floor(z)];
  const [u, v] = [x - i, z - j].map((f) => f * f * (3 - 2 * f));
  const a = hash(i, j) + (hash(i + 1, j) - hash(i, j)) * u;
  const b = hash(i, j + 1) + (hash(i + 1, j + 1) - hash(i, j + 1)) * u;
  return a + (b - a) * v;
};
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** 0 in the hollows, 1 along sharp ridges. */
const ridged = (x: number, z: number) => 1 - Math.abs(noise(x, z) * 2 - 1);

/** How far over the map's own ground there the shelf stands: over all that the 2.2 km between its heights leaves out. */
export const SHELF_OVER = 90;
/** As far as it reaches (metres): by there it has sunk under the map's ground. */
export const RANGE_REACH = 5200;

/** The summits: where, how high (under the shelf) and how wide. */
const PEAKS: [x: number, z: number, top: number, wide: number][] = [
  [-330, -520, -15, 300], [300, -760, -13, 380], [820, -420, -22, 300], [-980, -760, -20, 420], [60, -1500, -16, 520],
  [-560, 330, -30, 260], [560, 420, -26, 280], [-160, 900, -34, 330], [1150, 700, -24, 420], [-1350, 420, -26, 460], [900, -1500, -30, 480], [-900, 1400, -30, 500], [700, 1700, -36, 520],
];

/** The ground's height at a point (metres, the shelf 0). */
export function rangeHeight(x: number, z: number) {
  // Out from the shelf's edge.
  const d = Math.hypot(Math.max(0, Math.abs(x) - 92), Math.max(0, -26 - z, z - 62));
  const r = Math.hypot(x, z);
  let h = d < 1 ? 0 : -46 * smooth(0, 190, d) - d * 0.06;
  const crag = (ridged(x / 118, z / 118) * 0.6 + ridged(x / 51 + 9, z / 51) * 0.28 + ridged(x / 21, z / 21 + 5) * 0.12) * smooth(12, 130, d);
  h += (crag - 0.62) * 30 * smooth(12, 130, d);
  for (const [px, pz, top, wide] of PEAKS) {
    const k = Math.hypot(x - px, z - pz) / wide;
    if (k > 1.6) continue;
    const p = top - 88 * Math.pow(k, 1.15) - (1 - crag) * 26 * smooth(0, 0.35, k);
    // Joined to the ground beside it, not cut by it.
    const over = Math.max(0, 14 - Math.abs(h - p));
    h = Math.max(h, p) + (over * over) / 56 * smooth(0, 0.35, k);
  }
  // (Nothing round her reaches the shelf's height.)
  if (d > 4) h = Math.min(h, -0.06 * Math.min(d, 200));
  // The shelf itself is no floor: a little uneven, falling away gently before the door.
  h += (noise(x / 13, z / 13) - 0.5) * 0.5 * smooth(8, 20, Math.abs(z)) - Math.max(0, z - 16) * 0.035;
  return h - Math.pow(Math.max(0, r - 1700) / 1000, 2) * 130;
}

/** The mesh: cells of 2.5 m by the ark, hundreds of metres at its rim. Colours: how steep and how high; alpha none. */
export function* rangeSteps(): Generator<unknown, THREE.BufferGeometry, undefined> {
  const N = 230;
  const at = (i: number) => {
    const s = (i / N) * 2 - 1;
    return Math.sign(s) * (Math.abs(s) * 285 + Math.pow(Math.abs(s), 3.4) * (RANGE_REACH - 285));
  };
  const pos = new Float32Array((N + 1) ** 2 * 3);
  const index: number[] = [];
  for (let j = 0; j <= N; j++) {
    if (j % 12 === 11) yield;
    for (let i = 0; i <= N; i++) {
      const [x, z] = [at(i), at(j)];
      pos.set([x, rangeHeight(x, z), z], (j * (N + 1) + i) * 3);
      if (i < N && j < N) {
        const a = j * (N + 1) + i;
        index.push(a, a + N + 1, a + 1, a + 1, a + N + 1, a + N + 2);
      }
    }
  }
  yield;
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** Boulders on it, away from where they walk. */
export function* bouldersSteps(): Generator<unknown, THREE.BufferGeometry, undefined> {
  const pos: number[] = [];
  const v = new THREE.Vector3();
  for (let n = 0; n < 190; n++) {
    if (n % 16 === 15) yield;
    const a = hash(n, 1) * Math.PI * 2;
    const far = 30 + Math.pow(hash(n, 2), 1.8) * 420;
    const [x, z] = [Math.cos(a) * far * 1.5, Math.sin(a) * far + 10];
    if (Math.abs(x) < 78 && z > -20 && z < 74) continue;
    const size = 0.4 + Math.pow(hash(n, 3), 3) * 3.4;
    const b = new THREE.IcosahedronGeometry(1, 1);
    const p = b.getAttribute("position");
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const k = size * (0.72 + 0.5 * noise(v.x * 1.7 + n * 3 + 40, v.z * 1.7 + v.y * 2.3 + 40));
      pos.push(x + v.x * k * 1.25, rangeHeight(x, z) + v.y * k * 0.8 + size * 0.15, z + v.z * k);
    }
    b.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}
