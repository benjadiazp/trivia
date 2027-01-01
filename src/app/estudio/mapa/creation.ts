// The world before Adán: the creative days of Génesis 1, as states of the
// map blended over time. Loaded only when the timeline goes back past Adán
// (scene.ts imports it then), so the normal map pays nothing for it.
//
// What the sources say (Perspicacia «Creación» and «Día»; ¡Despertad! 2021
// núm. 3; see plans/estudio.md, "Creation") and what is illustration:
// - Génesis 1:2: a dark, formless earth, covered by a watery deep, wrapped in
//   cloud (Job 38:9; Salmo 104:6, "the waters stood above the mountains").
// - Day 1: diffuse light through the cloud cover; day and night.
// - Day 2: the expanse: the waters below parted from the vapour above; clear
//   air under a cloud ceiling.
// - Day 3: dry land appears (the deep goes down to the seas: Salmo 104:8),
//   then grass, plants and trees. The volcanoes are illustration: the Bible
//   doesn't mention them, but the basalt of Basán (Golán, Haurán) is real
//   volcanic rock, so they erupt where lava once flowed.
// - Day 4: the cloud cover clears to a blue sky: the sun, moon and stars,
//   made "in the beginning", are now seen from the earth.
// - Day 5: life in the sea, among them great sea creatures, and flying
//   creatures. Day 6: land animals. Dinosaurs aren't named in the Bible;
//   they fit the creatures of days 5 and 6. Their kinds, looks and places
//   here are illustration (museum reconstructions).
// - The end of day 6: Adán and Eva in Edén, which is dated history (4026
//   a.E.C.): the garden stands near its traditional site until the Flood.
//
// Stages: 0 the beginning, 1 to 6.99 the days (years.mjs), 7 Adán onward.
// Everything here is a pure function of the stage (`lookAt`), so scrubbing
// the timeline shows any moment, and a story step plays from one stage to
// the next. Only stock three.js materials (no shader patches), so the
// WebGPU renderer draws them as they are.
import * as THREE from "three";
import { createMeadow, EDEN_RIVER, shoreOf } from "./meadow";
import { METER } from "./units";
import { MODELS, type ModelInstance } from "./models";
import { storyUniforms } from "./life";
import { moonAt, setCelestialOverride, setStoryFill, setStoryWeather } from "./sky";
import { drawnSea, setSeaWeather } from "./water";
import type { VfxKind } from "./vfx";
import type { Levels, StorySound } from "./ambience";

export type CreationContext = {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  target: () => THREE.Vector3;
  project: (lat: number, lon: number) => [number, number];
  /** The ground's height in metres (sea floor below 0). */
  heightAt: (lat: number, lon: number) => number;
  isWater: (lat: number, lon: number) => boolean;
  /** The ground as drawn, at a world x, z. */
  groundAt: (x: number, z: number) => number;
  /** World y of a height in metres, as the terrain is drawn now. */
  yOf: (metres: number) => number;
  /** The map's extent in world units: x0, z0, x1, z1. */
  box: [number, number, number, number];
  emit: (kind: VfxKind, at: THREE.Vector3, count: number, spread?: number, scale?: number) => void;
  sound: (name: StorySound, volume?: number) => void;
};

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const sm = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

// The watery deep of Génesis 1:2 stands above the highest mountains of the
// map (Ararat, some 5,100 m), then goes down to the seas on the third day.
const DEEP = 5600;

/** The world at a stage: 0 the beginning ... 7 Adán (and after). */
export function lookAt(s: number) {
  const before = s < 7 ? 1 : 0;
  // Day 4: a night under the clear sky, with the moon and the stars.
  const night4 = 0.85 * sm(4.45, 4.55, s) * (1 - sm(4.8, 4.9, s));
  const sea = s < 3 ? DEEP : DEEP * Math.pow(1 - sm(3.0, 3.35, s), 1.6);
  return {
    /** Darkness: Génesis 1:2, and the night of day 4. */
    gloom: (0.8 * (1 - sm(1.0, 1.5, s)) + night4) * before,
    /** The grey cloud cover over everything, until day 4. */
    overcast: (1 - sm(4.0, 4.35, s)) * before,
    /** Mist down to the water, until the expanse of day 2. */
    mist: (1 - sm(2.0, 2.4, s)) * before,
    /** The deep's level in metres, while it stands above the seas. */
    sea: sea > 1 && before ? sea : null,
    /** The eruptions of the third day (illustration). */
    volcano: sm(3.38, 3.46, s) * (1 - sm(3.62, 3.7, s)),
    /** Bare rock, before the plants. */
    barren: (1 - sm(3.5, 3.85, s)) * before,
    /** Grass, flowers and trees. */
    plants: s >= 3.7,
    /** Birds and pterosaurs, sea creatures (day 5); land animals (day 6). */
    flying: s >= 5.15 && s < 7,
    birds: s >= 5.15,
    swimming: s >= 5.05 && s < 7,
    land: s >= 6.05 && s < 7,
    /** The storm over the deep, heard. */
    storm: (1 - sm(2.0, 2.6, s)) * before,
  };
}
export type CreationLook = ReturnType<typeof lookAt>;

// --- Where things are ----------------------------------------------------------

/** Where the sixth day's step looks (journeys.json), in the valley of Jezreel. */
const SIXTH = { lat: 32.603, lon: 35.302, radius: 620, near: 25 };
/** Where the third day's step looks: in the same valley, beside the sixth's. */
const THIRD = { lat: 32.5985, lon: 35.3095, radius: 450, near: 5 };
/** Where the fifth day's step looks, off Carmel. */
const FIFTH = { lat: 32.787, lon: 34.935 };
/** The view this near (its distance, as drawn), the herds of `close` are there. */
const CLOSE = 420 * METER;

// "Árboles frutales [...] según su género" (Génesis 1:11, 12): figs, olives,
// date palms and vines, those the Bible names most, before the camera; where
// each stands is ours. Metres from the middle of THIRD; of the model's size.
const ORCHARD: [model: string, east: number, north: number, scale: number][] = [
  ["sycamore-fig", -8, 7, 0.62], ["olive-tree", 4.5, 5, 0.85], ["date-palm", 11, 13, 0.85], ["grapevine", 0.5, -6, 1], ["grapevine", 5.5, -7.5, 0.95], ["date-palm", -1, 19, 1], ["olive-tree", -16, 17, 1],
  ["sycamore-fig", 20, 24, 0.9], ["olive-tree", 6, 28, 1], ["date-palm", 15, 17, 0.7], ["sycamore-fig", -12, 36, 1], ["olive-tree", 32, 38, 1.05], ["date-palm", -27, 33, 1], ["date-palm", -23, 38, 0.8],
  ["shrub", -4, -4, 0.8], ["shrub", 12, 1, 0.9], ["shrub", -13, 2, 1], ["shrub", 17, 10, 0.9], ["papyrus", -5.5, 15, 0.5],
];

// The volcanic fields of the region, where basalt shows that lava flowed:
// the Golán and the Haurán (Basán; Jebel el-Druze), and the great volcanoes
// of eastern Turkey. The vents are the highest points of each field.
const FIELDS: { lat: [number, number]; lon: [number, number]; vents: number }[] = [
  { lat: [32.85, 33.16], lon: [35.7, 35.92], vents: 3 }, // Golán (south of the Hermón)
  { lat: [32.45, 32.85], lon: [36.45, 36.85], vents: 2 }, // Haurán (Jebel el-Druze)
  { lat: [39.6, 39.8], lon: [44.15, 44.45], vents: 1 }, // Ararat
  { lat: [38.85, 39.0], lon: [42.7, 42.95], vents: 1 }, // Süphan, north of Lake Van
  { lat: [38.55, 38.75], lon: [42.1, 42.35], vents: 1 }, // Nemrut, west of Lake Van
];

