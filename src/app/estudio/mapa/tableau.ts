// A few people and things at a step's place, set out in data
// (src/data/tableaux.json), for a step whose text is one moment that needs no
// script of its own: Jesús at the well of Sicar, Zaqueo up his tree. The
// effect `{ type: "tableau", id }` (journeys.json). Accounts where things
// happen one after another are in stages.ts.
//
// Laid out as those: metres round `at`, x to the right and z ahead for
// someone looking along `facing`; a heading is in degrees from ahead to the
// right. Each of `cast`: a model; where it stands; which way it faces; a clip
// it holds; `to` [x, z] walked between the seconds `t`. `up` metres over the
// ground (in a tree); `show` [from, until] the seconds it is there. A name
// with a "+" is a thing made here (PROPS). `night` 0-1: how dark it is.
// "+brook" runs along `path` [x, z] downhill, `wide` metres across; "+cloud"
// gathers over the scene between the seconds `t` (`up`, `scale` in metres).
// `looks` [first, last, at]: those of the cast from `first` to `last` turn
// their heads to number `at` (gaze.ts), as listeners do to who speaks.
// Of a clip: `hold` keeps it at that second of its own (arms held up);
// `begin` plays it once from that second of the step, standing till then.
// `level`: over the ground of the scene's middle, not its own (on a ledge or a
// mound made here). `path` with `t`: the water runs down it between those
// seconds. `floor` (of the tableau): they stand on what the town built there
// (the temple's court), so many metres over the ground at the middle: the shots
// aim there, and nobody is shown, until the town has come. `first`: its model is
// asked for with those of the people the step names (Zaqueo hung in the air
// till his tree came). `inTown` (of the tableau): they stand among a town's
// houses, and its plan keeps so many metres round them open (townBuild.ts); 0:
// in the town, on open ground or a court of its own. A ship is `afloat`; with
// `aground` [how much its bow and its left side rise, metres a metre; how deep
// its keel lies] it is stuck fast. `sail`: how much of it is gathered up
// (models.ts). `decks` (of the tableau) [x0, z0, x1, z1, up]: floors made here
// (a quay, a paved court), `up` metres over the ground of the middle, and whoever
// comes onto one stands on it; with a sixth number they rise from `up` at z0 to
// that at z1 (a flight of steps). `lamps` (of the tableau) [x, z, up]: small
// flames, each with its glow, and the warm light of them all on people. `far` (of
// the tableau): how far from its step's place it may be, in degrees, when the land
// as drawn leaves no nearer ground for it (check-atlas.mjs). `wild` (of the
// tableau): no field is laid out within so many metres, whose rows are painted on
// the ground. A plant made here
// comes out from its root to its tips between the seconds `grow`, and is gone the
// same way between those of `wilt` (Jonás's, jonahPlant.ts). `dark` (of the
// tableau) [from, until]: its `night` comes and goes between those seconds.
import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import data from "@/data/tableaux.json";
import { steppedClip } from "./animation";
import type { Subject } from "./cinema";
import { ANGRY, ANGRY_WALK, LEAD_WALK, LED_LEFT, LED_RIGHT, RUN } from "./codeClips";
import { HOLD_WALK } from "./holdWalk";
import { booth, gourd, worm } from "./jonahPlant";
import { eyesOf, freeToLook, lookAt, releaseLooks } from "./gaze";
import { MODELS, type ModelInstance } from "./models";
import { clearingsOf } from "./stageSpots.mjs";
import { ravenFood, ravenMaterial, ravens } from "./ravens";
import { bigStones, chains, dyedCloth, fortStairs, mole, podium, tentCloth, upperRoom, workshop } from "./paulProps";
import { Pictures, softDot, tongue } from "./signs";
import { setStoryFill } from "./sky";
import type { Seat } from "./contactShadows";
import { METER } from "./units";
import type { VfxKind } from "./vfx";
import { floatShip } from "./water";

/** `holds`: a prop in the hands of someone whose clip is `carry`. `spar`: he fights whoever is ahead of him, facing him as he moves; his part of a turn (sparAt). `who`: his place among the people the step names, for one whose model is nobody's own. */
type Cast = { model: string; holds?: string; x: number; z: number; face?: number; clip?: string; to?: [number, number]; t?: [number, number]; up?: number; scale?: number; afloat?: boolean; aground?: [bow: number, side: number, deep: number]; sail?: number; show?: [number, number]; path?: [number, number][]; wide?: number; hold?: number; begin?: number; level?: boolean; spar?: number; who?: number; first?: boolean; grow?: [number, number]; wilt?: [number, number]; strength?: number };
type Tableau = { at: [number, number]; facing: number; bare: number; wild?: number; inTown?: number; night?: number; dark?: [from: number, until: number]; floor?: number; looks?: [first: number, last: number, at: number][]; decks?: [x0: number, z0: number, x1: number, z1: number, up: number, far?: number][]; lamps?: [x: number, z: number, up: number][]; cast: Cast[] };
export const TABLEAUX = data.tableaux as unknown as Record<string, Tableau>;
/** The ground their towns keep open for them. */
export const CLEARINGS = clearingsOf(TABLEAUX);

type Context = {
  scene: THREE.Scene;
  project: (lat: number, lon: number) => [number, number];
  groundAt: (x: number, z: number) => number;
  standAt?: (x: number, z: number) => number;
  /** The same, on a town's courts, steps and platforms (towns.ts surfaceAt). */
  floorAt?: (x: number, z: number) => number;
  /** Whether those are drawn yet: their heights are known a second or two before. */
  courtDrawn?: (x: number, z: number) => boolean;
  rock?: () => THREE.Material;
  masonry?: () => THREE.Material;
  /** The leaves of Jonás's plant (webgpu/leaf.ts). */
  leaf?: () => THREE.Material;
  brook?: () => { water: THREE.Material; bed: THREE.Material };
  /** Whom the flames of the lamps turn to. */
  camera?: THREE.Camera;
  /** Soft shadows under the seats set out (contactShadows.ts). */
  seats?: (list: Seat[]) => void;
  emit?: (kind: VfxKind, at: THREE.Vector3, count: number, spread?: number, scale?: number) => void;
};

/** A brook's winding course through the points of its `path`, a point every `step` metres. */
function courseOf(path: [number, number][], step: number) {
  const curve = new THREE.CatmullRomCurve3(path.map(([x, z]) => new THREE.Vector3(x, 0, z)));
  return curve.getSpacedPoints(Math.ceil(curve.getLength() / step)).map((p): [number, number] => [p.x, p.z]);
}
/** Where a tableau's metres fall on the map. */
function frameOf({ at, facing }: Tableau, project: Context["project"]) {
  const [ox, oz] = project(at[0], at[1]);
  const b = THREE.MathUtils.degToRad(facing);
  const [sx, sz] = [Math.sin(b), -Math.cos(b)];
  return { xz: (x: number, z: number): [number, number] => [ox + (sx * z - sz * x) * METER, oz + (sz * z + sx * x) * METER], yaw: (heading: number) => Math.PI - b - heading };
}
/** The same of one by its id, for what goes on over it (signs.ts). */
export const tableauFrame = (id: string, project: Context["project"]) => frameOf(TABLEAUX[id], project);
/** Where a story's people stand among the fields with no tableau of their own: Abrahán's family leaving Ur (journeys.json) stood waist-deep in the wheat. */
const UNSOWN: { at: [number, number]; r: number }[] = [{ at: [30.951, 46.105], r: 40 }];
/** Whether a point is on ground no field may reach (sceneLand.ts). */
export function wildGround(project: Context["project"]) {
  const spots = Object.values(TABLEAUX).flatMap((t) => (t.wild ? [{ at: project(...t.at), r: t.wild * METER }] : []));
  for (const u of UNSOWN) spots.push({ at: project(...u.at), r: u.r * METER });
  return (x: number, z: number) => spots.some((c) => Math.hypot(x - c.at[0], z - c.at[1]) < c.r);
}
/** The bare ground of the tableaux out in the country: the fields thin out round it (farmland.ts). */
export const tableauSpots = (project: Context["project"]) => Object.values(TABLEAUX).filter((t) => t.bare).map((t) => ({ at: project(...t.at), r: t.bare * METER }));
/** Whether a point is where a tableau's people stand: nothing grows there, in any year (sceneLand.ts). */
export function tableauGround(project: Context["project"]) {
  const spots = Object.values(TABLEAUX).map((t) => ({ at: project(...t.at), r: t.bare * METER }));
  // And nothing in a brook's water.
  for (const t of Object.values(TABLEAUX))
    for (const c of t.cast) if (c.path) for (const p of courseOf(c.path, 0.8)) spots.push({ at: frameOf(t, project).xz(p[0], p[1]), r: ((c.wide ?? 2) / 2 + 0.2) * METER });
  return (x: number, z: number) => spots.some((c) => Math.abs(x - c.at[0]) < c.r && Math.abs(z - c.at[1]) < c.r && Math.hypot(x - c.at[0], z - c.at[1]) < c.r);
}

export const tinted = (g: THREE.BufferGeometry, hex: string, seed = 0) => {
  const flat = g.index ? g.toNonIndexed() : g;
  flat.deleteAttribute("uv");
  const c = new THREE.Color(hex);
  const p = flat.getAttribute("position");
  const out = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const k = 0.9 + 0.1 * Math.sin(p.getY(i) * 23 + p.getX(i) * 9 + seed);
    out.set([c.r * k, c.g * k, c.b * k], i * 3);
  }
  flat.setAttribute("color", new THREE.BufferAttribute(out, 3));
  return flat;
};
/** Unhewn stones, laid three high over a course sunk in the ground: on a slope the lower side hung over it. */
function altar() {
  const rnd = (i: number) => ((Math.sin(i * 127.1) * 43758.5453) % 1 + 1) % 1;
  const list: number[][] = [];
  for (let row = -1; row < 3; row++)
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 3; j++) {
        const n = list.length + 1;
        list.push([(i - 1.5) * (0.37 - row * 0.025) + (rnd(n + 20) - 0.5) * 0.08, 0.1 + row * 0.27, (j - 1) * (0.37 - row * 0.025) + (rnd(n + 30) - 0.5) * 0.08, 0.35 + rnd(n) * 0.07, 0.3, 0.34 + rnd(n + 50) * 0.07]);
      }
  return rocks(list, 3, ["#c9b48c", "#a8977a", "#d6c8a6", "#b7a27c"]);
}
/** A litter on two poles at the height of the hands that carry it, and whoever is wound in linen on it (Lucas 7:12, 14). */
function bier(body: boolean) {
  const parts = [-0.3, 0.3].map((x) => tinted(new THREE.CylinderGeometry(0.03, 0.03, 3, 7).rotateX(Math.PI / 2).translate(x, 0.8, 0), "#6d5038"));
  parts.push(tinted(new THREE.BoxGeometry(0.6, 0.05, 1.95).translate(0, 0.83, 0), "#8a6a48"));
  if (!body) return mergeGeometries(parts);
  const wound = new THREE.CylinderGeometry(1, 1, 1.7, 14, 26, false).rotateX(Math.PI / 2);
  const p = wound.getAttribute("position");
  for (let v = 0; v < p.count; v++) {
    const z = p.getZ(v) / 1.7 + 0.5; // 0 at the feet
    const r = z > 0.86 ? 0.105 : z > 0.8 ? 0.08 : 0.12 + 0.1 * Math.sin(Math.min(1, z / 0.75) * 1.9);
    p.setXYZ(v, p.getX(v) * r * 1.15, 0.99 + p.getY(v) * r * 0.72 + 0.012 * Math.sin(z * 90), p.getZ(v));
  }
  wound.computeVertexNormals();
  parts.push(tinted(wound, "#e2d8bf"));
  return mergeGeometries(parts);
}

