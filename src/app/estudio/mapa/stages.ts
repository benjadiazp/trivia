// Accounts staged at their place, each a scene of the effect
// `{ type: "stage", scene }` (journeys.json):
//
// - ladder: Jacob asleep near Luz, his head on a stone; in his dream a
//   stairway from the earth to the heavens. In the morning he sets the stone
//   up as a pillar (Génesis 28:11, 12, 18). The angels and what was above it
//   are not shown.
// - chariot: José in the faraón's second chariot, men calling out ahead of
//   him (Génesis 41:42, 43).
// - baptism: Jesús comes down to the Jordán, Juan puts him under the water
//   and he comes up; what came down like a dove (Mateo 3:13-16; Lucas 3:22).
// - lazarus: the cave outside Betania; the stone is taken away, Jesús looks
//   up and prays, calls, and Lázaro comes out in his linen (Juan 11:38-44).
// - gethsemane: Jesús prays on his knees a stone's throw from the three, who
//   sleep; the crowd comes with torches and lamps, Judas goes up to him
//   (Mateo 26:36-49; Lucas 22:41; Juan 18:3). It ends before the kiss.
// - golgotha: the stake with its title in three languages, nobody on it
//   (Juan 19:18-20); then, at dawn on the third day, the new tomb in the
//   garden, open, and the two Marías coming to it (Juan 19:41; Mateo 28:1, 2).
//
// Like tales.ts, every frame is a pure function of the step's second t. Each
// scene is laid out in metres round its place: x to the right and z ahead,
// for someone standing there and looking along `facing`.
//
// Illustration, not from the Bible: the spots, how many people, where they
// stand, the look of the rock and the stairway, the exact seconds. The
// research and the verses are in plans/estudio/stories.md.
import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { createWriting } from "./inscription";
import { SPOTS, TOMB } from "./stageSpots.mjs";
import { eyesOf, freeToLook, lookAt, releaseLooks } from "./gaze";
import { MODELS, type ModelInstance } from "./models";
import { moonAt, setCelestialOverride, setStoryFill } from "./sky";
import { METER } from "./units";
import type { StorySound } from "./ambience";
import type { Subject } from "./cinema";
import type { VfxKind } from "./vfx";

export type StageScene = "ladder" | "chariot" | "baptism" | "lazarus" | "gethsemane" | "golgotha";

type LatLon = [number, number];
type Key = [t: number, x: number, z: number];

export type StageContext = {
  scene: THREE.Scene;
  project: (lat: number, lon: number) => [number, number];
  groundAt: (x: number, z: number) => number;
  standAt?: (x: number, z: number) => number;
  inRiver?: (lat: number, lon: number) => boolean;
  /** Weathered limestone over the vertex colours (webgpu/materials.ts). */
  rock?: () => THREE.Material;
  sound: (name: StorySound, volume?: number) => void;
  emit: (kind: VfxKind, at: THREE.Vector3, count: number, spread?: number, scale?: number) => void;
};

/** How far from the east bank they stand in the river (metres). */
const SHORE = 9;
/** Where people stand or lie, trodden bare: in the scene's metres, and how far round. */
const BARE: Record<StageScene, [x: number, z: number, r: number][]> = {
  ladder: [[0, 0, 5]],
  // His way, and the people along it.
  chariot: Array.from({ length: 11 }, (_, i): [number, number, number] => [0, -46 + i * 8, 7.5]),
  // His way down the bank and back, clear of the reeds.
  baptism: [[0, 15, 13]],
  lazarus: [[0, -4.5, 4], [0, -0.5, 4], [0, 4, 6], [0, 9, 5]],
  gethsemane: [[0, 1, 6.5], [-14, -9, 4]],
  golgotha: [[0, 0, 5], [TOMB[0], TOMB[1] - 6, 7], [TOMB[0], TOMB[1], 4]],
};
/** The scenes' bare spots: the fields thin out round them (farmland.ts). */
export const stageSpots = (project: (lat: number, lon: number) => [number, number]) => (Object.keys(SPOTS) as StageScene[]).flatMap((s) => BARE[s].map(([x, z, r]) => ({ at: frameOf(s, project).xz(x, z), r: r * METER })));
/** Whether a point is on one of them: no grass, shrub or tree grows there (sceneLand.ts). */
export function stageGround(project: (lat: number, lon: number) => [number, number]) {
  const spots = stageSpots(project);
  return (x: number, z: number) => spots.some((c) => Math.abs(x - c.at[0]) < c.r && Math.abs(z - c.at[1]) < c.r && Math.hypot(x - c.at[0], z - c.at[1]) < c.r);
}
/** A scene's own metres on the map's ground. */
function frameOf(scene: StageScene, project: (lat: number, lon: number) => [number, number], at = SPOTS[scene].at) {
  const { facing } = SPOTS[scene];
  const [ox, oz] = project(at[0], at[1]);
  const b = THREE.MathUtils.degToRad(facing);
  const [sx, sz] = [Math.sin(b), -Math.cos(b)];
  // Ahead is (sx, sz); the right hand, a quarter turn clockwise from it.
  return {
    xz: (x: number, z: number): [number, number] => [ox + (sx * z - sz * x) * METER, oz + (sz * z + sx * x) * METER],
    /** The turn, in the world, of someone heading atan2(x, z) here. */
    yaw: (local: number) => Math.PI - b - local,
  };
}
/** When Gólgota's step passes from the stake to the third day's dawn. */
const THIRD_DAY = 9;
/** When Jacob's night passes to the morning. */
const MORNING = 14;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const hash = (i: number, s: number) => {
  const h = Math.sin(i * 127.1 + s * 311.7) * 43758.5453;
  return h - Math.floor(h);
};
/** Where a walk by keyframes is at t, and its heading while it moves. */
const walk = (keys: Key[], t: number) => {
  let i = 1;
  while (i < keys.length - 1 && keys[i][0] < t) i++;
  const [t0, x0, z0] = keys[i - 1];
  const [t1, x1, z1] = keys[i];
  const k = clamp01((t - t0) / (t1 - t0));
  const moving = t > t0 && t < t1 && Math.hypot(x1 - x0, z1 - z0) > 0.05;
  return { x: mix(x0, x1, k), z: mix(z0, z1, k), heading: moving ? Math.atan2(x1 - x0, z1 - z0) : null };
};

