// Babilonia on the Éufrates, and the night it fell (Daniel 5; Isaías
// 44:27–45:2; Jeremías 50:38; 51:30-32). Research:
// ~/trivia-research-cache/research/stories/babilonia-539.md; the town's plan
// is plans/research/babilonia/build.mjs (towns.json).
//
// Two parts:
// - The river (createBabylonRiver, made by scene.ts): the Éufrates through
//   the city between its quays, the moat round the walls, the bridge, and
//   the canal and marsh where Ciro's men turned the river. The ground there
//   has a sample every 2 km or so, too coarse to hold a river 120 m wide, so
//   it is drawn on its own, raised between its banks as the rivers of the
//   plain run between their levees. Its water stands at one level, which the
//   story lowers.
// - The story (createBabylon, used by story.ts): one stage per step of the
//   journey "babilonia-539", each a pure function of the step's second t
//   (the river's level, the sky, the people, the writing), so seeking shows
//   the same picture. Only the particles and the sounds need playing.
//   1. secure: Babilonia at dusk, sure of its walls; Nabonido away.
//   2. siege: Ciro's camps round it; upstream the river is turned into a
//      canal and the marsh, and the water through the city falls.
//   3. feast: night, Belsasar's banquet in the palace with the temple's
//      vessels; the writing appears on the plaster opposite the lampstand.
//   4. writing: nobody can read it; Daniel, over 90, reads it.
//   5. wade: the troops go down the riverbed, the water at mid-thigh, under
//      the walls, and in by the open gates on the quay.
//   6. taken: in by the open gate on the quay, and into the palace's hall
//      among those at the banquet; the hall goes dark. Nobody is seen killed.
//   7. dawn: Darío el medo receives the kingdom, in that hall, from
//      Babilonia's officials, before the nobles of the medos and the persas
//      (where and how he received it is an illustration: Daniel 5:31).
//
// Illustration, not from the Bible: the numbers of men and tents, where the
// camps, the canal and the marsh are, the hall's size and look, the script
// of the letters, the hours, and how large and bright the hand is: Daniel 5:5
// only says that the fingers of a man's hand wrote and that the king saw it
// (lfb 627 shows it glowing). At life size nobody at the end of a hall of
// 50 m would see it. No figures of gods anywhere.
import * as THREE from "three";
import { createWriting } from "./inscription";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import townData from "@/data/towns.json";
import { METER } from "./units";
import { moonAt, setCelestialOverride, setStoryFill } from "./sky";
import { loops, walks } from "./actKit";
import { bendingCourse, canalCorners, createCanalWorks } from "./cyrusCanal";
import { cityRiver, nearestOnLine, type CityRiverPlan } from "./cityRiver";
import { wander } from "./riversides";
import type { ModelInstance } from "./models";
import { Pictures, softDot, tongue } from "./signs";
import type { StorySound } from "./ambience";
import type { VfxKind } from "./vfx";
import type { Subject } from "./cinema";
import { BABYLON_LENGTH } from "./storyTimes";

type LatLon = [number, number];
type XZ = [number, number];

export type BabylonStage = "secure" | "siege" | "feast" | "writing" | "wade" | "taken" | "dawn";
export const BABYLON_STAGES: BabylonStage[] = ["secure", "siege", "feast", "writing", "wade", "taken", "dawn"];
/** The subjects its shots can name (shots.mjs STORY_SUBJECTS). */
export const BABYLON_SUBJECTS = ["@babylon", "@palace", "@hall", "@king", "@daniel", "@writing", "@troops", "@riverbed", "@diversion", "@camp", "@ciro", "@quay", "@hallDoor", "@dario"] as const;

// --- The plan --------------------------------------------------------------------

type Era = { id: string; from: number; until: number; walls: LatLon[]; gates: { name: string; lat: number; lon: number }[]; river?: CityRiverPlan };
const ERA = (townData as unknown as { towns: { id: string; eras: Era[] }[] }).towns.find((t) => t.id === "babilonia")!.eras[0];
const PLAN = ERA.river!;
// The plan's origin (the Etemenanki), for places given in metres east and north of it.
const O: LatLon = [32.5363, 44.4209];
const K_LON = 111320 * Math.cos((O[0] * Math.PI) / 180);
const llOf = (x: number, y: number): LatLon => [O[0] + y / 110940, O[1] + x / K_LON];
// The river's middle at a northing (metres), from the plan's course.
const RIVER_LOCAL: XZ[] = PLAN.path.map(([lat, lon]) => [(lon - O[1]) * K_LON, (lat - O[0]) * 110940]);
const riverX = (y: number) => {
  for (let i = 1; i < RIVER_LOCAL.length; i++) {
    const [x0, y0] = RIVER_LOCAL[i - 1];
    const [x1, y1] = RIVER_LOCAL[i];
    if ((y0 - y) * (y1 - y) <= 0) return x0 + ((x1 - x0) * (y - y0)) / (y1 - y0 || 1);
  }
  return RIVER_LOCAL[0][0];
};

// Places of the story, in metres from the Etemenanki (east, north).
const HALL: XZ = [-105, 645]; // the throne hall, on the palace's court
/** Half its inside, east-west and north-south (metres). */
const HALL_HALF: XZ = [26, 8.5];
const PALACE_GATE: XZ = [riverX(620) + PLAN.width / 2 + 10, 620]; // the gate onto the quay by the palace
/** How far before the gate's middle the opening is drawn: past the stones of the model's shut door (metres). */
const GATE_FACE = 3.5;
// Where the canal leaves the river, and its next point (towns.json).
const [CANAL_AT, CANAL_ON] = PLAN.canal.map(([lat, lon]): XZ => [(lon - O[1]) * K_LON, (lat - O[0]) * 110940]);
/** How far along the canal from the river's middle its bank ends (metres). */
const BANK_END = PLAN.width / 2 + 26;
// The camps round the city (Daniel 5:30; Perspicacia «Babilonia»: "levantado
// alrededor de los inexpugnables muros"): west of the new city, north of the
// outer wall by the river, south of it.
const CAMPS: { at: XZ; w: number; d: number }[] = [
  { at: [-1620, -150], w: 160, d: 1300 },
  { at: [250, 3350], w: 900, d: 200 },
  { at: [200, -2350], w: 1000, d: 180 },
];

// The river's depth over its bed (m): full, when the troops waded in (to
// about mid-thigh, Heródoto in Perspicacia «Ciro»).
const FULL = 2.8;
const WADE = 0.6;
const MOAT_FULL = 0.9;
const CANAL_FULL = 2.4;

/** What the story asks of the river (read by createBabylonRiver every frame). */
const riverState = { level: FULL, moat: MOAT_FULL, canal: 0 };
const setRiverState = (level: number, moat: number, canal: number) => {
  riverState.level = level;
  riverState.moat = moat;
  riverState.canal = canal;
};

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

// --- Geometry helpers --------------------------------------------------------------

/** A line resampled every `step` world units. */
export function resampleLine(line: XZ[], step: number): XZ[] {
  const out: XZ[] = [line[0]];
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1];
    const [bx, bz] = line[i];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / step));
    for (let k = 1; k <= n; k++) out.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n]);
  }
  return out;
}

export type Profile = { o: number; y: number; c: string }[];
/**
 * A strip along a line with a cross-section (offsets in metres, positive to
 * the line's left looking along it), each ring at the ground under the
 * line's middle so the water and the bed stay level across. `lift` scales a
 * column's height at its vertex (gaps in the banks).
 */
