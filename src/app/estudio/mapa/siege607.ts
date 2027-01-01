// The end of Jerusalén, 607 a.E.C. (2 Reyes 25; Jeremías 39 and 52), one
// scene a step:
// - `siege`: Nabucodonosor's army camps round the city and builds a siege wall
//   about it (2 Reyes 25:1), with a ramp and a ram (Ezequiel 4:2; 21:22).
// - `breach`: after some 18 months a breach is made (25:3, 4). Which side is
//   not said: here the north, where the ground is level.
// - `burning`: the temple first, then the palace and the houses (25:9);
//   the temple comes down (templeFire.ts), over the city already broken.
// - `captives`: those left are led away (25:11), north, the way armies went
//   round the desert.
// - `desolate`: nobody (2 Crónicas 36:21).
// The city is the map's own: the first two steps keep the one of 608 standing
// (journeys.json `scene.standing`); from `burning` on, the ruins are the era
// `destruida` of towns.json. Nobody is shown hurt.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Act } from "./acts";
import { castOf, clamp01, frameAt, loops, manyOf, mix, painted, rnd, smooth, toward, walks } from "./actKit";
import type { Subject } from "./cinema";
import { BREACH } from "./stageSpots.mjs";
import type { StoryContext } from "./story";
import { createTempleFire, TEMPLE_FALLS, type CityFire } from "./templeFire";
import { TOWNS } from "./townData";
import { METER } from "./units";

// Everything is laid out in metres from the breach, in the north wall, looking south into the city (x west, z south).
// Its town keeps a way open behind it (stageSpots.mjs).
const OPEN = 26; // metres across, about
const TEMPLE: [number, number] = [31.77802, 35.2353];
const PALACE: [number, number] = [31.7759, 35.2367];
/** The ram strikes; the wall gives way (seconds of `breach`). */
const GIVES = 4.4;
/** How far from the city's wall the siege wall runs (metres). */
const RING = 120;

const SOLDIER = "soldier-babylon";
/** Led away north from the breach, along the ridge: where it is `d` metres on. */
const wayAt = (d: number): [x: number, z: number] => [18 + 14 * Math.sin(d / 95), -30 - d];

const DIG = ["dig", "carry", "work", "dig", "carry", "pull"];
const PEOPLE = ["townsman", "townswoman", "israelite-man", "townswoman", "israelite-child", "townsman", "israelite-woman", "muchacho", "levite-priest", "townsman", "israelite-elder", "townswoman", "porter", "israelite-child", "israelite-man", "townsman"];

/** A ram under its roof: a hut on wheels, a beam hung in it. Its front at +z. */
function shed() {
  const parts: THREE.BufferGeometry[] = [];
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, hex: string) => parts.push(painted(new THREE.BoxGeometry(w, h, d).translate(x, y, z), hex, x + z));
  for (const s of [-1, 1]) {
    for (const z of [-2.6, 0, 2.6]) box(0.24, 2.7, 0.24, s * 1.55, 1.75, z, "#5d432b");
    box(0.2, 0.26, 6.2, s * 1.55, 0.65, 0, "#5d432b");
    // Hides over a frame of poles, down to the axles.
    parts.push(painted(new THREE.BoxGeometry(0.08, 2.1, 6.1).rotateZ(-s * 0.06).translate(s * 1.72, 1.95, 0), "#7d6244", s));
    parts.push(painted(new THREE.BoxGeometry(2.05, 0.1, 6.4).rotateZ(-s * 0.55).translate(s * 0.86, 3.52, 0), "#86694a", s * 2));
    for (const z of [-2, 2]) parts.push(painted(new THREE.CylinderGeometry(0.62, 0.62, 0.18, 14).rotateZ(Math.PI / 2).translate(s * 1.95, 0.62, z), "#4c3623", z));
  }
  return mergeGeometries(parts);
}
/** The beam it swings, shod with metal. */
const beam = () => mergeGeometries([painted(new THREE.CylinderGeometry(0.24, 0.26, 7.6, 10).rotateX(Math.PI / 2), "#6e5134"), painted(new THREE.CylinderGeometry(0.2, 0.34, 0.8, 10).rotateX(Math.PI / 2).translate(0, 0, 3.9), "#6f5a3c")]);
/** A cart with what they carry off: the cooking pots, bowls and copper of the temple (25:13-15). */
function cart() {
  const parts: THREE.BufferGeometry[] = [];
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, hex: string) => parts.push(painted(new THREE.BoxGeometry(w, h, d).translate(x, y, z), hex, x + z));
  box(1.5, 0.1, 2.6, 0, 0.85, 0, "#7b5b3a");
  for (const s of [-1, 1]) {
    box(0.08, 0.4, 2.6, s * 0.74, 1.08, 0, "#6d4f32");
    parts.push(painted(new THREE.CylinderGeometry(0.62, 0.62, 0.12, 18).rotateZ(Math.PI / 2).translate(s * 0.86, 0.62, -0.1), "#4f3823", s));
  }
  box(0.1, 0.1, 3, 0, 0.82, 2.6, "#6d4f32");
  const bowl = (r: number, h: number) => [[0.001, 0], [r * 0.6, 0], [r, h * 0.6], [r * 0.9, h], [r * 0.8, h], [r * 0.85, h * 0.6], [0.001, h * 0.2]].map(([x, y]) => new THREE.Vector2(x, y));
  for (let i = 0; i < 9; i++) parts.push(painted(new THREE.LatheGeometry(bowl(0.2 + 0.12 * rnd(i), 0.3 + 0.25 * rnd(i + 5)), 12).translate(-0.45 + (i % 3) * 0.45, 0.9 + (i > 5 ? 0.12 : 0), -0.95 + Math.floor(i / 3) * 0.75), i % 3 ? "#a8743a" : "#8f5a2c", i));
  return mergeGeometries(parts);
}