const paint = (g: THREE.BufferGeometry, hex: string, shade: (x: number, y: number, z: number) => number = () => 1) => {
  // An indexed shape is round, its normals shared; the others keep their edges.
  const round = !!g.index;
  g.deleteAttribute("uv");
  if (round) {
    g.computeVertexNormals();
    g = g.toNonIndexed();
  }
  const c = new THREE.Color(hex);
  const p = g.getAttribute("position");
  const out = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const k = shade(p.getX(i), p.getY(i), p.getZ(i));
    out.set([c.r * k, c.g * k, c.b * k], i * 3);
  }
  g.setAttribute("color", new THREE.BufferAttribute(out, 3));
  if (!round) g.computeVertexNormals();
  return g;
};
const merged = (parts: THREE.BufferGeometry[]) => {
  const g = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return g;
};
/** A ball with its vertices shared, kept while the props are made: joining them is the slow part. */
const balls = new Map<number, THREE.BufferGeometry>();
const ballOf = (detail: number) => {
  let g = balls.get(detail);
  if (!g) {
    const sphere = new THREE.IcosahedronGeometry(1, detail);
    sphere.deleteAttribute("uv");
    sphere.deleteAttribute("normal");
    balls.set(detail, (g = mergeVertices(sphere)));
  }
  return g.clone();
};
/** A boulder of broken limestone, w × h × d metres, its foot a little in the ground. */
const boulder = (w: number, h: number, d: number, seed: number) => {
  const g = ballOf(Math.min(6, Math.max(3, Math.round(Math.max(w, h, d)) + 1)));
  const p = g.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    // Broad lumps, then ledges and cracks.
    const k = 1 + 0.12 * Math.sin(x * 4.1 + y * 2.3 + seed) + 0.08 * Math.sin(z * 6.7 - x * 4.1 + seed * 2) + 0.045 * Math.sin(y * 15 + z * 3 + Math.sin(x * 6)) + 0.03 * Math.sin(x * 23 + z * 19 + seed) + 0.02 * Math.sin(y * 31 - z * 27);
    p.setXYZ(i, (x * k * w) / 2, (y * k * h) / 2, (z * k * d) / 2);
  }
  return g;
};
const ROCK = "#cdbf9f";
/**
 * A rock face with a way in, its front near z = 0 facing +z, in one piece with
 * the passage behind it: the rock turns into the opening and goes back into
 * the dark, so its walls have thickness from every side. `reach` is how far
 * the opening's edge is from its middle (0, MOUTH) at an angle; `hewn`, its
 * edge cut straight and the rock round it dressed smooth.
 */
const MOUTH = 0.45;
const rockTomb = (reach: (a: number) => number, angles: number[], w: number, h: number, hewn: boolean, rough: number[][] = []) => {
  const n = angles.length;
  const grit = (x: number, y: number, z: number) => 0.5 * Math.sin(x * 2.3 + y * 1.7 + z) + 0.3 * Math.sin(y * 4.9 - x * 3.1) + 0.2 * Math.sin(x * 9.7 + y * 7.3);
  // Rings from the back of the passage to the edge of the face: [how far out
  // of the opening (1: its edge, then on to the face's own edge), z, light].
  const rings: [number, number, number][] = [
    [0.8, -3.4, 0.01],
    [0.95, -2.6, 0.015],
    [1, -1.8, 0.03],
    [1, -1.1, 0.07],
    [1, -0.55, 0.18],
    [1, -0.16, 0.5],
    [1.04, -0.02, 0.95],
  ];
  const spread = [0.04, 0.1, 0.18, 0.28, 0.4, 0.52, 0.64, 0.76, 0.88, 1];
  const pos: number[] = [];
  const light: number[] = [];
  const point = (a: number, k: number, z: number, out: number): [number, number, number] => {
    const [s, c] = [Math.sin(a), Math.cos(a)];
    const r0 = reach(a) * k;
    // The face's own edge: a low dome, wider than tall, its foot in the ground.
    const r1 = (1 / Math.hypot(s / (w / 2), c / h)) * (1 + 0.07 * Math.sin(a * 5 + w) + 0.04 * Math.sin(a * 11));
    const r = mix(r0, r1, out);
    const [x, y] = [s * r, MOUTH + c * r];
    const lump = (hewn ? smooth(0.12, 0.4, out) : smooth(-0.1, 0.15, out)) * 0.42;
    // (A natural rock goes on down where the hillside falls away beside it: its edge hung in the air.)
    const foot = hewn ? 0 : 2.6 * out * smooth(0.3, -0.2, c);
    return [x, y - foot, z - 3.2 * out ** 2.2 + lump * grit(x, y, z)];
  };
  for (const [k, z, l] of rings)
    for (const a of angles) {
      // A natural passage is never even.
      const uneven = hewn ? 1 : 1 + 0.07 * Math.sin(a * 3 + z * 4) + 0.05 * Math.sin(a * 7 - z * 3);
      pos.push(...point(a, k * uneven, z, 0));
      light.push(l);
    }
  for (const o of spread)
    for (const a of angles) {
      pos.push(...point(a, 1.04, 0, o));
      light.push(1);
    }
  const count = rings.length + spread.length;
  pos.push(0, MOUTH, -3.4);
  light.push(0.01);
  const index: number[] = [];
  for (let j = 0; j + 1 < count; j++)
    for (let i = 0; i < n; i++) {
      const [p, q] = [j * n + i, j * n + ((i + 1) % n)];
      index.push(p, q, q + n, p, q + n, p + n);
    }
  for (let i = 0; i < n; i++) index.push(count * n, (i + 1) % n, i);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  const c = new THREE.Color(ROCK);
  const colours = new Float32Array(light.length * 3);
  light.forEach((l, i) => {
    const [x, y] = [pos[i * 3], pos[i * 3 + 1]];
    const k = l * (0.88 + 0.07 * Math.sin(y * 6 + x * 0.7) + 0.06 * Math.sin(x * 8.1 + y * 5.3));
    colours.set([c.r * k, c.g * k, c.b * k], i * 3);
  });
  g.setAttribute("color", new THREE.BufferAttribute(colours, 3));
  const lumps = [
    [0, h * 0.5, -6.4, w * 1.05, h * 1.5, 8.4, 1],
    [-w * 0.55, 0, -3.4, 4.6, h * 1.05, 5.4, 2],
    [w * 0.55, -0.1, -3.5, 5, h * 0.95, 5.6, 3],
    [-w * 0.66, -0.2, -0.6, 2, 1.3, 1.8, 4],
    [w * 0.64, -0.2, -0.4, 1.6, 1, 1.7, 5],
    ...rough,
  ].map(([x, y, z, a, b, d, s]) =>
    paint(boulder(a, b, d, s).translate(x, y, z), ROCK, (px, py, pz) => {
      // The rock behind reaches into the passage: dark there, as its walls are
      // (in full light it was a pale panel inside the right of the mouth).
      const out = pz > -4.6 && pz < -0.5 ? smooth(1.6, 2, Math.hypot(px, py - MOUTH)) : 1;
      return (0.88 + 0.08 * Math.sin(py * 7 + px) + 0.05 * Math.sin(px * 11 + pz * 9)) * mix(0.015, 1, out);
    })
  );
  return merged([g.toNonIndexed(), ...lumps]);
};
const turn = (n: number) => Array.from({ length: n }, (_, i) => (i / n) * Math.PI * 2);

/** The title's words (Juan 19:19) in the three languages of 19:20. The Greek is the Gospel's own; the other two are the usual wording of the same words. */
const TITLE = [["ישוע הנצרי", "מלך היהודים"], ["IESVS NAZARENVS", "REX IVDAEORVM"], ["ΙΗΣΟΥΣ Ο ΝΑΖΩΡΑΙΟΣ", "Ο ΒΑΣΙΛΕΥΣ", "ΤΩΝ ΙΟΥΔΑΙΩΝ"]];

