// The battle for Gabaón (Josué 10), played as six story steps, each a phase
// of the effect `{ type: "gabaon", phase }` (journeys.json, journey
// "gabaon"). Research: ~/trivia-research-cache/research/stories/gabaon.md.
//
// 1. siege: the five Amorite kings camp around Gabaón (Josué 10:1-5): their
//    companies all round the hill, the five together before the nearest.
// 2. march: Josué's army climbs all night from Guilgal, with torches (10:6-9),
//    and comes over the last crest: the kings' fires round the town below.
// 3. rout: at dawn Israel falls on the camps; the Amorites flee west by the
//    ascent of Bet-Horón (10:9, 10).
// 4. hail: great hailstones fall on them on the descent of Bet-Horón (10:11).
//    They are shown running, nobody struck.
// 5. sun: Josué, near the valley of Ayalón, asks that the sun stand still over
//    Gabaón and the moon over the valley; the sun holds its place for about a
//    whole day while the pursuit goes on (10:12-14).
// 6. cave: the five kings hide in the cave of Maquedá and are shut in with
//    great stones (10:16-18).
// 7. kings: after the pursuit the stones are rolled away and the five kings
//    brought out before Josué, who tells his men not to be afraid; at sunset
//    the cave is closed again (10:22-27). Told without the executions: the
//    kings are led out of sight before the evening comes.
//
// Like the rest of story.ts, every frame is a pure function of the step's
// second t (positions, falls, the sky), so seeking shows the same picture.
// The fallen play their model's fall clip (ModelInstance.clip, from the
// moment they fall on the story's clock) where the model has one, and topple
// only where it hasn't.
// Only the particles (hail, dust, smoke) and the sounds need playing.
//
// The ways are kilometres long and the people life size: each shot
// (journeys.json) films them farther along (`Legs`), walking or running as fast
// as men do. A column drawn six times life size, or run over the hills in
// seconds, was specks from afar and a blur from near.
//
// Illustration, not from the Bible: the numbers of men, the tents, the
// companies' order, where the five kings stood, the torches and the fires, the routes between the named places, the storm clouds, where
// Josué stood and the cave's look.
import * as THREE from "three";
import { METER } from "./units";
import { setCelestialOverride, setStoryFill, sunAt } from "./sky";
import { placeById } from "./atlas.mjs";
import { MODELS, type ModelInstance } from "./models";
import type { StorySound } from "./ambience";
import type { VfxKind } from "./vfx";
import type { Subject } from "./cinema";
import { walks } from "./actKit";
import { ANGRY_WALK } from "./codeClips";
import { createHailFall } from "./hailFall";
import { AT_EACH, CAVE_STONES, createCave, pusherAt, stoneAt } from "./gabaonCave";
import { steppedClip } from "./animation";
import { Pictures, softDot, tongue } from "./signs";
import { GABAON_LENGTH } from "./storyTimes";

type LatLon = [number, number];

export type GabaonPhase = "siege" | "march" | "rout" | "hail" | "sun" | "cave" | "kings";
export const GABAON_PHASES: GabaonPhase[] = ["siege", "march", "rout", "hail", "sun", "cave", "kings"];


/** The subjects its shots can name (shots.mjs STORY_SUBJECTS). */
export const GABAON_SUBJECTS = ["@israel", "@amorites", "@josue", "@sun", "@moon", "@cave", "@kings"] as const;

export type GabaonContext = {
  scene: THREE.Scene;
  camera: THREE.Camera;
  project: (lat: number, lon: number) => [number, number];
  groundAt: (x: number, z: number) => number;
  /** The ground as drawn (above the samples where a chunk stands higher). */
  standAt?: (x: number, z: number) => number;
  sound: (name: StorySound, volume?: number) => void;
  emit: (kind: VfxKind, at: THREE.Vector3, count: number, spread?: number, scale?: number) => void;
  /** A short line on screen (the hours passing), or none. */
  note?: (text: string | null) => void;
  /** Weathered limestone (webgpu/materials.ts), for the cave. */
  rock?: () => THREE.Material;
};

const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const ll = (id: string, fallback: LatLon): LatLon => {
  const p = placeById.get(id);
  return p ? [p.lat, p.lon] : fallback;
};

// --- The land ------------------------------------------------------------------
// The named places come from places.json; the ways between them are drawn
// along the valleys and ridges, as an illustration.
const GABAON = ll("gabaon", [31.847, 35.184]);
const GUILGAL = ll("guilgal", [31.89, 35.46]);
const BET_HORON_ALTA: LatLon = [31.885, 35.113];
const BET_HORON_BAJA: LatLon = [31.894, 35.088];
const AYALON = ll("ayalon", [31.838, 35.022]);
const AZECA = ll("azeca", [31.7, 34.936]);
const MAQUEDA = ll("maqueda", [31.733, 34.952]);
// Where Israel gathers east of Gabaón at the end of the night.
const STAGING: LatLon = [GABAON[0] + 0.002, GABAON[1] + 0.014];
// Just over the last crest before Gabaón, 1 km from it: from there one looks down on
// the valley round its hill (found on the fine terrain).
const CREST: LatLon = [31.8487, 35.1944];
// Up from the Jordan valley by the hills north of Jerusalén.
const MARCH_WAY: LatLon[] = [GUILGAL, [31.878, 35.41], [31.866, 35.35], [31.868, 35.29], [31.858, 35.235], STAGING, CREST];
// From the camps west to the ascent of Bet-Horón, down its descent, south
// through the valley of Ayalón and on to Azecá.
const FLIGHT_WAY: LatLon[] = [
  [GABAON[0] + 0.001, GABAON[1] - 0.006],
  [31.858, 35.155],
  [31.872, 35.132],
  BET_HORON_ALTA,
  BET_HORON_BAJA,
  [31.872, 35.055],
  [31.848, 35.03],
  AYALON,
  [31.8, 34.995],
  [31.76, 34.97],
  // Clear of Maquedá's houses, east of it: the rout ran through them.
  [31.735, 34.9615],
  [31.725, 34.952],
  AZECA,
];
// Josué below Bet-Horón Baja, over the valley of Ayalón (Perspicacia «Ayalón»: he was probably near that plain),
// on a brow open both to it and toward Gabaón (found on the fine terrain; 200 m lower a hill stood before each).
const JOSUE: LatLon = [31.8872, 35.0716];
// The cave by Maquedá (Perspicacia «Maquedá»: many caves near the site).
const CAVE: LatLon = [MAQUEDA[0] - 0.0012, MAQUEDA[1] + 0.0028];
// The five kings' camps round Gabaón: compass bearings from the town, Adoni-Zédec's first (the kings came up from the south).
const CAMP_BEARINGS = [160, 110, 215, 280, 345];
/** Metres from the town's middle to the companies' first row, in the valley round its hill, and to the tents behind them. */
const LINES = 430;
const TENTS = 520;
/** Companies round it, one every so many degrees from Adoni-Zédec's. */
const COMPANIES = 14;

/** A way over the ground, in world units. */
class Way {
  xz: [number, number][];
  lengths = [0];
  constructor(lls: LatLon[], project: GabaonContext["project"]) {
    this.xz = lls.map(([a, b]) => project(a, b));
    for (let i = 1; i < this.xz.length; i++) this.lengths.push(this.lengths[i - 1] + Math.hypot(this.xz[i][0] - this.xz[i - 1][0], this.xz[i][1] - this.xz[i - 1][1]));
  }
  get length() {
    return this.lengths[this.lengths.length - 1];
  }
  /** How far along the way its point i is. */
  to(i: number) {
    return this.lengths[Math.max(0, Math.min(this.lengths.length - 1, i))];
  }
  /** Position and heading at distance d (beyond the ends, straight on). */
  at(d: number) {
    const L = this.lengths;
    let i = 1;
    while (i < L.length - 1 && L[i] < d) i++;
    const [ax, az] = this.xz[i - 1];
    const [bx, bz] = this.xz[i];
    const seg = L[i] - L[i - 1] || 1;
    const f = (d - L[i - 1]) / seg;
    return { x: ax + (bx - ax) * f, z: az + (bz - az) * f, yaw: Math.atan2(bx - ax, bz - az) };
  }
}

