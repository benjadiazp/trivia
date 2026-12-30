// Stories told on the map: each step of a journey plays as a short scene,
// with the people travelling from the last place to this one (on foot, with
// their animals, or by ship over the sea) and, for some steps, what happened
// there (the Red Sea opening, the Egyptian army following...).
//
// A scene is a pure function of its time (`at(t)`), so it can be paused,
// scrubbed and checked frame by frame. The actors are simple shapes for now,
// all behind `Actors`, so finer 3D models can take their place later.
import * as THREE from "three";
import { storyUniforms } from "./life";
import { setStoryGrade, setStoryNight, type StoryGrade } from "./sky";
import { floatShip, setSeaWeather } from "./water";
import { FAIR_WEATHER, setWeatherStory, type WeatherMode } from "./weather";
import { METER, MODELS, type ModelInstance } from "./models";
import { clipClock } from "./animation";
import type { StorySound } from "./ambience";
import type { Cinema, Shot, ShotEnv, Subject, SubjectRef } from "./cinema";
import { createInscribedAltar, type InscriptionEffect } from "./inscription";
import type { MusicPlan } from "./score";
import type { Struck } from "./camp";
import type { VfxKind } from "./vfx";
import { createGabaon, type GabaonPhase } from "./gabaon";
import { createBabylon, type Babylon, type BabylonStage } from "./babylon";
import { createTales, type TaleScene } from "./tales";
import { createStages, type StageScene, type Stages } from "./stages";
import { createFlood, type Flood } from "./flood";
import type { FloodScene } from "./floodTimes";
import { ARK as NOAHS_ARK } from "./floodSpots";
import type { FloodParts } from "./webgpu/flood";
import type { Seat } from "./contactShadows";
import { createTableaux } from "./tableau";
import { createSigns, type Signs, type SignScene } from "./signs";
import { createActs } from "./acts";
import { personOfModel } from "./landmarks";
import { JERICHO, sceneSeconds } from "./storyTimes";

type LatLon = [number, number];

/** Who travels on a step. */
export type Travel = "none" | "single" | "pair" | "family" | "caravan" | "crowd" | "group" | "ship";

/** What happens on a step, besides the travelling. */
export type Effect =
  // The sea opens from a to b (the shores), lets the people through, and
  // closes over those who follow.
  | { type: "partSea"; a: LatLon; b: LatLon }
  // An army comes after the travellers (the Egyptians' chariots).
  | { type: "pursuit" }
  // The pillar of cloud and fire, between the people and the army.
  | { type: "pillar" }
  // Night over the land while the step plays.
  | { type: "night" }
  // Israel marches around a town's walls and they fall (Jericó, Josué 6).
  | { type: "wallsFall"; town: string }
  // A storm on the water (water.ts SeaWeather): `wind` in m/s, `direction`
  // where it blows toward (radians, 0 east, π/2 south). On the WebGPU map
  // the waves and whitecaps follow it.
  | { type: "storm"; wind?: number; direction?: number }
  // The battle for Gabaón (Josué 10), one phase per step (gabaon.ts).
  | { type: "gabaon"; phase: GabaonPhase }
  // The fall of Babilonia (Daniel 5), one stage per step (babylon.ts).
  | { type: "babylon"; stage: BabylonStage }
  // A story told with the weather (tales.ts): Elías on the Carmelo, Jonás's
  // storm, the Mar de Galilea, Sinaí's thunder, the march from Sinaí.
  | { type: "tale"; scene: TaleScene }
  // An account staged at its place (stages.ts): Betel, José's chariot, the
  // baptism, Lázaro's tomb, Getsemaní, Gólgota.
  | { type: "stage"; scene: StageScene }
  // The Flood (flood.ts).
  | { type: "flood"; scene: FloodScene }
  // A few people set out at the step's place, in data (tableau.ts, src/data/tableaux.json).
  | { type: "tableau"; id: string }
  // What comes from the sky over that tableau (signs.ts): hail and fire on
  // Egipto, thunder at the wheat harvest, the fire on Sodoma and its smoke.
  | { type: "sign"; scene: SignScene }
  // An account told in code by a module of its own (acts.ts): the shipwreck at Malta.
  | { type: "act"; scene: string }
  // The picture's colours while the step plays (webgpu/post.ts, «Color»): a
  // mood of the grade or a look of its own, `amount` 0-1 of it.
  | ({ type: "grade"; amount?: number } & StoryGrade)
  // Words on a stone an account mentions (inscription.ts): the altar in Atenas.
  | InscriptionEffect
  // The weather of the step (weather.ts): a preset (`mode`: clear, cloudy,
  // rain, storm, fog, desertWind, snow) and what it overrides (0-1, wind
  // in m/s, `windDir` where it blows toward). A step without it has fair
  // weather, whatever the map's «Clima».
  | { type: "weather"; mode?: WeatherMode; rain?: number; storm?: number; hail?: number; overcast?: number; fog?: number; haze?: number; dust?: number; wind?: number; windDir?: number };

export type StoryStep = {
  from?: LatLon;
  to: LatLon;
  travel: Travel;
  effects: Effect[];
  people?: string[];
  year?: number;
  /** Which event it is (atlas.mjs `events`), for the names people had at that moment. */
  event?: string;
  /** Its camera (cinema.ts); Jericó's is in code. */
  shots?: Shot[];
  /** Directed scenes: how many times life size its people are drawn (and its shots' metres with them). */
  scale?: number;
  /** How long a filmed step lasts, in seconds, when the way there doesn't say. */
  seconds?: number;
  /** The year whose towns stand while it is told, when not its own: Jerusalén is breached, burned and gone within 607 a.E.C., and the map draws one city a year. */
  standing?: number;
  /** Its music (score.ts). */
  music?: MusicPlan;
};

export type StoryContext = {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  target: () => THREE.Vector3;
  project: (lat: number, lon: number) => [number, number];
  groundY: (lat: number, lon: number) => number;
  isWater: (lat: number, lon: number) => boolean;
  /** Frames these points (world positions) on screen. */
  frame: (points: THREE.Vector3[], distance?: number) => void;
  /** Moves the view a little toward this point (the head of the company). */
  follow: (point: THREE.Vector3) => void;
  /** The company, or its ship, has arrived: the view goes to them if it fell behind. */
  arrived: (point: THREE.Vector3) => void;
  requestRender: () => void;
  /** The ground's height at a world x, z. */
  groundAt: (x: number, z: number) => number;
  /** A real-size town's wall (world x, z), once it is built close in. */
  townOutline: (id: string) => [number, number][] | null;
  /** Brings a town's walls down, `since` seconds after they gave way (null: standing); with `breach`, only within so many metres (`r`) of a point. */
  fallWalls: (id: string, since: number | null, breach?: { x: number; z: number; r: number }) => void;
  /** Real 3D models (at their true size) shown for the scene. */
  showModels: (list: ModelInstance[]) => void;
  sound: (name: StorySound, volume?: number) => void;
  /** Music (score.ts): a cue at second `at` of the step (now if left out); safe to call every frame. */
  cue: (name: string, options?: { at?: number; fade?: number }) => void;
  /** Particles (vfx.ts): a burst at a point, `spread` metres across, sized by `scale`. */
  /** Soft shadows under the seats a scene sets out (contactShadows.ts). */
  seats?: (list: Seat[]) => void;
  emit: (kind: VfxKind, at: THREE.Vector3, count: number, spread?: number, scale?: number) => void;
  /** What drifts in the air now, gone (vfx.ts). */
  sweep?: () => void;
  /** The ground as drawn at a world x, z (can stand above the samples groundAt reads). */
  standAt?: (x: number, z: number) => number;
  /** The same on what a town built there: its courts, steps and platforms (towns.ts surfaceAt). */
  floorAt?: (x: number, z: number) => number;
  /** Whether those great buildings are drawn yet (tableau.ts). */
  courtDrawn?: (x: number, z: number) => boolean;
  /** Whether a river is painted there. */
  inRiver?: (lat: number, lon: number) => boolean;
  /** Weathered limestone (webgpu/materials.ts), for the staged tombs. */
  rock?: () => THREE.Material;
  /** Brick, stone or wood by the colour a thing made here is given (webgpu/materials.ts masonryNodeMaterial); its shape in metres. */
  masonry?: () => THREE.Material;
  /** A model's own shapes at a level of detail, to be cut up (wreck.ts). */
  modelParts?: (model: string, level: number) => Promise<{ geometry: THREE.BufferGeometry; material: THREE.Material; local: THREE.Matrix4 }[]>;
  /** A brook's water and the gravel under it (webgpu/brook.ts). */
  brook?: () => { water: THREE.Material; bed: THREE.Material };
  /** The leaves of Jonás's plant (tableau.ts). */
  leaf?: () => THREE.Material;
  /** The Flood's water, the ark's wood, the springs and the rainbow (webgpu/flood.ts). */
  floodParts?: () => FloodParts;
  /** A short line on screen over the scene (the hours passing at Gabaón), or none. */
  note?: (text: string | null) => void;
  /** Strikes Israel's camp (camp.ts) as the march leaves, or lets it stand again (null). */
  strikeCamp?: (k: Struck | null) => void;
  /** Directs the camera through a step's shots, if the map has a cinema. */
  cinema?: Cinema;
  /** What the shots need from the map (ground, water, buildings, screen). */
  shotEnv?: () => Omit<ShotEnv, "subject" | "unit" | "end">;
  /** A place's position in the world, by id. */
  place?: (id: string) => THREE.Vector3 | null;
};

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