export function ribbon(line: XZ[], profile: Profile, ground: (x: number, z: number) => number, lift?: (x: number, z: number, o: number) => number) {
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const c = new THREE.Color();
  const n = line.length;
  for (let i = 0; i < n; i++) {
    const [ax, az] = line[Math.max(0, i - 1)];
    const [bx, bz] = line[Math.min(n - 1, i + 1)];
    const len = Math.hypot(bx - ax, bz - az) || 1;
    const nx = -(bz - az) / len;
    const nz = (bx - ax) / len;
    const [x, z] = line[i];
    const g = ground(x, z);
    for (const p of profile) {
      const px = x + nx * p.o * METER;
      const pz = z + nz * p.o * METER;
      const k = lift ? lift(px, pz, p.o) : 1;
      pos.push(px, g + p.y * k * METER, pz);
      c.set(p.c);
      col.push(c.r, c.g, c.b);
    }
    if (i > 0) {
      const a = (i - 1) * profile.length;
      const b = i * profile.length;
      for (let j = 0; j + 1 < profile.length; j++) idx.push(a + j, b + j, a + j + 1, a + j + 1, b + j, b + j + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/** A box (metres, in a local frame) with one colour, for merging. */
function colorBox(w: number, h: number, d: number, at: THREE.Vector3, color: string, yaw = 0) {
  const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
  g.rotateY(yaw);
  g.translate(at.x, at.y + h / 2, at.z);
  const c = new THREE.Color(color);
  const n = g.getAttribute("position").count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.deleteAttribute("uv");
  return g;
}

/**
 * A shape for the hall's inside, which no light reaches (its material is a
 * plain colour): its own colour shaded by where each face looks, brighter
 * toward the lampstand (south), so a cup reads as round.
 */
function lampLit(source: THREE.BufferGeometry, at: THREE.Vector3, color: string, shine = 0) {
  const g = source.index ? source.toNonIndexed() : source;
  g.translate(at.x, at.y, at.z);
  const c = new THREE.Color(color);
  const normal = g.getAttribute("normal");
  const col = new Float32Array(normal.count * 3);
  for (let i = 0; i < normal.count; i++) {
    const toLamp = Math.max(0, normal.getY(i) * 0.55 + normal.getZ(i) * 0.75 + normal.getX(i) * 0.2);
    // Metal: dark away from the light, a bright glint toward it.
    const k = 0.42 + 0.62 * toLamp + shine * (toLamp ** 6 * 1.6 - 0.12);
    col.set([c.r * k, c.g * k, c.b * k], i * 3);
  }
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.deleteAttribute("uv");
  return g;
}
const lathe = (points: [number, number][], sides = 12) => new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), sides);
// The vessels on the tables, by their outline (radius, height; metres): a
// footed cup, a shallow bowl, a jug. A little over life size: read from the
// door of the hall. Their shapes are an illustration.
const CUP: [number, number][] = [[0, 0], [0.085, 0], [0.075, 0.025], [0.022, 0.06], [0.022, 0.13], [0.06, 0.17], [0.095, 0.24], [0.1, 0.33], [0.088, 0.33], [0.07, 0.22], [0, 0.19]];
const BOWL: [number, number][] = [[0, 0], [0.08, 0], [0.09, 0.03], [0.2, 0.09], [0.26, 0.15], [0.24, 0.15], [0.16, 0.07], [0, 0.05]];
const JUG: [number, number][] = [[0, 0], [0.09, 0], [0.15, 0.09], [0.17, 0.2], [0.12, 0.32], [0.06, 0.38], [0.06, 0.46], [0.09, 0.5], [0.075, 0.5], [0.04, 0.44], [0, 0.42]];
const LOAF: [number, number][] = [[0, 0], [0.15, 0], [0.17, 0.03], [0.13, 0.07], [0, 0.09]];

// --- The river ---------------------------------------------------------------------

export type BabylonRiverContext = {
  scene: THREE.Scene;
  project: (lat: number, lon: number) => XZ;
  /** Ground height (world y, current relief) at a world position. */
  groundAt: (x: number, z: number) => number;
  /**
   * [reflections hook, row 48] The water's material with the water's mirror
   * (webgpu/reflections.ts mirrorWaterMaterial): the city and its walls
   * mirrored in the river. Without the mirror (phones): the stock one.
   */
  waterMaterial?: (stock: THREE.MeshStandardMaterial) => THREE.Material;
};

export function createBabylonRiver(ctx: BabylonRiverContext) {
  const group = new THREE.Group();
  // Stock materials: the renderer converts them to node materials.
  group.visible = false;
  ctx.scene.add(group);
  const plan = cityRiver(PLAN, ERA.walls, ctx.project);
  const hallAt = ctx.project(...llOf(...HALL));
  const ring = ERA.walls.map(([a, b]) => ctx.project(a, b));
  const inRing = (x: number, z: number) => {
    let c = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, zi] = ring[i];
      const [xj, zj] = ring[j];
      if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
    }
    return c;
  };
  // As drawn: by the city as planned, and bending on out of sight beyond it.
  const course = bendingCourse(RIVER_LOCAL, CANAL_AT[1]).map((p) => ctx.project(...llOf(...p)));
  const riverGates = ERA.gates.filter((g) => g.name.startsWith("Puerta del río")).map((g) => ctx.project(g.lat, g.lon));
  const camps = CAMPS.map((c) => ({ c: ctx.project(...llOf(...c.at)), hw: (c.w / 2 + 40) * METER, hd: (c.d / 2 + 40) * METER }));
  const center = ctx.project(...O);
  // Where surfaceAt looks for the river (its course, 400 m round).
  const riverBox = {
    minX: Math.min(...course.map((p) => p[0])) - (plan.half + 400 * METER),
    maxX: Math.max(...course.map((p) => p[0])) + (plan.half + 400 * METER),
    minZ: Math.min(...course.map((p) => p[1])) - (plan.half + 400 * METER),
    maxZ: Math.max(...course.map((p) => p[1])) + (plan.half + 400 * METER),
  };

  const earthMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  const stockWater = new THREE.MeshStandardMaterial({ color: "#2f5c66", roughness: 0.1, metalness: 0, transparent: true, opacity: 0.9 });
  const waterMat = ctx.waterMaterial?.(stockWater) ?? stockWater;
  const marshMat = new THREE.MeshStandardMaterial({ color: "#3b5a4a", roughness: 0.3, transparent: true, opacity: 0.85 });
  let meshes: { banks: THREE.Mesh; upstream: THREE.Mesh; water: THREE.Mesh; slope: THREE.Mesh; plug: THREE.Mesh; moatBanks: THREE.Mesh; moatWater: THREE.Mesh; canalBanks: THREE.Mesh; canalCorners: THREE.Mesh; canalWater: THREE.Mesh; marsh: THREE.Mesh; bridge: THREE.Mesh } | null = null;
  let year = NaN;
  /** The river's level the slope below the canal's mouth is laid at. */
  let slopeLevel = NaN;
  /** Its length, in the course's points (30 m each at the most). */
  const SLOPE = 18;

  /** Its shapes on the ground as it is now, a few milliseconds a step; the old ones stand till the last. */
  function* buildSteps(): Generator<unknown, void, undefined> {
    const g = ctx.groundAt;
    const half = PLAN.width / 2;
    // The quays: fired brick and bitumen in the city (Perspicacia «Babilonia»),
    // earth levees outside. Gaps in the east bank at the river gates, where
    // steps come down to the water.
    const brick = "#8c5f3e";
    const earth = "#8f7a59";
    const mud = "#4a3b2b";
    const line = resampleLine(course, 30 * METER);
    const [mx, mz] = plan.canal[0];
    const gap = (x: number, z: number, o: number) => {
      // Dug through at the canal's mouth (the `plug` below stands there until then).
      if (o > 0) return Math.abs(z - mz) > 120 * METER ? 1 : 0.02 + 0.98 * smooth(26 * METER, 37 * METER, nearestOnLine(plan.canal, x, z, 37 * METER).d);
      let k = 1;
      for (const [gx, gz] of riverGates) k = Math.min(k, 0.12 + 0.88 * smooth(9 * METER, 22 * METER, Math.hypot(gx - x, gz - z)));
      return k;
    };
    const bankProfile = (city: boolean): Profile => [
      { o: half + 26, y: 0, c: earth },
      { o: half + 8, y: 3.2, c: city ? brick : earth },
      { o: half, y: 3.4, c: city ? brick : earth },
      { o: half - 4, y: 0.2, c: mud },
      { o: 0, y: 0.15, c: mud },
      { o: -half + 4, y: 0.2, c: mud },
      { o: -half, y: 3.4, c: city ? brick : earth },
      { o: -half - 8, y: 3.2, c: city ? brick : earth },
      { o: -half - 26, y: 0, c: earth },
    ];
    // Brick where the river runs through the walls, earth beyond.
    const parts: XZ[][] = [];
    let cur: XZ[] = [];
    let curCity: boolean | null = null;
    const cityOf: boolean[] = [];
    for (const p of line) {
      const c = inRing(p[0], p[1]) || nearestOnLine(ring.concat([ring[0]]), p[0], p[1]).d < 300 * METER;
      if (curCity !== null && c !== curCity) {
        parts.push(cur);
        cityOf.push(curCity);
        cur = [cur[cur.length - 1]];
      }
      cur.push(p);
      curCity = c;
    }
    parts.push(cur);
    cityOf.push(!!curCity);
    // The earth levees run in and out as a river's do: ruled lines, they read
    // as a strip laid on the map. Straight still by the quays and at the canal's mouth.
    const loosened = (bank: THREE.BufferGeometry) => {
      const at = bank.getAttribute("position");
      const tint = bank.getAttribute("color");
      for (let i = 0; i < at.count; i++) {
        const [x, z] = [at.getX(i), at.getZ(i)];
        const k = smooth(300 * METER, 700 * METER, nearestOnLine(walls, x, z, 700 * METER).d) * smooth(150 * METER, 400 * METER, Math.hypot(x - mx, z - mz));
        at.setX(i, x + k * 9 * METER * wander(x, z, 1.7));
        at.setZ(i, z + k * 9 * METER * wander(x, z, 5.2));
        const light = 1 + k * 0.16 * wander(x, z, 8.8);
        tint.setXYZ(i, tint.getX(i) * light, tint.getY(i) * light, tint.getZ(i) * light);
      }
      bank.computeVertexNormals();
      return bank;
    };
    const walls = ring.concat([ring[0]]);
    const pieceOf: THREE.BufferGeometry[] = [];
    for (const [i, p] of parts.entries()) {
      pieceOf.push(cityOf[i] ? ribbon(p, bankProfile(true), g, gap) : loosened(ribbon(p, bankProfile(false), g, gap)));
      yield;
    }
    const banks = mergeGeometries(pieceOf);
    // Above the canal's mouth the river keeps its level; below it, it falls.
    let cut = 0;
    line.forEach(([x, z], i) => {
      if (Math.hypot(x - mx, z - mz) < Math.hypot(line[cut][0] - mx, line[cut][1] - mz)) cut = i;
    });
    const waterProfile: Profile = [{ o: half - 1, y: 0.15, c: "#ffffff" }, { o: -half + 1, y: 0.15, c: "#ffffff" }];
    const upstream = ribbon(line.slice(0, cut + 1), waterProfile, g);
    // It falls little by little below the mouth, not in a step.
    const slope = ribbon(line.slice(cut, cut + SLOPE + 1), waterProfile, g);
    slope.userData.still = Float32Array.from(slope.getAttribute("position").array);
    const water = ribbon(line.slice(cut + SLOPE), waterProfile, g);
    // The piece of the west bank the diggers take away.
    const plug = ribbon(line.slice(cut - 2, cut + 3), bankProfile(false).filter((p) => p.o >= half - 4), g);
    yield;
    // The moat: a channel with low brick rims round the walls.
    const moatLine = resampleLine(plan.moat, 30 * METER);
    const mw = PLAN.moat.width / 2;
    const moatBanks = ribbon(moatLine, [
      { o: mw + 7, y: 0, c: earth },
      { o: mw + 2, y: 1.2, c: brick },
      { o: mw, y: 1.2, c: brick },
      { o: mw - 1, y: 0.1, c: mud },
      { o: -mw + 1, y: 0.1, c: mud },
      { o: -mw, y: 1.2, c: brick },
      { o: -mw - 2, y: 1.2, c: brick },
      { o: -mw - 7, y: 0, c: earth },
    ], g);
    const moatWater = ribbon(moatLine, [{ o: mw - 0.5, y: 0.1, c: "#fff" }, { o: -mw + 0.5, y: 0.1, c: "#fff" }], g);
    yield;
    // The canal Ciro's men dug, and the marsh it filled.
    const canalLine = resampleLine(plan.canal, 30 * METER);
    const cw = PLAN.canalWidth / 2;
    const canalBanks = ribbon(canalLine.filter(([x, z]) => Math.hypot(x - mx, z - mz) > (half - 6) * METER), [
      { o: cw + 14, y: 0, c: earth },
      { o: cw + 3, y: 2.6, c: "#7d6a4c" },
      { o: cw - 2, y: 0.15, c: mud },
      { o: -cw + 2, y: 0.15, c: mud },
      { o: -cw - 3, y: 2.6, c: "#7d6a4c" },
      { o: -cw - 14, y: 0, c: earth },
    ], g);
    const along = (a: number, b: number) => {
      const [px, py] = [CANAL_ON[0] - CANAL_AT[0], CANAL_ON[1] - CANAL_AT[1]];
      const long = Math.hypot(px, py);
      return ctx.project(...llOf(CANAL_AT[0] + (px * a + py * b) / long, CANAL_AT[1] + (py * a - px * b) / long));
    };
    // Each bank stands on the ground under its own middle line.
    const corners = canalCorners(along, (x, z) => nearestOnLine(line, x, z, 200 * METER).d / METER, Math.max(g(mx, mz), g(...along(half + 15, 0))), cw, half);
    const canalWater = ribbon(canalLine, [{ o: cw - 1, y: 0.15, c: "#fff" }, { o: -cw + 1, y: 0.15, c: "#fff" }], g);
    const flat = plan.marsh.map(([x, z]) => new THREE.Vector2(x, z));
    const tris = THREE.ShapeUtils.triangulateShape(flat, []);
    const mpos: number[] = [];
    for (const [x, z] of plan.marsh) mpos.push(x, g(x, z) + 0.15 * METER, z);
    const marshGeo = new THREE.BufferGeometry();
    marshGeo.setAttribute("position", new THREE.Float32BufferAttribute(mpos, 3));
    // Wound so the faces look up.
    marshGeo.setIndex(tris.flatMap(([a, b, c]) => [a, c, b]));
    marshGeo.computeVertexNormals();
    if (marshGeo.getAttribute("normal").getY(0) < 0) marshGeo.setIndex(tris.flatMap(([a, b, c]) => [a, b, c]));
    marshGeo.computeVertexNormals();
    yield;
    // The bridge (Heródoto in ¡Despertad! 1998 «Puentes»: timber, fired
    // brick and stone blocks): piers in the river, a timber deck over them.
    const [bx, bz] = plan.bridge;
    const by = g(bx, bz);
    const pieces: THREE.BufferGeometry[] = [];
    // The deck (the townspeople walk on it: townBuild.ts), then the steps down at its ends.
    const [deck, ...steps] = plan.bridgeParts;
    const L = deck.length;
    for (let k = 0; k <= 9; k++) {
      const s = -L / 2 + 8 + ((L - 16) * k) / 9;
      pieces.push(colorBox(4.5, 3.7, 10, new THREE.Vector3(s, 0, 0), k % 2 ? "#9a8d76" : "#8c5f3e"));
    }
    pieces.push(colorBox(L, 0.7, PLAN.bridge.width, new THREE.Vector3(0, deck.top - 0.7, 0), "#6b4a2c"));
    for (const s of steps) pieces.push(colorBox(s.length, s.top + 1, PLAN.bridge.width, new THREE.Vector3(s.at, -1, 0), "#8c5f3e"));
    for (const side of [-1, 1]) pieces.push(colorBox(L, 1.1, 0.35, new THREE.Vector3(0, 4.3, (side * PLAN.bridge.width) / 2), "#5a3d24"));
    const bridgeGeo = mergeGeometries(pieces);
    bridgeGeo.computeVertexNormals();
    const bridge = new THREE.Mesh(bridgeGeo, earthMat);
    bridge.scale.setScalar(METER);
    bridge.position.set(bx, by, bz);
    // The deck runs across the flow: its local x along the normal.
    bridge.rotation.y = plan.bridgeYaw;
    if (meshes) for (const m of Object.values(meshes)) {
      group.remove(m);
      m.geometry.dispose();
    }
    slopeLevel = NaN;
    meshes = {
      banks: new THREE.Mesh(banks, earthMat),
      upstream: new THREE.Mesh(upstream, waterMat),
      water: new THREE.Mesh(water, waterMat),
      slope: new THREE.Mesh(slope, waterMat),
      plug: new THREE.Mesh(plug, earthMat),
      moatBanks: new THREE.Mesh(moatBanks, earthMat),
      moatWater: new THREE.Mesh(moatWater, waterMat),
      canalBanks: new THREE.Mesh(canalBanks, earthMat),
      canalCorners: new THREE.Mesh(corners, earthMat),
      canalWater: new THREE.Mesh(canalWater, waterMat),
      marsh: new THREE.Mesh(marshGeo, marshMat),
      bridge,
    };
    for (const m of Object.values(meshes)) group.add(m);
  }
  const build = () => {
    for (const steps = buildSteps(); !steps.next().done; );
  };

  const inEra = () => year >= ERA.from && year < ERA.until;
  const inMarsh = (x: number, z: number) => {
    const m = plan.marsh;
    let inside = false;
    for (let i = 0, j = m.length - 1; i < m.length; j = i++) {
      const [xi, zi] = m[i];
      const [xj, zj] = m[j];
      if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
    }
    return inside;
  };

  return {
    group,
    setYear(y: number) {
      year = y;
    },
    /**
     * Shows it near the city, at the levels the story asks for. `shown` tells
     * the age of the Babilonia standing on screen, if there is one: after a
     * change of year the towns of the year before stay until the new ones
     * are built, and the river came at once, through that town's houses.
     */
    update(target: THREE.Vector3, distance: number, shown: () => string | null) {
      // Babilonia stood on the river from the start (Génesis 10:10); the
      // drawn channel goes with the researched city.
      const near = distance < 2 && Math.hypot(target.x - center[0], target.z - center[1]) < 4;
      const era = near ? shown() : null;
      const on = near && (era ? era === ERA.id : inEra());
      // Its city is on the way: there already, drawing nothing, so that its
      // buffers and pipelines are made by the time the city is shown (it came
      // ~0.4 s after the houses).
      const ahead = near && !on && inEra();
      group.visible = on || ahead;
      if (!group.visible) return;
      if (!meshes) build();
      const m = meshes!;
      for (const mesh of Object.values(m)) mesh.count = on ? 1 : 0;
      if (!on) return;
      m.water.position.y = riverState.level * METER;
      m.upstream.position.y = FULL * METER;
      m.moatWater.position.y = riverState.moat * METER;
      m.moatWater.visible = riverState.moat > 0.12;
      const canal = riverState.canal;
      m.canalBanks.visible = canal > 0.01;
      m.canalWater.visible = m.marsh.visible = canal > 0.06;
      // Taken away as the water comes through.
      m.plug.position.y = -3.5 * smooth(0.03, 0.9, canal) * METER - 0.02 * METER;
      m.plug.visible = canal < 0.9;
      if (slopeLevel !== riverState.level) {
        slopeLevel = riverState.level;
        const at = m.slope.geometry.getAttribute("position");
        const still = m.slope.geometry.userData.still as Float32Array;
        for (let i = 0; i < at.count; i++) at.setY(i, still[i * 3 + 1] + lerp(FULL, slopeLevel, smooth(0, SLOPE, i >> 1)) * METER);
        at.needsUpdate = true;
      }
      m.canalWater.position.y = canal * METER;
      m.marsh.position.y = canal * 0.3 * METER;
      (m.marsh.material as THREE.MeshStandardMaterial).opacity = 0.85 * clamp01(canal / 0.8);
    },
    /**
     * [reflections hook, row 48] The river's surface (world y) near a world
     * x/z: within 400 m of its course while it is drawn, else null. Level
     * across (ribbon): the ground under its course there, the water's
     * height over it.
     */
    surfaceAt(x: number, z: number): number | null {
      if (!group.visible || !meshes) return null;
      if (x < riverBox.minX || x > riverBox.maxX || z < riverBox.minZ || z > riverBox.maxZ) return null;
      const n = nearestOnLine(course, x, z, plan.half + 400 * METER);
      if (n.d === Infinity) return null;
      return ctx.groundAt(n.x, n.z) + (0.15 + riverState.level) * METER;
    },
    /** The ground changed (relief): laid on it again, if it has been built. */
    *regroundSteps(): Generator<unknown, void, undefined> {
      if (meshes) yield* buildSteps();
    },
    /** On the feast hall's floor (or within 4 m of its walls): no shrubs, stones or grass, which came up through it. */
    inHall(x: number, z: number) {
      return inEra() && Math.abs(x - hallAt[0]) < (HALL_HALF[0] + 4) * METER && Math.abs(z - hallAt[1]) < (HALL_HALF[1] + 4) * METER;
    },
    /** No shrubs, grass or stones where the canal is dug, in what it floods, nor among the tents that are filmed: they stood in the water. */
    atWorks(x: number, z: number) {
      if (!inEra() || Math.abs(x - center[0]) > 1.2 || Math.abs(z - center[1]) > 1.2) return false;
      if (nearestOnLine(plan.canal, x, z, (PLAN.canalWidth / 2 + 24) * METER).d < Infinity || inMarsh(x, z)) return true;
      const [cx, cz] = camps[0].c;
      return Math.hypot(x - cx, z - cz) < 60 * METER;
    },
    /** No fields here: the river with its banks, the moat, the canal and marsh, the camps. */
    keepOut(x: number, z: number) {
      if (!inEra() || x < Math.min(riverBox.minX, center[0] - 1.2) || x > Math.max(riverBox.maxX, center[0] + 1.2) || z < riverBox.minZ || z > riverBox.maxZ) return false;
      if (nearestOnLine(course, x, z, plan.half + 30 * METER).d < Infinity) return true;
      if (Math.abs(x - center[0]) > 1.2 || Math.abs(z - center[1]) > 1.2) return false;
      if (plan.inRiver(x, z, 30) || plan.inMoat(x, z)) return true;
      if (nearestOnLine(plan.canal, x, z, (PLAN.canalWidth / 2 + 20) * METER).d < Infinity) return true;
      for (const c of camps) if (Math.abs(x - c.c[0]) < c.hw && Math.abs(z - c.c[1]) < c.hd) return true;
      return inMarsh(x, z);
    },
    dispose() {
      if (meshes) for (const m of Object.values(meshes)) m.geometry.dispose();
      for (const m of [earthMat, waterMat, stockWater, marshMat]) m.dispose();
      ctx.scene.remove(group);
    },
  };
}
export type BabylonRiver = ReturnType<typeof createBabylonRiver>;