export const ball = (r: [number, number, number], at: [number, number, number], hex: string) => tinted(new THREE.SphereGeometry(1, 12, 8).scale(...r).translate(...at), hex);
const ROCKS = ["#c6b592", "#b3a17f", "#d2c4a3", "#a59474"];
/** The same shape shaded as one round surface: an icosahedron's faces share no points, and each showed. */
function smooth(g: THREE.BufferGeometry) {
  g.deleteAttribute("uv");
  g.deleteAttribute("normal");
  const whole = mergeVertices(g, 1e-4);
  whole.computeVertexNormals();
  return whole.toNonIndexed();
}
/** Rough stones [x, y, z, wide, high, deep], each lumpy in its own way. */
export function rocks(list: number[][], detail = 3, hex = ROCKS) {
  return mergeGeometries(list.map(([x, y, z, w, h, d], n) => {
    const g = new THREE.IcosahedronGeometry(1, detail);
    const p = g.getAttribute("position");
    for (let v = 0; v < p.count; v++) {
      const [a, b, c] = [p.getX(v), p.getY(v), p.getZ(v)];
      // Blocky (a stone has faces), with broad lumps, ledges and cracks.
      const q = (u: number) => Math.sign(u) * Math.abs(u) ** 0.72;
      const k = 1 + 0.1 * Math.sin(a * 4.1 + b * 2.3 + n * 1.7) + 0.07 * Math.sin(c * 6.7 - a * 4.1 + n * 3) + 0.04 * Math.sin(b * 15 + c * 3 + Math.sin(a * 6)) + 0.02 * Math.sin(a * 23 + c * 19 + n);
      p.setXYZ(v, x + (q(a) * k * w) / 2, y + (q(b) * k * h) / 2, z + (q(c) * k * d) / 2);
    }
    return tinted(smooth(g), hex[n % hex.length], n);
  }));
}
/** Smooth noise in about -1…1 at a point, in octaves from `f` up. */
function rough(x: number, y: number, z: number, f: number, octaves: number) {
  let sum = 0;
  for (let o = 0, a = 1; o < octaves; o++, a *= 0.55, f *= 2.03)
    sum += a * Math.sin(x * f + 1.7 * Math.sin(z * f * 0.9 + o * 2.1) + o) * Math.cos(y * f * 1.15 + 1.4 * Math.sin(x * f * 0.8 + o * 1.3)) * Math.cos(z * f * 0.95 + 0.9 * Math.sin(y * f + o));
  return sum;
}
type Block = [x: number, y: number, z: number, w: number, h: number, d: number];
/**
 * Living rock out of a few great blocks: broken into beds that stand out one
 * over another and cut by upright cracks, dark in them. Nothing over `top`
 * (where people stand).
 */
export function outcrop(blocks: Block[], detail: (n: number) => number, tones: [string, string], top = Infinity) {
  const [light, dark] = tones.map((t) => new THREE.Color(t));
  const c = new THREE.Color();
  const q = (u: number) => Math.sign(u) * Math.abs(u) ** 0.55;
  return mergeGeometries(blocks.map(([x, y, z, w, h, d], n) => {
    const g = new THREE.IcosahedronGeometry(1, detail(n));
    const p = g.getAttribute("position");
    const colour = new Float32Array(p.count * 3);
    for (let v = 0; v < p.count; v++) {
      const [px, py, pz] = [x + (q(p.getX(v)) * w) / 2, y + (q(p.getY(v)) * h) / 2, z + (q(p.getZ(v)) * d) / 2];
      const lumps = rough(px + n * 5, py * 1.4, pz, 0.8, 5);
      // The beds: each juts out at its top and is eaten away under it.
      const bed = (((py + 0.18 * Math.sin(px * 0.9 + pz * 0.7) + 0.1 * lumps) * 0.95) % 1 + 1) % 1;
      const wander = px * 1.1 + pz * 0.9 + 0.5 * Math.sin(py * 1.3 + n * 2);
      const crack = Math.max(0, 1 - Math.abs(Math.sin(wander)) * 7);
      const out = 0.2 * (bed - 0.5) + 0.2 * lumps - 0.35 * crack;
      const r = Math.hypot(px - x, pz - z) || 1;
      const high = py + 0.12 * lumps;
      p.setXYZ(v, px + ((px - x) / r) * out, high > top ? top + 0.015 * lumps : high, pz + ((pz - z) / r) * out);
      c.copy(light).lerp(dark, THREE.MathUtils.clamp(0.28 - 0.3 * lumps + 0.55 * crack + (bed < 0.16 ? 0.4 : 0), 0, 0.9)).toArray(colour, v * 3);
    }
    g.setAttribute("color", new THREE.BufferAttribute(colour, 3));
    return smooth(g);
  }));
}
/**
 * The rock at the foot of a slope that Moisés struck, split where the water
 * comes out (Éxodo 17:6; Números 20:11). Its face at z = 0, looking back at
 * us; darker than the ground, or it was lost against the slope behind.
 */