/** Seconds of the kings step (Josué 10:22-27): the stones rolled away, the
 *  kings out and before Josué, led away, the stones back at sunset. */
/** The five, in the order the account names them (10:3): each in clothes of his own (aliases.json), or nobody could tell them from their men. */
const KING_NAMES = ["adoni-zedec", "hoham", "piram", "jafia-1", "debir"];
const KINGS = { open: [0.1, 2] as const, out: [1.2, 4.6] as const, away: 13.4, close: [13.3, 16] as const };

/** Metres a second: a march by night, and men running for their lives or after them. */
const MARCH_SPEED = 1.5;
const RUN = 4.2;
/** From which second of a step, how many metres along its way the head of the column is (a cut of the camera at each); less than 0: before the way's end. */
type Legs = readonly (readonly [from: number, metres: number])[];
/** Up out of the Jordan valley, with the camp below; in the hills; and over the crest before Gabaón. */
const MARCH_LEGS: Legs = [[0, 3730], [4.8, 13380], [9.6, -4.5]];
/** At dawn in the nearest camp; then up toward Bet-Horón. */
const ROUT_LEGS: Legs = [[0, 0], [4.6, 3640], [10, 3890]];
/** From which second the sun's step films the pursuit, down in the valley of Ayalón. */
const PURSUIT: readonly [from: number, metres: number] = [12.6, 14500];
const legAt = (legs: Legs, t: number) => legs.findLast(([from]) => t >= from) ?? legs[0];
const metresOn = (w: Way, metres: number) => (metres < 0 ? w.length / METER + metres : metres);
/** How far behind the last of the Amorites Israel's first men come. */
const BEHIND = 18;

/** The hail step: from which second, how far down the descent (0-1) the army is. */
const HAIL_SPEED = 4.6;
const HAIL_PLACES: [number, number][] = [[-1, 0.22], [4.6, 0.42], [9.4, 0.55]];

/** The sun's step: when Josué turns from the sun to the moon; and which way from him (a heading) his commanders stand. */
const TURNS = [7.4, 8.6] as const;
const COMMANDERS = 3.3;

/** The step at the cave: when the kings run in, when Josué comes, and when the stones are rolled (Josué 10:16-18). */
const CAVE_T = { in: [0.4, 5.6], josue: [5.4, 7.8], roll: [7, 10] } as const;
/** From how far out they come running, in sight all the way (metres from the mouth). */
const KINGS_FROM = 26;
/** How far each stone is over the mouth (0-1) at t; and whether it is on its way there (1) or away from it (-1). */
const shutAt = (phase: "cave" | "kings", i: number, t: number) =>
  phase === "cave"
    ? { k: smooth(CAVE_T.roll[0] + i * 0.3, CAVE_T.roll[1] - (CAVE_STONES - 1 - i) * 0.3, t), dir: 1 }
    : { // The outer stones first, then those behind them.
        k: 1 - smooth(KINGS.open[0] + (CAVE_STONES - 1 - i) * 0.3, KINGS.open[1] - i * 0.3, t) + smooth(KINGS.close[0] + i * 0.25, KINGS.close[1] - (CAVE_STONES - 1 - i) * 0.25, t), dir: t < (KINGS.open[1] + KINGS.close[0]) / 2 ? -1 : 1 };

/** A copy is down (a fall clip playing, or toppled). */
const down = (o: ModelInstance) => !!o.clip || !!o.tilt;
/** Which fall clip a model has, if any (models.json `anim`). */
const fallClip = (model: string, side: number) => {
  const clips = MODELS[model]?.anim?.clips;
  if (!clips) return null;
  const name = side > 0 ? "fall-back" : "fall-front";
  return clips[name] ? name : clips["fall-back"] ? "fall-back" : null;
};

/** A soldier: where he stands in the ranks, his own sway, and when he falls (Infinity: never). */
type Man = { row: number; col: number; jx: number; jz: number; ph: number; fall: number; side: number; torch: boolean; camp: number; cx: number; cz: number };

function army(count: number, cols: number, seed: number, falls: { share: number; from: number; to: number } | null): Man[] {
  let s = seed;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const out: Man[] = [];
  for (let i = 0; i < count; i++) {
    const a = rnd() * Math.PI * 2;
    const r = Math.sqrt(rnd());
    out.push({
      row: Math.floor(i / cols),
      col: i % cols,
      jx: rnd() - 0.5,
      jz: rnd() - 0.5,
      ph: rnd(),
      fall: falls && rnd() < falls.share ? falls.from + rnd() * (falls.to - falls.from) : Infinity,
      side: rnd() < 0.5 ? -1 : 1,
      torch: i % 6 === 2,
      camp: i % CAMP_BEARINGS.length,
      cx: Math.cos(a) * r,
      cz: Math.sin(a) * r,
    });
  }
  return out;
}

const AMORITES = 250;
const ISRAEL = 200;
/** Of the besiegers: in the company the camera is with, and in each of the others. */
const NEAREST = 90;
const COMPANY = 28;
const BESIEGERS = NEAREST + COMPANY * (COMPANIES - 1);
const COLS = 6;
/**
 * No plants where the cave's mouth is, nor where the camera runs or stands
 * among the armies (they closed over it, and men stood in them to the waist):
 * middles in the world and metres round them. Nor fields (sceneLand.ts): the
 * night's march went over the hills' terraces, whose walls cut the men off at
 * the shins in two straight bands.
 */
