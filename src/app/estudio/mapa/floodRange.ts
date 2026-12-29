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
const fade = (t: number) => t * t * (3 - 2 * t);
const noise = (x: number, z: number) => {
  const [i, j] = [Math.floor(x), Math.floor(z)];
  const u = fade(x - i);
  const v = fade(z - j);
  const low = hash(i, j);
  const high = hash(i, j + 1);
  const a = low + (hash(i + 1, j) - low) * u;
  const b = high + (hash(i + 1, j + 1) - high) * u;
  return a + (b - a) * v;
};
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return fade(t);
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
  // The ark rests on a ridge with a second, shorter spur towards the
  // altar and the flocks. A rectangular shelf looked like a sand bar as
  // soon as the water receded. Keep both paths clear of the broken edge.
  const r = Math.hypot(x, z);
  const ridge = Math.hypot(Math.max(0, Math.abs(x) - 58), z) - 21;
  const spur = Math.hypot(Math.max(0, Math.abs(x + 15) - 27), z - 32) - 28;
  let d = Math.max(0, Math.min(ridge, spur));
  if (d > 0 && d < 250) {
    const fold = noise(x / 52, z / 55) + noise(x / 22 + 3, z / 16) * 0.4;
    d *= 1 + (fold - 0.7) * smooth(0, 26, d) * (1 - smooth(100, 250, d));
  }
  let h = d < 1 ? 0 : -46 * smooth(0, 190, d) - d * 0.06;
  // Strata break through the wet soil on the shoulders.
  const crag = (ridged(x / 118, z / 118) * 0.6 + ridged(x / 51 + 9, z / 51) * 0.28 + ridged(x / 21, z / 21 + 5) * 0.12) * smooth(12, 130, d);
  h += (crag - 0.62) * 30 * smooth(12, 130, d);
  if (d > 0 && d < 175) h -= (1 - ridged((x + z * 0.26) / 18, z / 37)) * 10 * smooth(2, 26, d) * (1 - smooth(70, 175, d));
  for (const [px, pz, top, wide] of PEAKS) {
    // Most of the mesh is outside each peak's reach.
    if (Math.abs(x - px) > 1.6 * wide || Math.abs(z - pz) > 1.6 * wide) continue;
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
  const axis = Array.from({ length: N + 1 }, (_, i) => at(i));
  const pos = new Float32Array((N + 1) ** 2 * 3);
  // Including both edges there are 53,361 vertices, all within 16 bits.
  const index = new Uint16Array(N * N * 6);
  let cursor = 0;
  for (let j = 0; j <= N; j++) {
    if (j % 12 === 11) yield;
    for (let i = 0; i <= N; i++) {
      const x = axis[i];
      const z = axis[j];
      pos.set([x, rangeHeight(x, z), z], (j * (N + 1) + i) * 3);
      if (i < N && j < N) {
        const a = j * (N + 1) + i;
        index[cursor++] = a;
        index[cursor++] = a + N + 1;
        index[cursor++] = a + 1;
        index[cursor++] = a + 1;
        index[cursor++] = a + N + 1;
        index[cursor++] = a + N + 2;
      }
    }
  }
  yield;
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  g.computeVertexNormals();
  return g;
}

/** Boulders on it, away from where they walk. */
export function* bouldersSteps(): Generator<unknown, THREE.BufferGeometry, undefined> {
  const pos: number[] = [];
  const v = new THREE.Vector3();
  const rock = new THREE.IcosahedronGeometry(1, 1);
  const p = rock.getAttribute("position");
  for (let n = 0; n < 190; n++) {
    if (n % 16 === 15) yield;
    const a = hash(n, 1) * Math.PI * 2;
    const far = 30 + Math.pow(hash(n, 2), 1.8) * 420;
    const [x, z] = [Math.cos(a) * far * 1.5, Math.sin(a) * far + 10];
    if (Math.abs(x) < 78 && z > -20 && z < 74) continue;
    const size = 0.4 + Math.pow(hash(n, 3), 3) * 3.4;
    const y = rangeHeight(x, z);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const k = size * (0.72 + 0.5 * noise(v.x * 1.7 + n * 3 + 40, v.z * 1.7 + v.y * 2.3 + 40));
      pos.push(x + v.x * k * 1.25, y + v.y * k * 0.8 + size * 0.15, z + v.z * k);
    }
  }
  rock.dispose();
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}