const crag = () => outcrop([[-2, 1.2, 2, 3.7, 5.2, 4], [2.15, 0.9, 2.1, 3.8, 4.2, 4], [0.3, 1.6, 4, 4.4, 7, 4.4], [-4.9, 0.2, 3, 3.6, 2.8, 4], [5.2, 0, 3.2, 4, 2.4, 3.8], [-3.4, 1.4, 4.4, 4, 5.4, 4], [-1.2, -0.05, 0, 1.2, 0.8, 0.9], [1.4, -0.1, -0.1, 1.2, 0.8, 1], [-3.3, -0.1, -0.2, 1.3, 0.7, 1], [3.6, -0.05, 0, 1, 0.7, 0.9]], (n) => (n < 6 ? 30 : 9), ["#a3866a", "#3c2e24"]);
/** The water coming out of the split, down to the brook at its foot. */
function spout() {
  const g = new THREE.PlaneGeometry(1, 1, 14, 22);
  const p = g.getAttribute("position");
  for (let v = 0; v < p.count; v++) {
    const [u, k] = [p.getX(v), 0.5 - p.getY(v)];
    p.setXYZ(v, u * (0.16 + 0.62 * k ** 1.4) + 0.05 * Math.sin(k * 9), 1.5 * (1 - k ** 1.8), 0.95 - 1.35 * k - 0.1 * Math.cos(u * 3.1) + 0.05 * Math.sin(u * 17 + k * 5));
  }
  g.computeVertexNormals();
  const out = tinted(g, "#e6f1f2");
  const [q, c] = [out.getAttribute("position"), out.getAttribute("color")];
  // Streaks, as falling water shows.
  for (let v = 0; v < q.count; v++) {
    const k = 0.62 + 0.38 * Math.sin(q.getX(v) * 41 + Math.sin(q.getY(v) * 5) * 2);
    c.setXYZ(v, c.getX(v) * k, c.getY(v) * (0.15 + 0.85 * k), c.getZ(v) * (0.25 + 0.75 * k));
  }
  return out;
}
/** A shelf of rock over a drop: its top level with y = 0 from the slope behind to its edge at z = 15, some 12 m of face under it (Perspicacia, «Nazaret»: a crag of about 12 m). */
function ledge() {
  const list: Block[] = [];
  for (let i = 0; i < 9; i++) {
    const x = (i - 4) * 4.2;
    const out = 1.1 * Math.sin(i * 2.1) - 0.12 * (i - 4) ** 2;
    list.push([x, -2.6, 4 + out, 5.6, 6.4, 22], [x + 1.4, -7, 3.4 + out, 6, 6.4, 21.6], [x - 0.8, -11.5, 4.4 + out * 1.3, 6.2, 7, 22]);
  }
  for (let i = 0; i < 10; i++) list.push([(i - 4.5) * 4 + Math.sin(i * 5) * 1.5, -10 - (i % 2), 18 + 2.2 * Math.sin(i * 3.3), 2 + (i % 3), 1.8 + (i % 2), 2.2]);
  return outcrop(list, (n) => (n < 27 ? 20 : 8), ["#c3ae88", "#6b563d"], 0);
}
/** The heap of stones they ate on, and its bread (Génesis 31:46; Perspicacia, «Galeed»: perhaps the shape of a table). */
function cairn() {
  const list: number[][] = [];
  // Broad at its foot, each course well inside the one under it, no two stones
  // alike: with its sides upright it looked like a well from afar.
  const rnd = (i: number) => (((Math.sin(i * 127.1) * 43758.5453) % 1) + 1) % 1;
  for (let row = 0; row < 3; row++)
    for (let i = 0; i < 15 - row * 4; i++) {
      const n = row * 20 + i;
      const a = (i / (15 - row * 4)) * Math.PI * 2 + row + (rnd(n) - 0.5) * 0.3;
      const r = 1.42 - row * 0.36 + (rnd(n + 40) - 0.5) * 0.22;
      const k = 0.8 + rnd(n + 80) * 0.5;
      list.push([Math.sin(a) * r, 0.08 + row * 0.2, Math.cos(a) * r * 0.82, 0.62 * k, 0.36 * k, 0.5 * k]);
    }
  // A few that rolled off it.
  for (let i = 0; i < 7; i++) list.push([Math.sin(i * 2.1 + 0.6) * (1.8 + rnd(i) * 0.5), 0.03, Math.cos(i * 2.1 + 0.6) * (1.6 + rnd(i + 9) * 0.4), 0.3 + rnd(i + 3) * 0.2, 0.22, 0.28]);
  for (let i = 0; i < 10; i++) list.push([Math.sin(i * 2.4) * 0.27 * Math.sqrt(i), 0.6, Math.cos(i * 2.4) * 0.22 * Math.sqrt(i), 0.62, 0.24, 0.5]);
  const food = [[-0.35, 0.1], [0.05, -0.28], [0.42, 0.15]].map(([x, z]) => loaf(x, 0.77, z, 0.15));
  return mergeGeometries([rocks(list, 2), ...food, ball([0.17, 0.06, 0.12], [0, 0.78, 0.25], "#7a3326")]);
}
/** The stone Jacob set up beside it (Génesis 31:45). */
const pillarStone = () => rocks([[0, 0.8, 0, 0.62, 1.9, 0.5]], 3, ["#c9bc9c"]);
/** A low line of rocks awash off the shore (Perspicacia, «Jope»: the reef that makes the harbour, some 100 m out), with a gap to sail through. Along x. */
const reef = () => outcrop(Array.from({ length: 34 }, (_, i) => i).flatMap((i): Block[] => {
  const x = (i - 17) * 5.2 + 1.5 * Math.sin(i * 7);
  if (x > 22 && x < 44) return [];
  return [[x, 0.1, 4 * Math.sin(i * 1.9), 6 + 2 * Math.sin(i * 3), 2.6 + 1.2 * Math.sin(i * 5.3), 5]];
}), () => 8, ["#7b705d", "#3a352c"]);
/** Bread and wine on a mat: round flat loaves, a jar, two cups. */
function meal() {
  const parts = [tinted(new THREE.BoxGeometry(1.25, 0.03, 0.8).translate(0, 0.02, 0), "#a5482f")];
  for (const [x, y, z] of [[-0.35, 0.07, 0.1], [-0.32, 0.12, 0.08], [-0.36, 0.17, 0.11], [-0.08, 0.07, -0.15], [0, 0.07, 0.2]]) parts.push(ball([0.15, 0.03, 0.15], [x, y, z], "#c08a4a"));
  const line = [[0.07, 0], [0.13, 0.1], [0.14, 0.2], [0.07, 0.3], [0.05, 0.36], [0.075, 0.4]].map(([x, y]) => new THREE.Vector2(x, y));
  parts.push(tinted(new THREE.LatheGeometry(line, 16).translate(0.4, 0.03, 0.05), "#a4603c"));
  for (const x of [0.2, 0.32]) parts.push(tinted(new THREE.CylinderGeometry(0.045, 0.03, 0.1, 10).translate(x, 0.08, -0.22), "#8d5433"));
  return mergeGeometries(parts);
}
/** Six stone jars of 44 to 66 litres (Juan 2:6; Perspicacia, «Medida»: a bato, 22 l), in a row. */
function stoneJars() {
  const line = [[0.001, 0], [0.15, 0], [0.15, 0.06], [0.2, 0.12], [0.25, 0.35], [0.25, 0.6], [0.22, 0.68], [0.25, 0.71], [0.25, 0.76], [0.2, 0.76], [0.19, 0.62], [0.001, 0.61]].map(([x, y]) => new THREE.Vector2(x, y));
  // Filled to the brim (Juan 2:7), with wine by now.
  return mergeGeometries(Array.from({ length: 6 }, (_, i) => i).flatMap((i) => {
    const at: [number, number, number] = [(i - 2.5) * 0.66, 0, i % 2 ? 0.1 : -0.06];
    return [tinted(new THREE.LatheGeometry(line, 20).translate(...at), i % 2 ? "#e2d9c2" : "#d5cab0", i), tinted(new THREE.CylinderGeometry(0.2, 0.2, 0.02, 18).translate(at[0], 0.72, at[2]), "#5c0f1c")];
  }));
}
/** Two-handled jars of wine or oil set down on a quay or by an inn: their points in the sand, leaning on one another, two of them lying. (The town kit's stack of jars looked like a brick tower this near.) */
function amphorae() {
  const line = [[0.001, 0], [0.03, 0.01], [0.04, 0.07], [0.1, 0.18], [0.165, 0.34], [0.185, 0.5], [0.16, 0.6], [0.075, 0.68], [0.058, 0.74], [0.06, 0.82], [0.082, 0.84], [0.082, 0.87], [0.055, 0.87], [0.05, 0.78]].map(([x, y]) => new THREE.Vector2(x, y));
  const jar = (hex: string, n: number) =>
    mergeGeometries([
      tinted(new THREE.LatheGeometry(line, 16), hex, n),
      ...[-1, 1].map((s) => tinted(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0.06, 0.8], [0.13, 0.81], [0.155, 0.74], [0.13, 0.62]].map(([x, y]) => new THREE.Vector3(s * x, y, 0))), 8, 0.016, 5), hex, n)),
    ]);
  const clay = ["#b06f48", "#a5633f", "#bd8058", "#99593a", "#c39267"];
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 9; i++) {
    const [row, k] = [Math.floor(i / 3), i % 3];
    const lean = 0.1 + 0.05 * Math.sin(i * 3.7);
    parts.push(jar(clay[(i * 2) % 5], i).rotateY(i * 1.3).rotateX(-lean).rotateZ(0.07 * Math.sin(i * 5.1)).translate((k - 1) * 0.4 + (row % 2) * 0.18, -0.07, row * 0.36 - 0.3));
  }
  for (const [x, z, turn, n] of [[0.15, -0.85, 1.3, 1], [-0.75, -0.6, 0.5, 3]]) parts.push(jar(clay[n], n).rotateX(Math.PI / 2).rotateY(turn).translate(x, 0.17, z));
  return mergeGeometries(parts);
}
/** Twelve baskets of what was left over (Marcos 6:43). */
function baskets() {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 12; i++) {
    const [x, z] = [i * 0.55, i % 2 ? 0.12 : 0];
    parts.push(tinted(new THREE.CylinderGeometry(0.22, 0.16, 0.26, 14, 5).translate(x, 0.13, z), i % 3 ? "#a07a45" : "#8f6a3a", i * 3));
    for (let k = 0; k < 5; k++) parts.push(ball([0.1, 0.05, 0.1], [x + Math.cos(k * 1.26 + i) * 0.1, 0.28 + (k % 2) * 0.03, z + Math.sin(k * 1.26 + i) * 0.1], "#c59250"));
  }
  return mergeGeometries(parts);
}
/** Sticks thrown on a fire (Hechos 28:3): its flames are particles (at, below). */
const sticks = () => mergeGeometries([
  ...Array.from({ length: 16 }, (_, i) => {
    const a = i * 2.4;
    return tinted(new THREE.CylinderGeometry(0.018 + (i % 3) * 0.008, 0.03, 0.7 + (i % 4) * 0.12, 6).rotateX(1.05 + (i % 3) * 0.15).translate(0, 0.16 + (i % 4) * 0.05, 0.2).rotateY(a), i % 3 ? "#5b4330" : "#2b211b", i);
  }),
  ball([0.42, 0.05, 0.42], [0, 0.01, 0], "#3a332e"),
]);
/** The twelve stones from the river, set up at Guilgal (Josué 4:20): each what a man carried on his shoulder. */
function twelveStones() {
  return mergeGeometries(Array.from({ length: 12 }, (_, i) => {
    const g = new THREE.IcosahedronGeometry(1, 2);
    const p = g.getAttribute("position");
    for (let v = 0; v < p.count; v++) {
      const [x, y, z] = [p.getX(v), p.getY(v), p.getZ(v)];
      const k = 1 + 0.1 * Math.sin(x * 3 + i) + 0.07 * Math.sin(y * 4 + z * 3 + i * 2);
      // Squared a little: a rounded block from the river, not a point.
      const q = (n: number) => Math.sign(n) * Math.abs(n) ** 0.65;
      p.setXYZ(v, q(x) * k * 0.24, q(y) * k * (0.34 + (i % 3) * 0.04), q(z) * k * 0.2);
    }
    const a = (i / 12) * Math.PI * 2;
    g.rotateY(i * 1.3).translate(Math.sin(a) * 2.1, 0.24, Math.cos(a) * 2.1).computeVertexNormals();
    return tinted(g, i % 2 ? "#a79c88" : "#8f8778", i);
  }));
}
/** A flat loaf, and a fish. */
const loaf = (x: number, y: number, z: number, r = 0.13) => ball([r, r * 0.28, r], [x, y, z], "#c08a4a");
const fish = (x: number, z: number) => [ball([0.13, 0.03, 0.045], [x, 0.13, z], "#8f9ba0"), tinted(new THREE.ConeGeometry(0.05, 0.08, 4).rotateZ(Math.PI / 2).scale(1, 1, 0.4).translate(x + 0.15, 0.13, z), "#77848a")];
/** Five loaves and two fish in a wide basket (Juan 6:9). */
const fiveLoaves = () => mergeGeometries([tinted(new THREE.CylinderGeometry(0.42, 0.34, 0.1, 20).translate(0, 0.05, 0), "#9a7340"), ...[0, 1, 2, 3, 4].map((i) => loaf(-0.12 + Math.cos(i * 1.257) * 0.17, 0.13 + (i % 2) * 0.03, Math.sin(i * 1.257) * 0.2)), ...fish(0.2, -0.07), ...fish(0.2, 0.09)]);
/** A basket of bread, its middle where the hands hold it. */
const breadBasket = () => mergeGeometries([
  tinted(new THREE.CylinderGeometry(0.2, 0.14, 0.18, 14, 4), "#a07a45"),
  tinted(new THREE.TorusGeometry(0.2, 0.014, 5, 18).rotateX(Math.PI / 2).translate(0, 0.09, 0), "#7d5a30"),
  ...[0, 1, 2, 3, 4].map((i) => loaf(Math.cos(i * 1.257) * 0.1, 0.1 + (i % 2) * 0.03, Math.sin(i * 1.257) * 0.1, 0.09)),
]);
/** The widow's big jar of flour, the small one of oil and her little loaf (1 Reyes 17:12, 13). */
function flourAndOil() {
  const big = [[0.001, 0], [0.13, 0], [0.24, 0.2], [0.25, 0.38], [0.17, 0.52], [0.19, 0.56], [0.15, 0.55], [0.14, 0.5], [0.001, 0.5]].map(([x, y]) => new THREE.Vector2(x, y));
  const small = [[0.001, 0], [0.06, 0], [0.1, 0.1], [0.09, 0.18], [0.035, 0.25], [0.05, 0.29], [0.001, 0.28]].map(([x, y]) => new THREE.Vector2(x, y));
  return mergeGeometries([
    tinted(new THREE.LatheGeometry(big, 20), "#a4603c"),
    ball([0.14, 0.05, 0.14], [0, 0.5, 0], "#f3ecdc"),
    tinted(new THREE.LatheGeometry(small, 16).translate(0.42, 0, -0.08), "#8d5433"),
    tinted(new THREE.CylinderGeometry(0.17, 0.17, 0.02, 14).translate(-0.4, 0.01, -0.12), "#8f826d"),
    loaf(-0.4, 0.05, -0.12, 0.1),
  ]);
}
/** A small child wrapped up, held in the lap: along x, his head at one end. */
const child = () => mergeGeometries([ball([0.13, 0.13, 0.29], [0, 0, 0.02], "#e9dfc8"), ball([0.09, 0.095, 0.09], [0, 0.06, 0.3], "#a9764f"), ball([0.1, 0.09, 0.08], [0, 0.085, 0.33], "#2a1a10")]);
/**
 * A low bench for one: a worn plank on two boards. The clip `sit` is of someone
 * on a chair: with nothing under him he hung in the air. Lucas 2:46 does not
 * say what the teachers of the temple sat on, so it is plain. Set where he
 * stands: it is made 5 cm forward, under his hips.
 */
