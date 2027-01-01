// The temple of Salomón burning and coming down, and the city burning round it
// (2 Reyes 25:9, 10), for the act of siege607.ts.
//
// Told by the text: Nebuzaradán burned the house of Jehová, the king's house and
// every house of Jerusalén, and the walls were pulled down. That the temple came
// down within seconds, which part fell first and where the fires stood are ours.
//
// The temple is the map's own model cut in pieces: its upper courses and its roof
// fall in and out one after another, and the foot of its walls stays. All of it is
// a function of the step's second, so that a paused step shows it too.
import * as THREE from "three";
import { clamp01, manyOf, mix, painted, rnd, smooth, type Frame } from "./actKit";
import { Pictures, softDot, tongue } from "./signs";
import type { StoryContext } from "./story";
import { cloudPuff } from "./tableau";
import { METER } from "./units";

const MODEL = "temple-salomon";
/** The model's metres to the plan's (towns.json: 22 by 37 m, 17.8 high). A little over them: the ruin of the town it stands on is inside it. */
const SIZE = [1.19, 1.594, 1.2] as const;
const [HALF_W, HALF_D, TALL] = [11, 18.5, 17.8];
/** When it gives way (seconds of the step), and the last of it lies still. */
export const TEMPLE_FALLS = 4.9;

const FLAME = [1.7, 0.52, 0.09];
const HEART = [2, 1.15, 0.36];
const STONE = ["#8d8372", "#6f675b", "#57504a", "#a1937c"].map((h) => new THREE.Color(h));
const CHARRED = ["#1d1815", "#2a211b", "#38291e"].map((h) => new THREE.Color(h));

type Piece = { mesh: THREE.Group; at: THREE.Vector3; from: number; out: THREE.Vector3; spin: THREE.Vector3; rest: number };
/** A fire of the city: where, how wide and high, from which second. */
export type CityFire = { x: number; z: number; r: number; high: number; from: number };

