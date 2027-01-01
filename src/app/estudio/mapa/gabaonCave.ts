// The cave at Maquedá where the five kings hid, and the great stones rolled
// over its mouth (Josué 10:16-18, 22, 27): used by gabaon.ts. The Bible says
// only that there was a cave, that the stones were great and that men were set
// to guard it (Perspicacia, «Maquedá»: many caves near the site). Its look, how
// many stones and how many men to each are ours.
//
// In metres, its mouth at the origin, looking out along +z.
import * as THREE from "three";
import { mix, smooth } from "./actKit";
import { outcrop } from "./tableau";

/** The mouth, how far to each side and how high. */
const MOUTH = { half: 1.75, high: 2.45 };

/** How finely each block of the hill is cut. */
const detail = (n: number) => (n < 4 ? 17 : n < 8 ? 11 : 6);
/** The first of its blocks that go down with the ground by themselves (`settle`): what goes into it at the sides, and the fallen ones. */
const LOOSE = 4;
const BLOCKS: [x: number, y: number, z: number, w: number, h: number, d: number][] = [
  // The two sides, what lies over the mouth, and the hill behind.
  [-5.3, 1.4, -4.6, 7.3, 7.4, 9.4],
  [5.6, 1.1, -4.9, 7.9, 6.6, 9.8],
  [0.3, 4.75, -5, 8.6, 4.6, 9],
  [-0.6, 3, -11.5, 15, 8.6, 9],
  // It goes down into the ground on both sides.
  [-11, -0.2, -5.6, 8, 5, 9],
  [12, -0.5, -6.4, 9, 4.6, 9],
  [-16.5, -0.9, -7, 7, 3.4, 8],
  [18, -1, -8, 7, 3.2, 7],
  // Fallen blocks at its foot.
  [-8.4, 0, 1.2, 2.2, 1.7, 1.9],
  [8.9, -0.1, 1.6, 2.6, 1.6, 2],
  [-12.6, 0, 1.4, 1.5, 1.1, 1.4],
  [13.4, 0, 2.4, 1.7, 1.2, 1.5],
  [6.6, -0.1, 3.4, 0.9, 0.7, 0.8],
];

/** The hill of rock with the cave in it: great blocks round an opening, dark inside. */
function crag() {
  const g = outcrop(BLOCKS, detail, ["#cdbb98", "#6f5f49"]);
  // No daylight reaches in: darker the farther from the mouth.
  const [p, c] = [g.getAttribute("position"), g.getAttribute("color")];
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    if (Math.abs(x) > MOUTH.half + 0.8 || y > MOUTH.high + 0.7 || z < -9) continue;
    const k = mix(1, 0.05, smooth(-0.3, -2.4, z));
    c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k);
  }
  return g;
}

/** Each stone: where it lies when the mouth is shut and when it is open [x, z], and how big (metres from its middle). */
const STONES = [
  { shut: [-1.3, 1], open: [-6, 2.2], r: 1.4 },
  { shut: [1.35, 0.95], open: [6.2, 2.4], r: 1.4 },
  { shut: [0.05, 2.2], open: [-9, 4.4], r: 1.55 },
  { shut: [2.1, 3.1], open: [9.1, 4.6], r: 1.1 },
  { shut: [-2, 3.3], open: [-6.8, 6.4], r: 1 },
];
export const CAVE_STONES = STONES.length;
/** Men at each stone. */
export const AT_EACH = 2;

/** One stone at `k` (0 open, 1 shut): its middle over the ground and how far round it has rolled. */
export function stoneAt(i: number, k: number) {
  const { shut, open, r } = STONES[i];
  const [dx, dz] = [shut[0] - open[0], shut[1] - open[1]];
  const long = Math.hypot(dx, dz);
  return { x: open[0] + dx * k, z: open[1] + dz * k, r, way: [dx / long, dz / long] as [number, number], turn: (k * long) / r, metres: k * long };
}
/**
 * Where the `m`th man at a stone stands and which way he looks (a heading, 0 =
 * out of the cave): behind it as it is rolled over the mouth (`dir` 1); at
 * its outer side, pushing it along, as it is rolled away (`dir` -1: behind it
 * is the cave).
 */
export function pusherAt(i: number, m: number, k: number, dir: number) {
  const s = stoneAt(i, k);
  const [wx, wz] = [s.way[0] * dir, s.way[1] * dir];
  const heading = Math.atan2(wx, wz);
  if (dir < 0) {
    // Those of the inner stones wait till the outer ones are gone.
    const wait = i < 3 ? smooth(0.97, 1, k) * (2.6 - i * 0.4) : 0;
    const along = (m ? -0.75 : 0.15) * s.r;
    return { x: s.x + wx * along, z: s.z + s.r + 0.45 + wait, heading: heading * 0.8, metres: s.metres };
  }
  const [back, aside] = [s.r * 0.86 + 0.42, (m ? 1 : -1) * (0.3 + 0.12 * s.r)];
  return { x: s.x - wx * back - wz * aside, z: s.z - wz * back + wx * aside, heading, metres: s.metres };
}

export function createCave(rock: THREE.Material) {
  const hill = new THREE.Mesh(crag(), rock);
  // Each loose block's corners in the hill's one mesh (an icosahedron cut so fine has so many), and how far down it lies now.
  let first = 0;
  const loose = BLOCKS.map(([x, , z], n) => {
    const from = first;
    first += 60 * (detail(n) + 1) ** 2;
    return { x, z, from, until: first, down: 0 };
  }).slice(LOOSE);
  const dark = new THREE.Mesh(new THREE.PlaneGeometry(7, 5).translate(0, 1.6, -5.2), new THREE.MeshBasicMaterial({ color: "#070504" }));
  // Rounded by hand or by weather, no two alike.
  const stones = STONES.map(({ r }, i) => new THREE.Mesh(outcrop([[0, 0, 0, 2 * r, 1.9 * r, 1.85 * r]], () => 8, i % 2 ? ["#c4b18c", "#74634c"] : ["#d2c19d", "#7c6b53"]).rotateY(i * 1.3), rock));
  const meshes = [hill, dark, ...stones];
  for (const m of [hill, ...stones]) m.castShadow = m.receiveShadow = true;
  return {
    meshes,
    hill,
    dark,
    stones,
    /** Sets the loose blocks on the ground: `up` metres it lies over the mouth's at x, z. (They are few, and move only as finer ground comes.) */
    settle(up: (x: number, z: number) => number) {
      const p = hill.geometry.getAttribute("position") as THREE.BufferAttribute;
      for (const b of loose) {
        const now = up(b.x, b.z);
        if (Math.abs(now - b.down) < 0.03) continue;
        for (let i = b.from; i < b.until; i++) p.setY(i, p.getY(i) + now - b.down);
        b.down = now;
        p.needsUpdate = true;
      }
    },
    dispose() {
      for (const m of meshes) m.geometry.dispose();
      dark.material.dispose();
      rock.dispose();
    },
  };
}
export type Cave = ReturnType<typeof createCave>;