function bench() {
  const wood = (w: number, h: number, d: number, x: number, y: number, z: number, hex: string, n: number) => tinted(new THREE.BoxGeometry(w, h, d, 6, 1, 3).translate(x, y, z), hex, n);
  return mergeGeometries([
    wood(0.62, 0.05, 0.36, 0, 0.415, 0.05, "#a07c54", 0),
    ...[-1, 1].map((s) => wood(0.05, 0.39, 0.3, s * 0.23, 0.195, 0.05, "#87643f", s)),
    wood(0.42, 0.07, 0.035, 0, 0.3, 0.05, "#8f6b45", 3),
  ]);
}
/** The wood he split for the offering and laid on his son to carry (Génesis 22:3, 6): a bundle tied twice, across the arms, its middle where the hands hold it. */
const firewood = () => mergeGeometries([
  ...Array.from({ length: 11 }, (_, i) => {
    const [a, r] = [i * 2.4, 0.034 * Math.sqrt(i)];
    return tinted(new THREE.CylinderGeometry(0.03, 0.036, 0.72 + 0.12 * Math.sin(i * 5.1), 6, 3).rotateZ(Math.PI / 2 + 0.05 * Math.sin(i * 3)).translate(0.03 * Math.sin(i * 4), 0.05 + Math.sin(a) * r, 0.05 + Math.cos(a) * r), i % 3 ? "#7a5a3c" : "#a58156", i);
  }),
  ...[-0.2, 0.2].map((x) => tinted(new THREE.TorusGeometry(0.145, 0.012, 5, 16).rotateY(Math.PI / 2).translate(x, 0.05, 0.05), "#c9b083")),
]);
/** The same wood set out on the altar (Génesis 22:9), one row over the other. */
const altarWood = () => mergeGeometries(Array.from({ length: 13 }, (_, i) => {
  const [low, k] = i < 6 ? [true, i - 2.5] : [false, i - 9];
  const g = new THREE.CylinderGeometry(0.036, 0.045, low ? 1.25 : 0.95, 7, 3).rotateX(Math.PI / 2);
  if (low) g.rotateY(Math.PI / 2);
  return tinted(g.rotateY(0.09 * Math.sin(i * 7)).translate(low ? 0 : k * 0.16, low ? 0.84 : 0.92, low ? k * 0.15 : 0), i % 3 ? "#7a5a3c" : "#a58156", i);
}));
/** A ram's horns on the sheep (which has none), curled back, down and forward again: in its own metres, its head toward +z. */
function ramHorns() {
  const horn = (side: number) => {
    const at = (t: number) => {
      const a = 1.9 - t * 7.2;
      const r = 0.15 * (1 - 0.45 * t);
      return new THREE.Vector3(0.045 + side * (0.05 + 0.13 * t ** 0.8), 0.93 + Math.sin(a) * r, 0.36 + Math.cos(a) * r);
    };
    const rows = 40;
    const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 16 }, (_, i) => at(i / 15))), rows, 0.045, 8);
    const p = g.getAttribute("position");
    const path = g.parameters.path;
    const c = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      const t = Math.floor(i / 9) / rows;
      path.getPointAt(t, c);
      // To a point, and ringed.
      const k = (1 - 0.86 * t) * (0.93 + 0.07 * Math.cos(t * 90));
      p.setXYZ(i, c.x + (p.getX(i) - c.x) * k, c.y + (p.getY(i) - c.y) * k, c.z + (p.getZ(i) - c.z) * k);
    }
    g.computeVertexNormals();
    return tinted(g, "#a08a63", side);
  };
  return mergeGeometries([horn(1), horn(-1)]);
}
/** The bare limestone of the Areópago: a low shelf for who speaks, its top 0.55 m up, and the broken crest of the hill behind it. */
const areopago = () =>
  mergeGeometries([
    outcrop([[0, -0.35, 3, 5.6, 1.9, 3.9], [-3.6, -0.5, 5.2, 4.4, 2.6, 3.6], [3.8, -0.4, 5.4, 4.8, 2.7, 3.8], [-1.2, 0, 1.2, 1.5, 0.4, 0.8], [1.5, 0, 1.1, 1.7, 0.36, 0.7]], (n) => (n < 3 ? 26 : 9), ["#cdc4b2", "#7d7263"], 0.55),
    outcrop([[-7, -0.1, 6.6, 4.6, 2.9, 3.6], [-3.4, 0, 8, 4.8, 2.4, 3.4], [0.8, -0.2, 8.4, 5, 2.1, 3.2], [4.8, 0.1, 7.8, 4.6, 2.9, 3.4], [8.2, -0.1, 6.6, 4.4, 2.5, 3.6]], () => 22, ["#c6bda9", "#776c5d"]),
  ]);
export const box = (w: number, h: number, d: number, x: number, y: number, z: number, hex: string, seed = 0) => tinted(new THREE.BoxGeometry(w, h, d).translate(x, y, z), hex, seed);
/**
 * A stone quay run out from the shore, 13.5 x 29 m, its top at y = 0: slabs
 * over a dark core, squared courses down its sides into the water, mooring
 * stones, and the gangway up to the ship that lies across its end. (Jope's port
 * had works; what they were like in Jonás' day is not known: illustration.)
 */
const QUAY = { x: [-8, 5.5], z: [7, 36] };
function quay() {
  const [x0, x1] = QUAY.x;
  const [z0, z1] = QUAY.z;
  const rnd = (i: number) => (((Math.sin(i * 127.1) * 43758.5453) % 1) + 1) % 1;
  const tones = ["#c3b494", "#b3a382", "#cbbd9e", "#a89877"];
  const parts = [box(x1 - x0 - 0.16, 3, z1 - z0 - 0.16, (x0 + x1) / 2, -1.55, (z0 + z1) / 2, "#5d5341")];
  let n = 0;
  for (let z = z0; z < z1 - 0.05; z += 1) {
    // Each row's joints off its neighbour's.
    for (let x = x0 - (Math.round(z - z0) % 2) * 0.8; x < x1 - 0.05; x += 1.6) {
      const [a, b] = [Math.max(x, x0), Math.min(x + 1.6, x1)];
      n++;
      parts.push(box(b - a - 0.035, 0.2, 0.965, (a + b) / 2, -0.1 - 0.018 * rnd(n), z + 0.5, tones[Math.floor(rnd(n + 40) * 4)], n));
    }
  }
  const course = (along: (s: number) => [number, number], length: number, turned: boolean) => {
    for (let row = 0; row < 5; row++)
      for (let s = -(row % 2) * 0.7; s < length - 0.05; s += 1.4) {
        const [a, b] = [Math.max(s, 0), Math.min(s + 1.4, length)];
        n++;
        const [x, z] = along((a + b) / 2);
        // Wet and weedy at the waterline and under it.
        const hex = row > 1 ? "#5f6148" : row > 0 ? "#8d8064" : tones[Math.floor(rnd(n) * 4)];
        const [w, d] = [b - a - 0.03, 0.4 + 0.05 * rnd(n + 9)];
        parts.push(box(turned ? d : w, 0.52, turned ? w : d, x, -0.49 - row * 0.55, z, hex, n));
      }
  };
  course((s) => [x0, z0 + s], z1 - z0, true);
  course((s) => [x1, z0 + s], z1 - z0, true);
  course((s) => [x0 + s, z1], x1 - x0, false);
  for (const [x, z] of [[x0 + 0.7, 16], [x0 + 0.7, 27], [x1 - 0.7, 17], [x1 - 0.7, 28], [-5.5, z1 - 0.7], [3.6, z1 - 0.7]]) parts.push(tinted(new THREE.CylinderGeometry(0.17, 0.23, 0.75, 10).translate(x, 0.3, z), "#8f8267", x));
  // Two planks side by side with cleats, up to her rail.
  const [rise, run] = [1.25, 4.3];
  const slope = Math.atan2(rise, run);
  const up = (g: THREE.BufferGeometry) => g.rotateX(-slope).translate(-1.2, rise / 2 + 0.05, z1 - 0.7 + run / 2);
  for (const x of [-0.24, 0.24]) parts.push(tinted(up(new THREE.BoxGeometry(0.44, 0.07, Math.hypot(rise, run)).translate(x, 0, 0)), "#7b5c3d", x));
  for (let i = 0; i < 8; i++) parts.push(tinted(up(new THREE.BoxGeometry(0.9, 0.05, 0.07).translate(0, 0.06, (i - 3.5) * 0.55)), "#5f452c", i));
  return mergeGeometries(parts);
}
/** The sand people have trodden from the houses down to the quay, laid on the ground as it lies (DRAPED), fading into the grass. */
function strand() {
  const [w, d] = [54, 62];
  const g = new THREE.PlaneGeometry(w, d, w, d).rotateX(-Math.PI / 2).translate(-1, 0, -6);
  g.deleteAttribute("uv");
  const p = g.getAttribute("position");
  const out = new Float32Array(p.count * 4);
  const [sand, dark] = [new THREE.Color("#c2ab80"), new THREE.Color("#9c8560")];
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const [x, z] = [p.getX(i), p.getZ(i)];
    const n = rough(x * 0.35, 0, z * 0.35, 1, 4);
    // Broad along the water, narrower up among the houses.
    const half = 11 + 13 * THREE.MathUtils.smoothstep(z, -22, 8);
    const k = Math.min((half - Math.abs(x + 1)) / 7, (z + 36) / 8, (26 - z) / 5) + 0.45 * n;
    c.copy(sand).lerp(dark, THREE.MathUtils.clamp(0.35 + 0.45 * rough(x * 0.9, 2, z * 0.9, 1, 3), 0, 1));
    out.set([c.r, c.g, c.b, 0.94 * THREE.MathUtils.smoothstep(k, 0, 1)], i * 4);
  }
  g.setAttribute("color", new THREE.BufferAttribute(out, 4));
  return g;
}
/**
 * The court of a Roman house, open toward us (z = -6.4): plastered walls with
 * their lower band red, a tiled porch on posts round three sides, a door and
 * high windows, and its paving, whose top is y = 0. "Una casa alquilada" (Hechos
 * 28:30, 31) is all the text says: illustration.
 */