/** `f`: metres round the temple's middle, z ahead of its porch. */
export function createTempleFire(ctx: StoryContext, f: Frame, yaw: number) {
  const group = new THREE.Group();
  const house = new THREE.Group();
  house.scale.setScalar(METER);
  house.rotation.y = yaw;
  const plain = new THREE.MeshLambertMaterial({ vertexColors: true });
  const made: THREE.BufferGeometry[] = [];
  const skins: THREE.MeshStandardMaterial[] = [];
  const pieces: Piece[] = [];

  // --- The court it stands on: paved, a low wall of three courses of stone round it, broken ---
  const court = (() => {
    const parts = [painted(new THREE.BoxGeometry(62, 9, 92, 1, 1, 1).translate(0, -4.5, 20), "#8b8373")];
    for (let i = 0; i < 92; i++) {
      const [side, k] = [i % 2 ? 1 : -1, (i >> 1) * 2 - 25];
      const h = 0.4 + 1.5 * rnd(i + 11) ** 0.7;
      parts.push(painted(new THREE.BoxGeometry(1.5, h, 2.05).translate(side * 30.2, h / 2, k), i % 3 ? "#8e8472" : "#736a5c", i));
    }
    // (Open to the east, where they come in.)
    for (let i = 0; i < 30; i++) {
      const x = i * 2 - 29;
      const h = 0.4 + 1.5 * rnd(i + 211) ** 0.7;
      if (Math.abs(x) > 9) parts.push(painted(new THREE.BoxGeometry(2.05, h, 1.5).translate(x, h / 2, 65.2), i % 3 ? "#8e8472" : "#736a5c", i));
      parts.push(painted(new THREE.BoxGeometry(2.05, h, 1.5).translate(x, h / 2, -25.2), i % 4 ? "#8e8472" : "#736a5c", i));
    }
    return parts;
  })();
  for (const g of court) {
    const m = new THREE.Mesh(g, plain);
    m.castShadow = m.receiveShadow = true;
    made.push(g);
    house.add(m);
  }

  // The dark inside it: through its door one saw the sky behind.
  const inside = new THREE.Mesh(new THREE.BoxGeometry(12.6, 1, 29).translate(0, 0.5, -1.6), new THREE.MeshBasicMaterial({ color: "#120b07" }));
  made.push(inside.geometry);
  house.add(inside);

  // --- The temple, cut -------------------------------------------------------------
  let asked = false;
  const cut = (parts: { geometry: THREE.BufferGeometry; material: THREE.Material; local: THREE.Matrix4 }[]) => {
    const p = new THREE.Vector3();
    const cells = new Map<string, Piece>();
    for (const part of parts) {
      const from = part.geometry.getAttribute("position");
      const fromN = part.geometry.getAttribute("normal");
      const turn = new THREE.Matrix3().getNormalMatrix(part.local);
      const at = new Float32Array(from.count * 3);
      const facing = new Float32Array(from.count * 3);
      for (let i = 0; i < from.count; i++) {
        p.fromBufferAttribute(from, i).applyMatrix4(part.local);
        at.set([p.x * SIZE[0], p.y * SIZE[1], p.z * SIZE[2]], i * 3);
        p.fromBufferAttribute(fromN, i).applyMatrix3(turn);
        p.set(p.x / SIZE[0], p.y / SIZE[1], p.z / SIZE[2]).normalize().toArray(facing, i * 3);
      }
      const index = part.geometry.index;
      const count = index ? index.count : from.count;
      const lists = new Map<string, number[]>();
      for (let i = 0; i < count; i += 3) {
        const abc = [0, 1, 2].map((k) => (index ? index.getX(i + k) : i + k));
        const [x, y, z] = [0, 1, 2].map((k) => abc.reduce((s, a) => s + at[a * 3 + k], 0) / 3);
        // (Broken along no straight line.)
        const stub = 2.6 + 1.3 * Math.sin(x * 0.7 + z * 0.55) + 0.8 * Math.sin(z * 1.9 + x * 1.3);
        const row = y < stub ? 0 : y < 8.3 + 0.7 * Math.sin(z * 1.7 + x) ? 1 : y < 13.5 + 0.7 * Math.sin(x * 1.5 + z * 0.8) ? 2 : 3;
        const key = row ? `${row}|${Math.floor((x + HALF_W + 0.5 * Math.sin(y * 1.7)) / 5.5)}|${Math.floor((z + HALF_D + 0.5 * Math.sin(y * 2.1 + x)) / 5.3)}` : "0";
        (lists.get(key) ?? lists.set(key, []).get(key)!).push(...abc);
      }
      const skin = part.material.clone() as THREE.MeshStandardMaterial;
      skin.side = THREE.DoubleSide;
      skins.push(skin);
      for (const [key, list] of lists) {
        let piece = cells.get(key);
        const mid = new THREE.Vector3();
        if (piece) mid.copy(piece.at);
        else if (key !== "0") {
          for (const a of list) mid.add(p.fromArray(at, a * 3));
          mid.divideScalar(list.length);
        }
        const position = new Float32Array(list.length * 3);
        const normal = new Float32Array(list.length * 3);
        list.forEach((a, i) => {
          position.set([at[a * 3] - mid.x, at[a * 3 + 1] - mid.y, at[a * 3 + 2] - mid.z], i * 3);
          normal.set(facing.subarray(a * 3, a * 3 + 3), i * 3);
        });
        const g = new THREE.BufferGeometry();
        for (const [name, a] of Object.entries(part.geometry.attributes)) {
          if (name === "position" || name === "normal") continue;
          const own = new Float32Array(list.length * a.itemSize);
          list.forEach((n, i) => { for (let k = 0; k < a.itemSize; k++) own[i * a.itemSize + k] = a.getComponent(n, k); });
          g.setAttribute(name, new THREE.BufferAttribute(own, a.itemSize));
        }
        g.setAttribute("position", new THREE.BufferAttribute(position, 3));
        g.setAttribute("normal", new THREE.BufferAttribute(normal, 3));
        made.push(g);
        const mesh = new THREE.Mesh(g, skin);
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        if (!piece) {
          const n = cells.size;
          const row = +key[0];
          const wall = Math.abs(mid.x) > 6.5 || Math.abs(mid.z) > 14;
          // The roof falls in first, from the middle to the ends; then the walls, some of them outward.
          const from = key === "0" ? Infinity : TEMPLE_FALLS + [0, 1.25, 0.65, 0][row] + 0.05 * Math.abs(mid.z + 4) + 0.5 * rnd(n + 3);
          const outward = wall && rnd(n + 9) < 0.55 ? 2 + 3.5 * rnd(n + 5) : -(1 + 2 * rnd(n + 6));
          const long = Math.hypot(mid.x, mid.z) || 1;
          piece = { mesh: new THREE.Group(), at: mid, from, out: new THREE.Vector3((mid.x / long) * outward, 0, (mid.z / long) * outward), spin: new THREE.Vector3((rnd(n) - 0.5) * 1.9, (rnd(n + 1) - 0.5) * 1.2, (rnd(n + 2) - 0.5) * 1.9), rest: 0.5 + 1.5 * rnd(n + 7) };
          cells.set(key, piece);
          pieces.push(piece);
          house.add(piece.mesh);
        }
        piece.mesh.add(mesh);
      }
    }
    ctx.requestRender();
  };
  // What its walls were built of, falling with them: dressed stones and the beams of cedar, charred.
  const stones = manyOf(painted(new THREE.BoxGeometry(1, 1, 1), "#ffffff"), plain, 340);
  const beams = manyOf(painted(new THREE.BoxGeometry(1, 1, 1), "#ffffff"), plain, 46);
  const poles = manyOf(painted(new THREE.CylinderGeometry(0.5, 0.5, 1, 6), "#ffffff"), plain, 40);
  group.add(house, stones.mesh, beams.mesh, poles.mesh);

  const smoke = new Pictures(620, cloudPuff(), false, 5, ctx.camera);
  const flames = new Pictures(1500, tongue(), "covers", 6, ctx.camera);
  const glow = new Pictures(150, softDot(), true, 7, ctx.camera);
  const pictures = [smoke, flames, glow];
  group.add(...pictures.map((p) => p.mesh));
  const axis = new THREE.Vector3();
  const origin = new THREE.Vector3();
  const v = new THREE.Vector3();
  /** A fire `h` metres high at x, y, z of the pictures' metres. */
  const flame = (x: number, y: number, z: number, h: number, alpha: number, t: number, seed: number) => {
    if (h < 0.2) return;
    const turn = rnd(seed + 71) * 6.28;
    for (let i = 0; i < 5; i++) {
      const own = h * (i === 0 ? 0.8 + 0.2 * Math.sin(t * 9 + seed * 7) : (0.4 + 0.4 * rnd(seed + 72 + i * 31)) * (0.72 + 0.28 * Math.sin(t * (7 + i * 2.3) + seed * 4 + i * 2)));
      const [ox, oz] = i === 0 ? [0, 0] : [Math.cos(turn + i * 1.6) * h * 0.24, Math.sin(turn + i * 1.6) * h * 0.24];
      axis.set(0.26 + 0.2 * Math.sin(t * 4 + seed * 5 + i * 1.7), 1, 0.2 * Math.cos(t * 3.7 + seed * 2 + i)).normalize();
      flames.put(x + ox, y + own * 0.36, z + oz, own * 0.44, own, i === 4 ? HEART : FLAME, alpha * 0.72, 0, axis);
    }
    flames.put(x, y + h * 0.16, z, h * 0.34, h * 0.42, HEART, alpha * 0.7, 0, axis);
  };
  /** A column of smoke, lit from under, leaning with the wind (to the east and a little south). */
  const column = (x: number, y: number, z: number, high: number, wide: number, count: number, alpha: number, t: number, seed: number, lit: number) => {
    for (let i = 0; i < count; i++) {
      const p = (i / count + t * 0.03 + rnd(seed)) % 1;
      const r = wide * (0.42 + 1.1 * p ** 0.8);
      const [a, b] = [(rnd(i + seed * 3) - 0.5) * r * 0.8, (rnd(i + seed * 5 + 40) - 0.5) * r * 0.8];
      const under = lit * (1 - clamp01(p / 0.28));
      const c = [0.17, 0.155, 0.145].map((q, n) => q * (0.7 + 0.7 * p + 0.3 * rnd(i + seed)) + [0.8, 0.27, 0.06][n] * under);
      smoke.put(x + a - 0.55 * high * p ** 1.4, y + high * p, z + b + 0.2 * high * p ** 1.4, r * 1.25, r * 1.1, c, alpha * clamp01(p / 0.06) * (1 - smooth(0.6, 1, p)), rnd(i + seed + 9) * 6.28 + t * 0.05 * (rnd(i + 5) - 0.5));
    }
  };

  return {
    group,
    ask() {
      if (asked) return;
      asked = true;
      void ctx.modelParts?.(MODEL, 0).then(cut, () => {});
    },
    /** The height of the court's paving (world), from the ground round the temple. */
    floor(ground: (x: number, z: number) => number) {
      let top = -Infinity;
      for (const x of [-9, 0, 9]) for (const z of [-17, 0, 18, 40]) top = Math.max(top, ground(...f.xz(x, z)));
      return top + 0.35 * METER;
    },
    lay(t: number, floor: number, fires: CityFire[], ground: (x: number, z: number) => number, torches: THREE.Vector3[]) {
      const [x0, z0] = f.xz(0, 0);
      origin.set(x0, floor, z0);
      house.position.copy(origin);
      const black = smooth(-2, 8, t);
      for (const s of skins) s.color.setRGB(mix(1, 0.3, black), mix(0.97, 0.265, black), mix(0.93, 0.24, black));
      for (const p of pieces) {
        const dt = Math.max(0, t - p.from);
        // It sags, then falls; and lies where it comes to rest.
        const drop = Math.max(0, p.at.y - p.rest);
        const whole = Math.sqrt((2 * drop) / 8.5);
        const k = Number.isFinite(p.from) ? Math.min(1, dt / Math.max(0.3, whole)) : 0;
        p.mesh.position.set(p.at.x + p.out.x * k, p.at.y - drop * k * k, p.at.z + p.out.z * k);
        p.mesh.rotation.set(p.spin.x * k * k, p.spin.y * k, p.spin.z * k * k);
      }
      inside.scale.y = 14.5 * (1 - smooth(TEMPLE_FALLS + 0.2, TEMPLE_FALLS + 1.3, t)) + 0.1;
      // Stones and beams out of the walls and the roof.
      const down = (i: number, h: number) => {
        const s = Math.max(0, t - TEMPLE_FALLS - 0.35 - 2 * rnd(i + 401));
        return Math.min(1, s / Math.sqrt((2 * h) / 8.5));
      };
      const inHouse = (x: number, y: number, z: number) => {
        const [wx, wz] = f.xz(x, z);
        return v.set(wx, floor + y * METER, wz);
      };
      for (let i = 0; i < 340; i++) {
        const h = 4 + 10 * rnd(i + 20);
        const k = down(i, h);
        if (k <= 0) continue;
        const [side, a, b] = [i % 4, rnd(i + 31), rnd(i + 32)];
        const out = 1 + 0.55 * rnd(i + 33) ** 2 * k - 0.45 * rnd(i + 34) * k;
        const [x, z] = side < 2 ? [(side ? 1 : -1) * (HALF_W - 1.5) * out, (a - 0.5) * 2 * HALF_D] : side === 2 ? [(a - 0.5) * 2 * HALF_W, (b < 0.5 ? 1 : -1) * (HALF_D - 2) * out] : [(a - 0.5) * 16, (b - 0.5) * 30];
        // Heaped: highest along the middle of the house.
        const lie = 0.25 + 2.3 * rnd(i + 35) * clamp01(1.25 - Math.abs(x) / HALF_W) * clamp01(1.3 - Math.abs(z) / HALF_D);
        const s = 0.55 + 0.9 * rnd(i + 36);
        stones.put(inHouse(x, mix(h, lie, k * k), z), rnd(i) * 3 * k, rnd(i + 1) * 6.28, rnd(i + 2) * 2 * k, s * 1.35, s * 0.8, s, STONE[i % 4]);
      }
      stones.done();
      for (let i = 0; i < 46; i++) {
        const h = 10 + 3 * rnd(i + 120);
        const k = down(i + 77, h);
        if (k <= 0) continue;
        const [x, z] = [(rnd(i + 121) - 0.5) * 15, (rnd(i + 122) - 0.5) * 32];
        beams.put(inHouse(x, mix(h, 1.6 + 2 * rnd(i + 123), k * k), z), (rnd(i + 124) - 0.5) * 1.5 * k, yaw + rnd(i + 125) * 1.2 * k, (rnd(i + 126) - 0.5) * 1.3 * k, 0.45, 0.45, 6 + 5 * rnd(i + 127), CHARRED[i % 3]);
      }
      beams.done();
      // The torches: a stick each, in the hand that lit it.
      for (const [i, at] of torches.entries()) poles.put(v.copy(at).setY(at.y - 0.25 * METER), 0.12, i, 0.1, 0.055, 0.6, 0.055, CHARRED[2]);
      poles.done();

      for (const p of pictures) p.begin(origin);
      const at = (x: number, z: number): [number, number] => {
        const [wx, wz] = f.xz(x, z);
        return [(wx - x0) / METER, (wz - z0) / METER];
      };
      // The house: out of its door and windows and all over its roof; then over what is left of it.
      const stands = 1 - smooth(TEMPLE_FALLS + 0.2, TEMPLE_FALLS + 1.7, t);
      const lies = smooth(TEMPLE_FALLS + 0.9, TEMPLE_FALLS + 2.6, t);
      const grown = smooth(-1.5, 3.2, t);
      for (let i = 0; i < 34; i++) {
        const [x, z] = at((rnd(i + 500) - 0.5) * 13, (rnd(i + 501) - 0.5) * 33);
        flame(x, TALL - 1.2, z, (5.5 + 6 * rnd(i + 502)) * grown * stands, 1, t, i);
        if (i > 27) continue;
        const [lx, lz] = at((rnd(i + 510) - 0.5) * 21, (rnd(i + 511) - 0.5) * 36);
        flame(lx, 0.6 + 1.5 * rnd(i + 513), lz, (4.5 + 6.5 * rnd(i + 512) ** 1.4) * lies, 1, t, i + 60);
      }
      // Out of the upper windows and the porch's door (the model has them at these sides).
      for (let i = 0; i < 12; i++) {
        const s = i % 2 ? 1 : -1;
        const [x, z] = at(s * 7.3, -13 + (i >> 1) * 4.6);
        flame(x, 10.5, z, (3 + 2.5 * rnd(i + 520)) * grown * stands, 0.95, t, i + 100);
      }
      for (let i = 0; i < 5; i++) {
        const [x, z] = at((i - 2) * 1.2, 15.5);
        flame(x, 1.2, z, (4.5 + 3 * rnd(i + 530)) * grown * stands, 0.95, t, i + 120);
      }
      const [cx, cz] = at(0, 0);
      column(cx, mix(TALL + 4, 4, lies), cz, 190, 21, 150, 0.62, t, 3, 0.55);
      // Dust as it comes down.
      const dust = smooth(TEMPLE_FALLS + 0.4, TEMPLE_FALLS + 1.4, t) * (1 - smooth(TEMPLE_FALLS + 2.2, TEMPLE_FALLS + 5, t));
      if (dust > 0)
        for (let i = 0; i < 46; i++) {
          const a = i * 2.4;
          const r = (8 + 13 * Math.sqrt(i / 46)) * (0.7 + 0.14 * Math.max(0, t - TEMPLE_FALLS));
          const size = 8 + 8 * rnd(i + 540);
          smoke.put(cx + Math.cos(a) * r, 2 + 6 * rnd(i + 541), cz + Math.sin(a) * r * 1.3, size * 1.3, size, [0.42, 0.34, 0.27], 0.34 * dust, a);
        }
      glow.put(cx, mix(15, 5, lies), cz, 62, 44, [1, 0.38, 0.1], 0.3 * grown);
      glow.put(cx, 0.6, cz, 84, 15, [1, 0.42, 0.13], 0.26 * grown);
      // The city.
      for (const [i, b] of fires.entries()) {
        const k = smooth(b.from, b.from + 2.5, t);
        if (k <= 0) continue;
        const [x, z] = [(b.x - x0) / METER, (b.z - z0) / METER];
        const y = (ground(b.x, b.z) - floor) / METER;
        for (let n = 0; n < (b.r > 8 ? 5 : 2); n++) flame(x + (rnd(i * 7 + n) - 0.5) * 2 * b.r, y + 0.8, z + (rnd(i * 7 + n + 50) - 0.5) * 2 * b.r, b.high * (0.6 + 0.6 * rnd(i * 3 + n)) * k, 0.95, t, i * 5 + n + 200);
        glow.put(x, y + b.high * 0.4, z, b.high * 4.5, b.high * 3, [1, 0.4, 0.1], 0.28 * k);
        if (i % 3 === 0 || b.r > 8) column(x, y + b.high, z, b.r > 8 ? 130 : 85, b.r > 8 ? 15 : 8, b.r > 8 ? 34 : 14, 0.42 * k, t, i + 11, 0.4);
      }
      for (const [i, q] of torches.entries()) {
        const [x, y, z] = [(q.x - x0) / METER, (q.y - floor) / METER, (q.z - z0) / METER];
        flame(x, y, z, 0.62, 1, t * 1.5, i + 900);
        glow.put(x, y + 0.2, z, 2.6, 2.6, [1, 0.5, 0.16], 0.32);
      }
      for (const p of pictures) p.end();
    },
    dispose() {
      for (const g of made) g.dispose();
      for (const s of skins) s.dispose();
      for (const m of [stones.mesh, beams.mesh, poles.mesh]) m.geometry.dispose(), m.dispose();
      for (const p of pictures) p.dispose();
      plain.dispose();
      inside.material.dispose();
    },
  };
}
export type TempleFire = ReturnType<typeof createTempleFire>;
