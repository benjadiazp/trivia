// The Flood (Génesis 6:9 - 9:17): the journey «diluvio», a scene a step
// (`{ type: "flood", scene }` in journeys.json).
//
// - build: the ark rises course by course on a plain with no name, then the
//   pitch goes over it (6:14-16, 22). Noé and his family, nobody else.
// - animals: in twos up the ramp; the clean kinds in sevens; the food (6:21; 7:1-10).
// - door: the eight inside, the door shut and nobody seen shutting it, water
//   from below and then rain (7:11-16). No thunder: Génesis tells of none.
// - rise: the water comes up, lifts the ark, covers the plain (7:17, 18).
// - sea: one sea, the ark alone on it, from high up (7:19-24).
// - ground: wind, the water goes down, the ark touches with no land in sight;
//   the summits show only at the end (8:1-5).
// - dove: out and back; again; at dusk with a leaf of olive (8:8-11).
// - rainbow: out by families, the animals, the altar, the bow (8:14-20; 9:8-17).
//
// Nobody outside the ark is shown at any moment. Every frame is a pure function
// of the step's second t. Metres of the story's spot (floodSpots.ts): x along
// the ark, z out from its door.
//
// Illustration: how it was built and in what order, the scaffold, which
// animals (those the map has), where the door and the window are, how deep she
// lies in the water, the hours, the exact seconds. plans/estudio/stories.md
// has the research and the verses.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { DOOR, PLATFORM, PLATFORMS, POTS, RAMP, WINDOW, altarSteps, arkGeometry, doorGeometry, rampGeometry, scaffoldGeometry, shadeGeometry, storesGeometry, yardGeometry } from "./floodArk";
import { ARK, DRAFT, RIDGE, frameAt, spotFor } from "./floodSpots";
import { SHELF_OVER, RANGE_REACH, bouldersSteps, rangeSteps, rangeHeight } from "./floodRange";
import { endFlood, flood } from "./floodState";
import { CUES, type FloodScene } from "./floodTimes";
import { eyesOf, freeToLook, lookAt, releaseLooks } from "./gaze";
import { MODELS, type ModelInstance } from "./models";
import { setCelestialOverride, setStoryFill, sunAt } from "./sky";
import { METER } from "./units";
import { layOnWaves, setSeaWeather } from "./water";
import type { WeatherMode } from "./weather";
import type { StorySound } from "./ambience";
import type { Subject } from "./cinema";
import type { VfxKind } from "./vfx";
import type { FloodParts } from "./webgpu/flood";