function romanCourt() {
  const [half, front, back] = [7.4, -6.4, 7.2];
  const [cream, red, wood, dark] = ["#e0d3b6", "#8e3b2c", "#6b4a30", "#2a2019"];
  const parts: THREE.BufferGeometry[] = [];
  const wall = (x0: number, x1: number, z0: number, z1: number) => {
    const [w, d, x, z] = [Math.abs(x1 - x0), Math.abs(z1 - z0), (x0 + x1) / 2, (z0 + z1) / 2];
    parts.push(box(w, 3.4, d, x, 2.55, z, cream), box(w + 0.03, 1.5, d + 0.03, x, 0.12, z, red), box(w + 0.05, 0.07, d + 0.05, x, 0.9, z, "#d8b45e"), box(w + 0.22, 0.16, d + 0.22, x, 4.32, z, "#b4573a"));
  };
  wall(-half - 0.4, half + 0.4, back, back + 0.4);
  for (const s of [-1, 1]) {
    wall(s * half, s * (half + 0.4), front, back);
    wall(s * 5.1, s * (half + 0.4), front - 0.4, front);
  }
  // Paving in two tones of stone.
  const rnd = (i: number) => (((Math.sin(i * 91.7) * 43758.5453) % 1) + 1) % 1;
  parts.push(box(2 * half, 0.5, back - front + 0.6, 0, -0.29, (front + back) / 2 - 0.3, "#6f6656"));
  for (let i = 0; i < 16; i++)
    for (let j = 0; j < 15; j++) parts.push(box(0.9, 0.06, 0.88, -half + 0.47 + i * 0.924, -0.03, front - 0.1 + j * 0.91 + 0.45, ["#b9ad95", "#a89c85", "#c4b9a2"][Math.floor(rnd(i * 17 + j) * 3)], i + j));
  // The porch: posts on stone feet, a beam, and tiles falling toward the court.
  const [inX, inZ] = [5.2, 4.9];
  const posts = [...[-5.2, -2.6, 0, 2.6, 5.2].map((x) => [x, inZ]), ...[-1, 1].flatMap((s) => [2.1, -0.7, -3.5, -6.1].map((z) => [s * inX, z]))];
  for (const [x, z] of posts) parts.push(tinted(new THREE.CylinderGeometry(0.13, 0.16, 2.75, 14).translate(x, 1.42, z), "#ddd0b4", x), tinted(new THREE.CylinderGeometry(0.165, 0.175, 0.95, 14).translate(x, 0.5, z), red, z), box(0.46, 0.14, 0.46, x, 0.05, z, "#c4b9a2"), box(0.4, 0.12, 0.4, x, 2.82, z, "#ddd0b4"));
  parts.push(box(2 * inX + 0.3, 0.2, 0.24, 0, 2.97, inZ, wood), ...[-1, 1].map((s) => box(0.24, 0.2, inZ - front, s * inX, 2.97, (inZ + front) / 2, wood)));
  const tiles = (long: number, deep: number) => {
    const g = new THREE.PlaneGeometry(long, deep, Math.round(long / 0.3) * 4, 14);
    const p = g.getAttribute("position");
    for (let v = 0; v < p.count; v++) {
      const [x, y] = [p.getX(v), p.getY(v)];
      // Rows of cover tiles, each course lapping the one below.
      const lap = (((y + deep / 2) / 0.36) % 1 + 1) % 1;
      p.setXYZ(v, x, y, 0.055 * Math.max(0, Math.cos((x / 0.3) * Math.PI * 2)) + 0.03 * (1 - lap));
    }
    g.computeVertexNormals();
    return tinted(g, "#b8613f");
  };
  const fall = 1.05;
  const shed = (long: number, place: (g: THREE.BufferGeometry) => THREE.BufferGeometry) => {
    const deep = Math.hypot(2.6, fall);
    const tilt = -Math.PI / 2 + Math.atan2(fall, 2.6);
    parts.push(place(tiles(long, deep).rotateX(tilt)), place(tinted(new THREE.BoxGeometry(long, deep, 0.06).translate(0, 0, -0.06).rotateX(tilt), dark)));
  };
  // (Its low edge toward the court: +y of the sheet is ahead, up at the wall.)
  shed(2 * half, (g) => g.scale(1, 1, 1).rotateY(Math.PI).translate(0, 3.6, back - 1.25));
  for (const s of [-1, 1]) shed(back - front, (g) => g.rotateY(s > 0 ? -Math.PI / 2 : Math.PI / 2).translate(s * (half - 1.25), 3.6, (front + back) / 2));
  // The door to the rooms, and two more ways in under the porch.
  for (const [x, w] of [[0, 1.5], [-4, 1.1], [4, 1.1]]) parts.push(box(w + 0.3, 2.35, 0.1, x, 1.17, back - 0.03, wood), box(w, 2.2, 0.12, x, 1.1, back - 0.05, x ? dark : "#7d5736"), ...(x ? [] : [box(0.05, 2.1, 0.14, 0, 1.08, back - 0.06, dark)]));
  return mergeGeometries(parts);
}
/** How many puffs the bright cloud is made of (a draw each). */
const PUFFS = 28;
/** A torn puff of cloud, lit from above, clear at its edges. */
export function cloudPuff() {
  const N = 128;
  const at = (x: number, y: number) => (((Math.sin(x * 127.1 + y * 311.7) * 43758.5453) % 1) + 1) % 1;
  const noise = (x: number, y: number) => {
    const [i, j] = [Math.floor(x), Math.floor(y)];
    const [u, v] = [x - i, y - j].map((q) => q * q * (3 - 2 * q));
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
  };
  const thick = (x: number, y: number) => {
    const torn = noise(x * 3.5 + 3, y * 3.5) * 0.5 + noise(x * 8, y * 8 + 5) * 0.3 + noise(x * 17, y * 17) * 0.2;
    return Math.max(0, 1 - Math.hypot(x - 0.5, y - 0.5) * 2.15) * 1.5 + (torn - 0.62) * 1.1;
  };
  const data = new Uint8Array(N * N * 4);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const [x, y] = [(i + 0.5) / N, (j + 0.5) / N];
      const rim = Math.min(1, Math.max(0, (0.5 - Math.hypot(x - 0.5, y - 0.5)) * 8));
      const d = Math.min(1, Math.max(0, thick(x, y)));
      const light = Math.min(1, Math.max(0.62, 0.86 + (thick(x, y) - thick(x + 0.03, y + 0.05)) * 0.8));
      data.set([255 * light, 255 * light, 255 * light, 255 * d * d * (3 - 2 * d) * rim], (j * N + i) * 4);
    }
  const map = new THREE.DataTexture(data, N, N);
  map.colorSpace = THREE.SRGBColorSpace;
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}
/** Of weathered limestone (webgpu/materials.ts), not flat colour. */
/** A palm the hail broke (Éxodo 9:25): its trunk snapped, the head lying beside it. */
function brokenPalm() {
  const parts = [tinted(new THREE.CylinderGeometry(0.17, 0.25, 2.5, 9, 6).translate(0, 1.2, 0), "#8a7355")];
  // Splinters where it gave way.
  for (let i = 0; i < 6; i++) parts.push(tinted(new THREE.ConeGeometry(0.05, 0.3 + (i % 3) * 0.14, 4).translate(Math.cos(i) * 0.11, 2.55, Math.sin(i) * 0.11), "#c3a877", i));
  // The rest of it, one end on the ground.
  parts.push(tinted(new THREE.CylinderGeometry(0.13, 0.17, 4.6, 9, 8).rotateZ(Math.PI / 2 - 0.16).translate(2.6, 0.55, 0.25), "#8a7355", 2));
  for (let i = 0; i < 15; i++) {
    const g = new THREE.PlaneGeometry(2.3, 0.34, 9, 1).rotateX(-Math.PI / 2).translate(1.15, 0, 0);
    const p = g.getAttribute("position");
    for (let v = 0; v < p.count; v++) {
      const k = p.getX(v) / 2.3;
      p.setXYZ(v, p.getX(v) * (1 - 0.12 * k), 0.55 * Math.sin(k * 2.2) * (0.35 + (i % 3) * 0.3) - 0.3 * k, p.getZ(v) * (1 - 0.75 * k) + 0.02 * (v % 2));
    }
    g.computeVertexNormals();
    parts.push(tinted(g.rotateY((i / 15) * 5 - 2.5).translate(4.85, 0.28, 0.25), i % 3 ? "#6b7d3c" : "#94874a", i));
  }
  return mergeGeometries(parts);
}
/** The pillar of salt (Génesis 19:26), seen from afar: a shape wrapped as she was, no face. */
function saltPillar() {
  const line = [[0.001, 0], [0.36, 0], [0.33, 0.12], [0.25, 0.4], [0.21, 0.8], [0.24, 1.15], [0.23, 1.28], [0.12, 1.38], [0.13, 1.48], [0.11, 1.6], [0.001, 1.65]].map(([x, y]) => new THREE.Vector2(x, y));
  const g = new THREE.LatheGeometry(line, 30);
  const p = g.getAttribute("position");
  for (let v = 0; v < p.count; v++) {
    const [x, y, z] = [p.getX(v), p.getY(v), p.getZ(v)];
    const k = 1 + 0.12 * rough(x * 3, y * 2, z * 3, 1.6, 4) + 0.05 * Math.sin(Math.atan2(z, x) * 9 + y * 2);
    p.setXYZ(v, x * k, y, z * k * 0.8);
  }
  return tinted(smooth(g), "#e9e4d8");
}
const STONE = new Set(["+crag", "+ledge", "+pillar", "+reef", "+areopago"]);
/** Where the hands hold something, ahead of the body and up (metres): standing (the clip `carry`), and lower as they walk (holdWalk.ts). */
const HANDS = { stand: [0.36, 1.08], walk: [0.34, 0.94] };
/** What some do on the way as they do it standing. */
const GAITS: Record<string, string> = { carry: HOLD_WALK, [ANGRY]: ANGRY_WALK, [LEAD_WALK]: LEAD_WALK, [LED_LEFT]: LED_LEFT, [LED_RIGHT]: LED_RIGHT, [RUN]: RUN };
/** What is laid on the ground as it lies, soft at its edges: so far over it (metres), and whoever walks on it as much; nearer, the ground as drawn came through in great straight-edged pieces. */
const DRAPED = new Set(["+strand"]);
/** Of dressed stone, plaster and wood (webgpu/materials.ts masonryNodeMaterial). */
const BUILT = new Set(["+egyptPorch", "+fortStairs", "+upperRoom", "+workshop", "+podium", "+mole"]);
const LAID = 0.1;
/** Drawn with the plant's material: its leaves, and what must not slide along them a step away from the camera. */
const LEAFY = new Set(["+gourd", "+dryGourd", "+booth", "+worm"]);
/** What people sit on and other low things, and their width and depth (metres), for the soft shadow under them. */
const SEATS: Record<string, [number, number]> = { "+bench": [0.62, 0.36], "+seat": [0.7, 0.55], "+amphorae": [1.7, 1.6], "+stool": [0.55, 0.45], "+bed": [2.1, 0.95] };
export const PROPS: Record<string, () => THREE.BufferGeometry> = {
  "+altar": altar, // unhewn stones (Éxodo 20:25)
  "+bier": () => bier(true),
  "+litter": () => bier(false),
  "+meal": meal,
  "+fire": sticks,
  "+stoneJars": stoneJars,
  "+baskets": baskets,
  "+amphorae": amphorae,
  "+ravens": ravens,
  "+twelveStones": twelveStones,
  "+fiveLoaves": fiveLoaves,
  "+breadBasket": breadBasket,
  "+ravenFood": ravenFood,
  "+flourAndOil": flourAndOil,
  "+child": child,
  "+crag": crag,
  "+spout": spout,
  "+ledge": ledge,
  "+bench": bench,
  "+seat": () => rocks([[0, 0.16, 0, 0.7, 0.66, 0.55]], 4),
  "+cairn": cairn,
  "+pillar": pillarStone,
  "+reef": reef,
  "+brokenPalm": brokenPalm,
  "+saltPillar": saltPillar,
  "+firewood": firewood,
  "+altarWood": altarWood,
  "+ramHorns": ramHorns,
  "+areopago": areopago,
  "+quay": quay,
  "+strand": strand,
  "+romanCourt": romanCourt,
  "+booth": booth, // the shelter Jonás made (Jonás 4:5)
  "+gourd": () => gourd(false),
  "+dryGourd": () => gourd(true),
  "+worm": worm,
  "+fortStairs": fortStairs, // the Antonia's, down to the temple's court (Hechos 21:35, 40)
  "+chains": chains,
  "+upperRoom": upperRoom, // a house of three floors (Hechos 20:8, 9)
  "+stones": bigStones,
  "+dyedCloth": dyedCloth,
  "+workshop": workshop,
  "+podium": podium,
  "+egyptPorch": egyptPorch,
  "+bed": bed,
  "+tentMat": tentMat,
  "+mole": mole,
  "+tentCloth": tentCloth,
  "+stool": () => mergeGeometries([box(0.46, 0.07, 0.36, 0, 0.435, 0, "#8a6440"), ...[[-0.18, -0.13], [0.18, -0.13], [-0.18, 0.13], [0.18, 0.13]].map(([x, z]) => box(0.05, 0.42, 0.05, x, 0.21, z, "#6b4a2e"))]),
};

