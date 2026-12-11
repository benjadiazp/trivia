// The battle for Gabaón (Josué 10), played as six story steps, each a phase
// of the effect `{ type: "gabaon", phase }` (journeys.json, journey
// "gabaon"). Research: ~/trivia-research-cache/research/stories/gabaon.md.
//
// 1. siege: the five Amorite kings camp around Gabaón (Josué 10:1-5).
// 2. march: Josué's army climbs all night from Guilgal, with torches (10:6-9).
// 3. rout: at dawn Israel falls on the camps; the Amorites flee west by the
//    ascent of Bet-Horón (10:9, 10).
// 4. hail: on the descent of Bet-Horón great hailstones fall on them, as far
//    as Azecá; more die by the hail than by the sword (10:11).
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

type LatLon = [number, number];

export type GabaonPhase = "siege" | "march" | "rout" | "hail" | "sun" | "cave" | "kings";
export const GABAON_PHASES: GabaonPhase[] = ["siege", "march", "rout", "hail", "sun", "cave", "kings"];

/** How long each step's scene lasts, in seconds. */
export const GABAON_LENGTH: Record<GabaonPhase, number> = { siege: 12, march: 14, rout: 16, hail: 14, sun: 18, cave: 11, kings: 17 };

/** The subjects its shots can name (shots.mjs STORY_SUBJECTS). */
export const GABAON_SUBJECTS = ["@israel", "@amorites", "@josue", "@sun", "@moon", "@cave", "@kings"] as const;