function gabaonRound(project: (lat: number, lon: number) => [number, number]) {
  const [cx, cz] = project(...CAVE);
  const [mx, mz] = project(...MAQUEDA);
  const long = Math.hypot(cx - mx, cz - mz);
  const [px, pz] = [cx + ((cx - mx) / long) * 6 * METER, cz + ((cz - mz) / long) * 6 * METER];
  const round: [x: number, z: number, r: number][] = [[px, pz, 21]];
  const spots = campSpots(project);
  round.push([...spots.kings, 26], [...spots.lines, 46], [...spots.attack, 70]);
  const [jx, jz] = project(...JOSUE);
  round.push([jx, jz, 13]);
  // The stretches of the ways that are filmed: from, to (metres) and how wide.
  const march = new Way(MARCH_WAY, project);
  const flight = new Way(FLIGHT_WAY, project);
  const [hail, place] = [HAIL_PLACES[1], (k: number) => (flight.to(3) + k * (flight.to(4) - flight.to(3))) / METER];
  const stretches: [Way, number, number, number][] = [
    [flight, place(hail[1]) + hail[0] * HAIL_SPEED - 30, place(hail[1]) + HAIL_PLACES[2][0] * HAIL_SPEED + 45, 27],
    ...MARCH_LEGS.map(([, m]): [Way, number, number, number] => [march, metresOn(march, m) - 100, metresOn(march, m) + 40, 9]),
    ...[...ROUT_LEGS.slice(1), PURSUIT].map(([, m]): [Way, number, number, number] => [flight, m - 110, m + 75, 27]),
  ];
  for (const [w, from, to, half] of stretches)
    for (let d = from; d <= to; d += half * 0.7) {
      const p = w.at(d * METER);
      round.push([p.x, p.z, half]);
    }
  return round;
}
export const gabaonSpots = (project: (lat: number, lon: number) => [number, number]) => gabaonRound(project).map(([x, z, r]) => ({ at: [x, z] as [number, number], r: r * METER }));
/** Whether a point is on one of them: nothing grows there. */
export function gabaonGround(project: (lat: number, lon: number) => [number, number]) {
  const round = gabaonRound(project);
  return (x: number, z: number) => round.some(([a, b, r]) => Math.abs(x - a) < r * METER && Math.hypot(x - a, z - b) < r * METER);
}
/** Where things are round Gabaón [x, z]: the five kings before Adoni-Zédec's company, that company, and the camp Israel comes upon first. */
function campSpots(project: (lat: number, lon: number) => [number, number]) {
  const [gx, gz] = project(...GABAON);
  const from = (bearing: number, metres: number): [number, number] => {
    const b = (bearing * Math.PI) / 180;
    return [gx + Math.sin(b) * metres * METER, gz - Math.cos(b) * metres * METER];
  };
  return { kings: from(CAMP_BEARINGS[0], LINES - 14), lines: from(CAMP_BEARINGS[0], LINES + 12), attack: from(CAMP_BEARINGS[1], LINES + 40) };
}
/** No field where the kings and the nearest camps stand: its rows are painted on the ground, and they stood in the vines (sceneLand.ts). */
export function gabaonCamps(project: (lat: number, lon: number) => [number, number]) {
  const { kings, attack } = campSpots(project);
  return (x: number, z: number) => Math.hypot(x - kings[0], z - kings[1]) < 75 * METER || Math.hypot(x - attack[0], z - attack[1]) < 80 * METER;
}
// Israel's men round the cave while the kings are brought out.
const KING_GUARD = 32;