// --- The story ---------------------------------------------------------------------

export type BabylonContext = {
  scene: THREE.Scene;
  camera: THREE.Camera;
  project: (lat: number, lon: number) => XZ;
  groundAt: (x: number, z: number) => number;
  /** The same on the palace's court and the Vía Procesional, paved over the ground (towns.ts surfaceAt). */
  floorAt?: (x: number, z: number) => number;
  sound: (name: StorySound, volume?: number) => void;
  emit: (kind: VfxKind, at: THREE.Vector3, count: number, spread?: number, scale?: number) => void;
  note?: (text: string | null) => void;
};

// The hours of the night, by stage (from, to); the moon on 16 Tisri, a day
// or so past full (the Babylonian month began with the new crescent).
const HOURS: Record<BabylonStage, [number, number]> = {
  secure: [15.2, 16.2],
  siege: [16.3, 18.3],
  feast: [21, 21.8],
  writing: [21.8, 22.8],
  wade: [23.2, 24.6],
  taken: [24.7, 26],
  dawn: [5.3, 6.6],
};
const MOON_AGE = 15.6;

// The water by stage: [river depth, moat, canal] at the start and end.
const LEVELS: Record<BabylonStage, [[number, number, number], [number, number, number]]> = {
  secure: [[FULL, MOAT_FULL, 0], [FULL, MOAT_FULL, 0]],
  siege: [[FULL, MOAT_FULL, 0.02], [1.3, 0.3, CANAL_FULL]],
  feast: [[1.3, 0.3, CANAL_FULL], [1.0, 0.2, CANAL_FULL]],
  writing: [[1.0, 0.2, CANAL_FULL], [0.8, 0.15, CANAL_FULL]],
  wade: [[0.8, 0.15, CANAL_FULL], [WADE, 0.1, CANAL_FULL]],
  taken: [[WADE, 0.1, CANAL_FULL], [WADE, 0.1, CANAL_FULL]],
  dawn: [[WADE, 0.1, CANAL_FULL], [WADE, 0.1, CANAL_FULL]],
};
// How the water falls within a stage (seconds).
const FALL: Record<BabylonStage, [number, number]> = { secure: [0, 1], siege: [9, 19], feast: [0, 16], writing: [0, 24], wade: [0, 6], taken: [0, 1], dawn: [0, 1] };

