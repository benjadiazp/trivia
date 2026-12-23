// Elim's oasis: "12 manantiales y 70 palmeras", and Israel camped there by
// the water (Éxodo 15:27). The numbers are the account's; where each palm and
// spring stood, and how the pools looked, is an illustration.
import * as THREE from "three";
import { METER } from "./units";
import { rng } from "./campLayout";
import type { ModelInstance } from "./models";

export const PALMS = 70;
export const SPRINGS = 12;

type Spring = { e: number; s: number; r: number };
/** Where the springs and palms are, in metres east and south of the camp's middle: always the same. */
function plan() {
  const random = rng(1527);
  const springs: Spring[] = [];
  // The springs come up along a bend of the wadi's bed, a little to either side.
  for (let i = 0; i < SPRINGS; i++) {
    const u = (i + 0.5) / SPRINGS - 0.5;
    springs.push({ e: u * 116 + (random() - 0.5) * 5, s: Math.sin(u * 116 * OASIS_BEND) * 24 + (i % 2 ? 1 : -1) * (5 + random() * 7), r: 1.6 + random() * 1.7 });
  }
  const palms: { e: number; s: number; yaw: number; size: number }[] = [];
  // The palms crowd round the water, each with room for its trunk.
  for (let k = 0; palms.length < PALMS; k++) {
    const by = springs[k % SPRINGS];
    const a = random() * Math.PI * 2;
    const d = by.r + 3 + random() ** 1.6 * 15;
    const e = by.e + Math.cos(a) * d;
    const s = by.s + Math.sin(a) * d;
    if (springs.some((q) => Math.hypot(q.e - e, q.s - s) < q.r + 2.4) || palms.some((p) => Math.hypot(p.e - e, p.s - s) < 4.2)) continue;
    palms.push({ e, s, yaw: random() * Math.PI * 2, size: 0.62 + random() * 0.5 });
  }
  return { springs, palms };
}
let made: ReturnType<typeof plan> | null = null;
const oasis = () => (made ??= plan());

/** The bed the springs come up along bends as a sine: radians a metre east. */
export const OASIS_BEND = 5.2 / 116;
/** How green the ground is there (0-1), `e`, `s` metres from the camp's middle: as webgpu/ground.ts paints it, without its ragged edge. */
export const oasisGreen = (e: number, s: number) => (Math.abs(e) > 90 || Math.abs(s) > 70 ? 0 : 1 - THREE.MathUtils.smoothstep(Math.max(Math.abs(s - Math.sin(e * OASIS_BEND) * 24), Math.abs(e) - 44), 12, 34));

/** Whether a point (metres from the camp's middle) is in a pool or on its bank. */
export const inSpring = (e: number, s: number) => oasis().springs.some((q) => Math.hypot(q.e - e, q.s - s) < q.r + 1.5);
export const springs = () => oasis().springs;

/** The 70 palms, on the ground given (world x, z). */
export function oasisPalms(world: (e: number, s: number) => [number, number], ground: (x: number, z: number) => number): ModelInstance[] {
  return oasis().palms.map((p) => {
    const [x, z] = world(p.e, p.s);
    // A little into the ground, so no root stands clear of a slope.
    return { model: "date-palm", position: new THREE.Vector3(x, ground(x, z) - 0.15 * METER, z), yaw: p.yaw, scale: p.size };
  });
}

const AT_THE_WATER = ["water-carrier", "israelite-woman", "israelite-child", "water-carrier", "israelite-man", "israelite-elder", "israelite-woman"];
/** Those who have come to the springs: two to four at each, facing the water. */
export function oasisPeople(world: (e: number, s: number) => [number, number], ground: (x: number, z: number) => number): ModelInstance[] {
  const random = rng(152);
  const list: ModelInstance[] = [];
  for (const q of oasis().springs) {
    let a = random() * Math.PI * 2;
    for (let k = 2 + Math.floor(random() * 3); k > 0; k--) {
      a += 0.7 + random() * 1.1;
      const d = q.r * 1.2 + 0.9 + random() * 0.8;
      const e = q.e + Math.cos(a) * d;
      const s = q.s + Math.sin(a) * d;
      if (oasis().palms.some((p) => Math.hypot(p.e - e, p.s - s) < 0.9)) continue;
      const [x, z] = world(e, s);
      list.push({ model: AT_THE_WATER[list.length % AT_THE_WATER.length], position: new THREE.Vector3(x, ground(x, z), z), yaw: Math.atan2(-Math.cos(a), -Math.sin(a)) + (random() - 0.5) * 0.9, scale: 0.95 + random() * 0.1 });
    }
  }
  return list;
}

const AROUND = 28;
/**
 * The 12 pools: level water a hand under the highest ground round it, held by
 * a bank of damp earth that runs out onto the sand. In metres from the camp's
 * middle (x east, y up, z south), to be scaled by METER.
 */
export function springMeshes(ground: (e: number, s: number) => number) {
  const water: number[] = [];
  const bank: number[] = [];
  const colors: number[] = [];
  const damp = new THREE.Color("#4a3a26");
  const green = new THREE.Color("#5d6a33");
  const sand = new THREE.Color("#a98a5e");
  const tone = new THREE.Color();
  for (const [n, q] of oasis().springs.entries()) {
    // An uneven shore: no two pools alike.
    const shore = (k: number) => q.r * (1 + 0.16 * Math.sin((k / AROUND) * Math.PI * 4 + n * 1.7) + 0.09 * Math.sin((k / AROUND) * Math.PI * 10 + n * 2.9));
    const at = (k: number, r: number): [number, number] => {
      const a = ((k % AROUND) / AROUND) * Math.PI * 2;
      return [q.e + Math.cos(a) * r, q.s + Math.sin(a) * r];
    };
    let top = -Infinity;
    for (let k = 0; k < AROUND; k++) top = Math.max(top, ground(...at(k, shore(k) + 0.3)));
    const level = top + 0.02;
    // Rings of the bank: under the water, its lip, its foot out on the sand.
    const rings: [number, (e: number, s: number) => number, THREE.Color, THREE.Color][] = [
      [-0.35, () => level - 0.25, damp, damp],
      [0.12, () => level + 0.05, damp, green],
      [0.75, (e, s) => Math.max(ground(e, s) + 0.03, level - 0.06), green, damp],
      [1.9, (e, s) => ground(e, s) - 0.06, sand, sand],
    ];
    const vertex = (k: number, i: number) => {
      const [out, height, a, b] = rings[i];
      const [e, s] = at(k, shore(k) + out);
      bank.push(e, height(e, s), s);
      tone.copy(a).lerp(b, 0.5 + 0.5 * Math.sin((k % AROUND) * 2.3 + n + i));
      colors.push(tone.r, tone.g, tone.b);
    };
    for (let k = 0; k < AROUND; k++) {
      const [e0, s0] = at(k, shore(k) + 0.05);
      const [e1, s1] = at(k + 1, shore(k + 1) + 0.05);
      water.push(q.e, level, q.s, e1, level, s1, e0, level, s0);
      for (let i = 0; i < rings.length - 1; i++) for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) vertex((k + a) % AROUND, i + b);
    }
  }
  const mesh = (points: number[], tint?: number[]) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
    if (tint) g.setAttribute("color", new THREE.Float32BufferAttribute(tint, 3));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  };
  return { water: mesh(water), bank: mesh(bank, colors) };
}