type Herd = { model: string; lat: number; lon: number; count: number; kind: "land" | "sea" | "air"; radius: number; speed: number; close?: true };
// Illustration: herds where the land is open and watered (the valleys of
// Jezreel and Hula, the Golán's plateau), sea creatures off the coast of
// Carmel and Jope, pterosaurs over the coast.
const HERDS: Herd[] = [
  // Where the sixth day's step looks, from near (`close`: at their own size
  // only, on the meadow of SIXTH). Animals of the kinds the account tells
  // apart, domestic and wild (Génesis 1:24, 25), those one knows nearest and
  // the dinosaurs beyond them. That they lived at once is not said.
  ...([
    ["sheep", 7, -31, 6, 2.6], ["goat", 17, -19, 4, 2.6], ["ox", -1, -12, 4, 4.5], ["deer", 26, 0, 4, 4.5], ["zebra", 8, 12, 4, 5], ["lion", 31, 15, 2, 3], ["elephant", 15, 38, 4, 8], ["giraffe", 36, 42, 3, 7],
    ["sauropod", 34, 125, 3, 22], ["ceratopsian", 80, 95, 4, 14], ["stegosaur", -12, 90, 3, 14],
  ] as const).map(([model, east, north, count, radius]): Herd => ({ model, lat: SIXTH.lat + north / 110_900, lon: SIXTH.lon + east / 93_800, count, kind: "land", radius, speed: model === "sauropod" ? 0.5 : 0.22, close: true })),
  // The valley of Jezreel, where the sixth day's view looks.
  { model: "sauropod", lat: 32.607, lon: 35.312, count: 5, kind: "land", radius: 350, speed: 1.0 },
  { model: "ceratopsian", lat: 32.597, lon: 35.296, count: 8, kind: "land", radius: 250, speed: 0.8 },
  { model: "stegosaur", lat: 32.609, lon: 35.293, count: 4, kind: "land", radius: 200, speed: 0.6 },
  { model: "theropod", lat: 32.598, lon: 35.305, count: 2, kind: "land", radius: 600, speed: 1.5 },
  // The Hula valley and the Golán.
  { model: "sauropod", lat: 33.08, lon: 35.6, count: 4, kind: "land", radius: 500, speed: 1.0 },
  { model: "ceratopsian", lat: 32.95, lon: 35.78, count: 6, kind: "land", radius: 400, speed: 0.9 },
  { model: "theropod", lat: 32.98, lon: 35.73, count: 1, kind: "land", radius: 900, speed: 1.5 },
  // Off Carmel, where the fifth day's view looks, and off Jope.
  { model: "plesiosaur", lat: 32.79, lon: 34.93, count: 4, kind: "sea", radius: 500, speed: 2.0 },
  { model: "plesiosaur", lat: 32.08, lon: 34.69, count: 3, kind: "sea", radius: 800, speed: 2.0 },
  { model: "pterosaur", lat: 32.775, lon: 34.95, count: 7, kind: "air", radius: 700, speed: 11 },
  { model: "pterosaur", lat: 32.88, lon: 34.98, count: 5, kind: "air", radius: 1000, speed: 10 },
];
// Which way each model faces, if not +z (radians), found in the workbench.
const FACING: Record<string, number> = {};
// Sizes are true up close; from afar all of them grow by the same factor,
// so they stay readable and keep their sizes relative to each other.
const READABLE = 12 * METER;

// The trees of the third day, around the places the story shows, and of
// the garden of Edén near its traditional site (Perspicacia, «Edén»).
const GROVES = [
  { lat: 32.75, lon: 35.45, r: 0.05, n: 160 },
  { lat: 32.6, lon: 35.3, r: 0.06, n: 160 },
  { lat: 32.95, lon: 35.75, r: 0.05, n: 100 },
  { lat: 32.78, lon: 34.98, r: 0.04, n: 90 },
  // At the edge of the sixth day's meadow.
  { lat: SIXTH.lat + 0.003, lon: SIXTH.lon + 0.0008, r: 0.0019, n: 16 },
];
// Close enough together (r in degrees: ~1 km across) that they read as one
// green garden, with glades between them (`glade`) and its river (meadow.ts).
const EDEN = { lat: 38.25, lon: 42.45, r: 0.0052, n: 600 };
const glade = (east: number, north: number) => Math.sin(east * 0.021 + 1.3 * Math.sin(north * 0.017)) + Math.sin(north * 0.026 + 0.8) > 0.55 || Math.hypot(east - 8, north + 20) < 76;
// "Todos los animales domésticos, las aves y las bestias del campo" were
// brought to Adán (Génesis 2:19, 20), and green plants were their food (1:30):
// they are together, and none hunts. Metres from the middle; how many; how far apart.
const EDEN_ANIMALS: [model: string, east: number, north: number, count: number, apart: number][] = [
  ["deer", -4, -46, 3, 3.6], ["sheep", 15, -52, 5, 2.4], ["lion", 19, -34, 2, 3], ["ox", 36, -30, 3, 4.5], ["elephant", 21, 16, 3, 8], ["giraffe", -2, 44, 3, 7],
  ["zebra", -13, -8, 4, 4.5], ["horse", 70, 40, 3, 7], ["ostrich", 6, -16, 2, 5], ["bear", -80, 20, 2, 5], ["deer", -110, 60, 4, 9], ["camel", 120, 0, 3, 8],
];

// "Todo árbol deseable a la vista y bueno para comer" (Génesis 2:9): fruit
// trees about the man and the woman; where each stands is ours.
const EDEN_TREES: [model: string, east: number, north: number, scale: number][] = [
  ["sycamore-fig", -13, 17, 0.62], ["olive-tree", 10, 12, 0.9], ["date-palm", -4, 27, 0.9], ["date-palm", 3, 31, 0.75], ["sycamore-fig", 19, 26, 0.7], ["grapevine", -8, 5, 1], ["grapevine", 8, 4, 1], ["olive-tree", -22, 10, 1],
];

/** Seeded random numbers, so every visit shows the same world. */
const random = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

// --- Pictures made in code --------------------------------------------------------

/** Ripples for the deep: a tiling normal map from a few crossing waves. */
function waveNormals() {
  const S = 128;
  const data = new Uint8Array(S * S * 4);
  const waves = [
    [1, 0, 0.9],
    [0, 2, 0.6],
    [3, 1, 0.35],
    [-2, 3, 0.3],
    [5, -4, 0.15],
  ];
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      let dx = 0;
      let dy = 0;
      for (const [kx, ky, a] of waves) {
        const ph = ((kx * x + ky * y) / S) * Math.PI * 2;
        dx += Math.cos(ph) * kx * a * 0.18;
        dy += Math.cos(ph) * ky * a * 0.18;
      }
      const n = new THREE.Vector3(-dx, -dy, 1).normalize();
      const o = (y * S + x) * 4;
      data[o] = (n.x * 0.5 + 0.5) * 255;
      data[o + 1] = (n.y * 0.5 + 0.5) * 255;
      data[o + 2] = (n.z * 0.5 + 0.5) * 255;
      data[o + 3] = 255;
    }
  const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** The underside of the cloud cover: soft grey lumps. */