export type GabaonContext = {
  scene: THREE.Scene;
  project: (lat: number, lon: number) => [number, number];
  groundAt: (x: number, z: number) => number;
  /** The ground as drawn (above the samples where a chunk stands higher). */
  standAt?: (x: number, z: number) => number;
  sound: (name: StorySound, volume?: number) => void;
  emit: (kind: VfxKind, at: THREE.Vector3, count: number, spread?: number, scale?: number) => void;
  /** A short line on screen (the hours passing), or none. */
  note?: (text: string | null) => void;
};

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
  [31.725, 34.95],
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
  constructor(
    lls: LatLon[],
    private g: GabaonContext
  ) {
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
// Israel's men round the cave while the kings are brought out.
const KING_GUARD = 32;

export function createGabaon(g: GabaonContext) {
  const stand = (x: number, z: number) => g.standAt?.(x, z) ?? g.groundAt(x, z);
  const group = new THREE.Group();
  // Stock materials: the renderer converts them to node materials.
  group.visible = false;
  g.scene.add(group);

  // The storm over the fleeing army: a bank of dark, flattened clouds.
  const cloudMaterial = new THREE.MeshLambertMaterial({ color: "#4b5159", transparent: true, opacity: 0.82, emissive: "#191d22", depthWrite: false });
  const cloudGeometry = new THREE.IcosahedronGeometry(1, 4);
  const clouds: { mesh: THREE.Mesh; along: number; across: number; up: number; r: number; spin: number }[] = [];
  {
    let s = 4111;
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 28; i++) {
      const mesh = new THREE.Mesh(cloudGeometry, cloudMaterial);
      group.add(mesh);
      clouds.push({ mesh, along: (rnd() - 0.5) * 2.2, across: (rnd() - 0.5) * 1.4, up: rnd(), r: 0.4 + rnd() * 0.5, spin: rnd() * 6 });
    }
  }
  // The cave's mouth in a rocky knoll, and the great stones rolled over it.
  const rockMaterial = new THREE.MeshLambertMaterial({ color: "#8c7c64", flatShading: true });
  // A knoll of broken limestone: a sphere pushed in and out by a few waves.
  const knollGeometry = new THREE.IcosahedronGeometry(1, 3);
  {
    const pos = knollGeometry.getAttribute("position");
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const k = 1 + 0.1 * Math.sin(v.x * 7.1 + v.y * 3.3) + 0.07 * Math.sin(v.z * 9.7 - v.x * 4.1) + 0.05 * Math.sin(v.y * 13 + v.z * 5);
      pos.setXYZ(i, v.x * k, v.y * k, v.z * k);
    }
    knollGeometry.computeVertexNormals();
  }
  const knoll = new THREE.Mesh(knollGeometry, rockMaterial);
  const mouth = new THREE.Mesh(new THREE.CircleGeometry(1, 20, 0, Math.PI), new THREE.MeshBasicMaterial({ color: "#120e0a", side: THREE.DoubleSide }));
  const stoneGeometry = new THREE.DodecahedronGeometry(1, 0);
  const stones = Array.from({ length: 5 }, () => new THREE.Mesh(stoneGeometry, rockMaterial));
  group.add(knoll, mouth, ...stones);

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
  const fleeing = { rout: army(AMORITES, COLS, 211, { share: 0.25, from: 3.5, to: 15.5 }), hail: army(AMORITES, COLS, 977, { share: 0.5, from: 1.5, to: 13.5 }), sun: army(AMORITES, COLS, 1453, { share: 0.3, from: 2, to: 17 }) };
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
          : phase === "rout" || phase === "hail"
            ? [...tents, ...men(AMORITES, "soldier-canaan"), ...men(ISRAEL, "soldier-israel")]
            : phase === "sun"
              ? [inst("josue"), ...men(7, "soldier-israel"), ...men(AMORITES, "soldier-canaan"), ...men(ISRAEL, "soldier-israel")]
              : phase === "cave"
                ? [...men(5, "soldier-canaan"), inst("josue"), ...men(14, "soldier-israel")]
                : [...men(5, "soldier-canaan"), inst("josue"), ...men(KING_GUARD, "soldier-israel")];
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
  const hailPace = pace([[0, 0], [4, 0.28], [10.5, 0.31], [14, 0.98]]);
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
  const hailLead = (unit: number) => {
    const colA = columnOf(AMORITES, COLS, unit, 1);
    const from = way.flight.to(4);
    const to = way.flight.to(FLIGHT_WAY.length - 1);
    const amor = (t: number) => from + (to - from) * hailPace(t);
    // Israel follows, out of the hail (the hail fell on the Amorites, Josué 10:11).
    const gap = 1400 * METER;
    const offset = way.pursuit.to(3);
    const isr = (t: number) => offset + amor(t) - colA - gap;
    return { amor, isr, colA };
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
    } else if (phase === "rout" || phase === "hail" || phase === "sun") {
      const L = phase === "rout" ? routLead(unit) : phase === "hail" ? hailLead(unit) : sunLead(unit);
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
    } else {
      // The cave at Maquedá: the five kings run in and are shut inside.
      const [cx, cz] = at(CAVE);
      const [mx, mz] = at(MAQUEDA);
      // The mouth faces away from the town.
      const outward = Math.atan2(cx - mx, cz - mz);
      for (let i = 0; i < 5; i++) {
        const a = outward + (i - 2) * 0.12;
        const r = (60 - smooth(0.3, 4 + i * 0.15, t) * 60) * unit;
        const p = { x: cx + Math.sin(a) * r, z: cz + Math.cos(a) * r, yaw: a + Math.PI };
        put(list[n], p, scale, unit, t, null, t < 4.2);
        list[n++].visible = t < 4 + i * 0.15;
      }
      // Josué orders the stones rolled and men set to guard it (Josué 10:18).
      const jr = (30 - smooth(3, 7, t) * 14) * unit;
      put(list[n++], { x: cx + Math.sin(outward + 0.5) * jr, z: cz + Math.cos(outward + 0.5) * jr, yaw: outward + 0.5 + Math.PI }, scale, unit, t, null, t > 3 && t < 7);
      for (let i = 0; i < 14; i++) {
        const a = outward + (i - 6.5) * 0.14;
        const r = (110 - smooth(3.5 + i * 0.1, 7.5 + i * 0.1, t) * (i < 4 ? 98 : 88)) * unit;
        put(list[n++], { x: cx + Math.sin(a) * r, z: cz + Math.cos(a) * r, yaw: a + Math.PI }, scale, unit, t, null, t > 3.5 && t < 7.6);
      }
    }
    return list;
  };

  /** The storm bank over the fleeing army, the cave and its stones. */
  let stormCell: { x: number; z: number; r: number; y: number; hail: number } | null = null;
  const props = (phase: GabaonPhase, t: number, unit: number, list: ModelInstance[]) => {
    const storm = phase === "hail";
    const cave = phase === "cave" || phase === "kings";
    group.visible = storm || cave;
    // The storm itself is the map's weather now (weather.ts: the grey sky,
    // lightning, hail falling over the army); the old bank of round clouds
    // read as dark blobs, so it stays hidden.
    for (const c of clouds) c.mesh.visible = false;
    stormCell = null;
    knoll.visible = mouth.visible = cave;
    for (const s of stones) s.visible = cave;
    if (storm) {
      const L = hailLead(unit);
      const mid = way.flight.at(L.amor(t) - L.colA * 0.5);
      const gy = stand(mid.x, mid.z);
      const span = Math.max(L.colA, 900 * METER);
      const grow = smooth(0, 2, t);
      stormCell = { x: mid.x, z: mid.z, r: span * 0.55 + 260 * METER, y: gy, hail: smooth(0.8, 2.5, t) * (1 - smooth(GABAON_LENGTH.hail - 1.5, GABAON_LENGTH.hail - 0.3, t)) };
      for (const c of clouds) {
        const x = mid.x + Math.sin(mid.yaw) * c.along * span * 0.6 + Math.cos(mid.yaw) * c.across * 700 * METER;
        const z = mid.z + Math.cos(mid.yaw) * c.along * span * 0.6 - Math.sin(mid.yaw) * c.across * 700 * METER;
        const r = c.r * 520 * METER * (0.4 + 0.6 * grow);
        c.mesh.position.set(x, gy + (650 + c.up * 250) * METER, z);
        c.mesh.scale.set(r, r * 0.42, r * 0.8);
        c.mesh.rotation.y = c.spin + t * 0.03;
      }
    }
    if (cave) {
      const [cx, cz] = at(CAVE);
      const [mx, mz] = at(MAQUEDA);
      const outward = Math.atan2(cx - mx, cz - mz);
      const gy = stand(cx, cz);
      // The knoll behind the cave's point, its face on it; the mouth on that face.
      knoll.position.set(cx - Math.sin(outward) * 9.5 * METER, gy - 1 * METER, cz - Math.cos(outward) * 9.5 * METER);
      knoll.rotation.set(0, outward, 0);
      knoll.scale.set(14 * METER, 7 * METER, 10 * METER);
      mouth.position.set(cx + Math.sin(outward) * 0.9 * METER, gy, cz + Math.cos(outward) * 0.9 * METER);
      mouth.rotation.set(0, outward, 0);
      mouth.scale.setScalar(2.6 * METER);
      stones.forEach((s, i) => {
        // From beside the mouth, rolled over it one after another; on the
        // kings step rolled away first (10:22) and back at sunset (10:27).
        const k =
          phase === "kings"
            ? 1 - smooth(KINGS.open[0] + i * 0.4, KINGS.open[0] + 1.6 + i * 0.4, t) + smooth(KINGS.close[0] + i * 0.4, KINGS.close[0] + 1.8 + i * 0.4, t)
            : smooth(6 + i * 0.5, 8 + i * 0.5, t);
        const side = (i % 2 ? 1 : -1) * (9 - k * (8 - (i - 2) * 0.9));
        const x = mouth.position.x + Math.cos(outward) * side * METER + Math.sin(outward) * (1 + (i > 2 ? 1.2 : 0)) * METER;
        const z = mouth.position.z - Math.sin(outward) * side * METER + Math.cos(outward) * (1 + (i > 2 ? 1.2 : 0)) * METER;
        const r = (1.1 + (i % 3) * 0.2) * METER;
        // On the ground's own samples, not the drawn chunk's (`stand`): by the
        // knoll a coarser chunk's edge read metres higher and the rolled-away
        // stone hung in the air beside the cave (seen on the kings step).
        s.position.set(x, g.groundAt(x, z) + r * 0.8, z);
        s.scale.set(r, r * 0.9, r);
        s.rotation.set(k * 4 * (i % 2 ? 1 : -1), i, 0);
      });
    }
    void list;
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
      for (let i = 0; i < rate(phase === "sun" ? 10 : 22); i++) {
        const o = list[from + Math.floor(Math.random() * (AMORITES + ISRAEL))];
        if (down(o)) continue;
        g.emit("dust", o.position, 1, 2 * scale, 0.12 * scale);
      }
    }
    // The hail: great stones falling all over the fleeing Amorites, and dust where they strike.
    if (phase === "hail" && t > 0.8 && t < GABAON_LENGTH.hail - 0.5) {
      const L = hailLead(unit);
      const lead = L.amor(t);
      const spot = () => {
        const p = way.flight.at(lead + 80 * METER - Math.random() * (L.colA + 500 * METER));
        const across = (Math.random() - 0.5) * 520 * METER;
        const x = p.x + Math.cos(p.yaw) * across;
        const z = p.z - Math.sin(p.yaw) * across;
        return new THREE.Vector3(x, stand(x, z), z);
      };
      const k = smooth(0.8, 2.5, t);
      // The stones themselves fall in the weather's storm cell (stormCell);
      // here only the dust where they strike.
      for (let i = 0; i < rate(160 * k); i++) g.emit("dust", spot(), 1, 1.5, 0.1 * Math.max(1, scale * 0.6));
    }
    // The stones dragged over the cave's mouth raise dust.
    const rolling = phase === "cave" ? t > 6 && t < 10.5 : phase === "kings" && ((t > KINGS.open[0] && t < KINGS.open[1] + 1) || (t > KINGS.close[0] && t < KINGS.close[1] + 1));
    if (rolling) for (const s of stones) if (Math.random() < dt * 4) g.emit("dust", s.position, 1, 1.5, 0.12);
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
      props(phase, t, unit, list);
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
        phase === "hail" && stormCell
          ? { mode: "storm" as const, rain: 0.15, hail: stormCell.hail, storm: 0.9 * smooth(0.5, 2, t), wind: 14, windDir: Math.PI * 0.15, cell: { x: stormCell.x, z: stormCell.z, r: stormCell.r, y: stormCell.y } }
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
            if (phase === "cave" || phase === "kings") return { pos: centroid(l, 6, l.length) };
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
      for (const m of [cloudGeometry, stoneGeometry, knoll.geometry, mouth.geometry]) m.dispose();
      for (const m of [cloudMaterial, rockMaterial, mouth.material as THREE.Material]) m.dispose();
    },
  };
}

export type Gabaon = ReturnType<typeof createGabaon>;
