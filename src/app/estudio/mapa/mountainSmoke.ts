// «Todo el monte Sinaí humeaba porque Jehová había bajado sobre él en fuego.
// El humo subía como el humo de un horno» (Éxodo 19:18). Used by tales.ts.
//
// Told by the text: the smoke of the whole mountain and the fire on it, the
// thick cloud (19:16). Ours: how high they are and their colours.
//
// A pure function of the step's second. As loose particles it was there only
// after some seconds of playing, and by then had drifted off over the summit,
// which was left bare with its smoke cut off above it.
import * as THREE from "three";
import { Pictures, softDot, tongue } from "./signs";
import { cloudPuff } from "./tableau";

const smooth = THREE.MathUtils.smoothstep;
const mix = THREE.MathUtils.lerp;
const hash = (i: number, k: number) => (((Math.sin(i * 127.1 + k * 311.7) * 43758.5453) % 1) + 1) % 1;

const PUFFS = 96;
const FLAMES = 46;
const FLAME = [1.75, 0.5, 0.07];
const HEART = [2.1, 1.2, 0.34];

export function createMountainSmoke(camera: THREE.Camera) {
  const flames = new Pictures(FLAMES, tongue(), "covers", 5, camera);
  const smoke = new Pictures(PUFFS, cloudPuff(), false, 4, camera);
  const shine = new Pictures(3, softDot(), true, 6, camera);
  const all = [flames, smoke, shine];
  const axis = new THREE.Vector3();
  return {
    meshes: all.map((p) => p.mesh),
    /** `top`: the summit (world units); `up`: metres the ground lies over it (under: less than 0) at so many metres east and south of it; `on`: how much of it there is (0-1). */
    at(t: number, top: THREE.Vector3, up: (x: number, z: number) => number, on: number) {
      for (const p of all) p.begin(top);
      for (let i = 0; i < PUFFS; i++) {
        // Two of three wrap the summit; the others come out of the slopes under it.
        const slopes = i % 3 === 2;
        const a = i * 2.4 + 0.02 * t;
        const r = slopes ? mix(170, 430, hash(i, 1)) : 240 * Math.sqrt(hash(i, 1));
        const [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
        const life = (hash(i, 2) + t * (0.026 + 0.018 * hash(i, 3))) % 1;
        const rise = (slopes ? 190 : 430) * life ** 0.85;
        const size = (slopes ? 125 : 165) * (0.8 + 0.5 * hash(i, 4)) * (1 + 1.2 * life);
        const seen = smooth(life, 0, 0.12) * (1 - smooth(life, 0.6, 1)) * (slopes ? 0.66 : 0.88);
        // Lit from under by the fire, grey where the day reaches it.
        const [grey, warm] = [mix(0.13, 0.34, life) + 0.06 * hash(i, 5), slopes ? 0 : 0.5 * (1 - smooth(life, 0, 0.3))];
        smoke.put(x * 1.12 + 90 * life ** 1.5, up(x, z) + size * 0.32 + rise, z * 1.12 - 50 * life, size * 1.25, size, [grey + 0.62 * warm, grey * 0.97 + 0.2 * warm, grey * 0.94 + 0.03 * warm], seen * on, (hash(i, 6) - 0.5) * 1.2 + 0.05 * t * (hash(i, 7) - 0.5));
      }
      for (let i = 0; i < FLAMES; i++) {
        const [a, r] = [i * 2.4, 105 * Math.sqrt((i + 0.5) / FLAMES)];
        const [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
        const high = mix(120, 50, r / 105) * (0.7 + 0.3 * Math.sin(t * (2.2 + hash(i, 8)) + i * 3)) * (0.7 + 0.6 * hash(i, 9));
        axis.set(0.18 * Math.sin(t * 1.3 + i * 2), 1, 0.18 * Math.cos(t * 1.1 + i)).normalize();
        flames.put(x, up(x, z) + high * 0.36, z, high * 0.44, high, i % 3 ? FLAME : HEART, 0.62 * on, 0, axis);
      }
      const pulse = 1 + 0.05 * Math.sin(t * 2.3) + 0.03 * Math.sin(t * 5.1);
      for (const [y, size, alpha] of [[30, 520, 0.2], [120, 420, 0.14], [20, 240, 0.2]]) shine.put(0, y, 0, size * pulse, size * pulse, [1, 0.42, 0.12], alpha * on);
      for (const p of all) p.end();
    },
    clear() {
      for (const p of all) p.mesh.visible = false;
    },
    dispose() {
      for (const p of all) p.dispose();
    },
  };
}