export type FloodContext = {
  scene: THREE.Scene;
  project: (lat: number, lon: number) => [number, number];
  groundAt: (x: number, z: number) => number;
  standAt?: (x: number, z: number) => number;
  /** The sheet of water, the ark's materials, the springs, the rainbow (webgpu/flood.ts). */
  floodParts?: () => FloodParts;
  sound: (name: StorySound, volume?: number) => void;
  emit: (kind: VfxKind, at: THREE.Vector3, count: number, spread?: number, scale?: number) => void;
  sweep?: () => void;
};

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
type P3 = [number, number, number];
/** Along keyframes [t, x, y, z], eased through each (Catmull-Rom). */
const through = (keys: [number, number, number, number][], t: number): P3 => {
  let i = 0;
  while (i < keys.length - 2 && keys[i + 1][0] < t) i++;
  const f = clamp01((t - keys[i][0]) / (keys[i + 1][0] - keys[i][0]));
  const at = (j: number) => keys[Math.max(0, Math.min(keys.length - 1, j))];
  const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
  return [1, 2, 3].map((k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * f + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * f * f + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * f * f * f)) as P3;
};
/** A way over the ground by its corners (x, z), walked by metres. */
const way = (points: [number, number][]) => {
  const at = [0];
  for (let i = 1; i < points.length; i++) at.push(at[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
  return {
    length: at[at.length - 1],
    /** x, z and the heading there; before its start, straight back from it. */
    go(d: number): [number, number, number] {
      let i = 1;
      while (i < points.length - 1 && at[i] < d) i++;
      const [a, b] = [points[i - 1], points[i]];
      const k = (d - at[i - 1]) / (at[i] - at[i - 1]);
      return [mix(a[0], b[0], k), mix(a[1], b[1], k), Math.atan2(b[0] - a[0], b[1] - a[1])];
    },
  };
};

// --- Who and what is in it ---------------------------------------------------------
// The sons and the wives have no likeness of their own on the map: a townsman
// and a townswoman in their different clothes (aliases.json).
const FAMILY = ["noe", "townswoman", "townsman", "townswoman", "townsman", "townswoman", "townsman", "townswoman"];
/** Two of each, the male a little larger. The horse, donkey and camel of the map: only the horse comes without a load. */
const PAIRS = ["lion", "zebra", "giraffe", "bear", "elephant", "ostrich", "horse"];
/** Clean animals (Levítico 11:3; Deuteronomio 14:4, 5), seven of each. (Deer and oxen too were 14 more to move on a phone, and no shot came near them.) */
const SEVENS = ["sheep", "goat"];
const WALK = 1.25; // metres a second
const PAIR_GAP = 7.5;
/** The twos come from the left, the sevens from the right. */
const LEFT = way([[-70, 74], [-34, 50], [-10, 36], [0, 28], [0, RAMP.to], [0, RAMP.from], [0, 4.4]]);
const RIGHT = way([[96, 66], [52, 47], [24, 37], [8, 31], [0, 27]]);

/** The trees round the ark, which stay where they are as the water comes: they show how far it lifts her. */
const GROVE: [x: number, z: number, scale: number][] = [[82, 9, 1.5], [91, -7, 1.25], [77, -18, 1.4], [66, 62, 1.1], [100, 22, 1.15], [-79, 14, 1.4], [-90, -4, 1.2]];
/** Until here step 4 is seen from the ground's side; then the camera goes with her. */
const RISE_CUT = 10.7;

type Level = number | null;

/** The Flood's level over the ground of the spot, metres (null: no water yet, or no more). */
export function floodLevel(scene: FloodScene, t: number): Level {
  if (scene === "door") {
    const k = smooth(CUES.door.springs + 0.6, 23.5, t);
    return k <= 0 ? null : -0.55 + k * 1.0;
  }
  if (scene === "rise") return 0.45 + (DRAFT - 0.4) * smooth(-0.6, CUES.rise.lift + 0.1, t) + 7.5 * smooth(CUES.rise.lift - 0.3, RISE_CUT, t) + 22 * smooth(RISE_CUT - 0.4, 15, t);
  if (scene === "sea") return 60;
  if (scene === "ground") {
    const c = CUES.ground;
    const down = mix(26, DRAFT, smooth(c.wind - 0.5, c.touch, t)) - 2.6 * smooth(c.touch, c.peaks - 0.5, t);
    return down + (FALLEN - 2.9) * smooth(c.peaks - 0.5, c.peaks + 5.8, t);
  }
  if (scene === "dove") return t < CUES.dove.dusk ? FALLEN : FALLEN - 44;
  return null;
}
/** Where the water has come down to when the summits show (floodRange.ts): a tenth of what lies round the ark is out of it. */
const FALLEN = -58;

type ArkPose = { x: number; y: number; z: number; yaw: number; afloat: boolean; shudder: number };
const arkPose = (scene: FloodScene, t: number): ArkPose => {
  const level = floodLevel(scene, t);
  const still: ArkPose = { x: 0, y: 0, z: 0, yaw: 0, afloat: false, shudder: 0 };
  if (scene === "rise") {
    const y = Math.max(0, (level ?? 0) - DRAFT);
    const k = smooth(CUES.rise.lift, 21, t);
    // Nobody steers her: she turns slowly as she goes.
    return { x: k * 16, y, z: -k * 5, yaw: -0.22 * k, afloat: y > 0.05, shudder: 0 };
  }
  if (scene === "sea") return { x: t * 0.6, y: 60 - DRAFT, z: 0, yaw: -0.35 - t * 0.012, afloat: true, shudder: 0 };
  if (scene === "ground") {
    const c = CUES.ground;
    const k = 1 - smooth(0, c.touch, t);
    const since = t - c.touch;
    return { x: k * 34, y: Math.max(-0.9, (level ?? 0) - DRAFT), z: k * 10, yaw: k * 0.2, afloat: t < c.touch, shudder: since > 0 ? Math.exp(-since * 1.3) * Math.sin(since * 5) : 0 };
  }
  if (scene === "dove" || scene === "rainbow") return { ...still, y: -0.9 };
  return still;
};

/** How far the door is open, 0-1. */
const doorOpen = (scene: FloodScene, t: number) => (scene === "build" || scene === "animals" || scene === "rainbow" ? 1 : scene === "door" ? 1 - smooth(CUES.door.shut + 0.2, CUES.door.shut + 2.5, t) : 0);

/** The dove's way: from the window out, over the water, and back to it. */
const SILL: P3 = [WINDOW.x + 0.45, WINDOW.sill + 0.16, ARK.wide / 2 + 0.18];
/** Over open water, far from the ark (the shot between is a cut each side). */
const OPEN: P3 = [600, FALLEN + 1, 4300];
const DOVE_OVER = { from: 4.1, until: 7.5 };
const doveAt = (t: number): { at: P3; flying: boolean; leaf: boolean } | null => {
  const D = CUES.dove;
  if (t < D.first) return { at: SILL, flying: false, leaf: false };
  if (t < DOVE_OVER.from) return { at: through([[D.first, ...SILL], [D.first + 1.25, WINDOW.x + 4.6, 10.7, 12.4], [DOVE_OVER.from, WINDOW.x + 24, 13.5, 24]], t), flying: true, leaf: false };
  if (t < DOVE_OVER.until) {
    const k = t - DOVE_OVER.from;
    // Down to the water, along it, and up again: nowhere to come down.
    return { at: [OPEN[0] + Math.sin(k * 0.9) * 16, OPEN[1] - 6 * Math.sin((k / 3.4) * Math.PI) + 12, OPEN[2] + k * 9], flying: true, leaf: false };
  }
  if (t < D.back) return { at: through([[DOVE_OVER.until - 0.1, WINDOW.x + 5.5, 11.6, 14.5], [D.back - 0.3, WINDOW.x + 1.6, 10.6, 12.6], [D.back, ...SILL]], t), flying: true, leaf: false };
  if (t < D.second) return { at: SILL, flying: false, leaf: false };
  if (t < D.dusk) return { at: through([[D.second, ...SILL], [D.second + 0.7, WINDOW.x + 4.5, 10.9, 14], [D.dusk, WINDOW.x + 14, 24, 74]], t), flying: true, leaf: false };
  if (t < D.home) return { at: through([[D.dusk, WINDOW.x + 34, 20, 58], [D.dusk + 2.6, WINDOW.x + 13, 14.5, 32], [D.home - 0.5, WINDOW.x + 1.2, 10.9, 14], [D.home, ...SILL]], t), flying: true, leaf: true };
  return { at: SILL, flying: false, leaf: true };
};

const ALTAR: [number, number] = [14, 32];
type Sky = [from: number, hour: number][];
const HOURS: Record<FloodScene, Sky> = {
  build: [[0, 9.6]],
  animals: [[0, 9.6]],
  door: [[0, 10.2]],
  rise: [[0, 10.8]],
  sea: [[0, 9.2]],
  ground: [[0, 9.2]],
  dove: [[0, 9.4], [CUES.dove.dusk, 17.35]],
  rainbow: [[0, 7.7]],
};

type StoryWeather = { mode?: WeatherMode; rain?: number; storm?: number; hail?: number; snow?: number; overcast?: number; cover?: number; fog?: number; haze?: number; dust?: number; wind?: number; windDir?: number; snowLine?: number };
const DRY = { storm: 0, hail: 0, snow: 0, dust: 0, snowLine: 9000 };
const weatherAt = (scene: FloodScene, t: number): StoryWeather => {
  if (scene === "build") return { mode: "clear", ...DRY, rain: 0, cover: 0.05, wind: 3 };
  if (scene === "animals") return { mode: "cloudy", ...DRY, rain: 0, overcast: 0.12 + 0.2 * smooth(12, 23, t), cover: 0.25, wind: 4 };
  if (scene === "door") return { mode: t < CUES.door.rain - 1 ? "cloudy" : "rain", ...DRY, rain: 0.95 * smooth(CUES.door.rain - 1, CUES.door.rain + 2.2, t), overcast: mix(0.5, 0.95, smooth(CUES.door.shut, CUES.door.rain, t)), wind: 6 };
  if (scene === "rise") return { mode: "rain", ...DRY, rain: 0.95, overcast: 0.95, wind: 9 };
  if (scene === "sea") return { mode: "cloudy", ...DRY, rain: 0, overcast: mix(0.4, 0.08, smooth(0, CUES.sea.days, t)), cover: 0.2, wind: 7 };
  if (scene === "ground") {
    const k = smooth(CUES.ground.wind - 1, CUES.ground.wind + 3, t);
    return { mode: "cloudy", ...DRY, rain: 0, overcast: mix(0.75, 0.05, k), cover: mix(0.5, 0.05, k), wind: mix(3, 15, k) - 8 * smooth(CUES.ground.touch, CUES.ground.peaks, t), haze: 0.1 };
  }
  if (scene === "dove") return { mode: "clear", ...DRY, rain: 0, cover: 0.12, wind: 3 };
  // The bow stands "in the clouds" (9:13): they gather before it.
  return { mode: "cloudy", ...DRY, rain: 0, overcast: 0.12 + 0.12 * smooth(CUES.rainbow.altar, CUES.rainbow.bow, t), cover: mix(0.45, 0.85, smooth(CUES.rainbow.altar, CUES.rainbow.bow, t)), wind: 3 };
};
/** The waves: [wind, how rough] (a flat land's flood first, an open sea after). */
const seaAt = (scene: FloodScene, t: number): [number, number] => {
  if (scene === "door") return [3, 0.2];
  if (scene === "rise") return [mix(4, 10, smooth(3, 14, t)), 0.45];
  if (scene === "sea") return [8.5, 0.15];
  if (scene === "ground") {
    const k = smooth(CUES.ground.wind - 0.6, CUES.ground.wind + 2.4, t);
    return [mix(5, 12, k) - 5 * smooth(CUES.ground.touch, CUES.ground.peaks, t), 0.25 * k];
  }
  return [4, 0];
};
/** The earth in the water: thick while it covers the land, settled by the open sea. */
const siltAt = (scene: FloodScene, t: number) => (scene === "door" ? 1 : scene === "rise" ? mix(1, 0.55, smooth(6, 21, t)) : scene === "sea" ? 0.12 : 0.1);

/** Where the springs burst (metres), when, and how high. */
const SPRINGS: [x: number, z: number, from: number, high: number][] = [
  [17, 27, 0, 10], [-15, 34, 0.35, 12], [34, 44, 0.7, 9], [-38, 26, 0.9, 11], [52, 22, 1.3, 10], [4, 56, 1.6, 13], [-60, 50, 1.9, 12], [-24, 66, 2.3, 10], [64, 60, 2.6, 12], [28, 78, 3, 11],
];

export function createFlood(ctx: FloodContext) {
  const parts = ctx.floodParts?.() ?? null;
  const group = new THREE.Group();
  group.visible = false;
  ctx.scene.add(group);
  const solid = new THREE.MeshLambertMaterial({ vertexColors: true });
  const wood = parts?.ark ?? solid;

  // --- What is made in code ----------------------------------------------------------
  const ark = new THREE.Group();
  ark.rotation.order = "YXZ";
  ark.scale.setScalar(METER);
  group.add(ark);
  const own: THREE.Mesh[] = [];
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material, parent: THREE.Object3D = group) => {
    const o = new THREE.Mesh(g, m);
    if (parent === group) o.scale.setScalar(METER);
    o.castShadow = o.receiveShadow = true;
    parent.add(o);
    own.push(o);
    return o;
  };
  // Their shapes are made when their steps want them, or in steps after the
  // first (`furnish`): all at once they were 160-205 ms.
  type Steps = Generator<unknown, THREE.BufferGeometry, undefined>;
  const waiting: { mesh: THREE.Mesh; scenes: FloodScene[] | null; steps: Steps }[] = [];
  const unmade = new THREE.BufferGeometry();
  /** `scenes`: the steps that show it (null: all). */
  const later = (make: () => THREE.BufferGeometry | Steps, m: THREE.Material, scenes: FloodScene[] | null, parent?: THREE.Object3D) => {
    const o = mesh(unmade, m, parent);
    const steps = (function* (): Steps {
      const g = make();
      return g instanceof THREE.BufferGeometry ? g : yield* g;
    })();
    waiting.push({ mesh: o, scenes, steps });
    return o;
  };
  /** One step of the work left; true once there is none. */
  const furnish = () => {
    const next = waiting[0];
    if (!next) return true;
    const r = next.steps.next();
    if (r.done) {
      next.mesh.geometry = r.value;
      waiting.shift();
    }
    return !waiting.length;
  };
  /** All that this scene shows, now. */
  const ready = (scene: FloodScene) => {
    for (let i = waiting.length - 1; i >= 0; i--) {
      const { mesh: o, scenes, steps } = waiting[i];
      if (scenes && !scenes.includes(scene)) continue;
      let r = steps.next();
      while (!r.done) r = steps.next();
      o.geometry = r.value;
      waiting.splice(i, 1);
    }
  };
  const summit: FloodScene[] = ["ground", "dove", "rainbow"];
  const hull = later(arkGeometry, wood, null, ark);
  const door = later(doorGeometry, parts?.door ?? solid, null, ark);
  door.position.set(-DOOR.half, DOOR.sill, ARK.wide / 2 - 0.05);
  const ramp = later(rampGeometry, parts?.plain ?? solid, ["build", "animals", "door", "rainbow"]);
  const scaffold = later(scaffoldGeometry, solid, ["build"]);
  const yard = later(yardGeometry, solid, ["build"]);
  const stores = later(storesGeometry, solid, ["animals"]);
  const range = later(rangeSteps, parts?.range ?? solid, summit);
  const boulders = later(bouldersSteps, parts?.range ?? solid, summit);
  range.castShadow = false;
  const altar = later(altarSteps, solid, ["rainbow"]);
  const shadeMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false });
  const shade = mesh(shadeGeometry(), shadeMaterial);
  shade.castShadow = shade.receiveShadow = false;
  // The springs: three cards each, crossed.
  const springGeometry = (() => {
    const cards = [0, 1, 2].map((k) => new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0).rotateY((k * Math.PI) / 3));
    const g = mergeGeometries(cards)!;
    for (const c of cards) c.dispose();
    return g;
  })();
  const springs = SPRINGS.map((_, i) => {
    const g = springGeometry.clone();
    g.setAttribute("aSeed", new THREE.Float32BufferAttribute(new Float32Array(g.getAttribute("position").count).fill(hash(i, 3) * 7), 1));
    const o = mesh(g, parts?.spring ?? solid);
    o.castShadow = o.receiveShadow = false;
    o.renderOrder = 2;
    return o;
  });
  springGeometry.dispose();
  // The dove (as in stages.ts, more of her: she is what the step is about).
  const paint = (g: THREE.BufferGeometry, hex: string) => {
    const f = g.index ? g.toNonIndexed() : g;
    f.deleteAttribute("uv");
    const c = new THREE.Color(hex);
    f.setAttribute("color", new THREE.Float32BufferAttribute(Array.from({ length: f.getAttribute("position").count }, () => [c.r, c.g, c.b]).flat(), 3));
    return f;
  };
  const white = "#f6f4ef";
  const feathers = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, emissive: "#ffffff", emissiveIntensity: 0.28 });
  const doveBody = mesh(
    mergeGeometries([
      paint(new THREE.SphereGeometry(1, 14, 10).scale(0.064, 0.066, 0.17).rotateX(-0.14), white),
      paint(new THREE.SphereGeometry(0.044, 12, 8).translate(0, 0.072, 0.155), white),
      paint(new THREE.ConeGeometry(0.014, 0.05, 6).rotateX(Math.PI / 2).translate(0, 0.066, 0.212), "#7a5a48"),
      paint(new THREE.SphereGeometry(0.0095, 8, 6).translate(0.037, 0.082, 0.174), "#1a1210"),
      paint(new THREE.SphereGeometry(0.0095, 8, 6).translate(-0.037, 0.082, 0.174), "#1a1210"),
      paint(new THREE.ConeGeometry(0.07, 0.26, 7).rotateX(Math.PI / 2).scale(1, 0.2, 1).translate(0, 0.005, -0.24), white),
    ])!,
    feathers
  );
  const wingGeometry = (s: number) => {
    // A feathered outline: the arm forward, the long feathers back and out.
    const edge: [number, number][] = [[0, 0.09], [0.13, 0.13], [0.27, 0.1], [0.43, -0.02], [0.4, -0.06], [0.34, -0.07], [0.27, -0.1], [0.18, -0.12], [0.08, -0.12], [0, -0.1]];
    const pos: number[] = [];
    for (let i = 1; i + 1 < edge.length; i++) for (const [x, z] of [edge[0], edge[i], edge[i + 1]]) pos.push(s * x, 0.02 - x * x * 0.12, z);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
    g.computeVertexNormals();
    return paint(g, white);
  };
  // Her wings folded along her sides, for when she is perched.
  const folded = mesh(
    mergeGeometries([-1, 1].map((s) => paint(new THREE.SphereGeometry(1, 12, 8).scale(0.022, 0.05, 0.15).rotateX(0.1).rotateY(s * -0.12).translate(s * 0.066, 0.018, -0.05), "#e3e0d8")))!,
    feathers
  );
  const wings = [mesh(wingGeometry(-1), feathers), mesh(wingGeometry(1), feathers)];
  // One long leaf with a small one by it, held out from the beak on one side, clear of her face.
  const leafMaterial = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, emissive: "#4c7a1e", emissiveIntensity: 0.35 });
  const leaf = mesh(
    mergeGeometries([
      paint(new THREE.CylinderGeometry(0.0035, 0.0035, 0.09, 5).rotateZ(Math.PI / 2).translate(0.035, 0.062, 0.235), "#6b5a34"),
      ...[[0.07, 0.12, 0.17], [0.05, -0.55, 0.075]].map(([x, a, l]) => paint(new THREE.SphereGeometry(1, 8, 6).scale(l / 1.8, l * 0.13, 0.006).translate(l / 1.9, 0, 0).rotateZ(a).translate(x, 0.062, 0.235), "#5f9130")),
      // (Held slanting, so it is seen from ahead and from the side.)
    ])!.translate(0, 0, -0.235).rotateY(-0.6).translate(0, 0, 0.235),
    leafMaterial
  );
  const DOVE_SIZE = 1.7;
  for (const o of [doveBody, folded, ...wings, leaf]) {
    o.castShadow = o.receiveShadow = false;
    o.scale.setScalar(METER * DOVE_SIZE);
  }
  if (parts) {
    group.add(parts.sheet.mesh, parts.rainbow.mesh, parts.downpour.mesh);
  }

  // --- The copies of the map's models ---------------------------------------------------
  const one = (model: string, scale = 1): ModelInstance => ({ model, position: new THREE.Vector3(), yaw: 0, scale, dynamic: true, visible: false });
  // The party lists the four couples in this order. Their stand-ins
  // share models, but each leads to their own genealogy card.
  const family = () => FAMILY.map((m, partyIndex) => ({ ...one(m), partyIndex }));
  const pairs = () => PAIRS.flatMap((m) => [one(m), one(m, 0.9)]);
  const sevens = () => SEVENS.flatMap((m) => Array.from({ length: 7 }, (_, i) => one(m, 0.92 + hash(i, 4) * 0.14)));
  const cast: Record<FloodScene, ModelInstance[]> = {
    build: family(),
    animals: [...family(), ...pairs(), ...sevens(), one("donkey")],
    door: family(),
    rise: [],
    sea: [],
    ground: [],
    dove: [one("noe")],
    rainbow: [...family(), ...pairs(), ...sevens()],
  };

  // --- Standing on the ground -------------------------------------------------------------
  const frames = new Map<object, ReturnType<typeof frameAt>>();
  const frameOf = (scene: FloodScene) => {
    const spot = spotFor(scene);
    let f = frames.get(spot);
    if (!f) frames.set(spot, (f = frameAt(spot, ctx.project)));
    return f;
  };
  /** The ground as drawn, under the water too (the map stands things on the Flood's level while it is up). */
  const dry = <T>(read: () => T): T => {
    const level = flood.level;
    flood.level = null;
    const over = flood.ground;
    flood.ground = null;
    const y = read();
    flood.level = level;
    flood.ground = over;
    return y;
  };
  const stand = (x: number, z: number) => (onRange(current) ? rangeAt(x, z) : dry(() => ctx.standAt?.(x, z) ?? ctx.groundAt(x, z)));
  /** The ground the ark stands on (its middle's); at Ararat, the shelf made for it. */
  const footOf = (scene: FloodScene) => {
    const f = frameOf(scene);
    return onRange(scene) ? dry(() => ctx.groundAt(f.x, f.z)) + SHELF_OVER * METER : stand(f.x, f.z);
  };
  const onRange = (scene: FloodScene | null) => !!scene && spotFor(scene) === RIDGE;
  /** The summit's height at a world x, z, while its steps play. */
  const rangeAt = (x: number, z: number) => {
    const f = frameOf("ground");
    const [a, b] = f.own(x, z);
    return Math.max(Math.abs(a), Math.abs(b)) > RANGE_REACH ? -Infinity : shelf + rangeHeight(a, b) * METER;
  };
  let shelf = 0;
  const has = (o: ModelInstance, clip: string) => !!MODELS[o.model]?.anim?.clips[clip];
  /** One of them at x, z facing `local`, on the ground, or `y` metres over the ark's foot. */
  const put = (scene: FloodScene, o: ModelInstance, x: number, z: number, local: number, y: number | null = null, clip?: string) => {
    const f = frameOf(scene);
    const [wx, wz] = f.xz(x, z);
    o.position.set(wx, y === null ? stand(wx, wz) : footOf(scene) + y * METER, wz);
    o.yaw = f.yaw + local;
    o.visible = true;
    o.clip = clip && has(o, clip) ? { name: clip, start: 0 } : undefined;
    return o;
  };
  const facing = (x: number, z: number, tx: number, tz: number) => Math.atan2(tx - x, tz - z);
  /** On the ramp the height is its own; within the door, the deck's. Null: the ground. */
  const rampAt = (scene: FloodScene, z: number, x = 0): number | null => {
    if (Math.abs(x) > RAMP.half || z > RAMP.to) return null;
    const deck = DOOR.sill + arkPose(scene, 0).y;
    if (z <= RAMP.from) return deck;
    const f = frameOf(scene);
    const foot = (stand(...f.xz(0, RAMP.to)) - footOf(scene)) / METER;
    return mix(deck, foot, (z - RAMP.from) / (RAMP.to - RAMP.from));
  };

  const grove = GROVE.map(([, , scale]) => one("acacia", scale));
  const groveOf = (scene: FloodScene) => {
    if (onRange(scene) || scene === "sea") return EMPTY;
    grove.forEach((o, i) => put(scene, o, GROVE[i][0], GROVE[i][1], i * 1.9));
    return grove;
  };

  const placeBuild = (t: number) => {
    const [noe, wife, ...rest] = cast.build;
    const mid = (PLATFORM.from + PLATFORM.to) / 2;
    // Two men and one of their wives at the side, on the scaffold; the pot of pitch; loads to and fro.
    const pitching = t > CUES.build.pitch - 1;
    put("build", rest[0], pitching ? 9.4 : 8.6, mid - 0.4, Math.PI, PLATFORMS[0] + 0.06, "work");
    put("build", rest[2], -10.5, mid - 0.4, Math.PI, PLATFORMS[1] + 0.06, "work");
    put("build", rest[4], 13.2, mid + 0.1, Math.PI - 0.3, PLATFORMS[0] + 0.06, pitching ? "work" : "pull");
    // Noé and his wife by the beam, looking over the work.
    put("build", noe, 6.6, 23.4, Math.PI - 0.35, null, t % 9 < 4.5 ? "point" : "look");
    put("build", wife, POTS[0][0] - 1.5, POTS[0][1] + 0.3, Math.PI / 2, null, "look");
    // A woman carries to the ark and comes back for more; another hews; another at the farther pot.
    const lap = way([[10.5, 25.5], [3, 22.6]]);
    const k = (t * 0.95) % (lap.length * 2);
    const [x, z, a] = lap.go(k < lap.length ? k : lap.length * 2 - k);
    put("build", rest[1], x, z, k < lap.length ? a : a + Math.PI, null, k < lap.length ? "carry-walk" : undefined);
    put("build", rest[3], -8.4, 30.1, Math.PI, null, "work");
    put("build", rest[5], POTS[1][0] - 1.4, POTS[1][1], Math.PI / 2, null, "work");
    return cast.build;
  };

  const placeAnimals = (t: number) => {
    const list = cast.animals;
    const people = list.slice(0, 8);
    let n = 8;
    // Two by two up the ramp and in, one pair already at the door.
    PAIRS.forEach((_, i) => {
      const d = LEFT.length - 14 - i * PAIR_GAP + t * WALK;
      for (const s of [-1, 1]) {
        const o = list[n++];
        const [x, z, a] = LEFT.go(d + s * 0.25);
        if (d > LEFT.length - 1.5) {
          o.visible = false;
          continue;
        }
        const side = s * (o.model === "elephant" ? 1.35 : 1.05);
        const [px, pz] = [x + Math.cos(a) * side, z - Math.sin(a) * side];
        put("animals", o, px, pz, a, rampAt("animals", pz, px));
      }
    });
    // Seven of each, a kind behind another.
    SEVENS.forEach((_, i) => {
      for (let k = 0; k < 7; k++) {
        const o = list[n++];
        // Two, three and two abreast: all seven seen from the side.
        const [row, across] = [[0, -0.7], [0, 0.9], [1, -1.6], [1, 0.1], [1, 1.8], [2, -0.6], [2, 1]][k];
        const wide = 1.15;
        const long = 2.1;
        const [x, z, a] = RIGHT.go(42 - i * 15 - row * long - hash(k, i + 9) * 0.5 + t * WALK * 0.92);
        const side = across * wide;
        put("animals", o, x + Math.cos(a) * side, z - Math.sin(a) * side, a + (hash(k, i) - 0.5) * 0.12);
      }
    });
    // The food: sacks and baskets in from the stores, once it is told (before, they see to it there).
    const F = CUES.animals.food;
    const [noe, wife, ...rest] = people;
    // Before the pairs as they go in, then by the stores: never behind an animal.
    const told = t > F - 0.15;
    if (told) put("animals", noe, -8.4, 22.7, 2.3, null, "point");
    else put("animals", noe, 5.4, 23.4, -Math.PI / 2 - 0.5, null, t % 8 < 4 ? "look" : "point");
    if (told) put("animals", wife, -9.6, 22.3, 2);
    else put("animals", wife, 6.7, 24.2, -Math.PI / 2 - 0.4);
    rest.forEach((o, i) => {
      const walk = way([[-7.6 - (i % 3) * 0.8, 17.5 + i * 0.7], [-3.9, 25.2], [-2, 23], [-2, RAMP.from], [-2, 6]]);
      const d = (t - F + 1.4 - i * 1.05) * 1.35;
      if (i < 4 && d > 0) {
        const [x, z, a] = walk.go(d);
        if (d > walk.length - 1) o.visible = false;
        else put("animals", o, x, z, a, rampAt("animals", z, x), "carry-walk");
      } else put("animals", o, -7.6 - (i % 3) * 1.6, 15 + i * 0.95, facing(-7.6, 15 + i, -8.4, 17.6), null, i % 2 ? "carry" : "work");
    });
    put("animals", list[n++], -14.6, 19.6, 1.2);
    return list;
  };

  const placeDoor = (t: number) => {
    // The eight, just within the door: husbands and wives in two rows.
    const at: [number, number][] = [[-0.72, 9.3], [0.62, 9.35], [-2.05, 9.15], [-1.35, 7.7], [1.95, 9.1], [2.5, 7.6], [0.0, 7.55], [1.2, 7.7]];
    cast.door.forEach((o, i) => {
      const [x, z] = at[i];
      put("door", o, x, z, -x * 0.09, DOOR.sill + (z < 8.5 ? 0.42 : 0));
      if (i % 2 === 0 && i !== 0) o.scale = 1.02;
    });
    // The leaf comes over him first: his name goes with him.
    cast.door[0].visible = doorOpen("door", t) > 0.42;
    return cast.door;
  };

  const placeRainbow = (t: number) => {
    const list = cast.rainbow;
    const C = CUES.rainbow;
    const [ax, az] = ALTAR;
    // Out by families (8:18): Noé and his wife, then each son with his.
    for (let i = 0; i < 8; i++) {
      const couple = i >> 1;
      const s = i % 2 ? 1 : -1;
      // Two couples on each side of the altar, side by side as the camera sees them, none behind the fire.
      const [px, pz] = ([[-2.3, 0.9], [-3.6, 1.2], [-3.1, -1.5], [-4.4, -1.2], [2.9, 0.5], [4.2, 0.9], [3.6, -1.9], [4.9, -1.5]] as const)[i];
      const [ex, ez] = [ax + px, az + pz];
      const w = way(couple < 2 ? [[s * 0.65, 5], [s * 0.65, RAMP.to + 1], [ex, ez]] : [[s * 0.65, 5], [s * 0.65, RAMP.to + 1], [ax - 3, az - 5 + s * 0.6], [ax + 3.4, az - 4.6 + s * 0.6], [ex, ez]]);
      const d = (t - C.out + 6.2 - couple * 1.9) * 1.9 + 1;
      const o = list[i];
      if (d < 0) o.visible = false;
      else if (d < w.length) {
        const [x, z, h] = w.go(d);
        put("rainbow", o, x, z, h, rampAt("rainbow", z, x));
      } else {
        const praying = t > C.fire && t < C.bow - 0.6;
        put("rainbow", o, ex, ez, facing(ex, ez, ax, az), null, i === 0 ? (praying ? "pray" : t > C.altar - 2 && t <= C.fire ? "work" : undefined) : undefined);
      }
    }
    // The animals after them, by kinds (8:19), away down the hill to the left.
    let n = 8;
    PAIRS.forEach((_, i) => {
      const w = way([[0, 5], [0, RAMP.to + 1], [-9 - i * 2.4, 34 + i * 2], [-46 - i * 9, 58 + (i % 3) * 13]]);
      const d = (t - C.animals + 0.4 - i * 2.35) * 2.2;
      for (const s of [-1, 1]) {
        const o = list[n++];
        if (d < 0) {
          o.visible = false;
          continue;
        }
        const [x, z, a] = w.go(Math.min(d, w.length - (s > 0 ? 0 : 1.2)));
        const side = s * (o.model === "elephant" ? 1.35 : 1.05);
        const [px, pz] = [x + Math.cos(a) * side, z - Math.sin(a) * side];
        put("rainbow", o, px, pz, a, rampAt("rainbow", pz, px));
      }
    });
    // Those that came out before them, spread over the slope once they are told of.
    SEVENS.forEach((_, i) => {
      for (let k = 0; k < 7; k++) {
        const o = list[n++];
        if (t < C.altar) {
          o.visible = false;
          continue;
        }
        const a = hash(k, i + 20) * Math.PI * 2;
        put("rainbow", o, -30 - i * 15 + Math.cos(a) * 5.5, 44 + (i % 2) * 16 + Math.sin(a) * 5 + (t - C.altar) * 0.25, hash(k, i + 30) * 1.6 - 0.8);
      }
    });
    return list;
  };

  // --- The things made in code, at t -------------------------------------------------------
  const setAt = (scene: FloodScene, o: THREE.Object3D, x: number, y: number | null, z: number, local = 0) => {
    const f = frameOf(scene);
    const [wx, wz] = f.xz(x, z);
    o.position.set(wx, y === null ? stand(wx, wz) : footOf(scene) + y * METER, wz);
    o.rotation.set(0, f.yaw + local, 0);
    o.visible = true;
  };
  const ride = { y: 0, bow: 0, side: 0 };
  const placeArk = (scene: FloodScene, t: number) => {
    const f = frameOf(scene);
    const p = arkPose(scene, t);
    const [x, z] = f.xz(p.x, p.z);
    const yaw = f.yaw + p.yaw;
    // As long as she is, she only gives a little to the waves (her length: +x, a quarter turn on from the door's side).
    if (p.afloat) Object.assign(ride, layOnWaves(x, z, yaw + Math.PI / 2, ARK.long / 2, ARK.wide / 2));
    else ride.y = ride.bow = ride.side = 0;
    ark.position.set(x, footOf(scene) + (p.y + ride.y) * METER, z);
    ark.rotation.set(Math.atan(ride.side) * 0.8 + p.shudder * 0.03, yaw, Math.atan(ride.bow) + p.shudder * 0.014);
  };

  const setProps = (scene: FloodScene, t: number) => {
    for (const o of own) o.visible = false;
    group.visible = hull.visible = door.visible = true;
    placeArk(scene, t);
    // The door: open against the side while they come and go; it closes by itself.
    const D = CUES.door;
    door.rotation.y = -doorOpen(scene, t) * 2.75;
    if (parts) {
      const w = parts.wood;
      const building = scene === "build";
      w.built.value = building ? 2.4 + 12.6 * smooth(-3, 14.5, t) : 20;
      w.roof.value = building ? smooth(9, 17, t) * 1.05 : 1.1;
      w.pitch.value = building ? mix(-0.06, 0.94, smooth(CUES.build.pitch - 0.6, 24.5, t)) : 1.1;
      if (building) door.visible = t > 13;
    }
    const onLand = scene === "build" || scene === "animals" || scene === "door";
    if (onLand) setAt(scene, shade, 0, 0, 0);
    if (scene === "build") {
      setAt(scene, scaffold, 0, 0, 0);
      setAt(scene, yard, 0, 0, 0);
      setAt(scene, ramp, 0, 0, 0);
    }
    if (onRange(scene)) {
      if (range.geometry !== unmade) setAt(scene, range, 0, 0, 0);
      if (boulders.geometry !== unmade) setAt(scene, boulders, 0, 0, 0);
      if (parts) parts.dry.value = scene === "ground" ? 0 : scene === "dove" ? 0.35 : 1;
    }
    if (scene === "animals") {
      setAt(scene, ramp, 0, 0, 0);
      setAt(scene, stores, 0, 0, 0);
    }
    if (scene === "door") setAt(scene, ramp, 0, 0, 0);
    if (scene === "rainbow") {
      // Its foot on the slope.
      const base = arkPose(scene, t).y;
      setAt(scene, ramp, 0, base, 0);
      const f = frameOf(scene);
      const foot = (stand(...f.xz(0, RAMP.to)) - footOf(scene)) / METER - base;
      const lean = Math.atan2(-foot, RAMP.to - RAMP.from);
      ramp.rotation.set(0, 0, 0);
      ramp.matrixAutoUpdate = false;
      ramp.matrix
        .makeTranslation(ramp.position.x, ramp.position.y, ramp.position.z)
        .multiply(m4.makeRotationY(f.yaw))
        .multiply(m4.makeScale(METER, METER, METER))
        .multiply(m4.makeTranslation(0, DOOR.sill, RAMP.from))
        .multiply(m4.makeRotationX(lean))
        .multiply(m4.makeTranslation(0, -DOOR.sill, -RAMP.from));
      ramp.matrixWorldNeedsUpdate = true;
      // Stone by stone, the wood last (floodArk.ts makes it in that order).
      const laid = smooth(CUES.rainbow.altar - 1.6, CUES.rainbow.fire - 0.4, t);
      altar.geometry.setDrawRange(0, Math.round((laid * altar.geometry.getAttribute("position").count) / 240) * 240);
      if (laid > 0) setAt(scene, altar, ALTAR[0], null, ALTAR[1]);
    } else ramp.matrixAutoUpdate = true;
    // The springs of the deep (7:11).
    if (scene === "door") {
      const since = t - D.springs;
      if (parts) parts.force.value = since > 0 ? 1 : 0;
      springs.forEach((o, i) => {
        const [x, z, from, high] = SPRINGS[i];
        const k = smooth(from, from + 0.9, since);
        if (k <= 0) return;
        setAt(scene, o, x, null, z, i);
        const h = high * k * (0.92 + 0.08 * Math.sin(t * 5 + i * 2));
        o.scale.set(high * 1.15 * METER, h * METER, high * 1.15 * METER);
      });
    }
    // The dove.
    const dove = scene === "dove" ? doveAt(t) : null;
    if (dove) {
      const f = frameOf(scene);
      const deck = arkPose(scene, t).y;
      const at = (q: P3) => {
        const [x, z] = f.xz(q[0], q[2]);
        return new THREE.Vector3(x, footOf(scene) + (q[1] + deck) * METER, z);
      };
      const here = at(dove.at);
      let yaw = f.yaw + 0.5;
      let climb = 0;
      if (dove.flying) {
        const next = doveAt(t + 0.08);
        const then = next?.flying ? at(next.at) : null;
        const from = then ? here : at(doveAt(t - 0.08)!.at);
        const to = then ?? here;
        if (from.distanceTo(to) < 0.01) {
          yaw = Math.atan2(to.x - from.x, to.z - from.z);
          climb = Math.atan2(to.y - from.y, Math.hypot(to.x - from.x, to.z - from.z));
        }
      } else if (dove.leaf) yaw = f.yaw - 1.75; // Toward Noé.
      const lean = dove.flying ? -Math.max(-0.5, Math.min(0.5, climb)) * 0.6 : 0;
      for (const o of [doveBody, ...(dove.flying ? wings : [folded]), ...(dove.leaf ? [leaf] : [])]) {
        o.position.copy(here);
        o.rotation.set(lean, yaw, 0, "YXZ");
        o.visible = true;
      }
      const beat = dove.flying ? 0.2 + 0.75 * Math.sin(t * 17) : 0;
      wings.forEach((o, i) => (o.rotation.z = (i ? 1 : -1) * beat));
    }
  };
  const m4 = new THREE.Matrix4();

  // --- The water, the sky -------------------------------------------------------------------
  // The picture of the ground under the sheet, taken again when the ground as
  // drawn has moved (its finer tiles come in, the relief changes with the height).
  let bed = { key: "", y: NaN, at: 0 };
  const groundOf = (x: number, z: number) => (onRange(current) ? rangeAt(x, z) : dry(() => ctx.groundAt(x, z)));
  let sampling: Generator<void> | null = null;
  const setBed = (scene: FloodScene, deep: boolean) => {
    if (!parts) return;
    const metres = scene === "door" || scene === "rise" ? 1400 : scene === "ground" || scene === "dove" ? 3200 : 0;
    const f = frameOf(scene);
    const key = `${metres} ${f.x}`;
    const ridge = onRange(scene);
    const y = metres ? groundOf(f.x, f.z) : 0;
    const now = performance.now();
    if (bed.key !== key || (!ridge && Math.abs(y - bed.y) >= METER * 0.5 && now - bed.at >= 300)) {
      bed = { key, y, at: now };
      // On Ararat the shelf rises with the map but its shape never changes.
      // Sample in local metres so a change in relief between rows can't
      // leave a seam. Both the landing and the dove use this same picture.
      const heightAt = ridge ? (x: number, z: number) => rangeHeight(...f.own(x, z)) * METER : groundOf;
      sampling = parts.sheet.ground(metres ? { x: f.x, z: f.z, metres, heightAt } : null);
    }
    while (sampling) {
      if (sampling.next().done) sampling = null;
      if (deep) break;
    }
    if (ridge) parts.sheet.moveBed(y);
  };
  const setWater = (scene: FloodScene, t: number) => {
    const level = floodLevel(scene, t);
    const foot = footOf(scene);
    shelf = foot;
    flood.ground = onRange(scene) ? rangeAt : null;
    flood.level = level === null ? null : foot + level * METER;
    flood.alone = true;
    // Under metres of water nothing grows; on the open sea there is no land to draw at all.
    flood.bare = (level !== null && scene !== "door" && (scene !== "rise" || level > 9)) || onRange(scene);
    // (Nor round the summit of step 6: the map's own lies far under the water.)
    flood.over = scene === "sea" || scene === "ground" || scene === "dove";
    if (level === null) {
      setSeaWeather(null);
      return;
    }
    // The ark starts 26 m above the shelf. A direct jump needn't finish
    // every mountain and all 16,384 depth samples in the first frame.
    // Finish before the wind picks up, even after a seek or a sleeping tab.
    const deep = scene === "ground" && t < CUES.ground.wind - 0.5;
    if (scene === "ground" && (range.geometry === unmade || boulders.geometry === unmade)) {
      if (deep) furnish();
      else ready(scene);
    }
    setBed(scene, deep);
    const [wind, rough] = seaAt(scene, t);
    setSeaWeather({ wind, storm: 0, direction: 0.6, fetch: scene === "door" ? 3 : scene === "rise" ? 40 : 400, swell: scene === "sea" || scene === "ground" ? 0.4 : 0 });
    if (parts) {
      parts.sheet.silt.value = siltAt(scene, t);
      parts.sheet.storm.value = rough;
    }
  };
  let skySet = -1;
  const setSky = (scene: FloodScene | null, t = 0) => {
    const hour = scene ? HOURS[scene].reduce((h, [from, v]) => (t >= from ? v : h), 12) : -1;
    if (hour === skySet) return;
    skySet = hour;
    setCelestialOverride(hour < 0 ? null : { hour, moonDir: null });
  };
  const light: [number, number, number] = [0.2, 0.15, 0.1];
  const fill = () => light;
  let lit = false;
  // At dusk the sun is behind the ark, and Noé at his window in its shade.
  const setFill = (on: boolean) => {
    if (on === lit) return;
    lit = on;
    setStoryFill(on ? fill : null);
  };
  const bow = (scene: FloodScene | null, t: number) => {
    if (!parts) return;
    const k = scene === "rainbow" ? smooth(CUES.rainbow.bow - 0.2, CUES.rainbow.bow + 3, t) : 0;
    parts.rainbow.set(k * 0.42, sunAt(HOURS.rainbow[0][1]), 6);
  };

  // --- Only while it plays --------------------------------------------------------------------
  const out = new THREE.Vector3();
  let fired = new Set<string>();
  let lastT = 0;
  let last: [FloodScene, number] | null = null;
  const SOUNDS: Partial<Record<FloodScene, [StorySound, number, number][]>> = {
    door: [["seaOpens", CUES.door.springs, 0.4]],
    rise: [["rainWood", 11.5, 0.35]],
  };
  const live = (scene: FloodScene, t: number) => {
    for (const [name, time, volume] of SOUNDS[scene] ?? []) {
      if (t < time || fired.has(name)) continue;
      fired.add(name);
      if (t - time < 0.5) ctx.sound(name, volume);
    }
    const dt = Math.max(0, Math.min(0.1, t - lastT));
    lastT = t;
    const f = frameOf(scene);
    const at = (x: number, y: number, z: number) => {
      const [wx, wz] = f.xz(x, z);
      return out.set(wx, stand(wx, wz) + y * METER, wz);
    };
    if (scene === "build")
      for (const [x, z] of POTS) {
        if (Math.random() < dt * 12) ctx.emit("fire", at(x, 0.2, z), 1, 0.7, 0.2);
        if (Math.random() < dt * 2.2) ctx.emit("smoke", at(x, 1.5, z), 1, 0.4, 0.55);
      }
    if (scene === "door")
      SPRINGS.forEach(([x, z, from, high]) => {
        if (t < CUES.door.springs + from) return;
        if (Math.random() < dt * 14) ctx.emit("splash", at(x, high * 0.75, z), 2, 2.4, 1.5);
        if (Math.random() < dt * 8) ctx.emit("splash", at(x, 0.3, z), 2, 3.4, 1.2);
      });
    if (scene === "rainbow" && t > CUES.rainbow.fire) {
      const [x, z] = ALTAR;
      for (let i = 0; i < 2; i++) if (Math.random() < dt * 45) ctx.emit("fire", at(x, 1.35, z), 1, 0.75, 0.42);
      if (Math.random() < dt * 16) ctx.emit("smoke", at(x, 2.3, z), 1, 0.4, 0.5);
    }
  };

  // --- Who looks at what ------------------------------------------------------------------------
  const seen = new THREE.Vector3();
  const look = (who: ModelInstance[], at: THREE.Vector3 | null) => {
    for (const o of who) if (o.visible) lookAt(o, at && freeToLook(o.clip?.name) ? at : null);
  };
  const turnHeads = (scene: FloodScene, t: number, list: ModelInstance[]) => {
    if (scene === "dove") look(list, seen.copy(doveBody.position));
    else if (scene === "animals") look(list.slice(0, 2), eyesOf(list[8 + 4], seen));
    else if (scene === "rainbow") {
      if (t > CUES.rainbow.bow - 0.8) {
        // Up at the bow.
        const s = sunAt(HOURS.rainbow[0][1]);
        look(list.slice(0, 8), seen.copy(list[0].position).add(new THREE.Vector3(-s.x, 0.5, -s.z).multiplyScalar(0.05)));
      } else look(list.slice(0, 8), t > 8 ? seen.copy(altar.position).setY(altar.position.y + 2 * METER) : null);
    }
  };

  const place = (scene: FloodScene, t: number) =>
    scene === "build" ? placeBuild(t) : scene === "animals" ? placeAnimals(t) : scene === "door" ? placeDoor(t) : scene === "rainbow" ? placeRainbow(t) : scene === "dove" ? [put("dove", cast.dove[0], WINDOW.x - 0.3, ARK.wide / 2 - 0.75, 0.25, WINDOW.floor + arkPose("dove", t).y)] : [];

  const EMPTY: ModelInstance[] = [];
  const shown: Partial<Record<FloodScene, { key: string; list: ModelInstance[] }>> = {};
  let current: FloodScene | null = null;
  flood.frame = parts ? (camera) => {
    parts.sheet.frame(camera);
    parts.downpour.frame(camera);
  } : null;

  return {
    /** Its meshes, hidden until its steps (their pipelines are made ahead: scene.ts warmLater). */
    group,
    furnish,
    models: (scene: FloodScene) => [...cast[scene], ...groveOf(scene)].map((o) => o.model),
    begin(scene: FloodScene) {
      releaseLooks();
      // Only the hull and door are needed over deep water.
      ready(scene === "ground" ? "sea" : scene);
      current = scene;
      ctx.sweep?.();
      fired = new Set();
      lastT = 0;
      if (!onRange(scene)) bed.key = "";
    },
    at(scene: FloodScene, t: number, playing: boolean) {
      if (current !== scene) this.begin(scene);
      setWater(scene, t);
      setSky(scene, t);
      setFill(scene === "dove" && t >= CUES.dove.dusk);
      const all = place(scene, t);
      setProps(scene, t);
      turnHeads(scene, t, all);
      bow(scene, t);
      parts?.downpour.set(scene === "door" || scene === "rise" ? (weatherAt(scene, t).rain ?? 0) : 0);
      last = [scene, t];
      if (playing) live(scene, t);
      else lastT = t;
      // Inside, or not come out yet: neither they nor their names. The door shut, nobody is seen.
      const hidden = scene === "door" && t > CUES.door.shut + 2.6;
      const key = hidden ? "none" : all.map((o) => (o.visible ? 1 : 0)).join("");
      let s = shown[scene];
      if (s?.key !== key) shown[scene] = s = { key, list: [...(hidden ? [] : all.filter((o) => o.visible)), ...groveOf(scene)] };
      return { list: s.list, night: 0, weather: weatherAt(scene, t) };
    },
    /**
     * What the shots film (null: not one of these): "@flood" the ark's middle
     * at the water or the ground, facing out from its door; "@floodDoor" the
     * door, "@floodWindow" the window, "@floodDove" the dove, "@floodSevens" the
     * clean animals, "@floodAltar" the altar.
     */
    subject(ref: string, scene: FloodScene): Subject | null {
      const f = frameOf(scene);
      const pos = new THREE.Vector3();
      const inArk = (x: number, y: number, z: number): Subject => (t) => {
        const p = arkPose(scene, t);
        const [s, c] = [Math.sin(p.yaw), Math.cos(p.yaw)];
        const [wx, wz] = f.xz(p.x + x * c + z * s, p.z + z * c - x * s);
        return { pos: pos.set(wx, footOf(scene) + (p.y + y) * METER, wz), yaw: f.yaw + p.yaw };
      };
      const onGround = (at: (t: number) => [number, number]): Subject => (t) => {
        const [wx, wz] = f.xz(...at(t));
        return { pos: pos.set(wx, stand(wx, wz), wz), yaw: f.yaw };
      };
      // As the water lifts her the camera stays with the land, or nobody would see her rise.
      if (ref === "@flood" && scene === "rise") {
        const riding = inArk(0, 0, 0);
        return (t) => (t < RISE_CUT - 0.05 ? { pos: pos.set(f.x, footOf(scene), f.z), yaw: f.yaw } : riding(t));
      }
      if (ref === "@flood") return inArk(0, 0, 0);
      if (ref === "@floodDoor") return inArk(0, DOOR.sill, ARK.wide / 2);
      if (ref === "@floodWindow") return inArk(WINDOW.x, WINDOW.sill, ARK.wide / 2);
      if (ref === "@floodAltar") return onGround(() => ALTAR);
      if (ref === "@floodSevens") return onGround((t) => RIGHT.go(39 + t * WALK * 0.92).slice(0, 2) as [number, number]);
      if (ref === "@floodDove")
        return (t) => {
          const d = doveAt(Math.max(0, t));
          const [x, y, z] = d ? d.at : SILL;
          const [wx, wz] = f.xz(x, z);
          return { pos: pos.set(wx, footOf(scene) + (y - 0.9) * METER, wz), yaw: f.yaw };
        };
      return null;
    },
    /** A step that has ended: the ark goes on riding the waves (every frame of the living map). */
    afloat() {
      if (current && last && arkPose(...last).afloat) placeArk(...last);
    },
    clear() {
      if (!current) return;
      last = null;
      releaseLooks();
      current = null;
      group.visible = false;
      endFlood();
      setSky(null);
      setFill(false);
      bow(null, 0);
      if (parts) parts.sheet.mesh.visible = false;
      parts?.downpour.set(0);
    },
    dispose() {
      this.clear();
      flood.frame = null;
      ctx.scene.remove(group);
      for (const o of own) o.geometry.dispose();
      for (const m of [solid, shadeMaterial, feathers, leafMaterial]) m.dispose();
      if (parts) {
        parts.sheet.dispose();
        parts.rainbow.dispose();
        parts.downpour.dispose();
        for (const m of [parts.ark, parts.door, parts.plain, parts.range, parts.spring]) m.dispose();
      }
    },
  };
}
export type Flood = ReturnType<typeof createFlood>;
