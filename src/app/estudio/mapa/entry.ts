// Jesús comes down the Monte de los Olivos to Jerusalén on a young donkey
// (Mateo 21:1-11; Marcos 11:1-11; Lucas 19:28-40; Juan 12:12-19).
//
// From the accounts: the donkey's colt with cloaks laid on it (Mateo 21:7),
// cloaks and branches on the road (21:8), palm branches in their hands (Juan
// 12:13), people ahead of him and behind (Mateo 21:9), and the road down the
// mountain (Lucas 19:37). «Jesús: el camino», cap. 102: most of the crowd
// gathers as he comes near the city. Ours: who stands where, how many, the
// colours, and the spot, near the top, where the city comes into view (Lucas
// 19:41). Its mother walks with it (Mateo 21:2, 7).
import * as THREE from "three";
import type { Act } from "./acts";
import { castOf, frameAt, loops, manyOf, mix, rnd, walks } from "./actKit";
import type { Subject } from "./cinema";
import { RIDE, WAVE, WAVE_SECONDS, WAVE_WALK, waveHand } from "./codeClips";
import { createDonkey } from "./donkey";
import type { StoryContext } from "./story";
import { METER, MODELS, type ModelInstance } from "./models";

/** Where he is as it begins, and which way the road goes: west, the temple ahead. */
const SPOT: [number, number] = [31.77802, 35.24372];
const FACING = 266;
/** The road where the scene has it, in metres along it; how wide it is trodden. */
const ROAD = { from: -46, to: 62, half: 2.3 };
const PACE = 0.92;
/** It winds a little. */
const bendAt = (z: number) => 1.6 * Math.sin(z / 21) - 1.6 * Math.sin(0);
const turnAt = (z: number) => THREE.MathUtils.radToDeg(Math.atan((1.6 / 21) * Math.cos(z / 21)));

/** Nothing grows on the road nor where the crowd stands (acts.ts). */
export const ENTRY_GROUND: [lat: number, lon: number, metres: number][] = Array.from({ length: 23 }, (_, i) => {
  const z = -48 + i * 5;
  const b = THREE.MathUtils.degToRad(FACING);
  const [north, east] = [Math.cos(b) * z + Math.sin(b) * bendAt(z), Math.sin(b) * z - Math.cos(b) * bendAt(z)];
  return [SPOT[0] + north / 110_880, SPOT[1] + east / 94_700, z > -16 && z < 36 ? 6.2 : 3.6];
});

const MEN = ["townsman", "israelite-man", "israelite-farmer", "townsman", "israelite-shepherd", "israelite-fisherman", "townsman", "israelite-elder", "porter"];
const WOMEN = ["townswoman", "israelite-woman", "townswoman"];
type Stander = { model: string; x: number; z: number; scale: number; act: "wave" | "look" | "talk" | "point" | "bow" | "none"; n: number };
/** Along both sides, two and three deep, thicker below, where they come out of the city to meet him. */
const STANDING: Stander[] = (() => {
  const list: Stander[] = [];
  let n = 0;
  for (const side of [-1, 1])
    for (let row = 0; row < 3; row++)
      for (let z = -11 + row * 0.5; z < 34; z += 1.15 + 0.5 * row + 0.8 * rnd(n)) {
        n++;
        if (row && rnd(n + 7) < 0.25 + 0.15 * row) continue;
        const child = row === 0 && rnd(n + 60) < 0.2;
        const r = rnd(n + 31);
        const model = child ? "israelite-child" : r < 0.36 ? WOMEN[n % WOMEN.length] : MEN[n % MEN.length];
        const can = !!MODELS[model]?.anim?.clips[WAVE];
        const w = rnd(n + 90);
        list.push({ model, n, scale: 0.95 + 0.1 * rnd(n + 12), x: side * (2.75 + row * 0.95 + 0.4 * rnd(n + 3)), z: z + 0.4 * (rnd(n + 5) - 0.5), act: !can ? "none" : w < 0.62 ? "wave" : w < 0.74 ? "point" : w < 0.86 ? "look" : "talk" });
      }
  return list;
})();
/** Going with him: ahead (z over 0) and behind; the first four behind are nearest, his disciples. They leave the road's middle open: the camera sees him down it, from before and behind. */
const WALKING = [
  ...[[-1.3, -2.3], [1.9, -3], [-2.1, -3.4], [-1.4, -4.4], [1.6, -4.8], [2.3, -5.6], [-1.8, -6.2], [1.5, -6.9], [2.2, -7.8], [-1.6, -8.3], [-2.2, -9.4], [1.7, -10.2], [-1.6, -11.3], [2.1, -12.4]],
  ...[[-2, 4.6], [2.1, 5.4], [1.9, 7], [-2.1, 6.8], [2.2, 8.6], [-1.9, 8.8], [1.8, 10.4]],
// (Seen from behind: the townswoman's mantle has a dark blot on its back.)
].map(([x, z], n) => ({ x, z, n, model: n % 4 === 3 && n > 5 ? "israelite-woman" : ["israelite-fisherman", "townsman", "israelite-farmer", "townsman", "porter"][n % 5], wave: n > 13 || (n > 5 && n % 2 === 0) }));

