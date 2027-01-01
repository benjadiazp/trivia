// Where Ciro's men turned the Éufrates out of its course (babylon.ts, the
// siege): the bends of the river beyond what is drawn of the city, and the
// men who dig the canal through its bank, the earth they throw up and their
// tents.
//
// Of the account: his engineers led the river off by a canal into a hollow
// that became a marsh, till those left could wade in (Heródoto in Perspicacia
// «Babilonia» and «Ciro»; Isaías 44:27). Where the canal was, who dug and
// with what, and how it looked are ours.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { painted, rnd, smooth, walks, loops } from "./actKit";
import { METER, type ModelInstance } from "./models";

type XZ = [number, number];

// --- The river's bends ---------------------------------------------------------

/** From this northing on (metres from the Etemenanki) it bends, north and south of the city: over it nothing of the city stands. */
const BENDS = { north: 3900, south: -4300 };
const REACH = 11500;
/** How far to the side of its plan the river runs at a northing (metres): none by the city and at the canal's mouth. */
const aside = (y: number, mouth: number) => {
  if (y > BENDS.north) return (170 + 0.045 * Math.max(0, y - mouth)) * Math.sin(((y - mouth) / 2500) * Math.PI) * smooth(BENDS.north, BENDS.north + 900, y);
  if (y < BENDS.south) return (200 + 0.05 * (BENDS.south - y)) * Math.sin(((BENDS.south - y) / 2700) * Math.PI) * smooth(BENDS.south, BENDS.south - 700, y);
  return 0;
};
/** The course as drawn, in metres east and north: the plan's (`path`, north to south) by the city, and bending on out of sight on both sides. */
export function bendingCourse(path: XZ[], mouth: number): XZ[] {
  const [first, second] = path;
  const [last, before] = [path[path.length - 1], path[path.length - 2]];
  const x = (y: number) => {
    if (y > first[1]) return first[0] + ((first[0] - second[0]) / (first[1] - second[1])) * (y - first[1]);
    if (y < last[1]) return last[0] + ((last[0] - before[0]) / (last[1] - before[1])) * (y - last[1]);
    const i = path.findIndex((p) => p[1] <= y);
    const [[x0, y0], [x1, y1]] = [path[Math.max(0, i - 1)], path[Math.max(1, i)]];
    return x0 + ((x1 - x0) * (y - y0)) / (y1 - y0);
  };
  const out: XZ[] = [];
  for (let y = first[1] + REACH; y > BENDS.north; y -= 90) out.push([x(y) + aside(y, mouth), y]);
  out.push(...path.filter((p) => p[1] <= BENDS.north && p[1] >= BENDS.south));
  for (let y = BENDS.south - 90; y > last[1] - REACH; y -= 90) out.push([x(y) + aside(y, mouth), y]);
  // The canal leaves it at a point of the course.
  const at = out.findIndex((p) => p[1] <= mouth);
  out.splice(at, 0, [x(mouth), mouth]);
  return out;
}

/**
 * The corners where the canal leaves the river, rounded and heaped up: the
 * river's bank and the canal's each ended there in a cut, and between the two
 * ends one saw dark gaps. `spot`: metres along the canal from the river's
 * middle and to its side; `fromRiver`: metres to the river's middle line,
 * which bends here; `base`: the height the banks stand on; `half`, half
 * the canal's width; `river`, half the river's.
 */
