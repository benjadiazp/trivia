// The fire that fell on Elías's altar (1 Reyes 18:38) and the trench round it;
// and the flames of the thorn bush, drawn the same way.
//
// Told by the text: the fire fell, it devoured the offering, the wood, the
// stones and the dust, and licked up the water of the trench. That it came as
// a twisting stream, and a round trench close by the altar, is how the
// publications picture it (lfb/2020/469); Perspicacia («Elías») thinks the
// trench was perhaps some 32 m a side, and at that size it was only a thin
// line behind him. Nobody is seen digging it.
//
// Everything is a function of the step's second, so a paused step shows it too.
import * as THREE from "three";
import { Pictures, tongue } from "./signs";

const smooth = THREE.MathUtils.smoothstep;
const hash = (i: number, k: number) => (((Math.sin(i * 127.1 + k * 311.7) * 43758.5453) % 1) + 1) % 1;

/** How far from the altar the middle of the trench runs (metres). */
export const TRENCH = 3.05;
/** The stream: when it falls, when it is spent. It comes down from out of the picture. */
const FALL = { from: 11.35, there: 11.75, thins: 12.9, gone: 14.2 };
const TOP = 78;
const FLAME = [1.75, 0.5, 0.07];
const HEART = [2.1, 1.2, 0.34];
const STREAKS = 190;
const ROUND = 13;
const LICKS = 26;