/** A palm branch, its stalk at the origin and its tip up, 1.5 m long, bowed over under its own weight. */
function palmBranch() {
  const p: number[] = [];
  const c: number[] = [];
  const [stalk, leaf, tip] = ["#7d8a42", "#3f6b2c", "#6d9142"].map((h) => new THREE.Color(h));
  const spine = (k: number): [number, number, number] => [0, 1.5 * k * (1 - 0.08 * k), 0.42 * k * k];
  const tri = (a: number[], b: number[], d: number[], ca: THREE.Color, cb: THREE.Color) => {
    p.push(...a, ...b, ...d);
    c.push(...ca.toArray(), ...cb.toArray(), ...cb.toArray());
  };
  for (let i = 0; i < 5; i++) {
    const [a, b] = [spine(i / 5), spine((i + 1) / 5)];
    const w = 0.02 * (1 - i / 6);
    tri([a[0] - w, a[1], a[2]], [a[0] + w, a[1], a[2]], b, stalk, stalk);
    tri([a[0], a[1], a[2] - w], [a[0], a[1], a[2] + w], b, stalk, stalk);
  }
  const PAIRS = 15;
  for (let i = 0; i < PAIRS; i++) {
    const k = 0.24 + (0.76 * i) / PAIRS;
    const long = 0.44 * Math.sin(Math.PI * (0.2 + 0.72 * ((i + 1) / PAIRS))) + 0.06;
    const [, y, z] = spine(k);
    for (const s of [-1, 1]) {
      const jag = 1 + 0.12 * Math.sin(i * 5 + s);
      tri([s * long * 0.66 * jag, y + long * 0.74, z - 0.03 + 0.1 * long], [0, y - 0.022, z], [0, y + 0.03, z], tip, leaf);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(c, 3));
  g.computeVertexNormals();
  return g;
}

export function createEntry(ctx: StoryContext): Act {
  const group = new THREE.Group();
  const f = frameAt(ctx.project(...SPOT), FACING);
  const ground = (x: number, z: number) => ctx.standAt?.(x, z) ?? ctx.groundAt(x, z);
  const v = new THREE.Vector3();
  const seen = new THREE.Vector3();
  /** From the middle of the road, `side` metres to its right. */
  const by = (side: number, z: number) => f.xz(bendAt(z) + side, z);

  const colt = createDonkey(ctx, { size: 0.84, cloaks: ["#8a5a3c", "#5d6f86"] });
  const mother = createDonkey(ctx, { size: 0.98, cloaks: ["#9a8460"] });
  group.add(colt.group, mother.group);

  // --- The road, and what is laid on it --------------------------------------------
  const cloth = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const earth = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const COLOURS = ["#7c4b3a", "#56697c", "#a88a5c", "#6c7548", "#8c3f35", "#b9a787", "#4d5a6b", "#94683c", "#74584f"].map((h) => new THREE.Color(h));
  const CLOAKS = Array.from({ length: 30 }, (_, i) => ({ z: -9 + i * 1.32 + 0.5 * rnd(i), side: (i % 2 ? 0.62 : -0.62) * (0.5 + rnd(i + 9)), turn: (rnd(i + 21) - 0.5) * 2.4, w: 0.95 + 0.35 * rnd(i + 4), l: 1.25 + 0.4 * rnd(i + 14), colour: COLOURS[i % COLOURS.length] }));
  const [ACROSS, STEP] = [10, 1.2];
  const rows = Math.round((ROAD.to - ROAD.from) / STEP);
  const [CW, CL] = [8, 10];
  const roadShape = new THREE.BufferGeometry();
  const cloakShape = new THREE.BufferGeometry();
  const road = new THREE.Mesh(roadShape, earth);
  const cloaks = new THREE.Mesh(cloakShape, cloth);
  road.receiveShadow = cloaks.receiveShadow = cloaks.castShadow = true;
  road.frustumCulled = cloaks.frustumCulled = false;
  road.renderOrder = 1;
  group.add(road, cloaks);
  {
    const grid = (many: number, w: number, l: number) => {
      const index: number[] = [];
      for (let n = 0; n < many; n++)
        for (let i = 0; i < l; i++)
          for (let j = 0; j < w; j++) {
            const a = n * (w + 1) * (l + 1) + i * (w + 1) + j;
            index.push(a, a + 1, a + w + 1, a + 1, a + w + 2, a + w + 1);
          }
      return index;
    };
    roadShape.setIndex(grid(1, ACROSS, rows));
    cloakShape.setIndex(grid(CLOAKS.length, CW, CL));
    const [dust, light] = [new THREE.Color("#a58d68"), new THREE.Color("#bda682")];
    const rc: number[] = [];
    const paint = new THREE.Color();
    for (let i = 0; i <= rows; i++)
      for (let j = 0; j <= ACROSS; j++) {
        const s = Math.abs(j / ACROSS - 0.5) * 2;
        const edge = 1 - Math.min(1, Math.max(0, (s - 0.45 - 0.16 * Math.sin(i * 1.3 + j) - 0.1 * Math.sin(i * 0.37 + (j > 5 ? 2 : 0))) / 0.4));
        const ends = Math.min(1, i / 8, (rows - i) / 8);
        paint.copy(dust).lerp(light, 0.5 + 0.5 * Math.sin(i * 2.1 + j * 1.7) * Math.cos(j * 2.3 + i * 0.4)).toArray(rc, rc.length);
        rc.push(0.86 * edge * ends);
      }
    roadShape.setAttribute("color", new THREE.Float32BufferAttribute(rc, 4));
    const cc: number[] = [];
    for (const k of CLOAKS)
      for (let i = 0; i <= CL; i++)
        for (let j = 0; j <= CW; j++) {
          // A band woven in at both ends.
          const band = i === 1 || i === CL - 1 ? 0.62 : 1;
          paint.copy(k.colour).multiplyScalar(band * (0.86 + 0.16 * Math.sin(i * 1.9 + j * 2.3 + k.z))).toArray(cc, cc.length);
        }
    cloakShape.setAttribute("color", new THREE.Float32BufferAttribute(cc, 3));
    roadShape.setAttribute("position", new THREE.BufferAttribute(new Float32Array((rows + 1) * (ACROSS + 1) * 3), 3));
    cloakShape.setAttribute("position", new THREE.BufferAttribute(new Float32Array(cc.length), 3));
  }
  const palm = palmBranch();
  const green = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const LAID = Array.from({ length: 34 }, (_, i) => ({ z: -8 + i * 1.15 + rnd(i + 40), side: (rnd(i + 50) - 0.5) * 3.4, turn: rnd(i + 60) * Math.PI * 2, long: 0.75 + 0.35 * rnd(i + 70) }));
  const branches = manyOf(palm, green, LAID.length + STANDING.length + WALKING.length);
  group.add(branches.mesh);

  // --- The people -------------------------------------------------------------------
  const cast = castOf(["jesus", ...STANDING.map((s) => s.model), ...WALKING.map((s) => s.model)]);
  const jesus = cast.all[0];
  const crowd = cast.all.slice(1, 1 + STANDING.length);
  const company = cast.all.slice(1 + STANDING.length);
  const set = (o: ModelInstance, side: number, z: number, heading: number, scale = 1) => {
    const [x, wz] = by(side, z);
    o.position.set(x, ground(x, wz), wz);
    o.yaw = f.yaw(heading);
    o.scale = scale;
  };
  /** The branch in someone's raised hand, `phase` into the wave. */
  const hold = (o: ModelInstance, phase: number, n: number) => {
    const { at, lean } = waveHand(phase);
    const tall = ((MODELS[o.model]?.meters[1] ?? 1.75) / 1.75) * o.scale * METER;
    const [s, c] = [Math.sin(o.yaw), Math.cos(o.yaw)];
    v.set(o.position.x + (at.x * c + at.z * s) * tall, o.position.y + (at.y - 0.18) * tall, o.position.z + (at.z * c - at.x * s) * tall);
    const long = 0.72 + 0.28 * rnd(n + 77);
    branches.put(v, 0.16 + 0.12 * (rnd(n + 5) - 0.5), o.yaw + 0.8 * (rnd(n + 8) - 0.5), -lean, long, long, long);
  };

  let foot = NaN;
  const lay = () => {
    const now = [-30, -10, 0, 10, 25, 45].reduce((sum, z) => sum + ground(...by(0, z)) + ground(...by(1.5, z + 3)), 0);
    if (Math.abs(now - foot) < 0.02 * METER) return;
    foot = now;
    const rp = roadShape.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0, n = 0; i <= rows; i++)
      for (let j = 0; j <= ACROSS; j++, n++) {
        const [x, z] = by((j / ACROSS - 0.5) * 2 * (ROAD.half + 0.7), ROAD.from + i * STEP);
        rp.setXYZ(n, x, ground(x, z) + 0.035 * METER, z);
      }
    const cp = cloakShape.getAttribute("position") as THREE.BufferAttribute;
    let n = 0;
    CLOAKS.forEach((k, m) => {
      const [s, c] = [Math.sin(k.turn), Math.cos(k.turn)];
      for (let i = 0; i <= CL; i++)
        for (let j = 0; j <= CW; j++, n++) {
          const [a, b] = [(j / CW - 0.5) * 2, (i / CL - 0.5) * 2];
          const side = a * 0.5 * k.w * (1 + 0.07 * Math.sin(b * 4 + m)) + 0.04 * Math.sin(b * 9 + m);
          const along = b * 0.5 * k.l * (1 + 0.06 * Math.sin(a * 5 + m * 2));
          const [x, z] = by(k.side + side * c + along * s, k.z + along * c - side * s);
          const rim = Math.max(Math.abs(a), Math.abs(b));
          const fold = 0.03 * Math.max(0, Math.sin(a * 5 + b * 3 + m)) + 0.02 * Math.max(0, Math.sin(b * 8 - a * 2 + m * 3));
          cp.setXYZ(n, x, ground(x, z) + (0.055 + (rim > 0.95 ? -0.03 : fold) + 0.004 * (m % 5)) * METER, z);
        }
    });
    rp.needsUpdate = cp.needsUpdate = true;
    roadShape.computeVertexNormals();
    cloakShape.computeVertexNormals();
  };

  return {
    group,
    models: () => [...new Set(cast.all.map((o) => o.model))],
    at(_scene, t) {
      lay();
      const gone = PACE * t;
      {
        const [x, z] = by(0, gone);
        const seat = colt.put(x, z, f.yaw(turnAt(gone)), gone);
        jesus.position.set(seat.x, seat.y - 0.45 * METER, seat.z);
        jesus.yaw = f.yaw(turnAt(gone));
        jesus.ride = true;
        loops(jesus, RIDE, 0);
        // Its mother beside it, half a length behind.
        const back = gone - 0.9;
        const [mx, mz] = by(1.35, back);
        mother.put(mx, mz, f.yaw(turnAt(back)), back + 7);
      }
      STANDING.forEach((s, i) => {
        const o = crowd[i];
        // They face him as he comes, and turn with him as he goes by.
        const heading = THREE.MathUtils.radToDeg(Math.atan2(-s.x, mix(gone + 2.5, gone, 0.5) - s.z));
        const near = s.x > 0 ? Math.min(-35, Math.max(-150, heading)) : Math.max(35, Math.min(150, heading));
        set(o, s.x, s.z, near + 14 * (rnd(s.n + 2) - 0.5), s.scale);
        if (s.act === "wave") {
          const phase = (t / WAVE_SECONDS + rnd(s.n + 44)) % 1;
          o.clip = { name: WAVE, start: t - phase * WAVE_SECONDS, once: true };
          hold(o, phase, s.n);
        } else loops(o, s.act === "none" ? undefined : s.act, s.n);
      });
      WALKING.forEach((w, i) => {
        const o = company[i];
        const z = gone + w.z;
        set(o, w.x + 0.15 * Math.sin(z / 5 + w.n), z, turnAt(z), 1);
        walks(o, gone + w.n * 0.31, t + 5, t, w.wave ? WAVE_WALK : "walk");
        if (w.wave) hold(o, o.clip ? (t - o.clip.start) / (MODELS[o.model].anim!.clips[WAVE_WALK].seconds) : 0, w.n + 200);
      });
      LAID.forEach((b) => {
        const [x, z] = by(b.side, b.z);
        branches.put(v.set(x, ground(x, z) + 0.1 * METER, z), Math.PI / 2 - 0.02, b.turn, 0, b.long, b.long, b.long * 0.35);
      });
      branches.done();
      return { list: cast.shown(), night: 0, weather: { mode: "clear", haze: 0.25, wind: 2, windDir: 0 } };
    },
    subject(ref): Subject | null {
      if (ref === "@stageLead")
        return (t) => {
          const z = PACE * t;
          const [x, wz] = by(0, z);
          return { pos: seen.set(x, ground(x, wz), wz), yaw: f.yaw(turnAt(z)) };
        };
      if (ref === "@stage")
        return () => {
          const [x, z] = by(0, 8);
          return { pos: seen.set(x, ground(x, z), z), yaw: f.yaw(0) };
        };
      return null;
    },
    clear() {
      foot = NaN;
    },
    dispose() {
      colt.dispose();
      mother.dispose();
      branches.mesh.dispose();
      for (const o of [roadShape, cloakShape, palm, cloth, earth, green]) o.dispose();
    },
  };
}