export function canalCorners(spot: (along: number, side: number) => XZ, fromRiver: (x: number, z: number) => number, base: number, half: number, river: number) {
  const [NA, NS] = [18, 16];
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const c = new THREE.Color();
  for (const s of [-1, 1]) {
    const first = pos.length / 3;
    for (let i = 0; i <= NA; i++)
      for (let k = 0; k <= NS; k++) {
        const a = river - 10 + (52 * i) / NA;
        const b = half - 4 + (44 * k) / NS;
        const [x, z] = spot(a, s * b);
        const h = 4 * smooth(river - 5, river + 5, fromRiver(x, z)) * (1 - smooth(river + 18, river + 42, a)) * smooth(half - 3, half + 5, b) * (1 - smooth(half + 16, half + 40, b));
        const rough = 0.25 * Math.sin(a * 0.7 + s * b * 0.45) * Math.min(1, h / 2);
        pos.push(x, base + (h > 0.01 ? h + rough : -3) * METER, z);
        // Wet and dark at the water, dry above.
        c.set("#8f7a59").lerp(new THREE.Color("#4a3b2b"), 1 - Math.min(1, h / 1.4)).multiplyScalar(0.94 + 0.08 * Math.sin(a * 1.3 + b * 2.1));
        col.push(c.r, c.g, c.b);
        if (!i || !k) continue;
        const q = first + i * (NS + 1) + k;
        const four = [q - NS - 2, q - NS - 1, q - 1, q];
        idx.push(...(s > 0 ? [four[0], four[2], four[1], four[1], four[2], four[3]] : [four[0], four[1], four[2], four[1], four[3], four[2]]));
      }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // (Whichever way round the canal runs, they look up.)
  const n = g.getAttribute("normal");
  let up = 0;
  for (let i = 0; i < n.count; i++) up += n.getY(i);
  if (up < 0) {
    g.setIndex(idx.map((_, i) => idx[i - (i % 3) + [0, 2, 1][i % 3]]));
    g.computeVertexNormals();
  }
  return g;
}

// --- Those who dig ---------------------------------------------------------------

const DIGGERS = 26;
const CARRIERS = 10;
const GUARDS = 6;
const TENTS = 9;
const EARTH = ["#5f4d34", "#55442d", "#6a573b", "#4c3d29"];

/** A heap of dug earth: a low cone with an uneven foot. */
function heap(x: number, z: number, r: number, h: number, seed: number) {
  const g = new THREE.ConeGeometry(r, h, 18, 5);
  const p = g.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const [a, d] = [Math.atan2(p.getZ(i), p.getX(i)), Math.hypot(p.getX(i), p.getZ(i))];
    const k = 1 + 0.16 * Math.sin(a * 3 + seed) + 0.1 * Math.sin(a * 7 + seed * 2);
    // Rounded at the top, spread at the foot.
    const y = (p.getY(i) + h / 2) / h;
    p.setXYZ(i, p.getX(i) * k, h * (y - 0.22 * y * y) * (1 + 0.05 * Math.sin(a * 5 + d)), p.getZ(i) * k);
  }
  g.computeVertexNormals();
  return painted(g.translate(x, -0.15, z), EARTH[seed % 4], seed);
}
/** A basket of earth. */
const basket = (x: number, y: number, z: number, n: number) => [
  painted(new THREE.CylinderGeometry(0.27, 0.19, 0.32, 10, 2).translate(x, y + 0.16, z), "#a5834f", n),
  painted(new THREE.SphereGeometry(0.24, 9, 5, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.5, 1).translate(x, y + 0.31, z), "#6b583c", n),
];

/**
 * The works at the canal's mouth. `world`: metres east and north to the
 * map's; `mouth` and `next`: the canal's first two points; `half`: half the
 * canal's width; `from`: how far along it the river's bank ends (metres).
 */