/** Reed mats over the floor of a tent: the model's own cloth looked like a strip of pale water in the shade. */
function tentMat() {
  return mergeGeometries(Array.from({ length: 9 }, (_, i) => box(0.9, 0.03, 5.9, -3.6 + i * 0.9, 0.1 + 0.004 * (i % 2), 0, ["#8a7450", "#7d6846", "#93804f"][i % 3], i)));
}
/** The porch of a great Egyptian's house (José's, Génesis 50:22): whitewashed brick with painted bands, two doors, a flat roof on wooden columns like tied papyrus. Ours. */
function egyptPorch() {
  const [red, blue, gold, dark] = ["#a4472f", "#2f6a86", "#c99a3c", "#1c1510"];
  const parts = [box(12, 4.1, 0.5, 0, 2.05, 0.4, "#d9ccb0"), box(12.6, 0.12, 5.2, 0, -0.02, -1.9, "#b9a888"), box(12.8, 0.34, 3.6, 0, 3.82, -1.2, "#8a6a48"), box(13, 0.3, 0.3, 0, 4.12, -2.95, "#d9ccb0")];
  for (const [y, h, c] of [[0.35, 0.7, "#8f5a3c"], [0.76, 0.07, gold], [2.9, 0.12, red], [3.06, 0.12, blue], [3.22, 0.12, gold]] as const) parts.push(box(12.04, h, 0.06, 0, y, 0.13, c));
  // Its front edge painted in turns.
  for (let i = 0; i < 26; i++) parts.push(box(0.48, 0.24, 0.05, -6.12 + i * 0.49, 3.84, -3.03, [blue, "#e2d6ba", red, "#e2d6ba"][i % 4]));
  for (const x of [-4.2, 4.2]) {
    parts.push(box(1.1, 2.1, 0.05, x, 1.05, 0.12, dark));
    for (const s of [-0.63, 0.63]) parts.push(box(0.16, 2.3, 0.12, x + s, 1.15, 0.1, red));
    parts.push(box(1.42, 0.2, 0.14, x, 2.25, 0.1, red));
  }
  for (const x of [-5.4, -2.9, 2.9, 5.4]) {
    // A bundle of stems tied under its bud.
    parts.push(tinted(new THREE.CylinderGeometry(0.34, 0.36, 0.16, 14).translate(x, 0.1, -2.6), "#cfc2a6"));
    parts.push(tinted(new THREE.LatheGeometry([[0.14, 0], [0.2, 0.35], [0.17, 2.5], [0.17, 2.75], [0.27, 3.05], [0.2, 3.42], [0.2, 3.5]].map(([r, y]) => new THREE.Vector2(r, y)), 12).translate(x, 0.16, -2.6), "#4f7a5a"));
    for (const [y, c] of [[2.45, gold], [2.55, red], [2.65, gold], [0.5, gold]] as const) parts.push(tinted(new THREE.CylinderGeometry(0.195, 0.195, 0.08, 12).translate(x, y + 0.16, -2.6), c));
  }
  return mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)));
}
/** An Egyptian bed: a frame on lion's feet, the webbing under linen, a board at its foot, a headrest. */
function bed() {
  const wood = "#7a4c2a";
  const parts = [box(2.1, 0.1, 0.1, 0, 0.4, -0.45, wood), box(2.1, 0.1, 0.1, 0, 0.4, 0.45, wood), box(2, 0.06, 0.86, 0, 0.4, 0, "#b79a6a"), box(1.96, 0.07, 0.9, 0, 0.455, 0, "#efe8d6"), box(0.5, 0.05, 0.94, -0.5, 0.48, 0, "#b0452f"), box(0.07, 0.62, 0.96, -1.06, 0.66, 0, wood), box(0.02, 0.4, 0.8, -1.02, 0.7, 0, "#c99a3c")];
  for (const x of [-0.95, 0.95]) for (const z of [-0.42, 0.42]) parts.push(box(0.09, 0.36, 0.09, x, 0.18, z, wood), box(0.13, 0.06, 0.17, x, 0.03, z - 0.03, "#c99a3c"));
  parts.push(box(0.1, 0.16, 0.3, 0.78, 0.56, 0, wood));
  return mergeGeometries(parts);
}

/** Seconds between one thrust of a man and his next. */
const THRUST = 1.7;
/**
 * How someone fighting moves (the soldiers have no clip for it): he goes in
 * at the other with his whole body, and out again; and as the other comes in,
 * half a turn later, he gives way. Metres ahead, the lean of his body and his
 * turn to a side (radians).
 */
export function sparAt(s: number, part: number) {
  const turn = s / THRUST + part;
  const go = (q: number) => {
    const k = q - Math.floor(q);
    return THREE.MathUtils.smoothstep(k, 0, 0.16) * (1 - THREE.MathUtils.smoothstep(k, 0.24, 0.62));
  };
  const [thrust, given] = [go(turn), go(turn - 0.54)];
  // No two thrusts alike.
  const n = Math.floor(turn) + part * 7;
  const hard = 0.75 + 0.25 * Math.sin(n * 5.3);
  return { ahead: 0.5 * hard * thrust - 0.34 * given, lean: 0.27 * hard * thrust - 0.15 * given, turn: 0.32 * Math.sin(n * 2.9) * thrust + 0.1 * Math.sin(s * 1.9 + part * 9) };
}

