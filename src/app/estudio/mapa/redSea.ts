// What the crossing of the Red Sea shows (story.ts `partSea`, `pillar`): the
// water piled up on both sides and the pillar of fire.
//
// Told by the text: the waters were a wall at their right and at their left
// (Éxodo 14:22, 29), they stood like a dam and the surging waters were
// congealed (15:8); the pillar went behind them, between the Egyptians and
// Israel, and lit up the night for one side (14:19, 20). Ours: how high, how
// the water runs down it, the flames' colours.
//
// Sizes are in metres for people 1.8 m tall, whatever size the step draws
// them. A pure function of the step's second, so a paused step shows it too.
import * as THREE from "three";
import { setStoryFill } from "./sky";
import { Pictures, softDot, tongue } from "./signs";

const TAU = Math.PI * 2;
const smooth = THREE.MathUtils.smoothstep;
const hash = (i: number, k: number) => (((Math.sin(i * 127.1 + k * 311.7) * 43758.5453) % 1) + 1) % 1;

/** The wall's height, and its shape across: how far out (metres) and how high (of 1), from its foot in the dry way, over its crest, down to the sea behind. */
const HIGH = 13;
const ACROSS: [out: number, up: number][] = [[0.9, -0.03], [0.5, 0.06], [0.2, 0.16], [0, 0.28], [0, 0.4], [0.15, 0.52], [0.35, 0.64], [0.45, 0.75], [0.35, 0.85], [0.05, 0.93], [0, 0.98], [0.5, 1.01], [1.6, 0.99], [4, 0.86], [8, 0.62], [14, 0.34], [22, 0.12], [30, -0.02]];
const ALONG = 150;
const FACE = 12;

/** Water running down: ripples (a normal map) and its foam (a colour), tiling. */
function runningWater() {
  const S = 128;
  const h = new Float32Array(S * S);
  const waves = Array.from({ length: 24 }, (_, i) => ({ kx: Math.round((hash(i, 1) - 0.5) * 26), ky: Math.round((hash(i, 2) - 0.5) * 11), p: hash(i, 3) * TAU, a: 0.4 + hash(i, 4) }));
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const [u, v] = [(x / S) * TAU, (y / S) * TAU];
      let sum = 0;
      // Bent along its way, so that no line of it is straight.
      const [bu, bv] = [0.5 * Math.sin(v * 2 + 1) + 0.25 * Math.sin(v * 5), 0.4 * Math.sin(u * 3)];
      for (const w of waves) sum += (w.a * Math.sin(w.kx * (u + bu) + w.ky * (v + bv) + w.p)) / (3 + Math.hypot(w.kx, w.ky) * 0.35);
      h[y * S + x] = sum;
    }
  const at = (x: number, y: number) => h[((y + S) % S) * S + ((x + S) % S)];
  const bumps = new Uint8Array(S * S * 4);
  const foam = new Uint8Array(S * S * 4);
  const n = new THREE.Vector3();
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const o = (y * S + x) * 4;
      n.set((at(x - 1, y) - at(x + 1, y)) * 1.1, (at(x, y - 1) - at(x, y + 1)) * 1.1, 1).normalize();
      bumps.set([(n.x * 0.5 + 0.5) * 255, (n.y * 0.5 + 0.5) * 255, (n.z * 0.5 + 0.5) * 255, 255], o);
      // Foam in torn threads on the backs of the waves, and the light of the water between.
      const crest = THREE.MathUtils.smoothstep(at(x, y), 0.75, 1.5) * THREE.MathUtils.smoothstep(at(x * 3 + 17, y + 40), -0.2, 0.9);
      const body = 0.6 + 0.09 * Math.tanh(at(x, y));
      const k = Math.min(1, body + 0.36 * crest);
      foam.set([k * (0.9 + 0.1 * crest) * 255, k * 255, k * 255, 255], o);
    }
  const texture = (data: Uint8Array<ArrayBuffer>, colour: boolean) => {
    const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 8;
    if (colour) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  };
  return { bumps: texture(bumps, false), foam: texture(foam, true) };
}

const FLAME = [1.75, 0.5, 0.07];
const HEART = [2.1, 1.2, 0.34];
const STREAKS = 230;
const LICKS = 34;
/** How tall the pillar is. (The Bible does not say.) */
export const PILLAR = 27;

