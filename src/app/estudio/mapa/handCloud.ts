// «Una nube pequeña, como la mano de un hombre, está subiendo del mar»
// (1 Reyes 18:44), and how it grows till «los cielos se oscurecieron con
// nubes» (18:45). Used by tales.ts: a pure function of the step's second.
//
// Heaped above and flat below, as such clouds are; how fast it grows and
// where over the sea it stands are ours.
import * as THREE from "three";
import { Pictures } from "./signs";
import { cloudPuff } from "./tableau";

const smooth = THREE.MathUtils.smoothstep;
const mix = THREE.MathUtils.lerp;
const hash = (i: number, k: number) => (((Math.sin(i * 127.1 + k * 311.7) * 43758.5453) % 1) + 1) % 1;

const PUFFS = 150;
/** When it comes up out of the sea, and when it has begun to grow and covers the sky. */
export const HAND_CLOUD = { up: [7.4, 10.4], grows: [9.6, 16.4] } as const;

/** Its middle at t: `along` the way from where it rose to those who look (0-1), and metres over the sea. */
export function cloudAt(t: number) {
  const grown = smooth(t, HAND_CLOUD.grows[0], HAND_CLOUD.grows[1]);
  return { along: 0.72 * grown ** 1.6, high: mix(330, 830, smooth(t, ...HAND_CLOUD.up)) + 1500 * grown ** 1.4, wide: mix(520, 1000, smooth(t, ...HAND_CLOUD.up)) * (1 + 11 * grown ** 1.7), grown };
}

export function createHandCloud(camera: THREE.Camera) {
  const pictures = new Pictures(PUFFS, cloudPuff(), false, 4, camera);
  const origin = new THREE.Vector3();
  return {
    mesh: pictures.mesh,
    /** `from`: over the sea where it rises; `to`: over those who look at it (world units, at sea level). */
    at(t: number, from: readonly [number, number], to: readonly [number, number]) {
      const { along, high, wide, grown } = cloudAt(t);
      const there = smooth(t, HAND_CLOUD.up[0], HAND_CLOUD.up[0] + 1.2);
      origin.set(mix(from[0], to[0], along), 0, mix(from[1], to[1], along));
      pictures.begin(origin);
      // Across the way they look, and along it.
      const [dx, dz] = [to[0] - from[0], to[1] - from[1]];
      const far = Math.hypot(dx, dz) || 1;
      const [ax, az] = [dz / far, -dx / far];
      for (let i = 0; i < PUFFS; i++) {
        // The back and the top first, so that the dark base is drawn over them.
        const v = 1 - (i + 0.5) / PUFFS;
        const heap = v ** 1.25;
        const reach = Math.sqrt(1 - heap ** 1.7) * (0.8 + 0.35 * hash(Math.floor(i / 3), 5));
        const u = (((i * 0.618) % 1) * 2 - 1) * reach;
        // Not one dome but a few heads, one higher than the others.
        const head = 0.8 + 0.14 * Math.cos((u - 0.2) * 5.2) + 0.08 * Math.cos(u * 11 + 1);
        const size = wide * (0.22 + 0.15 * hash(i, 2)) * (1 - 0.3 * heap);
        const y = high + wide * 0.3 * heap * head + size * 0.12;
        const side = u * wide * 0.5;
        const deep = (hash(i, 3) - 0.5) * wide * 0.3;
        // Light at the top, slate under it; all of it to rain grey as it grows.
        const lit = 0.46 + 0.4 * heap + 0.08 * hash(i, 4);
        const dark = mix(lit, 0.17 + 0.13 * heap, smooth(grown, 0.05, 0.8));
        pictures.put(ax * side - (dx / far) * deep, y, az * side - (dz / far) * deep, size * 1.6, size, [dark, dark * 1.01, dark * 1.05], 0.8 * there, (hash(i, 6) - 0.5) * 0.8 + 0.03 * t * (hash(i, 7) - 0.5));
      }
      pictures.end();
    },
    clear() {
      pictures.mesh.visible = false;
    },
    dispose: () => pictures.dispose(),
  };
}
