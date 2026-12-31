// The battle for Gabaón (Josué 10), played as six story steps, each a phase
// of the effect `{ type: "gabaon", phase }` (journeys.json, journey
// "gabaon"). Research: ~/trivia-research-cache/research/stories/gabaon.md.
//
// 1. siege: the five Amorite kings camp around Gabaón (Josué 10:1-5).
// 2. march: Josué's army climbs all night from Guilgal, with torches (10:6-9).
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
// Only the particles (torches, hail, dust) and the sounds need playing.
//
// Illustration, not from the Bible: the numbers of men, the tents, the
// torches, the routes between the named places, the storm clouds, where
// Josué stood and the cave's look.
import * as THREE from "three";
import { METER } from "./units";
import { setCelestialOverride, sunAt } from "./sky";
import { placeById } from "./atlas.mjs";
import { MODELS, type ModelInstance } from "./models";
import type { StorySound } from "./ambience";
import type { VfxKind } from "./vfx";
import type { Subject } from "./cinema";
import { ANGRY_WALK } from "./codeClips";
import { createHailFall } from "./hailFall";
import { AT_EACH, CAVE_STONES, createCave, pusherAt, stoneAt } from "./gabaonCave";
import { steppedClip } from "./animation";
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
// Up from the Jordan valley by the hills north of Jerusalén.
const MARCH_WAY: LatLon[] = [GUILGAL, [31.878, 35.41], [31.866, 35.35], [31.868, 35.29], [31.858, 35.235], STAGING];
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
// Josué on the slope below Bet-Horón Baja, over the valley of Ayalón (Perspicacia «Ayalón»: he was probably near that plain).
const JOSUE: LatLon = [31.889, 35.074];
// The cave by Maquedá (Perspicacia «Maquedá»: many caves near the site).
const CAVE: LatLon = [MAQUEDA[0] - 0.0012, MAQUEDA[1] + 0.0028];
// The Amorite camps round Gabaón: compass bearings from the town (the kings came up from the south).
const CAMP_BEARINGS = [120, 160, 200, 240, 280];