export function createGabaon(g: GabaonContext) {
  const stand = (x: number, z: number) => g.standAt?.(x, z) ?? g.groundAt(x, z);
  const group = new THREE.Group();
  // Stock materials: the renderer converts them to node materials.
  group.visible = false;
  g.scene.add(group);

  // The cave and the great stones rolled over its mouth (gabaonCave.ts), in metres.
  const cave = createCave(g.rock?.() ?? new THREE.MeshLambertMaterial({ vertexColors: true }));
  const hail = createHailFall(g.camera);
  // The torches of the night march and the camps' fires, there in a paused step too: flames, what shines round them, and the torches' staves.
  const flames = new Pictures(240, tongue(), "covers", 6, g.camera);
  const shine = new Pictures(70, softDot(), true, 5, g.camera);
  const staves = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.028, 0.02, 1.15, 5).translate(0, 0.55, 0), new THREE.MeshLambertMaterial({ color: "#4a3522" }), 40);
  staves.frustumCulled = false;
  staves.visible = false;
  group.add(...cave.meshes, hail.mesh, flames.mesh, shine.mesh, staves);

  const way = { march: new Way(MARCH_WAY, g.project), flight: new Way(FLIGHT_WAY, g.project) };
  const at = (p: LatLon) => g.project(p[0], p[1]);
  const [gx, gz] = at(GABAON);

  // Who is in each phase: fixed lists, written in place every frame.
  const besiegers = army(BESIEGERS, COLS, 211, null);
  const fleeing = { rout: army(AMORITES, COLS, 211, { share: 0.16, from: 3.4, to: 15.5 }), hail: army(AMORITES, COLS, 977, null), sun: army(AMORITES, COLS, 1453, { share: 0.12, from: 13, to: 17 }) };
  const israel = army(ISRAEL, 5, 3307, null);
  // A second set for the shots to sample other moments without moving what is drawn.
  const lists = new Map<string, ModelInstance[]>();
  const inst = (model: string): ModelInstance => ({ model, position: new THREE.Vector3(), yaw: 0, scale: 1, dynamic: true });
  const TENTED = (phase: GabaonPhase) => phase === "siege" || phase === "march" || phase === "rout";
  const listOf = (phase: GabaonPhase, scratch = false) => {
    const key = `${phase}${scratch ? "+" : ""}`;
    let list = lists.get(key);
    if (list) return list;
    const tents = TENTED(phase) ? CAMP_BEARINGS.flatMap(() => Array.from({ length: 8 }, () => inst("tent"))) : [];
    const men = (n: number, model: string) => Array.from({ length: n }, () => inst(model));
    // The five kings, named (inspect.ts) by their place among the people of the step (journeys.json).
    const kings = (first: number) => KING_NAMES.map((name, i) => Object.assign(inst(name), { partyIndex: first + i }));
    list =
      phase === "siege"
        ? [...tents, ...kings(0), ...men(BESIEGERS, "soldier-canaan")]
        : phase === "march"
          ? [...tents, inst("josue"), ...men(ISRAEL, "soldier-israel")]
          : phase === "hail"
            ? men(AMORITES, "soldier-canaan")
            : phase === "rout"
            ? [...tents, ...men(AMORITES, "soldier-canaan"), inst("josue"), ...men(ISRAEL, "soldier-israel")]
            : phase === "sun"
              ? [inst("josue"), ...men(7, "soldier-israel"), ...men(AMORITES, "soldier-canaan"), ...men(ISRAEL, "soldier-israel")]
              : phase === "cave"
                ? [...kings(1), inst("josue"), ...men(14, "soldier-israel"), ...men(CAVE_STONES * AT_EACH, "israelite-fisherman")]
                : [...kings(1), inst("josue"), ...men(KING_GUARD, "soldier-israel"), ...men(CAVE_STONES * AT_EACH, "israelite-fisherman")];
    lists.set(key, list);
    return list;
  };

  // --- Where everyone is at t ---------------------------------------------------

  /** A place before the town, `metres` out on a bearing: `across` to the right for someone there who looks at it, `back` farther from it. */
  const before = (bearing: number, metres: number, across: number, back: number) => {
    const b = (bearing * Math.PI) / 180;
    const [s, c] = [Math.sin(b), -Math.cos(b)];
    const r = metres + back;
    return { x: gx + (s * r + c * across) * METER, z: gz + (c * r - s * across) * METER, yaw: Math.atan2(-s, -c) };
  };
  /** A man of the companies round the town, in his rank, shifting his weight. */
  const inLine = (i: number, m: Man, t: number) => {
    const company = i < NEAREST ? 0 : 1 + ((i - NEAREST) % (COMPANIES - 1));
    const n = i < NEAREST ? i : Math.floor((i - NEAREST) / (COMPANIES - 1));
    const wide = company ? 14 : 18;
    // (A gap in the middle of the nearest, for the kings to be seen through and theirs to come and go.)
    const col = (n % wide) - (wide - 1) / 2;
    const p = before(CAMP_BEARINGS[0] + (company * 360) / COMPANIES, LINES, col * 2.1 + m.jx * 0.9 + (company ? 0 : Math.sign(col) * 1.6), Math.floor(n / wide) * 2.5 + m.jz * 0.9);
    p.yaw += m.jx * 0.35 + Math.sin(t * 0.5 + m.ph * 20) * 0.06;
    return p;
  };
  /** One of the five kings, before Adoni-Zédec's company: turned a little to one another. */
  const kingAt = (i: number) => {
    const p = before(CAMP_BEARINGS[0], LINES - 14, (i ? [0, -1.7, 1.75, -3.4, 3.5][i] : 0), [0, 0.5, 0.35, 1.5, 1.3][i]);
    p.yaw += [0, -0.35, 0.35, -0.6, 0.6][i];
    return p;
  };
  /** A place on a way at `d` world units, `across` metres to its right. */
  const beside = (w: Way, d: number, across: number) => {
    const p = w.at(d);
    return { x: p.x - Math.cos(p.yaw) * across * METER, z: p.z + Math.sin(p.yaw) * across * METER, yaw: p.yaw };
  };
  const marchLead = (t: number) => {
    const [from, metres] = legAt(MARCH_LEGS, t);
    // They come to a stand on the crest.
    const till = Math.min(t, 13.6);
    return (metresOn(way.march, metres) + MARCH_SPEED * (till - from - 0.25 * Math.max(0, till - 11.6) ** 2)) * METER;
  };
  /** A man of the column, five abreast behind Josué. */
  const inColumn = (m: Man, t: number) => {
    const p = beside(way.march, marchLead(t) - (5 + m.row * 2.3 + m.jz * 0.7) * METER, (m.col - 2) * 1.45 + m.jx * 0.6);
    p.yaw += Math.sin(t * 0.7 + m.ph * 11) * 0.06;
    return p;
  };
  // The camp Israel comes upon first, laid along the way of the attack: from the crest, straight through it.
  const attack = (() => {
    const [x, z] = campSpots(g.project).attack;
    const [ex, ez] = at(CREST);
    const long = Math.hypot(x - ex, z - ez);
    return { x, z, dx: (x - ex) / long, dz: (z - ez) / long };
  })();
  const onAttack = (along: number, across: number) => ({ x: attack.x + (attack.dx * along - attack.dz * across) * METER, z: attack.z + (attack.dz * along + attack.dx * across) * METER });
  const attackYaw = Math.atan2(attack.dx, attack.dz);
  /** An Amorite as they are fallen upon: about his camp, then off, each in his own moment. */
  const surprised = (m: Man, t: number) => {
    const [along, across] = [m.cx * 30, m.cz * 40];
    // Those the attack comes to first start first.
    const start = 0.5 + ((along + 30) / 60) * 1.7 + m.ph * 1.1;
    const run = Math.max(0, t - start);
    const [a, b] = [along + RUN * 1.05 * run * (0.9 + 0.2 * m.ph), across + m.jx * 1.7 * run];
    return { ...onAttack(a, b), yaw: run > 0 ? attackYaw + m.jx * 0.5 : attackYaw + Math.PI + m.jz * 4, runs: run > 0 };
  };
  /** An Israelite of the attack, in loose rows. */
  const attacking = (m: Man, t: number) => ({ ...onAttack(-46 - (m.row * 5 + m.col) * 0.42 - m.ph * 3 + RUN * t, (m.col - 2) * 11 + m.jx * 11), yaw: attackYaw + m.jz * 0.3 });
  /** Where the middle of those who flee is, on the way (world units), at t of the rout or of the sun's step. */
  const fleeLead = (phase: "rout" | "sun", t: number) => {
    const [from, metres] = phase === "sun" ? PURSUIT : legAt(ROUT_LEGS, t);
    return (metres + RUN * (t - from)) * METER;
  };
  /** A man in flight, all over the slope and in no order. */
  const inFlight = (m: Man, lead: number, t: number) => {
    const p = beside(way.flight, lead + (m.cz * 30 + 2 * Math.sin(t * 0.5 + m.ph * 30)) * METER, m.cx * 21 + Math.sin(t * 0.9 + m.ph * 20) * 1.2);
    p.yaw += m.jx * 0.4 + Math.sin(t * 1.6 + m.ph * 11) * 0.12;
    return p;
  };
  /** A man of Israel close behind them. */
  const afterThem = (m: Man, lead: number, t: number) => {
    const p = beside(way.flight, lead - (30 + BEHIND + m.row * 1.7 + m.ph * 3) * METER, (m.col - 2) * 6.5 + m.jx * 6 + Math.sin(t * 0.8 + m.ph * 20) * 0.6);
    p.yaw += m.jz * 0.25;
    return p;
  };

  /** Puts a copy where a man is, running or standing, fallen or not. */
  const put = (o: ModelInstance, p: { x: number; z: number; yaw: number }, scale: number, unit: number, t: number, m: Man | null, running: boolean) => {
    o.position.set(p.x, stand(p.x, p.z), p.z);
    o.yaw = p.yaw;
    o.scale = scale;
    o.visible = true;
    o.tilt = undefined;
    o.clip = undefined;
    if (m && t > m.fall) {
      // Down on the ground: the model's own fall (a clip played once from
      // the moment he falls, on the story's clock), or toppling like debris
      // where the model has none.
      const clip = fallClip(o.model, m.side);
      if (clip) o.clip = { name: clip, start: m.fall };
      else {
        const k = smooth(0, 0.6, t - m.fall);
        o.tilt = [(Math.PI / 2) * 0.97 * k, m.side * 0.25 * k];
        o.position.y -= 0.15 * unit * k;
      }
    } else if (running) o.position.y += Math.abs(Math.sin(t * 11 + (m?.ph ?? 0.37) * 40)) * 0.12 * unit;
  };
  // The hail step: down the descent of Bet-Horón (Josué 10:11), from the upper
  // town to the lower one. They run as fast as men do; at each cut of the
  // camera (journeys.json) we are farther down it.
  const descent = [way.flight.to(3), way.flight.to(4)] as const;
  const hailLead = (t: number) => descent[0] + (descent[1] - descent[0]) * HAIL_PLACES.findLast(([from]) => t >= from)![1] + t * HAIL_SPEED * METER;
  const middleOfHail = (t: number): [number, number] => {
    const { x, z } = way.flight.at(hailLead(t));
    return [x, z];
  };
  /** A man of the army running down it, all over the slope and in no order. */
  const inHail = (m: Man, t: number, unit: number) => {
    const w = way.flight.at(hailLead(t) + (m.cz * 46 + 2.5 * Math.sin(t * 0.5 + m.ph * 30)) * unit);
    const across = (m.cx * 34 + Math.sin(t * 0.9 + m.ph * 20) * 1.2) * unit;
    return { x: w.x + Math.cos(w.yaw) * across, z: w.z - Math.sin(w.yaw) * across, yaw: w.yaw + m.jx * 0.4 + Math.sin(t * 1.6 + m.ph * 11) * 0.12 };
  };
  // --- The sky -----------------------------------------------------------------

  const [jx, jz] = at(JOSUE);
  // The hour whose sun stands over Gabaón as seen from where Josué stands
  // (the map's sun keeps one path, so its bearing is matched by the hour).
  const sunHour = (() => {
    const bearing = Math.atan2(gx - jx, gz - jz);
    let best = 9;
    let err = Infinity;
    for (let h = 6.5; h <= 11.5; h += 0.01) {
      const s = sunAt(h);
      const e = Math.abs(Math.atan2(Math.sin(Math.atan2(s.x, s.z) - bearing), Math.cos(Math.atan2(s.x, s.z) - bearing)));
      if (e < err) [err, best] = [e, h];
    }
    return Math.round(best * 100) / 100;
  })();
  // The moon low over the valley of Ayalón, as Josué sees it.
  const moonDir = (() => {
    const [ax, az] = at(AYALON);
    const d = new THREE.Vector2(ax - jx, az - jz).normalize();
    return new THREE.Vector3(d.x, Math.tan((9 * Math.PI) / 180), d.y).normalize();
  })();
  const marchMoon = new THREE.Vector3(-0.72, 0.62, 0.32).normalize();
  const SKY: Partial<Record<GabaonPhase, { hour: number; moon?: boolean }>> = {
    // By moonlight: high in the west, ahead of them, on the faces the camera sees. (Its hour only turns the sun away from it, for a full moon; how dark it is comes from `night`.)
    march: { hour: 8, moon: true },
    // Dawn over the camps (Josué 10:9: after the night's march): the sun just up, or the slopes that look west lay black.
    rout: { hour: 7.2 },
    hail: { hour: 8.3 },
    sun: { hour: sunHour, moon: true },
    // The sun still where it stood.
    cave: { hour: sunHour, moon: true },
    // The afternoon after the pursuit, to sunset (Josué 10:27).
    kings: { hour: 16 },
  };
  /** The kings step's hour at t: afternoon into sunset, in quarter hours (each change redraws the sky). */
  const kingsHour = (t: number) => Math.round((16 + 2 * smooth(KINGS.away - 1, KINGS.close[1], t)) * 4) / 4;
  let skySet = "";
  const setSky = (phase: GabaonPhase | null, t = 0) => {
    const base = phase ? SKY[phase] : undefined;
    const s = base && phase === "kings" ? { ...base, hour: kingsHour(t) } : base;
    const key = s ? `${s.hour}|${s.moon}|${phase === "march"}` : "";
    if (key === skySet) return;
    skySet = key;
    setCelestialOverride(s ? { hour: s.hour, moonDir: phase === "march" ? marchMoon : s.moon ? moonDir : null, moonDay: !!s.moon } : null);
  };

  // What lights the men over the hour's own light: the moon, and the grey of dawn before the sun reaches them.
  const light: [number, number, number] = [0, 0, 0];
  let lit = false;
  const lightMen = (phase: GabaonPhase | null, t: number) => {
    const on = phase === "march" || phase === "rout";
    if (phase === "march") [light[0], light[1], light[2]] = [0.3, 0.34, 0.46];
    else if (phase === "rout") light.fill(0.34 - 0.14 * smooth(0, 6, t));
    if (on !== lit) setStoryFill(on ? () => light : null);
    lit = on;
  };

  let noteShown: string | null = null;
  const note = (text: string | null) => {
    if (text === noteShown) return;
    noteShown = text;
    g.note?.(text);
  };

  // --- Sounds, once each as their moment passes while playing ----------------------
  const SOUNDS: Record<GabaonPhase, [StorySound, number, number][]> = {
    siege: [["march", 1, 0.35]],
    march: [["march", 0.8, 0.5], ["march", 7.5, 0.45]],
    rout: [["warCry", 1.2, 0.8], ["battle", 2.5, 0.7], ["battle", 10, 0.55]],
    hail: [["hail", 0.6, 0.85], ["battle", 4, 0.35]],
    sun: [["battle", 8, 0.45]],
    cave: [["march", 3.5, 0.4]],
    kings: [["march", 0.5, 0.3]],
  };
  let fired = new Set<string>();
  let lastT = 0;
  let current: GabaonPhase | null = null;

  /** Where the subjects of the shots are at t. */
  const out = new THREE.Vector3();
  const ground = (x: number, z: number) => out.set(x, stand(x, z), z);
  const centroid = (list: ModelInstance[], from: number, to: number) => {
    let x = 0;
    let z = 0;
    let n = 0;
    // Those still on their feet: the fallen stay behind on the way.
    const standing = list.slice(from, to).some((o) => !down(o));
    for (let i = from; i < to; i++) {
      if (standing && down(list[i])) continue;
      x += list[i].position.x;
      z += list[i].position.z;
      n++;
    }
    return n ? ground(x / n, z / n) : ground(gx, gz);
  };

  /** The cave's own metres: its mouth looks away from the town. */
  const caveFrame = () => {
    const [x, z] = at(CAVE);
    const [mx, mz] = at(MAQUEDA);
    return { x, z, out: Math.atan2(x - mx, z - mz) };
  };
  const caveXZ = (x: number, z: number): [number, number] => {
    const f = caveFrame();
    const [s, c] = [Math.sin(f.out), Math.cos(f.out)];
    return [f.x + (s * z + c * x) * METER, f.z + (c * z - s * x) * METER];
  };
  const rollAxis = new THREE.Vector3();
  /** Someone at a place of the cave's metres, who has walked `metres` in `seconds` (steps for them, whatever second is looked at). */
  const byCave = (o: ModelInstance, x: number, z: number, heading: number, t: number, walked?: { metres: number; seconds: number; clip?: string }, clip?: string) => {
    const [wx, wz] = caveXZ(x, z);
    put(o, { x: wx, z: wz, yaw: caveFrame().out + heading }, 1, METER, t, null, false);
    const anim = MODELS[o.model]?.anim;
    const name = walked ? (walked.clip ?? "walk") : clip;
    if (name && anim?.clips[name]) o.clip = walked ? steppedClip(anim, name, walked.metres, walked.seconds, t) : { name, start: 0 };
  };
  /** The men at the stones, from number `n` of the list on. */
  const pushers = (phase: "cave" | "kings", list: ModelInstance[], n: number, t: number) => {
    for (let i = 0; i < CAVE_STONES; i++) {
      const { k, dir } = shutAt(phase, i, t);
      const rolls = k > 0.002 && k < 0.998;
      for (let m = 0; m < AT_EACH; m++) {
        const o = list[n++];
        let p = pusherAt(i, m, k, dir);
        if (phase === "kings") {
          // Round to its other side while the kings are out.
          const round = smooth(8.5 + i * 0.2, 11 + i * 0.2, t);
          if (!rolls && round > 0 && round < 1) {
            const [a, b] = [pusherAt(i, m, 0, -1), pusherAt(i, m, 0, 1)];
            const wide = Math.sin(round * Math.PI) * 2.2;
            p = { x: a.x + (b.x - a.x) * round, z: a.z + (b.z - a.z) * round + wide, heading: Math.atan2(b.x - a.x, b.z - a.z), metres: 0 };
            byCave(o, p.x, p.z, p.heading, t, { metres: round * 5, seconds: 2.5 });
            continue;
          }
        }
        // Leaning on it with both arms while it rolls; then a step back from it.
        const back = smooth(0, 0.8, t - (phase === "cave" ? CAVE_T.roll[1] : KINGS.close[1])) * 0.8;
        const [bx, bz] = [Math.sin(p.heading) * back, Math.cos(p.heading) * back];
        byCave(o, p.x - bx, p.z - bz, p.heading, t, rolls ? { metres: p.metres, seconds: t, clip: ANGRY_WALK } : undefined);
      }
    }
  };

  /** The step's figures at t; `unit` is world units per metre of the people (their scale). */
  const place = (phase: GabaonPhase, t: number, unit: number, scratch = false) => {
    const list = listOf(phase, scratch);
    const scale = unit / METER;
    let n = 0;
    if (TENTED(phase))
      for (const bearing of CAMP_BEARINGS)
        for (let k = 0; k < 8; k++) {
          // Two rows of tents behind the king's company, none quite in line.
          const p = before(bearing, TENTS, ((k % 4) - 1.5) * 15 + Math.sin(k * 5.1 + bearing) * 3, (k >> 2) * 15 + Math.cos(k * 3.7 + bearing) * 3);
          put(list[n++], { ...p, yaw: p.yaw + Math.sin(k * 7.3 + bearing) * 0.5 }, scale, unit, t, null, false);
        }
    if (phase === "siege") {
      for (let i = 0; i < 5; i++) {
        const o = list[n++];
        put(o, kingAt(i), scale, unit, t, null, false);
      }
      besiegers.forEach((m, i) => put(list[n++], inLine(i, m, t), scale, unit, t, null, false));
    } else if (phase === "march") {
      const head = beside(way.march, marchLead(t), 0);
      put(list[n++], head, scale, unit, t, null, false);
      for (const m of israel) put(list[n++], inColumn(m, t), scale, unit, t, m, false);
    } else if (phase === "hail") {
      for (const m of fleeing.hail) put(list[n++], inHail(m, t, unit), scale, unit, t, m, true);
    } else if (phase === "rout" || phase === "sun") {
      // The sun's step: Josué and his commanders, then the pursuit he goes on with.
      const pursuit = phase === "sun" && t >= PURSUIT[0];
      const camp = phase === "rout" && t < ROUT_LEGS[1][0];
      const from = phase === "sun" ? PURSUIT[0] : legAt(ROUT_LEGS, t)[0];
      const lead = camp ? 0 : fleeLead(phase, t);
      const josue = phase === "sun" ? list[n++] : null;
      if (josue) {
        // He speaks to the sun over Gabaón, then to the moon over the valley (10:12).
        const turn = smooth(...TURNS, t);
        const [sun, moon] = [Math.atan2(gx - jx, gz - jz), Math.atan2(moonDir.x, moonDir.z)];
        const face = sun + Math.atan2(Math.sin(moon - sun), Math.cos(moon - sun)) * turn;
        put(josue, { x: jx, z: jz, yaw: face }, scale, unit, t, null, false);
        if (MODELS.josue?.anim?.clips.point && Math.abs(turn - 0.5) > 0.45) josue.clip = { name: "point", start: 0 };
        for (let i = 0; i < 7; i++) {
          // His commanders on the side away from both, looking where he does.
          const a = COMMANDERS + (i - 3) * 0.2;
          const r = 4.6 + (i % 2) * 2.2;
          put(list[n], { x: jx + Math.sin(a) * r * METER, z: jz + Math.cos(a) * r * METER, yaw: face + (i - 3) * 0.06 }, scale, unit, t, null, false);
          list[n++].visible = !pursuit;
        }
      }
      for (const m of fleeing[phase]) {
        const o = list[n++];
        // He lies where he fell: those who fell before the camera went on aren't here.
        if (phase === "sun" && !pursuit) o.visible = false;
        else if (camp) {
          const p = surprised(m, Math.min(t, m.fall));
          put(o, p, scale, unit, t, m, p.runs);
        } else if (m.fall < from) o.visible = false;
        else put(o, inFlight(m, fleeLead(phase, Math.min(t, m.fall)), Math.min(t, m.fall)), scale, unit, t, m, true);
      }
      // Josué ahead of his men.
      const first = josue ?? list[n++];
      if (camp) put(first, { ...onAttack(-41 + RUN * t, 5), yaw: attackYaw }, scale, unit, t, null, true);
      else if (phase === "rout" || pursuit) put(first, beside(way.flight, lead - (27 + BEHIND) * METER, 2), scale, unit, t, null, true);
      for (const m of israel) {
        const o = list[n++];
        if (phase === "sun" && !pursuit) o.visible = false;
        else put(o, camp ? attacking(m, t) : afterThem(m, lead, t), scale, unit, t, m, true);
      }
    } else if (phase === "kings") {
      // The kings brought out of the cave before Josué (Josué 10:22-24),
      // then led away out of sight before the evening (10:26 is not shown).
      const [cx, cz] = at(CAVE);
      const [mx, mz] = at(MAQUEDA);
      const outward = Math.atan2(cx - mx, cz - mz);
      const josueAt = 11 * unit;
      for (let i = 0; i < 5; i++) {
        const k = smooth(KINGS.out[0] + i * 0.45, KINGS.out[0] + 2 + i * 0.45, t);
        // Out of the mouth to a row before Josué, a little apart.
        const across = (i - 2) * 1.5 * unit * k;
        const r = (0.5 + 5.5 * k) * unit;
        const away = smooth(KINGS.away - 1.2, KINGS.away, t);
        const side = outward + Math.PI / 2;
        const x = cx + Math.sin(outward) * r + Math.sin(side) * (across + away * 18 * unit);
        const z = cz + Math.cos(outward) * r + Math.cos(side) * (across + away * 18 * unit);
        put(list[n], { x, z, yaw: away > 0.05 ? side : outward }, scale, unit, t, null, false);
        // (The steps to the row, and aside when they are led away.)
        if (k > 0.01 && k < 0.995) walks(list[n], k * 5.5, t, t);
        else if (away > 0.01) walks(list[n], away * 18, t, t);
        list[n++].visible = t > KINGS.out[0] + i * 0.45 && t < KINGS.away;
      }
      // Josué facing the cave, then turned to his men (10:25).
      const turn = smooth(8.8, 9.6, t) * (1 - smooth(12.6, 13.4, t));
      put(list[n++], { x: cx + Math.sin(outward) * josueAt, z: cz + Math.cos(outward) * josueAt, yaw: outward + Math.PI + turn * Math.PI }, scale, unit, t, null, false);
      // His men in a wide half ring before the mouth; those nearest roll the stones.
      for (let i = 0; i < KING_GUARD; i++) {
        const a = outward + (i / (KING_GUARD - 1) - 0.5) * 2.4 + Math.sin(i * 7.3) * 0.04;
        const r = (15 + (i % 3) * 2.2 + Math.cos(i * 3.1) * 0.8) * unit;
        put(list[n++], { x: cx + Math.sin(a) * r, z: cz + Math.cos(a) * r, yaw: a + Math.PI + Math.sin(i * 5.7) * 0.25 }, scale, unit, t, null, false);
      }
      pushers("kings", list, n, t);
    } else {
      // The cave at Maquedá: the five kings run in, one after another, and
      // are shut inside (Josué 10:16-18).
      for (let i = 0; i < 5; i++) {
        const k = clamp01((t - CAVE_T.in[0] - i * 0.2) / (CAVE_T.in[1] - CAVE_T.in[0]));
        const z = KINGS_FROM + i * 1.1 - k * (KINGS_FROM + 3.5 + i * 1.1);
        const x = (i % 2 ? 1 : -1) * (0.35 + i * 0.22) * Math.min(1, Math.max(0, z) / 5) + 2.2 * Math.max(0, z / 15);
        const o = list[n++];
        byCave(o, x, z, Math.PI - 0.12, t, { metres: k * (KINGS_FROM + 3.5), seconds: Math.max(0, t), clip: "run" });
        o.visible = z > -3;
      }
      // Josué comes up before the mouth, on the camera's side of it, and points
      // the men to the stones.
      const jk = smooth(...CAVE_T.josue, t);
      const jo = list[n++];
      byCave(jo, mix(5.5, 0.6, jk), mix(12, 7.2, jk), mix(-2.35, -2.05, jk), t, jk < 1 ? { metres: jk * 6.9, seconds: t } : undefined, "point");
      // His men stand round, and stay to guard it.
      for (let i = 0; i < 14; i++) {
        const left = i % 2 === 0;
        const at = i >> 1;
        const k = smooth(4.9 + at * 0.12, 7.5 + at * 0.12, t);
        const [x1, z1] = left ? [-12 - at * 1.25, 6.5 + ((at * 7) % 3) * 1.1] : [10.8 + at * 1.2, 8.4 + ((at * 5) % 3) * 1.2];
        const [x0, z0] = [x1 * 1.25, z1 + 12];
        const o = list[n++];
        const go = Math.hypot(x0 - x1, z0 - z1);
        byCave(o, mix(x0, x1, k), mix(z0, z1, k), k < 0.97 ? Math.atan2(x1 - x0, z1 - z0) : Math.atan2(-x1, -z1), t, k < 1 && k > 0 ? { metres: k * go, seconds: t } : undefined);
      }
      pushers("cave", list, n, t);
    }
    return list;
  };

  /** The cave and its stones. (The storm over the army is the map's weather.) */
  const props = (phase: GabaonPhase, t: number) => {
    const caved = phase === "cave" || phase === "kings";
    group.visible = caved || phase === "hail" || TENTED(phase);
    if (phase === "hail") hail.at(t, smooth(0.2, 1.6, t), ground(...middleOfHail(t)));
    else hail.clear();
    for (const m of cave.meshes) m.visible = caved;
    if (caved) {
      const { x: cx, z: cz, out: outward } = caveFrame();
      for (const m of [cave.hill, cave.dark]) {
        m.position.set(cx, stand(cx, cz), cz);
        m.rotation.y = outward;
        m.scale.setScalar(METER);
      }
      // What lies at the hill's foot goes down with the ground, or it hung in the air on the low side.
      const foot = stand(cx, cz);
      cave.settle((x, z) => (g.groundAt(...caveXZ(x, z)) - foot) / METER);
      cave.stones.forEach((s, i) => {
        const { k } = shutAt(phase as "cave" | "kings", i, t);
        const at = stoneAt(i, k);
        const [x, z] = caveXZ(at.x, at.z);
        // On the ground's own samples, not the drawn chunk's (`stand`): by the
        // cave a coarser chunk's edge read metres higher and the rolled-away
        // stone hung in the air beside it (seen on the kings step).
        s.position.set(x, g.groundAt(x, z) + at.r * 0.86 * METER, z);
        // Rolled the way it goes, about the level line across that way.
        const heading = Math.atan2(at.way[0], at.way[1]) + outward;
        s.quaternion.setFromAxisAngle(rollAxis.set(Math.cos(heading), 0, -Math.sin(heading)), at.turn);
        s.scale.setScalar(METER);
      });
    }
  };

  /** The camps' fires and the torches, burning in a paused step too. */
  const stave = new THREE.Matrix4();
  const lean = new THREE.Quaternion();
  const axis = new THREE.Vector3();
  const size = new THREE.Vector3(METER, METER, METER);
  const burn = (phase: GabaonPhase, t: number, list: ModelInstance[]) => {
    const dark = phase === "march";
    if (!TENTED(phase) || (phase === "rout" && t >= ROUT_LEGS[1][0])) {
      for (const p of [flames, shine]) {
        p.begin(axis.set(0, 0, 0));
        p.end();
      }
      staves.visible = false;
      return;
    }
    const first = list[CAMP_BEARINGS.length * 8];
    // Measured from near the camera: from the map's origin, 32 bits are too few for a flame.
    const origin = dark ? out.copy(first.position).clone() : new THREE.Vector3(gx, stand(gx, gz), gz);
    flames.begin(origin);
    shine.begin(origin);
    const fire = (x: number, y: number, z: number, high: number, seed: number, tongues: number) => {
      for (let i = 0; i < tongues; i++) {
        const [a, own] = [i * 2.4 + seed, 0.7 + 0.3 * Math.sin(t * (7 + (i % 3)) + seed * 3 + i * 2)];
        axis.set(0.16 * Math.sin(t * 5 + seed + i), 1, 0.16 * Math.cos(t * 4.3 + seed * 2 + i)).normalize();
        const h = high * own * (i ? 0.75 : 1);
        flames.put(x + Math.cos(a) * high * 0.14 * (i ? 1 : 0), y + h * 0.4, z + Math.sin(a) * high * 0.14 * (i ? 1 : 0), high * 0.5, h, i % 2 ? [2, 1.15, 0.35] : [1.75, 0.55, 0.09], 0.75, 0, axis);
      }
    };
    CAMP_BEARINGS.forEach((bearing, c) => {
      for (let k = 0; k < 3; k++) {
        const p = before(bearing, TENTS, (k - 1) * 17, 7.5 + (k % 2) * 13);
        const [x, z] = [(p.x - origin.x) / METER, (p.z - origin.z) / METER];
        const y = (stand(p.x, p.z) - origin.y) / METER;
        fire(x, y, z, 1.5, c * 3 + k, 3);
        // Seen from the last crest, a kilometre away: what it lights round it.
        if (dark) shine.put(x, y + 2, z, 17, 12, [1, 0.5, 0.16], 0.6 + 0.08 * Math.sin(t * 6 + c + k));
      }
    });
    let n = 0;
    if (dark)
      for (let i = 0; i < israel.length; i++) {
        if (!israel[i].torch) continue;
        const o = list[CAMP_BEARINGS.length * 8 + 1 + i];
        // Held up at his right side, leaning ahead.
        const [s, c] = [Math.sin(o.yaw), Math.cos(o.yaw)];
        const [x, y, z] = [o.position.x + (s * 0.22 - c * 0.42) * METER, o.position.y + 1.05 * METER, o.position.z + (c * 0.22 + s * 0.42) * METER];
        stave.compose(axis.set(x, y, z), lean.setFromAxisAngle(rollAxis.set(c, 0, -s), 0.16), size);
        staves.setMatrixAt(n++, stave);
        const at = [(x - origin.x) / METER + s * 0.18, (y - origin.y) / METER + 1.12, (z - origin.z) / METER + c * 0.18] as const;
        fire(...at, 0.46, i, 3);
        shine.put(at[0], at[1] + 0.1, at[2], 2.6, 2.6, [1, 0.5, 0.16], 0.34 + 0.05 * Math.sin(t * 9 + i));
      }
    staves.count = n;
    staves.visible = n > 0;
    staves.instanceMatrix.needsUpdate = true;
    flames.end();
    shine.end();
  };

  /** Particles and sounds: only while playing (seeking shows none). */
  const live = (phase: GabaonPhase, t: number, unit: number, list: ModelInstance[]) => {
    for (const [name, time, volume] of SOUNDS[phase]) {
      const key = `${name}@${time}`;
      if (t < time || fired.has(key)) continue;
      fired.add(key);
      if (t - time < 0.5) g.sound(name, volume);
    }
    const dt = Math.max(0, Math.min(0.1, t - lastT));
    lastT = t;
    if (!dt) return;
    const scale = unit / METER;
    const rate = (n: number) => {
      const k = n * dt;
      return Math.floor(k) + (Math.random() < k % 1 ? 1 : 0);
    };
    // Smoke from the camps' fires.
    if (phase === "siege" || (phase === "rout" && t < ROUT_LEGS[1][0]))
      for (const bearing of CAMP_BEARINGS) {
        const p = before(bearing, TENTS, 0, 7);
        const at = new THREE.Vector3(p.x, stand(p.x, p.z), p.z);
        for (let i = 0; i < rate(2); i++) g.emit("smoke", at, 1, 6, 0.7);
      }
    if (phase === "march") {
      const o = list[CAMP_BEARINGS.length * 8 + 1 + 2 + 6 * Math.floor(Math.random() * (ISRAEL / 6))];
      if (o && Math.random() < dt * 14) g.emit("spark", o.position.clone().setY(o.position.y + 2.3 * METER), 1, 0.2, 0.4);
    }
    // Dust kicked up by the running armies.
    if (phase === "rout" || phase === "hail" || (phase === "sun" && t > PURSUIT[0])) {
      const from = (TENTED(phase) ? CAMP_BEARINGS.length * 8 : 0) + (phase === "sun" ? 8 : 0);
      for (let i = 0; i < rate(10); i++) {
        const o = list[from + Math.floor(Math.random() * (list.length - from))];
        if (down(o) || o.visible === false) continue;
        g.emit("dust", o.position, 1, scale, 0.03 * scale);
      }
    }
    // The hail: great stones falling all over the fleeing Amorites, and dust where they strike.
    if (phase === "hail" && t > 0.8 && t < GABAON_LENGTH.hail - 0.5) {
      const spot = () => {
        const p = way.flight.at(hailLead(t) + (Math.random() * 190 - 80) * unit);
        const across = (Math.random() - 0.5) * 170 * unit;
        const x = p.x + Math.cos(p.yaw) * across;
        const z = p.z - Math.sin(p.yaw) * across;
        return new THREE.Vector3(x, stand(x, z), z);
      };
      const k = smooth(0.8, 2.5, t);
      // The stones themselves are hailFall.ts's;
      // here only the dust where they strike.
      for (let i = 0; i < rate(70 * k); i++) g.emit("dust", spot(), 1, 0.4, 0.018 * scale);
    }
    // The stones dragged over the cave's mouth raise dust.
    const rolling = phase === "cave" ? t > CAVE_T.roll[0] && t < CAVE_T.roll[1] : phase === "kings" && ((t > KINGS.open[0] && t < KINGS.open[1] + 1) || (t > KINGS.close[0] && t < KINGS.close[1] + 1));
    if (rolling) for (const s of cave.stones) if (Math.random() < dt * 1.6) g.emit("dust", s.position.clone().setY(s.position.y - METER), 1, 1, 0.022);
  };

  return {
    /** Its meshes, hidden until its steps (their pipelines warmed ahead: scene.ts warmLater). */
    group,
    /** A new play or seek of a step: its sounds may fire again. */
    begin(phase: GabaonPhase) {
      current = phase;
      fired = new Set();
      lastT = 0;
    },
    /**
     * Draws the step at t. Returns its figures (one fixed list per phase,
     * updated in place) and how dark the night is.
     */
    at(phase: GabaonPhase, t: number, unit: number, playing: boolean) {
      if (current !== phase) this.begin(phase);
      const list = place(phase, t, unit);
      props(phase, t);
      burn(phase, t, list);
      lightMen(phase, t);
      if (playing) live(phase, t, unit, list);
      else lastT = t;
      setSky(phase, t);
      // The hours pass while the sun stands still (Josué 10:13).
      if (phase === "sun") {
        const hours = Math.floor(((t - 6) / (GABAON_LENGTH.sun - 7)) * 22) + 1;
        note(t < 6 ? null : hours >= 23 ? "Casi un día entero, y el sol sigue sobre Gabaón" : `${hours === 1 ? "Ha pasado 1 hora" : `Han pasado ${hours} horas`} y el sol sigue sobre Gabaón`);
      } else note(null);
      // All night on the march; dawn coming as Israel falls on the camps.
      // (Dark enough for the torches, light enough to see who marches: at 0.92 there was nothing but black hills.)
      const night = phase === "march" ? 0.74 : phase === "rout" ? 0.34 * (1 - smooth(0.5, 5, t)) : phase === "hail" ? 0.22 * smooth(0, 2.5, t) : 0;
      // The storm of the hail step (Josué 10:11), for the map's weather.
      const weather =
        phase === "hail"
          ? { mode: "storm" as const, rain: 0.15, hail: smooth(0.2, 1.4, t), storm: 0.9 * smooth(0.5, 2, t), wind: 12, windDir: Math.PI * 0.15, haze: 0.25 }
          : null;
      return { list, night, weather };
    },
    /** Where a shot's subject is (null: not one of this story's). */
    subject(ref: string, phase: GabaonPhase, unit: number): Subject | null {
      // Sampled on the second set of copies, so what is drawn stays at the step's own t.
      const sample = (t: number) => place(phase, t, unit, true);
      const on = (p: { x: number; z: number; yaw: number }) => ({ pos: ground(p.x, p.z), yaw: p.yaw });
      // Seen from Josué below Bet-Horón; on the kings step from the cave.
      const [ox, oz] = phase === "kings" ? at(CAVE) : [jx, jz];
      const sky = (dir: () => THREE.Vector3): Subject => () => {
        const d = dir();
        const y = stand(ox, oz);
        return { pos: out.set(ox + d.x * 4000 * METER, y + d.y * 4000 * METER, oz + d.z * 4000 * METER) };
      };
      switch (ref) {
        case "@israel":
          // The middle of the column's first half on the march; its first men after.
          return (t) => {
            if (phase === "siege") return { pos: ground(...at(STAGING)) };
            if (phase === "march") return on(beside(way.march, marchLead(t) - 24 * METER, 0));
            if (phase === "cave" || phase === "kings") return { pos: centroid(sample(t), 6, sample(t).length - CAVE_STONES * AT_EACH) };
            if (phase === "rout" && t < ROUT_LEGS[1][0]) return on({ ...onAttack(-52 + RUN * t, 0), yaw: attackYaw });
            return on(beside(way.flight, fleeLead(phase === "sun" ? "sun" : "rout", t) - (36 + BEHIND) * METER, 0));
          };
        case "@amorites":
          return (t) => {
            // Adoni-Zédec's company, before the town.
            if (phase === "siege" || phase === "march") return on(before(CAMP_BEARINGS[0], LINES, 0, 2));
            if (phase === "cave" || phase === "kings") return { pos: centroid(sample(t), 0, 5) };
            // (Its heading given: worked out from its motion it would turn at each cut.)
            if (phase === "hail") return { pos: ground(...middleOfHail(t)), yaw: way.flight.at(hailLead(t)).yaw };
            // The camp that is fallen upon stays where it is; then the middle of the flight.
            if (phase === "rout" && t < ROUT_LEGS[1][0]) return on({ ...onAttack(0, 0), yaw: attackYaw });
            return on(beside(way.flight, fleeLead(phase, t), 0));
          };
        case "@josue":
          return (t) => {
            if (phase === "cave" || phase === "kings") return { pos: out.copy(sample(t)[5].position) };
            if (phase === "march") return on(beside(way.march, marchLead(t), 0));
            return { pos: ground(jx, jz), yaw: Math.atan2(gx - jx, gz - jz) };
          };
        case "@sun":
          return (t) => sky(() => sunAt(phase === "kings" ? kingsHour(t) : (SKY[phase]?.hour ?? sunHour)))(t);
        case "@moon":
          return sky(() => moonDir);
        case "@cave":
        case "@kings": {
          if (phase === "siege") return () => on(before(CAMP_BEARINGS[0], LINES - 14, 0, 0.6));
          const [cx, cz] = at(CAVE);
          const [mx, mz] = at(MAQUEDA);
          // The kings on their way into the cave, and once out of it.
          if (ref === "@kings" && phase === "cave") return (t) => ({ pos: centroid(sample(Math.min(t, CAVE_T.in[1] - 0.8)), 0, 5), yaw: Math.atan2(mx - cx, mz - cz) });
          if (ref === "@kings" && phase === "kings") return (t) => ({ pos: centroid(sample(Math.max(t, KINGS.out[1])), 0, 5), yaw: Math.atan2(cx - mx, cz - mz) });
          return () => ({ pos: ground(cx, cz), yaw: Math.atan2(cx - mx, cz - mz) });
        }
      }
      return null;
    },
    clear() {
      current = null;
      group.visible = false;
      setSky(null);
      lightMen(null, 0);
      note(null);
    },
    dispose() {
      this.clear();
      g.scene.remove(group);
      cave.dispose();
      hail.dispose();
      flames.dispose();
      shine.dispose();
      staves.geometry.dispose();
      (staves.material as THREE.Material).dispose();
    },
  };
}

export type Gabaon = ReturnType<typeof createGabaon>;
