// Great hailstones coming down on all sides of the camera (Josué 10:11): the
// weather's own hail (webgpu/weather.ts) is of a common size and shows only
// close by. A pure function of the second, one draw.
import * as THREE from "three";
import { METER } from "./units";
import { Pictures, softDot } from "./signs";

const hash = (i: number, k: number) => (((Math.sin(i * 127.1 + k * 311.7) * 43758.5453) % 1) + 1) % 1;
/** Round the camera: how many, over how many metres across and high, how big each and how fast it falls. */
const LAYERS = [
  { count: 260, across: 26, high: 16, wide: 0.055, long: 0.42, fast: 19, seen: 0.9 },
  { count: 420, across: 74, high: 34, wide: 0.1, long: 0.8, fast: 22, seen: 0.8 },
  { count: 520, across: 230, high: 80, wide: 0.26, long: 2, fast: 25, seen: 0.6 },
];
const wrap = (p: number, c: number, size: number) => c + (((((p - c) / size + 0.5) % 1) + 1) % 1) * size - size / 2;

export function createHailFall(camera: THREE.Camera) {
  const pictures = new Pictures(LAYERS.reduce((n, l) => n + l.count, 0), softDot(), false, 6, camera);
  const lean = new THREE.Vector3(-0.17, 1, 0.06).normalize();
  const origin = new THREE.Vector3();
  return {
    mesh: pictures.mesh,
    /** `amount` 0-1 of it at second t, near `at` (world units). */
    at(t: number, amount: number, at: THREE.Vector3) {
      pictures.begin(origin.copy(at));
      if (amount > 0) {
        const e = camera.matrixWorld.elements;
        const [cx, cy, cz] = [e[12] - at.x, e[13] - at.y, e[14] - at.z].map((v) => v / METER);
        LAYERS.forEach((l, k) => {
          for (let i = 0; i < l.count; i++) {
            const n = i + k * 1000;
            if (hash(n, 1) > amount) continue;
            const fallen = t * l.fast * (0.85 + 0.3 * hash(n, 2));
            const x = wrap(hash(n, 3) * l.across + fallen * 0.17, cx, l.across);
            const y = wrap(hash(n, 4) * l.high - fallen, cy, l.high);
            const z = wrap(hash(n, 5) * l.across - fallen * 0.06, cz, l.across);
            const far = Math.hypot(x - cx, y - cy, z - cz);
            // Not in the lens, and none that comes or goes at the edge of its box.
            const seen = l.seen * THREE.MathUtils.smoothstep(far, 2.2, 4) * (1 - THREE.MathUtils.smoothstep(far, l.across * 0.36, l.across * 0.5));
            const size = 0.75 + 0.6 * hash(n, 6);
            pictures.put(x, y, z, l.wide * size, l.long * size, [0.86, 0.9, 0.94], seen, 0, lean);
          }
        });
      }
      pictures.end();
    },
    clear() {
      pictures.mesh.visible = false;
    },
    dispose: () => pictures.dispose(),
  };
}