export function createCanalWorks(o: { world: (x: number, y: number) => XZ; ground: (x: number, z: number) => number; mouth: XZ; next: XZ; half: number; from: number }) {
  const long = Math.hypot(o.next[0] - o.mouth[0], o.next[1] - o.mouth[1]);
  const [ux, uy] = [(o.next[0] - o.mouth[0]) / long, (o.next[1] - o.mouth[1]) / long];
  /** Along the canal from the river, and to its north side (metres). */
  const at = (along: number, side: number): XZ => o.world(o.mouth[0] + ux * along + uy * side, o.mouth[1] + uy * along - ux * side);
  /** The bank's height at so far from the canal's middle (babylon.ts canalBanks). */
  const bank = (side: number) => {
    const d = Math.abs(side) - o.half;
    return d > 14 || d < -2 ? 0 : d > 3 ? (2.6 * (14 - d)) / 11 : 0.15 + (2.45 * (d + 2)) / 5;
  };
  const spot = new THREE.Vector3();
  const inst = (model: string): ModelInstance => ({ model, position: new THREE.Vector3(), yaw: 0, scale: 1, dynamic: true });
  const diggers = Array.from({ length: DIGGERS }, () => inst("israelite-fisherman"));
  const carriers = Array.from({ length: CARRIERS }, () => inst("israelite-fisherman"));
  const guards = Array.from({ length: GUARDS }, () => inst("soldier-persia"));
  const tents = Array.from({ length: TENTS }, () => inst("tent"));
  const list = [...diggers, ...carriers, ...guards, ...tents];
  const put = (m: ModelInstance, along: number, side: number, up: number, lookAlong: number, lookSide: number) => {
    const [x, z] = at(along, side);
    const [lx, lz] = at(along + lookAlong, side + lookSide);
    m.position.set(x, o.ground(x, z) + up * METER, z);
    m.yaw = Math.atan2(lx - x, lz - z);
  };

  // The earth thrown up along both banks, and baskets by the men.
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 16; i++) {
    const s = i % 2 ? 1 : -1;
    parts.push(heap(o.from + 8 + i * 8 + 5 * rnd(i), s * (o.half + 19 + 6 * rnd(i + 20)), 3 + 2 * rnd(i + 40), 1.9 + 1.2 * rnd(i + 60), i));
  }
  for (let i = 0; i < 18; i++) {
    const s = i % 3 ? 1 : -1;
    const d = o.half + 5 + 4 * rnd(i + 90);
    parts.push(...basket(o.from + 11 + i * 2.2 + 1.5 * rnd(i + 80), bank(d) - 0.03, s * d, i));
  }
  // (Along the canal in x and to its side in z: turned into place whole.)
  const earth = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
  earth.castShadow = earth.receiveShadow = true;
  earth.scale.setScalar(METER);

  return {
    mesh: earth,
    list,
    /** Among those who dig on the north bank (@diversion). */
    get at() {
      const [x, z] = at(o.from + 26, o.half + 4);
      return spot.set(x, o.ground(x, z) + bank(o.half + 4) * METER, z);
    },
    place(t: number) {
      const [mx, mz] = at(0, 0);
      const [ax, az] = at(100, 0);
      earth.position.set(mx, o.ground(...at(110, 0)), mz);
      // Its x along the canal; its z is then the side to the right of it.
      earth.rotation.y = -Math.atan2(az - mz, ax - mx);
      diggers.forEach((m, i) => {
        // Most on the north bank, close together, where they are filmed; the
        // rest over the canal.
        const s = i < 18 ? 1 : -1;
        const along = s > 0 ? o.from + 12 + i * 1.9 + 1.2 * rnd(i) : o.from + 8 + (i - 18) * 6 + 3 * rnd(i);
        const side = s * (o.half + 1.6 + (i % 3) * 1.7 + 0.8 * rnd(i + 30));
        put(m, along, side, bank(side), 1.4 * (rnd(i + 50) - 0.5), -s);
        loops(m, i % 5 === 4 ? "work" : "dig", i);
      });
      // To and fro between the edge and the heaps, laden on the way out.
      carriers.forEach((m, i) => {
        const s = i < 7 ? 1 : -1;
        const along = s > 0 ? o.from + 13 + i * 5 + 2 * rnd(i + 70) : o.from + 14 + (i - 7) * 14;
        const way = 15;
        const gone = t * 1.15 + rnd(i + 7) * way * 2;
        const lap = gone % (way * 2);
        const out = lap < way;
        const side = s * (o.half + 4 + (out ? lap : 2 * way - lap));
        put(m, along + 0.06 * lap, side, bank(side), 0, out ? s : -s);
        walks(m, gone, t + 30, t, out ? "carry-walk" : "walk");
      });
      guards.forEach((m, i) => {
        const s = i % 2 ? 1 : -1;
        put(m, o.from + 3 + (i >> 1) * 34, s * (o.half + 10), bank(o.half + 10), 0.4, -s);
      });
      tents.forEach((m, i) => put(m, o.from + 2 + (i % 5) * 14 + 3 * rnd(i + 5), o.half + 42 + 16 * Math.floor(i / 5) + 3 * rnd(i), 0, 0.2 * (rnd(i + 3) - 0.5), -1));
    },
    dispose() {
      earth.geometry.dispose();
      earth.material.dispose();
    },
  };
}