// The letters on the wall (Daniel 5:25), in the square script the Aramaic
// of Daniel is written in, unpointed: מנא מנא תקל ופרסין. And as the TNM
// gives them.
const ARAMAIC = "מנא מנא תקל ופרסין";
const WORDS = ["MENÉ,", "MENÉ,", "TEQUEL", "y PARSÍN"];

// When things happen in the feast and the reading (seconds of the step).
const FEAST = { vessels: 3, write: 9.5, written: 14.5 };
const READ = { wise: 0, daniel: 7, read: 11, words: [12, 13.6, 15.2, 16.8], meaning: 19 };
const WADE_T = { start: 0.5, gate: 14, end: 19.5 };

/** A right hand writing, in metres: the index finger out, the others curled round what it would write with. */
function writingHand() {
  const parts: THREE.BufferGeometry[] = [];
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const bone = (from: [number, number, number], to: [number, number, number], r0: number, r1: number) => {
    a.set(...from);
    b.set(...to).sub(a);
    const long = b.length();
    const g = new THREE.CapsuleGeometry(1, 1, 6, 14);
    const p = g.getAttribute("position");
    for (let i = 0; i < p.count; i++) {
      // The capsule's halves to each end, each of its own thickness.
      const top = p.getY(i) > 0;
      const r = top ? r1 : r0;
      p.setXYZ(i, p.getX(i) * r, top ? long + (p.getY(i) - 0.5) * r : (p.getY(i) + 0.5) * r, p.getZ(i) * r);
    }
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, b.normalize())).translate(a.x, a.y, a.z);
    parts.push(g);
  };
  const finger = (joints: [number, number, number][], r: number) => joints.slice(1).forEach((j, i) => bone(joints[i], j, r * (1 - i * 0.1), r * (0.9 - i * 0.1)));
  finger([[0.016, -0.094, 0.032], [0.012, -0.05, 0.03], [0.006, -0.02, 0.014], [0, 0, 0]], 0.0092);
  finger([[0.036, -0.092, 0.034], [0.034, -0.05, 0.026], [0.024, -0.034, 0.004], [0.014, -0.028, -0.006]], 0.0094);
  finger([[0.055, -0.098, 0.031], [0.054, -0.06, 0.022], [0.046, -0.056, -0.004], [0.042, -0.072, -0.012]], 0.0088);
  finger([[0.072, -0.108, 0.026], [0.073, -0.076, 0.017], [0.066, -0.076, -0.004], [0.062, -0.09, -0.01]], 0.0076);
  finger([[0.012, -0.156, 0.012], [-0.014, -0.118, 0.006], [-0.014, -0.082, 0], [-0.003, -0.054, -0.004]], 0.0108);
  // The palm, its back broad and a little arched; then the wrist and arm.
  for (const [x0, x1] of [[0.018, 0.022], [0.034, 0.033], [0.05, 0.044], [0.066, 0.055]]) bone([x1, -0.178, 0.016], [x0, -0.098, 0.03 - Math.abs(x0 - 0.04) * 0.12], 0.0165, 0.0125);
  bone([0.046, -0.36, 0.03], [0.038, -0.178, 0.016], 0.033, 0.0235);
  const g = mergeGeometries(parts.map((q) => q.toNonIndexed()))!;
  const p = g.getAttribute("position");
  const n = g.getAttribute("normal");
  const colours = new Float32Array(p.count * 4);
  const skin = new THREE.Color("#d79a6a");
  for (let i = 0; i < p.count; i++) {
    // Lit by the lamps behind the one who looks and by the letters it leaves.
    const k = 0.34 + 0.62 * Math.max(0, n.getX(i) * -0.25 + n.getY(i) * 0.5 + n.getZ(i) * 0.75);
    colours.set([skin.r * k, skin.g * k, skin.b * k, clamp01((p.getY(i) + 0.33) / 0.12)], i * 4);
  }
  g.setAttribute("color", new THREE.BufferAttribute(colours, 4));
  g.deleteAttribute("uv");
  return g;
}

