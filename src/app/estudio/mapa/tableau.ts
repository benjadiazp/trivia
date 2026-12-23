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
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import data from "@/data/tableaux.json";
import type { Subject } from "./cinema";
import { eyesOf, freeToLook, lookAt, releaseLooks } from "./gaze";
import { MODELS, type ModelInstance } from "./models";
import { METER } from "./units";
import { floatShip } from "./water";

type Cast = { model: string; x: number; z: number; face?: number; clip?: string; to?: [number, number]; t?: [number, number]; up?: number; scale?: number; afloat?: boolean; show?: [number, number]; path?: [number, number][]; wide?: number };
type Tableau = { at: [number, number]; facing: number; bare: number; night?: number; looks?: [first: number, last: number, at: number][]; cast: Cast[] };
export const TABLEAUX = data.tableaux as unknown as Record<string, Tableau>;

type Context = {
  scene: THREE.Scene;
  project: (lat: number, lon: number) => [number, number];
  groundAt: (x: number, z: number) => number;
  standAt?: (x: number, z: number) => number;
  rock?: () => THREE.Material;
  brook?: () => { water: THREE.Material; bed: THREE.Material };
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
/** Whether a point is where a tableau's people stand: nothing grows there, in any year (sceneLand.ts). */
export function tableauGround(project: Context["project"]) {
  const spots = Object.values(TABLEAUX).map((t) => ({ at: project(...t.at), r: t.bare * METER }));
  // And nothing in a brook's water.
  for (const t of Object.values(TABLEAUX))
    for (const c of t.cast) if (c.path) for (const p of courseOf(c.path, 0.8)) spots.push({ at: frameOf(t, project).xz(p[0], p[1]), r: ((c.wide ?? 2) / 2 + 0.2) * METER });
  return (x: number, z: number) => spots.some((c) => Math.abs(x - c.at[0]) < c.r && Math.abs(z - c.at[1]) < c.r && Math.hypot(x - c.at[0], z - c.at[1]) < c.r);
}

const tinted = (g: THREE.BufferGeometry, hex: string, seed = 0) => {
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
/** Unhewn stones, laid three high. */
function altar() {
  const stones: THREE.BufferGeometry[] = [];
  const rnd = (i: number) => ((Math.sin(i * 127.1) * 43758.5453) % 1 + 1) % 1;
  let n = 0;
  for (let row = 0; row < 3; row++)
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 3; j++) {
        n++;
        const g = new THREE.IcosahedronGeometry(1, 1);
        const p = g.getAttribute("position");
        for (let v = 0; v < p.count; v++) {
          const [x, y, z] = [p.getX(v), p.getY(v), p.getZ(v)];
          const k = 1 + 0.16 * Math.sin(x * 4 + n) + 0.12 * Math.sin(y * 5 + z * 3 + n * 2);
          p.setXYZ(v, x * k * (0.18 + rnd(n) * 0.04), y * k * 0.155, z * k * (0.17 + rnd(n + 50) * 0.04));
        }
        g.rotateY(rnd(n + 9) * 3).translate((i - 1.5) * (0.36 - row * 0.02) + (rnd(n + 20) - 0.5) * 0.08, 0.13 + row * 0.27, (j - 1) * (0.36 - row * 0.02) + (rnd(n + 30) - 0.5) * 0.08);
        g.computeVertexNormals();
        stones.push(tinted(g, ["#c9b48c", "#a8977a", "#d6c8a6", "#b7a27c"][n % 4], n));
      }
  return mergeGeometries(stones);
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

const ball = (r: [number, number, number], at: [number, number, number], hex: string) => tinted(new THREE.SphereGeometry(1, 12, 8).scale(...r).translate(...at), hex);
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
/** Four ravens on the ground, one with bread in its beak (1 Reyes 17:6). */
function ravens() {
  const parts: THREE.BufferGeometry[] = [];
  for (const [x, z, turn, bread] of [[0, 0, 0.3, 1], [0.7, 0.35, 1.2, 0], [-0.6, 0.5, -0.9, 0], [0.35, 0.95, 2.4, 0]]) {
    const bird = [
      ball([0.1, 0.1, 0.2], [0, 0.2, 0], "#14141a"),
      ball([0.07, 0.07, 0.085], [0, 0.33, 0.17], "#17171e"),
      tinted(new THREE.ConeGeometry(0.03, 0.12, 6).rotateX(Math.PI / 2).translate(0, 0.32, 0.29), "#0c0c10"),
      tinted(new THREE.BoxGeometry(0.1, 0.02, 0.22).rotateX(0.35).translate(0, 0.17, -0.25), "#101016"),
      ...[-1, 1].map((s) => ball([0.03, 0.08, 0.2], [s * 0.095, 0.21, -0.03], "#1c1c26")),
      ...[-1, 1].map((s) => tinted(new THREE.CylinderGeometry(0.009, 0.009, 0.13, 5).translate(s * 0.04, 0.06, 0), "#0c0c10")),
    ];
    if (bread) bird.push(ball([0.09, 0.03, 0.09], [0, 0.3, 0.37], "#c08a4a"));
    parts.push(...bird.map((g) => g.rotateY(turn).translate(x, 0, z)));
  }
  return mergeGeometries(parts);
}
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
/** Bread and meat on a flat stone (1 Reyes 17:6). */
const ravenFood = () => mergeGeometries([ball([0.42, 0.07, 0.3], [0, 0.02, 0], "#a3957e"), loaf(-0.17, 0.11, 0.03), loaf(-0.12, 0.16, -0.02), ball([0.13, 0.045, 0.07], [0.16, 0.11, 0.05], "#7a3326"), ball([0.1, 0.04, 0.06], [0.12, 0.11, -0.11], "#8a3d2c")]);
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
/** How many puffs the bright cloud is made of (a draw each). */
const PUFFS = 28;
/** A torn puff of cloud, lit from above, clear at its edges. */
function cloudPuff() {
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
const PROPS: Record<string, () => THREE.BufferGeometry> = {
  "+altar": altar, // unhewn stones (Éxodo 20:25)
  "+bier": () => bier(true),
  "+litter": () => bier(false),
  "+meal": meal,
  "+stoneJars": stoneJars,
  "+baskets": baskets,
  "+ravens": ravens,
  "+twelveStones": twelveStones,
  "+fiveLoaves": fiveLoaves,
  "+ravenFood": ravenFood,
  "+flourAndOil": flourAndOil,
  "+child": child,
};

export function createTableaux(ctx: Context) {
  const group = new THREE.Group();
  group.visible = false;
  ctx.scene.add(group);
  const cloth = new THREE.MeshLambertMaterial({ vertexColors: true });
  // A soft light round someone whose face shines as the sun (Mateo 17:2).
  let glow: THREE.Sprite | null = null;
  const makeGlow = () => {
    const N = 64;
    const data = new Uint8Array(N * N * 4);
    for (let i = 0; i < N * N; i++) {
      const r = Math.min(1, Math.hypot((i % N) - 31.5, Math.floor(i / N) - 31.5) / 31);
      const k = Math.round(255 * (0.75 * (1 - r) ** 3 + 0.25 * (1 - r) ** 2));
      data.set([255, 255, 255, k], i * 4);
    }
    const map = new THREE.DataTexture(data, N, N);
    map.magFilter = map.minFilter = THREE.LinearFilter;
    map.needsUpdate = true;
    // Its clear corners cut away: the haze and the bloom would show them as a square.
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, alphaTest: 0.02, fog: false, color: "#a39877", transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    // Over the bright cloud's puffs, which cut it across.
    sprite.renderOrder = 6;
    group.add(sprite);
    return sprite;
  };
  const stand = (x: number, z: number) => ctx.standAt?.(x, z) ?? ctx.groundAt(x, z);
  const rock = ctx.rock?.() ?? cloth;
  // Each made the first time a step needs it.
  const props = new Map<string, THREE.Mesh>();
  const propOf = (name: string) => {
    let m = props.get(name);
    if (!m) {
      m = new THREE.Mesh(PROPS[name](), name === "+altar" ? rock : cloth);
      m.scale.setScalar(METER);
      m.castShadow = m.receiveShadow = true;
      group.add(m);
      props.set(name, m);
    }
    return m;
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
    if (!l) lists.set(id, (l = people(TABLEAUX[id]).map((c) => ({ model: c.model, position: new THREE.Vector3(), yaw: 0, scale: c.scale ?? 1, dynamic: true, visible: true }))));
    return l;
  };
  /** Where one of the cast is at second s, and its heading. */
  const spotOf = (c: Cast, s: number) => {
    const [t0, t1] = c.t ?? [0, 1];
    const k = c.to ? Math.min(1, Math.max(0, (s - t0) / (t1 - t0))) : 0;
    const [tx, tz] = c.to ?? [c.x, c.z];
    const moving = c.to && s > t0 && s < t1;
    return { x: c.x + (tx - c.x) * k, z: c.z + (tz - c.z) * k, heading: moving ? Math.atan2(tx - c.x, tz - c.z) : THREE.MathUtils.degToRad(c.face ?? 0), moving };
  };
  const out = new THREE.Vector3();
  const seen = new THREE.Vector3();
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
    at(id: string, s: number) {
      const t = TABLEAUX[id];
      const f = frameOf(t, ctx.project);
      const list = listOf(id);
      group.visible = true;
      for (const m of props.values()) m.visible = false;
      if (glow) glow.visible = false;
      if (brook) brook.group.visible = false;
      for (const o of cloud?.sprites ?? []) o.visible = false;
      // How far the bright cloud has gathered: it lifts the dark round them.
      let lit = 0;
      let n = 0;
      for (const c of t.cast) {
        const p = spotOf(c, s);
        const [x, z] = f.xz(p.x, p.z);
        const here = !c.show || (s >= c.show[0] && s < c.show[1]);
        if (c.model === "+glow") {
          // It grows over two seconds (`t`), then breathes.
          const k = THREE.MathUtils.smoothstep(s, c.t?.[0] ?? 0, c.t?.[1] ?? 2);
          glow ??= makeGlow();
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
          continue;
        }
        if (PROPS[c.model]) {
          if (!here) continue;
          const prop = propOf(c.model);
          prop.position.set(x, stand(x, z) + (c.up ?? 0) * METER, z);
          prop.rotation.y = f.yaw(p.heading);
          prop.visible = true;
          continue;
        }
        const o = list[n++];
        o.yaw = f.yaw(p.heading);
        o.visible = here;
        if (c.afloat) {
          floatShip(o, x, z, 1);
          continue;
        }
        o.position.set(x, stand(x, z) + (c.up ?? 0) * METER, z);
        o.ride = c.up ? true : undefined;
        o.clip = !p.moving && c.clip && MODELS[o.model]?.anim?.clips[c.clip] ? { name: c.clip, start: -n * 1.7 } : undefined;
      }
      turnHeads(id, list);
      return { list: shown(id, list), night: (t.night ?? 0) * (1 - 0.35 * lit) };
    },
    /** "@stage", its middle, facing the way it is looked at; "@stageLead", the first of its cast. */
    subject(ref: string, id: string): Subject | null {
      if (ref !== "@stage" && ref !== "@stageLead") return null;
      const t = TABLEAUX[id];
      const f = frameOf(t, ctx.project);
      return (s) => {
        const p = ref === "@stage" ? { x: 0, z: 0 } : spotOf(t.cast[0], s);
        const [x, z] = f.xz(p.x, p.z);
        return { pos: out.set(x, stand(x, z), z), yaw: f.yaw(0) };
      };
    },
    clear() {
      group.visible = false;
      if (looking) releaseLooks();
      looking = "";
    },
    dispose() {
      ctx.scene.remove(group);
      for (const m of props.values()) m.geometry.dispose();
      cloth.dispose();
      for (const m of brook ? [brook.water, brook.bed, brook.stones] : []) m.geometry.dispose();
      brook?.look.water.dispose();
      brook?.look.bed.dispose();
      cloud?.materials[0].map?.dispose();
      for (const m of cloud?.materials ?? []) m.dispose();
      glow?.material.map?.dispose();
      glow?.material.dispose();
      if (rock !== cloth) rock.dispose();
    },
  };
}