/** Trodden bare, metres round a spot (sceneLand.ts): before the breach, and the way the captives go. */
export const SIEGE_GROUND: [lat: number, lon: number, metres: number][] = [[BREACH[0] + 0.00024, BREACH[1], 24], ...Array.from({ length: 12 }, (_, i): [number, number, number] => {
  const [x, z] = wayAt(i * 9);
  return [BREACH[0] - z / 111320, BREACH[1] - x / 94600, 7.5];
})];

export function createSiege(ctx: StoryContext): Act {
  const group = new THREE.Group();
  const f = frameAt(ctx.project(...BREACH), 180);
  const [ox, oz] = f.xz(0, 0);
  const ground = (x: number, z: number) => ctx.standAt?.(x, z) ?? ctx.groundAt(x, z);
  const up = (x: number, z: number) => ground(...f.xz(x, z));
  const v = new THREE.Vector3();
  const seen = new THREE.Vector3();
  const earth = new THREE.MeshLambertMaterial({ vertexColors: true });
  const made: THREE.BufferGeometry[] = [];
  const mesh = (g: THREE.BufferGeometry) => {
    const m = new THREE.Mesh(g, earth);
    m.castShadow = m.receiveShadow = true;
    m.scale.setScalar(METER);
    m.frustumCulled = false;
    group.add(m);
    made.push(g);
    return m;
  };

  // --- The siege wall: a bank of earth all round, stakes along its top ------------
  const outline = TOWNS.find((t) => t.id === "jerusalen")!.eras.find((e) => e.id === "ezequias-manases")!.walls.map((p) => ctx.project(p[0], p[1]));
  const ring = (() => {
    const cx = outline.reduce((s, p) => s + p[0], 0) / outline.length;
    const cz = outline.reduce((s, p) => s + p[1], 0) / outline.length;
    const points: THREE.Vector3[] = [];
    // How far the city reaches each way, let out and rounded.
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      let r = 0;
      for (const [x, z] of outline) {
        const [dx, dz] = [x - cx, z - cz];
        const off = Math.abs(Math.atan2(Math.sin(Math.atan2(dz, dx) - a), Math.cos(Math.atan2(dz, dx) - a)));
        if (off < 0.42) r = Math.max(r, Math.hypot(dx, dz) * Math.cos(off));
      }
      points.push(new THREE.Vector3(cx + Math.cos(a) * (r + RING * METER), 0, cz + Math.sin(a) * (r + RING * METER)));
    }
    const curve = new THREE.CatmullRomCurve3(points, true);
    // (Its last point is its first again: kept, the bank there had no direction, and its corners were NaN.)
    return curve.getSpacedPoints(Math.round(curve.getLength() / (5 * METER))).slice(0, -1);
  })();
  const bank = mesh(new THREE.BufferGeometry());
  const stakes = manyOf(painted(new THREE.CylinderGeometry(0.5, 0.5, 1, 5).translate(0, 0.5, 0), "#ffffff"), earth, 1800);
  group.add(stakes.mesh);
  const TIMBER = ["#6d5034", "#7e6040", "#5a4129"].map((h) => new THREE.Color(h));
  let laid = NaN;
  /** Laid on the ground as drawn (again when a finer tile of it comes in). */
  const layBank = () => {
    const heights = ring.map((p) => ground(p.x, p.z));
    const sum = heights.reduce((s, y, i) => s + y * (1 + (i % 7)), 0);
    if (Math.abs(sum - laid) < 2 * METER) return;
    laid = sum;
    const profile: [number, number][] = [[-4.2, -1.2], [-1.6, 1.5], [-0.9, 2.1], [0.9, 2.1], [1.7, 1.4], [4.4, -1.2]];
    const pos: number[] = [];
    const n = ring.length;
    const at = (i: number, k: number): [number, number, number] => {
      const p = ring[i % n];
      const q = ring[(i + 1) % n];
      const l = Math.hypot(q.x - p.x, q.z - p.z);
      const w = profile[k][0] * (1 + 0.14 * Math.sin((i % n) * 1.3 + k));
      const [x, z] = [p.x - ((q.z - p.z) / l) * w * METER, p.z + ((q.x - p.x) / l) * w * METER];
      return [(x - ox) / METER, (ground(x, z) * 0.5 + heights[i % n] * 0.5) / METER + profile[k][1] * (1 + 0.1 * Math.sin((i % n) * 2.1 + k * 2)), (z - oz) / METER];
    };
    for (let i = 0; i < n; i++)
      for (let k = 0; k < profile.length - 1; k++) {
        const [a, b, c, d] = [at(i, k), at(i, k + 1), at(i + 1, k), at(i + 1, k + 1)];
        pos.push(...a, ...b, ...c, ...b, ...d, ...c);
      }
    bank.geometry.dispose();
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    if (g.getAttribute("normal").getY(9) < 0) {
      const p = g.getAttribute("position").array as Float32Array;
      for (let i = 0; i < p.length; i += 9) for (let k = 0; k < 3; k++) [p[i + 3 + k], p[i + 6 + k]] = [p[i + 6 + k], p[i + 3 + k]];
      g.computeVertexNormals();
    }
    bank.geometry = painted(g, "#85755e");
    bank.position.set(ox, 0, oz);
    // Its stakes, a little askew, a gap in every stretch.
    let i = 0;
    for (let k = 0; k < n && i < 1800; k++)
      for (const part of [0, 0.34, 0.67]) {
        const [p, q] = [ring[k], ring[(k + 1) % n]];
        if (k % 26 === 0) continue;
        v.set(mix(p.x, q.x, part), mix(heights[k], heights[(k + 1) % n], part) + 1.9 * METER, mix(p.z, q.z, part));
        stakes.put(v, 0.1 * (rnd(i) - 0.5), 0, 0.1 * (rnd(i + 9) - 0.5), 0.2, 1.5 + 0.4 * rnd(i + 3), 0.2, TIMBER[i % 3]);
        i++;
      }
    stakes.done();
  };

  // --- The ramp up to the wall, the ram on it, the rubble of the breach ------------
  const RAMP = { from: -46, to: -5, wide: 6.5, high: 2.4 };
  /** The ramp's height (metres) over the ground at a point of the frame. */
  const rampAt = (x: number, z: number) => (z < RAMP.from || z > RAMP.to + 6 ? 0 : RAMP.high * clamp01((z - RAMP.from) / (RAMP.to - RAMP.from)) * clamp01((RAMP.wide + 2.5 - Math.abs(x)) / 2.5));
  const rampGeometry = () => {
    const g = new THREE.PlaneGeometry(1, 1, 14, 30);
    const p = g.getAttribute("position");
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) * 2 * (RAMP.wide + 3);
      const z = mix(RAMP.from - 2, RAMP.to + 1, p.getY(i) + 0.5);
      p.setXYZ(i, -x, (up(x, z) - up(0, 0)) / METER + rampAt(x, z) - (Math.abs(x) > RAMP.wide + 2 ? 0.4 : 0) + 0.1 * Math.sin(x * 1.7 + z * 2.3), z);
    }
    g.computeVertexNormals();
    return g;
  };
  const ramp = mesh(new THREE.BufferGeometry());
  let ramped = NaN;
  const layRamp = () => {
    const sum = up(0, 0) + 2 * up(0, -30) + 3 * up(6, -15);
    if (!(Math.abs(sum - ramped) < 0.05 * METER)) {
      ramped = sum;
      ramp.geometry.dispose();
      ramp.geometry = painted(rampGeometry(), "#8b7a61");
      const n = ramp.geometry.getAttribute("normal");
      if (n.getY(0) < 0) {
        const p = ramp.geometry.getAttribute("position").array as Float32Array;
        for (let i = 0; i < p.length; i += 9) for (let k = 0; k < 3; k++) [p[i + 3 + k], p[i + 6 + k]] = [p[i + 6 + k], p[i + 3 + k]];
        ramp.geometry.computeVertexNormals();
      }
    }
    ramp.position.set(ox, up(0, 0), oz);
    ramp.rotation.y = 0;
  };
  const hut = mesh(shed());
  const ram = mesh(beam());
  const carts = [mesh(cart()), mesh(cart())];

  // --- The people -------------------------------------------------------------------
  // The camp: tents in rows behind the siege wall, soldiers on the march and at the ramp.
  const TENTS = Array.from({ length: 48 }, (_, i) => ({ x: -190 + (i % 12) * 33 + 9 * (rnd(i) - 0.5), z: -176 - Math.floor(i / 12) * 26 - 7 * rnd(i + 30), turn: 180 + 30 * (rnd(i + 60) - 0.5) }));
  const BLOCKS = [{ x: 92, z: -150, to: -1 }, { x: -96, z: -158, to: 1 }];
  const GUARDS = 22;
  const DIGGERS = 18;
  const siege = castOf([...TENTS.map(() => "tent"), ...BLOCKS.flatMap(() => Array.from({ length: 40 }, () => SOLDIER)), ...Array.from({ length: GUARDS }, () => SOLDIER), ...Array.from({ length: DIGGERS }, (_, i) => (i % 3 ? "babylonian" : SOLDIER))]);
  const STORM = 84;
  const breach = castOf([...Array.from({ length: STORM }, () => SOLDIER), ...Array.from({ length: 8 }, () => "babylonian")]);
  const TORCH = 22;
  const burning = castOf(Array.from({ length: TORCH }, () => SOLDIER));
  const ROWS = 34;
  const march = castOf([...Array.from({ length: ROWS * 4 }, (_, i) => PEOPLE[(i * 7 + (i >> 4)) % PEOPLE.length]), ...Array.from({ length: 24 }, () => SOLDIER), "ox", "ox", "ox", "ox", "babylonian", "babylonian"]);
  const nobody = castOf([]);

  const put = (o: (typeof siege.all)[number], x: number, z: number, heading: number, lift = 0) => {
    const [wx, wz] = f.xz(x, z);
    o.position.set(wx, ground(wx, wz) + lift * METER, wz);
    o.yaw = f.yaw(heading);
    o.visible = true;
  };
  /** How high one stands on the ramp, or climbing the rubble in the breach. */
  const heap = (x: number, z: number) => Math.max(rampAt(x, z), 1.7 * clamp01(1 - Math.abs(z) / 9) * clamp01((OPEN / 2 + 4 - Math.abs(x)) / 5));

  const besiege = (t: number) => {
    let n = 0;
    for (const s of TENTS) put(siege.all[n++], s.x, s.z, s.turn);
    BLOCKS.forEach((b) => {
      for (let i = 0; i < 40; i++) {
        const gone = 1.25 * t;
        const o = siege.all[n++];
        put(o, b.x + b.to * (gone - Math.floor(i / 4) * 1.7) + 0.2 * rnd(i), b.z + (i % 4) * 1.3 + 0.25 * rnd(i + 7), b.to * 90);
        walks(o, gone + 0.1 * (i % 3), t + 5, t);
      }
    });
    for (let i = 0; i < GUARDS; i++) {
      // On watch behind the bank, facing the city.
      const p = ring[(Math.round((i - GUARDS / 2) * 5 + ring.length * 0.75) + ring.length * 2) % ring.length];
      const o = siege.all[n++];
      const [dx, dz] = [ox - p.x, oz + 200 * METER - p.z];
      const l = Math.hypot(dx, dz);
      const [x, z] = [p.x - (dx / l) * 5 * METER, p.z - (dz / l) * 5 * METER];
      o.position.set(x, ground(x, z), z);
      o.yaw = Math.atan2(dx, dz);
      o.clip = undefined;
      o.visible = true;
    }
    for (let i = 0; i < DIGGERS; i++) {
      const o = siege.all[n++];
      const [x, z] = [(i % 2 ? 1 : -1) * (3 + 6.5 * rnd(i)), -42 + 26 * rnd(i + 11)];
      put(o, x, z, toward(x, z, 0, -8) + 40 * (rnd(i + 5) - 0.5), rampAt(x, z));
      loops(o, DIG[i % DIG.length], i);
    }
  };
  const assault = (t: number) => {
    const hole = smooth(GIVES + 0.8, GIVES + 2, t);
    for (let i = 0; i < STORM; i++) {
      // Six files behind the ram, off as the dust thins; through the breach they draw together into the street behind it, and are lost to sight there.
      const [file, row] = [i % 6, Math.floor(i / 6)];
      const x0 = (file - 2.5) * 2.1 + (Math.abs(file - 2.5) < 1 ? Math.sign(file - 2.5) * 2.4 : 0) + 0.5 * (rnd(i) - 0.5);
      const z0 = -17 - row * 2.1 - 0.7 * rnd(i + 8);
      const from = GIVES + 1.5 + row * 0.22 + 0.4 * rnd(i + 3);
      const ran = Math.max(0, t - from) * (2.6 + 0.3 * rnd(i + 6));
      const z = z0 + ran;
      const x = x0 * mix(1, 0.3, smooth(-8, 10, z));
      const o = breach.all[i];
      put(o, x, z, 0, heap(x, z));
      if (ran > 0) walks(o, ran, t - from, t);
      else o.clip = undefined;
      o.visible = z < 30;
    }
    for (let i = 0; i < 8; i++) {
      const o = breach.all[STORM + i];
      const s = i % 2 ? 1 : -1;
      const back = 5 * hole;
      put(o, s * 0.95, -14.6 - (i >> 1) * 1.35 - back, 0, rampAt(0, -14));
      loops(o, t < GIVES ? "carry" : undefined, 0);
    }
  };
  /** The ram's beam: drawn back and driven home every 1.1 s, till the wall gives way. */
  const strike = (t: number) => {
    const k = ((t + 0.2) % 1.1) / 1.1;
    const back = t > GIVES ? 0 : k < 0.7 ? smooth(0, 0.7, k) : 1 - ((k - 0.7) / 0.3) ** 2;
    const away = 5 * smooth(GIVES + 0.8, GIVES + 2, t);
    const y = up(0, -14) + rampAt(0, -14) * METER;
    const slope = -Math.atan((RAMP.high * METER + up(0, -6) - up(0, -40) - 0) / ((RAMP.to - RAMP.from) * METER));
    const [x, z] = f.xz(0, -12.5 - away);
    hut.position.set(x, y, z);
    hut.rotation.set(slope, f.yaw(0), 0, "YXZ");
    const [rx, rz] = f.xz(0, -8.6 - away - 1.7 * back);
    ram.position.set(rx, y + 1.75 * METER, rz);
    ram.rotation.set(slope, f.yaw(0), 0, "YXZ");
    return k;
  };

  // --- The fires: the temple first, then the palace and house after house -----------
  const wide = (place: [number, number]) => {
    const [x, z] = ctx.project(...place);
    return { x, z };
  };
  const temple = wide(TEMPLE);
  const palace = wide(PALACE);
  // Its porch to the east (towns.json `templo-salomon`).
  const house = frameAt(ctx.project(...TEMPLE), 84);
  const fire = createTempleFire(ctx, house, house.yaw(0));
  fire.group.visible = false;
  group.add(fire.group);
  type Blaze = CityFire & { big: number };
  const FIRES: Blaze[] = [
    { ...palace, r: 16, high: 10, from: -2, big: 6 },
    ...Array.from({ length: 84 }, (_, i): Blaze => {
      // Over the hill west of the temple and along the spur south of it, near ones and far.
      const west = i % 4 > 0;
      const [x, z] = west ? [temple.x - (150 + 420 * rnd(i + 100)) * METER, temple.z + (-260 + 620 * rnd(i + 200)) * METER] : [temple.x + (-60 + 120 * rnd(i + 100)) * METER, temple.z + (260 + 420 * rnd(i + 200)) * METER];
      return { x, z, r: 3.5, high: 4.5 + 4 * rnd(i + 400), from: -4 + 7 * rnd(i + 300), big: 3.4 };
    }),
  ];
  const burn = (rate: (n: number) => number, t: number) => {
    // (The flames and the smoke are templeFire.ts's: here only what flies off them.)
    const floor = fire.floor(ground);
    const high = t < TEMPLE_FALLS + 1 ? 17 : 5;
    for (let i = rate(26); i > 0; i--) ctx.emit("spark", v.set(temple.x, floor + high * METER, temple.z), 1, 10, 3);
  };
  /** Thin smoke still rising from what burned. */
  const smoulder = (rate: (n: number) => number, much: number) => {
    for (const b of FIRES) for (let i = rate((b.big > 5 ? 1.6 : 0.4) * much); i > 0; i--) ctx.emit("smoke", v.set(b.x + (Math.random() - 0.5) * b.r * METER, ground(b.x, b.z) + 1.5 * METER, b.z), 1, b.r * 0.6, 2.4 + 2 * Math.random());
  };
  const torches = Array.from({ length: TORCH }, () => new THREE.Vector3());
  /** Those who set it on fire: some run out of the court before it, torch in hand, and they all watch it come down. */
  const burners = (t: number) => {
    const floor = fire.floor(ground);
    for (let i = 0; i < TORCH; i++) {
      const o = burning.all[i];
      const s = i % 2 ? 1 : -1;
      const row = i >> 1;
      const [x1, z1] = [s * (5.5 + 1.9 * row + rnd(i)), 36 + 2.2 * (row % 4) + 1.6 * rnd(i + 9)];
      const [x0, z0] = [s * (2 + 0.8 * rnd(i + 5)), 23 + 1.2 * rnd(i + 6)];
      const runs = row < 4;
      const k = runs ? smooth(-1 + row * 0.5, 3.4 + row * 0.5, t) : 1;
      const [x, z] = [mix(x0, x1, k), mix(z0, z1, k)];
      const [wx, wz] = house.xz(x, z);
      o.position.set(wx, floor, wz);
      o.yaw = house.yaw(runs && k < 0.99 ? toward(x0, z0, x1, z1) : toward(x, z, 0, 0));
      o.visible = true;
      if (k < 0.99 && runs) walks(o, k * Math.hypot(x1 - x0, z1 - z0), t + 3, t);
      else if (i % 5 === 0) loops(o, "point", i);
      else o.clip = undefined;
      // (In the right hand, held out from the body.)
      const a = o.yaw;
      torches[i].set(wx + (Math.sin(a) * 0.3 - Math.cos(a) * 0.36) * METER, floor + 1.72 * METER, wz + (Math.cos(a) * 0.3 + Math.sin(a) * 0.36) * METER);
    }
  };

  // --- Led away ----------------------------------------------------------------------
  const FRONT = 70;
  const lead = (t: number) => {
    const gone = FRONT + 1.05 * t;
    for (let i = 0; i < ROWS * 4; i++) {
      const row = Math.floor(i / 4);
      const d = gone - row * 2.3 - 1.1 * rnd(i) - (row > 16 ? 9 : 0);
      const [x, z] = wayAt(d);
      const [x1, z1] = wayAt(d + 2);
      const o = march.all[i];
      put(o, x + ((i % 4) - 1.5) * 1.25 + 0.5 * (rnd(i + 40) - 0.5), z, toward(x, z, x1, z1) + 8 * (rnd(i + 70) - 0.5));
      walks(o, 1.05 * t + rnd(i + 90), t + 5, t);
      o.scale = 0.95 + 0.09 * rnd(i + 20);
      // Heads and shoulders down.
      o.tilt = [0.07 + 0.05 * rnd(i + 33), 0];
    }
    for (let i = 0; i < 24; i++) {
      const o = march.all[ROWS * 4 + i];
      const d = gone + 3 - Math.floor(i / 2) * 8.4;
      const [x, z] = wayAt(d);
      const [x1, z1] = wayAt(d + 2);
      put(o, x + (i % 2 ? 4.1 : -4.1) + 0.6 * (rnd(i) - 0.5), z, toward(x, z, x1, z1));
      walks(o, 1.05 * t + rnd(i), t + 5, t);
    }
    carts.forEach((c, i) => {
      const d = gone - 17 * 2.3 - 1.5 - i * 6.5;
      const [x, z] = wayAt(d);
      const [x1, z1] = wayAt(d + 2);
      const heading = toward(x, z, x1, z1);
      const [wx, wz] = f.xz(x, z);
      c.position.set(wx, ground(wx, wz), wz);
      c.rotation.y = f.yaw(heading);
      for (const s of [0, 1]) {
        const o = march.all[ROWS * 4 + 24 + i * 2 + s];
        const [ax, az] = wayAt(d + 3.1);
        put(o, ax + (s ? 0.55 : -0.55), az, heading);
        walks(o, 1.05 * t + s * 0.4, t + 5, t);
      }
      const o = march.all[ROWS * 4 + 28 + i];
      const [ax, az] = wayAt(d + 3.4);
      put(o, ax + 1.7, az, heading);
      walks(o, 1.05 * t, t + 5, t);
    });
  };

  let lastT = 0;
  let drawn: { scene: string; live: boolean } | null = null;
  let heard = new Set<string>();
  let clock = 0;
  const say = (name: Parameters<StoryContext["sound"]>[0], volume: number) => {
    if (heard.has(name)) return;
    heard.add(name);
    ctx.sound(name, volume);
  };
  return {
    group,
    models: (scene) => [...new Set((scene === "siege" ? siege : scene === "breach" ? breach : scene === "burning" ? burning : scene === "captives" ? march : nobody).all.map((o) => o.model))],
    at(scene, t, live) {
      const dt = live ? clamp01((t - lastT) / 0.1) * 0.1 : 0;
      lastT = t;
      drawn = { scene, live };
      const rate = (n: number) => Math.floor(n * dt + Math.random());
      const works = scene === "siege" || scene === "breach";
      // (Open again by the time they are led away.)
      bank.visible = stakes.mesh.visible = works;
      ramp.visible = works || scene === "burning" || scene === "captives";
      hut.visible = ram.visible = scene === "siege" || scene === "breach";
      for (const c of carts) c.visible = scene === "captives";
      fire.group.visible = scene === "burning";
      if (bank.visible) layBank();
      if (ramp.visible) layRamp();
      const at = { x: ox, z: oz, r: OPEN / 2 };
      if (scene === "siege") {
        besiege(t);
        strike(0.95);
        if (dt > 0) {
          say("march", 0.35);
          for (let i = rate(8); i > 0; i--) {
            const s = TENTS[Math.floor(Math.random() * 6) * 8 + 3];
            ctx.emit("smoke", v.set(...f.xz(s.x + 7, s.z + 9), 0).set(v.x, ground(v.x, v.y) + 0.6 * METER, v.y), 1, 0.4, 1.1);
          }
          for (let i = rate(5); i > 0; i--) ctx.emit("dust", siege.all[TENTS.length + Math.floor(Math.random() * 80)].position, 1, 2, 0.1);
        }
        return { list: siege.shown(), night: 0 };
      }
      if (scene === "breach") {
        assault(t);
        const k = strike(t);
        ctx.fallWalls("jerusalen", t < GIVES ? null : t - GIVES, at);
        if (dt > 0) {
          if (t < GIVES && k > 0.93) for (let i = rate(60); i > 0; i--) ctx.emit("dust", v.set(...f.xz((Math.random() - 0.5) * 5, -3), 0).set(v.x, up(0, -3) + (3 + 3 * Math.random()) * METER, v.y), 1, 1.5, 0.1);
          if (t >= GIVES) say("wallsFall", 0.8);
          if (t >= GIVES + 1.6) say("warCry", 0.5);
          const d = 1 - smooth(GIVES + 0.3, GIVES + 2.2, t);
          if (t >= GIVES) for (let i = rate(9 * d); i > 0; i--) ctx.emit("dust", v.set(...f.xz((Math.random() - 0.5) * OPEN, (Math.random() - 0.5) * 10), 0).set(v.x, up(0, 0) + 5 * Math.random() * METER, v.y), 1, 4, 0.22);
        }
        return { list: breach.shown(), night: 0, weather: { mode: "clear", haze: 0.35, wind: 7, windDir: 0.4 } };
      }
      if (scene === "burning") {
        fire.ask();
        burners(t);
        fire.lay(t, fire.floor(ground), FIRES, ground, torches.filter((_, i) => i % 3 === 0));
        if (dt > 0) {
          say("fire", 0.8);
          if (t >= TEMPLE_FALLS) say("wallsFall", 0.6);
          burn(rate, t);
        }
        return { list: burning.shown(), night: 0.45, weather: { mode: "clear", haze: 0.4, wind: 4, windDir: 0.4 } };
      }
      if (scene === "captives") {
        lead(t);
        if (dt > 0) {
          smoulder(rate, 1);
          for (let i = rate(9); i > 0; i--) ctx.emit("dust", march.all[Math.floor(Math.random() * ROWS * 4)].position, 1, 2, 0.09);
        }
        return { list: march.shown(), night: 0, weather: { mode: "clear", haze: 0.55, wind: 3, windDir: 0.4 } };
      }
      if (dt > 0) {
        smoulder(rate, 0.25);
        for (let i = rate(1.2); i > 0; i--) ctx.emit("dust", v.set(temple.x + (Math.random() - 0.5) * 300 * METER, ground(temple.x, temple.z), temple.z + (Math.random() - 0.3) * 300 * METER), 1, 20, 0.8);
      }
      return { list: nobody.shown(), night: 0, weather: { mode: "cloudy", haze: 0.4, wind: 7, windDir: 0.4 } };
    },
    /** The step is over and stands still: what burns goes on burning. */
    afloat() {
      const now = performance.now() / 1000;
      const dt = Math.min(0.1, now - clock);
      clock = now;
      if (!drawn?.live) return;
      const rate = (n: number) => Math.floor(n * dt + Math.random());
      if (drawn.scene === "burning") burn(rate, 60);
      else if (drawn.scene === "captives") smoulder(rate, 1);
      else return;
      ctx.requestRender();
    },
    subject(ref, scene): Subject | null {
      const still = (x: number, z: number, yaw: number): Subject => () => ({ pos: seen.set(x, ground(x, z), z), yaw });
      if (ref === "@temple") return () => ({ pos: seen.set(temple.x, scene === "burning" ? fire.floor(ground) : ground(temple.x, temple.z), temple.z), yaw: f.yaw(0) });
      // The nearer of the two companies on the march.
      if (ref === "@army")
        return (t) => {
          const [x, z] = f.xz(BLOCKS[0].x + 8 - 1.25 * t, BLOCKS[0].z + 2);
          return { pos: seen.set(x, ground(x, z), z), yaw: f.yaw(-90) };
        };
      if (ref === "@captives" && scene === "captives")
        return (t) => {
          const [x, z] = f.xz(...wayAt(FRONT + 1.05 * t));
          return { pos: seen.set(x, ground(x, z), z), yaw: f.yaw(180) };
        };
      if (ref === "@stage") return still(ox, oz, f.yaw(0));
      return null;
    },
    clear() {
      ctx.fallWalls("jerusalen", null);
      heard = new Set();
      drawn = null;
    },
    dispose() {
      fire.dispose();
      for (const m of group.children) (m as THREE.Mesh).geometry?.dispose();
      for (const g of made) g.dispose();
      stakes.mesh.dispose();
      earth.dispose();
    },
  };
}