// --- Actors: the real 3D models, scaled up from afar ------------------------

const ROBES = ["#8a3b2e", "#6b4f3a", "#3f5f7a", "#7a6a3a", "#5a3d5c", "#8c7a5b", "#4d6b4a", "#a0522d", "#c9b99a", "#3b4a6b"];
// Who a member of the company is, by their robe: mostly men, with women and children.
const PEOPLE = ["israelite-man", "israelite-man", "israelite-woman", "israelite-man", "israelite-child", "israelite-woman", "israelite-man", "israelite-woman", "israelite-man", "israelite-child"];

/**
 * People, animals, chariots and ships, as copies of the map's 3D models.
 * Sizes are given as a person's height in world units (`s`): from afar they
 * are scaled up like pieces on a board, so a company stays readable; close
 * in they are true to size. The copies are kept and reused frame to frame,
 * so the model layer only hears of a change when their number changes.
 */
class Actors {
  private pool: ModelInstance[] = [];
  private used = 0;
  begin() {
    this.used = 0;
  }
  /** The copies in use this frame. */
  list() {
    return this.pool.slice(0, this.used);
  }
  get count() {
    return this.used;
  }
  private put(model: string, pos: THREE.Vector3, yaw: number, scale: number) {
    let inst = this.pool[this.used];
    if (!inst) this.pool.push((inst = { model, position: new THREE.Vector3(), yaw: 0, scale: 1, dynamic: true }));
    inst.model = model;
    inst.position.copy(pos);
    inst.yaw = yaw;
    // (A ship's lean, when the copy was one.)
    inst.tilt = undefined;
    inst.scale = Math.max(1, scale);
    this.used++;
  }
  /** Scale for a model whose people would be `s` tall. */
  private k(s: number) {
    return s / (1.8 * METER);
  }

  person(pos: THREE.Vector3, yaw: number, s: number, robe: string, bob: number, character?: string) {
    const p = pos.clone();
    p.y += Math.abs(Math.sin(bob)) * 0.04 * s;
    this.put(character ?? PEOPLE[Math.max(0, ROBES.indexOf(robe))] ?? "israelite-man", p, yaw, this.k(s));
  }

  soldier(pos: THREE.Vector3, yaw: number, s: number, model = "soldier-israel") {
    this.put(model, pos, yaw, this.k(s));
  }

  animal(kind: "camel" | "donkey" | "sheep", pos: THREE.Vector3, yaw: number, s: number, bob: number) {
    const p = pos.clone();
    p.y += Math.abs(Math.sin(bob)) * 0.02 * s;
    // The callers size animals by length; the models are true to life.
    this.put(kind, p, yaw, this.k(s * 0.8));
  }

  /** An Egyptian war chariot with its horse (the model carries both). */
  chariot(pos: THREE.Vector3, yaw: number, s: number, bob: number, sink = 0) {
    const p = pos.clone();
    p.y += Math.abs(Math.sin(bob * 2)) * 0.03 * s - sink * s * 1.4;
    this.put("chariot-egypt", p, yaw, this.k(s));
  }

  /** A merchant ship with its square sail. */
  ship(pos: THREE.Vector3, yaw: number, s: number, roll: number) {
    void roll;
    // About as long as the old symbol (1.6 units): readable from afar.
    const k = Math.max(1, (s * 1.6) / (30 * METER));
    this.put("merchant-ship", pos, yaw, k);
    this.float();
  }
  /** Lays the ship on the waves of this frame, down to its draft (water.ts): also while the step stands still. */
  float() {
    for (let i = 0; i < this.used; i++) {
      const o = this.pool[i];
      if (o.model === "merchant-ship") floatShip(o, o.position.x, o.position.z, o.scale);
    }
  }
}

// --- Paths -------------------------------------------------------------------

/** A path over the ground, measured in world units. */
class Path {
  points: { ll: LatLon; xz: THREE.Vector2 }[];
  lengths: number[] = [0];
  constructor(lls: LatLon[], private ctx: StoryContext) {
    this.points = lls.map((ll) => ({ ll, xz: new THREE.Vector2(...ctx.project(ll[0], ll[1])) }));
    for (let i = 1; i < this.points.length; i++) this.lengths.push(this.lengths[i - 1] + this.points[i].xz.distanceTo(this.points[i - 1].xz));
  }
  get length() {
    return this.lengths[this.lengths.length - 1];
  }
  /** Position (on the ground, or the sea's surface) and heading at distance d. */
  at(d: number, out = new THREE.Vector3()) {
    const L = this.lengths;
    const dd = Math.min(Math.max(d, 0), this.length);
    let i = 1;
    while (i < L.length - 1 && L[i] < dd) i++;
    const a = this.points[i - 1];
    const b = this.points[i] ?? a;
    const t = L[i] > L[i - 1] ? (dd - L[i - 1]) / (L[i] - L[i - 1]) : 0;
    const lat = lerp(a.ll[0], b.ll[0], t);
    const lon = lerp(a.ll[1], b.ll[1], t);
    out.set(lerp(a.xz.x, b.xz.x, t), Math.max(0, this.ctx.groundY(lat, lon)), lerp(a.xz.y, b.xz.y, t));
    const yaw = Math.atan2(b.xz.x - a.xz.x, b.xz.y - a.xz.y);
    return { pos: out, yaw };
  }
}

// --- Scenes ------------------------------------------------------------------

type Member = { kind: "person" | "camel" | "donkey" | "sheep"; behind: number; across: number; robe: string; phase: number; turn: number; character?: string };

// The characters with a model of their own (their ids are those of
// people.json), and from when that look is theirs: José in Egyptian dress
// once he rules under Pharaoh at 30 (Génesis 41:46); Benjamín a grown man on
// the way to Egypt, not at his birth (Génesis 35:16-18; 46:21). Taré until he
// died in Harán, before Abrahán left it (Génesis 11:32; Hechos 7:4).
const LOOK_FROM: Record<string, number> = { jose: -1737, benjamin: -1740 };
const LOOK_UNTIL: Record<string, number> = { tare: -1944 };
/** The models of the people a step names, in order, that exist and fit the year. */
export function charactersOf(people: string[] = [], year?: number) {
  return people.filter((id) => MODELS[id] && (LOOK_FROM[id] == null || year == null || year >= LOOK_FROM[id]) && (LOOK_UNTIL[id] == null || year == null || year <= LOOK_UNTIL[id]));
}

// How much road each kind takes up, in formation units (1 ≈ 1.35 m): a
// camel is long, a sheep short.
const LENGTH: Record<Member["kind"], number> = { person: 0.6, donkey: 1.6, camel: 2.6, sheep: 0.9 };

/**
 * Who walks in each kind of travel, in formation units. Nobody stands in a
 * perfect row: each has a little offset, its own heading, its own sway, and
 * the flocks spread loose behind (lfb lesson 8).
 */