/** A way over the ground, in world units. */
class Way {
  xz: [number, number][];
  lengths = [0];
  constructor(lls: LatLon[], g: GabaonContext) {
    this.xz = lls.map(([a, b]) => g.project(a, b));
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
const KINGS = { open: [2, 5] as const, out: [5, 8.5] as const, away: 11.5, close: [12.5, 15.5] as const };

/** The hail step: from which second, how far down the descent (0-1) the army is. */
const HAIL_SPEED = 4.6;
const HAIL_PLACES: [number, number][] = [[-1, 0.22], [4.6, 0.42], [9.4, 0.55]];

/** The step at the cave: when the kings run in, when Josué comes, and when the stones are rolled (Josué 10:16-18). */
const CAVE_T = { in: [0.2, 3], josue: [1.6, 4.6], roll: [5, 8.6] } as const;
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
const COLS = 6;
/** No plants where the cave's mouth is, nor on the way down where the camera runs among the army (they closed over it) (sceneLand.ts). */
export function gabaonGround(project: (lat: number, lon: number) => [number, number]) {
  const [cx, cz] = project(...CAVE);
  const [mx, mz] = project(...MAQUEDA);
  const long = Math.hypot(cx - mx, cz - mz);
  const [px, pz] = [cx + ((cx - mx) / long) * 6 * METER, cz + ((cz - mz) / long) * 6 * METER];
  const [[ax, az], [bx, bz]] = [project(...BET_HORON_ALTA), project(...BET_HORON_BAJA)];
  const [dx, dz] = [bx - ax, bz - az];
  const way = Math.hypot(dx, dz);
  const [from, place] = HAIL_PLACES[1];
  const [k0, k1] = [place * way + (from * HAIL_SPEED - 30) * METER, place * way + (HAIL_PLACES[2][0] * HAIL_SPEED + 45) * METER];
  return (x: number, z: number) => {
    if (Math.hypot(x - px, z - pz) < 21 * METER) return true;
    const along = ((x - ax) * dx + (z - az) * dz) / way;
    return along > k0 && along < k1 && Math.abs((x - ax) * dz - (z - az) * dx) / way < 27 * METER;
  };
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
  group.add(...cave.meshes, hail.mesh);

  const way = {
    march: new Way(MARCH_WAY, g),
    flight: new Way(FLIGHT_WAY, g),
    // Israel comes onto the flight way from where it gathered, past the camps.
    pursuit: new Way([...MARCH_WAY.slice(-3), ...FLIGHT_WAY], g),
  };
  const at = (p: LatLon) => g.project(p[0], p[1]);
  const [gx, gz] = at(GABAON);

  // Who is in each phase: fixed lists, written in place every frame.
  const amorites = army(AMORITES, COLS, 211, null);
  const fleeing = { rout: army(AMORITES, COLS, 211, { share: 0.25, from: 3.5, to: 15.5 }), hail: army(AMORITES, COLS, 977, null), sun: army(AMORITES, COLS, 1453, { share: 0.3, from: 2, to: 17 }) };
  const israel = army(ISRAEL, 5, 3307, null);
  // A second set for the shots to sample other moments without moving what is drawn.
  const lists = new Map<string, ModelInstance[]>();
  const inst = (model: string): ModelInstance => ({ model, position: new THREE.Vector3(), yaw: 0, scale: 1, dynamic: true });
  const listOf = (phase: GabaonPhase, scratch = false) => {
    const key = `${phase}${scratch ? "+" : ""}`;
    let list = lists.get(key);
    if (list) return list;
    const tents = phase === "siege" || phase === "march" || phase === "rout" ? CAMP_BEARINGS.flatMap(() => Array.from({ length: 8 }, () => inst("tent"))) : [];
    const men = (n: number, model: string) => Array.from({ length: n }, () => inst(model));
    list =
      phase === "siege"
        ? [...tents, ...men(AMORITES, "soldier-canaan")]
        : phase === "march"
          ? [...tents, ...men(ISRAEL, "soldier-israel")]
          : phase === "hail"
            ? men(AMORITES, "soldier-canaan")
            : phase === "rout"
            ? [...tents, ...men(AMORITES, "soldier-canaan"), ...men(ISRAEL, "soldier-israel")]
            : phase === "sun"
              ? [inst("josue"), ...men(7, "soldier-israel"), ...men(AMORITES, "soldier-canaan"), ...men(ISRAEL, "soldier-israel")]
              : phase === "cave"
                ? [...men(5, "soldier-canaan"), inst("josue"), ...men(14, "soldier-israel"), ...men(CAVE_STONES * AT_EACH, "israelite-fisherman")]
                : [...men(5, "soldier-canaan"), inst("josue"), ...men(KING_GUARD, "soldier-israel"), ...men(CAVE_STONES * AT_EACH, "israelite-fisherman")];
    lists.set(key, list);
    return list;
  };

  // --- Where everyone is at t ---------------------------------------------------

  const campCenter = (c: number, unit: number) => {
    const b = (CAMP_BEARINGS[c] * Math.PI) / 180;
    const r = 700 * METER + 40 * unit;
    return [gx + Math.sin(b) * r, gz - Math.cos(b) * r] as const;
  };
  /** A man in his camp, milling about a little. */
  const inCamp = (m: Man, unit: number, t: number) => {
    const [cx, cz] = campCenter(m.camp, unit);
    const r = 55 * unit;
    const x = cx + m.cx * r + Math.sin(t * 0.5 + m.ph * 9) * 2 * unit;
    const z = cz + m.cz * r + Math.cos(t * 0.4 + m.ph * 7) * 2 * unit;
    return { x, z, yaw: Math.atan2(gx - x, gz - z) + (m.jx - 0.5) * 0.8 };
  };
  /** A man in ranks on a way, the head at `lead`; `scatter` 0 in good order, 1 in flight. */
  const inRanks = (m: Man, w: Way, lead: number, unit: number, scatter: number, cols: number, t: number) => {
    const rowGap = 2.4 * unit * (1 + scatter * 0.8);
    const d = lead - m.row * rowGap + m.jz * scatter * rowGap * 4;
    const p = w.at(Math.max(0, d));
    const across = ((m.col - (cols - 1) / 2) * 1.7 + m.jx * (0.4 + scatter * 6)) * unit + Math.sin(t * 1.3 + m.ph * 20) * scatter * 1.5 * unit;
    return { x: p.x + Math.cos(p.yaw) * across, z: p.z - Math.sin(p.yaw) * across, yaw: p.yaw + (m.jx * 0.3 + Math.sin(t * 2 + m.ph * 11) * 0.15) * (0.3 + scatter) };
  };
  const columnOf = (n: number, cols: number, unit: number, scatter: number) => Math.ceil(n / cols) * 2.4 * unit * (1 + scatter * 0.8);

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
  /** Where a man is in flight at t (his place frozen once he falls). */
  const flightAt = (m: Man, w: Way, lead: (t: number) => number, unit: number, scatter: number, cols: number, t: number) => {
    const tt = Math.min(t, m.fall);
    return inRanks(m, w, lead(tt), unit, scatter, cols, tt);
  };

  // The leads of each army, as functions of t (world units along their way).
  // The flight is kilometres long and told in seconds: fast while the camera
  // is wide, slow while it is close among them (the shots in journeys.json).
  const pace = (keys: [number, number][]) => (t: number) => {
    if (t <= keys[0][0]) return keys[0][1];
    for (let i = 1; i < keys.length; i++)
      if (t <= keys[i][0]) {
        const [t0, a] = keys[i - 1];
        const [t1, b] = keys[i];
        return a + (b - a) * smooth(0, 1, (t - t0) / (t1 - t0)) * 0.5 + (b - a) * ((t - t0) / (t1 - t0)) * 0.5;
      }
    return keys[keys.length - 1][1];
  };
  const routPace = pace([[3, 0], [4.5, 0.03], [12, 0.13], [16.5, 1]]);
  // The night march: up from the valley while the camera is high, slow among the torches.
  const marchPace = pace([[0.4, 0], [3.5, 0.5], [8, 0.6], [11, 0.62], [13.2, 1]]);
  const routLead = (unit: number) => {
    const colA = columnOf(AMORITES, COLS, unit, 1);
    const end = way.flight.to(4);
    const amor = (t: number) => colA + routPace(t) * (end - colA * 0.3);
    const start = way.pursuit.to(2);
    const camps = way.pursuit.to(3) + 300 * METER;
    // Israel falls on the camps (0-4 s), then keeps close behind them up the ascent.
    const isr = (t: number) => Math.max(start + smooth(0.3, 4, t) * (camps - start), way.pursuit.to(3) + amor(t) - colA - 120 * METER);
    return { amor, isr, colA };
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
  const sunLead = (unit: number) => {
    const colA = columnOf(AMORITES, COLS, unit, 1);
    const from = way.flight.to(6);
    const to = way.flight.to(7);
    const amor = (t: number) => from + (to - from) * (t / GABAON_LENGTH.sun);
    const offset = way.pursuit.to(3);
    const isr = (t: number) => offset + amor(t) - colA - 250 * METER;
    return { amor, isr, colA };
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
  const SKY: Partial<Record<GabaonPhase, { hour: number; moon?: boolean }>> = {
    // Dawn over the camps (Josué 10:9: after the night's march).
    rout: { hour: 6.4 },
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
    const key = s ? `${s.hour}|${s.moon}` : "";
    if (key === skySet) return;
    skySet = key;
    setCelestialOverride(s ? { hour: s.hour, moonDir: s.moon ? moonDir : null, moonDay: !!s.moon } : null);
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
    const tents = phase === "siege" || phase === "march" || phase === "rout";
    if (tents)
      for (let c = 0; c < CAMP_BEARINGS.length; c++) {
        const [cx, cz] = campCenter(c, unit);
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2 + c;
          const r = (34 + (k % 3) * 9) * unit;
          const x = cx + Math.sin(a) * r;
          const z = cz + Math.cos(a) * r;
          put(list[n++], { x, z, yaw: a + Math.PI }, scale, unit, t, null, false);
        }
      }
    if (phase === "siege") {
      for (const m of amorites) put(list[n++], inCamp(m, unit, t), scale, unit, t, null, false);
    } else if (phase === "march") {
      const col = columnOf(ISRAEL, 5, unit, 0);
      const L = way.march.length;
      const lead = col + marchPace(t) * (L - col * 0.5);
      for (const m of israel) put(list[n++], inRanks(m, way.march, lead, unit, 0, 5, t), scale, unit, t, m, t > 0.4 && t < 13.2);
    } else if (phase === "hail") {
      for (const m of fleeing.hail) put(list[n++], inHail(m, t, unit), scale, unit, t, m, true);
    } else if (phase === "rout" || phase === "sun") {
      const L = phase === "rout" ? routLead(unit) : sunLead(unit);
      const men = fleeing[phase];
      const T = GABAON_LENGTH[phase];
      if (phase === "sun") {
        // Josué and his commanders, facing Gabaón.
        const face = Math.atan2(gx - jx, gz - jz);
        put(list[n++], { x: jx, z: jz, yaw: face }, scale, unit, t, null, false);
        for (let i = 0; i < 7; i++) {
          const a = face + Math.PI + (i - 3) * 0.38;
          const r = (4 + (i % 2) * 2.5) * unit;
          put(list[n++], { x: jx + Math.sin(a) * r, z: jz + Math.cos(a) * r, yaw: face + (i - 3) * 0.05 }, scale, unit, t, null, false);
        }
      }
      for (const m of men) {
        let p = flightAt(m, way.flight, L.amor, unit, 1, COLS, t);
        if (phase === "rout") {
          // From the camps into flight, each in his own moment.
          const k = smooth(2.2 + m.ph * 1.2, 4.6 + m.ph * 1.2, Math.min(t, m.fall));
          const c = inCamp(m, unit, Math.min(t, 2.2));
          p = { x: c.x + (p.x - c.x) * k, z: c.z + (p.z - c.z) * k, yaw: k < 0.5 ? c.yaw : p.yaw };
        }
        put(list[n++], p, scale, unit, t, m, t < T - 0.2 && (phase !== "rout" || t > 2.5));
      }
      for (const m of israel) put(list[n++], inRanks(m, way.pursuit, L.isr(t), unit, 0.35, 5, t), scale, unit, t, m, t < T - 0.2);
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
        put(list[n], { x, z, yaw: away > 0.05 ? side : outward }, scale, unit, t, null, (k > 0.02 && k < 0.98) || (away > 0.02 && away < 0.98));
        list[n++].visible = t > KINGS.out[0] + i * 0.45 && t < KINGS.away;
      }
      // Josué facing the cave, then turned to his men (10:25).
      const turn = smooth(8.8, 9.6, t) * (1 - smooth(11, 11.8, t));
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
        const k = clamp01((t - CAVE_T.in[0] - i * 0.35) / (CAVE_T.in[1] - CAVE_T.in[0]));
        const z = 15 + i * 1.1 - k * (18.5 + i * 1.1);
        const x = (i % 2 ? 1 : -1) * (0.35 + i * 0.22) * Math.min(1, Math.max(0, z) / 5) + 2.2 * Math.max(0, z / 15);
        const o = list[n++];
        byCave(o, x, z, Math.PI - 0.12, t, { metres: k * 18, seconds: Math.max(0, t) * 1.6 });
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
        const k = smooth(3 + at * 0.12, 5.6 + at * 0.12, t);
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
    group.visible = caved || phase === "hail";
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
    const tentCount = phase === "siege" || phase === "march" || phase === "rout" ? CAMP_BEARINGS.length * 8 : 0;
    // Smoke from the camps' fires, glowing at night.
    if (phase === "siege" || phase === "march" || (phase === "rout" && t < 4))
      for (let c = 0; c < CAMP_BEARINGS.length; c++) {
        const [cx, cz] = campCenter(c, unit);
        const p = new THREE.Vector3(cx, stand(cx, cz), cz);
        for (let i = 0; i < rate(3); i++) g.emit("smoke", p, 1, 6 * scale, scale);
        if (phase === "march") for (let i = 0; i < rate(8); i++) g.emit("fire", p, 1, 3 * scale, scale * 1.2);
      }
    // Torches along the column on the night march.
    if (phase === "march") {
      for (let i = 0; i < israel.length; i++) {
        if (!israel[i].torch) continue;
        const o = list[tentCount + i];
        const p = o.position.clone();
        p.y += 2.1 * unit;
        p.x += Math.sin(o.yaw + 1.2) * 0.4 * unit;
        p.z += Math.cos(o.yaw + 1.2) * 0.4 * unit;
        for (let k = 0; k < rate(9); k++) g.emit("fire", p, 1, 0.15 * scale, scale * 0.35);
        if (Math.random() < dt * 3) g.emit("spark", p, 1, 0.2 * scale, scale * 0.5);
      }
    }
    // Dust kicked up by the running armies.
    if (phase === "rout" || phase === "hail" || phase === "sun") {
      const from = tentCount + (phase === "sun" ? 8 : 0);
      for (let i = 0; i < rate(phase === "rout" ? 22 : 10); i++) {
        const o = list[from + Math.floor(Math.random() * (list.length - from))];
        if (down(o)) continue;
        g.emit("dust", o.position, 1, (phase === "hail" ? 1 : 2) * scale, (phase === "hail" ? 0.03 : 0.12) * scale);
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
      if (playing) live(phase, t, unit, list);
      else lastT = t;
      setSky(phase, t);
      // The hours pass while the sun stands still (Josué 10:13).
      if (phase === "sun") {
        const hours = Math.floor(((t - 6) / (GABAON_LENGTH.sun - 7)) * 22) + 1;
        note(t < 6 ? null : hours >= 23 ? "Casi un día entero, y el sol sigue sobre Gabaón" : `${hours === 1 ? "Ha pasado 1 hora" : `Han pasado ${hours} horas`} y el sol sigue sobre Gabaón`);
      } else note(null);
      // All night on the march; dawn coming as Israel falls on the camps.
      const night = phase === "march" ? smooth(0, 2, t) * (0.92 - 0.12 * smooth(11, 14, t)) : phase === "rout" ? 0.78 * (1 - smooth(0.5, 6, t)) : phase === "hail" ? 0.22 * smooth(0, 2.5, t) : 0;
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
      const tentCount = phase === "siege" || phase === "march" || phase === "rout" ? CAMP_BEARINGS.length * 8 : 0;
      // Seen from Josué below Bet-Horón; on the kings step from the cave.
      const [ox, oz] = phase === "kings" ? at(CAVE) : [jx, jz];
      const sky = (dir: () => THREE.Vector3): Subject => () => {
        const d = dir();
        const y = stand(ox, oz);
        return { pos: out.set(ox + d.x * 4000 * METER, y + d.y * 4000 * METER, oz + d.z * 4000 * METER) };
      };
      switch (ref) {
        case "@israel":
          // The head of the column on the march; the middle of the army after.
          return (t) => {
            if (phase === "siege") return { pos: ground(...at(STAGING)) };
            const l = sample(t);
            if (phase === "march") return { pos: centroid(l, tentCount, tentCount + 12) };
            if (phase === "cave" || phase === "kings") return { pos: centroid(l, 6, l.length - CAVE_STONES * AT_EACH) };
            const from = l.length - ISRAEL;
            return { pos: centroid(l, from, from + 60) };
          };
        case "@amorites":
          return (t) => {
            if (phase === "siege" || phase === "march") {
              // Adoni-Zédec's camp, south of the town.
              const [cx, cz] = campCenter(1, unit);
              return { pos: ground(cx, cz) };
            }
            const l = sample(t);
            if (phase === "cave" || phase === "kings") return { pos: centroid(l, 0, 5) };
            // (Its heading given: worked out from its motion it would turn at each cut.)
            if (phase === "hail") return { pos: ground(...middleOfHail(t)), yaw: way.flight.at(hailLead(t)).yaw };
            const from = tentCount + (phase === "sun" ? 8 : 0);
            return { pos: centroid(l, from, from + 90) };
          };
        case "@josue":
          return (t) => {
            if (phase === "cave" || phase === "kings") return { pos: out.copy(sample(t)[5].position) };
            return { pos: ground(jx, jz), yaw: Math.atan2(gx - jx, gz - jz) };
          };
        case "@sun":
          return (t) => sky(() => sunAt(phase === "kings" ? kingsHour(t) : (SKY[phase]?.hour ?? sunHour)))(t);
        case "@moon":
          return sky(() => moonDir);
        case "@cave":
        case "@kings": {
          const [cx, cz] = at(CAVE);
          const [mx, mz] = at(MAQUEDA);
          // The kings themselves once out of the cave.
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
      note(null);
    },
    dispose() {
      this.clear();
      g.scene.remove(group);
      cave.dispose();
      hail.dispose();
    },
  };
}

export type Gabaon = ReturnType<typeof createGabaon>;