/** From where the dove comes down to him, in the scene's metres: aslant, so that it is seen from its side and not head on. */
const DOVE_FROM = [4.5, 3.6];
const doveAt = (k: number): [number, number] => [0.45 + (1 - k) * DOVE_FROM[0], 0.5 + (1 - k) * DOVE_FROM[1]];
/** A white dove's body, its beak toward +z: breast, small round head, eyes, and the tail a spread fan. In metres, wings apart. */
function doveBody() {
  // Along it: z, how high its middle is, half its breadth and half its height.
  const line = [[-0.19, 0.004, 0.012, 0.008], [-0.14, 0, 0.034, 0.026], [-0.07, -0.004, 0.058, 0.052], [0, -0.006, 0.07, 0.069], [0.07, 0.004, 0.066, 0.069], [0.115, 0.026, 0.046, 0.052], [0.145, 0.05, 0.033, 0.037], [0.17, 0.062, 0.034, 0.035], [0.195, 0.062, 0.028, 0.028], [0.212, 0.056, 0.011, 0.011], [0.238, 0.048, 0.002, 0.002]];
  const around = 14;
  const g = new THREE.PlaneGeometry(1, 1, around, line.length - 1);
  const p = g.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const [z, y, w, h] = line[Math.floor(i / (around + 1))];
    const a = ((i % (around + 1)) / around) * Math.PI * 2;
    p.setXYZ(i, Math.cos(a) * w, y + Math.sin(a) * h, z);
  }
  const c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) c.set(p.getZ(i) > 0.205 ? [0.5, 0.33, 0.28] : [1, 1, 1], i * 3);
  g.deleteAttribute("uv");
  g.computeVertexNormals();
  g.setAttribute("color", new THREE.BufferAttribute(c, 3));
  const eyes = [-1, 1].map((s) => paint(new THREE.SphereGeometry(0.0062, 6, 5).translate(s * 0.031, 0.068, 0.178), "#1a1210"));
  return merged([g.toNonIndexed(), ...eyes, feathers(9, (q) => [Math.sin((q - 0.5) * 1.5) * 0.02, 0.002, -0.15], (q) => [Math.sin((q - 0.5) * 1.5) * 0.2, -0.012 * Math.cos((q - 0.5) * 3), -0.15 - Math.cos((q - 0.5) * 1.5) * 0.19])]);
}
/** A fan of `n` feathers from a root line to an edge (0-1 along each), a shade between two and each tip rounded. */
function feathers(n: number, root: (q: number) => number[], edge: (q: number) => number[]) {
  const [along, out] = [n * 6, 5];
  const g = new THREE.PlaneGeometry(1, 1, along, out);
  const p = g.getAttribute("position");
  const c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const q = (i % (along + 1)) / along;
    const k = Math.floor(i / (along + 1)) / out;
    // Across one feather, from edge to edge.
    const u = (q * n) % 1;
    const round = 1 - 0.09 * (2 * u - 1) ** 2;
    const [a, b] = [root(q), edge(q)];
    p.setXYZ(i, mix(a[0], b[0], k * round), mix(a[1], b[1], k * round), mix(a[2], b[2], k * round));
    const shade = 1 - 0.3 * k * (2 * u - 1) ** 6;
    c.set([shade, shade, shade * 1.01], i * 3);
  }
  g.deleteAttribute("uv");
  g.computeVertexNormals();
  g.setAttribute("color", new THREE.BufferAttribute(c, 3));
  return g.toNonIndexed();
}
/** One of its wings, open: `s` 1 toward +x. The arm out and forward to the wrist, the long feathers of the hand swept back from there. */
const doveWing = (s: number) =>
  feathers(
    16,
    (q) => [s * (0.04 + 0.33 * q), 0.03 + 0.03 * Math.sin(q * Math.PI), 0.065 + 0.075 * Math.sin(Math.min(1, q * 1.75) * Math.PI * 0.5) - 0.17 * Math.max(0, q - 0.55) ** 1.2],
    (q) => [s * (0.04 + 0.33 * q + 0.09 * q ** 3), 0.02, 0.065 - 0.17 - 0.03 * Math.sin(q * 5) - 0.02 * q],
  );

