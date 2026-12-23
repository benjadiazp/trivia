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
  sound: (name: StorySound, volume?: number) => void;
  emit: (kind: VfxKind, at: THREE.Vector3, count: number, spread?: number, scale?: number) => void;
};

/** Where each scene stands, and the bearing it looks along. */
const SPOTS: Record<StageScene, { at: LatLon; facing: number }> = {
  ladder: { at: [31.9305, 35.22065], facing: 0 },
  // On open ground just south of Menfis, going toward it.
  chariot: { at: [29.842, 31.2555], facing: 10 },
  // The river's east bank («al otro lado del Jordán», Juan 1:28), 15 m out: it moves with the painted width (terrain.ts RIVER_METRES).
  baptism: { at: [32.52, 35.56951], facing: 90 },
  lazarus: { at: [31.76964, 35.25775], facing: 170 },
  gethsemane: { at: [31.7793, 35.2394], facing: 250 },
  // Looking away from the city, whose walls stand close behind (Juan 19:20).
  golgotha: { at: [31.7787, 35.2292], facing: 270 },
};
/** The garden's tomb, "cerca" (Juan 19:42), in metres from the stakes. */
const TOMB: [number, number] = [-30, 14];
/** Where people stand or lie, trodden bare: in the scene's metres, and how far round. */
const BARE: Record<StageScene, [x: number, z: number, r: number][]> = {
  ladder: [[0, 0, 5]],
  // His way, and the people along it.
  chariot: Array.from({ length: 11 }, (_, i): [number, number, number] => [0, -46 + i * 8, 7.5]),
  // His way down the bank and back, clear of the reeds.
  baptism: [[0, 15, 13]],
  lazarus: [[0, 4, 6], [0, 9, 5]],
  gethsemane: [[0, 1, 6.5], [-14, -9, 4]],
  golgotha: [[0, 0, 5], [TOMB[0], TOMB[1] - 6, 7]],
};
/** Whether a point is on one of the scenes' bare spots: no grass, shrub or tree grows there (sceneLand.ts). */
export function stageGround(project: (lat: number, lon: number) => [number, number]) {
  const spots = (Object.keys(SPOTS) as StageScene[]).flatMap((s) => BARE[s].map(([x, z, r]) => ({ at: frameOf(s, project).xz(x, z), r: r * METER })));
  return (x: number, z: number) => spots.some((c) => Math.abs(x - c.at[0]) < c.r && Math.abs(z - c.at[1]) < c.r && Math.hypot(x - c.at[0], z - c.at[1]) < c.r);
}
/** A scene's own metres on the map's ground. */
function frameOf(scene: StageScene, project: (lat: number, lon: number) => [number, number]) {
  const { at, facing } = SPOTS[scene];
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
/** A rock face with a way in, its front at z = 0 facing +z, dark inside. */
const rockTomb = (opening: THREE.Path, w: number, h: number, rough: number[][] = []) => {
  const face = new THREE.Shape();
  const n = 40;
  face.moveTo(-w / 2, -1.5);
  for (let i = 0; i <= n; i++) {
    const a = Math.PI - (i / n) * Math.PI;
    const k = 1 + 0.05 * Math.sin(i * 0.9) + 0.03 * Math.sin(i * 2.3) + 0.02 * Math.sin(i * 5.3);
    face.lineTo((Math.cos(a) * w * k) / 2, Math.sin(a) * h * k);
  }
  face.lineTo(w / 2, -1.5);
  face.holes.push(opening);
  const slab = new THREE.ExtrudeGeometry(face, { depth: 1.3, bevelEnabled: false }).translate(0, 0, -1.3);
  const grain = (x: number, y: number, z: number) => 0.9 + 0.06 * Math.sin(y * 6 + x * 0.7 + z) + 0.05 * Math.sin(x * 2.1 + y * 1.3) - (z < -0.05 ? 0.3 : 0);
  // The chamber behind: no light reaches it.
  const dark = paint(new THREE.BoxGeometry(4, 3, 3).translate(0, 0.6, -2.7), "#0d0a07");
  const lumps = [
    [0, h * 0.5, -5.6, w * 1.05, h * 1.5, 8.4, 1],
    [-w * 0.55, 0, -2.8, 4.6, h * 1.05, 5.4, 2],
    [w * 0.55, -0.1, -2.9, 5, h * 0.95, 5.6, 3],
    [-w * 0.66, -0.2, 0, 2, 1.3, 1.8, 4],
    [w * 0.64, -0.2, 0.3, 1.6, 1, 1.7, 5],
    ...rough,
  ].map(([x, y, z, a, b, c, s]) => paint(boulder(a, b, c, s).translate(x, y, z), ROCK, (px, py, pz) => 0.88 + 0.08 * Math.sin(py * 7 + px) + 0.05 * Math.sin(px * 11 + pz * 9)));
  return merged([paint(slab, ROCK, grain), dark, ...lumps]);
};

/** The title's words (Juan 19:19) in the three languages of 19:20. The Greek is the Gospel's own; the other two are the usual wording of the same words. */
const TITLE = [["ישוע הנצרי", "מלך היהודים"], ["IESVS NAZARENVS", "REX IVDAEORVM"], ["ΙΗΣΟΥΣ Ο ΝΑΖΩΡΑΙΟΣ", "Ο ΒΑΣΙΛΕΥΣ", "ΤΩΝ ΙΟΥΔΑΙΩΝ"]];

export function createStages(ctx: StageContext) {
  const stand = (x: number, z: number) => ctx.standAt?.(x, z) ?? ctx.groundAt(x, z);
  const group = new THREE.Group();
  group.visible = false;
  ctx.scene.add(group);

  // --- Props (metres, scaled by METER) -------------------------------------------
  const solid = new THREE.MeshLambertMaterial({ vertexColors: true });
  const make = (g: THREE.BufferGeometry, m: THREE.Material = solid) => {
    const mesh = new THREE.Mesh(g, m);
    mesh.scale.setScalar(METER);
    mesh.castShadow = mesh.receiveShadow = m === solid;
    group.add(mesh);
    return mesh;
  };
  // Lázaro's: a cave with a stone against it (Juan 11:38).
  const caveMouth = new THREE.Path();
  caveMouth.moveTo(-0.95, -0.6);
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI - (i / 10) * Math.PI;
    caveMouth.lineTo(Math.cos(a) * 0.95 * (1 + 0.08 * Math.sin(i * 3)), 0.7 + Math.sin(a) * 1.25 * (1 + 0.06 * Math.sin(i * 4)));
  }
  caveMouth.lineTo(0.95, -0.6);
  const cave = make(
    rockTomb(caveMouth, 8, 3.1, [
      // A natural mouth: broken rock all round it.
      [-1.65, 0.5, 0, 1.5, 2.2, 1.2, 6],
      [1.7, 0.4, -0.05, 1.5, 2.1, 1.2, 7],
      [-1.15, 1.95, -0.1, 1.5, 1.1, 1.1, 8],
      [0.25, 2.45, -0.15, 2, 0.95, 1.2, 9],
      [1.3, 1.9, -0.1, 1.3, 1.2, 1.1, 10],
      [-3, 0.3, -0.2, 2.2, 2.6, 1.8, 11],
      [3.1, 0.3, -0.2, 2.3, 2.3, 1.8, 12],
    ])
  );
  const caveStone = make(paint(boulder(2.4, 2.5, 0.9, 7).translate(0, 1, 0), "#d2c5a6"));
  // Jesús's: new, cut in the rock (Mateo 27:60), its door straight, closed by a round stone.
  const door = new THREE.Path([[-0.6, -0.6], [-0.6, 1.5], [0.6, 1.5], [0.6, -0.6]].map(([x, y]) => new THREE.Vector2(x, y)));
  const tomb = make(rockTomb(door, 9, 3.6));
  const roundStone = make(paint(new THREE.CylinderGeometry(1, 1, 0.34, 24).rotateX(Math.PI / 2), "#d8ccb0", (x, y) => 0.93 + 0.07 * Math.sin(x * 7 + y * 5)));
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
  // Lázaro bound in linen, hands and feet, his face wrapped (Juan 11:44).
  const linen = make(
    (() => {
      // Height, half width, half depth, how far forward: feet together, the
      // hands bound in front, the shoulders, the wrapped head.
      const rows = [[0, 0.12, 0.13, 0.05], [0.07, 0.125, 0.14, 0.04], [0.14, 0.115, 0.095, 0], [0.45, 0.13, 0.105, 0], [0.8, 0.165, 0.125, 0], [0.98, 0.185, 0.145, 0.015], [1.1, 0.185, 0.15, 0.025], [1.25, 0.205, 0.135, 0.01], [1.38, 0.225, 0.115, 0], [1.45, 0.185, 0.1, 0], [1.5, 0.085, 0.08, 0.005], [1.55, 0.085, 0.09, 0.015], [1.62, 0.095, 0.115, 0.02], [1.7, 0.095, 0.12, 0.015], [1.77, 0.07, 0.09, 0], [1.8, 0.005, 0.005, 0]];
      const lerpRow = (y: number, k: number) => {
        let i = 1;
        while (i < rows.length - 1 && rows[i][0] < y) i++;
        const f = smooth(rows[i - 1][0], rows[i][0], y);
        return mix(rows[i - 1][k], rows[i][k], f);
      };
      const [H, R] = [72, 20];
      const g = new THREE.CylinderGeometry(1, 1, 1, R, H, true);
      const p = g.getAttribute("position");
      for (let i = 0; i < p.count; i++) {
        const y = (p.getY(i) + 0.5) * 1.8;
        const a = Math.atan2(p.getX(i), p.getZ(i));
        // Strips of cloth wound on a slant, each a little over the next.
        const strip = (y * 11 + Math.sin(a) * 0.55) % 1;
        const k = 1 + 0.05 * strip;
        p.setXYZ(i, Math.sin(a) * lerpRow(y, 1) * k, y, Math.cos(a) * lerpRow(y, 2) * k + lerpRow(y, 3));
      }
      return paint(g, "#efe6d2", (x, y, z) => 0.8 + 0.2 * smooth(0, 0.35, (y * 11 + (x / Math.max(0.05, Math.hypot(x, z))) * 0.55) % 1));
    })()
  );
  // What Juan and Jesús saw come down, "en forma corporal, como una paloma" (Lucas 3:22).
  const white = "#ffffff";
  // Against a bright sky its shaded underside read as brown: it has some light of its own.
  const wingMaterial = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, emissive: "#ffffff", emissiveIntensity: 0.45 });
  const dove = make(merged([paint(new THREE.SphereGeometry(1, 10, 8).scale(0.07, 0.065, 0.16), white), paint(new THREE.SphereGeometry(0.045, 8, 6).translate(0, 0.045, 0.17), white), paint(new THREE.ConeGeometry(0.07, 0.17, 5).rotateX(Math.PI / 2).scale(1.2, 0.25, 1).translate(0, 0, -0.2), white)]), wingMaterial);
  const wing = (s: number) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0.09, s * 0.2, 0, 0.12, 0, 0, -0.08, s * 0.2, 0, 0.12, s * 0.42, 0, -0.04, 0, 0, -0.08], 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(12), 2));
    return make(paint(g, white), wingMaterial);
  };
  const wings = [wing(-1), wing(1)];
  // A little over life size, to be seen from the shot.
  for (const m of [dove, ...wings]) m.scale.setScalar(METER * 1.5);
  // Torches and lamps of the crowd (Juan 18:3).
  const TORCHES = 11;
  const flameMaterial = new THREE.MeshBasicMaterial({ color: "#ffb14a", toneMapped: false });
  flameMaterial.userData.glow = 0.9;
  const poles = Array.from({ length: TORCHES }, () => make(paint(new THREE.CylinderGeometry(0.03, 0.022, 1.1, 5), "#5a3d22")));
  const flames = Array.from({ length: TORCHES }, () => make(new THREE.ConeGeometry(0.085, 0.34, 7), flameMaterial));
  const props: Record<StageScene, THREE.Object3D[]> = {
    ladder: [pillar, stairs],
    chariot: [],
    baptism: [dove, ...wings],
    lazarus: [cave, caveStone, linen],
    gethsemane: [...poles, ...flames],
    golgotha: [...stakes, board, title.mesh, tomb, roundStone],
  };
  const all = [...new Set(Object.values(props).flat())];
  for (const g of balls.values()) g.dispose();
  balls.clear();

  // --- The scene's own ground ------------------------------------------------------
  const spots = new Map<StageScene, ReturnType<typeof frameOf>>();
  const spotOf = (s: StageScene) => spots.get(s) ?? spots.set(s, frameOf(s, ctx.project)).get(s)!;

  // --- Who is there ------------------------------------------------------------------
  const inst = (model: string): ModelInstance => ({ model, position: new THREE.Vector3(), yaw: 0, scale: 1, dynamic: true, visible: true });
  const TOWN = ["israelite-man", "israelite-woman", "israelite-elder", "israelite-woman", "israelite-man", "israelite-shepherd"];
  const CROWD = 26;
  const cast: Record<StageScene, string[]> = {
    ladder: ["jacob"],
    chariot: ["chariot-egypt", "jose", ...Array.from({ length: 6 }, () => "egyptian-man"), ...Array.from({ length: 22 }, (_, i) => (i % 3 === 1 ? "egyptian-woman" : "egyptian-man"))],
    baptism: ["jesus", "juan-bautista"],
    // Nobody but Jesús has a name tag here: Juan 11:38-44 names no disciple,
    // and the model "maria" is his mother, not Lázaro's sister.
    lazarus: ["jesus", "israelite-woman", "israelite-woman", "israelite-man", "israelite-fisherman", "israelite-shepherd", "israelite-man", "israelite-fisherman", ...Array.from({ length: 10 }, (_, i) => TOWN[i % TOWN.length])],
    gethsemane: ["jesus", "pedro", "israelite-fisherman", "juan-apostol", "israelite-man", ...Array.from({ length: CROWD }, (_, i) => (i % 3 === 0 ? "soldier-rome" : i % 7 === 1 ? "levite-priest" : "israelite-man")), ...Array.from({ length: 9 }, () => "olive-tree")],
    golgotha: ["israelite-woman", "israelite-woman", "olive-tree", "olive-tree", "olive-tree", "olive-tree"],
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
  const L = { stone: 4.5, away: 7.5, pray: 8, call: 11, out: 12.2, stands: 15.5 };
  const J = { down: 1, in: 6, under: 8, up: 10.4, dove: 11.2, on: 14.5 };
  const G = { come: 7, there: 14, judas: 17 };
  const lazarusAt = (t: number) => mix(-1.4, 1.7, smooth(L.out, L.stands, t));

  /** Where the scene's first figure is at t: a shot samples it many times over, so nobody else is placed. */
  const chariotAt = (t: number) => mix(-45, 22, clamp01(t / 14));
  const LAZARUS_STAND: [number, number] = [-0.8, 7.5];
  const jesusAt = (t: number) => walk([[0, -4, 15], [4, ...LAZARUS_STAND]], t);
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
      const jose = put(scene, next(), 0, z - 1.35, 0, -0.62);
      jose.ride = true;
      // Men running ahead, calling out (41:43).
      for (let i = 0; i < 6; i++) put(scene, next(), (i % 2 ? 1 : -1) * (1.2 + (i >> 1) * 0.35), z + 6 + (i >> 1) * 2.4, 0);
      for (let i = 0; i < 22; i++) {
        const side = i % 2 ? 1 : -1;
        const x = side * (4.2 + hash(i, 1) * 1.6);
        const pz = -26 + i * 2.2 + hash(i, 2);
        const o = put(scene, next(), x, pz, facing(x, pz, 0, z + 2));
        // Each bows as he comes near, and stays so till he has gone by.
        const from = ((pz - 11 - hash(i, 9) * 3 + 45) / 67) * 14;
        if (t >= from && z < pz + 7) o.clip = bowing(from, t);
      }
    } else if (scene === "baptism") {
      const w = walk([[J.down, -1.2, 21], [J.in, 0.25, 0.6]], t);
      const deep = smooth(15, 10, w.z) * 0.92;
      const under = smooth(J.under, J.under + 1, t) * (1 - smooth(J.up - 1, J.up, t));
      const out = walk([[J.on + 0.5, 0.25, 0.6], [J.on + 6, -1.5, 14]], t);
      const leaving = t > J.on + 0.5;
      const p = leaving ? out : w;
      const wade = leaving ? smooth(15, 10, p.z) * 0.92 : deep;
      // Put under backwards, all of him (bautismo: "inmersión").
      put(scene, next(), p.x, p.z + under * 0.2, p.heading ?? (t < J.dove ? -Math.PI / 2 : 0), wade + under * 0.62, undefined, under > 0.01 ? [-under * 1.25, 0] : undefined);
      const juan = put(scene, next(), -0.6, 0.55, Math.PI / 2, 0.92);
      if (t > J.under - 0.6 && t < J.up) juan.clip = bowing(J.under - 0.6, t);
    } else if (scene === "lazarus") {
      const [jx, jz] = LAZARUS_STAND;
      const jesus = jesusAt(t);
      put(scene, next(), jesus.x, jesus.z, jesus.heading ?? facing(jx, jz, 0, 0), 0, t >= L.call && t < L.call + 2.2 ? "point" : undefined, t > L.pray && t < L.call ? [-0.13, 0] : undefined);
      const sisters: [number, number][] = [[-2.6, 8.2], [-3.5, 7.6]];
      for (const [x, z] of sisters) put(scene, next(), x, z, t < 6 ? facing(x, z, jx, jz) : facing(x, z, 0, 0));
      // Two men take the stone away, then step back from it.
      for (const s of [0, 1]) {
        const push = smooth(L.stone, L.away, t);
        const m = walk([[L.away + 0.3, 1 + s * 0.9 + 2.3, 1.3 + s * 0.3], [L.away + 2.5, 5 + s, 4 + s]], t);
        if (t < L.away + 0.3) put(scene, next(), -1.7 - s * 0.7 + push * (4.9 + s * 1.6), 1.25 + s * 0.25, Math.PI / 2, 0, t > L.stone ? "pull" : undefined);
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
      const k = smooth(J.dove, J.on, t);
      if (k > 0 && t < J.on + 0.6) {
        const j = list[0].position;
        const y = mix(16, 2.1, k);
        set(scene, dove, 0.5, y, 0.6 + (1 - k) * 5, Math.PI);
        dove.position.set(j.x + (dove.position.x - j.x), j.y + y * METER, dove.position.z);
        wings.forEach((w, i) => {
          w.position.copy(dove.position);
          w.rotation.set(0, dove.rotation.y, (i ? 1 : -1) * (0.25 + 0.6 * Math.sin(t * 15)), "YXZ");
          w.visible = true;
        });
      }
    } else if (scene === "lazarus") {
      set(scene, cave, 0, 0, 0);
      const k = smooth(L.stone, L.away, t);
      set(scene, caveStone, k * 2.7, 0, 0.55 + k * 0.35);
      caveStone.rotation.z = -k * 0.35;
      if (t > L.out - 0.5) {
        const z = lazarusAt(t);
        const s = Math.sin(t * 7) * (1 - smooth(L.stands - 0.5, L.stands, t));
        set(scene, linen, 0, 0.02 + Math.abs(s) * 0.02, z);
        linen.rotation.z = s * 0.035;
      }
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
    // The sun behind the camera: ahead of it, its reflection on the river
    // wandered over the two of them as a white glow, which no account tells.
    else if (key === "baptism") setCelestialOverride({ hour: 8.5, moonDir: null });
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
    if (scene === "chariot" && Math.random() < dt * 7) ctx.emit("dust", list[0].position, 1, 1.2, 0.07);
  };

  const out = new THREE.Vector3();
  return {
    /** Its meshes, hidden until its steps (their pipelines warmed ahead: scene.ts warmLater). */
    group,
    begin(scene: StageScene) {
      current = scene;
      fired = new Set();
      lastT = 0;
    },
    /** Draws the scene at t; its figures. */
    at(scene: StageScene, t: number, playing: boolean) {
      if (current !== scene) this.begin(scene);
      const list = place(scene, t);
      setProps(scene, t, list);
      if (playing) live(scene, t, list);
      else lastT = t;
      setSky(scene, t);
      setFill(scene, t);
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
      current = null;
      group.visible = false;
      setSky(null);
      setFill(null);
    },
    dispose() {
      this.clear();
      ctx.scene.remove(group);
      for (const m of all) if (m !== title.mesh) (m as THREE.Mesh).geometry.dispose();
      title.dispose();
      for (const m of [solid, stairMaterial, wingMaterial, flameMaterial]) m.dispose();
    },
  };
}
export type Stages = ReturnType<typeof createStages>;