export function createBabylon(ctx: BabylonContext) {
  const group = new THREE.Group();
  group.visible = false;
  ctx.scene.add(group);
  const out = new THREE.Vector3();
  const world = (x: number, y: number): XZ => ctx.project(...llOf(x, y));
  const ground = (x: number, z: number) => out.set(x, ctx.groundAt(x, z), z);

  // --- The hall of the feast, at real size, round the throne room's court.
  // 52 × 17 m inside (the excavated throne room was about that), 13 m high,
  // lit from within: its inside drawn in the lamps' light (not lit by the
  // night), its people dark against it.
  const [hx, hz] = world(...HALL);
  const hall = new THREE.Group();
  hall.scale.setScalar(METER);
  group.add(hall);
  const [HW, HD] = HALL_HALF;
  const HH = 13;
  const outerMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  const innerMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  const shell: THREE.BufferGeometry[] = [];
  const inner: THREE.BufferGeometry[] = [];
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  // The walls, roof and their outside (mud brick, a band of windows high up).
  shell.push(colorBox(2 * HW + 2.4, HH, 1.2, v(0, 0, -HD - 0.6), "#a47a52"));
  shell.push(colorBox(2 * HW + 2.4, HH, 1.2, v(0, 0, HD + 0.6), "#a47a52"));
  shell.push(colorBox(1.2, HH, 2 * HD, v(-HW - 0.6, 0, 0), "#a47a52"));
  // The east wall, with its door.
  shell.push(colorBox(1.2, HH, HD - 2.5, v(HW + 0.6, 0, -HD / 2 - 1.25), "#a47a52"));
  shell.push(colorBox(1.2, HH, HD - 2.5, v(HW + 0.6, 0, HD / 2 + 1.25), "#a47a52"));
  shell.push(colorBox(1.2, HH - 6, 5, v(HW + 0.6, 6, 0), "#a47a52"));
  shell.push(colorBox(2 * HW + 2.4, 0.8, 2 * HD + 2.4, v(0, HH, 0), "#6e5236"));
  // Inside: the plaster, warm in the lamps' light, brighter on the wall by
  // the lampstand's light; the floor; the tables; the vessels.
  inner.push(colorBox(2 * HW, 0.3, 2 * HD, v(0, 0, 0), "#8a6a48"));
  inner.push(colorBox(2 * HW, HH - 0.3, 0.05, v(0, 0.3, -HD + 0.03), "#e8d3a4"));
  inner.push(colorBox(2 * HW, HH - 0.3, 0.05, v(0, 0.3, HD - 0.03), "#bfa47a"));
  inner.push(colorBox(0.05, HH - 0.3, 2 * HD, v(-HW + 0.03, 0.3, 0), "#c8ad80"));
  inner.push(colorBox(0.05, HH - 0.3, 2 * HD, v(HW - 0.03, 0.3, 0), "#c8ad80"));
  inner.push(colorBox(2 * HW, 0.05, 2 * HD, v(0, HH - 0.1, 0), "#5a4330"));
  // A dado of blue glazed brick round the foot of the walls with a course of
  // yellow over it, as the palace's own walls had them (excavated by
  // Koldewey; how this hall was decorated is an illustration).
  for (const [w, d, x, z] of [[2 * HW, 0.08, 0, -HD + 0.05], [2 * HW, 0.08, 0, HD - 0.05], [0.08, 2 * HD, -HW + 0.05, 0]] as const) {
    const dim = z < 0 ? 1 : 0.8;
    const c = (hex: string) => `#${new THREE.Color(hex).multiplyScalar(dim).getHexString()}`;
    inner.push(colorBox(w, 1.5, d, v(x, 0.3, z), c("#2f5f86")));
    inner.push(colorBox(w + 0.01, 0.16, d + 0.03, v(x, 1.8, z), c("#d9a63a")));
    inner.push(colorBox(w + 0.01, 0.1, d + 0.03, v(x, 0.95, z), c("#e8e0c8")));
    inner.push(colorBox(w, 0.5, d, v(x, HH - 1.3, z), c("#2f5f86")));
    inner.push(colorBox(w + 0.01, 0.12, d + 0.03, v(x, HH - 1.42, z), c("#d9a63a")));
  }
  // What stands in it, seen only from inside: 600 pieces, most of the time
  // the hall took to make (56 ms), so a table a step (story.ts `hall`), after
  // the journey has opened with a step that shows the city from outside.
  let laid: THREE.Mesh[] = [];
  function* furnishSteps(): Generator<unknown, void, undefined> {
    const inner: THREE.BufferGeometry[] = [];
    // Each table in the hall as soon as it is made (a page opened straight
    // into the feast plays while they are), then all of them one mesh.
    const lay = () => {
      const m = new THREE.Mesh(mergeGeometries(inner), innerMat);
      inner.length = 0;
      laid.push(m);
      hall.add(m);
    };
    /** A long table: its board on trestles, a cloth over it hanging at the sides with a coloured hem. */
    const table = (x: number, z: number, w: number, d: number, floor: number, linen: string, hem: string) => {
      const box = (bw: number, bh: number, bd: number, at: THREE.Vector3, c: string) => inner.push(lampLit(new THREE.BoxGeometry(bw, bh, bd), at, c));
      const long = w >= d;
      box(w, 0.07, d, v(x, floor + 0.83, z), "#5d3f25");
      for (const e of [-0.42, -0.14, 0.14, 0.42])
        for (const s of [-0.36, 0.36]) box(0.12, 0.8, 0.12, long ? v(x + w * e, floor + 0.4, z + d * s) : v(x + w * s, floor + 0.4, z + d * e), "#3f2a18");
      box(w - 0.1, 0.03, d + 0.06, v(x, floor + 0.88, z), linen);
      for (const s of [-1, 1]) {
        // The cloth's fall in folds: narrow strips, each a little in or out.
        const n = Math.round((long ? w : d) / 0.25);
        for (let k = 0; k < n; k++) {
          const along = ((k + 0.5) / n - 0.5) * ((long ? w : d) - 0.1);
          const out = (long ? d : w) / 2 + 0.035 + (k % 2 ? 0.025 : 0);
          const strip = (h: number, y: number, c: string) => (long ? box((w - 0.1) / n, h, 0.03, v(x + along, y, z + s * out), c) : box(0.03, h, (d - 0.1) / n, v(x + s * out, y, z + along), c));
          strip(0.3, floor + 0.74, linen);
          strip(0.07, floor + 0.56, hem);
        }
      }
    };
    /** One of the things on a table: cups mostly, then bowls, loaves, a jug. */
    const vessel = (k: number, x: number, y: number, z: number, size = 1) => {
      const kind = k % 8;
      const metal = k % 3 ? "#e0b23c" : "#cfd2d0";
      const put = (outline: [number, number][], c: string, shine: number) => inner.push(lampLit(lathe(outline).scale(size, size, size), v(x, y, z), c, shine));
      if (kind === 7) put(JUG, metal, 1);
      else if (kind === 6 || kind === 3) {
        put(BOWL, metal, 0.9);
        // Fruit in it.
        for (let f = 0; f < 5; f++) inner.push(lampLit(new THREE.SphereGeometry(0.055 * size, 7, 5), v(x + Math.cos(f * 1.26) * 0.09 * size * (f ? 1 : 0), y + (0.12 + (f ? 0 : 0.05)) * size, z + Math.sin(f * 1.26) * 0.09 * size * (f ? 1 : 0)), f % 2 ? "#7a2a3a" : "#a8742c"));
      } else if (kind === 5) put(LOAF, "#b9824a", 0);
      else put(CUP, metal, 1);
    };
    for (const z of [-3.6, 3.6])
      for (let i = 0; i < 4; i++) {
        const x = -17 + i * 11.5;
        table(x, z, 8, 1.4, 0.3, "#d9c7a2", "#8f3f34");
        // The gold and silver vessels from the temple (Daniel 5:2, 3), among
        // bowls of food, loaves and jugs of wine.
        for (let k = 0; k < 13; k++) {
          const px = x - 3.7 + k * 0.61;
          const jitter = Math.sin(k * 7.3 + i * 3.1 + z);
          for (const side of [-1, 1]) vessel(k + i + (side > 0 ? 2 : 0), px + jitter * 0.12, 1.2, z + side * (0.42 + jitter * 0.08));
          if (k % 3 === 1) vessel(k % 2 ? 7 : 6, px, 1.2, z);
        }
        lay();
        yield;
      }
    // The king's table across the west end, on a dais.
    inner.push(colorBox(7.6, 0.6, 9, v(-HW + 3.8, 0.3, 0), "#7a5a3a"));
    table(-HW + 6.2, 0, 1.6, 6, 0.9, "#c9b083", "#5b2a55");
    for (let k = 0; k < 9; k++) vessel(k, -HW + 6.2 + (k % 2 ? 0.35 : -0.3), 1.8, -2.6 + k * 0.65, 1.15);
    // The lampstand by the south wall, opposite the writing (Daniel 5:5).
    inner.push(lampLit(lathe([[0, 0], [0.5, 0], [0.5, 0.06], [0.18, 0.16], [0.07, 0.4], [0.07, 1.2], [0.13, 1.28], [0.07, 1.36], [0.07, 2.2], [0.16, 2.36], [0, 2.4]], 14), v(2, 0.3, HD - 1.5), "#d9ac3e", 0.8));
    inner.push(colorBox(1.4, 0.12, 0.3, v(2, 2.6, HD - 1.5), "#c9a548"));
    lay();
    yield;
    const all = new THREE.Mesh(mergeGeometries(laid.map((m) => m.geometry)), innerMat);
    hall.remove(...laid);
    // Merged: let go of (7.6 MB).
    for (const m of laid) m.geometry.dispose();
    laid = [all];
    hall.add(all);
  }
  /** What stands in it for Darío (made when its step is shown): a dais with the throne, lampstands, a carpet up the middle. Ours. */
  let throne: THREE.Mesh | null = null;
  const throneMade = () => {
    if (throne) return throne;
    const list: THREE.BufferGeometry[] = [];
    const x = -HW + 2.6;
    const gold = "#d9ac3e";
    list.push(colorBox(6.4, 0.3, 9, v(-HW + 3.2, 0.3, 0), "#7a5a3a"), colorBox(5.2, 0.3, 7.4, v(-HW + 2.6, 0.6, 0), "#8c6a45"));
    list.push(colorBox(17, 0.03, 2.3, v(-HW + 14.9, 0.3, 0), "#7c2f2b"));
    for (const s of [-1, 1]) list.push(colorBox(17, 0.035, 0.16, v(-HW + 14.9, 0.3, s * 0.98), gold));
    // The seat: its board at the height the clip sits at, a high back, arms, a footstool.
    const part = (w: number, h: number, d: number, at: THREE.Vector3, c: string, shine = 0) => list.push(lampLit(new THREE.BoxGeometry(w, h, d), at, c, shine));
    part(0.8, 0.12, 0.96, v(x - 0.12, 1.33, 0), "#7c2f2b");
    part(0.84, 0.36, 1, v(x - 0.12, 1.1, 0), "#6b4526");
    part(0.12, 1.75, 1, v(x - 0.56, 1.8, 0), "#6b4526");
    part(0.05, 1.35, 0.72, v(x - 0.49, 1.95, 0), "#2f5f86");
    for (const s of [-1, 1]) {
      part(0.7, 0.07, 0.1, v(x - 0.18, 1.66, s * 0.5), gold, 0.6);
      part(0.08, 0.34, 0.08, v(x + 0.14, 1.48, s * 0.5), gold, 0.6);
      part(0.14, 0.14, 0.14, v(x - 0.56, 2.72, s * 0.45), gold, 0.8);
      list.push(lampLit(lathe([[0, 0], [0.42, 0], [0.42, 0.06], [0.15, 0.16], [0.06, 0.4], [0.06, 1.5], [0.18, 1.62], [0.24, 1.72], [0, 1.74]], 14), v(-HW + 5.6, 0.3, s * 3.6), gold, 0.8));
      list.push(new THREE.SphereGeometry(0.13, 8, 8).scale(1, 1.7, 1).translate(-HW + 5.6, 2.2, s * 3.6));
      const flame = list[list.length - 1].toNonIndexed();
      flame.deleteAttribute("uv");
      flame.setAttribute("color", new THREE.Float32BufferAttribute(Array.from({ length: flame.getAttribute("position").count }, () => [1, 0.78, 0.36]).flat(), 3));
      list[list.length - 1] = flame;
    }
    throne = new THREE.Mesh(mergeGeometries(list.map((g) => (g.index ? g.toNonIndexed() : g))), innerMat);
    hall.add(throne);
    return throne;
  };
  let furnishing: Generator<unknown, void, undefined> | null = furnishSteps();
  /** One step of it; true when it is all there. */
  const furnish = () => {
    if (furnishing?.next().done) furnishing = null;
    return !furnishing;
  };
  const shellMesh = new THREE.Mesh(mergeGeometries(shell), outerMat);
  shellMesh.geometry.computeVertexNormals();
  const innerMesh = new THREE.Mesh(mergeGeometries(inner), innerMat);
  hall.add(shellMesh, innerMesh);
  // Merged: let go of, or the functions made in this scope would hold them as long as the map.
  shell.length = inner.length = 0;
  // The windows high in the walls, lit from inside.
  const windowMat = new THREE.MeshBasicMaterial({ color: "#ffc670", transparent: true, opacity: 1 });
  // Lit from within: they glow (WebGPU's post-processing, webgpu/post.ts).
  windowMat.userData.glow = 0.8;
  const windows = new THREE.Mesh(
    mergeGeometries([-HD - 1.25, HD + 1.25].flatMap((z) => Array.from({ length: 8 }, (_, i) => new THREE.BoxGeometry(1.2, 1.6, 0.1).translate(-21 + i * 6, HH - 2.4, z)))),
    windowMat
  );
  hall.add(windows);
  // The lamps' flames.
  const flameMat = new THREE.MeshBasicMaterial({ color: "#ffd27a", transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
  const flames = new THREE.Mesh(mergeGeometries([-0.6, 0, 0.6].map((dx) => new THREE.SphereGeometry(0.16, 8, 6).translate(2 + dx, 2.95, HD - 1.5))), flameMat);
  hall.add(flames);

  // The writing on the plaster: a canvas drawn as it appears.
  const letters = createWriting(16, 5, 2048, (map) => {
    const m = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false });
    // It glows over the dimmed room (webgpu/post.ts).
    m.userData.glow = 0.55;
    // Only where there are letters: its empty part glowed too, a bright box on the wall.
    m.alphaTest = 0.02;
    return m;
  });
  // The hand that writes them (Daniel 5:5): its fingertip at the origin, the
  // fingers up and into the wall, its back to the hall, fading out at the wrist.
  const handMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, toneMapped: false });
  handMat.userData.glow = 0.05;
  const hand = new THREE.Mesh(writingHand(), handMat);
  hand.scale.setScalar(8);
  // Over the letters it has just made.
  hand.renderOrder = 2;
  hand.rotation.set(-0.5, 0.15, 0.55, "ZYX");
  hall.add(hand);
  /** How far along the canvas (its pixels, from the right) the words reach. */
  let wordsWide = 1700;
  const writing = letters.mesh;
  // At the reading shot's angle the plaster hid the entire inscription at
  // 10 cm. Keep it in front of the plaster and behind the fingertip (25 cm).
  writing.position.set(0, 7.2, -HD + 0.2);
  hall.add(writing);
  const drawLetters = (shown: number, words: number, glow: number) =>
    letters.paint(`${Math.round(shown * 60)}|${words}|${Math.round(glow * 20)}`, (c, width) => {
      if (shown > 0) {
        // Written from right to left, as the script runs.
        c.save();
        const w = width * shown;
        c.beginPath();
        c.rect(width - w - 20, 0, w + 20, 380);
        c.clip();
        c.font = "bold 230px 'Times New Roman', 'Arial Hebrew', 'Noto Serif Hebrew', serif";
        c.direction = "rtl";
        c.textAlign = "right";
        c.textBaseline = "middle";
        c.shadowColor = "rgba(255, 196, 92, 1)";
        c.shadowBlur = 20 + 40 * glow;
        c.fillStyle = "#fff4cf";
        c.fillText(ARAMAIC, width - 70, 190);
        wordsWide = c.measureText(ARAMAIC).width + 70;
        c.restore();
      }
      if (words > 0) {
        c.font = "600 92px Georgia, 'Times New Roman', serif";
        c.direction = "ltr";
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.shadowColor = "rgba(255, 210, 120, 0.9)";
        c.shadowBlur = 18;
        c.fillStyle = "#ffe6a6";
        c.fillText(WORDS.slice(0, words).join(" "), width / 2, 520);
      }
    });

  // The gate on the quay, open (Isaías 45:1; the map's own gates are shut): a
  // dark way in between its towers, its two leaves swung back against them.
  const gate = (() => {
    const list = [colorBox(0.3, 6.9, 5.9, v(0, 0, 0), "#07080c")];
    const wood = "#4a3220";
    const bronze = "#9a7436";
    for (const s of [-1, 1]) {
      list.push(colorBox(1.5, 7.3, 0.7, v(0.6, 0, s * 3.2), "#8c5f3e"));
      // The leaf, turned three quarters of the way back.
      const yaw = s * 0.42;
      const at = (along: number, out: number, y: number) => v(1.3 + along * Math.cos(yaw) + out * Math.sin(yaw) * s, y, s * (2.95 + along * Math.sin(yaw * s)));
      list.push(colorBox(2.8, 6.5, 0.22, at(1.4, 0, 0.1), wood, -yaw));
      for (const y of [0.7, 2.2, 3.7, 5.2, 6.1]) list.push(colorBox(2.84, 0.26, 0.3, at(1.4, 0, y), bronze, -yaw));
    }
    list.push(colorBox(1.5, 0.9, 7.1, v(0.6, 6.7, 0), "#8c5f3e"), colorBox(1.56, 0.22, 7.1, v(0.6, 6.5, 0), "#2f5f86"));
    const mesh = new THREE.Mesh(mergeGeometries(list), outerMat);
    mesh.scale.setScalar(METER);
    mesh.visible = false;
    group.add(mesh);
    return mesh;
  })();

  // --- The people: fixed lists per stage, moved in place.
  const make = (model: string): ModelInstance => ({ model, position: new THREE.Vector3(), yaw: 0, scale: 1, dynamic: true });
  const NOBLES = ["babylonian", "babylonian", "merchant", "israelite-woman", "babylonian", "babylonian", "israelite-woman", "merchant"];
  // Hall frame (metres) to world.
  const hallAt = (lx: number, lz: number, y = 0.3) => {
    const x = hx + lx * METER;
    const z = hz + lz * METER;
    return out.set(x, ctx.groundAt(hx, hz) + y * METER, z);
  };
  const guests: ModelInstance[] = [];
  const guestSpots: { x: number; z: number; yaw: number }[] = [];
  for (const z of [-3.6, 3.6])
    for (let i = 0; i < 4; i++)
      for (let k = 0; k < 4; k++) {
        const x = -20 + i * 11.5 + k * 2;
        const side = k % 2 ? 1 : -1;
        guestSpots.push({ x, z: z + side * 1.4, yaw: side > 0 ? Math.PI : 0 });
        guests.push(make(NOBLES[(i * 4 + k + (z > 0 ? 3 : 0)) % NOBLES.length]));
      }
  // Belsasar, told from his guests by his crown and his tag.
  const king = make("belsasar");
  const wise = Array.from({ length: 5 }, () => make("israelite-elder"));
  // Old by then, in a high official's robes (Daniel 2:48; 5:13).
  const daniel = make("daniel");
  const army = Array.from({ length: 96 }, () => make("soldier-persia"));
  const guards = Array.from({ length: 8 }, () => make("soldier-babylon"));
  // Those who come into the hall, two by two (Jeremías 51:31: the city taken from end to end).
  const stormers = Array.from({ length: 14 }, () => make("soldier-persia"));
  // Who receives the kingdom, and who stand round him (Daniel 5:31; 6:1, 2).
  const dario = make("dario-1");
  const nobles = Array.from({ length: 9 }, () => make("persian"));
  const officials = Array.from({ length: 10 }, () => make("babylonian"));
  // Ciro with his officers, in the camp west of the city.
  const ciro = make("ciro");
  const officers = [...Array.from({ length: 4 }, () => make("persian")), ...Array.from({ length: 4 }, () => make("soldier-persia"))];
  const tents: ModelInstance[] = [];
  const campMen: ModelInstance[] = [];
  const fires: XZ[] = [];
  for (const [ci, c] of CAMPS.entries()) {
    const long = c.d > c.w;
    const n = 22;
    for (let i = 0; i < n; i++) {
      const even = (i + 0.5) / n - 0.5;
      // The first is filmed from close by: its tents stand near one another in its middle,
      // a little away from where Ciro is.
      const f = ci ? even : even * (0.24 + 3.04 * even * even) + Math.sign(even) * 0.006;
      const across = ((i % 3) - 1) * (ci ? 0.3 : 0.1);
      const lx = c.at[0] + (long ? across * c.w : f * c.w);
      const ly = c.at[1] + (long ? f * c.d : across * c.d);
      // Moving copies, though they stay where they are: they are stood on the
      // ground every frame (`settle`), and a still copy moved in place is not
      // sent again. They floated or sank while the relief changed.
      const t = make("tent");
      const [x, z] = world(lx, ly);
      t.position.set(x, 0, z);
      t.yaw = long ? Math.PI / 2 : 0;
      tents.push(t);
      if (i % 3 === 1) fires.push(world(lx + 12, ly + 6));
      for (let k = 0; k < 2; k++) {
        const m = make("soldier-persia");
        const [mx, mz] = ci ? world(lx + 8 + k * 2, ly + (ci + k) * 1.5) : world(lx - 6.5 - k * 1.7, ly + (k ? 1.2 : -1.5));
        m.position.set(mx, 0, mz);
        m.yaw = ((i * 37 + k * 91) % 628) / 100;
        campMen.push(m);
      }
    }
  }
  // Those who dig the canal, with their tents (cyrusCanal.ts).
  const works = createCanalWorks({ world, ground: ctx.groundAt, mouth: CANAL_AT, next: CANAL_ON, half: PLAN.canalWidth / 2, from: BANK_END });
  works.mesh.visible = false;
  group.add(works.mesh);
  const settle = (list: ModelInstance[]) => list.forEach((m) => (m.position.y = ctx.groundAt(m.position.x, m.position.z)));

  // The way of the troops: down the riverbed from north of the wall, then
  // up through the gate on the quay by the palace, into its court, south of the hall.
  const COURT_END: XZ = [HALL[0] + 34, 626];
  const wayLocal: XZ[] = [];
  for (let y = 1500; y >= 660; y -= 40) wayLocal.push([riverX(y), y]);
  wayLocal.push([riverX(620) + 20, 620], PALACE_GATE, [PALACE_GATE[0] + 40, 622], [HALL[0] + 20, 624], COURT_END);
  const way = wayLocal.map(([x, y]) => world(x, y));
  const wayLen: number[] = [0];
  for (let i = 1; i < way.length; i++) wayLen.push(wayLen[i - 1] + Math.hypot(way[i][0] - way[i - 1][0], way[i][1] - way[i - 1][1]));
  const total = wayLen[wayLen.length - 1];
  const gateAlong = wayLen[wayLocal.findIndex((p) => p === PALACE_GATE)];
  const along = (d: number) => {
    if (d < 0) {
      const [ax, az] = way[0];
      const [bx, bz] = way[1];
      const len = Math.hypot(bx - ax, bz - az) || 1;
      return { x: ax + ((bx - ax) / len) * d, z: az + ((bz - az) / len) * d, yaw: Math.atan2(bx - ax, bz - az) };
    }
    const dd = Math.min(total, d);
    let i = 1;
    while (i < way.length - 1 && wayLen[i] < dd) i++;
    const f = (dd - wayLen[i - 1]) / (wayLen[i] - wayLen[i - 1] || 1);
    const [ax, az] = way[i - 1];
    const [bx, bz] = way[i];
    return { x: ax + (bx - ax) * f, z: az + (bz - az) * f, yaw: Math.atan2(bx - ax, bz - az) };
  };
  // In the bed, its ground; on the quay and in the court, the ground there.
  const riverPlan = cityRiver(PLAN, ERA.walls, ctx.project);
  const standOn = (x: number, z: number) => (riverPlan.inRiver(x, z) ? ctx.groundAt(x, z) + 0.15 * METER : Math.max(ctx.groundAt(x, z), ctx.floorAt?.(x, z) ?? -Infinity));
  // The head of the column at t (world units along the way).
  const headAt = (stage: BabylonStage, t: number) =>
    stage === "wade" ? smooth(WADE_T.start, WADE_T.end, t) * (gateAlong + 30 * METER) : stage === "taken" ? Math.min(total, gateAlong + (t < INSIDE ? 16 + 2.6 * t : 200) * METER) : 0;
  /** When the picture leaves the quay for the hall: then the column is at the palace (seconds). */
  const INSIDE = 7.2;
  /** When, in the hall, it turns from those who come in to the king before them. */
  const KING_SEEN = 9.9;
  const placeArmy = (stage: BabylonStage, t: number) => {
    const head = headAt(stage, t);
    const gap = 2.2 * METER;
    army.forEach((m, i) => {
      const row = Math.floor(i / 4);
      const col = (i % 4) - 1.5;
      const d = head - row * gap;
      const p = along(d);
      const across = col * 1.6 * METER;
      let x = p.x + Math.cos(p.yaw) * across;
      let z = p.z - Math.sin(p.yaw) * across;
      let yaw = p.yaw;
      if (stage === "taken" && t >= INSIDE) {
        if (i % 3 === 0) {
          // One in three holds the court, between the hall and the houses south of it.
          const k = smooth(4, 10 + (i % 5) * 0.4, t);
          const [cx, cz] = world(-150 + ((i * 37) % 75), 608 + ((i * 13) % 22));
          x += (cx - x) * k;
          z += (cz - z) * k;
        } else {
          // The others go on out of it to the Vía Procesional, and along it both
          // ways: straight on to the east they ran through the houses.
          const north = i % 2 ? 1 : -1;
          const lane = north * (3 + (i % 4) * 1.4);
          const turn = lane - COURT_END[0];
          const go = smooth(5 + row * 0.08, 14.5, t) * (turn + 145 - row * 4.5);
          const u = Math.min(1, go / turn);
          const past = Math.max(0, go - turn);
          const [ex, ez] = world(COURT_END[0] + u * turn, COURT_END[1] + north * past);
          const k = smooth(5, 7, t);
          x += (ex - x) * k;
          z += (ez - z) * k;
          if (past > 0) yaw = north > 0 ? Math.PI : 0;
          else if (go > 0.5) yaw = Math.PI / 2;
        }
      }
      m.position.set(x, standOn(x, z), z);
      m.yaw = yaw + Math.sin(i * 1.7) * 0.08;
    });
  };

  // Fire in pictures, so that a still has it too: two cressets at the open gate
  // and torches along the column.
  const torchFire = new Pictures(120, tongue(), "covers", 6, ctx.camera);
  const torchGlow = new Pictures(40, softDot(), true, 5, ctx.camera);
  group.add(torchFire.mesh, torchGlow.mesh);
  const torchOrigin = new THREE.Vector3();
  const burn = (x: number, y: number, z: number, size: number, t: number, seed: number) => {
    for (let n = 0; n < 3; n++) {
      const s = Math.sin(t * (7 + n * 2.3) + seed * 1.9 + n * 2.1);
      torchFire.put(x + 0.13 * size * (n - 1 + 0.6 * s), y + size * (0.42 + 0.05 * s), z, size * (0.3 - 0.05 * n), size * (1.1 + 0.2 * s - 0.2 * n), n ? [1.9, 1.15, 0.42] : [1.7, 0.62, 0.14], 0.9);
    }
    torchGlow.put(x, y + size * 0.4, z, size * 5, size * 5, [1, 0.36, 0.08], 0.24);
  };
  const torchlight = (stage: BabylonStage | null, t: number) => {
    const lit = stage === "wade" || (stage === "taken" && t < INSIDE);
    if (!lit) {
      torchFire.mesh.visible = torchGlow.mesh.visible = false;
      return;
    }
    torchOrigin.copy(gate.position);
    torchFire.begin(torchOrigin);
    torchGlow.begin(torchOrigin);
    for (const s of [-1, 1]) burn(2.6, 2.5, s * 6.2, 1.25, t, s + 3);
    for (let i = 1; i < army.length; i += 6) {
      const p = army[i].position;
      burn((p.x - torchOrigin.x) / METER, (p.y - torchOrigin.y) / METER + 2.05, (p.z - torchOrigin.z) / METER, 0.55, t, i);
    }
    torchFire.end();
    torchGlow.end();
  };

  // --- The sky and the water, from the stage and t.
  let skyKey = "";
  // (The city's own night with it: without it the walls were black and the
  // trodden earth between them lay like snow.)
  const setSky = (stage: BabylonStage | null, t: number) => {
    if (!stage) {
      if (skyKey) setCelestialOverride(null);
      skyKey = "";
      return;
    }
    const [h0, h1] = HOURS[stage];
    // In steps of 3 minutes: each change redraws the sky's cube map.
    const hour = Math.round(lerp(h0, h1, clamp01(t / BABYLON_LENGTH[stage])) * 20) / 20;
    const key = `${hour}`;
    if (key === skyKey) return;
    skyKey = key;
    setCelestialOverride({ hour, moonDir: moonAt(hour % 24, MOON_AGE), moonDay: false, townNight: true });
  };
  const setWater = (stage: BabylonStage, t: number) => {
    const [a, b] = LEVELS[stage];
    const [f0, f1] = FALL[stage];
    const k = smooth(f0, f1, t);
    // The canal fills first, then the river falls behind it.
    const kc = stage === "siege" ? smooth(f0 - 0.8, f1 - 4, t) : k;
    setRiverState(lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], kc));
  };

  // --- Sounds, once each as their moment passes while playing.
  let fired = new Set<string>();
  let lastT = 0;
  const cue = (name: StorySound, at: number, t: number, volume = 0.6) => {
    const key = `${name}@${at}`;
    if (t < at || fired.has(key)) return;
    fired.add(key);
    if (t - at < 0.6) ctx.sound(name, volume);
  };

  let current: BabylonStage | null = null;
  const lists: Partial<Record<BabylonStage, ModelInstance[]>> = {};
  const listOf = (stage: BabylonStage) => {
    let l = lists[stage];
    if (l) return l;
    const camp = [...tents, ...campMen];
    l =
      stage === "secure"
        ? [...guests.slice(0, 8), king]
        : stage === "siege"
          ? [...camp, ...works.list, ciro, ...officers]
          : stage === "feast"
            ? [...guests, king, ...camp]
            : stage === "writing"
              ? [...guests, king, ...wise, daniel]
              : stage === "wade"
                ? [...army, ...camp]
                : stage === "taken"
                  ? [...army, ...guards, ...guests, king, ...stormers]
                  : [...army.slice(0, 40), ...guards, dario, ...nobles, ...officials];
    lists[stage] = l;
    return l;
  };

  /** In by the door and up the middle, two by two. */
  const storm = (t: number) =>
    stormers.forEach((m, i) => {
      // (Farther in once the picture turns to where they are going.)
      const gone = 2.8 * (t - 3.4) + (t >= KING_SEEN ? 10 : 0) - (i >> 1) * 1.9;
      const x = Math.max(HW + 4 - Math.max(0, gone), -14 + (i >> 1) * 2.2);
      m.position.copy(hallAt(x, (i % 2 ? 1 : -1) * 0.75, x > HW ? 0.05 : 0.3));
      m.yaw = -Math.PI / 2;
      m.clip = undefined;
    });
  const THRONE = { x: -HW + 2.6, up: 1 };
  /** Darío on the throne; three of Babilonia's officials come before him and bow; the nobles stand along both sides. */
  const receive = (t: number) => {
    const from = ([x, z]: XZ, [tx, tz]: XZ) => Math.atan2(tx - x, tz - z);
    dario.position.copy(hallAt(THRONE.x, 0, THRONE.up));
    dario.yaw = Math.PI / 2;
    loops(dario, "sit", 1);
    nobles.forEach((m, i) => {
      // Two by the throne, on its dais; the others along the north side.
      const at: XZ = i < 2 ? [THRONE.x + 0.5, i ? 2.5 : -2.5] : [-17.2 + (i - 2) * 1.75, -3.1 - 0.5 * (i % 2)];
      m.position.copy(hallAt(...at, i < 2 ? 0.9 : 0.3));
      m.yaw = i < 2 ? Math.PI / 2 + (i ? 0.5 : -0.5) : from(at, [-18.5, 0]) + 0.1 * Math.sin(i * 2);
      loops(m, i === 4 ? "talk" : undefined, i);
    });
    officials.forEach((m, i) => {
      if (i < 3) {
        const gone = 1.15 * Math.max(0, t + 1.2);
        const z = (i - 1) * 1.5;
        const stop = -16.2 + (i === 1 ? -0.5 : 0.3);
        const x = Math.max(stop, stop + 4.4 - gone);
        m.position.copy(hallAt(x, z));
        m.yaw = -Math.PI / 2;
        if (x > stop) walks(m, gone, t + 30, t);
        else m.clip = { name: "kneel", start: -i * 0.7 };
        return;
      }
      const at: XZ = [-17.2 + (i - 3) * 1.75, 3.1 + 0.5 * (i % 2)];
      m.position.copy(hallAt(...at));
      m.yaw = from(at, [-18.5, 0]) + 0.1 * Math.sin(i * 3);
      loops(m, i % 3 === 0 ? "bow" : undefined, i);
    });
  };
  /** Ciro in the middle of his camp, showing his officers the river's side of the city; his guard behind. */
  const council = (t: number) => {
    const [cx, cy] = CAMPS[0].at;
    const put = (m: ModelInstance, x: number, y: number, lx: number, ly: number) => {
      const [px, pz] = world(cx + x, cy + y);
      const [qx, qz] = world(cx + lx, cy + ly);
      m.position.set(px, ctx.groundAt(px, pz), pz);
      m.yaw = Math.atan2(qx - px, qz - pz);
    };
    put(ciro, 0, 0, 1.2, 2.4);
    loops(ciro, t < 2.6 ? "talk" : "point", 0);
    for (const [i, [x, y]] of ([[1.5, 1.35], [0.2, 2.1], [1.9, -0.5], [-1.2, 1.5]] as XZ[]).entries()) {
      put(officers[i], x, y, 0, 0);
      loops(officers[i], i === 2 ? "talk" : undefined, i);
    }
    for (let i = 4; i < 8; i++) put(officers[i], 3.4 + 0.3 * (i % 2), -4 + (i - 4) * 2.7, -4, 0);
  };
  const place = (stage: BabylonStage, t: number) => {
    settle(tents);
    settle(campMen);
    works.mesh.visible = stage === "siege";
    if (stage === "siege") works.place(t);
    // The guests at the tables, raising the vessels (Daniel 5:3, 4); still
    // and turned to the wall once the writing comes.
    const startled = stage === "feast" ? smooth(FEAST.write, FEAST.write + 1.5, t) : stage === "writing" ? 1 : 0;
    guests.forEach((m, i) => {
      const s = guestSpots[i];
      const p = hallAt(s.x, s.z);
      m.position.copy(p);
      const toWall = Math.atan2(0, -1);
      m.yaw = lerp(s.yaw + Math.sin(t * 0.7 + i) * 0.2, toWall + (i % 5) * 0.08 - 0.16, startled);
      if (stage !== "taken") return;
      // They draw back from the way through the middle, and look at who comes in.
      const back = smooth(7.5 + 0.1 * (i % 5), 9.5 + 0.1 * (i % 7), t);
      m.position.copy(hallAt(s.x - 0.5 * back, s.z + Math.sign(s.z) * (Math.abs(s.z) < 3 ? 0 : 0.5 * back)));
      m.yaw = Math.atan2(HW - s.x, -s.z * 0.6) + 0.12 * Math.sin(i * 2.3);
    });
    if (stage === "taken") storm(t);
    if (stage === "dawn") receive(t);
    if (stage === "siege") council(t);
    king.position.copy(hallAt(-HW + 5, 0, 0.9));
    king.yaw = Math.PI / 2 + (stage === "taken" ? 0 : startled * -0.9);
    // (His name would show through the walls while the picture is elsewhere.)
    king.visible = stage !== "taken" || t >= KING_SEEN;
    // The wise men before the wall, then aside; Daniel comes in by the door
    // and stands before it (Daniel 5:7, 8, 13).
    wise.forEach((m, i) => {
      const aside = stage === "writing" ? smooth(READ.daniel - 2, READ.daniel, t) : 0;
      // (To the west: Daniel comes by the door in the east.)
      m.position.copy(hallAt(-6 + i * 3 - aside * 8, -HD + 3 + aside * (i % 2)));
      m.yaw = Math.PI - aside * 1.2;
    });
    const dIn = stage === "writing" ? smooth(READ.daniel, READ.read, t) : 0;
    daniel.position.copy(hallAt(lerp(HW + 3, 1, dIn), lerp(0, -HD + 3.2, dIn)));
    daniel.yaw = dIn < 0.95 ? Math.atan2(-1, -0.4) : Math.PI;
    placeArmy(stage, t);
    // The guards of the palace: at its gate, then standing aside (Jeremías 51:30).
    guards.forEach((m, i) => {
      const [x, z] = world(PALACE_GATE[0] + 20 + (i % 4) * 6, PALACE_GATE[1] + (i < 4 ? 12 : -12));
      m.position.set(x, standOn(x, z), z);
      m.yaw = stage === "taken" ? Math.PI / 2 + smooth(2, 5, t) * Math.PI : -Math.PI / 2;
    });
    if (stage === "dawn")
      // Persians at the palace and along the Vía Procesional, on its paving and
      // the court's: its edges and the court's south side have houses against them.
      army.slice(0, 40).forEach((m, i) => {
        const [x, z] = world(i < 20 ? -7 + (i % 2) * 14 : HALL[0] - 60 + (i - 20) * 6, i < 20 ? 760 - (i >> 1) * 40 : 612);
        m.position.set(x, standOn(x, z), z);
        m.yaw = i < 20 ? (i % 2 ? -Math.PI / 2 : Math.PI / 2) : 0;
      });
  };

  // The lamps' light on the people in the hall (their models are lit by the
  // night outside otherwise, black against the walls), only while the camera
  // is in there with them: outside it is night. `lamps` is how bright they are.
  let lamps = 0;
  const lampLight: [number, number, number] = [0, 0, 0];
  const lampFill = (camera: THREE.Camera) => {
    const { x, y, z } = camera.position;
    const inHall = Math.abs(x - hx) < (HW + 0.5) * METER && Math.abs(z - hz) < (HD + 0.5) * METER && Math.abs(y - hall.position.y) < HH * METER;
    // By the open gate, the light of the cressets on the walls and the men.
    const far = Math.hypot(x - gate.position.x, z - gate.position.z) / METER;
    if (!inHall && torchFire.mesh.visible && far < 90) {
      const k = 1 - smooth(45, 90, far);
      lampLight[0] = 0.3 * k;
      lampLight[1] = 0.19 * k;
      lampLight[2] = 0.095 * k;
      return lampLight;
    }
    if (!inHall || lamps <= 0) return null;
    lampLight[0] = 0.34 * lamps;
    lampLight[1] = 0.25 * lamps;
    lampLight[2] = 0.155 * lamps;
    return lampLight;
  };

  /** The hall, the letters and the lamps for the stage at t. */
  const props = (stage: BabylonStage, t: number) => {
    hall.visible = true;
    gate.visible = stage === "wade" || stage === "taken";
    if (gate.visible) {
      const [x, z] = world(PALACE_GATE[0] + GATE_FACE, PALACE_GATE[1]);
      gate.position.set(x, standOn(x, z), z);
    }
    hall.position.set(hx, ctx.groundAt(hx, hz), hz);
    // Dark once the palace is taken.
    const lit = stage === "taken" ? 1 - smooth(13.6, 15.2, t) : 1;
    // The lamps burn low as the letters come and stay so while they are read:
    // on a wall in full light they were pale on pale (an illustration: Daniel
    // 5 only says that the wall was opposite the lampstand).
    // (Up again a little as the soldiers come in, or nothing of them would be seen.)
    const low = stage === "feast" ? smooth(FEAST.write - 0.7, FEAST.write + 2.2, t) : stage === "writing" ? 1 : stage === "taken" ? 0.5 : 0;
    const wall = lerp(1, 0.2, low);
    innerMat.color.setRGB((0.25 + 0.75 * lit) * wall, (0.25 + 0.75 * lit) * wall * lerp(1, 0.84, low), (0.25 + 0.75 * lit) * wall * lerp(1, 0.64, low));
    lamps = lit * lerp(1, 0.6, low);
    setStoryFill(lampFill);
    windowMat.opacity = stage === "secure" ? 0.2 : lit;
    flames.visible = lit > 0.05;
    // Cleared of the banquet by the morning.
    for (const m of laid) m.visible = stage !== "dawn";
    if (stage === "dawn") throneMade().visible = true;
    else if (throne) throne.visible = false;
    flames.visible &&= stage !== "dawn";
    const shown = stage === "feast" ? smooth(FEAST.write, FEAST.written, t) : stage === "writing" ? 1 : stage === "taken" ? 1 - smooth(13.6, 15.2, t) : 0;
    const words = stage === "writing" ? READ.words.filter((w) => t >= w).length : 0;
    const glow = stage === "feast" ? 1 - smooth(FEAST.written, FEAST.written + 2, t) : 0.2;
    writing.visible = shown > 0;
    drawLetters(shown, words, glow);
    // At the edge of what is written, up and down as it forms the letters.
    const there = stage === "feast" ? smooth(FEAST.write - 0.9, FEAST.write - 0.1, t) * (1 - smooth(FEAST.written - 0.1, FEAST.written + 0.7, t)) : 0;
    hand.visible = there > 0.01;
    if (hand.visible) {
      const at = Math.min(wordsWide, shown * 2048 + 10);
      const moving = shown > 0 && shown < 1 ? 1 : 0;
      hand.position.set(8 - (at / 2048) * 16, 8.15 + moving * (0.42 * Math.sin(t * 7.3) + 0.18 * Math.sin(t * 12.1)), -HD + 0.25);
      handMat.opacity = there;
    }
  };

  /** The particles and sounds while playing. */
  const live = (stage: BabylonStage, t: number) => {
    const dt = Math.max(0, Math.min(0.1, t - lastT));
    lastT = t;
    const rate = (perSecond: number) => {
      const n = perSecond * dt;
      return Math.floor(n) + (Math.random() < n % 1 ? 1 : 0);
    };
    if (stage === "siege" || stage === "feast" || stage === "wade")
      for (const [x, z] of fires) if (rate(3)) ctx.emit("fire", ground(x, z).clone(), 1, 1.5, 0.12);
    if (stage === "siege") {
      cue("march", 1, t, 0.4);
      // Dust where the canal is cut.
      const digger = works.list[Math.floor(Math.random() * 26)];
      if (rate(5)) ctx.emit("dust", digger.position.clone(), 1, 1.2, 0.02);
    }
    // The merriment is as long as it lasts: silence as the fingers write (Daniel 5:5, 6).
    if (stage === "feast") cue("feast", 0.3, t, 0.45);
    if (stage === "feast" || stage === "writing") if (rate(6)) ctx.emit("fire", hallAt(2 + (Math.random() - 0.5) * 1.2, HD - 1.5, 3.05).clone(), 1, 0.05, 0.015);
    if (stage === "wade" || (stage === "taken" && t < INSIDE)) {
      if (stage === "wade") {
        // The water alone sounds like a rowing boat: the men's gear and steps under it.
        cue("wading", 1, t, 0.5);
        cue("march", 1, t, 0.25);
        cue("march", 8.5, t, 0.25);
      } else cue("march", 0.2, t, 0.45);
      // Torches here and there along the column.
      for (let i = 0; i < army.length; i += 8) if (rate(5)) ctx.emit("fire", army[i].position.clone().setY(army[i].position.y + 2.1 * METER), 1, 0.1, 0.03);
    }
    if (stage === "taken") cue("crowd", 3, t, 0.35);
  };

  return {
    /** Its meshes, hidden until its steps (their pipelines warmed ahead: scene.ts warmLater). */
    group,
    furnish,
    models: (stage: BabylonStage) => listOf(stage).map((o) => o.model),
    /** A new play or seek of a step: its sounds may fire again. */
    begin(stage: BabylonStage) {
      current = stage;
      fired = new Set();
      lastT = 0;
    },
    /** Draws the step at t: its figures (one list per stage, moved in place). */
    at(stage: BabylonStage, t: number, playing: boolean) {
      if (current !== stage) this.begin(stage);
      group.visible = true;
      // A step inside the hall: a table a frame while it plays (all of it in
      // the click was one frame of 55 ms), at once for a still picture.
      if (stage === "feast" || stage === "writing" || stage === "taken") while (!furnish() && !playing);
      setWater(stage, t);
      setSky(stage, t);
      place(stage, t);
      props(stage, t);
      torchlight(stage, t);
      if (playing) live(stage, t);
      else lastT = t;
      // The night comes from the hour itself (the sky held at it), not a veil.
      return { list: listOf(stage), night: 0 };
    },
    /** Where a shot's subject is (null: not one of this story's). */
    subject(ref: string, stage: BabylonStage): Subject | null {
      const fixed = (x: number, y: number, yaw = 0): Subject => {
        const [wx, wz] = world(x, y);
        return () => ({ pos: ground(wx, wz), yaw });
      };
      switch (ref) {
        case "@babylon":
          return fixed(0, -100);
        case "@palace":
          return fixed(HALL[0], 700);
        case "@hall":
          return () => ({ pos: hallAt(0, 0, 1.6), yaw: Math.PI / 2 });
        case "@king":
          return () => ({ pos: hallAt(-HW + 5, 0, 0.9), yaw: Math.PI / 2 });
        case "@daniel":
          return (t) => {
            const k = smooth(READ.daniel, READ.read, t);
            return { pos: hallAt(lerp(HW + 3, 1, k), lerp(0, -HD + 3.2, k)), yaw: Math.PI };
          };
        case "@writing":
          // The foot of the wall under the letters, facing into the hall (south).
          return () => ({ pos: hallAt(0, -HD + 0.2, 0.3), yaw: 0 });
        case "@troops":
          return (t) => {
            const head = headAt(stage, t);
            const p = along(head - 4 * METER);
            return { pos: out.set(p.x, standOn(p.x, p.z), p.z), yaw: p.yaw };
          };
        case "@riverbed":
          return fixed(riverX(860), 860, Math.PI);
        case "@diversion":
          return () => ({ pos: out.copy(works.at), yaw: 0 });
        case "@ciro":
          return fixed(CAMPS[0].at[0], CAMPS[0].at[1]);
        case "@quay":
          return () => {
            const [x, z] = world(...PALACE_GATE);
            return { pos: out.set(x, standOn(x, z), z), yaw: Math.PI / 2 };
          };
        case "@hallDoor":
          return () => ({ pos: hallAt(HW - 7, 0), yaw: -Math.PI / 2 });
        case "@dario":
          return () => ({ pos: hallAt(THRONE.x, 0, THRONE.up), yaw: Math.PI / 2 });
        case "@camp":
          return fixed(CAMPS[0].at[0], CAMPS[0].at[1]);
      }
      return null;
    },
    clear() {
      current = null;
      group.visible = false;
      setSky(null, 0);
      // Only what this story lit: another's clear() must not put out its own.
      if (lamps) setStoryFill(null);
      lamps = 0;
      setRiverState(FULL, MOAT_FULL, 0);
      ctx.note?.(null);
    },
    dispose() {
      this.clear();
      ctx.scene.remove(group);
      for (const m of [gate, shellMesh, innerMesh, windows, flames, writing, hand]) m.geometry.dispose();
      for (const m of laid) m.geometry.dispose();
      throne?.geometry.dispose();
      torchFire.dispose();
      torchGlow.dispose();
      for (const m of [outerMat, innerMat, windowMat, flameMat, handMat]) m.dispose();
      works.dispose();
      letters.dispose();
    },
  };
}
export type Babylon = ReturnType<typeof createBabylon>;