function cloudPicture() {
  const S = 256;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = S;
  const g = canvas.getContext("2d")!;
  g.fillStyle = "#9a9fa5";
  g.fillRect(0, 0, S, S);
  const rnd = random(7);
  for (let i = 0; i < 220; i++) {
    const x = rnd() * S;
    const y = rnd() * S;
    const r = 10 + rnd() * 40;
    const light = rnd() < 0.5;
    // Drawn on all four sides, so the picture tiles.
    for (const [ox, oy] of [
      [0, 0],
      [S, 0],
      [-S, 0],
      [0, S],
      [0, -S],
    ]) {
      const grad = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
      grad.addColorStop(0, light ? "rgba(205,208,212,0.35)" : "rgba(80,86,94,0.3)");
      grad.addColorStop(1, "rgba(128,128,128,0)");
      g.fillStyle = grad;
      g.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
    }
  }
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** A soft round glare. */
function glowPicture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, "rgba(255, 255, 255, 1)");
  r.addColorStop(0.15, "rgba(255, 255, 255, 0.55)");
  r.addColorStop(0.45, "rgba(255, 255, 255, 0.14)");
  r.addColorStop(1, "rgba(255, 255, 255, 0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

/** Lava's crust: dark plates with glowing cracks between them, repeating down the flow. */
function lavaPicture() {
  const W = 128;
  const H = 256;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  const rnd = random(77);
  const seeds = Array.from({ length: 150 }, () => [rnd() * W, rnd() * H, 0.7 + rnd() * 0.6]);
  const image = g.createImageData(W, H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      // How near a crack is: the two nearest plates' middles equally far.
      let a = Infinity;
      let b = Infinity;
      for (const [sx, sy, k] of seeds) {
        const dy = Math.min(Math.abs(y - sy), H - Math.abs(y - sy)) * 0.7;
        const d = Math.hypot(x - sx, dy) * k;
        if (d < a) [a, b] = [d, a];
        else if (d < b) b = d;
      }
      // The middle of the flow, faster, is the most broken.
      const middle = 1 - Math.abs(x / W - 0.5) * 2;
      const crack = Math.max(0, 1 - (b - a) / (1.2 + 5 * middle * middle));
      const n = (y * W + x) * 4;
      // Under the crust in the middle it still glows a dull red.
      const dull = 70 * middle * middle;
      image.data[n] = Math.min(255, 26 + dull + 221 * Math.sqrt(crack));
      image.data[n + 1] = 18 + dull * 0.12 + 170 * crack * crack;
      image.data[n + 2] = 20 + 60 * crack ** 4;
      image.data[n + 3] = 255;
    }
  g.putImageData(image, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

// --- The module --------------------------------------------------------------------

export function createCreation(ctx: CreationContext) {
  const group = new THREE.Group();
  ctx.scene.add(group);
  const [bx0, bz0, bx1, bz1] = ctx.box;

  // The deep: one wide surface over the whole map, lit like the models.
  const normals = waveNormals();
  // Before dry land appears there is no coast at the atlas boundary.
  // Extend past the widest view in whole wave tiles to preserve the
  // pattern over the map itself.
  const wave = 6000 * METER;
  const margin = 2400 * wave;
  const width = bx1 - bx0 + 2 * margin;
  const depth = bz1 - bz0 + 2 * margin;
  normals.repeat.set(width / wave, depth / wave);
  const deepMaterial = new THREE.MeshStandardMaterial({ color: "#123845", roughness: 0.3, metalness: 0.05, normalMap: normals, normalScale: new THREE.Vector2(0.3, 0.3) });
  const deep = new THREE.Mesh(new THREE.PlaneGeometry(width, depth).rotateX(-Math.PI / 2), deepMaterial);
  deep.position.set((bx0 + bx1) / 2, 0, (bz0 + bz1) / 2);
  deep.renderOrder = 1;
  deep.visible = false;
  group.add(deep);

  // The cloud ceiling, always over the camera: seen when looking toward the
  // horizon, the sky's own grey above.
  const cloudTexture = cloudPicture();
  cloudTexture.repeat.set(60, 60);
  const ceilingMaterial = new THREE.MeshBasicMaterial({ map: cloudTexture, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true });
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(Math.PI / 2), ceilingMaterial);
  ceiling.visible = false;
  ceiling.renderOrder = 2;
  group.add(ceiling);

  // Volcanoes: found on first use.
  type Vent = { at: THREE.Vector3; lat: number; lon: number; carry: Record<string, number>; glow: THREE.Sprite };
  let vents: Vent[] | null = null;
  // The glare over a vent: soft, brightest in the middle (a plain ball of colour looked solid).
  const glowTexture = glowPicture();
  const glowMaterial = new THREE.SpriteMaterial({ map: glowTexture, color: "#ff6a1a", transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: true });
  // The lava running down from each vent: a ribbon over the ground along the
  // steepest way down, a dark crust broken by glowing cracks that drifts
  // slowly downhill. It runs out as the eruption grows and dims as it ends.
  const LAVA_STEP = 70; // metres
  const LAVA_STEPS = 80;
  const LAVA_ACROSS = [-1, -0.7, -0.3, 0.3, 0.7, 1];
  const lavaTexture = lavaPicture();
  const lavaMaterial = new THREE.MeshBasicMaterial({ map: lavaTexture, vertexColors: true, transparent: true, depthWrite: false, fog: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  // Brighter than what is round it (the post-processing's glow, webgpu/post.ts).
  lavaMaterial.userData.glow = 0.6;
  let lava: THREE.Mesh[] | null = null;
  // Each vent's cone, heaped up by what it throws out (the vents are only the
  // highest points of old, worn fields: without it the lava came out of a
  // plain hill). An illustration: some 420 m high, its crater open at the top.
  const CONE = { height: 420, base: 1500, rim: 150, crater: 110 };
  const CONE_RINGS = 30;
  const CONE_SIDES = 84;
  /** How high the cone stands over the ground `r` metres from its vent, on the side `a`. */
  const coneAt = (r: number, a: number) => {
    const { height, base, rim, crater } = CONE;
    if (r >= base) return 0;
    // Steep under the rim, easing out at its foot; its rim uneven, gullies down its sides.
    const uneven = 1 + 0.07 * Math.sin(a * 2 + 1) + 0.04 * Math.sin(a * 5);
    const out = Math.max(0, (r - rim) / (base - rim));
    const side = Math.pow(1 - out, 1.7) * uneven;
    const gully = 16 * Math.sin(a * 13 + Math.sin(a * 3) * 2) * Math.sin(Math.PI * Math.min(1, out * 1.3));
    return Math.max(0, height * side + gully - (r < rim ? crater * (1 - (r / rim) ** 2) : 0));
  };
  let ventsXZ: [number, number][] = [];
  /** The ground with the cones on it. A metre up is drawn as high as the relief has it now. */
  const heaped = (x: number, z: number) => {
    let h = 0;
    for (const [vx, vz] of ventsXZ) {
      const r = Math.hypot(x - vx, z - vz) / METER;
      if (r < CONE.base) h = Math.max(h, coneAt(r, Math.atan2(z - vz, x - vx)));
    }
    return ctx.groundAt(x, z) + (h * ctx.yOf(1000)) / 1000;
  };
  const coneMaterial = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, fog: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  let cones: THREE.Mesh[] | null = null;
  const coneGeometry = (vent: Vent) => {
    const [vx, vz] = ctx.project(vent.lat, vent.lon);
    const pos: number[] = [0, heaped(vx, vz), 0];
    const col: number[] = [0.5, 0.12, 0.04, 1];
    const idx: number[] = [];
    for (let i = 1; i <= CONE_RINGS; i++) {
      // Closer together at the crater, where it bends most.
      const r = CONE.base * Math.pow(i / CONE_RINGS, 1.6);
      for (let k = 0; k < CONE_SIDES; k++) {
        const a = (k / CONE_SIDES) * Math.PI * 2;
        const x = Math.cos(a) * r * METER;
        const z = Math.sin(a) * r * METER;
        pos.push(x, heaped(vx + x, vz + z), z);
        // Black cinder, rust-red round the rim where the heat burnt it; streaked down its sides.
        const rust = Math.max(0, 1 - Math.abs(r - CONE.rim) / 260) * 0.9;
        const streak = 0.8 + 0.25 * Math.sin(a * 13 + Math.sin(a * 3) * 2) + 0.12 * Math.sin(a * 31 + i);
        const hot = r < CONE.rim * 0.8 ? 0.35 : 0;
        col.push((0.05 + 0.13 * rust + hot) * streak, (0.045 + 0.03 * rust + hot * 0.2) * streak, (0.042 + 0.005 * rust) * streak, Math.min(1, (1 - r / CONE.base) * 2.4));
        const q = 1 + (i - 1) * CONE_SIDES;
        const next = (k + 1) % CONE_SIDES;
        if (i === 1) idx.push(0, q + next, q + k);
        else idx.push(q + k - CONE_SIDES, q + next - CONE_SIDES, q + k, q + next - CONE_SIDES, q + next, q + k);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 4));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  };
  const makeCones = (from: Vent[]) => {
    ventsXZ = from.map((v) => ctx.project(v.lat, v.lon));
    return from.map((vent, i) => {
      const mesh = new THREE.Mesh(coneGeometry(vent), coneMaterial);
      mesh.position.set(ventsXZ[i][0], 0, ventsXZ[i][1]);
      group.add(mesh);
      return mesh;
    });
  };
  const lavaGeometry = (vent: { lat: number; lon: number }, turn: number) => {
    const [vx, vz] = ctx.project(vent.lat, vent.lon);
    const line: [number, number][] = [[vx, vz]];
    let x = vx;
    let z = vz;
    let heading = turn;
    for (let i = 1; i < LAVA_STEPS; i++) {
      // The lowest of the ways ahead, turning no more than some 60° a step.
      let best = Infinity;
      let way = heading;
      for (let k = -4; k <= 4; k++) {
        const a = heading + k * 0.26;
        const h = heaped(x + Math.cos(a) * LAVA_STEP * METER, z + Math.sin(a) * LAVA_STEP * METER) + Math.abs(k) * 0.4 * METER;
        if (h < best) [best, way] = [h, a];
      }
      // It pools in a hollow: no more than a little way up out of it (but over the crater's rim).
      if (i > 5 && best > heaped(x, z) + 6 * METER) break;
      heading = way;
      x += Math.cos(way) * LAVA_STEP * METER;
      z += Math.sin(way) * LAVA_STEP * METER;
      // Back upon itself: it has filled a hollow.
      if (line.slice(0, -5).some(([px, pz]) => Math.hypot(px - x, pz - z) < 230 * METER)) break;
      line.push([x, z]);
    }
    // The steps' sharp turns rounded.
    for (let pass = 0; pass < 4; pass++)
      for (let i = line.length - 2; i > 0; i--) line[i] = [(line[i - 1][0] + 2 * line[i][0] + line[i + 1][0]) / 4, (line[i - 1][1] + 2 * line[i][1] + line[i + 1][1]) / 4];
    const pos: number[] = [];
    const col: number[] = [];
    const uvs: number[] = [];
    const idx: number[] = [];
    const n = LAVA_ACROSS.length;
    line.forEach(([px, pz], i) => {
      const [ax, az] = line[Math.max(0, i - 2)];
      const [bx, bz] = line[Math.min(line.length - 1, i + 2)];
      const len = Math.hypot(bx - ax, bz - az) || 1;
      const u = i / Math.max(1, line.length - 1);
      const half = (35 + 75 * u + 14 * Math.sin(i * 0.9 + turn * 5)) * METER * (i > line.length - 5 ? Math.sqrt((line.length - 1 - i + 0.2) / 4.2) : 1);
      LAVA_ACROSS.forEach((o, k) => {
        const x = px - ((bz - az) / len) * o * half;
        const z = pz + ((bx - ax) / len) * o * half;
        pos.push(x, heaped(x, z) + 7 * METER, z);
        uvs.push(o * 0.5 + 0.5, (i * LAVA_STEP) / 420);
        // White-hot at the vent, redder and darker down the slope; its edges fade out.
        // Hottest in the middle, where it runs; crusted over toward its sides.
        const hot = (1.5 - 0.85 * u) * (Math.abs(o) < 0.5 ? 1 : Math.abs(o) < 0.8 ? 0.55 : 0.25);
        col.push(hot, hot * (1 - 0.35 * u), hot * (1 - 0.5 * u), Math.abs(o) === 1 ? 0 : 1);
        if (i && k) {
          const q = i * n + k;
          idx.push(q - n - 1, q - n, q - 1, q - 1, q - n, q);
        }
      });
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 4));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(idx);
    return g;
  };
  const makeLava = (from: Vent[]) =>
    from.flatMap((vent, k) =>
      [0.6, 3.4].map((turn, j) => {
        const mesh = new THREE.Mesh(lavaGeometry(vent, turn + k * 1.9 + j * 0.3), lavaMaterial);
        mesh.renderOrder = 1;
        group.add(mesh);
        return mesh;
      })
    );
  const dropLava = () => {
    for (const m of cones ?? []) {
      group.remove(m);
      m.geometry.dispose();
    }
    cones = null;
    for (const m of lava ?? []) {
      group.remove(m);
      m.geometry.dispose();
    }
    lava = null;
  };
  const findVents = () => {
    const list: Vent[] = [];
    for (const f of FIELDS) {
      const peaks: { lat: number; lon: number; h: number }[] = [];
      for (let lat = f.lat[0]; lat <= f.lat[1]; lat += 0.01)
        for (let lon = f.lon[0]; lon <= f.lon[1]; lon += 0.01) {
          const h = ctx.heightAt(lat, lon);
          let top = true;
          for (const [a, b] of [
            [0.02, 0],
            [-0.02, 0],
            [0, 0.02],
            [0, -0.02],
          ])
            if (ctx.heightAt(lat + a, lon + b) > h) top = false;
          if (top && h > 0) peaks.push({ lat, lon, h });
        }
      peaks.sort((a, b) => b.h - a.h);
      const chosen: typeof peaks = [];
      for (const p of peaks) if (chosen.length < f.vents && chosen.every((c) => Math.hypot(c.lat - p.lat, c.lon - p.lon) > 0.08)) chosen.push(p);
      for (const p of chosen) {
        const glow = new THREE.Sprite(glowMaterial);
        glow.visible = false;
        group.add(glow);
        list.push({ at: new THREE.Vector3(), lat: p.lat, lon: p.lon, carry: {}, glow });
      }
    }
    return list;
  };

  // Animals, placed once; their copies are moved every frame.
  type Member = { inst: ModelInstance; herd: Herd; home: [number, number]; ox: number; oz: number; phase: number; len: number };
  let members: Member[] | null = null;
  const makeMembers = () => {
    const list: Member[] = [];
    HERDS.forEach((h, k) => {
      if (!MODELS[h.model]) return;
      const rnd = random(101 + k * 37);
      const len = Math.max(...MODELS[h.model].meters);
      for (let i = 0; i < h.count; i++) {
        // Loose, as a herd grazes: a few lengths apart.
        const a = rnd() * Math.PI * 2;
        const r = Math.sqrt(rnd()) * (h.kind === "air" ? 3 : h.close && len < 6 ? 3.4 : 2.2);
        list.push({
          inst: { model: h.model, position: new THREE.Vector3(), yaw: 0, scale: 1, dynamic: true },
          herd: h,
          home: ctx.project(h.lat, h.lon),
          ox: Math.cos(a) * r,
          oz: Math.sin(a) * r,
          phase: rnd() * Math.PI * 2,
          len,
        });
      }
    });
    return list;
  };

  // Trees: the third day's groves and Edén's garden.
  let groves: ModelInstance[] | null = null;
  let garden: ModelInstance[] | null = null;
  let footing = Infinity;
  let edenLand: ReturnType<typeof createMeadow> | null = null;
  let sixthLand: ReturnType<typeof createMeadow> | null = null;
  // The third day's meadow, its trees growing with the stage, and the fruit on the nearest.
  let thirdLand: ReturnType<typeof createMeadow> | null = null;
  type Sapling = { inst: ModelInstance; full: number; late: number };
  let orchard: Sapling[] | null = null;
  const makeOrchard = () => {
    const [ox, oz] = ctx.project(THIRD.lat, THIRD.lon);
    const rnd = random(311);
    const list: Sapling[] = [];
    const add = (model: string, east: number, north: number, full: number) => {
      if (!MODELS[model]) return;
      list.push({ inst: { model, position: new THREE.Vector3(ox + east * METER, 0, oz - north * METER), yaw: rnd() * Math.PI * 2, scale: full, dynamic: true }, full, late: Math.min(0.09, Math.hypot(east, north) * 0.0009 + rnd() * 0.03) });
    };
    for (const [model, east, north, full] of ORCHARD) add(model, east, north, full);
    // More of them beyond, thicker the farther (a wood at the back).
    for (let i = 0; i < 90; i++) {
      const [a, r] = [(rnd() - 0.5) * 2.2, 48 + 210 * rnd() ** 0.8];
      add(["sycamore-fig", "olive-tree", "date-palm", "olive-tree", "shrub"][Math.floor(rnd() * 5)], Math.sin(a) * r, Math.cos(a) * r, 0.8 + 0.4 * rnd());
    }
    return list;
  };
  const fruitGeometry = new THREE.IcosahedronGeometry(1, 1);
  const fruitMaterial = new THREE.MeshLambertMaterial();
  let fruit: THREE.InstancedMesh | null = null;
  let gardenTrees: Sapling[] = [];
  let gardenFruit: THREE.InstancedMesh | null = null;
  const FRUIT: Record<string, string> = { "sycamore-fig": "#c2632f", "olive-tree": "#4c4a5e" };
  const makeFruit = (from: Sapling[]) => {
    const bearing = from.filter((s) => FRUIT[s.inst.model]);
    const EACH = 90;
    const mesh = new THREE.InstancedMesh(fruitGeometry, fruitMaterial, bearing.length * EACH);
    const rnd = random(59);
    const put = new THREE.Object3D();
    const colour = new THREE.Color();
    bearing.forEach(({ inst, full }, k) => {
      const [w, h, d] = MODELS[inst.model].meters;
      for (let i = 0; i < EACH; i++) {
        // On the crown's outside, more of it low, where it hangs.
        const a = rnd() * Math.PI * 2;
        const up = -0.75 + 1.3 * rnd();
        const out = Math.sqrt(1 - up * up) * (0.86 + 0.08 * rnd());
        put.position.set(inst.position.x + Math.cos(a) * out * w * 0.44 * full * METER, inst.position.y + (0.63 + up * 0.32) * h * full * METER, inst.position.z + Math.sin(a) * out * d * 0.44 * full * METER);
        put.scale.setScalar((inst.model === "olive-tree" ? 0.045 : 0.075) * (0.8 + 0.4 * rnd()) * METER);
        put.updateMatrix();
        mesh.setMatrixAt(k * EACH + i, put.matrix);
        mesh.setColorAt(k * EACH + i, colour.set(FRUIT[inst.model]).multiplyScalar(0.8 + 0.5 * rnd()));
      }
    });
    mesh.computeBoundingSphere();
    return mesh;
  };

  // The fifth day before the camera: a plesiosaur at the surface, dolphins
  // leaping, a whale beyond, pterosaurs low over them. By the clock since the
  // step began, so that each viewing shows them alike. (Metres from FIFTH.)
  type Swimmer = { inst: ModelInstance; at: (t: number, up: number) => void };
  let shoal: { sea: Swimmer[]; air: Swimmer[] } | null = null;
  const makeShoal = () => {
    const [ox, oz] = ctx.project(FIFTH.lat, FIFTH.lon);
    const make = (model: string, scale: number, move: (t: number, up: number) => [east: number, north: number, height: number, heading: number, tilt?: [number, number]]): Swimmer[] => {
      if (!MODELS[model]) return [];
      const inst: ModelInstance = { model, position: new THREE.Vector3(), yaw: 0, scale, dynamic: true, tilt: [0, 0] };
      return [{ inst, at: (t, up) => {
        const [east, north, height, heading, tilt] = move(t, up);
        const [x, z] = [ox + east * METER, oz - north * METER];
        // What swims goes up and down with the waves.
        const wave = height < 3 ? (drawnSea.heightAt?.(x, z) ?? 0) * 0.8 : 0;
        inst.position.set(x, (height + wave) * METER, z);
        // (A model looks to +z, the south; `heading` from the north toward the east.)
        inst.yaw = Math.PI - heading + (FACING[model] ?? 0);
        inst.tilt![0] = tilt?.[0] ?? 0;
        inst.tilt![1] = tilt?.[1] ?? 0;
      } }];
    };
    const round = (east: number, north: number, r: number, speed: number, from: number, deep: number) => (t: number, up: number): [number, number, number, number] => {
      const a = from + (t * speed) / r;
      return [east + Math.sin(a) * r, north + Math.cos(a) * r, deep + 0.18 * Math.sin(t * 0.9 + from) - 5 * (1 - up), a + Math.PI / 2];
    };
    const leap = (k: number) => (t: number, up: number): [number, number, number, number, [number, number]] => {
      const T = 3.9;
      const u = (((t + k * 1.3) % T) + T) % T / 1.15;
      const east = ((((t * 3.4 + k * 5 + 4) % 60) + 60) % 60) - 30;
      const rise = u < 1 ? Math.sin(u * Math.PI) : 0;
      return [east, 17 + k * 2.6, (u < 1 ? -1 + 2.7 * rise : -2.6) - 5 * (1 - up), Math.PI / 2 - 0.15, [u < 1 ? -0.85 * Math.cos(u * Math.PI) : 0, 0]];
    };
    const wing = (k: number) => (t: number, up: number): [number, number, number, number, [number, number]] => {
      const r = 15 + k * 2.6;
      const a = 1.2 + k * 1.35 + (t * 7) / r;
      return [Math.sin(a) * r * 1.35 + 9, 38 + Math.cos(a) * r, 8.5 + k * 1.9 + 1.2 * Math.sin(t * 0.6 + k) + 40 * (1 - up), a + Math.PI / 2, [0, -0.25]];
    };
    return {
      sea: [
        ...make("plesiosaur", 1, round(5, 8, 8, 1.4, 1.9, -1.95)),
        ...make("plesiosaur", 0.8, round(20, 34, 12, 1.4, 4.4, -1.55)),
        ...make("plesiosaur", 1.1, round(-8, 58, 14, 1.6, 0.4, -2.1)),
        ...make("whale", 1, (t, up) => [-15 + t * 1.6, 31, -2.3 + 0.9 * Math.sin(t * 0.55 + 0.4) - 5 * (1 - up), Math.PI / 2, [-0.09 * Math.cos(t * 0.55 + 0.4), 0]]),
        ...[0, 1, 2].flatMap((k) => make("dolphin", 1, leap(k))),
      ],
      air: [0, 1, 2, 3, 4].flatMap((k) => make("pterosaur", 1, wing(k))),
    };
  };
  // The fourth day's sky, by the clock since its step began: the clouds part
  // on a low sun, it sets, and the young moon and the stars are left. In
  // place of the night told by `gloom`, which has neither (scrubbing keeps it).
  const skyHour = (t: number) => 16.1 + 0.4 * Math.min(1, t / 4.6) + 3.1 * sm(4.4, 8.6, t) + 0.035 * Math.min(20, Math.max(0, t - 8.6));
  let skyHeld = false;
  const holdSky = (t: number | null) => {
    if (t === null) {
      if (skyHeld) setCelestialOverride(null);
      skyHeld = false;
      return;
    }
    skyHeld = true;
    const hour = skyHour(t);
    setCelestialOverride({ hour, moonDir: moonAt(hour, 4), moonDay: false });
  };

  // A quiet sea for the fifth day's animals: in its usual waves they were
  // hidden, and the camera went up and down over the crests.
  let seaHeld = false;
  const holdSea = (on: boolean) => {
    if (on) setSeaWeather({ wind: 3, swell: 0.1, storm: 0 });
    else if (seaHeld) setSeaWeather(null);
    seaHeld = on;
  };
  // Under the clouds of the third day the plants were nearly black: a little
  // more of the light that comes through them.
  const DIFFUSE = [0.42, 0.44, 0.4] as const;
  let lit = false;
  const light = (on: boolean) => {
    if (on !== lit) setStoryFill(on ? () => DIFFUSE : null);
    lit = on;
  };

  const plant = (spot: { lat: number; lon: number; r: number; n: number }, seed: number, kinds: (h: number, rnd: () => number) => string) => {
    const rnd = random(seed);
    const list: ModelInstance[] = [];
    for (let i = 0; i < spot.n * 3 && list.length < spot.n; i++) {
      const a = rnd() * Math.PI * 2;
      const r = Math.sqrt(rnd()) * spot.r;
      const lat = spot.lat + Math.sin(a) * r;
      const lon = spot.lon + Math.cos(a) * r * 1.2;
      if (ctx.isWater(lat, lon)) continue;
      const model = kinds(ctx.heightAt(lat, lon), rnd);
      if (!MODELS[model]) continue;
      const [x, z] = ctx.project(lat, lon);
      list.push({ model, position: new THREE.Vector3(x, 0, z), yaw: rnd() * Math.PI * 2, scale: 0.8 + rnd() * 0.5 });
    }
    return list;
  };
  const wild = (h: number, rnd: () => number) => (h > 1100 ? "cedar" : h < 150 ? (rnd() < 0.5 ? "sycamore-fig" : "date-palm") : rnd() < 0.55 ? "olive-tree" : rnd() < 0.5 ? "sycamore-fig" : "acacia");
  const edenKinds = (_: number, rnd: () => number) => ["sycamore-fig", "olive-tree", "date-palm", "cedar", "sycamore-fig", "shrub", "olive-tree", "shrub"][Math.floor(rnd() * 8)];
  const plantEden = () => {
    const [ox, oz] = ctx.project(EDEN.lat, EDEN.lon);
    const shore = shoreOf(EDEN_RIVER);
    const from = (m: ModelInstance): [number, number] => [(m.position.x - ox) / METER, (oz - m.position.z) / METER];
    const wide = (m: ModelInstance) => (m.model === "shrub" ? 2 : m.model === "cedar" ? 12 : 6);
    const trees = plant({ ...EDEN, n: EDEN.n * 2 }, 977, edenKinds).filter((m) => shore(...from(m)) > wide(m) && !glade(...from(m)));
    const rnd = random(4321);
    const own = (model: string, east: number, north: number, scale: number): ModelInstance => ({ model, position: new THREE.Vector3(ox + east * METER, 0, oz - north * METER), yaw: rnd() * Math.PI * 2, scale });
    const animals = EDEN_ANIMALS.flatMap(([model, east, north, count, apart]) =>
      Array.from({ length: MODELS[model] ? count : 0 }, (_, i) => {
        const [a, r] = [i * 2.4 + rnd() * 0.6, apart * Math.sqrt(i + 0.3 * rnd())];
        return own(model, east + Math.cos(a) * r, north + Math.sin(a) * r, 0.9 + 0.15 * rnd());
      }).filter((m) => shore(...from(m)) > 1.5),
    );
    // Reeds at the water's edge.
    const reeds: ModelInstance[] = [];
    for (let i = 0; i < 4000 && reeds.length < 70; i++) {
      const [e, n] = [(rnd() - 0.5) * 500, (rnd() - 0.5) * 500];
      const d = shore(e, n);
      if (d > -0.5 && d < 1.6) reeds.push(own("papyrus", e, n, 0.5 + 0.35 * rnd()));
    }
    const fruiting = EDEN_TREES.filter(([model]) => MODELS[model]).map(([model, east, north, scale]) => own(model, east, north, scale));
    gardenTrees = fruiting.map((inst) => ({ inst, full: inst.scale, late: 0 }));
    return [...trees, ...animals.filter((m) => fruiting.every((f) => m.position.distanceTo(f.position) > 4 * METER)), ...reeds, ...fruiting];
  };
  const reground = (list: ModelInstance[]) => {
    for (const t of list) t.position.y = ctx.groundAt(t.position.x, t.position.z);
  };

  // The stage shown, the one it eases toward, and a story's play.
  let shown: number | null = null;
  let target: number | null = null;
  let year = 0;
  let play: { from: number; to: number; start: number; seconds: number; done: () => void } | null = null;
  let look = lookAt(7);
  let lastVolcano = 0;
  let lastLand = false;
  let instances: ModelInstance[] = [];
  let wasActive = false;
  let playedFrom: number | null = null;
  let changed = true;
  let motionTime = 0;
  /** When the day being told began (performance.now, in seconds). */
  let dayStart = 0;

  const apply = () => {
    look = lookAt(shown ?? 7);
    const active = shown !== null;
    // The fourth day told by a step has a real evening (holdSky).
    const evening = active && playedFrom === 4 && shown! < 5;
    if (evening) look.gloom = 0;
    holdSky(evening ? motionTime - dayStart : null);
    setStoryWeather(active ? look.overcast : 0, active ? look.gloom : 0);
    storyUniforms.barren.value = active ? look.barren : 0;
  };

  const placeAnimals = (seconds: number, distance: number) => {
    members ??= makeMembers();
    const k = Math.max(1, (distance * 0.04) / READABLE);
    const out: ModelInstance[] = [];
    for (const m of members) {
      const h = m.herd;
      const on = h.kind === "land" ? look.land : h.kind === "sea" ? look.swimming : look.flying;
      if (!on || (h.close && distance > CLOSE)) continue;
      // The herd wanders round a loop; each member keeps its place in it.
      const R = h.radius * METER;
      const w = (h.speed * METER) / R;
      const a = seconds * w + m.phase * 0.05 + (h.kind === "air" ? m.phase : 0);
      const cx = m.home[0] + Math.cos(a) * R;
      const cz = m.home[1] + Math.sin(a) * R * 0.6;
      const heading = Math.atan2(-Math.sin(a) * R, Math.cos(a) * R * 0.6);
      const spacing = m.len * METER * k;
      const c = Math.cos(heading);
      const s = Math.sin(heading);
      const x = cx + (m.ox * c + m.oz * s) * spacing + Math.sin(seconds * 0.3 + m.phase) * spacing * 0.15;
      const z = cz + (-m.ox * s + m.oz * c) * spacing;
      let y: number;
      if (h.kind === "land") y = ctx.groundAt(x, z);
      else if (h.kind === "sea") y = (Math.sin(seconds * 0.8 + m.phase) * 0.3 - 0.3) * METER * k;
      else y = Math.max(0, ctx.groundAt(x, z)) + (160 + 60 * Math.sin(seconds * 0.4 + m.phase)) * METER * k;
      m.inst.position.set(x, y, z);
      m.inst.yaw = heading + (FACING[h.model] ?? 0) + Math.sin(seconds * 0.5 + m.phase) * (h.kind === "land" ? 0.25 : 0.1);
      m.inst.scale = k;
      out.push(m.inst);
    }
    return out;
  };

  return {
    group,
    /** The timeline's value: the stage follows it, eased (null: after Edén). */
    setYear(y: number, stage: number | null) {
      year = y;
      // The step being played (or played last) keeps its world: the timeline still reads its start.
      if (playedFrom !== null && stage !== null && Math.abs(stage - playedFrom) < 1e-6) return;
      playedFrom = null;
      if (play) {
        play.done();
        play = null;
      }
      target = stage;
      // Leaving: at once; arriving or moving: eased from where it is.
      if (stage === null) shown = null;
      else if (shown === null) shown = stage;
      changed = true;
    },
    /** A story step: the world goes from one stage to the next over a few seconds. */
    play(from: number, to: number, seconds = 10) {
      play?.done();
      shown = from;
      target = from;
      changed = true;
      return new Promise<void>((done) => {
        playedFrom = from;
        dayStart = performance.now() / 1000;
        play = { from, to: Math.max(from, to - 0.04), start: dayStart, seconds, done };
      });
    },
    /** For ?depurar: where the volcanoes are. */
    get vents() {
      return vents?.map((v) => [v.lat, v.lon]);
    },
    /** What the scene must hide or show now. */
    get look() {
      return { active: shown !== null, ...look };
    },
    /** The water's surface (world y) while the deep stands above the seas. */
    floor() {
      return deep.visible ? deep.position.y : -Infinity;
    },
    /** The models: animals and trees. */
    models() {
      return instances;
    },
    /** The sounds of the land, as they are before Adán. */
    hear(levels: Levels): Levels {
      if (shown === null) return levels;
      const out: Levels = { ...levels, town: 0, flock: 0, palms: 0, crickets: 0, storm: look.storm };
      if (!look.birds || look.barren > 0.5) out.birds = out.gulls = 0;
      if (look.sea !== null) {
        out.sea = Math.max(out.sea ?? 0, 0.8);
        out.surf = out.lake = out.river = out.desertWind = 0;
      }
      return out;
    },
    /** Each frame. Returns true while the world is changing or alive. */
    update(dt: number, distance: number, lifeOn: boolean) {
      const clock = performance.now() / 1000;
      // Scrubbing and a narrated day still advance with animation off.
      // Once still, a label or a tile arriving mustn't move the animals.
      if (lifeOn || play || !motionTime) motionTime = clock;
      const now = motionTime;
      if (play) {
        const t = clamp01((now - play.start) / play.seconds);
        shown = play.from + (play.to - play.from) * sm(0, 1, t);
        // The world stays where the step left it.
        target = shown;
        if (t >= 1) {
          play.done();
          play = null;
        }
        changed = true;
      } else if (shown !== null && target !== null && shown !== target) {
        // Scrubbing: at most two periods a second, so the changes read.
        const step = Math.min(Math.abs(target - shown), dt * 2 + 0.002);
        shown += Math.sign(target - shown) * step;
        changed = true;
      }
      const gardenYears = (shown === null || shown >= 6.99) && year >= -4026 && year < -2370;
      const inEden = gardenYears && distance < 12000 * METER;
      // Edén's ground comes and goes with the view, also after its year was
      // set: from afar, on the way there, it isn't made yet.
      if (shown === null && !changed && !inEden && !edenLand?.group.visible) return { render: false, models: false };
      const stage = shown;
      // The scene reads the day's look before this update. Give its
      // last change one more frame, then let a paused map sleep.
      const redraw = changed || (stage !== null && lifeOn);
      apply();
      changed = false;
      const active = stage !== null;
      const t = ctx.target();
      const cam = ctx.camera.position;

      // The deep.
      deep.visible = active && look.sea !== null;
      if (deep.visible) {
        deep.position.y = ctx.yOf(look.sea!);
        if (lifeOn) normals.offset.set((now * 0.004) % 1, (now * 0.0025) % 1);
      }
      // The cloud ceiling, above the camera.
      ceiling.visible = active && look.overcast > 0.02;
      if (ceiling.visible) {
        const span = Math.max(40, distance * 30);
        ceiling.scale.set(span, 1, span);
        ceiling.position.set(cam.x, cam.y + Math.max(0.02, distance * 0.35), cam.z);
        cloudTexture.repeat.set(span / Math.max(0.5, distance * 0.8), span / Math.max(0.5, distance * 0.8));
        cloudTexture.offset.set((cam.x / Math.max(0.5, distance * 0.8)) % 1, (-cam.z / Math.max(0.5, distance * 0.8)) % 1);
        ceilingMaterial.opacity = look.overcast * 0.95;
        // Dark in the beginning, grey once the light comes through.
        ceilingMaterial.color.setScalar(0.25 + 0.75 * (1 - look.gloom));
      }
      // Volcanoes.
      if (active && look.volcano > 0.01) {
        vents ??= findVents();
        const v = look.volcano;
        cones ??= makeCones(vents);
        lava ??= makeLava(vents);
        // The cone comes up out of the ground, then the lava runs down it.
        const up = sm(0, 0.4, v);
        for (const m of cones) {
          m.visible = true;
          m.position.y = ((up - 1) * CONE.height * ctx.yOf(1000)) / 1000;
        }
        for (const m of lava) {
          m.visible = true;
          // As far down as it has come.
          const all = m.geometry.index!.count;
          m.geometry.setDrawRange(0, Math.ceil((all * Math.min(1, Math.max(0, v - 0.35) * 1.7)) / 30) * 30);
        }
        lavaMaterial.opacity = Math.min(1, v * 3);
        lavaTexture.offset.y = -(now * 0.02) % 1;
        for (const vent of vents) {
          const [x, z] = ctx.project(vent.lat, vent.lon);
          vent.at.set(x, heaped(x, z) + ((up - 1) * CONE.height * ctx.yOf(1000)) / 1000, z);
          vent.glow.visible = true;
          vent.glow.position.copy(vent.at);
          vent.glow.scale.setScalar(Math.max(900 * METER, distance * 0.014) * (0.8 + 0.2 * Math.sin(now * 7 + x)));
          glowMaterial.opacity = 0.85 * v;
          if (!lifeOn || dt <= 0) continue;
          // Far vents puff less: the particles there would be specks.
          const near = Math.hypot(x - t.x, z - t.z) < Math.max(3, distance * 2) ? 1 : 0.25;
          for (const [kind, rate, spread, lift] of [
            ["ash", 7, 300, 300],
            ["lava", 16, 120, 50],
            ["cinder", 9, 80, 40],
          ] as const) {
            vent.carry[kind] = (vent.carry[kind] ?? 0) + rate * v * near * dt;
            const n = Math.floor(vent.carry[kind]);
            vent.carry[kind] -= n;
            if (!n) continue;
            const at = vent.at.clone();
            at.y += lift * METER;
            ctx.emit(kind, at, n, spread);
          }
        }
      } else {
        for (const vent of vents ?? []) vent.glow.visible = false;
        for (const m of [...(lava ?? []), ...(cones ?? [])]) m.visible = false;
      }
      if (active && lifeOn && look.volcano > 0.3 && lastVolcano <= 0.3 && vents?.some((v) => Math.hypot(v.at.x - t.x, v.at.z - t.z) < 8)) ctx.sound("eruption", 0.8);
      lastVolcano = active ? look.volcano : 0;
      if (active && lifeOn && look.land && !lastLand && distance < 6) ctx.sound("dinoCalls", 0.6);
      lastLand = active && look.land;

      // Models: the animals, the third day's trees, Edén's garden (until the Flood).
      const list: ModelInstance[] = [];
      if (active && (look.land || look.swimming || look.flying)) list.push(...placeAnimals(now, distance));
      if (active && stage! > 3.655) {
        if (!orchard) {
          orchard = makeOrchard();
          reground(orchard.map((s) => s.inst));
        }
        for (const { inst, full, late } of orchard) {
          inst.scale = full * (0.04 + 0.96 * sm(3.675 + late, 3.775 + late, stage!));
          list.push(inst);
        }
      }
      const nearShoal = active && distance < CLOSE && stage! >= 4.99 && stage! < 6;
      holdSea(nearShoal);
      if (nearShoal && (look.swimming || look.flying)) {
        shoal ??= makeShoal();
        const day = now - dayStart;
        const show = (some: Swimmer[], up: number) => {
          for (const one of some) {
            one.at(day, up);
            list.push(one.inst);
          }
        };
        if (look.swimming) show(shoal.sea, sm(5.05, 5.35, stage!));
        if (look.flying) show(shoal.air, sm(5.15, 5.5, stage!));
      }
      if (active && look.plants) {
        if (!groves) {
          groves = GROVES.flatMap((g, i) => plant(g, 500 + i * 13, wild));
          reground(groves);
        }
        list.push(...groves);
      }
      if (gardenYears) {
        if (!garden) {
          garden = plantEden();
          reground(garden);
        }
        list.push(...garden);
      }
      // Their green ground: only from near enough to see it.
      let fresh = false;
      if (inEden && !edenLand) group.add((edenLand = createMeadow(ctx, { ...EDEN, radius: 900, near: -20 }, EDEN_RIVER, normals)).group);
      if (gardenFruit) {
        gardenFruit.visible = inEden && distance < CLOSE;
        if (gardenFruit.visible) fruitMaterial.color.setScalar(1);
      }
      if (edenLand) {
        edenLand.group.visible = inEden;
        if (inEden && lifeOn) edenLand.run(now);
      }
      const beside = (spot: { lat: number; lon: number }) => {
        const [x, z] = ctx.project(spot.lat, spot.lon);
        return distance < CLOSE && Math.hypot(t.x - x, t.z - z) < 500 * METER;
      };
      const onThird = active && stage! > 3.655 && beside(THIRD);
      light(onThird && stage! < 4.1);
      if (onThird && !thirdLand) group.add((thirdLand = createMeadow(ctx, THIRD, [], normals)).group);
      if (thirdLand) {
        thirdLand.group.visible = onThird;
        if (onThird) thirdLand.grow(sm(3.655, 3.78, stage!));
      }
      if (fruit) {
        fruit.visible = onThird && stage! > 3.86;
        // It ripens once the trees are grown.
        if (fruit.visible) fruitMaterial.color.setScalar(0.35 + 0.65 * sm(3.86, 3.95, stage!));
      }
      const onSixth = active && look.land && beside(SIXTH);
      if (onSixth && !sixthLand) group.add((sixthLand = createMeadow(ctx, SIXTH, [], normals)).group);
      if (sixthLand) sixthLand.group.visible = onSixth;
      // The ground's finer tiles arrive after them: laid on it again.
      if (inEden || onSixth || onThird) {
        const spot = inEden ? EDEN : onThird ? THIRD : SIXTH;
        const [x, z] = ctx.project(spot.lat, spot.lon);
        const sum = [[0, 0], [150, 90], [-160, 40], [30, -170], [-70, 180]].reduce((n, [e, q]) => n + ctx.groundAt(x + e * METER, z + q * METER), 0);
        if (Math.abs(sum - footing) > 0.05 * METER) {
          footing = sum;
          if (inEden) {
            edenLand!.lay();
            reground(garden!);
            if (gardenFruit) {
              group.remove(gardenFruit);
              gardenFruit.dispose();
            }
            group.add((gardenFruit = makeFruit(gardenTrees)));
            fresh = true;
          } else if (onThird) {
            thirdLand!.lay();
            reground(orchard!.map((s) => s.inst));
            if (fruit) {
              group.remove(fruit);
              fruit.dispose();
            }
            group.add((fruit = makeFruit(orchard!.slice(0, ORCHARD.length))));
            fruit.visible = false;
          } else sixthLand!.lay();
        }
      }
      // The models are sent again only when the list changed: the moving
      // copies are read again every frame by the model layer itself.
      // Entering or leaving changes what else the map shows (orchards, boats...).
      const same = !fresh && active === wasActive && list.length === instances.length && list.every((m, i) => m === instances[i]);
      instances = list;
      wasActive = active;
      return { render: redraw, models: !same };
    },
    /** The ground was drawn again (the relief changed): trees back on it. */
    reground() {
      // Laid again on the new ground when next shown.
      dropLava();
      if (groves) reground(groves);
      if (garden) reground(garden);
      // (The third day's, with its fruit, as its footing changes: update.)
      if (orchard) reground(orchard.map((s) => s.inst));
      if (garden || orchard) footing = Infinity;
      edenLand?.lay();
      sixthLand?.lay();
    },
    dispose() {
      play?.done();
      setStoryWeather(0, 0);
      storyUniforms.barren.value = 0;
      ctx.scene.remove(group);
      deep.geometry.dispose();
      deepMaterial.dispose();
      edenLand?.dispose();
      sixthLand?.dispose();
      thirdLand?.dispose();
      fruit?.dispose();
      gardenFruit?.dispose();
      fruitGeometry.dispose();
      fruitMaterial.dispose();
      holdSky(null);
      holdSea(false);
      light(false);
      normals.dispose();
      ceiling.geometry.dispose();
      ceilingMaterial.dispose();
      cloudTexture.dispose();
      dropLava();
      lavaMaterial.dispose();
      lavaTexture.dispose();
      glowTexture.dispose();
      glowMaterial.dispose();
    },
  };
}

export type Creation = ReturnType<typeof createCreation>;