export type RedSea = ReturnType<typeof createRedSea>;
export function createRedSea(camera: THREE.Camera) {
  const water = runningWater();
  const skin = new THREE.MeshStandardMaterial({ vertexColors: true, map: water.foam, normalMap: water.bumps, normalScale: new THREE.Vector2(0.42, 0.42), roughness: 0.34, metalness: 0, emissive: "#0b5468", emissiveMap: water.foam, emissiveIntensity: 0.75, side: THREE.DoubleSide });
  const w = ACROSS.length;
  const walls = [-1, 1].map((side) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array((ALONG + 1) * w * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("color", new THREE.BufferAttribute(new Float32Array((ALONG + 1) * w * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array((ALONG + 1) * w * 2), 2));
    const index: number[] = [];
    for (let i = 0; i < ALONG; i++)
      for (let j = 0; j < w - 1; j++) {
        const a = i * w + j;
        index.push(...(side < 0 ? [a, a + w, a + 1, a + 1, a + w, a + w + 1] : [a, a + 1, a + w, a + 1, a + w + 1, a + w]));
      }
    g.setIndex(index);
    const mesh = new THREE.Mesh(g, skin);
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    return { side, mesh };
  });
  const [deep, mid, thin, white, warm] = ["#063a57", "#0b6d92", "#4fc3d2", "#f2fbfa", "#ffb066"].map((h) => new THREE.Color(h));
  const c = new THREE.Color();

  const fire = new Pictures(STREAKS + LICKS, tongue(), "covers", 6, camera);
  const shine = new Pictures(8, softDot(), true, 5, camera);
  // Its light on the ground.
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: softDot(), color: "#ff9a45", transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  pool.renderOrder = 4;
  const objects = [...walls.map((x) => x.mesh), fire.mesh, shine.mesh, pool];
  for (const o of objects) o.visible = false;
  const axis = new THREE.Vector3();
  const light: [number, number, number] = [0, 0, 0];
  let lit = false;

  const api = {
    objects,
    /** The walls `open` of the way up (0-1), from `a` to `b` (world x, z), each `half` from the middle. `unit`: a metre as drawn. `fire`, `fireAt`: how much of the pillar there is and how far along it stands (0-1): its light on them. */
    walls(t: number, open: number, a: THREE.Vector2, b: THREE.Vector2, half: number, unit: number, fire: number, fireAt: number) {
      const long = a.distanceTo(b) / unit;
      const yaw = Math.atan2(b.x - a.x, b.y - a.y);
      water.bumps.offset.set(t * 0.012, t * 0.2);
      water.foam.offset.set(t * 0.012, t * 0.2);
      for (const { side, mesh } of walls) {
        mesh.visible = open > 0.01;
        if (!mesh.visible) continue;
        mesh.position.set((a.x + b.x) / 2, 0, (a.y + b.y) / 2);
        mesh.rotation.y = yaw;
        mesh.scale.setScalar(unit);
        const [p, k, uv] = ["position", "color", "uv"].map((n) => mesh.geometry.getAttribute(n) as THREE.BufferAttribute);
        for (let i = 0, n = 0; i <= ALONG; i++) {
          // (It rises out of the sea at both shores.)
          const u = i / ALONG;
          const z = (u - 0.5) * long;
          const ends = smooth(u, 0, 0.09) * (1 - smooth(u, 0.91, 1));
          const s = z + side * 37;
          const crest = 1 + 0.07 * Math.sin(s * 0.13 + 0.5 * t) + 0.045 * Math.sin(s * 0.41 - 0.9 * t) + 0.03 * Math.sin(s * 1.07 + 1.7 * t);
          const high = HIGH * crest * open * ends;
          const near = fire * Math.exp(-(((u - fireAt) * long) ** 2) / 900);
          for (let j = 0; j < w; j++, n++) {
            const [out, up] = ACROSS[j];
            const face = j <= FACE ? 1 : 0.4;
            // Folds that go up it and bulges that come down.
            const swell = face * (0.55 * Math.sin(s * 0.33 + up * 2.1 + 0.25 * t) + 0.32 * Math.sin(s * 0.83 - up * 4 + 0.8 * t) + 0.16 * Math.sin(s * 1.9 + up * 9 - 2.1 * t)) * Math.min(1, up * 4 + 0.3);
            p.setXYZ(n, side * (half / unit + 0.4 + out + swell), up * high + (up < 0 ? -0.1 : 0), z);
            uv.setXY(n, z / 10, (j <= FACE ? up * HIGH : HIGH + out) / 10);
            // Thin at the crest, the light comes through; white where it breaks.
            c.copy(deep).lerp(mid, smooth(up, 0.05, 0.55)).lerp(thin, (j <= FACE ? 0.75 : 0.2) * smooth(up, 0.5, 0.97));
            c.lerp(white, j >= 9 && j <= FACE ? 0.7 : j === 0 || j === 1 ? 0.45 : 0);
            c.lerp(warm, near * (j <= FACE ? 0.26 : 0.06));
            k.setXYZ(n, c.r * 1.7, c.g * 1.7, c.b * 1.7);
          }
        }
        p.needsUpdate = k.needsUpdate = uv.needsUpdate = true;
        mesh.geometry.computeVertexNormals();
      }
    },
    /** The pillar at `at`, `on` of it there (0-1). */
    pillar(t: number, at: THREE.Vector3, unit: number, on: number) {
      fire.begin(at, unit);
      for (let i = 0; i < STREAKS; i++) {
        // The last ones are its heart, drawn over the rest. They go up it, each at its own pace.
        const inner = i > STREAKS * 0.66;
        const y = PILLAR * ((hash(i, 1) + t * (0.16 + 0.1 * hash(i, 2))) % 1);
        const seen = smooth(y, -0.5, 1.5) * (1 - smooth(y, PILLAR * (0.62 + 0.3 * hash(i, 9)), PILLAR)) * (0.75 + 0.25 * Math.sin(t * 11 + i * 4));
        const a = i * 2.4 + y * 0.12 + t * (0.8 + 0.5 * hash(i, 3));
        const wide = (inner ? 0.62 : 1.35) * (0.55 + 0.55 * hash(i, 4)) * (1.12 - 0.012 * y) * (1 + 0.12 * Math.sin(y * 0.5 - t * 4));
        const sway = 0.012 * y * Math.sin(y * 0.16 - t * 1.7);
        axis.set(-Math.sin(a) * 0.12 + 0.14 * (hash(i, 5) - 0.5), 1, Math.cos(a) * 0.12 + 0.14 * (hash(i, 6) - 0.5)).normalize();
        const long = (inner ? 5.2 : 3.6) + 3 * hash(i, 7);
        fire.put(Math.cos(a) * wide + sway, y + long * 0.25, Math.sin(a) * wide + sway * 0.6, (inner ? 0.85 : 1.15) + 0.6 * hash(i, 8), long, inner ? HEART : FLAME, on * seen * (inner ? 0.42 : 0.5), 0, axis);
      }
      for (let i = 0; i < LICKS; i++) {
        const a = i * 2.4;
        const r = 0.5 + 1.3 * hash(i, 21);
        const h = (2 + 1.8 * hash(i, 22)) * (0.72 + 0.28 * Math.sin(t * (7 + hash(i, 23) * 4) + i * 3));
        axis.set(0.2 * Math.sin(t * 4 + i * 2) + Math.cos(a) * 0.14, 1, 0.2 * Math.cos(t * 3.6 + i) + Math.sin(a) * 0.14).normalize();
        fire.put(Math.cos(a) * r, h * 0.38, Math.sin(a) * r, h * 0.42, h, i % 3 ? FLAME : HEART, on * 0.6, 0, axis);
      }
      fire.end();
      shine.begin(at, unit);
      const pulse = 1 + 0.04 * Math.sin(t * 5) + 0.03 * Math.sin(t * 8.3);
      for (const [y, size, alpha] of [[5, 26, 0.17], [13, 30, 0.15], [21, 24, 0.12], [2, 12, 0.14]]) shine.put(0, y, 0, size * pulse, size * 1.15 * pulse, [1, 0.46, 0.14], alpha * on);
      shine.end();
      pool.visible = on > 0.01;
      pool.position.copy(at).y += 0.12 * unit;
      pool.scale.setScalar(46 * unit * pulse);
      (pool.material as THREE.MeshBasicMaterial).opacity = 0.42 * on;
    },
    /** What the people are lit by (sky.ts): the moon, and `warm` (0-1) of the pillar's light. */
    lightPeople(k: number, warmth: number) {
      light[0] = (0.2 + 0.42 * warmth) * k;
      light[1] = (0.25 + 0.2 * warmth) * k;
      light[2] = (0.35 - 0.05 * warmth) * k;
      if (lit) return;
      lit = true;
      setStoryFill(() => light);
    },
    hide() {
      for (const o of objects) o.visible = false;
      if (lit) setStoryFill(null);
      lit = false;
    },
    dispose() {
      api.hide();
      for (const o of objects) {
        o.geometry.dispose();
        (o.material as THREE.MeshBasicMaterial).map?.dispose();
        (o.material as THREE.Material).dispose();
      }
      water.bumps.dispose();
    },
  };
  return api;
}