export function createStages(ctx: StageContext) {
  const stand = (x: number, z: number) => ctx.standAt?.(x, z) ?? ctx.groundAt(x, z);
  const group = new THREE.Group();
  group.visible = false;
  ctx.scene.add(group);

  // --- Props (metres, scaled by METER) -------------------------------------------
  const solid = new THREE.MeshLambertMaterial({ vertexColors: true });
  const rock = ctx.rock?.() ?? solid;
  const make = (g: THREE.BufferGeometry, m: THREE.Material = solid) => {
    const mesh = new THREE.Mesh(g, m);
    mesh.scale.setScalar(METER);
    mesh.castShadow = mesh.receiveShadow = m === solid || m === rock;
    group.add(mesh);
    return mesh;
  };
  // Lázaro's: a cave with a stone against it (Juan 11:38).
  // A natural mouth: wider at the foot, uneven all round, broken rock beside it.
  const caveReach = (a: number) => (Math.cos(a) > 0 ? 1.42 / Math.hypot(Math.sin(a) * 1.42, Math.cos(a)) : 1 / Math.hypot(Math.sin(a), Math.cos(a) / 2.4)) + 0.07 * Math.sin(a * 4 + 1) + 0.05 * Math.sin(a * 9);
  const cave = make(
    rockTomb(caveReach, turn(64), 8, 3, false, [
      [-3, 0.1, -0.7, 2.2, 2.2, 1.8, 11],
      [3.3, 0.1, -0.7, 2.3, 1.9, 1.8, 12],
      [-1.75, -0.15, 0.15, 0.9, 0.7, 0.7, 6],
    ]),
    rock
  );
  const caveStone = make(paint(boulder(2.4, 2.5, 0.9, 7).translate(0, 1, 0), "#d2c5a6"), rock);
  // Jesús's: new, cut in the rock (Mateo 27:60), its door straight, closed by a round stone.
  const doorReach = (a: number) => Math.min(0.6 / Math.max(1e-6, Math.abs(Math.sin(a))), (Math.cos(a) > 0 ? 1.05 : 1.9) / Math.max(1e-6, Math.abs(Math.cos(a))));
  // Its corners among the angles, or they would be cut off.
  const corner = Math.atan2(0.6, 1.05);
  const foot = Math.atan2(0.6, 1.9);
  const doorAngles = [...turn(64), corner, Math.PI - foot, Math.PI + foot, 2 * Math.PI - corner].sort((a, b) => a - b);
  const tomb = make(rockTomb(doorReach, doorAngles, 9, 3.4, true), rock);
  const roundStone = make(paint(new THREE.CylinderGeometry(1, 1, 0.34, 24).rotateX(Math.PI / 2), "#d8ccb0", (x, y) => 0.93 + 0.07 * Math.sin(x * 7 + y * 5)), rock);
  // Three upright stakes; the title on the middle one.
  const stakeWood = () => paint(new THREE.CylinderGeometry(0.1, 0.13, 4.9, 7, 6).translate(0, 1.95, 0), "#6d5038", (x, y) => 0.88 + 0.12 * Math.sin(y * 9 + x * 40));
  const stakes = [0, 1, 2].map(() => make(stakeWood()));
  // Narrower than tall: a wide one made a T of the stake.
  const board = make(paint(new THREE.BoxGeometry(0.6, 0.84, 0.05), "#b89a6c"));
  const title = createWriting(0.57, 0.81, 768, (map) => new THREE.MeshLambertMaterial({ map }));
  title.mesh.scale.setScalar(METER);
  group.add(title.mesh);
  // Jacob's stone, his pillow and then the pillar (Génesis 28:11, 18).
  const pillar = make(paint(boulder(0.4, 0.85, 0.34, 3), "#cbbfa4"));
  // The stairway of the dream: broad steps of light, fainter the higher they go.
  const STEPS = 150;
  const stairMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false });
  stairMaterial.userData.glow = 0.1;
  const stairs = make(
    merged(
      Array.from({ length: STEPS }, (_, i) => {
        const w = 5.5;
        const y = i * 0.62;
        const z = i * 0.8;
        const k = 0.62 * Math.pow(1 - i / STEPS, 1.5);
        // Each step's front catches the light; its top is dimmer.
        return merged([paint(new THREE.PlaneGeometry(w, 0.62).translate(0, y + 0.31, z), "#ffe9bd", () => k), paint(new THREE.PlaneGeometry(w, 0.8).rotateX(-Math.PI / 2).translate(0, y + 0.62, z + 0.4), "#e9d3ff", () => k * 0.12)]);
      })
    ),
    stairMaterial
  );
  // What Juan and Jesús saw come down, "en forma corporal, como una paloma" (Lucas 3:22).
  // Against a bright sky its shaded underside read as brown: it has some light of its own.
  const wingMaterial = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, emissive: "#ffffff", emissiveIntensity: 0.32 });
  const dove = new THREE.Group();
  dove.add(new THREE.Mesh(doveBody(), wingMaterial));
  const wings = [-1, 1].map((s) => new THREE.Mesh(doveWing(s), wingMaterial));
  dove.add(...wings);
  // A little over life size, to be seen from the shot.
  dove.scale.setScalar(METER * 1.9);
  group.add(dove);
  // The rings on the river, where they stand in it and as he goes under and comes up.
  // Soft at both edges: a crest, not a hoop.
  const ringGeometry = new THREE.RingGeometry(0.9, 1, 56, 4).rotateX(-Math.PI / 2);
  const crest = new Float32Array(ringGeometry.getAttribute("position").count * 4).fill(1);
  for (let i = 0; i < crest.length / 4; i++) crest[i * 4 + 3] = Math.sin((Math.floor(i / 57) / 4) * Math.PI);
  ringGeometry.setAttribute("color", new THREE.BufferAttribute(crest, 4));
  const rings = Array.from({ length: 9 }, () => {
    const m = make(ringGeometry, new THREE.MeshBasicMaterial({ color: "#cfe0e4", vertexColors: true, transparent: true, opacity: 0, depthWrite: false }));
    m.castShadow = m.receiveShadow = false;
    return m;
  });
  // The river is painted ground with no depth, so a body in it ended in a hard
  // cut. Round each lies what joins the two: the dark of the body under the
  // surface, fading out, and a broken line of water breaking on it.
  const collarGeometry = () => {
    const g = new THREE.PlaneGeometry(1, 1, 72, 9);
    const p = g.getAttribute("position");
    const c = new Float32Array(p.count * 4);
    for (let i = 0; i < p.count; i++) {
      const a = ((i % 73) / 72) * Math.PI * 2;
      const r = Math.floor(i / 73) / 9;
      p.setXYZ(i, Math.cos(a) * r, 0, Math.sin(a) * r);
      const edge = 0.44 + 0.05 * Math.sin(a * 5 + 1) + 0.03 * Math.sin(a * 11);
      const lap = Math.max(0, 1 - Math.abs(r - edge) / 0.12) * (0.35 + 0.65 * Math.max(0, Math.sin(a * 3 + 0.6) * Math.sin(a * 7 + 2)));
      const deep = 0.8 * (1 - smooth(0.3, 1, r));
      c.set([mix(0.03, 0.72, lap), mix(0.12, 0.8, lap), mix(0.15, 0.82, lap), Math.max(deep, lap * 0.75)], i * 4);
    }
    g.setAttribute("color", new THREE.BufferAttribute(c, 4));
    // Seen from above.
    g.setIndex([...g.getIndex()!.array].reverse());
    return g;
  };
  const collars = [0, 1].map(() => {
    const m = make(collarGeometry(), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }));
    m.castShadow = m.receiveShadow = false;
    return m;
  });
  // Torches and lamps of the crowd (Juan 18:3).
  const TORCHES = 11;
  const flameMaterial = new THREE.MeshBasicMaterial({ color: "#ffb14a", toneMapped: false });
  flameMaterial.userData.glow = 0.9;
  const poles = Array.from({ length: TORCHES }, () => make(paint(new THREE.CylinderGeometry(0.03, 0.022, 1.1, 5), "#5a3d22")));
  const flames = Array.from({ length: TORCHES }, () => make(new THREE.ConeGeometry(0.085, 0.34, 7), flameMaterial));
  const props: Record<StageScene, THREE.Object3D[]> = {
    ladder: [pillar, stairs],
    chariot: [],
    baptism: [dove, ...collars, ...rings],
    lazarus: [cave, caveStone],
    gethsemane: [...poles, ...flames],
    golgotha: [...stakes, board, title.mesh, tomb, roundStone],
  };
  const all = [...new Set(Object.values(props).flat())];
  for (const g of balls.values()) g.dispose();
  balls.clear();

  // --- The scene's own ground ------------------------------------------------------
  const spots = new Map<StageScene, ReturnType<typeof frameOf>>();
  const spotOf = (s: StageScene) => spots.get(s) ?? spots.set(s, frameOf(s, ctx.project, s === "baptism" ? offShore() : undefined)).get(s)!;
  /** SHORE metres out of the Jordán's east bank, at the place's latitude, wherever the river is painted. */
  function offShore(): LatLon {
    const [lat, lon] = SPOTS.baptism.at;
    const metre = 1 / (111320 * Math.cos(THREE.MathUtils.degToRad(lat)));
    let bank: number | null = null;
    for (let m = -1500; m < 1500; m++) if (ctx.inRiver?.(lat, lon + m * metre) && !ctx.inRiver(lat, lon + (m + 1) * metre)) bank = lon + m * metre;
    return bank === null ? [lat, lon] : [lat, bank - SHORE * metre];
  }

  // --- Who is there ------------------------------------------------------------------
  const inst = (model: string): ModelInstance => ({ model, position: new THREE.Vector3(), yaw: 0, scale: 1, dynamic: true, visible: true });
  const TOWN = ["israelite-man", "israelite-woman", "israelite-elder", "israelite-woman", "israelite-man", "israelite-shepherd"];
  const CROWD = 26;
  // Along his way, on both sides, two and three deep.
  const ONLOOKERS = 60;
  // The bank behind them, thick with growth as the Jordán's is (Jeremías
  // 12:5; Perspicacia «Jordán»): [model, x, z past the water's edge, size].
  const BANK: [string, number, number, number][] = [
    ...Array.from({ length: 13 }, (_, i): [string, number, number, number] => [`reeds-${i % 2}`, -21 + i * 3.1 + hash(i, 21) * 1.6 + (i > 5 ? 5 : 0), 0.2 + hash(i, 22) * 1.4, 0.75 + hash(i, 23) * 0.5]),
    ...Array.from({ length: 10 }, (_, i): [string, number, number, number] => ["shrub", -20 + i * 4.4 + hash(i, 24) * 2, 3.5 + hash(i, 25) * 4, 0.9 + hash(i, 26) * 0.9]),
    ...Array.from({ length: 9 }, (_, i): [string, number, number, number] => ["tamarisk", -26 + i * 6.2 + hash(i, 27) * 3, 8 + hash(i, 28) * 9, 0.9 + hash(i, 29) * 0.5]),
    ...Array.from({ length: 5 }, (_, i): [string, number, number, number] => [`poplar-${i % 2}`, -30 + i * 14 + hash(i, 30) * 6, 17 + hash(i, 31) * 12, 0.8 + hash(i, 32) * 0.4]),
  ];
  // The way down to the water is clear: in the growth, Jesús was hidden as he
  // came and as he left.
  for (const b of BANK) if (b[1] > 0.5 && b[1] < 5 && b[2] < 7) b[1] += 3.6;
  const cast: Record<StageScene, string[]> = {
    ladder: ["jacob"],
    chariot: ["chariot-egypt", "jose-gobernante", ...Array.from({ length: 6 }, () => "egyptian-man"), ...Array.from({ length: ONLOOKERS }, (_, i) => (i % 3 === 1 ? "egyptian-woman" : "egyptian-man"))],
    baptism: ["jesus", "juan-bautista", ...BANK.map((b) => b[0])],
    // Nobody but Jesús has a name tag here: Juan 11:38-44 names no disciple,
    // and the model "maria" is his mother, not Lázaro's sister.
    lazarus: ["jesus", "israelite-woman", "israelite-woman", "israelite-man", "israelite-fisherman", "israelite-shepherd", "israelite-man", "israelite-fisherman", ...Array.from({ length: 10 }, (_, i) => TOWN[i % TOWN.length]), "lazaro"],
    gethsemane: ["jesus", "pedro", "israelite-fisherman", "juan-apostol", "israelite-man", ...Array.from({ length: CROWD }, (_, i) => (i % 3 === 0 ? "soldier-rome" : i % 7 === 1 ? "levite-priest" : "israelite-man")), ...Array.from({ length: 9 }, () => "olive-tree")],
    golgotha: ["israelite-woman", "townswoman", "olive-tree", "olive-tree", "olive-tree", "olive-tree"],
  };
  const lists = new Map<StageScene, ModelInstance[]>();
  const listOf = (scene: StageScene) => lists.get(scene) ?? lists.set(scene, cast[scene].map(inst)).get(scene)!;
  const has = (o: ModelInstance, clip: string) => !!MODELS[o.model]?.anim?.clips[clip];

  /** Stands `o` at x, z facing `local` (a heading here), `sink` metres down. */
  const put = (scene: StageScene, o: ModelInstance, x: number, z: number, local: number, sink = 0, clip?: string, tilt?: [number, number]) => {
    const s = spotOf(scene);
    const [wx, wz] = s.xz(x, z);
    o.position.set(wx, stand(wx, wz) - sink * METER, wz);
    o.yaw = s.yaw(local);
    o.scale = 1;
    o.visible = true;
    o.clip = clip && has(o, clip) ? { name: clip, start: 0 } : undefined;
    o.tilt = tilt;
    return o;
  };
  /** Bends over at `from` and stays bent: the clip alone would be up again a second later. */
  const bowing = (from: number, t: number) => ({ name: "bow", start: t - Math.min(t - from, 0.95), once: true });
  const facing = (x: number, z: number, tx: number, tz: number) => Math.atan2(tx - x, tz - z);

  // Lázaro's: when the stone goes, he prays, he calls, Lázaro comes out.
  const L = { stone: 3.6, away: 5.8, pray: 6, call: 8.2, out: 9, stands: 12 };
  const J = { down: 0.5, in: 5.6, under: 7, below: 8.9, rise: 9.7, up: 11, dove: 11.6, on: 14.8 };
  const G = { come: 7, there: 14, judas: 17 };
  const lazarusAt = (t: number) => mix(-2.3, 1.7, clamp01((t - L.out) / (L.stands - L.out)));

  /** Where the scene's first figure is at t: a shot samples it many times over, so nobody else is placed. */
  const chariotAt = (t: number) => mix(-45, 22, clamp01(t / 14));
  const LAZARUS_STAND: [number, number] = [-0.8, 7.5];
  const jesusAt = (t: number) => walk([[0, -3.2, 13.2], [3.2, ...LAZARUS_STAND]], t);
  const leadAt = (scene: StageScene, t: number): [number, number] => {
    if (scene === "chariot") return [0, chariotAt(t)];
    if (scene !== "lazarus") return [0, 0];
    const p = jesusAt(t);
    return [p.x, p.z];
  };

  const place = (scene: StageScene, t: number) => {
    const list = listOf(scene);
    let n = 0;
    const next = () => list[n++];
    if (scene === "ladder") {
      const o = next();
      // On his back, his head on the stone; up by the pillar in the morning.
      if (t < MORNING) put(scene, o, 0.9, 0, Math.PI / 2, -0.14, undefined, [-Math.PI / 2 + 0.05, 0]);
      else put(scene, o, -0.75, 0.15, facing(-0.75, 0.15, 0, 0), 0, "water");
    } else if (scene === "chariot") {
      const z = chariotAt(t);
      put(scene, next(), 0, z, 0);
      // Beside the driver (part of the chariot's model), on the side the camera
      // is: behind him he was hidden, and the driver was taken for José.
      const jose = put(scene, next(), -0.38, z - 1.4, 0, -0.62);
      jose.ride = true;
      // Men running ahead, calling out (41:43).
      for (let i = 0; i < 6; i++) put(scene, next(), (i % 2 ? 1 : -1) * (1.2 + (i >> 1) * 0.35), z + 6 + (i >> 1) * 2.4, 0);
      for (let i = 0; i < ONLOOKERS; i++) {
        const side = i % 2 ? 1 : -1;
        const x = side * (3.6 + (i % 3) * 1.1 + hash(i, 1) * 0.7);
        const pz = -30 + i * 0.95 + hash(i, 2) * 1.2;
        const o = put(scene, next(), x, pz, facing(x, pz, 0, z + 2));
        // Each bows as he comes near, and stays so till he has gone by.
        const from = ((pz - 11 - hash(i, 9) * 3 + 45) / 67) * 14;
        if (t >= from && z < pz + 7) o.clip = bowing(from, t);
      }
    } else if (scene === "baptism") {
      // Down the bank and in, across the view; he is laid back on the water
      // before Juan, who stands at his shoulder a step farther in (nearer, the
      // two were one body; and laid back toward him, his head went behind
      // Juan's: it goes down where he stood, his feet moving away under him), wholly under it for a moment, and raised (bautismo:
      // "inmersión"). The slow way down and up is what shows it.
      const DEEP = 0.95;
      const wadeAt = (z: number) => smooth(SHORE + 0.5, SHORE - 6, z) * DEEP;
      const w = walk([[J.down, 3.4, SHORE + 5.5], [J.in, 0, 0]], t);
      const out = walk([[J.on + 0.6, 0, 0], [J.on + 6, 3, SHORE + 5]], t);
      const p = t > J.on + 0.6 ? out : w;
      const back = smooth(J.under, J.below, t) * (1 - smooth(J.rise, J.up, t));
      put(scene, next(), p.x - back * 1.4, p.z, p.heading ?? (t < J.up ? -Math.PI / 2 : -Math.PI * 0.72), wadeAt(p.z) + back * 0.2, undefined, back > 0.001 ? [-back * 1.2, 0] : undefined);
      // No name over empty water while he is under it.
      list[0].untagged = back > 0.6;
      const juan = put(scene, next(), 0.78, 0.62, Math.PI + 0.75, DEEP);
      // His arms out to him and leaning over him, from laying him back till he
      // stands again: bowing, they hung at his sides.
      const holds = smooth(J.under - 0.6, J.under + 0.2, t) * (1 - smooth(J.up - 0.2, J.up + 0.6, t));
      if (holds > 0.3 && has(juan, "carry")) juan.clip = { name: "carry", start: 9 };
      juan.tilt = holds > 0 ? [0.5 * holds, 0] : undefined;
      // His name lay over Jesús as he passes behind him, and over the dove as it comes.
      juan.untagged = (t > 3 && t < 5) || (t > J.dove + 1.6 && t < J.on + 4.4);
      BANK.forEach(([, x, z, size], i) => {
        put(scene, next(), x, SHORE + z, i * 1.3).scale = size;
      });
    } else if (scene === "lazarus") {
      const [jx, jz] = LAZARUS_STAND;
      const jesus = jesusAt(t);
      put(scene, next(), jesus.x, jesus.z, jesus.heading ?? facing(jx, jz, 0, 0), 0, t >= L.call && t < L.call + 2.2 ? "point" : undefined, t > L.pray && t < L.call ? [-0.13, 0] : undefined);
      const sisters: [number, number][] = [[-2.6, 8.2], [-3.5, 7.6]];
      for (const [x, z] of sisters) put(scene, next(), x, z, t < 6 ? facing(x, z, jx, jz) : facing(x, z, 0, 0));
      // Two men take the stone away, then step back from it.
      for (const s of [0, 1]) {
        const push = smooth(L.stone, L.away, t);
        const m = walk([[L.away + 0.3, 1 - s * 0.7, 1.35 + s * 0.25], [L.away + 2.8, 5.5 + s, 4.5 + s]], t);
        if (t < L.away + 0.3) put(scene, next(), -1.7 - s * 0.7 + push * 2.7, 1.35 + s * 0.25, Math.PI / 2, 0, t > L.stone ? "pull" : undefined);
        else put(scene, next(), m.x, m.z, m.heading ?? facing(m.x, m.z, 0, 0));
      }
      const disciples: [number, number][] = [[-1.9, 10.3], [-0.2, 10.8], [1.2, 10.6]];
      for (const [x, z] of disciples) put(scene, next(), x, z, facing(x, z, 0, 0));
      for (let i = 0; i < 10; i++) {
        const a = -0.95 + (i / 9) * 1.75;
        const r = 9.5 + hash(i, 3) * 2.6;
        const x = Math.sin(a) * r + 3;
        const z = Math.cos(a) * r + 1;
        put(scene, next(), x, z, facing(x, z, 0, 0) + (hash(i, 4) - 0.5) * 0.3);
      }
      // Lázaro, his hands, feet and face bound (Juan 11:44): out of the dark in
      // short steps, swaying, his arms by his sides.
      const sway = Math.sin(t * 5.2) * 0.05 * (1 - smooth(L.stands - 0.4, L.stands, t));
      put(scene, next(), 0, lazarusAt(t), 0, 0, undefined, [0.03, sway]);
    } else if (scene === "gethsemane") {
      // He gets up as they come (Mateo 26:46).
      const risen = t > G.come + 1.5;
      put(scene, next(), 0, 0, risen ? 0 : Math.PI * 0.85, 0, risen ? undefined : "pray");
      // Pedro, Santiago and Juan, asleep; awake when he has woken them.
      const sleepers: [number, number, number][] = [[-14, -9, 0.4], [-15.8, -7.6, 2.2], [-13, -11, -0.9]];
      sleepers.forEach(([x, z, a], i) => {
        const up = t > G.come + 1.5 + i * 0.5;
        const w = walk([[G.come + 2 + i * 0.5, x, z], [G.there - 1 + i * 0.4, -4.4 - i * 1.1, 0.4 - (i % 2) * 1.2]], t);
        if (up) put(scene, next(), w.x, w.z, w.heading ?? 0);
        else put(scene, next(), x, z, a, -0.14, undefined, [-Math.PI / 2 + 0.06, 0]);
      });
      // Judas ahead of the crowd; he goes up to him alone. It ends there.
      const front = mix(75, 9, smooth(1, G.there, t));
      const judas = walk([[G.there, 0.6, 7.5], [G.judas, 0.2, 1.15]], t);
      put(scene, next(), t < G.there ? 0.6 : judas.x, t < G.there ? front - 1.5 : judas.z, Math.PI);
      for (let i = 0; i < CROWD; i++) {
        const row = Math.floor(i / 6);
        const x = ((i % 6) - 2.5) * 1.35 + (hash(i, 5) - 0.5) * 0.7;
        const z = front + row * 1.7 + hash(i, 6) * 0.8;
        put(scene, next(), x, z, Math.PI + (hash(i, 7) - 0.5) * 0.25);
      }
      const trees: [number, number][] = [[-8, 5], [7, 3], [-6, -9], [9, -8], [-19, -3], [-11, 14], [10, 15], [-20, -14], [6, -21]];
      trees.forEach(([x, z], i) => {
        const o = put(scene, next(), x, z, i * 1.7);
        o.scale = 0.95 + hash(i, 8) * 0.3;
      });
    } else {
      // The two Marías on the way to the tomb at dawn (Mateo 28:1).
      for (const s of [0, 1]) {
        const o = next();
        const w = walk([[THIRD_DAY, TOMB[0] - 4 - s, TOMB[1] - 20 - s], [THIRD_DAY + 6, TOMB[0] - 0.7 - s * 1.1, TOMB[1] - 5.5 - s * 0.8]], t);
        put(scene, o, w.x, w.z, w.heading ?? facing(w.x, w.z, ...TOMB));
        o.visible = t >= THIRD_DAY;
      }
      for (const [i, x, z] of [[0, -9, -3], [1, 9.5, -2], [2, -11, 5], [3, 12, 6]]) {
        const o = put(scene, next(), TOMB[0] + x, TOMB[1] + z, i * 1.9);
        o.scale = 0.9 + hash(i, 9) * 0.3;
      }
    }
    return list;
  };

  // --- Who looks at whom (gaze.ts) ---------------------------------------------------
  const seen = new THREE.Vector3();
  const lookAll = (who: ModelInstance[], at: ModelInstance | THREE.Vector3) => {
    if ("model" in at) eyesOf(at, seen);
    else seen.copy(at);
    for (const o of who) lookAt(o, freeToLook(o.clip?.name) ? seen : null);
  };
  const spot = new THREE.Vector3();
  /** A point `y` metres over the ground at x, z of the scene. */
  const pointAt = (scene: StageScene, x: number, y: number, z: number) => {
    const [wx, wz] = spotOf(scene).xz(x, z);
    return spot.set(wx, stand(wx, wz) + y * METER, wz);
  };
  const turnHeads = (scene: StageScene, t: number, list: ModelInstance[]) => {
    if (scene === "chariot") lookAll(list.slice(8), list[1]);
    else if (scene === "baptism") {
      const [jesus, juan] = list;
      // What comes down draws both their eyes (Mateo 3:16; Juan 1:32).
      const dove = t > J.dove + 0.4 && t < J.on + 0.6;
      const k = smooth(J.dove, J.on, t);
      const at = dove ? pointAt(scene, doveAt(k)[0], mix(16, 2.1, k), doveAt(k)[1]) : null;
      lookAll([jesus], at ?? juan);
      lookAll([juan], at ?? jesus);
    } else if (scene === "lazarus") {
      const jesus = list[0];
      const lazaro = list[list.length - 1];
      const out = t > L.out - 0.2;
      // He looks to the tomb; "levantó los ojos al cielo" as he prays (Juan 11:41).
      if (t > L.pray && t < L.call) lookAll([jesus], pointAt(scene, 0, 5, 1));
      else lookAll([jesus], pointAt(scene, 0, 1.3, 0));
      lookAll(list.slice(1, -1), out ? lazaro : t > L.stone && t < L.away ? pointAt(scene, 0, 1.2, 0) : jesus);
    } else if (scene === "gethsemane") {
      const [jesus, , , , judas] = list;
      if (t < G.come + 1.5) lookAt(jesus, null);
      else lookAll([jesus], judas);
      lookAll(list.slice(1, 5 + CROWD), jesus);
    } else if (scene === "golgotha") lookAll(list.slice(0, 2), pointAt(scene, TOMB[0], 1, TOMB[1]));
  };

  // --- The props at t ---------------------------------------------------------------
  const set = (scene: StageScene, m: THREE.Object3D, x: number, y: number, z: number, local = 0) => {
    const s = spotOf(scene);
    const [wx, wz] = s.xz(x, z);
    m.position.set(wx, ctx.groundAt(wx, wz) + y * METER, wz);
    m.rotation.set(0, s.yaw(local), 0);
    m.visible = true;
  };
  const setProps = (scene: StageScene, t: number, list: ModelInstance[]) => {
    for (const m of all) m.visible = false;
    group.visible = props[scene].length > 0;
    if (scene === "ladder") {
      if (t < MORNING) {
        set(scene, pillar, -0.95, 0.04, 0, Math.PI / 2);
        pillar.rotation.z = Math.PI / 2;
      } else set(scene, pillar, 0, 0.34, 0);
      const k = smooth(4.5, 8, t) * (1 - smooth(MORNING - 1.6, MORNING - 0.1, t));
      if (k > 0.002) {
        set(scene, stairs, 0, 0, 9);
        stairMaterial.opacity = k;
      }
    } else if (scene === "baptism") {
      // Laid back, the water moves where his body is, by Juan's hands, not over his feet.
      const back = smooth(J.under, J.below, t) * (1 - smooth(J.rise, J.up, t));
      const [ax, az] = spotOf(scene).xz(0, 0);
      const [bx, bz] = spotOf(scene).xz(1, 0);
      const ring = (i: number, o: ModelInstance, size: number, strength: number) => {
        const m = rings[i];
        const k = i === 1 ? 0 : back;
        const [x, z] = [o.position.x + (bx - ax) * 0.85 * k, o.position.z + (bz - az) * 0.85 * k];
        m.position.set(x, stand(x, z) + 0.03 * METER, z);
        m.scale.set(size * METER, METER, size * METER);
        (m.material as THREE.MeshBasicMaterial).opacity = strength;
        m.visible = strength > 0.01;
      };
      const [jesus, juan] = list;
      const wading = smooth(J.in - 1.2, J.in, t) * (1 - smooth(J.on + 0.6, J.on + 2, t));
      ring(0, jesus, 0.42 + 0.03 * Math.sin(t * 3), 0.3 * wading * (1 - smooth(J.under, J.below, t) * (1 - smooth(J.rise, J.up, t))));
      ring(1, juan, 0.42 + 0.03 * Math.sin(t * 2.6 + 1), 0.3);
      [J.in - 0.8, J.under + 0.9, J.below - 0.35, J.below + 0.35, J.rise + 0.35, J.up - 0.5, J.up + 0.4].forEach((from, i) => {
        const age = t - from;
        ring(2 + i, jesus, 0.5 + Math.max(0, age) * 0.7, age > 0 ? 0.4 * Math.max(0, 1 - age / 2.2) : 0);
      });
      // Round Jesús it stretches to his whole length as he is laid back, and is gone while he is under.
      const under = smooth(0.8, 0.98, back);
      [
        { o: jesus, long: 1 + 1.5 * back, strength: wading * (1 - under) },
        { o: juan, long: 1, strength: 1 },
      ].forEach(({ o, long, strength }, i) => {
        const m = collars[i];
        const k = i ? 0 : back;
        const [x, z] = [o.position.x + (bx - ax) * 0.95 * k, o.position.z + (bz - az) * 0.95 * k];
        const breath = 1 + 0.06 * Math.sin(t * 2.3 + i * 2);
        m.position.set(x, stand(x, z) + 0.02 * METER, z);
        m.rotation.y = Math.atan2(-(bz - az), bx - ax);
        m.scale.set(0.78 * long * breath * METER, METER, 0.7 * breath * METER);
        (m.material as THREE.MeshBasicMaterial).opacity = strength;
        m.visible = strength > 0.01;
      });
      const k = smooth(J.dove, J.on, t);
      if (k > 0 && t < J.on + 0.6) {
        const j = list[0].position;
        const y = mix(16, 2.1, k);
        const [x, z] = doveAt(k);
        set(scene, dove, x, y, z, Math.atan2(-DOVE_FROM[0], -DOVE_FROM[1]));
        dove.position.y = j.y + y * METER;
        // Gliding down on raised wings between short bursts of beats, then
        // reared back on them, its tail spread, as a dove comes to rest.
        dove.rotation.set(-0.1 - 0.55 * k, dove.rotation.y, 0, "YXZ");
        const beats = 0.35 + 0.65 * Math.max(smooth(0.75, 0.95, k), 0.5 + 0.5 * Math.sin(t * 2.6));
        wings.forEach((w, i) => (w.rotation.z = (i ? 1 : -1) * (0.42 + 0.62 * beats * Math.sin(t * 17))));
      }
    } else if (scene === "lazarus") {
      set(scene, cave, 0, 0, 0);
      const k = smooth(L.stone, L.away, t);
      set(scene, caveStone, k * 2.7, 0, 0.55 + k * 0.35);
      caveStone.rotation.z = -k * 0.35;
    } else if (scene === "gethsemane") {
      poles.forEach((p, i) => {
        const o = list[5 + Math.floor((i * CROWD) / TORCHES)];
        const yaw = o.yaw;
        p.position.set(o.position.x + (Math.cos(yaw) * 0.32 + Math.sin(yaw) * 0.25) * METER, o.position.y + 1.65 * METER, o.position.z + (-Math.sin(yaw) * 0.32 + Math.cos(yaw) * 0.25) * METER);
        p.rotation.set(0, yaw, 0);
        p.visible = true;
        const f = flames[i];
        const flick = 1 + 0.16 * Math.sin(t * 13 + i * 2.3) + 0.1 * Math.sin(t * 29 + i);
        f.position.copy(p.position);
        f.position.y += (0.55 + 0.15 * flick) * METER;
        f.scale.set(METER, METER * flick, METER);
        f.visible = true;
      });
    } else if (scene === "golgotha") {
      if (t < THIRD_DAY) {
        stakes.forEach((m, i) => set(scene, m, (i - 1) * 4.5, 0, i === 1 ? 0 : -0.8));
        set(scene, board, 0, 3.95, 0.14);
        set(scene, title.mesh, 0, 3.95, 0.17);
        title.paint("title", (c, w, h) => {
          c.fillStyle = "#e4d3ae";
          c.fillRect(0, 0, w, h);
          c.fillStyle = "#2a1c10";
          c.textAlign = "center";
          c.textBaseline = "middle";
          TITLE.forEach((lines, i) => {
            c.font = `${i ? 600 : 700} ${[132, 78, 66][i]}px Georgia, 'Times New Roman', serif`;
            lines.forEach((line, k) => c.fillText(line, w / 2, h * ([0.1, 0.41, 0.67][i] + k * [0.13, 0.095, 0.095][i]), w * 0.93));
          });
        });
      } else {
        // It looks to the sunrise.
        set(scene, tomb, TOMB[0], 0, TOMB[1], Math.PI);
        // Rolled away (Mateo 28:2), leaning by the door.
        set(scene, roundStone, TOMB[0] + 1.75, 0.95, TOMB[1] - 0.24, Math.PI);
      }
    }
  };

  // --- The sky, the light on the people --------------------------------------------
  // The full moon of 14 nisán, and Jacob's night (its moon is not told).
  let skySet = "";
  const setSky = (scene: StageScene | null, t = 0) => {
    const key = !scene ? "" : scene === "ladder" ? (t < MORNING ? "ladder" : "morning") : scene === "golgotha" ? (t < THIRD_DAY ? "" : "third") : scene === "gethsemane" ? "gethsemane" : scene;
    if (key === skySet) return;
    skySet = key;
    if (key === "ladder") setCelestialOverride({ hour: 23, moonDir: null });
    // The sun behind the camera, which looks east to the bank: ahead of it, its
    // reflection on the river wandered over the two of them as a white glow,
    // which no account tells. (No account gives the hour.)
    else if (key === "baptism") setCelestialOverride({ hour: 15.5, moonDir: null });
    else if (key === "morning") setCelestialOverride({ hour: 6.7, moonDir: null });
    else if (key === "gethsemane") setCelestialOverride({ hour: 23.5, moonDir: moonAt(23.5, 14.5) });
    else if (key === "third") setCelestialOverride({ hour: 6.4, moonDir: null });
    else setCelestialOverride(null);
  };
  const light: [number, number, number] = [0, 0, 0];
  let lit = false;
  const fill = () => light;
  const setFill = (scene: StageScene | null, t = 0) => {
    let on = false;
    if (scene === "ladder" && t < MORNING) {
      // Starlight enough to see him by, and the dream's own light.
      const k = smooth(4.5, 8, t) * (1 - smooth(MORNING - 1.6, MORNING - 0.1, t));
      light[0] = 0.1 + 0.16 * k;
      light[1] = 0.13 + 0.14 * k;
      light[2] = 0.2 + 0.1 * k;
      on = true;
    } else if (scene === "gethsemane") {
      // Moonlight, then the torches as they come near.
      const k = smooth(G.come + 1, G.there, t) * (1 + 0.05 * Math.sin(t * 11) + 0.03 * Math.sin(t * 23));
      light[0] = 0.16 + 0.1 * k;
      light[1] = 0.195 + 0.04 * k;
      light[2] = 0.28 - 0.05 * k;
      on = true;
    }
    if (on === lit) return;
    lit = on;
    setStoryFill(on ? fill : null);
  };

  const SOUNDS: Partial<Record<StageScene, [StorySound, number, number][]>> = {
    chariot: [["chariots", 0.5, 0.35], ["crowd", 2, 0.35]],
    gethsemane: [["march", G.come, 0.3], ["fire", G.there - 2, 0.2]],
  };
  let fired = new Set<string>();
  let lastT = 0;
  let current: StageScene | null = null;
  const live = (scene: StageScene, t: number, list: ModelInstance[]) => {
    for (const [name, time, volume] of SOUNDS[scene] ?? []) {
      if (t < time || fired.has(name)) continue;
      fired.add(name);
      if (t - time < 0.5) ctx.sound(name, volume);
    }
    const dt = Math.max(0, Math.min(0.1, t - lastT));
    lastT = t;
    // The water he displaces, going under and coming up out of it.
    if (scene === "baptism" && ((t > J.below - 0.7 && t < J.below + 0.1) || (t > J.rise + 0.1 && t < J.up + 0.3)) && Math.random() < dt * 26) ctx.emit("splash", out.copy(list[0].position).setY(stand(list[0].position.x, list[0].position.z)), 1, 0.7, 0.45);
    if (scene === "chariot" && Math.random() < dt * 7) ctx.emit("dust", list[0].position, 1, 1.2, 0.07);
  };

  const out = new THREE.Vector3();
  let mourners: ModelInstance[] | null = null;
  let alone: ModelInstance[] | null = null;
  return {
    /** Its meshes, hidden until its steps (their pipelines warmed ahead: scene.ts warmLater). */
    group,
    models: (scene: StageScene) => cast[scene],
    begin(scene: StageScene) {
      releaseLooks();
      current = scene;
      fired = new Set();
      lastT = 0;
    },
    /** Draws the scene at t; its figures. */
    at(scene: StageScene, t: number, playing: boolean) {
      if (current !== scene) this.begin(scene);
      const list = place(scene, t);
      turnHeads(scene, t, list);
      setProps(scene, t, list);
      if (playing) live(scene, t, list);
      else lastT = t;
      setSky(scene, t);
      setFill(scene, t);
      // Nothing of him, nor his name tag, while he is still inside.
      if (scene === "lazarus" && t < L.out - 0.5) return { list: (mourners ??= list.slice(0, -1)), night: 0 };
      // Wholly under the water nothing shows of Jesús, and his name alone on it
      // read as somebody apart from Juan: it goes under and comes up with him.
      if (scene === "baptism" && t > J.below - 0.15 && t < J.rise + 0.15) return { list: (alone ??= list.slice(1)), night: 0 };
      return { list, night: 0 };
    },
    /**
     * Where a shot's subject is (null: not one of these scenes'): "@stage"
     * its middle, "@stage2" its second place, "@stageLead" who it is about.
     * Each faces the way the scene does.
     */
    subject(ref: string, scene: StageScene): Subject | null {
      const s = spotOf(scene);
      const fixed = (x: number, z: number): Subject => () => {
        const [wx, wz] = s.xz(x, z);
        return { pos: out.set(wx, stand(wx, wz), wz), yaw: s.yaw(0) };
      };
      if (ref === "@stage") return fixed(0, 0);
      if (ref === "@stage2") return scene === "golgotha" ? fixed(...TOMB) : scene === "gethsemane" ? fixed(-14, -9) : fixed(0, 0);
      if (ref === "@stageLead") return (t) => fixed(...leadAt(scene, t))(t);
      return null;
    },
    clear() {
      if (current) releaseLooks();
      current = null;
      group.visible = false;
      setSky(null);
      setFill(null);
    },
    dispose() {
      this.clear();
      ctx.scene.remove(group);
      for (const m of all) if (m !== title.mesh) m.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
      title.dispose();
      for (const m of [...rings, ...collars]) (m.material as THREE.Material).dispose();
      for (const m of [solid, rock, stairMaterial, wingMaterial, flameMaterial]) m.dispose();
    },
  };
}
export type Stages = ReturnType<typeof createStages>;