function company(travel: Travel): Member[] {
  let seed = 977;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const robe = (i: number) => ROBES[(i * 7 + 3) % ROBES.length];
  const m: Member[] = [];
  const add = (kind: Member["kind"], behind: number, across: number, i: number) =>
    m.push({ kind, behind: behind + (rnd() - 0.5) * 0.25, across: across + (rnd() - 0.5) * 0.2, robe: robe(i), phase: i * 1.7 + rnd() * 3, turn: (rnd() - 0.5) * (kind === "sheep" ? 1.2 : 0.3) });
  // A line of travellers, each one its own length behind the one before.
  const line = (kinds: Member["kind"][], start: number, offset: (i: number) => number, i0: number) => {
    let at = start;
    kinds.forEach((k, i) => {
      at += LENGTH[k] / 2;
      add(k, at, offset(i), i0 + i);
      at += LENGTH[k] / 2 + 0.35 + rnd() * 0.3;
    });
    return at;
  };
  // A flock: scattered in a loose blob, no two sheep closer than a body.
  const flock = (count: number, start: number, i0: number) => {
    const placed: [number, number][] = [];
    for (let i = 0; i < count; i++) {
      for (let tries = 0; tries < 20; tries++) {
        const b = start + rnd() * (2 + count * 0.25);
        const a = (rnd() - 0.5) * 3.2;
        if (placed.every(([pb, pa]) => Math.hypot((pb - b) / 1.1, (pa - a) / 0.75) > 1)) {
          placed.push([b, a]);
          add("sheep", b, a, i0 + i);
          break;
        }
      }
    }
  };
  switch (travel) {
    case "single":
      add("person", 0, 0, 0);
      break;
    case "pair":
      add("person", 0, -0.5, 0);
      add("person", 0.3, 0.5, 1);
      break;
    case "family":
      add("person", 0, 0.5, 0);
      add("donkey", 0.9, -0.5, 1);
      add("person", 2.3, 0.1, 2);
      break;
    case "group":
      for (let i = 0; i < 5; i++) add("person", Math.floor(i / 2) * 1.2, (i % 2) - 0.5, i);
      break;
    case "caravan": {
      // People, camels and donkeys in a line, the flocks behind.
      const order: Member["kind"][] = ["person", "camel", "person", "camel", "donkey", "person", "camel", "donkey"];
      const end = line(order, 0, (i) => (order[i] === "person" ? 0.7 : 0) * (i % 2 ? 1 : -1), 0);
      flock(14, end + 0.8, 20);
      break;
    }
    case "crowd": {
      // A multitude, about eight abreast, families with donkeys and flocks
      // among them; a donkey takes two places in its file.
      const taken = new Set<string>();
      for (let row = 0; row < 34; row++) {
        for (let col = 0; col < 8; col++) {
          if (taken.has(`${row},${col}`)) continue;
          const i = row * 8 + col;
          const kind: Member["kind"] = i % 23 === 5 ? "donkey" : i % 9 === 4 ? "sheep" : "person";
          if (kind === "donkey") taken.add(`${row + 1},${col}`);
          add(kind, row * 1.25 + (kind === "donkey" ? 0.6 : 0) + (rnd() - 0.5) * 0.5, (col - 3.5) * 1.15 + (rnd() - 0.5) * 0.45, i);
        }
      }
      break;
    }
  }
  return m;
}

// Who marches (Josué 6:8, 9, 13): armed men ahead, seven priests with
// horns, the Ark, and the rear guard.
const MARCHERS: string[] = [
  MODELS["josue"] ? "josue" : "soldier-israel",
  ...Array(35).fill("soldier-israel"),
  ...Array(7).fill(MODELS["levite-priest"] ? "levite-priest" : "israelite-man"),
  "priest-with-ark",
  ...Array(28).fill("soldier-israel"),
];
const HORNS = MARCHERS.findIndex((m, i) => i > 0 && m !== "soldier-israel");
const ARK = MARCHERS.indexOf("priest-with-ark");

// Jericó on film (cinema.ts), on the same clock as the scene: over the
// plain from the east as Israel comes up from the Jordan, behind the Ark as
// they march round, among the priests with the horns, low at the foot of
// the wall for the blast and the shout, wide as the walls fall outward, and
// in over the rubble. The march is the seven days told in seconds, so the
// camera keeps close to the column (little lag).
const JERICHO_SHOTS: Shot[] = [
  { kind: "establish", at: 0, subject: "@town", distance: [5200, 2400], height: [2200, 800], angle: [108, 98], fov: [40, 36], ease: "out" },
  { kind: "track", at: JERICHO.march - 0.3, subject: "@ark", distance: 28, height: 9, angle: 140, lag: 0.08, lead: 0.15, aim: 1.2, handheld: 0.15 },
  { kind: "ground", at: 10.3, subject: "@horns", distance: 3.6, height: 2.4, angle: 200, side: 0.7, lag: 0, lead: 0.12, aim: 1.5, handheld: 0.3 },
  { kind: "locked", at: 13.3, subject: "@wall", relative: true, distance: 36, height: 1.2, angle: 180, aim: 6, tilt: [4, 8], fov: [52, 46], handheld: 0.1 },
  { kind: "crane", at: JERICHO.fall - 0.15, subject: "@wall", look: "@town", relative: true, distance: [150, 210], height: [40, 95], angle: 180, fov: 46, handheld: 0.5, ease: "out" },
  { kind: "dolly", at: JERICHO.fallen, subject: "@wall", look: "@town", relative: true, distance: [210, 95], height: [95, 45], angle: [180, 205], fov: [46, 38], blend: 1.2 },
];
// The company on the way to Jericó, drawn some 8 times life size: from the
// plain they read as people, and they are gone (replaced by the real-size
// march) when the camera comes down.
const JERICHO_SIZE = 15 * METER;

export type StoryPlayer = {
  /** Plays a step; resolves when its scene has finished (or was stopped). */
  play: (step: StoryStep) => Promise<void>;
  /** A filmed scene waiting for its court. False if cancelled before it opened. */
  preparing: () => Promise<boolean> | null;
  /** Shows a step at a given time, without playing it (for checking). */
  seek: (step: StoryStep, t: number) => void;
  stop: () => void;
  /** The models of a step's scene, each once, those of the people it names first (`named` of them). */
  cast: (step: StoryStep) => { models: string[]; named: number };
  /**
   * Each frame of the map, for a step that has ended: its company stays where
   * it arrived, sized again for the view as the user zooms.
   */
  settle: () => void;
  /** Once a frame while the sea moves: what floats follows it when the step itself stands still. */
  afloat: () => void;
  /** Whether the step shown brings its people by ship (the ship is drawn, they are not). */
  aboard: () => boolean;
  /** When the step playing began (performance.now()), for the music's clock. */
  startedAt: () => number;
  /**
   * What the stories show and hide (the sea's walls and the pillar, Gabaón,
   * Babilonia's hall and troops, the tales' objects): made once, hidden till
   * their steps, so their pipelines can be made ahead in idle time (scene.ts
   * warmLater) instead of in a story's first frames.
   */
  kit: () => THREE.Object3D[];
  /** Makes what the fall of Babilonia shows, in steps; gives it, to warm. */
  hall: () => Generator<unknown, THREE.Object3D, undefined>;
  /** The same for the Flood's things (flood.ts), once one of its steps is opened. */
  deluge: () => Generator<unknown, THREE.Object3D, undefined>;
  dispose: () => void;
};