export function createAltarFire(camera: THREE.Camera) {
  const pictures = new Pictures(STREAKS + ROUND * 4 + LICKS, tongue(), "covers", 6, camera);
  const axis = new THREE.Vector3();
  const lay = (t: number, unit: number, origin: THREE.Vector3) => {
    pictures.begin(origin, unit);
    // Down to where it has come, and at last up to where it still is.
    const foot = TOP * (1 - smooth(t, FALL.from, FALL.there));
    const head = TOP * (1.15 - 1.15 * smooth(t, FALL.thins, FALL.gone));
    const alive = t > FALL.from && t < FALL.gone;
    if (alive)
      for (let i = 0; i < STREAKS; i++) {
        // The last ones are the heart of it, drawn over the rest.
        const inner = i > STREAKS * 0.68;
        const y = TOP * (1 - ((hash(i, 1) + t * (0.62 + 0.12 * hash(i, 2))) % 1));
        const seen = smooth(y, foot - 2, foot + 5) * (1 - smooth(y, head - 9, head)) * (0.75 + 0.25 * Math.sin(t * 19 + i * 4));
        // Three strands wound round one another, wider as it goes up.
        const a = (i % 3) * 2.094 + y * 0.17 + t * 2.4 + 0.5 * hash(i, 3);
        const wide = (0.35 + 0.045 * y) * (inner ? 0.6 : 0.75 + 0.5 * hash(i, 4)) * (1 + 0.2 * Math.sin(y * 0.4 + t * 6));
        // The whole of it sways.
        const sway = 0.02 * y * Math.sin(y * 0.09 - t * 3.1);
        const turn = 0.17 * wide;
        axis.set(-Math.sin(a) * turn + 0.12 * (hash(i, 5) - 0.5), 1, Math.cos(a) * turn + 0.12 * (hash(i, 6) - 0.5)).normalize();
        const long = (inner ? 9 : 6) + 6 * hash(i, 7);
        const w = (inner ? 0.45 + 0.018 * y : 1 + 0.035 * y) + 0.6 * hash(i, 8);
        pictures.put(Math.cos(a) * wide + sway, y + long * 0.3, Math.sin(a) * wide + sway * 0.6, w, long, inner ? HEART : FLAME, seen * (inner ? 0.5 : 0.6), 0, axis);
      }
    // Where it strikes, all round the altar and over it.
    const burns = smooth(t, FALL.there - 0.12, FALL.there + 0.35) * (1 - smooth(t, 13.1, 14.3));
    for (let i = 0; i < ROUND; i++) {
      const a = i * 2.4;
      const r = 0.25 + 1.25 * Math.sqrt(i / ROUND);
      const h = (3.6 - 1.1 * r + 1.2 * hash(i, 11)) * burns;
      for (let k = 0; k < 4; k++) {
        const own = h * (k === 3 ? 0.42 : 0.55 + 0.45 * hash(i * 4 + k, 12)) * (0.78 + 0.22 * Math.sin(t * (9 + k * 2.7) + i * 5));
        const [ox, oz] = [Math.cos(a + k * 2.1) * 0.35, Math.sin(a + k * 2.1) * 0.35];
        axis.set(0.22 * Math.sin(t * 5 + i * 3 + k) + Math.cos(a) * 0.16, 1, 0.22 * Math.cos(t * 4.3 + i * 2 + k) + Math.sin(a) * 0.16).normalize();
        pictures.put(Math.cos(a) * r + ox, own * 0.38 + 0.1, Math.sin(a) * r + oz, own * 0.42, own, k === 3 ? HEART : FLAME, burns * 0.7, 0, axis);
      }
    }
    // It licks up the water.
    const licks = smooth(t, 12.1, 12.5) * (1 - smooth(t, 13, 13.6));
    for (let i = 0; i < LICKS; i++) {
      const a = (i / LICKS) * Math.PI * 2 + 0.2 * hash(i, 21);
      const h = (0.6 + 0.6 * hash(i, 22)) * licks * (0.7 + 0.3 * Math.sin(t * 12 + i * 3));
      axis.set(0.25 * Math.sin(t * 6 + i * 2), 1, 0.25 * Math.cos(t * 5 + i)).normalize();
      pictures.put(Math.cos(a) * TRENCH, rim(a) + 0.15 + h * 0.38, Math.sin(a) * TRENCH, h * 0.5, h, FLAME, licks * 0.6, 0, axis);
    }
    pictures.end();
  };

  // --- The trench: the earth thrown up on both sides of it, and its water -------------
  const AROUND = 144;
  /** Across it: how far from its middle, how high over the ground (metres), and how much the earth there was dug. */
  const ACROSS: [number, number, number][] = [[-0.95, 0, 0], [-0.7, 0.1, 0.2], [-0.5, 0.24, 0.5], [-0.38, 0.22, 0.8], [-0.29, 0.03, 1], [0.29, 0.03, 1], [0.4, 0.24, 0.8], [0.56, 0.28, 0.5], [0.8, 0.13, 0.2], [1.1, 0, 0]];
  const strip = (cells: number) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array((AROUND + 1) * (cells + 1) * 3), 3));
    g.setAttribute("color", new THREE.BufferAttribute(new Float32Array((AROUND + 1) * (cells + 1) * 4).fill(1), 4));
    const index: number[] = [];
    for (let i = 0; i < AROUND; i++)
      for (let k = 0; k < cells; k++) {
        const v = i * (cells + 1) + k;
        index.push(v, v + cells + 1, v + 1, v + 1, v + cells + 1, v + cells + 2);
      }
    g.setIndex(index);
    return g;
  };
  const earthMaterial = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true });
  const waterMaterial = new THREE.MeshPhongMaterial({ color: "#56696a", specular: "#4d5a5c", shininess: 90, transparent: true, opacity: 0.9 });
  const earth = new THREE.Mesh(strip(ACROSS.length - 1), earthMaterial);
  const water = new THREE.Mesh(strip(1), waterMaterial);
  earth.receiveShadow = water.receiveShadow = true;
  /** The ground under it, over the altar's, by the angle: read when it is laid. */
  const under = new Float32Array(AROUND + 1);
  const rim = (a: number) => under[Math.round((((a / (Math.PI * 2)) % 1) + 1) % 1 * AROUND)];
  let laid = NaN;
  const dig = (t: number, unit: number, origin: THREE.Vector3, ground: (x: number, z: number) => number) => {
    const over = (x: number, z: number) => (ground(origin.x + x * unit, origin.z + z * unit) - origin.y) / unit;
    const at = (i: number) => ((i % AROUND) / AROUND) * Math.PI * 2;
    let sum = 0;
    for (let i = 0; i <= AROUND; i++) sum += under[i] = over(Math.cos(at(i)) * TRENCH, Math.sin(at(i)) * TRENCH);
    if (!(Math.abs(sum - laid) < 0.05)) {
      laid = sum;
      const [p, c, w] = [earth.geometry.getAttribute("position"), earth.geometry.getAttribute("color"), water.geometry.getAttribute("position")];
      const [dry, dug] = [new THREE.Color("#a98c60"), new THREE.Color("#6b5033")];
      const paint = new THREE.Color();
      for (let i = 0; i <= AROUND; i++) {
        const a = at(i);
        const n = i % AROUND;
        ACROSS.forEach(([out, up, deep], k) => {
          const r = TRENCH + out + (deep ? 0.07 * Math.sin(n * 1.9 + k * 2) * (1 - deep) : 0.12 * Math.sin(n * 0.9 + k));
          const [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
          const v = i * ACROSS.length + k;
          p.setXYZ(v, x, over(x, z) + up * (up > 0.08 ? 0.8 + 0.4 * hash(n * 11 + k, 31) : 1), z);
          paint.copy(dry).lerp(dug, deep).multiplyScalar(0.85 + 0.3 * hash(n * 11 + k, 32));
          c.setXYZW(v, paint.r, paint.g, paint.b, deep ? 1 : 0);
        });
        for (const k of [0, 1]) {
          const r = TRENCH + (k ? 0.36 : -0.36);
          // (It lies along the slope: held level in reaches behind little
          // dams, the ground is so steep here that they stood like a ladder's rungs.)
          w.setXYZ(i * 2 + k, Math.cos(a) * r, under[i] + 0.16, Math.sin(a) * r);
        }
      }
      for (const m of [earth, water]) {
        m.geometry.getAttribute("position").needsUpdate = m.geometry.getAttribute("color").needsUpdate = true;
        m.geometry.computeVertexNormals();
        m.geometry.computeBoundingSphere();
      }
    }
    // Dug while the stones go up (18:32), filled (18:35), licked dry (18:38).
    const done = smooth(t, 7, 9);
    const fill = smooth(t, 9.2, 11) * (1 - smooth(t, 12.3, 13.3));
    earth.visible = done > 0;
    water.visible = fill > 0.01;
    for (const m of [earth, water]) {
      m.position.copy(origin);
      m.scale.setScalar(unit);
    }
    earth.position.y -= 0.3 * (1 - done) * unit;
    water.position.y -= 0.15 * (1 - fill) * unit;
    waterMaterial.opacity = 0.9 * Math.min(1, fill * 3);
  };

  const meshes = [earth, water, pictures.mesh];
  return {
    meshes,
    /** The altar at `origin`, a metre of the scene `unit` long. */
    at(t: number, unit: number, origin: THREE.Vector3, ground: (x: number, z: number) => number) {
      dig(t, unit, origin, ground);
      lay(t, unit, origin);
    },
    /**
     * The thorn bush in flames and not consumed (Éxodo 3:2): tongues that
     * stand up out of its branches. The particles of vfx.ts alone, small
     * and few, were loose petals over it.
     */
    bush(t: number, unit: number, origin: THREE.Vector3) {
      pictures.begin(origin, unit);
      for (let i = 0; i < 34; i++) {
        const a = i * 2.4;
        const r = 0.92 * Math.sqrt((i + 0.5) / 34);
        // Rooted lower at its sides, and shorter there.
        const root = 1.25 - 0.75 * r * r + 0.25 * (hash(i, 41) - 0.5);
        for (let k = 0; k < 3; k++) {
          // Each licks up, thins and starts again.
          const life = (t * (0.9 + 0.5 * hash(i * 3 + k, 42)) + hash(i * 3 + k, 43)) % 1;
          const seen = smooth(life, 0, 0.25) * (1 - smooth(life, 0.55, 1));
          const inner = k === 2;
          const h = (0.55 + 0.75 * hash(i * 3 + k, 44)) * (1.15 - 0.5 * r) * (0.55 + 0.6 * life) * (inner ? 0.55 : 1);
          axis.set(0.16 * Math.sin(t * 4.1 + i * 3 + k) - Math.cos(a) * r * 0.22, 1, 0.16 * Math.cos(t * 3.7 + i * 2 + k) - Math.sin(a) * r * 0.22).normalize();
          pictures.put(Math.cos(a) * r + 0.12 * (hash(i * 3 + k, 45) - 0.5), root + 0.35 * life + h * 0.36, Math.sin(a) * r + 0.12 * (hash(i * 3 + k, 46) - 0.5), h * 0.36, h, inner ? HEART : FLAME, seen * (inner ? 0.6 : 0.62), 0, axis);
        }
      }
      pictures.end();
    },
    dispose() {
      pictures.dispose();
      for (const m of [earth, water]) m.geometry.dispose();
      earthMaterial.dispose();
      waterMaterial.dispose();
    },
  };
}