export function createTableaux(ctx: Context) {
  const group = new THREE.Group();
  group.visible = false;
  ctx.scene.add(group);
  const cloth = new THREE.MeshLambertMaterial({ vertexColors: true });
  // A soft light round someone whose face shines as the sun (Mateo 17:2).
  const glows: THREE.Sprite[] = [];
  const makeGlow = () => {
    const N = 64;
    const data = new Uint8Array(N * N * 4);
    for (let i = 0; i < N * N; i++) {
      const r = Math.min(1, Math.hypot((i % N) - 31.5, Math.floor(i / N) - 31.5) / 31);
      // Laid over what is behind it, not added to it: added to the snow of the
      // Hermón it was all past white, a flat disc with a hard edge.
      const k = Math.round(255 * 0.72 * (0.5 + 0.5 * Math.cos(Math.PI * r)) ** 1.5);
      data.set([255, 255, 255, k], i * 4);
    }
    const map = new THREE.DataTexture(data, N, N);
    map.magFilter = map.minFilter = THREE.LinearFilter;
    map.needsUpdate = true;
    // Its clear corners cut away: the haze and the bloom would show them as a square.
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, alphaTest: 0.01, fog: false, color: "#fff0cc", transparent: true, depthWrite: false }));
    // Over the bright cloud's puffs, which cut it across.
    sprite.renderOrder = 6;
    group.add(sprite);
    return sprite;
  };
  const ground = (x: number, z: number) => ctx.standAt?.(x, z) ?? ctx.groundAt(x, z);
  /** Where a tableau's people stand; `built`: whether the court under its middle is there yet. */
  const footing = (t: Tableau, f: ReturnType<typeof frameOf>) => {
    if (!t.floor) return { on: ground, built: true };
    const [mx, mz] = f.xz(0, 0);
    const built = (ctx.courtDrawn?.(mx, mz) ?? true) && (ctx.floorAt?.(mx, mz) ?? -Infinity) > ground(mx, mz) + 5 * METER;
    const height = ground(mx, mz) + t.floor * METER;
    return { on: (x: number, z: number) => (built ? Math.max(ground(x, z), ctx.floorAt!(x, z)) : height), built };
  };
  const stand = ground;
  const rock = ctx.rock?.() ?? cloth;
  let leaves: THREE.Material | null = null;
  let glossy: THREE.Material | null = null;
  let walls: THREE.Material | null = null;
  const falling = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.72, side: THREE.DoubleSide, depthWrite: false, emissive: "#8fb0b8", emissiveIntensity: 0.25 });
  const trodden = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  // Each made the first time a step needs it.
  const props = new Map<string, THREE.Mesh>();
  // `nth`: a scene may set out several of one (the seats at Puteoli).
  const propOf = (name: string, nth = 0) => {
    const key = nth ? `${name}#${nth}` : name;
    let m = props.get(key);
    if (!m) {
      m = new THREE.Mesh(PROPS[name](), STONE.has(name) ? rock : BUILT.has(name) ? (walls ??= ctx.masonry?.() ?? cloth) : name === "+spout" ? falling : name === "+ravens" ? (glossy ??= ravenMaterial()) : DRAPED.has(name) ? trodden : LEAFY.has(name) ? (leaves ??= ctx.leaf?.() ?? cloth) : cloth);
      m.scale.setScalar(METER);
      m.receiveShadow = true;
      m.castShadow = !DRAPED.has(name);
      group.add(m);
      props.set(key, m);
    }
    return m;
  };
  /** Its points on the ground under them (again when a finer tile comes in). */
  const drape = (m: THREE.Mesh, c: Cast, f: ReturnType<typeof frameOf>) => {
    // (A mesh's own x runs to the left in the scene's metres: unturned, the sand took the
    // heights of its other side, and where a beach sloped half of it lay under the ground.)
    const y = (x: number, z: number) => ground(...f.xz(c.x - x, c.z + z));
    const p = m.geometry.getAttribute("position");
    let sum = 0;
    for (let i = 0; i < p.count; i += 97) sum += y(p.getX(i), p.getZ(i)) / METER;
    if (Math.abs(sum - (m.userData.ground ?? NaN)) < 0.02) return;
    m.userData.ground = sum;
    for (let i = 0; i < p.count; i++) p.setY(i, (y(p.getX(i), p.getZ(i)) - m.position.y) / METER + LAID);
    p.needsUpdate = true;
    m.geometry.computeVertexNormals();
    m.geometry.computeBoundingSphere();
  };
  // A brook: its water, the gravel it runs on and the stones in it and along
  // it, laid on the ground as drawn there (again when a finer tile comes in).
  let brook: { of: Cast; group: THREE.Group; water: THREE.Mesh; bed: THREE.Mesh; stones: THREE.Mesh; look: { water: THREE.Material; bed: THREE.Material }; ground: number } | null = null;
  const layBrook = (c: Cast, f: ReturnType<typeof frameOf>) => {
    if (!brook) {
      const look = ctx.brook?.() ?? { water: new THREE.MeshLambertMaterial({ color: "#3d5a55", transparent: true, opacity: 0.8 }), bed: cloth };
      const [water, bed, stones] = [look.water, look.bed, cloth].map((m) => new THREE.Mesh(new THREE.BufferGeometry(), m));
      brook = { of: c, group: new THREE.Group().add(bed, water, stones), water, bed, stones, look, ground: NaN };
      bed.renderOrder = 1;
      water.renderOrder = 2;
      stones.castShadow = stones.receiveShadow = bed.receiveShadow = water.receiveShadow = true;
      brook.group.scale.setScalar(METER);
      group.add(brook.group);
    }
    const [ox, oz] = f.xz(0, 0);
    const oy = stand(ox, oz);
    const up = (x: number, z: number) => {
      const [wx, wz] = f.xz(x, z);
      return (stand(wx, wz) - oy) / METER;
    };
    const path = c.path!;
    // The ground's own heights along it: another sum, another ground.
    const ground = oy / METER + path.reduce((s, [x, z], i) => s + up(x, z) * (i + 1), 0);
    if (Math.abs(ground - brook.ground) < 0.02 && brook.of === c) return;
    brook.of = c;
    brook.ground = ground;
    const wide = c.wide ?? 2;
    const course = courseOf(path, 0.5);
    const at = course.map(([x, z], i) => {
      const a = course[Math.max(0, i - 1)];
      const b = course[Math.min(course.length - 1, i + 1)];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      // Wider and narrower as it goes.
      const w = (wide / 2) * (1 + 0.22 * Math.sin(i * 0.37) + 0.12 * Math.sin(i * 0.91 + 2));
      return { x, z, nx: -(b[1] - a[1]) / l, nz: (b[0] - a[0]) / l, w };
    });
    // The water lies a hand over the ground (which can't be cut open for it), nearly level from bank to bank.
    const middle = at.map((p) => up(p.x, p.z));
    const [dx0, dz0] = f.xz(1, 0).map((v, i) => (v - (i ? oz : ox)) / METER);
    const [dx1, dz1] = f.xz(0, 1).map((v, i) => (v - (i ? oz : ox)) / METER);
    const strip = (k: number, cells: number, y: (x: number, z: number, i: number) => number) => {
      const pos: number[] = [];
      const uv: number[] = [];
      const index: number[] = [];
      at.forEach((p, i) => {
        for (let j = 0; j <= cells; j++) {
          const s = (j / cells) * 2 - 1;
          const [x, z] = [p.x + p.nx * p.w * k * s, p.z + p.nz * p.w * k * s];
          pos.push(dx0 * x + dx1 * z, y(x, z, i), dz0 * x + dz1 * z);
          uv.push(s, i * 0.5);
          if (i && j) {
            const v = i * (cells + 1) + j;
            index.push(v - cells - 2, v - 1, v - cells - 1, v - 1, v, v - cells - 1);
          }
        }
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(index);
      g.computeVertexNormals();
      if (g.getAttribute("normal").getY(0) < 0) {
        g.setIndex(index.map((_, i) => index[i - (i % 3) + 2 - (i % 3)]));
        g.computeVertexNormals();
      }
      return g;
    };
    const rnd = (i: number) => (((Math.sin(i * 91.7) * 43758.5453) % 1) + 1) % 1;
    const stones = at.flatMap((p, i) => [0, 1, 2].flatMap((k) => {
      const n = i * 3 + k;
      if (rnd(n) > 0.62) return [];
      // Most along its edges, a few in the stream.
      const s = (rnd(n + 400) < 0.5 ? -1 : 1) * (rnd(n + 90) < 0.2 ? rnd(n + 7) * 0.6 : 0.85 + rnd(n + 7) * 0.5);
      const r = 0.05 + 0.17 * rnd(n + 33) ** 2.5;
      const [x, z] = [p.x + p.nx * p.w * s + (rnd(n + 5) - 0.5) * 0.4, p.z + p.nz * p.w * s + (rnd(n + 6) - 0.5) * 0.4];
      const g = new THREE.IcosahedronGeometry(1, 2);
      const a = g.getAttribute("position");
      for (let v = 0; v < a.count; v++) {
        const [px, py, pz] = [a.getX(v), a.getY(v), a.getZ(v)];
        const q = r * (1 + 0.12 * Math.sin(px * 3 + n) + 0.1 * Math.sin(pz * 3.7 + n * 2));
        a.setXYZ(v, px * q * 1.25, py * q * 0.62, pz * q);
      }
      g.rotateY(rnd(n + 60) * 6).translate(dx0 * x + dx1 * z, up(x, z) + r * 0.12, dz0 * x + dz1 * z);
      g.computeVertexNormals();
      return [tinted(g, ["#8d8371", "#a2967f", "#746b5c", "#b0a48c"][n % 4], n)];
    }));
    for (const m of [brook.water, brook.bed, brook.stones]) m.geometry.dispose();
    brook.water.geometry = strip(1, 8, (x, z, i) => (middle[i] + up(x, z)) / 2 + 0.07);
    brook.bed.geometry = strip(1.7, 12, (x, z) => up(x, z) + 0.025);
    brook.stones.geometry = mergeGeometries(stones);
    brook.group.position.set(ox, oy, oz);
  };
  // The bright cloud that covered them (Mateo 17:5): soft puffs, lit from within.
  let cloud: { sprites: THREE.Sprite[]; materials: THREE.SpriteMaterial[] } | null = null;
  const layCloud = (c: Cast, f: ReturnType<typeof frameOf>, s: number) => {
    const k = THREE.MathUtils.smoothstep(s, c.t?.[0] ?? 0, c.t?.[1] ?? 3);
    if (!cloud) {
      const map = cloudPuff();
      // Brighter than what the night lights: white in its heart (it
      // blooms a little; more, and it lost its shape), cooler at the rim. Each turned its own way, so no two alike.
      const materials = [0, 1, 2, 3, 4, 5].map((i) => {
        const m = new THREE.SpriteMaterial({ map, transparent: true, opacity: 0, depthWrite: false, fog: false, rotation: i * 2.1 });
        m.color.setRGB(...([[1.12, 1.07, 0.97], [0.86, 0.88, 0.92], [0.5, 0.56, 0.68]] as [number, number, number][])[i >> 1]);
        return m;
      });
      cloud = { materials, sprites: Array.from({ length: PUFFS }, (_, i) => new THREE.Sprite(materials[(i < 8 ? 0 : i < 17 ? 2 : 4) + (i % 2)])) };
      // The rim first, the heart over it.
      cloud.sprites.forEach((o, i) => (o.renderOrder = i < 8 ? 5 : i < 17 ? 4 : 3));
      group.add(...cloud.sprites);
    }
    const [ox, oz] = f.xz(c.x, c.z);
    const y = stand(ox, oz) + (c.up ?? 5) * METER;
    const size = c.scale ?? 8;
    cloud.materials.forEach((m, i) => (m.opacity = k * [0.8, 0.75, 0.6][i >> 1]));
    cloud.sprites.forEach((o, i) => {
      o.visible = k > 0.01;
      const r = Math.sqrt((i + 0.4) / cloud!.sprites.length);
      const a = i * 2.4 + 0.05 * Math.sin(s * 0.4 + i);
      const wide = 2.1 - 1.1 * k;
      // Heaped above, nearly flat below.
      const h = Math.sin(a * 1.7 + 1);
      const [x, z] = f.xz(c.x + Math.cos(a) * r * size * wide, c.z + Math.sin(a) * r * size * 0.55 * wide);
      if (i >= PUFFS - 5) {
        // Its skirts come down behind them: they go into it (Lucas 9:34).
        // Clear of the ground, which cut them off in a straight line.
        const j = i - (PUFFS - 3);
        const [bx, bz] = f.xz(c.x + j * 1.9 * wide, c.z + 1.6 + (j % 2) * 0.7);
        o.position.set(bx, stand(bx, bz) + (2.3 + 0.35 * Math.cos(j * 1.3) + 3 * (1 - k)) * METER, bz);
        o.scale.setScalar(size * 0.54 * (0.5 + 0.5 * k) * METER);
        return;
      }
      o.position.set(x, y + (h > 0 ? h * 0.3 : h * 0.1) * (1.2 - r) * size * METER + 0.12 * Math.sin(s * 0.7 + i * 1.3) * METER, z);
      o.scale.setScalar(size * (0.95 - 0.4 * r) * (0.5 + 0.5 * k) * METER);
    });
    return k;
  };
  // Small oil lamps burning (Hechos 20:8): two draws, however many.
  let burning: { flame: Pictures; shine: Pictures } | null = null;
  let filled = false;
  const warm: [number, number, number] = [0, 0, 0];
  const burn = (t: Tableau, f: ReturnType<typeof frameOf>, middle: number, s: number) => {
    if (!t.lamps || !ctx.camera) return douse();
    if (!burning) {
      burning = { flame: new Pictures(24, tongue(), "covers", 6, ctx.camera), shine: new Pictures(24, softDot(), true, 7, ctx.camera) };
      group.add(burning.flame.mesh, burning.shine.mesh);
    }
    const { flame, shine } = burning;
    flame.mesh.visible = shine.mesh.visible = true;
    const [ox, oz] = f.xz(0, 0);
    out.set(ox, middle, oz);
    flame.begin(out);
    shine.begin(out);
    t.lamps.forEach(([x, z, up], i) => {
      const [wx, wz] = f.xz(x, z).map((v, k) => (v - (k ? oz : ox)) / METER);
      const flicker = 1 + 0.05 * Math.sin(s * 9.1 + i * 2) + 0.035 * Math.sin(s * 14.7 + i * 5);
      flame.put(wx, up + 0.028 * flicker, wz, 0.03, 0.075 * flicker, [2, 0.95, 0.26], 0.95);
      shine.put(wx, up + 0.03, wz, 0.42 * flicker, 0.42 * flicker, [1, 0.55, 0.2], 0.3);
    });
    flame.end();
    shine.end();
    const flicker = 1 + 0.03 * Math.sin(s * 9.1);
    [warm[0], warm[1], warm[2]] = [0.37 * flicker, 0.27 * flicker, 0.17 * flicker];
    if (!filled) setStoryFill(() => warm);
    filled = true;
  };
  const douse = () => {
    if (burning) burning.flame.mesh.visible = burning.shine.mesh.visible = false;
    if (filled) setStoryFill(null);
    filled = false;
  };
  const lists = new Map<string, ModelInstance[]>();
  const people = (t: Tableau) => t.cast.filter((c) => !c.model.startsWith("+"));
  // Only those there at the moment: a hidden copy would keep its name tag. The
  // same people give the same list, since another one is a change to announce.
  const present = new Map<string, ModelInstance[]>();
  const shown = (id: string, list: ModelInstance[]) => {
    const key = id + list.map((o) => (o.visible ? 1 : 0)).join("");
    let l = present.get(key);
    if (!l) present.set(key, (l = list.filter((o) => o.visible)));
    return l;
  };
  const listOf = (id: string) => {
    let l = lists.get(id);
    if (!l) lists.set(id, (l = people(TABLEAUX[id]).map((c) => ({ model: c.model, position: new THREE.Vector3(), yaw: 0, scale: c.scale ?? 1, dynamic: true, visible: true, partyIndex: c.who }))));
    return l;
  };
  /** Where one of the cast is at second s, and its heading. */
  const spotOf = (c: Cast, s: number) => {
    const [t0, t1] = c.t ?? [0, 1];
    const k = c.to ? Math.min(1, Math.max(0, (s - t0) / (t1 - t0))) : 0;
    const [tx, tz] = c.to ?? [c.x, c.z];
    const moving = c.to && s > t0 && s < t1;
    return { x: c.x + (tx - c.x) * k, z: c.z + (tz - c.z) * k, heading: moving && c.spar === undefined ? Math.atan2(tx - c.x, tz - c.z) : THREE.MathUtils.degToRad(c.face ?? 0), moving };
  };
  const out = new THREE.Vector3();
  const seen = new THREE.Vector3();
  let lastS = 0;
  /** Each looker's head to whom the data says, once all are placed: a person's eyes, or a thing's middle. */
  let looking = "";
  const turnHeads = (id: string, list: ModelInstance[]) => {
    const t = TABLEAUX[id];
    if (looking !== id) releaseLooks();
    looking = id;
    if (!t.looks) return;
    const who = new Map<Cast, ModelInstance>();
    let n = 0;
    for (const c of t.cast) if (!c.model.startsWith("+")) who.set(c, list[n++]);
    for (const [first, last, at] of t.looks) {
      const c = t.cast[at];
      const o = who.get(c);
      if (o) eyesOf(o, seen);
      else {
        const prop = props.get(c.model);
        if (!prop) continue;
        seen.copy(prop.position).y += 0.8 * METER;
      }
      for (let i = first; i <= last; i++) {
        const looker = who.get(t.cast[i]);
        if (looker) lookAt(looker, looker.visible && o?.visible !== false && freeToLook(looker.clip?.name) ? seen : null);
      }
    }
  };
  return {
    group,
    /** The models of its cast, whether there yet or not. */
    models: (id: string) => people(TABLEAUX[id]).map((c) => c.model),
    first: (id: string) => people(TABLEAUX[id]).filter((c) => c.first).map((c) => c.model),
    at(id: string, s: number, live = false) {
      const t = TABLEAUX[id];
      // Flames only while it plays: a step that is paused or sought makes none.
      const dt = live ? THREE.MathUtils.clamp(s - lastS, 0, 0.1) : 0;
      lastS = s;
      const f = frameOf(t, ctx.project);
      const list = listOf(id);
      const { on: stand, built } = footing(t, f);
      const middle = stand(...f.xz(0, 0));
      const laid = t.cast.some((c) => DRAPED.has(c.model));
      /** The height of what one of the cast stands on. */
      const under = (c: Cast, x: number, z: number, p: { x: number; z: number }) => {
        const sand = laid && !DRAPED.has(c.model) ? LAID * METER : 0;
        const deck = c.level ? undefined : t.decks?.find(([x0, z0, x1, z1]) => p.x > x0 && p.x < x1 && p.z > z0 && p.z < z1);
        const floor = deck && deck[4] + ((deck[5] ?? deck[4]) - deck[4]) * ((p.z - deck[1]) / (deck[3] - deck[1]));
        return (c.level ? middle : floor !== undefined ? Math.max(stand(x, z) + sand, middle + floor * METER) : stand(x, z) + sand) + (c.up ?? 0) * METER;
      };
      group.visible = true;
      for (const m of props.values()) m.visible = false;
      for (const g of glows) g.visible = false;
      if (brook) brook.group.visible = false;
      for (const o of cloud?.sprites ?? []) o.visible = false;
      // How far the bright cloud has gathered: it lifts the dark round them.
      let lit = 0;
      let n = 0;
      const used = new Map<string, number>();
      const seats: Seat[] = [];
      for (const c of t.cast) {
        const p = spotOf(c, s);
        const spar = c.spar === undefined ? null : sparAt(s, c.spar);
        if (spar) {
          p.x += Math.sin(p.heading) * spar.ahead;
          p.z += Math.cos(p.heading) * spar.ahead;
        }
        const [x, z] = f.xz(p.x, p.z);
        const here = !c.show || (s >= c.show[0] && s < c.show[1]);
        if (c.model === "+glow") {
          // It grows over two seconds (`t`), then breathes.
          const k = THREE.MathUtils.smoothstep(s, c.t?.[0] ?? 0, c.t?.[1] ?? 2);
          const nth = used.get(c.model) ?? 0;
          used.set(c.model, nth + 1);
          const glow = (glows[nth] ??= makeGlow());
          glow.material.opacity = c.strength ?? 1;
          glow.position.set(x, stand(x, z) + (c.up ?? 1.3) * METER, z);
          glow.scale.setScalar((c.scale ?? 5) * METER * (0.4 + 0.6 * k) * (1 + 0.03 * Math.sin(s * 1.7)));
          glow.visible = k > 0;
          continue;
        }
        if (c.model === "+cloud") {
          lit = layCloud(c, f, s);
          continue;
        }
        if (c.path) {
          layBrook(c, f);
          brook!.group.visible = true;
          // Its bed is dry until the water comes, and it fills from its source down.
          const run = c.t ? THREE.MathUtils.clamp((s - c.t[0]) / (c.t[1] - c.t[0]), 0, 1) : 1;
          const water = brook!.water.geometry;
          brook!.water.visible = run > 0;
          water.setDrawRange(0, run < 1 ? Math.floor((water.index!.count * run) / 48) * 48 : Infinity);
          continue;
        }
        if (PROPS[c.model]) {
          const nth = used.get(c.model) ?? 0;
          used.set(c.model, nth + 1);
          // (With the people: they wait for the court they stand on.)
          if (!here || !built) continue;
          const prop = propOf(c.model, nth);
          prop.position.set(x, under(c, x, z, p), z);
          prop.rotation.y = f.yaw(p.heading);
          prop.scale.setScalar((c.scale ?? 1) * METER);
          prop.visible = true;
          if (c.grow || c.wilt) {
            const done = (span?: [number, number]) => (span ? Math.floor((prop.geometry.getAttribute("position").count / 3) * THREE.MathUtils.smoothstep(s, ...span)) * 3 : 0);
            const from = done(c.wilt);
            const count = (c.grow ? done(c.grow) : prop.geometry.getAttribute("position").count) - from;
            prop.geometry.setDrawRange(from, Math.max(0, count));
            prop.visible = count > 0;
          }
          if (DRAPED.has(c.model)) drape(prop, c, f);
          if (SEATS[c.model]) {
            const [w, d] = SEATS[c.model];
            seats.push({ position: prop.position, yaw: prop.rotation.y, width: w * prop.scale.x, depth: d * prop.scale.x });
          }
          if (c.model === "+fire") {
            // Many small flames, no smoke: this near, its puffs show as squares.
            if (Math.random() < dt * 40) ctx.emit?.("fire", out.copy(prop.position).setY(prop.position.y + 0.15 * METER), 1, 0.35, 0.38);
          }
          continue;
        }
        const o = list[n++];
        o.yaw = f.yaw(p.heading) + (spar?.turn ?? 0);
        o.visible = here && built;
        if (spar) o.tilt = [spar.lean, 0];
        if (c.afloat) {
          floatShip(o, x, z, 1);
          o.sail = c.sail;
          if (c.aground) {
            // Fast on the bottom: she no longer rides the waves, her stern worked by them.
            const [bow, side, deep] = c.aground;
            o.position.y = -deep * METER;
            o.tilt = [-Math.atan(bow) + 0.012 * Math.sin(s * 1.9), Math.atan(side) + 0.02 * Math.sin(s * 1.3)];
          }
          continue;
        }
        o.position.set(x, under(c, x, z, p), z);
        o.ride = c.up || c.level || t.floor || t.decks ? true : undefined;
        if (c.holds && o.visible) {
          const nth = used.get(c.holds) ?? 0;
          used.set(c.holds, nth + 1);
          const held = propOf(c.holds, nth);
          const [ahead, up] = p.moving ? HANDS.walk : HANDS.stand;
          const by = ahead * METER * o.scale;
          held.position.set(x + Math.sin(o.yaw) * by, o.position.y + up * METER * o.scale, z + Math.cos(o.yaw) * by);
          held.rotation.y = o.yaw;
          held.scale.setScalar(METER);
          held.visible = true;
        }
        const anim = MODELS[o.model]?.anim;
        const gait = p.moving && c.clip ? GAITS[c.clip] : undefined;
        if (gait && anim?.clips[gait]) {
          o.clip = steppedClip(anim, gait, Math.hypot(p.x - c.x, p.z - c.z), s - (c.t?.[0] ?? 0), s);
          continue;
        }
        const plays = !p.moving && c.clip && MODELS[o.model]?.anim?.clips[c.clip] && s >= (c.begin ?? 0);
        o.clip = !plays ? undefined : c.hold !== undefined ? { name: c.clip!, start: s - c.hold, once: true } : c.begin !== undefined ? { name: c.clip!, start: c.begin, once: true } : { name: c.clip!, start: -n * 1.7 };
      }
      burn(t, f, middle, s);
      ctx.seats?.(seats);
      turnHeads(id, list);
      const dark = t.dark ? THREE.MathUtils.smoothstep(s, t.dark[0], t.dark[0] + 1) * (1 - THREE.MathUtils.smoothstep(s, t.dark[1] - 1, t.dark[1])) : 1;
      return { list: shown(id, list), night: (t.night ?? 0) * dark * (1 - 0.35 * lit) };
    },
    /** Whether its people wait for the town they stand in. */
    waits(id: string) {
      const t = TABLEAUX[id];
      return !footing(t, frameOf(t, ctx.project)).built;
    },
    /** "@stage", its middle, facing the way it is looked at; "@stageLead", the first of its cast. */
    subject(ref: string, id: string): Subject | null {
      if (ref !== "@stage" && ref !== "@stageLead") return null;
      const t = TABLEAUX[id];
      const f = frameOf(t, ctx.project);
      return (s) => {
        const p = ref === "@stage" ? { x: 0, z: 0 } : spotOf(t.cast[0], s);
        const [x, z] = f.xz(p.x, p.z);
        const { on } = footing(t, f);
        return { pos: out.set(x, t.cast[0].level ? on(...f.xz(0, 0)) : on(x, z), z), yaw: f.yaw(0) };
      };
    },
    clear() {
      group.visible = false;
      douse();
      ctx.seats?.([]);
      if (looking) releaseLooks();
      looking = "";
    },
    dispose() {
      ctx.scene.remove(group);
      for (const m of props.values()) m.geometry.dispose();
      cloth.dispose();
      falling.dispose();
      trodden.dispose();
      for (const m of brook ? [brook.water, brook.bed, brook.stones] : []) m.geometry.dispose();
      brook?.look.water.dispose();
      brook?.look.bed.dispose();
      cloud?.materials[0].map?.dispose();
      for (const m of cloud?.materials ?? []) m.dispose();
      douse();
      for (const p of burning ? [burning.flame, burning.shine] : []) {
        p.mesh.material.map?.dispose();
        p.mesh.material.dispose();
        p.mesh.geometry.dispose();
      }
      for (const g of glows) {
        g.material.map?.dispose();
        g.material.dispose();
      }
      if (rock !== cloth) rock.dispose();
      if (leaves !== cloth) leaves?.dispose();
      glossy?.dispose();
      if (walls !== cloth) walls?.dispose();
    },
  };
}