export function createStory(ctx: StoryContext): StoryPlayer {
  const group = new THREE.Group();
  ctx.scene.add(group);
  // The actors are lit by the sky's lights (sky.ts).
  const actors = new Actors();
  // The model layer hears of the scene's copies only when their number changes.
  let shownCount = -1;
  let shownMarch: ModelInstance[] | null = null;
  /** A tableau's people and its act's, together. */
  let joined: { of: ModelInstance[]; more: ModelInstance[]; list: ModelInstance[] } | null = null;
  const publish = (march: ModelInstance[] | null) => {
    if (actors.count === shownCount && march === shownMarch) return;
    shownCount = actors.count;
    shownMarch = march;
    ctx.showModels(march ? [...actors.list(), ...march] : actors.list());
  };

  // The walls of water on both sides of the opened sea, and the pillar.
  // Each wall: deep blue at the foot, light where it curls at the top, its
  // crest uneven along the way.
  const wallGeometry = () => {
    const g = new THREE.BoxGeometry(1, 1, 1, 1, 6, 28).translate(0, 0.5, 0);
    const pos = g.getAttribute("position");
    const colors: number[] = [];
    const deep = new THREE.Color("#0e4f80");
    const light = new THREE.Color("#7cc6e6");
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      if (y > 0.99) pos.setY(i, 1 + Math.sin(pos.getZ(i) * 37) * 0.06 + Math.sin(pos.getZ(i) * 91) * 0.03);
      const c = deep.clone().lerp(light, y * y);
      colors.push(c.r, c.g, c.b);
    }
    g.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    g.computeVertexNormals();
    return g;
  };
  const wallMaterial = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.88, emissive: "#06263d" });
  const walls = [new THREE.Mesh(wallGeometry(), wallMaterial), new THREE.Mesh(wallGeometry(), wallMaterial)];
  const foamMaterial = new THREE.MeshBasicMaterial({ color: "#e9f4f8", transparent: true, opacity: 0.85 });
  const crests = walls.map(() => new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), foamMaterial));
  const pillarMaterial = new THREE.MeshBasicMaterial({ color: "#ffb347", transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending });
  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.8, 1, 16, 1, true).translate(0, 0.5, 0), pillarMaterial);
  const glowMaterial = new THREE.MeshBasicMaterial({ color: "#ff9d3a", transparent: true, opacity: 0.18, depthWrite: false, blending: THREE.AdditiveBlending });
  const glow = new THREE.Mesh(new THREE.CylinderGeometry(1, 1.4, 1, 16, 1, true).translate(0, 0.5, 0), glowMaterial);
  for (const m of [...walls, ...crests, pillar, glow]) {
    m.visible = false;
    group.add(m);
  }

  // The battle for Gabaón: its armies, storm, cave and sky (gabaon.ts).
  const gabaon = createGabaon(ctx);
  // The fall of Babilonia: the river's level, the hall, the writing, the troops (babylon.ts).
  // Made when its year comes or its first step starts (its hall's furniture
  // after, in steps: `hall`, below): it was 56-70 ms and ~10 MB of every
  // opening of the map.
  let babylon: Babylon | null = null;
  const babylonMade = () => (babylon ??= createBabylon(ctx));
  // The stories told with the weather (tales.ts).
  const tales = createTales(ctx);
  // The accounts staged at their place (stages.ts).
  // Made in idle time after the map opens (`kit`), or by the first of them
  // played before that: their props were 26-48 ms of the opening.
  let stages: Stages | null = null;
  const stagesMade = () => (stages ??= createStages(ctx));
  // The Flood (flood.ts), made when one of its steps is opened: what that step
  // shows at once, the rest in steps after it (`deluge`, below).
  let deluge: Flood | null = null;
  const floodMade = () => (deluge ??= createFlood(ctx));
  // The steps set out in data (tableau.ts).
  const tableaux = createTableaux(ctx);
  // What comes from the sky over them (signs.ts), made in idle time or by its first step.
  let signs: Signs | null = null;
  const signsMade = () => (signs ??= createSigns(ctx));
  // The accounts told in code by modules of their own (acts.ts).
  const acts = createActs(ctx);
  const altar = createInscribedAltar(ctx);

  let running: { step: StoryStep; start: number; resolve: () => void; duration: number; build: Built } | null = null;
  let frame = 0;
  let preparing: Promise<boolean> | null = null;
  let releaseStage: ((started: boolean) => void) | null = null;
  const finishPreparation = (started: boolean) => {
    if (!releaseStage) return;
    ctx.note?.(null);
    releaseStage(started);
    releaseStage = null;
    preparing = null;
  };
  // The step that has ended and whose people still stand there, the second it
  // is held at and the size they were last drawn.
  /** A tableau standing still whose town (the court they stand on) had not come yet: laid again once it has. */
  let waiting: { step: StoryStep; build: Built; t: number } | null = null;
  let resting: { step: StoryStep; build: Built; t: number; size: number } | null = null;

  type Built = {
    path: Path;
    members: Member[];
    part?: { a: THREE.Vector2; b: THREE.Vector2; ll: [LatLon, LatLon] };
    duration: number;
    ship: boolean;
    lastT: number;
    walls?: { town: string; marchers: ModelInstance[]; shown: boolean; framed: boolean; fired: Set<string>; lastT: number };
    /** Its shots, when the camera is directed (cinema.ts). */
    shots?: Shot[];
    /** Directed: the people's size, fixed for the step (not from the camera). */
    size?: number;
    /** A step of the battle for Gabaón. */
    gabaon?: GabaonPhase;
    /** A step of the fall of Babilonia. */
    babylon?: BabylonStage;
    /** A story told with the weather. */
    tale?: TaleScene;
    /** An account staged at its place. */
    stage?: StageScene;
    /** A step of the Flood. */
    flood?: FloodScene;
    /** A few people set out at its place (tableau.ts). */
    tableau?: string;
    /** What comes from the sky over them (signs.ts). */
    sign?: SignScene;
    /** A scene told in code (acts.ts). */
    act?: string;
  };
  const build = (step: StoryStep): Built => {
    const part = step.effects.find((e): e is Extract<Effect, { type: "partSea" }> => e.type === "partSea");
    const lls: LatLon[] = [];
    if (step.from) lls.push(step.from);
    if (part) {
      // Across, and on a little onto the far shore, where the people gather.
      const k = 0.6;
      lls.push(part.a, part.b, [part.b[0] + (part.b[0] - part.a[0]) * k, part.b[1] + (part.b[1] - part.a[1]) * k]);
    } else lls.push(step.to);
    const path = new Path(lls.length > 1 ? lls : [step.to, step.to], ctx);
    // A sea voyage: most of the way over water.
    let travel = step.travel;
    if (step.from && travel !== "none" && !part) {
      let wet = 0;
      for (let i = 1; i < 20; i++) {
        const t = i / 20;
        if (ctx.isWater(lerp(step.from[0], step.to[0], t), lerp(step.from[1], step.to[1], t))) wet++;
      }
      if (wet > 10) travel = "ship";
    }
    const members = travel === "ship" ? [] : company(travel);
    // The people the step names lead the company, each in their own likeness.
    const named = charactersOf(step.people, step.year);
    // A step nobody travels to (Edén, a journey's first place) still names
    // its people: they stand at the place, as many as are named. Not a
    // step whose scripted scene (tale, Gabaón, Babilonia) stages its own
    // people, and not a moved step, whose stand-ins would walk the way.
    const staged = step.effects.some((e) => e.type === "tale" || e.type === "gabaon" || e.type === "babylon" || e.type === "stage" || e.type === "flood" || e.type === "tableau" || e.type === "act");
    if (!members.length && travel !== "ship" && !staged && !step.from && named.length) members.push(...company("group").slice(0, named.length));
    members.filter((m) => m.kind === "person").forEach((m, i) => (m.character = named[i]));
    const g = step.effects.find((e): e is Extract<Effect, { type: "gabaon" }> => e.type === "gabaon");
    if (g) gabaon.begin(g.phase);
    const bab = step.effects.find((e): e is Extract<Effect, { type: "babylon" }> => e.type === "babylon");
    if (bab) babylonMade().begin(bab.stage);
    const tale = step.effects.find((e): e is Extract<Effect, { type: "tale" }> => e.type === "tale");
    if (tale) tales.begin(tale.scene);
    const stage = step.effects.find((e): e is Extract<Effect, { type: "stage" }> => e.type === "stage");
    if (stage) stagesMade().begin(stage.scene);
    const flooded = step.effects.find((e): e is Extract<Effect, { type: "flood" }> => e.type === "flood");
    if (flooded) floodMade().begin(flooded.scene);
    return {
      tableau: step.effects.find((e): e is Extract<Effect, { type: "tableau" }> => e.type === "tableau")?.id,
      sign: step.effects.find((e): e is Extract<Effect, { type: "sign" }> => e.type === "sign")?.scene,
      act: step.effects.find((e): e is Extract<Effect, { type: "act" }> => e.type === "act")?.scene,
      stage: stage?.scene,
      flood: flooded?.scene,
      tale: tale?.scene,
      gabaon: g?.phase,
      babylon: bab?.stage,
      path,
      members,
      part: part ? { a: new THREE.Vector2(...ctx.project(...part.a)), b: new THREE.Vector2(...ctx.project(...part.b)), ll: [part.a, part.b] } : undefined,
      duration: sceneSeconds({ ...step, travel }, path.length),
      ship: travel === "ship",
      lastT: 0,
      shots: step.shots ?? (step.effects.some((e) => e.type === "wallsFall") ? JERICHO_SHOTS : undefined),
      walls: ((w) =>
        w && {
          town: w.town,
          marchers: MARCHERS.map((model) => ({ model, position: new THREE.Vector3(), yaw: 0, scale: 1, dynamic: true })),
          shown: false,
          framed: false,
          fired: new Set<string>(),
          lastT: 0,
        })(step.effects.find((e): e is Extract<Effect, { type: "wallsFall" }> => e.type === "wallsFall")),
    };
  };

  // --- What the camera films: pure functions of the time ----------------------
  // The shots (cinema.ts) sample these at any second, ahead and behind, so
  // they hold no state: the same t gives the same place.

  let current: Built | null = null;
  /** Whether shots direct the camera in the step playing. */
  const directed = () => !!ctx.cinema?.directing && !!current?.shots;
  /** Whether the step playing is one for shots: then the old framing and
   *  following stay out, even once the user has taken the camera back. */
  const filmed = () => !!ctx.cinema && !!current?.shots;

  /** How far along its way the company is at t, and its shape. */
  const motion = (b: Built, t: number, s: number) => {
    // Jericó: the travelling ends as they reach the town; the march follows.
    const travelEnd = b.walls ? JERICHO.arrive : b.duration;
    const spacing = s * 0.75;
    const L = b.path.length;
    const column = b.members.reduce((m, x) => Math.max(m, x.behind), 0) * spacing;
    // Where the sea opens: the near shore, and the far one.
    const shoreA = b.part ? b.path.lengths[1] : 0;
    const shoreB = b.part ? b.path.lengths[2] : 0;
    // To the shore (0-3 s), wait while the sea opens (3-5 s), and all of
    // them across before it closes (5-11 s): the last one reaches the far
    // shore as the first walks on.
    const lead = b.part
      ? t < 3
        ? smooth(0, 3, t) * shoreA
        : t < 5
          ? shoreA
          : shoreA + smooth(5, 11, t) * (shoreB - shoreA + column)
      : smooth(0.3, travelEnd - 0.6, t) * (L + column);
    return { lead, L, column, spacing, shoreA, shoreB, travelEnd };
  };
  /** How far along the way the army's lead chariots are at t. */
  const chaseAt = (b: Built, t: number, s: number) => {
    const { L, shoreA, shoreB } = motion(b, t, s);
    // To the shore by 8 s, then into the sea after them, two thirds across when it closes.
    return b.part ? smooth(1.5, 8, t) * shoreA + smooth(8, 12.5, t) * (shoreB - shoreA) * 0.7 : smooth(1, b.duration, t) * L * 0.8;
  };
  /** The pillar stands behind the last of the company. */
  const pillarAt = (lead: number, column: number, spacing: number) => lead - column - spacing * 4;

  // Jericó's march: the wall pushed out some 18 m all around, kept while the town stays built.
  type Ring = { cx: number; cz: number; total: number; along: (d: number) => { x: number; z: number; yaw: number }; outline: [number, number][] };
  let ringCache: Ring | null = null;
  const marchRing = (town: string): Ring | null => {
    const outline = ctx.townOutline(town);
    if (!outline) return null;
    if (ringCache?.outline === outline) return ringCache;
    const cx = outline.reduce((a, p) => a + p[0], 0) / outline.length;
    const cz = outline.reduce((a, p) => a + p[1], 0) / outline.length;
    const ring = outline.map(([x, z]) => {
      const d = Math.hypot(x - cx, z - cz) || 1;
      return [x + ((x - cx) / d) * 18 * METER, z + ((z - cz) / d) * 18 * METER] as [number, number];
    });
    const lengths = [0];
    for (let i = 0; i < ring.length; i++) {
      const [ax, az] = ring[i];
      const [bx, bz] = ring[(i + 1) % ring.length];
      lengths.push(lengths[i] + Math.hypot(bx - ax, bz - az));
    }
    const total = lengths[ring.length];
    const along = (d: number) => {
      d = ((d % total) + total) % total;
      let i = 0;
      while (i < ring.length - 1 && lengths[i + 1] < d) i++;
      const [ax, az] = ring[i];
      const [bx, bz] = ring[(i + 1) % ring.length];
      const f = (d - lengths[i]) / (lengths[i + 1] - lengths[i] || 1);
      return { x: ax + (bx - ax) * f, z: az + (bz - az) * f, yaw: Math.atan2(bx - ax, bz - az) };
    };
    return (ringCache = { cx, cz, total, along, outline });
  };
  /** Where marcher i is at t (into out), and which way they face. */
  const marcherAt = (r: Ring, i: number, t: number, out: THREE.Vector3) => {
    const J = JERICHO;
    const gap = 2.6 * METER;
    const lead = smooth(J.march, J.blast - 0.5, t) * r.total * 1.5;
    // After the shout, every man straight ahead into the town (Josué 6:20).
    const inward = smooth(J.fallen - 0.5, J.end - 0.5, t);
    // Two abreast, so the column reads as an army.
    const p = r.along(lead + (MARCHERS.length - i - (i % 2)) * gap * 0.5);
    const side = (i % 2 ? 1 : -1) * 1.1 * METER;
    p.x += Math.cos(p.yaw) * side;
    p.z -= Math.sin(p.yaw) * side;
    const x = p.x + (r.cx - p.x) * inward * 0.75;
    const z = p.z + (r.cz - p.z) * inward * 0.75;
    out.set(x, ctx.groundAt(x, z), z);
    return inward > 0.02 ? Math.atan2(r.cx - p.x, r.cz - p.z) : p.yaw;
  };

  /** The subjects a step's shots can name (shots.mjs), as functions of t. */
  const subjects = (step: StoryStep, b: Built, s: number) => {
    const out = new THREE.Vector3();
    const ground = (x: number, z: number) => out.set(x, ctx.groundAt(x, z), z);
    const placeAt = (ll: LatLon): Subject => {
      const [x, z] = ctx.project(ll[0], ll[1]);
      return () => ({ pos: out.set(x, ctx.groundY(ll[0], ll[1]), z) });
    };
    const onWay = (d: (t: number) => number): Subject => (t) => ({ pos: out.copy(b.path.at(Math.max(0, Math.min(d(t), b.path.length)), out).pos) });
    const town = (): Subject => (t) => {
      const r = b.walls && marchRing(b.walls.town);
      if (r) return { pos: out.set(r.cx, ctx.groundAt(r.cx, r.cz), r.cz) };
      return placeAt(step.to)(t);
    };
    const marcher = (i: number): Subject => (t) => {
      const r = b.walls && marchRing(b.walls.town);
      if (!r || t < JERICHO.march) return town()(t);
      marcherAt(r, i, t, out);
      return { pos: out };
    };
    const byRef = (ref: SubjectRef | undefined): Subject => {
      if (ref == null) return placeAt(step.to);
      if (Array.isArray(ref)) return placeAt(ref);
      const own = (b.gabaon && gabaon.subject(ref, b.gabaon, s / 1.8)) || (b.babylon && babylonMade().subject(ref, b.babylon)) || (b.tale && tales.subject(ref, b.tale, s / 1.8)) || (b.stage && stagesMade().subject(ref, b.stage)) || (b.flood && floodMade().subject(ref, b.flood)) || (b.tableau && tableaux.subject(ref, b.tableau)) || (b.act && acts.subject(ref, b.act));
      if (own) return own;
      switch (ref) {
        case "@inscription": {
          const e = step.effects.find((x): x is InscriptionEffect => x.type === "inscription");
          return placeAt(e?.at ?? step.to);
        }
        case "@from":
          return placeAt(step.from ?? step.to);
        case "@to":
          return placeAt(step.to);
        case "@leader":
          return onWay((t) => motion(b, t, s).lead);
        case "@company":
          return onWay((t) => ((m) => m.lead - m.column / 2)(motion(b, t, s)));
        case "@rear":
          return onWay((t) => ((m) => m.lead - m.column)(motion(b, t, s)));
        case "@army":
          return onWay((t) => chaseAt(b, t, s));
        case "@pillar":
          return onWay((t) => ((m) => pillarAt(m.lead, m.column, m.spacing))(motion(b, t, s)));
        case "@sea":
          return (t) => (b.part ? { pos: out.set((b.part.a.x + b.part.b.x) / 2, 0, (b.part.a.y + b.part.b.y) / 2) } : placeAt(step.to)(t));
        case "@town":
          return town();
        case "@wall":
          // The foot of the wall where the head of the column is at the long
          // blast, facing into the town.
          return (t) => {
            const r = b.walls && marchRing(b.walls.town);
            if (!r) return town()(t);
            marcherAt(r, 0, JERICHO.blast, out);
            let best = r.outline[0];
            for (const p of r.outline) if (Math.hypot(p[0] - out.x, p[1] - out.z) < Math.hypot(best[0] - out.x, best[1] - out.z)) best = p;
            return { pos: ground(best[0], best[1]), yaw: Math.atan2(r.cx - best[0], r.cz - best[1]) };
          };
        case "@marchers":
          return marcher(Math.floor(MARCHERS.length / 2));
        case "@horns":
          return marcher(HORNS + 3);
        case "@ark":
          return marcher(ARK);
      }
      const p = ctx.place?.(ref);
      return p ? () => ({ pos: out.copy(p) }) : placeAt(step.to);
    };
    return byRef;
  };

  /** Hands the camera to a step's shots (or takes it back when it has none). */
  const direct = (step: StoryStep, b: Built) => {
    current = b;
    if (!b.shots || !ctx.cinema) {
      ctx.cinema?.release("none");
      return false;
    }
    // People drawn `scale` times life size, and the shots' metres with them;
    // Jericó's company a little larger than life (the march is real size).
    b.size = step.scale ? step.scale * 1.8 * METER : b.walls ? JERICHO_SIZE : Math.min(0.6, Math.max(0.00018, framingDistance(step, b) * 0.022));
    ctx.cinema.direct(b.shots, {
      ...ctx.shotEnv?.(),
      subject: subjects(step, b, b.size),
      // The whole ark needs room, unlike the close-ups at its door.
      wideSubject: b.flood ? { ref: "@flood", metres: NOAHS_ARK.long } : undefined,
      unit: step.scale ? b.size / 1.8 : METER,
      end: b.duration,
    });
    return true;
  };

  /**
   * How tall the people are drawn. Symbolic sizes, like a strategy game: they
   * stay readable at any zoom, never smaller than real people (1.8 m) when the
   * camera is down among them. A directed step keeps one size: its shots move
   * the camera, not the people. Once it has ended and the user has the camera
   * again, that size is only the most they get: coming closer brings them down
   * to life like the rest.
   */
  const sizeFor = (b: Built, over: boolean) => {
    const seen = Math.min(0.6, Math.max(0.00018, ctx.camera.position.distanceTo(ctx.target()) * 0.022));
    if (b.size == null) return seen;
    return over && !ctx.cinema?.owns ? Math.min(b.size, seen) : b.size;
  };

  const tmp = new THREE.Vector3();

  /** Draws a step's scene at time t (seconds). */
  let fallenTown: string | null = null;
  const jericho = (to: LatLon, w: NonNullable<Built["walls"]>, t: number, live: boolean) => {
    const J = JERICHO;
    const cue = (name: StorySound, time: number, volume = 0.7) => {
      const key = `${name}@${time}`;
      if (!live || t < time || w.fired.has(key)) return;
      w.fired.add(key);
      // Only near its moment: seeking past it stays silent.
      if (t - time < 0.5) ctx.sound(name, volume);
    };
    // Down to the town, close enough for its real walls to be built (shots
    // bring the camera there themselves).
    if (t >= J.arrive && !w.framed && !filmed()) {
      w.framed = true;
      const outline = ctx.townOutline(w.town);
      const [x, z] = outline
        ? [outline.reduce((a, p) => a + p[0], 0) / outline.length, outline.reduce((a, p) => a + p[1], 0) / outline.length]
        : ctx.project(...to);
      ctx.frame([new THREE.Vector3(x, ctx.groundAt(x, z), z)], 0.022);
    }
    cue("march", J.march, 0.5);
    cue("ramsHorn", 7.5);
    cue("march", 10.5, 0.5);
    cue("ramsHorn", 10.8);
    cue("ramsHorn", 13.6);
    cue("longBlast", J.blast, 0.8);
    cue("warCry", J.shout, 0.8);
    cue("wallsFall", J.fall, 0.9);
    // Seconds since the walls gave way: debris.ts brings them down block by block.
    ctx.fallWalls(w.town, t >= J.fall ? t - J.fall : null);
    fallenTown = t >= J.fall ? w.town : fallenTown;

    // Clouds of dust roll up all along the wall as it comes down, and drift.
    const dt = Math.max(0, Math.min(0.1, t - w.lastT));
    w.lastT = t;
    const ringNow = live && t > J.fall - 0.2 && t < J.fallen + 1.5 ? ctx.townOutline(w.town) : null;
    if (ringNow && dt > 0) {
      const n = Math.round(dt * (t < J.fallen ? 160 : 40));
      for (let i = 0; i < n; i++) {
        const k = Math.random() * ringNow.length;
        const a = ringNow[Math.floor(k)];
        const b = ringNow[(Math.floor(k) + 1) % ringNow.length];
        const f = k % 1;
        const x = a[0] + (b[0] - a[0]) * f;
        const z = a[1] + (b[1] - a[1]) * f;
        ctx.emit("dust", new THREE.Vector3(x, ctx.groundAt(x, z) + 2 * METER, z), 1, 6, 1.2);
      }
    }
    const ring = t >= J.march ? marchRing(w.town) : null;
    if (!ring) {
      w.shown = false;
      return;
    }
    w.marchers.forEach((m, i) => (m.yaw = marcherAt(ring, i, t, m.position)));
    w.shown = true;
  };
  const at = (step: StoryStep, b: Built, t: number, live = true, over = false) => {
    // Copies given a clip (ModelInstance.clip: a soldier's fall) play it on this clock.
    clipClock.value = t;
    const T = b.duration;
    const s = sizeFor(b, over);
    const crossing = !!b.part;
    const hasPursuit = step.effects.some((e) => e.type === "pursuit");
    const night = step.effects.some((e) => e.type === "night");
    const { lead, L, column, spacing, shoreA, travelEnd } = motion(b, t, s);

    actors.begin();
    const walking = L > 0 && t > 0.3 && t < travelEnd - 0.6;
    if (b.ship) {
      // By ship.
      const { pos, yaw } = b.path.at(smooth(0.3, T - 0.6, t) * L, tmp);
      actors.ship(pos, yaw, s * 2.2, t * 2);
    }
    // On the crossing the view stays on the sea; elsewhere it follows them.
    if ((b.members.length || b.ship) && !crossing && !filmed()) {
      const head = b.path.at(Math.min(lead, L), new THREE.Vector3()).pos;
      if (t > 0.4 && t < travelEnd - 0.4) ctx.follow(head);
    }
    // At Jericó the symbols give way to the real-size marchers.
    if (!b.walls || t < JERICHO.arrive) for (const m of b.members) {
      const d = lead - m.behind * spacing;
      const { pos, yaw } = b.path.at(Math.min(d, L), tmp);
      const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
      pos.addScaledVector(right, m.across * spacing);
      // Those who haven't left yet wait at the start; those who arrived gather.
      if (d > L) pos.addScaledVector(new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)), -Math.min(d - L, 6 * spacing) * 0.3);
      const bob = walking ? t * 9 + m.phase : 0;
      // Each sways a little across the way and doesn't face exactly along it.
      pos.addScaledVector(right, Math.sin(t * 0.6 + m.phase) * 0.12 * spacing);
      const own = yaw + m.turn + (m.kind === "sheep" ? Math.sin(t * 0.4 + m.phase) * 0.4 : 0);
      if (m.kind === "person") actors.person(pos, own, s, m.robe, bob, m.character);
      else actors.animal(m.kind, pos, own, m.kind === "camel" ? s * 1.3 : m.kind === "donkey" ? s * 1.1 : s * 0.8, bob);
    }

    // How long since the last frame drawn (for the particles), only when
    // playing. Before the sea, whose spray uses it.
    const fdt = live ? Math.max(0, Math.min(0.1, t - b.lastT)) : 0;
    b.lastT = t;

    // The sea opens at night with a strong east wind (Éxodo 14:21) and closes
    // over the army at dawn (14:27).
    const open = crossing ? smooth(3, 5, t) * (1 - smooth(12.5, 14.5, t)) : 0;
    storyUniforms.partAmount.value = open;
    if (b.part) {
      storyUniforms.partA.value.copy(b.part.a);
      storyUniforms.partB.value.copy(b.part.b);
      storyUniforms.partWidth.value = Math.max(0.12, s * 5);
      const ab = b.part.b.clone().sub(b.part.a);
      const len = ab.length();
      const yaw = Math.atan2(ab.x, ab.y);
      const normal = new THREE.Vector2(ab.y, -ab.x).normalize();
      const height = open * Math.max(0.2, s * 3.6);
      walls.forEach((w, i) => {
        const side = i ? 1 : -1;
        const off = storyUniforms.partWidth.value * open * side;
        const mid = b.part!.a.clone().add(b.part!.b).multiplyScalar(0.5).addScaledVector(normal, off);
        w.position.set(mid.x, 0, mid.y);
        w.rotation.set(0, yaw, 0);
        w.scale.set(Math.max(0.02, s * 0.6), Math.max(0.001, height), len);
        w.visible = open > 0.01;
        // Spray blowing off the top of the walls of water in the east wind.
        if (fdt > 0 && open > 0.3)
          for (let i = 0; i < Math.round(fdt * 30); i++) {
            const along = (Math.random() - 0.5) * len;
            const p = new THREE.Vector3(mid.x + Math.sin(yaw) * along, height, mid.y + Math.cos(yaw) * along);
            ctx.emit("spray", p, 1, (s / METER) * 0.5, (s / METER) / 1.8 * 0.5);
          }
        const c = crests[i];
        c.position.set(mid.x, height, mid.y);
        c.rotation.set(0, yaw, 0);
        c.scale.set(Math.max(0.03, s * 0.75), Math.max(0.005, s * 0.1), len * 0.98);
        // The shaded crest of the wall is enough; a foam bar looked like tiles.
        c.visible = false;
      });
    } else for (const m of [...walls, ...crests]) m.visible = false;

    // The army: chariots coming from the start of the way, gaining on the
    // people, and swallowed by the sea when it closes.
    if (hasPursuit) {
      const appear = smooth(1.5, 3, t);
      // To the shore by 8 s, then into the sea after them, two thirds across
      // when it closes.
      const chase = chaseAt(b, t, s);
      const sink = crossing ? smooth(12.8, 14.8, t) : 0;
      if (appear > 0 && sink < 1)
        for (let i = 0; i < 12; i++) {
          const d = chase - Math.floor(i / 3) * spacing * 2.6;
          if (d < 0) continue;
          const { pos, yaw } = b.path.at(d, tmp);
          const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
          pos.addScaledVector(right, ((i % 3) - 1) * spacing * 1.6);
          actors.chariot(pos, yaw, s * 1.2, t * 6 + i, sink * 1.5);
          // Dust behind the wheels (on dry ground; spray once in the sea).
          if (fdt > 0 && Math.random() < fdt * 6) ctx.emit(sink > 0 || d > shoreA ? "spray" : "dust", pos.clone(), 1, (s / METER) * 0.6, (s / METER) / 1.8 * 0.35);
        }
    }

    // The pillar of fire, between Israel and the Egyptians (Éxodo 14:19, 20).
    const pillarOn = step.effects.some((e) => e.type === "pillar") && (!crossing || t < 9);
    pillar.visible = glow.visible = pillarOn;
    if (pillarOn) {
      const tail = pillarAt(lead, column, spacing);
      const { pos } = b.path.at(Math.max(0, tail), tmp);
      const h = Math.max(0.6, s * 14);
      pillar.position.copy(pos);
      pillar.scale.set(s * 0.7, h, s * 0.7);
      glow.position.copy(pos);
      glow.scale.set(s * 1.2, h * 1.02, s * 1.2);
      pillarMaterial.opacity = 0.55 + Math.sin(t * 7) * 0.08;
      // Flames licking up it, sparks flying off.
      if (fdt > 0) {
        const k = s / METER / 1.8;
        for (let i = 0; i < Math.round(fdt * 40); i++) ctx.emit("fire", pos.clone().setY(pos.y + Math.random() * h * 0.9), 1, k * 0.8, k * 0.9);
        for (let i = 0; i < Math.round(fdt * 25); i++) ctx.emit("spark", pos.clone().setY(pos.y + Math.random() * h), 1, k * 0.6, k);
      }
    }

    if (b.walls) jericho(step.to, b.walls, t, live);
    const battle = b.gabaon ? gabaon.at(b.gabaon, t, s / 1.8, live) : b.babylon ? babylonMade().at(b.babylon, t, live) : b.tale ? tales.at(b.tale, t, s / 1.8, live) : b.stage ? stagesMade().at(b.stage, t, live) : b.flood ? floodMade().at(b.flood, t, live) : b.tableau ? tableaux.at(b.tableau, t, live) : b.act ? acts.at(b.act, t, live) : null;
    // Beside a tableau, an act sets out things alone: the wreck behind the fire at Malta.
    if (b.act && b.tableau && battle) {
      // Both have something to show: one list, the same while both theirs are.
      const more = acts.at(b.act, t, live).list;
      if (joined?.of !== battle.list || joined.more !== more) joined = { of: battle.list, more, list: [...battle.list, ...more] };
      battle.list = joined.list;
    }

    const sign = b.sign && b.tableau ? signsMade().at(b.sign, b.tableau, t, live) : null;

    // Night falls (and lifts at dawn as the sea closes).
    const dark = night ? Math.min(smooth(0, 2.5, t), 1 - smooth(12, 15, t)) : 0;
    setStoryNight(Math.max(dark, battle?.night ?? 0, sign?.night ?? 0));
    // The weather on the water: a storm rising and falling with the step, or
    // the strong east wind that held the sea open all night (Éxodo 14:21).
    const storm = step.effects.find((e) => e.type === "storm");
    if (storm) {
      const k = smooth(0, 3, t) * (1 - smooth(T - 2, T, t));
      setSeaWeather({ wind: 6 + ((storm.wind ?? 20) - 6) * k, storm: k, ...(storm.direction !== undefined ? { direction: storm.direction } : {}) }, true);
    } else if (crossing) setSeaWeather({ wind: 5 + 11 * open, direction: Math.PI, storm: 0.3 * open });
    // The map's weather: the step's own, the battle's storm, a storm at sea
    // (wind, rain, lightning), the east wind that held the sea open all
    // night (Éxodo 14:21); otherwise fair.
    const told = step.effects.find((e): e is Extract<Effect, { type: "weather" }> => e.type === "weather");
    if (told) {
      const { type: _t, ...w } = told;
      void _t;
      setWeatherStory(w);
    } else if (sign) setWeatherStory(sign.weather);
    else if (battle && "weather" in battle && battle.weather) setWeatherStory(battle.weather);
    else if (storm) {
      const k = smooth(0, 3, t) * (1 - smooth(T - 2, T, t));
      setWeatherStory({ mode: "storm", rain: 0.4 + 0.5 * k, storm: k, wind: 6 + ((storm.wind ?? 20) - 6) * k, ...(storm.direction !== undefined ? { windDir: storm.direction } : {}) });
    } else if (crossing) setWeatherStory({ mode: "clear", cover: 0.1, wind: 5 + 11 * open, windDir: Math.PI, dust: 0, haze: 0.1 });
    else setWeatherStory(FAIR_WEATHER);
    // Its colours come and go with the step, never at once.
    const grade = step.effects.find((e): e is Extract<Effect, { type: "grade" }> => e.type === "grade");
    if (grade) setStoryGrade(grade, (grade.amount ?? 1) * smooth(0, 3, t) * (1 - smooth(T - 2, T, t)));
    else setStoryGrade(null);
    const written = step.effects.find((e): e is InscriptionEffect => e.type === "inscription");
    if (written) {
      altar.show(written);
      // What it says, once there has been time to look at it.
      const [from, until] = written.when ?? [7, T];
      ctx.note?.(t > from && t < until ? written.note : null);
    }
    publish(battle ? battle.list : b.walls?.shown ? b.walls.marchers : null);
    if (directed()) ctx.cinema!.at(t);
  };

  const clear = () => {
    actors.begin();
    publish(null);
    for (const m of [...walls, ...crests, pillar, glow]) m.visible = false;
    if (fallenTown) ctx.fallWalls(fallenTown, null);
    fallenTown = null;
    gabaon.clear();
    babylon?.clear();
    tales.clear();
    stages?.clear();
    deluge?.clear();
    tableaux.clear();
    signs?.clear();
    acts.clear();
    if (altar.group.visible) {
      altar.clear();
      ctx.note?.(null);
    }
    storyUniforms.partAmount.value = 0;
    setStoryNight(0);
    setStoryGrade(null);
    setSeaWeather(null);
    setWeatherStory(null);
  };

  const stop = () => {
    cancelAnimationFrame(frame);
    finishPreparation(false);
    resting = null;
    waiting = null;
    const r = running;
    running = null;
    clear();
    ctx.requestRender();
    r?.resolve();
  };

  // Only a company on its way or a ship is sized by the view; the scripted
  // scenes' people and Jericó's march have a size of their own.
  const rest = (step: StoryStep, b: Built, t: number) => {
    if (b.tableau && tableaux.waits(b.tableau)) waiting = { step, build: b, t };
    if ((b.members.length || b.ship) && !b.walls && !b.gabaon && !b.babylon && !b.tale && !b.stage && !b.flood && !b.tableau && !b.act) resting = { step, build: b, t, size: sizeFor(b, true) };
  };
  const settle = () => {
    if (!resting || directed()) return;
    const size = sizeFor(resting.build, true);
    // Drawn again only for a change one could see: a still view costs nothing.
    if (Math.abs(size / resting.size - 1) < 0.02) return;
    resting.size = size;
    at(resting.step, resting.build, resting.t, false, true);
    ctx.requestRender();
  };

  const tick = () => {
    if (!running) return;
    const now = performance.now();
    if (preparing && running.build.tableau) {
      // Keep the first pose so the town and its shaders load in view.
      // Give control back immediately on a camera takeover. A missing
      // asset must not prevent the rest of the journey from playing.
      if (directed() && now - running.start < 20_000 && tableaux.waits(running.build.tableau)) {
        at(running.step, running.build, 0, false);
        frame = requestAnimationFrame(tick);
        return;
      }
      running.start = now;
      finishPreparation(true);
    }
    const t = (now - running.start) / 1000;
    at(running.step, running.build, Math.min(t, running.duration));
    ctx.requestRender();
    if (t >= running.duration) {
      const r = running;
      running = null;
      // The company stays where it arrived until the next step.
      rest(r.step, r.build, r.duration);
      if (resting && !r.build.part && r.build.path.length > 0 && !filmed()) ctx.arrived(r.build.path.at(r.build.path.length, new THREE.Vector3()).pos);
      r.resolve();
      return;
    }
    frame = requestAnimationFrame(tick);
  };

  const framingPoints = (step: StoryStep, b: Built) => {
    const pts: THREE.Vector3[] = [];
    if (b.part) {
      // The shore and the way across, with a little of the way there.
      const shore = b.path.lengths[1];
      pts.push(new THREE.Vector3(b.part.a.x, 0, b.part.a.y), new THREE.Vector3(b.part.b.x, 0, b.part.b.y), b.path.at(Math.max(0, shore - b.part.a.distanceTo(b.part.b) * 0.6)).pos.clone());
    } else for (const ll of [step.from, step.to]) if (ll) pts.push(new THREE.Vector3(...((p) => [p[0], 0, p[1]] as const)(ctx.project(...ll))));
    return pts;
  };
  /** How far the camera stands to see the whole step. */
  function framingDistance(step: StoryStep, b: Built) {
    const size = new THREE.Box3().setFromPoints(framingPoints(step, b)).getSize(new THREE.Vector3());
    return b.part ? Math.max(7, Math.max(size.x, size.z) * 1.6) : Math.min(380, Math.max(16, Math.max(size.x, size.z) * 1.5));
  }
  const framing = (step: StoryStep, b: Built) => ctx.frame(framingPoints(step, b), framingDistance(step, b));

  return {
    play(step) {
      stop();
      const b = build(step);
      // A step with nobody travelling keeps the view it was given; one
      // with shots is filmed by them.
      if (!direct(step, b) && (step.from || b.part)) framing(step, b);
      // Its water and sky at once: the map draws a frame before the first
      // tick, which showed dry land between two steps of the Flood.
      if (b.flood) at(step, b, 0, false);
      // The first shot of the temple lasts 4.2 s, often less than it
      // takes to build the court. Start all the clocks together.
      if (b.tableau && directed() && tableaux.waits(b.tableau)) {
        preparing = new Promise<boolean>((resolve) => (releaseStage = resolve));
        ctx.note?.("Preparando el templo…");
      }
      return new Promise<void>((resolve) => {
        running = { step, start: performance.now(), resolve, duration: b.duration, build: b };
        frame = requestAnimationFrame(tick);
      });
    },
    seek(step, t) {
      stop();
      const b = build(step);
      direct(step, b);
      at(step, b, t, false);
      if (t >= b.duration) rest(step, b, b.duration);
      else if (b.tableau && tableaux.waits(b.tableau)) waiting = { step, build: b, t };
      ctx.requestRender();
      // The shot has just moved the camera: the relief and the ground drawn
      // there follow in the next frames, and the people and the camera stand
      // on them again (a still taken at once could be under the ground).
      let again = 3;
      const settled = () => {
        at(step, b, t, false, t >= b.duration);
        ctx.requestRender();
        if (--again) frame = requestAnimationFrame(settled);
      };
      frame = requestAnimationFrame(settled);
    },
    stop,
    cast(step) {
      // (Aboard, nobody is drawn but the ship.)
      const named = step.travel === "ship" ? [] : charactersOf(step.people, step.year);
      const all = step.effects.flatMap((e): string[] => (e.type === "tableau" ? tableaux.models(e.id) : e.type === "stage" ? stagesMade().models(e.scene) : e.type === "flood" ? floodMade().models(e.scene) : e.type === "tale" ? tales.models(e.scene) : e.type === "babylon" ? (babylon?.models(e.stage) ?? []) : e.type === "act" ? acts.models(e.scene) : []));
      // Of a scene set out, only who is in it: Jesús at twelve has a model of his own.
      const people = all.length ? all.filter((m) => named.includes(m) || step.people?.includes(personOfModel(m, () => true) ?? "")) : named;
      const own = [...new Set([...people, ...step.effects.flatMap((e) => (e.type === "tableau" ? tableaux.first(e.id) : []))])];
      return { models: [...new Set([...own, ...all])], named: own.length };
    },
    settle,
    afloat() {
      if (running) return;
      actors.float();
      tales.afloat();
      deluge?.afloat();
      acts.afloat();
      if (waiting && !tableaux.waits(waiting.build.tableau!)) {
        const { step, build: b, t } = waiting;
        waiting = null;
        at(step, b, t, false, t >= b.duration);
        ctx.requestRender();
      }
    },
    aboard: () => (running?.build ?? resting?.build)?.ship === true,
    preparing: () => preparing,
    startedAt: () => running?.start ?? performance.now(),
    /** What is hidden until a step shows it, to warm (Babilonia's is `hall`). Makes the staged accounts' props. */
    kit: () => [group, gabaon.group, tales.group, stagesMade().group, tableaux.group, signsMade().group, altar.group],
    *hall() {
      const b = babylonMade();
      do yield;
      while (!b.furnish());
      return b.group;
    },
    *deluge() {
      const f = floodMade();
      do yield;
      while (!f.furnish());
      return f.group;
    },
    dispose() {
      stop();
      gabaon.dispose();
      babylon?.dispose();
      tales.dispose();
      stages?.dispose();
      deluge?.dispose();
      tableaux.dispose();
      signs?.dispose();
      acts.dispose();
      altar.dispose();
      for (const m of [...walls, ...crests, pillar, glow]) m.geometry.dispose();
      for (const m of [wallMaterial, foamMaterial, pillarMaterial, glowMaterial]) m.dispose();
      ctx.scene.remove(group);
    },
  };
}
