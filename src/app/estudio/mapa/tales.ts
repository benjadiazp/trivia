// Stories told with the weather (roadmap row 50), each a scene of the effect
// `{ type: "tale", scene }` (journeys.json):
//
// - carmel: Elías on the Carmelo after three and a half years without rain
//   (1 Reyes 18:19-39; Santiago 5:17). Told briefly: Baal's prophets round
//   a plain heap of stones (no image), Elías repairs Jehová's altar with 12
//   stones and a trench of water, and the fire comes down (altarFire.ts).
// - cloud: on the summit Elías prays; seven times his servant looks to the
//   sea, and the seventh a small cloud rises from it; the sky goes black,
//   the wind blows and a downpour falls (1 Reyes 18:41-45).
// - run: Acab drives his chariot to Jezreel and Elías runs ahead of it in the
//   rain, some 30 km (18:46).
// - jonahStorm: the ship from Jope to Tarsis in the storm Jehová sends; the
//   cargo thrown over, Jonás thrown into the sea, and the sea calm at once
//   (Jonás 1:4-15). The great fish is not shown.
// - calm: Jesús crosses the Mar de Galilea at nightfall with his disciples
//   and other boats and falls asleep in the stern, on the pillow; the squall
//   fills the boat; they wake him, he stands and speaks to the wind and the
//   sea, and all is still (Marcos 4:35-41). What the pillow was is not known
//   (study note on 4:38: a sack of sand, the helmsman's leather seat, a
//   fleece); the planked stern he lies on is ours, so that he can be seen.
//   Under sail till the squall; then nobody is at the oars, which lie along
//   her rails (the model's own): no rowing is told here, and with no man at
//   them ours swung by themselves through the people.
// - walkWater: before dawn, the wind against them, Jesús walks on the water;
//   Pedro walks to him, sinks, is caught, and the wind stops when they are in
//   the boat (Mateo 14:24-32).
// - sinai: the third day at the mountain: thunder, lightning, a thick cloud,
//   smoke as from a kiln and the horn's sound growing louder, the people at
//   the foot of the mountain (Éxodo 19:16-19).
// - march: the cloud lifts from the tabernacle and the camp sets out by
//   divisions for the first time, the Ark ahead (Números 10:11-28, 33, 34).
// - ascension: on the Olivos, near Betania, Jesús is lifted up while his
//   eleven apostles look on, and a cloud hides him (Hechos 1:9; Lucas 24:50, 51).
// - mira, cnido, salmone, cauda, siracusa, regio: Pablo's ship on the way to
//   Roma (Hechos 27:5-28:13), told by the table in voyage.ts.
// - bush: at the foot of Horeb with Jetró's flock, Moisés comes up to a thorn
//   bush that burns and is not burnt up (Éxodo 3:1-4). No angel is shown.
//
// Like gabaon.ts, every frame is a pure function of the step's second t
// (positions, the weather, the sky), so seeking shows the same picture; only
// particles and sounds need playing. Research: ~/trivia-research-cache/
// research/stories.md (§3 Elías, §7d Mar de Galilea) and stories/camp.md.
//
// Illustration, not from the Bible: the numbers of people, where they stand,
// the altars' and the boats' look, the routes, the exact seconds.
import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { PROSTRATE } from "./prostrate";
import { METER } from "./units";
import { TRENCH, createAltarFire } from "./altarFire";
import { setCelestialOverride, setStoryFill } from "./sky";
import { LAKE_RAISE, SHIP_DRAFT, drawnSea, layOnWaves, leanOf, setSeaWeather, waterCuts, type FootCut, type HullCut, type HullRide } from "./water";
import { MARCH_ORDER, type Cloud, type Struck } from "./camp";
import type { Seat } from "./contactShadows";
import { MODELS, type ModelInstance } from "./models";
import type { StorySound } from "./ambience";
import type { VfxKind } from "./vfx";
import type { Subject } from "./cinema";
import type { WeatherMode } from "./weather";
import { TALE_LENGTH } from "./storyTimes";
import { MOUTH, createGreatFish, fishAt } from "./greatFish";
import { ABOARD, BOAT_WAY, CLIMB, COASTER, IN_BOAT, LADDER, LEGS, ON_SHORE, ROPES, cables, hauls, ladderGeometry, layCables, layHauls, onShore, ropeOut, VOYAGE_SCENES, WAIST, deckAt, isDrawn, isVoyage, man, since, voyageCast, windToward, yawOf, type VoyageScene } from "./voyage";
import { ROW, ROWER, strokeAt } from "./rowing";
import { logPile } from "./logs";
import { steppedClip } from "./animation";
import { FACE_TO_KNEES, RUN } from "./codeClips";
import { cloudAt, createHandCloud } from "./handCloud";
import { createMountainSmoke } from "./mountainSmoke";
import { OARS, rowing, underWay } from "./wakes";

type LatLon = [number, number];

export type TaleScene = "carmel" | "cloud" | "run" | "jonahStorm" | "calm" | "walkWater" | "sinai" | "march" | "ascension" | "bush" | VoyageScene;
export const TALE_SCENES: TaleScene[] = ["carmel", "cloud", "run", "jonahStorm", "calm", "walkWater", "sinai", "march", "ascension", "bush", ...VOYAGE_SCENES];


/** The subjects their shots can name (shots.mjs STORY_SUBJECTS). */
export const TALE_SUBJECTS = ["@elias", "@altar", "@baal", "@crowd", "@servant", "@raincloud", "@chariot", "@ship", "@jonas", "@boat", "@jesus", "@pedro", "@mountain", "@people", "@ark", "@juda", "@column", "@bush", "@pablo"] as const;

export type TaleContext = {
  scene: THREE.Scene;
  camera: THREE.Camera;
  project: (lat: number, lon: number) => [number, number];
  groundAt: (x: number, z: number) => number;
  standAt?: (x: number, z: number) => number;
  sound: (name: StorySound, volume?: number) => void;
  emit: (kind: VfxKind, at: THREE.Vector3, count: number, spread?: number, scale?: number) => void;
  note?: (text: string | null) => void;
  /** Strikes Israel's camp (camp.ts), or lets it stand again (null). */
  /** Soft shadows under what stands there (contactShadows.ts). */
  seats?: (list: Seat[]) => void;
  strikeCamp?: (k: Struck | null) => void;
};

type TaleWeather = { mode?: WeatherMode; temp?: number; snowLine?: number; cover?: number; overcast?: number; rain?: number; storm?: number; hail?: number; wind?: number; windDir?: number; haze?: number; dust?: number; fog?: number; cell?: { x: number; z: number; r: number; y: number } };

/** How deep the fishing boat's keel lies with its crew aboard (metres). */
const BOAT_DRAFT = 0.7;
/** Seconds a stroke of the oars takes. */
const STROKE = 1.9;
/** The walk on the water: when the men stop rowing (the wind has stopped), their blades held clear of the water, and where in the stroke that is. */
const REST = { from: 17.4, at: 0.62 };
/** Who else is in that boat, along it and across, clear of the oars and of the men at them: Juan, then the others. */
const WALK_PLACES: [number, number][] = [[-2.0, 0.45], [2.72, 0.05], [1.95, -0.45], [1.9, 0.45], [0.08, -0.62], [-2.0, -0.45]];
/** Past here from its middle the boat is decked a little higher (metres): on its floor there, where the hull is 20-60 cm to a side, their feet came out through it. */
export const ENDS = { from: 1.8, up: 0.2 };
/** The fishing boat's rail where the oars lie on it: out from its middle and up from its keel (metres). */
const RAIL_OUT = 1.2;
const RAIL_UP = 1.42;
/** An oar: a round loom and a flat blade over its last fifth, a metre long along +z (stretched to its length), its breadth in metres. */
function oarGeometry() {
  const loom = new THREE.CylinderGeometry(0.032, 0.036, 0.84, 6).rotateX(Math.PI / 2).translate(0, 0, 0.42);
  const blade = new THREE.BoxGeometry(0.03, 0.2, 0.2).translate(0, 0, 0.9);
  const merged = mergeGeometries([loom, blade])!;
  loom.dispose();
  blade.dispose();
  return merged;
}
/**
 * «Calma una tormenta», in the seconds the narrator tells each part: he
 * sleeps, the squall comes, the boat fills, they go to him, he is on his feet,
 * he speaks, it is calm. At `there` and at `stands` the shot cuts (journeys.json):
 * Pedro and Juan change places on the cut, never in view.
 */
const C = { squall: 5.6, full: 9.4, there: 10, wake: 10.4, stands: 12.7, speaks: 13.4, still: 14.6 };
/** The stern's planks, laid at the height of the boat's thwarts: from there aft (metres from its middle), and how far over the floor. */
export const STERN = { from: -0.72, to: -2.95, up: 0.75 };
/** Where everyone is before they wake him, along the boat and across it, clear of its thwarts and its mast: Pedro, Juan, the one who bails, the others. */
const CALM_PLACES: [number, number][] = [[-0.4, 0.68], [-0.4, -0.68], [0.52, 0.45], [0.7, -0.78], [1.6, 0.68], [1.55, -0.05], [1.62, -0.72], [2.15, 0.42], [2.2, -0.35], [2.62, 0.05], [0.95, 0.8]];
/** Half the breadth of the fishing boat inside its planks at `h` metres over its keel, `along` its length (read off the model). */
const innerHalf = (along: number, h: number) => 1.2 * Math.max(0, 1 - Math.pow(Math.abs(along) / 3.45, 2.6)) * (0.72 + 0.28 * Math.min(1, Math.max(0, (h - 0.5) / 0.5)));
/** The stern's planks: across the boat, no two of a height or a colour, in metres round the boat's keel. */
function sternGeometry() {
  const boards: THREE.BufferGeometry[] = [];
  const n = 11;
  const wide = (STERN.from - STERN.to) / n;
  for (let i = 0; i < n; i++) {
    const z = STERN.from - (i + 0.5) * wide;
    const half = Math.min(1.16, innerHalf(z, 1.2) * 1.02);
    const b = new THREE.BoxGeometry(half * 2, 0.045, wide - 0.012).translate(0, 0.52 + STERN.up - 0.03 + (hash(i, 41) - 0.5) * 0.012, z);
    const k = 0.82 + hash(i, 42) * 0.36;
    const c = new THREE.Color("#85796a").multiplyScalar(k);
    b.setAttribute("color", new THREE.Float32BufferAttribute(Array.from({ length: b.getAttribute("position").count }, () => [c.r, c.g, c.b]).flat(), 3));
    boards.push(b);
  }
  const merged = mergeGeometries(boards)!;
  for (const b of boards) b.dispose();
  return merged;
}
/** The pillow: a stuffed bag, pressed in where his head lies, with a seam round it. */
function pillowGeometry() {
  const g = new THREE.SphereGeometry(1, 28, 18);
  const p = g.getAttribute("position");
  const colours = new Float32Array(p.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    // Squared off, as a bag is.
    const sq = (v: number) => Math.sign(v) * Math.abs(v) ** 0.55;
    const dent = y > 0 ? 0.35 * Math.exp(-(x * x + z * z) * 5) : 0;
    p.setXYZ(i, sq(x) * 0.36, (sq(y) - dent) * 0.1, sq(z) * 0.22);
    c.set(Math.abs(y) < 0.12 ? "#7d6342" : "#c9b48c").multiplyScalar(0.92 + 0.08 * Math.sin(x * 9 + z * 7));
    colours.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute("color", new THREE.BufferAttribute(colours, 3));
  g.computeVertexNormals();
  return g;
}
/** How soon the calm takes what way she has left (seconds). */
const LOSES_WAY = 1.2;
/**
 * How far the boat has gone at `t` (metres): under sail (4 m/s), then with no
 * way on but the wind's (0.6), and on the calm hardly at all (0.2): she has
 * neither sail nor oars out.
 */
const sailed = (t: number) => {
  const [a, b] = [C.squall + 0.6, C.still];
  const u = clamp01((t - a) / (b - a));
  const lost = (s: number) => s - LOSES_WAY * (1 - Math.exp(-s / LOSES_WAY));
  return 4 * t - 3.4 * ((b - a) * (u ** 3 - u ** 4 / 2) + Math.max(0, t - b)) - 0.4 * lost(Math.max(0, t - b));
};
/** The water that has come into the boat: a sheet to the planks all round, laid on every frame (bilge()). Rows along it, points across. */
const BILGE = { rows: 60, across: 22 };
function bilgeGeometry() {
  const g = new THREE.PlaneGeometry(1, 1, BILGE.across, BILGE.rows);
  g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(g.getAttribute("position").count * 3).fill(1), 3));
  return g;
}
/** The ship's deck over the waterline, and where a man stands at its rail, out from the middle (metres; voyage.ts WAIST, read off the model: half a metre higher, the sailors stood on air). */
const DECK = WAIST - SHIP_DRAFT;
const RAIL = 2.9;
/** On water with no waves: for the shots, which sample other moments many times a frame and hold steady while the boats heave. */
const STILL: HullRide = { y: 0, bow: 0, side: 0 };

/** Jonás: how far from the rail he falls (metres), and the second the great fish has him. */
const OVERBOARD = 3.6;
const FISH = 15.6;
/** Some 16 m from its snout to its tail. */
const FISH_SIZE = 0.85;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
/** Whether a character has a clip of its own (the Mixamo family does; the israelite-* townspeople only walk and stand). */
const has = (o: ModelInstance, clip: string) => !!MODELS[o.model]?.anim?.clips[clip];
/** A number from a seed, 0-1. */
const hash = (i: number, s: number) => {
  const h = Math.sin(i * 127.1 + s * 311.7) * 43758.5453;
  return h - Math.floor(h);
};

// --- The places -----------------------------------------------------------------
// stories.md §3: the test at the traditional el-Muhraqa site on the Carmelo's
// south-east ridge (Perspicacia names no spot), a summit with a view of the
// sea, Jezreel ~26 km away in a straight line (the road "at least 30 km").
const ALTAR: LatLon = [32.67, 35.087];
/** The Carmelo's crowd and prophets stand on bare ground: it had not rained for three years and a half (1 Reyes 18:1; Lucas 4:25), and tall grass came up round them. */
export function taleGround(project: (lat: number, lon: number) => [number, number]) {
  const [ax, az] = project(...ALTAR);
  const [sx, sz] = project(...SUMMIT);
  // The road Elías and the chariot run on, where they are filmed.
  const way = new Way(RUN_WAY, project);
  const road = RUN_PLACES.map(([from, place], i) => {
    const [a, b] = [-30, (RUN_PLACES[i + 1]?.[0] ?? TALE_LENGTH.run) * RUN_SPEED + 25].map((m) => way.at(way.length * place + (m + (m < 0 ? Math.max(0, from) * RUN_SPEED : 0)) * METER));
    return { a, dx: b.x - a.x, dz: b.z - a.z, q: (b.x - a.x) ** 2 + (b.z - a.z) ** 2 };
  });
  const onRoad = (x: number, z: number) =>
    road.some(({ a, dx, dz, q }) => {
      const k = clamp01(((x - a.x) * dx + (z - a.z) * dz) / q);
      return Math.hypot(x - a.x - dx * k, z - a.z - dz * k) < 3.4 * METER;
    });
  return (x: number, z: number) => Math.hypot(x - (ax - 14 * METER), z - az) < 52 * METER || Math.hypot(x - (sx - 8 * METER), z - sz) < 46 * METER || onRoad(x, z);
}
// «La cima del Carmelo» (18:42): a top of the ridge (484 m) with nothing between
// it and the sea; from the one nearer the altar a hill hid it. On the level crest:
// 60 m to the north, where it was, the ground falls away at 45 degrees.
const SUMMIT: LatLon = [32.70845, 35.0261];
const SEA_CLOUD: LatLon = [32.742, 34.827];
/** How far from Elías his servant stands to look at the sea, metres. */
const LOOKOUT = 13;
/** When Elías gets up, told of the cloud (seconds). */
const CLOUD_SEEN = 13.2;
// It ends before Jezreel's first houses («hasta llegar a Jezreel», 18:46): to
// its middle, both ended inside them, and they are drawn six times life size.
const RUN_WAY: LatLon[] = [[32.666, 35.093], [32.655, 35.115], [32.637, 35.15], [32.612, 35.205], [32.588, 35.26], [32.567, 35.305], [32.5583, 35.326]];
/**
 * From which second, how far along that way (0-1), and how far behind Elías
 * the chariot is (metres to its middle). The last is 2.8 km from Jezreel: at
 * 0.7 km the town cost a million triangles more, hardly seen.
 */
const RUN_PLACES: [number, number, number][] = [[-1, 0.12, 11], [4.4, 0.38, 9.5], [8.8, 0.66, 10], [12.2, 0.9, 13]];
/** Metres a second: 4 minutes the kilometre. */
const RUN_SPEED = 4.2;
// The ship some 20 km out from Jope, on the way west to Tarsis (Jonás 1:3).
const SHIP: LatLon = [32.075, 34.56];
// The Mar de Galilea: from near Capernaúm toward the other shore, the
// region of the Gerasenes (Marcos 4:35; 5:1); the night crossing back toward
// Capernaúm (Juan 6:17, 19: some five or six km out).
// Told out on the open lake, some 4 km from Capernaúm: nearer, the town's
// walls stood right behind the boat.
const CALM_WAY: LatLon[] = [[32.852, 35.603], [32.838, 35.622]];
const WALK_BOAT: LatLon = [32.845, 35.6];
// A deep point of the lake, whose ground reads its surface (terrain.ts).
const LAKE_DEEP: LatLon = [32.83, 35.59];
// Sinaí: the people at the foot of Ras Safsafa, the northern summit, facing
// the plain of er-Raha (Perspicacia «Sinaí»; stories/camp.md).
const SAFSAFA: LatLon = [28.553, 33.962];
const FOOT: LatLon = [28.5585, 33.9595];
// Números 10:12: from the wilderness of Sinaí toward that of Parán, north and
// east (the route between is an illustration): out of the plain by the floor
// of the valley, today's Wadi esh-Sheikh, the only way with no climb. (In a
// straight line the column went over the mountains.)
/** When the picture goes from the tabernacle to those who are already on the way. */
const MARCH_CUT = 5;
const MARCH_WAY: LatLon[] = [[28.5664, 33.951], [28.5677, 33.9564], [28.5664, 33.9617], [28.5701, 33.9671], [28.5737, 33.9725], [28.5773, 33.9779], [28.5809, 33.9832], [28.5846, 33.9886], [28.5894, 33.9899], [28.5942, 33.994], [28.6039, 33.9926]];
// The ascension: the Olivos's far side, toward Betania (Lucas 24:50; Hechos 1:12),
// in a clearing between the olive trees.
const ASCENT: LatLon = [31.77204, 35.24874];
// The bush: the foot of the mountain, on the plain's side.
const BUSH: LatLon = [28.5677, 33.9564];

/** A way over the ground, in world units. */
class Way {
  xz: [number, number][];
  lengths = [0];
  constructor(lls: LatLon[], project: (lat: number, lon: number) => [number, number]) {
    this.xz = lls.map(([a, b]) => project(a, b));
    for (let i = 1; i < this.xz.length; i++) this.lengths.push(this.lengths[i - 1] + Math.hypot(this.xz[i][0] - this.xz[i - 1][0], this.xz[i][1] - this.xz[i - 1][1]));
  }
  get length() {
    return this.lengths[this.lengths.length - 1];
  }
  at(d: number) {
    const L = this.lengths;
    d = Math.max(0, Math.min(this.length, d));
    let i = 1;
    while (i < L.length - 1 && L[i] < d) i++;
    const [ax, az] = this.xz[i - 1];
    const [bx, bz] = this.xz[i];
    const f = (d - L[i - 1]) / (L[i] - L[i - 1] || 1);
    return { x: ax + (bx - ax) * f, z: az + (bz - az) * f, yaw: Math.atan2(bx - ax, bz - az) };
  }
}

/** A soft round puff of cloud (overlapping blobs, clear at the edges), for sprites. */
function softPuff() {
  const S = 128;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = S;
  const c = canvas.getContext("2d")!;
  for (let i = 0; i < 16; i++) {
    const x = S / 2 + (hash(i, 11) - 0.5) * S * 0.38;
    const y = S / 2 + (hash(i, 12) - 0.5) * S * 0.3;
    const r = S * (0.14 + hash(i, 13) * 0.16);
    const grad = c.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, "rgba(255,255,255,0.5)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    c.fillStyle = grad;
    c.fillRect(0, 0, S, S);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function createTales(g: TaleContext) {
  const stand = (x: number, z: number) => g.standAt?.(x, z) ?? g.groundAt(x, z);
  const at = (p: LatLon) => g.project(p[0], p[1]);
  const group = new THREE.Group();
  group.visible = false;
  g.scene.add(group);

  // The lake's level, LAKE_RAISE under the surface as drawn. Taken from the
  // water itself: read off the ground (1 m below it, −213 against −212 m) at
  // one point, it was 1.6 m too low once that point's data had a hollow, and
  // the boats sat that deep in a bowl cut into the lake to keep them dry.
  const lakeY = () => {
    if (Number.isFinite(drawnSea.galilea)) return drawnSea.galilea - LAKE_RAISE;
    const [x, z] = at(LAKE_DEEP);
    return g.groundAt(x, z) * (212 / 213);
  };

  /** The second and the size last drawn. */
  let shown: { t: number; unit: number } | null = null;
  /** The open sea's height at a point, as drawn. */
  const seaAt = (x: number, z: number) => (drawnSea.heightAt?.(x, z) ?? 0) * METER;

  // --- Props built here (stock materials: drawn on both renderers) ---------------
  const stoneMaterial = new THREE.MeshLambertMaterial({ color: "#a39578" });
  const woodMaterial = new THREE.MeshLambertMaterial({ color: "#6b4a2c" });
  // The oars: weathered, as the boat's own planks are.
  const oarMaterial = new THREE.MeshLambertMaterial({ color: "#8c8071" });
  // An unhewn field stone, 1 m from its middle to its sides.
  const stoneGeometry = (() => {
    const round = new THREE.IcosahedronGeometry(1, 3);
    round.deleteAttribute("uv");
    round.deleteAttribute("normal");
    const g = mergeVertices(round, 1e-3);
    const p = g.getAttribute("position");
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      // Squarer than a ball, its faces uneven.
      const square = 1 / Math.max(Math.abs(v.x), Math.abs(v.y), Math.abs(v.z));
      v.multiplyScalar(mix(1, square, 0.45) * (0.9 + 0.07 * Math.sin(v.x * 3.1 + v.y * 2.3 + 0.7) + 0.05 * Math.sin(v.z * 4.7 - v.y * 3.9)));
      p.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
    return g;
  })();
  /** Stands a stone on its own ground with its top at `top`: on a slope, all at one height, the lower ones hung in the air. */
  const setStone = (s: THREE.Mesh, x: number, z: number, top: number, wide: number, turn: number, unit: number) => {
    const foot = Math.min(stand(x, z), top - 0.5 * unit) - 0.15 * unit;
    s.position.set(x, (top + foot) / 2, z);
    s.scale.set(wide * unit, (top - foot) / 2, wide * 0.85 * unit);
    s.rotation.set(0, turn, 0);
  };
  let seated = false;
  // Jehová's altar: 12 stones (1 Reyes 18:31), the wood and the young bull in pieces on top (18:33), a trench round it.
  const altarStones = Array.from({ length: 12 }, () => new THREE.Mesh(stoneGeometry, stoneMaterial));
  // (White, so that each keeps its own logs' colours; darkened as it burns.)
  const altarLogs = new THREE.MeshLambertMaterial({ vertexColors: true });
  const baalLogs = new THREE.MeshLambertMaterial({ vertexColors: true });
  const altarWood = new THREE.Mesh(logPile(true), altarLogs);
  // Baal's altar: a plain heap of stones with wood, no image or symbol (stories.md).
  const baalStones = Array.from({ length: 9 }, () => new THREE.Mesh(stoneGeometry, stoneMaterial));
  const baalWood = new THREE.Mesh(altarWood.geometry, baalLogs);
  // The fire from above, and the trench it licks dry.
  const altarFire = createAltarFire(g.camera);
  // Cargo thrown from the ship (Jonás 1:5).
  const cargo = Array.from({ length: 6 }, () => new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), woodMaterial));
  // The small cloud from the sea (1 Reyes 18:44).
  const handCloud = createHandCloud(g.camera);
  const smoking = createMountainSmoke(g.camera);
  // The cloud that hid Jesús (Hechos 1:9): soft puffs facing the camera.
  const puffMaterial = new THREE.SpriteMaterial({ map: softPuff(), color: "#f4f1ea", transparent: true, depthWrite: false, fog: true });
  const puffs = Array.from({ length: 14 }, (_, i) => ({ sprite: new THREE.Sprite(puffMaterial), dx: (hash(i, 1) - 0.5) * 2, dy: hash(i, 2), dz: (hash(i, 3) - 0.5) * 1.4, s: 0.6 + hash(i, 4) * 0.6 }));
  // Each tribe's banner on the march: a pole and a plain cloth in two of the
  // tabernacle's dyes, as camp.ts draws them (the Bible doesn't say how they looked).
  const clothMaterials = new Map<string, THREE.MeshLambertMaterial>();
  const cloth = (c: string) => clothMaterials.get(c) ?? clothMaterials.set(c, new THREE.MeshLambertMaterial({ color: c, side: THREE.DoubleSide })).get(c)!;
  const boxGeometry = new THREE.BoxGeometry(1, 1, 1);
  const banners = MARCH_ORDER.flatMap((d) => d.tribes).map((t) => ({ pole: new THREE.Mesh(boxGeometry, woodMaterial), a: new THREE.Mesh(boxGeometry, cloth(t.flag[0])), b: new THREE.Mesh(boxGeometry, cloth(t.flag[1])) }));
  const bannerAt: { x: number; z: number; yaw: number }[] = banners.map(() => ({ x: 0, z: 0, yaw: 0 }));
  const bannerMeshes = banners.flatMap((b) => [b.pole, b.a, b.b]);
  // The great fish (Jonás 1:17): greatFish.ts.
  const greatFish = createGreatFish();
  // The oars of the boat on the night crossing, two a side: a round loom, a flat blade
  // at its end, the whole a metre long along z (from the hand to the tip), laid
  // from hand to water every frame (layOars). One draw for all.
  const oars = new THREE.InstancedMesh(oarGeometry(), oarMaterial, OARS.seats.length * 2);
  oars.frustumCulled = false;
  oars.count = 0;
  group.add(oars);
  // The stern of the boat he sleeps in, his pillow, and the water that comes in (Marcos 4:37, 38).
  const plankMaterial = new THREE.MeshLambertMaterial({ vertexColors: true });
  const bedding = [sternGeometry(), pillowGeometry().translate(0, 0.52 + STERN.up + 0.09, -2.44)];
  const stern = new THREE.Mesh(mergeGeometries(bedding)!, plankMaterial);
  for (const b of bedding) b.dispose();
  stern.castShadow = stern.receiveShadow = true;
  const bilgeMaterial = new THREE.MeshPhongMaterial({ vertexColors: true, specular: "#8fa7ad", shininess: 70, transparent: true, opacity: 0.9, side: THREE.DoubleSide, forceSinglePass: true });
  const bilge = new THREE.Mesh(bilgeGeometry(), bilgeMaterial);
  bilge.frustumCulled = false;
  group.add(stern, bilge);
  // The ropes round Pablo's ship (Hechos 27:17).
  const ropeMaterial = new THREE.MeshLambertMaterial({ color: "#a48e66" });
  // Round her hull, and in over the rail to those who haul them (voyage.ts), laid again as they move.
  const ropes = ROPES.map(() => {
    const [round, haul] = [cables(), hauls()].map((g) => new THREE.Mesh(g, ropeMaterial));
    for (const m of [round, haul]) m.frustumCulled = false;
    return { round, haul, slack: NaN, at: NaN };
  });
  const ropeMeshes = ropes.flatMap((r) => [r.round, r.haul]);
  group.add(...ropeMeshes);
  // The rope ladder down her side to the small boat at Mira, and the strip of
  // cloth at her masthead that tells where the wind is from.
  const ladder = new THREE.Mesh(ladderGeometry(), ropeMaterial);
  const pennantMaterial = new THREE.MeshLambertMaterial({ color: "#a5402c", side: THREE.DoubleSide });
  const pennant = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 28, 1), pennantMaterial);
  pennant.frustumCulled = false;
  group.add(greatFish.group, ladder, pennant, ...altarStones, altarWood, ...altarFire.meshes, ...baalStones, baalWood, ...cargo, ...puffs.map((p) => p.sprite), handCloud.mesh, ...smoking.meshes, ...bannerMeshes);
  const props = [stern, bilge, greatFish.group, ladder, pennant, ...ropeMeshes, ...altarStones, altarWood, ...altarFire.meshes, ...baalStones, baalWood, ...cargo, ...puffs.map((p) => p.sprite), handCloud.mesh, ...smoking.meshes, ...bannerMeshes];

  const ways = {
    run: new Way(RUN_WAY, g.project),
    calm: new Way(CALM_WAY, g.project),
    march: new Way(MARCH_WAY, g.project),
  };

  // --- Who is in each scene: fixed lists, written in place every frame ----------
  const inst = (model: string): ModelInstance => ({ model, position: new THREE.Vector3(), yaw: 0, scale: 1, dynamic: true });
  const many = (n: number, models: string[]) => Array.from({ length: n }, (_, i) => inst(models[i % models.length]));
  const TOWNS = ["israelite-man", "israelite-woman", "israelite-man", "israelite-elder", "israelite-child", "israelite-woman", "israelite-shepherd"];
  const CREW = ["israelite-fisherman", "israelite-man", "israelite-fisherman"];
  const order = MARCH_ORDER;
  // A second set per scene for the shots to sample other moments without moving what is drawn.
  const lists = new Map<string, ModelInstance[]>();
  // Where each town on a shore stands, once found (voyage.ts onShore).
  const shores = new Map<VoyageScene, ReturnType<typeof onShore>>();
  // How many of each kind, at the start of each list.
  const SAILORS = 7;
  const N = { baal: 40, crowd: 140, boatsCalm: 3, disciples: 11, sinaiPeople: 180, perTribe: 40, apostles: 11 };
  const listOf = (scene: TaleScene, scratch: boolean) => {
    const key = `${scene}${scratch ? "+" : ""}`;
    let list = lists.get(key);
    if (list) return list;
    if (isVoyage(scene)) {
      lists.set(key, (list = voyageCast(scene).map(inst)));
      return list;
    }
    switch (scene) {
      case "carmel":
        list = [inst("elias"), ...many(N.baal, ["israelite-man"]), ...many(N.crowd, TOWNS)];
        break;
      case "cloud":
        list = [inst("elias"), inst("israelite-fisherman")];
        break;
      case "run":
        list = [inst("elias"), inst("chariot-egypt")];
        break;
      case "jonahStorm":
        list = [inst("merchant-ship"), inst("jonas"), ...many(SAILORS, ["sailor"])];
        break;
      case "calm":
        list = [...many(N.boatsCalm, ["fishing-boat"]), inst("jesus"), inst("pedro"), inst("juan-apostol"), ...many(N.disciples - 2, CREW), ...many(8, CREW)];
        break;
      case "walkWater":
        list = [inst("fishing-boat"), inst("jesus"), inst("pedro"), ...many(OARS.seats.length * 2, ["israelite-fisherman"]), inst("juan-apostol"), ...many(N.disciples - 2 - OARS.seats.length * 2, CREW)];
        break;
      case "sinai":
        list = [inst("moises"), inst("aaron"), ...many(N.sinaiPeople, TOWNS)];
        break;
      case "bush":
        list = [inst("moises"), inst("shrub"), ...many(22, ["sheep", "sheep", "goat"])];
        break;
      case "ascension":
        list = [inst("jesus"), inst("pedro"), inst("juan-apostol"), ...many(N.apostles - 2, ["israelite-fisherman", "israelite-man", "israelite-man", "israelite-shepherd"])];
        break;
      case "march":
        list = [
          inst("priest-with-ark"),
          ...many(6, ["levite-priest"]),
          ...order.flatMap((d) => [...d.tribes.flatMap(() => many(N.perTribe, ["israelite-man", "israelite-woman", "israelite-man", "israelite-child", "donkey", "israelite-man", "sheep", "israelite-woman"])), ...(d.levites ? [...many(6, ["levite-priest"]), ...(d.levites === "carts" ? many(4, ["cart", "ox"]) : [])] : [])]),
        ];
        break;
    }
    lists.set(key, list!);
    return list!;
  };

  /** Puts a copy at x, z on the ground (or at y), facing yaw, bobbing while it walks. */
  const put = (o: ModelInstance, x: number, z: number, yaw: number, scale: number, y?: number) => {
    o.position.set(x, y ?? stand(x, z), z);
    o.yaw = yaw;
    o.scale = scale;
    o.visible = true;
  };

  // --- The march order (Números 10:14-28) laid out along the way -------------------
  /** How far up Jesús is `t` seconds in (metres): slowly at first, till the cloud has him. */
  const ascent = (t: number) => 34 * Math.pow(clamp01((t - 5) / 7), 1.7);
  /** How much of the cloud that hides him has gathered. */
  const gathered = (t: number) => smooth(7.5, 11, t);

  /**
   * The camp coming down in the order they leave (10:14-27): Judá's side to
   * the east, the tabernacle ("cuando se desmontó", 10:17) and the Levites,
   * Rubén's to the south, Efraín's to the west, Dan's to the north.
   */
  const struckAt = (t: number): Struck => {
    const k = (a: number, b: number) => clamp01((t - a) / (b - a));
    // The cloud goes up first, off the tabernacle, and then it is over them on the way (10:11, 34).
    const lead = ways.march.at((1150 + t * 1.6 - 14) * METER);
    const cloud: Cloud = t < MARCH_CUT ? { up: 42 * smooth(0.4, 4.4, t) } : { up: 30, at: [lead.x, lead.z] };
    return { sides: [k(-0.5, 4), k(4, 8.5), k(7, 11.5), k(9.5, 14)], levites: k(4, 8), tabernacle: t < MARCH_CUT ? 0 : 1, cloud };
  };

  /** Who rides a hull is drawn once it is (voyage.ts drawnModels). */
  const crewOf = (hull: ModelInstance, list: ModelInstance[], from: number, to: number) => {
    if (isDrawn(hull)) return;
    for (let i = from; i < to; i++) if (list[i].ride) list[i].visible = false;
  };
  /**
   * The open sea at a point near a hull, as drawn: over her gunwale most of a
   * crest is taken away round her (webgpu/water.ts). By the bare wave, Jonás
   * stood on the water beside the ship.
   */
  const seaBy = (h: HullCut, x: number, z: number) => {
    const [dx, dz] = [x - h.x, z - h.z];
    const ahead = dx * Math.sin(h.yaw) + dz * Math.cos(h.yaw);
    const aside = dx * Math.cos(h.yaw) - dz * Math.sin(h.yaw);
    const near = 1 - smooth(2, 7, (ahead / h.halfLength) ** 2 + (aside / h.halfWidth) ** 2);
    const y = seaAt(x, z);
    return y - Math.max(0, y - h.gunwale - ahead * h.bow - aside * h.side) * near * 0.75;
  };

  // --- Where everyone is at t ----------------------------------------------------
  const place = (scene: TaleScene, t: number, unit: number, scratch = false) => {
    const list = listOf(scene, scratch);
    const scale = unit / METER;
    let n = 0;
    // Where the drawn waves give way (water.ts waterCuts): the hulls, and the
    // feet of who stands on the water. Only for what is drawn, not a sample.
    const hulls: HullCut[] = [];
    const feet: FootCut[] = [];
    if (scene === "carmel") {
      const [ax, az] = at(ALTAR);
      // Elías by Jehová's altar, facing it from the west.
      put(list[n++], ax - 5 * unit, az + 1 * unit, Math.PI / 2, scale);
      // Baal's prophets round their heap, 30 m west, from morning; still once Elías starts (18:29).
      const bx = ax - 32 * unit;
      const still = smooth(6, 7.5, t);
      for (let i = 0; i < N.baal; i++) {
        const ring = 6 + (i % 3) * 2.2;
        const dir = i % 2 ? 1 : -1;
        const a = (i / N.baal) * Math.PI * 2 + dir * (1 - still) * t * 0.35 + still * dir * 6 * 0.35;
        const x = bx + Math.cos(a) * ring * unit;
        const z = az + Math.sin(a) * ring * unit;
        put(list[n++], x, z, mix(a + (dir * Math.PI) / 2, Math.atan2(ax - x, az - z), still), scale);
      }
      // The people in a wide half ring on the slope to the east and south.
      for (let i = 0; i < N.crowd; i++) {
        const a = -0.4 + (i / N.crowd) * 2.6 + (hash(i, 7) - 0.5) * 0.05;
        const r = (24 + (i % 5) * 2.4 + hash(i, 9) * 1.5) * unit;
        const x = ax - 14 * unit + Math.cos(a) * r;
        const z = az + Math.sin(a) * r;
        const o = list[n++];
        put(o, x, z, Math.atan2(ax - 14 * unit - x, az - z) + (hash(i, 5) - 0.5) * 0.4, scale);
        // "Al ver aquello, todo el pueblo ... cayó rostro a tierra" (18:39): each
        // as the fire takes hold, onto their knees and down on their faces
        // (prostrate.ts, on the story's clock).
        o.clip = { name: PROSTRATE, start: 12.2 + hash(i, 13) * 1.3 };
      }
    } else if (scene === "cloud") {
      const [sx, sz] = at(SUMMIT);
      // Elías on the summit, facing the sea (west).
      // While his servant goes and looks he is down on the ground, his face
      // between his knees (18:42; codeClips.ts); up again to send word to Acab (18:44).
      const el = list[n++];
      put(el, sx, sz, -Math.PI / 2, scale);
      el.clip = t < CLOUD_SEEN && has(el, FACE_TO_KNEES) ? { name: FACE_TO_KNEES, start: 0 } : undefined;
      // His servant goes up to look at the sea, seven times (18:43): shown
      // once on his way there and once looking; the note counts the times.
      const helper = list[n++];
      const anim = MODELS[helper.model]?.anim;
      const gone = LOOKOUT * smooth(0, 1, clamp01((t - 0.3) / 5.4));
      put(helper, sx - (2.2 + gone) * unit, sz - (3.4 + 0.03 * gone) * unit, -Math.PI / 2 + 0.03 * (1 - gone / LOOKOUT), scale);
      if (anim?.clips.walk && gone > 0.05 && gone < LOOKOUT - 0.05) helper.clip = steppedClip(anim, "walk", gone, t, t);
      else if (t > 9 && t < 13 && has(helper, "point")) helper.clip = { name: "point", start: 9 };
      else if (gone > 1 && has(helper, "look")) helper.clip = { name: "look", start: 0 };
    } else if (scene === "run") {
      // Elías runs ahead of the chariot all the way to Jezreel (18:46). As
      // fast as a man runs; at each cut of the camera (journeys.json) they are
      // farther along the way.
      const [, place, ahead] = RUN_PLACES.findLast(([from]) => t >= from)!;
      const lead = ways.run.length * place + t * RUN_SPEED * METER;
      const el = list[n++];
      const e = ways.run.at(lead);
      put(el, e.x, e.z, e.yaw, scale);
      const anim = MODELS[el.model]?.anim;
      if (anim?.clips[RUN]) el.clip = steppedClip(anim, RUN, t * RUN_SPEED, t, t);
      const c = ways.run.at(lead - ahead * unit);
      put(list[n++], c.x, c.z, c.yaw, scale);
    } else if (scene === "jonahStorm") {
      const [x, z] = at(SHIP);
      const k = storm(scene, t);
      // Heading west into the wind, lying on the storm's waves as they are
      // drawn (water.ts layOnWaves), her hull down in them to her draft.
      const yaw = -Math.PI / 2 + Math.sin(t * 0.9) * 0.12 * k;
      const ride = scratch ? STILL : layOnWaves(x, z, yaw, 13.5 * scale, 3.4 * scale);
      const line = ride.y * METER;
      const ship = list[n++];
      put(ship, x, z, yaw, scale, line - SHIP_DRAFT * unit);
      ship.tilt = leanOf(ride);
      // Her sail gathered up in the storm: set, it also hid what is done on deck.
      ship.sail = 1;
      // No waves inside it, and round it none over its rail.
      hulls.push({ x, z, yaw, halfLength: 13.5 * unit, halfWidth: 3.4 * unit, top: line - 0.3 * unit, gunwale: line + 1 * unit, bow: ride.bow, side: ride.side });
      // Jonás over the side (1:15): a fall from the deck into the sea, then gone.
      const fall = clamp01((t - 11.1) / 1.1);
      // He stands among them on the deck; two take him up in their arms, laid
      // across them, bring him to the rail, lift him over it (1.3 m) and let go.
      const rail = smooth(9.2, 10.7, t);
      const held = smooth(8.9, 9.7, t);
      const sinks = smooth(FISH + 0.3, FISH + 0.65, t);
      const side = (mix(0.6, RAIL + 0.35, rail) + OVERBOARD * fall) * unit;
      const jo = list[n++];
      // Thrown, not walking: the ship and the fall move him.
      jo.ride = true;
      const onDeck = (along: number, across: number) => line + (DECK + ride.bow * along + ride.side * across) * unit;
      // (Lying, his feet are at his place and his head 1.7 m behind it: he lies along her side, his middle between the two.)
      const lying = held * (1 - smooth(0.35, 1, fall));
      const sea = scratch ? 0 : seaBy(hulls[0], x + 0.87 * lying * unit, z + side);
      // In the water to his chest beside her, the men at the rail over him, until the fish comes.
      const inWater = sea + (-0.95 + 0.07 * Math.sin(t * 2.3) - 1.6 * sinks) * unit;
      put(jo, x + 0.87 * lying * unit, z + side, mix(0.9, Math.PI / 2, held) + Math.PI / 2 * smooth(0.5, 1, fall), scale, mix(onDeck(0, RAIL * rail) + (1.12 * held + 0.3 * rail) * unit, inWater, fall * fall) + 1.5 * fall * (1 - fall) * unit);
      jo.tilt = lying > 0.001 ? [-1.45 * lying, 0] : undefined;
      jo.clip = undefined;
      // (Till its mouth has closed on him.)
      jo.visible = t < FISH + 0.5;
      jo.untagged = t > FISH - 1;
      // The sailors: two hold him and throw him, the rest cling on and look
      // (1:12-15). How many, and who throws, is not told.
      const places: [number, number][] = [[-0.42, 0.1], [0.42, 0.1], [-3.4, 0.9], [3.3, 1.1], [-5.6, -0.8], [5.4, -0.5], [2.2, -1.5]];
      places.forEach(([along, across], i) => {
        const man = list[n++];
        man.ride = true;
        const beside = i < 2 ? mix(0.15, RAIL - 0.2, rail) : across;
        const calmed = smooth(13, 14, t);
        put(man, x + along * unit, z + beside * unit, i < 2 ? 0 : Math.atan2(-along, 4) + (hash(i, 31) - 0.5) * 0.5, scale, onDeck(-along, beside));
        // (With him in their arms, and till he is in the water.)
        const pulls = i < 2 && t > 8.9 && t < 11.9;
        // «Los hombres sintieron un gran temor a Jehová» (1:16): they kneel once it is calm.
        man.clip = pulls && has(man, "carry") ? { name: "carry", start: 9 } : calmed > 0.5 && t > FISH + 1 && i !== 3 && has(man, "kneel") ? { name: "kneel", start: 0 } : undefined;
      });
      crewOf(ship, list, 1, n);
    } else if (isVoyage(scene)) {
      const leg = LEGS[scene];
      const [x0, z0] = at(leg.at);
      const k = leg.storm ?? 0;
      const yaw = yawOf(leg.heading) + Math.sin(t * 0.5) * 0.05 * (leg.speed ? 0.5 + k : 0);
      const course = yawOf(leg.heading);
      const x = x0 + Math.sin(course) * leg.speed * t * unit;
      const z = z0 + Math.cos(course) * leg.speed * t * unit;
      /** A ship on the waves as drawn, `size` times this one: her waterline and lean. */
      const afloat = (o: ModelInstance, sx: number, sz: number, syaw: number, size: number) => {
        const ride = scratch ? STILL : layOnWaves(sx, sz, syaw, 13.5 * scale * size, 3.4 * scale * size);
        const line = ride.y * METER;
        put(o, sx, sz, syaw, scale * size, line - SHIP_DRAFT * size * unit);
        o.tilt = leanOf(ride);
        o.sail = typeof leg.furled === "number" ? leg.furled : mix(leg.furled[2], leg.furled[3], smooth(leg.furled[0], leg.furled[1], t));
        // Seen from over her deck, the sea is kept out as far as her planks: a
        // crest came through the deck by the step to the bow.
        const over = scene === "cauda" && t >= 8.4 && t < 12;
        hulls.push({ x: sx, z: sz, yaw: syaw, halfLength: (over ? 15.5 : 13.5) * unit * size, halfWidth: (over ? 3.75 : 3.4) * unit * size, top: line - 0.3 * size * unit, gunwale: line + DECK * size * unit, bow: ride.bow, side: ride.side });
        return { line, ride };
      };
      const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
      const near = (along: number, across: number): [number, number] => [x + (s * along + c * across) * unit, z + (c * along - s * across) * unit];
      const ship = list[n++];
      if (!scratch && leg.speed) underWay.set(ship, leg.speed);
      const { line, ride } = afloat(ship, x, z, yaw, 1);
      n = man(list, n, ABOARD[scene], (o, along, across, face) => {
        const [px, pz] = near(along, across);
        put(o, px, pz, face, scale, line + (deckAt(along) - SHIP_DRAFT + ride.bow * along + ride.side * across) * unit);
      }, has, yaw);
      crewOf(ship, list, 1, n);
      const way = BOAT_WAY[scene];
      if (way) {
        // The small boat: across from where it set out, round to lie along the ship's side.
        const go = clamp01((t - way.t[0]) / (way.t[1] - way.t[0]));
        const ease = 1 - (1 - go) ** 1.5;
        const [a, b] = [way.from, way.to];
        const m: [number, number] = [mix(a[0], b[0], 0.35), b[1] + 1];
        const on = (q: number) => near((1 - q) ** 2 * a[0] + 2 * q * (1 - q) * m[0] + q * q * b[0], (1 - q) ** 2 * a[1] + 2 * q * (1 - q) * m[1] + q * q * b[1]);
        const [bx, bz] = on(ease);
        const [ax, az] = on(Math.max(0, ease - 0.02));
        const [ex, ez] = on(Math.min(1, ease + 0.02));
        const byaw = Math.atan2(ex - ax, ez - az);
        const boat = list[n++];
        const r = scratch ? STILL : layOnWaves(bx, bz, byaw, 3.8 * scale, 1.35 * scale);
        const keel = r.y * METER - BOAT_DRAFT * unit;
        put(boat, bx, bz, byaw, scale, keel);
        boat.tilt = leanOf(r);
        // Under sail, then on by her way. (Rowed, her oars moved with nobody at them.)
        boat.sail = 1 - smooth(way.down[0], way.down[1], t);
        if (!scratch) underWay.set(boat, go < 1 ? 2 : 0);
        hulls.push({ x: bx, z: bz, yaw: byaw, halfLength: 3.8 * unit, halfWidth: 1.35 * unit, top: keel + 0.1 * unit, gunwale: keel + 1.1 * unit, bow: r.bow, side: r.side });
        const [bs, bc] = [Math.sin(byaw), Math.cos(byaw)];
        const first = n;
        n = man(list, n, IN_BOAT[scene]!, (o, along, across, face) => put(o, bx + (bs * along + bc * across) * unit, bz + (bc * along - bs * across) * unit, face, scale, keel + (0.52 + r.bow * along + r.side * across) * unit), has, byaw);
        // At Mira they go up her side one after another, by the ladder, and
        // stand on her deck looking down at the boat.
        if (scene === "mira")
          IN_BOAT.mira!.forEach(({ model }, i) => {
            const climb = CLIMB[model];
            if (!climb || t <= climb[0]) return;
            const o = list[first + i];
            const k = clamp01((t - climb[0]) / (climb[1] - climb[0]));
            const over = smooth(0.82, 1, k);
            const [along, across] = [mix(LADDER.along, climb[2], over), mix(LADDER.across + 0.28, climb[3], over)];
            const [lx, lz] = near(along, across);
            const step = smooth(0, 0.16, k);
            const deck = line + (WAIST - SHIP_DRAFT + ride.bow * along + ride.side * across) * unit;
            const up = k < 0.82 ? mix(o.position.y, deck + 0.75 * unit, smooth(0.08, 0.82, k)) : deck + 0.75 * (1 - over) * unit;
            put(o, mix(o.position.x, lx, step), mix(o.position.z, lz, step), yaw - Math.PI / 2 + Math.PI * smooth(0.9, 1, k), scale, up);
            o.clip = k < 0.9 && has(o, "pull") ? { name: "pull", start: climb[0] } : undefined;
          });
        crewOf(boat, list, first, n);
      }
      // The town on the shore, where there is one.
      const town = ON_SHORE[scene];
      if (town)
        for (const h of (shores.get(scene) ?? shores.set(scene, onShore(town, x0, z0, unit, stand)).get(scene)!)) {
          const o = list[n++];
          if (scratch) continue;
          if (h) put(o, h.x, h.z, h.yaw, scale * h.size);
          else o.visible = false;
        }
      if (scene === "mira") {
        const [cx, cz] = near(COASTER.along, COASTER.across);
        const cyaw = yaw + COASTER.turn;
        const coaster = list[n++];
        const c2 = afloat(coaster, cx, cz, cyaw, COASTER.size);
        const crew = n;
        const [cs, cc] = [Math.sin(cyaw) * unit, Math.cos(cyaw) * unit];
        n = man(list, n, COASTER.crew, (o, along, across, face) => put(o, cx + cs * along + cc * across, cz + cc * along - cs * across, face, scale, c2.line + ((deckAt(along) - SHIP_DRAFT) * COASTER.size + c2.ride.bow * along + c2.ride.side * across) * unit), has, cyaw);
        crewOf(coaster, list, crew, n);
      }
    } else if (scene === "calm" || scene === "walkWater") {
      const y = lakeY();
      const k = storm(scene, t);
      // The lake is drawn LAKE_RAISE over its level (water.ts).
      const level = y + LAKE_RAISE;
      const boatAt = (i: number) => {
        if (scene === "walkWater") {
          // Rowing against the wind toward Capernaúm, little headway.
          const [bx, bz] = at(WALK_BOAT);
          const head = Math.atan2(-1, -1.2);
          const go = (t / TALE_LENGTH.walkWater) * 60 * unit;
          return { x: bx + Math.sin(head) * go, z: bz + Math.cos(head) * go, yaw: head + Math.sin(t * 0.8) * 0.1 * k };
        }
        // The others some way behind.
        const p = ways.calm.at((260 + sailed(t) - i * 70) * unit);
        return { x: p.x + Math.cos(p.yaw) * i * 30 * unit * (i % 2 ? 1 : -1), z: p.z - Math.sin(p.yaw) * i * 30 * unit * (i % 2 ? 1 : -1), yaw: p.yaw + Math.sin(t * 0.7 + i) * 0.15 * k };
      };
      const boats = scene === "calm" ? N.boatsCalm : 1;
      // Each lies on the waves as drawn (water.ts layOnWaves), rolling a
      // little more than they make it, as a light boat does.
      const rides: HullRide[] = [];
      for (let i = 0; i < boats; i++) {
        const b = boatAt(i);
        const r = scratch ? STILL : layOnWaves(b.x, b.z, b.yaw, 3.8 * scale, 1.35 * scale);
        const ride = { y: r.y, bow: r.bow + Math.sin(t * 2.1 + i) * 0.03 * k, side: r.side + Math.sin(t * 1.7 + i * 2) * 0.04 * k };
        rides.push(ride);
        // The one he is in lies deeper as it fills (Marcos 4:37).
        const keel = level + ride.y * METER - (BOAT_DRAFT + (scene === "calm" && i === 0 ? 0.2 * swamped(t) : 0)) * unit;
        const boat = list[n++];
        put(boat, b.x, b.z, b.yaw, scale, keel);
        boat.tilt = leanOf(ride);
        // "Navegaban" (Lucas 8:23): under sail until the squall comes down,
        // then taken in. Rowed all along against the wind of the other night
        // (Marcos 6:48).
        boat.sail = scene === "calm" ? 1 - smooth(C.squall + 0.6 + i * 0.4, C.squall + 2.6 + i * 0.4, t) : 0;
        if (!scratch) {
          // Already under way as the step opens.
          if (scene === "calm") underWay.set(boat, 4);
          // (The blades and the rings they leave go by the wake's clock.)
          else if (!rowing.has(boat)) rowing.set(boat, { seconds: STROKE, stroke: 0, at: 0 });
        }
        // The fishing boat is ~8 m long and ~2.6 m across its hull; its floor ~0.3 m over the keel.
        // (Cut deeper than that floor: down to its draft, the lake showed in its bilge.)
        hulls.push({ x: b.x, z: b.z, yaw: b.yaw, halfLength: 3.8 * unit, halfWidth: 1.35 * unit, top: keel + 0.1 * unit, gunwale: keel + 1.1 * unit, bow: ride.bow, side: ride.side });
      }
      /** The height of boat i's floor, `along` and `across` metres from its middle. */
      const floorOf = (i: number, along: number, across: number) => list[i].position.y + (0.52 + rides[i].bow * along + rides[i].side * across) * unit;
      // Who is in the main boat: places along it (metres from the middle).
      const b = boatAt(0);
      const fwd = { x: Math.sin(b.yaw), z: Math.cos(b.yaw) };
      const side = { x: Math.cos(b.yaw), z: -Math.sin(b.yaw) };
      const inBoat = (along: number, across: number, o: ModelInstance, yaw = b.yaw) => {
        // Aboard, the boat moves them: no walking in the boat.
        o.ride = true;
        put(o, b.x + (fwd.x * along + side.x * across) * unit, b.z + (fwd.z * along + side.z * across) * unit, yaw, scale, floorOf(0, along, across));
      };
      /** The lake's surface at a point, as drawn. */
      const waterAt = (x: number, z: number) => level + (scratch ? 0 : (drawnSea.heightAt?.(x, z) ?? 0)) * METER;
      if (scene === "calm") {
        // Jesús asleep on the planks of the stern, his head on the pillow
        // (Marcos 4:38), his feet to the others; then on his feet there,
        // turned to the sea as he speaks to it. He is lying in one shot and
        // standing in the next (journeys.json): nobody has a clip for getting up.
        const js = list[n++];
        const asleep = t < C.stands;
        inBoat(asleep ? -0.92 : -1.75, 0, js, b.yaw + (asleep ? 0 : mix(2.3, 1.75, smooth(C.stands, C.speaks, t))));
        js.position.y += (STERN.up + (asleep ? 0.13 : 0)) * unit;
        js.tilt = asleep ? [-1.5 - Math.atan(rides[0].bow), 0] : undefined;
        js.clip = !asleep && t < C.still + 1.4 && has(js, "point") ? { name: "point", start: C.speaks - 0.5, once: true } : undefined;
        // Pedro and Juan come up on each side of him and bend over him; who woke him is not told.
        for (let i = 0; i < N.disciples; i++) {
          const o = list[n++];
          const [along, across] = CALM_PLACES[i];
          // Toward the sail and the lake till the squall; then to him, one after another.
          const turned = smooth(C.wake - 1.6 + hash(i, 5) * 1.2, C.wake - 0.6 + hash(i, 5) * 1.2, t);
          const calling = t > C.wake - 1 && t < C.still + 0.6;
          if (i < 2 && t >= C.there) {
            const s = i ? -1 : 1;
            // Back a step as he stands.
            const back = asleep ? 0 : 1;
            inBoat(mix(-1.95 + i * 0.35, -1.0, back), s * mix(0.62, 0.72, back), o, b.yaw - s * (Math.PI / 2 + 0.15 * back));
            o.position.y += STERN.up * unit;
            // Juan bent over him, shaking him.
            const bent = 0.8 * smooth(C.wake - 0.9, C.wake + 0.1, t) + 0.09 * Math.sin(t * 7);
            o.clip = back < 0.5 ? { name: i ? "bow" : "plant", start: i ? t - Math.max(0, bent) : 0, once: i === 1 } : undefined;
            if (o.clip && !has(o, o.clip.name)) o.clip = undefined;
            continue;
          }
          const ahead = b.yaw + (hash(i, 3) - 0.5) * 1.2;
          const toHim = b.yaw + Math.atan2(-across, -1.7 - along);
          let turn = toHim - ahead;
          turn -= Math.PI * 2 * Math.round(turn / (Math.PI * 2));
          inBoat(along, across, o, ahead + turn * turned);
          // One bails; the others call out and point, as far as their models can.
          const clip = i === 2 && t > C.squall + 1.6 && t < C.still ? "dig" : !calling ? undefined : i % 3 === 1 ? "point" : i % 3 === 0 ? "talk" : "pray";
          o.clip = clip && has(o, clip) ? { name: clip, start: 0 } : undefined;
        }
        // The other boats' men (4:36).
        for (let i = 0; i < 8; i++) {
          const ob = boatAt(1 + (i % 2));
          const f = { x: Math.sin(ob.yaw), z: Math.cos(ob.yaw) };
          const man = list[n++];
          man.ride = true;
          const along = 1.8 - Math.floor(i / 2) * 1.2;
          put(man, ob.x + f.x * along * unit, ob.z + f.z * along * unit, ob.yaw, scale, floorOf(1 + (i % 2), along, 0));
        }
      } else {
        // Jesús comes over the water from the east (Mateo 14:25), then Pedro to him (14:29-31).
        const towardBoat = smooth(0, 9.5, t);
        const meet = { x: b.x + side.x * 16 * unit, z: b.z + side.z * 16 * unit };
        const startJ = { x: b.x + side.x * 160 * unit, z: b.z + side.z * 160 * unit };
        const pedroOut = smooth(10, 13.2, t);
        const sink = smooth(12.6, 13.8, t) * (1 - smooth(14.4, 15.2, t));
        const back = smooth(15.4, 17.6, t);
        // Jesús: toward the boat, meets Pedro, both back to the boat.
        let jxz = { x: mix(startJ.x, meet.x + side.x * 6 * unit, towardBoat), z: mix(startJ.z, meet.z + side.z * 6 * unit, towardBoat) };
        jxz = { x: mix(jxz.x, meet.x + side.x * 1 * unit, smooth(13.4, 14.4, t)), z: mix(jxz.z, meet.z + side.z * 1 * unit, smooth(13.4, 14.4, t)) };
        jxz = { x: mix(jxz.x, b.x + side.x * 2 * unit, back), z: mix(jxz.z, b.z + side.z * 2 * unit, back) };
        // On the waves as drawn, the surface held at his feet (waterCuts).
        const walkOn = waterAt(jxz.x, jxz.z);
        const ji = list[n++];
        // Back in the boat, they sit with the rest at the stern.
        if (back >= 0.98) {
          inBoat(-2.7, 0.35, ji);
          ji.position.y += ENDS.up * unit;
        } else {
          // On the sea his steps are his own (a seek back out of the boat too).
          ji.ride = false;
          put(ji, jxz.x, jxz.z, Math.atan2(b.x - jxz.x, b.z - jxz.z) + (t > 13.4 && t < 15.4 ? Math.PI : 0), scale, walkOn + 0.02 * unit);
          feet.push({ x: jxz.x, z: jxz.z, r: 3.2 * unit, y: walkOn });
        }
        // Pedro: from the boat's side out toward Jesús, sinks to the chest, caught, back.
        const pxz = { x: mix(mix(b.x + side.x * 1.2 * unit, meet.x, pedroOut), b.x + side.x * 2.6 * unit, back), z: mix(mix(b.z + side.z * 1.2 * unit, meet.z, pedroOut), b.z + side.z * 2.6 * unit, back) };
        const pi = list[n++];
        if (t < 10) inBoat(0.4, 0.8, pi, b.yaw + Math.PI / 2);
        else if (back >= 0.98) {
          inBoat(-2.7, -0.35, pi);
          pi.position.y += ENDS.up * unit;
        } else {
          // Sinking, the water held where his feet were: up to his chest.
          pi.ride = false;
          const walkOn = waterAt(pxz.x, pxz.z);
          put(pi, pxz.x, pxz.z, b.yaw + (back > 0.02 ? -Math.PI / 2 : Math.PI / 2), scale, walkOn + 0.02 * unit - sink * 1.1 * unit);
          feet.push({ x: pxz.x, z: pxz.z, r: 3.2 * unit, y: walkOn });
        }
        // The wind stopped, "los que estaban en la barca" bow to him (Mateo
        // 14:33; study note: or kneel): turned to the stern where he sits.
        const homage = smooth(18.2, 18.9, t);
        // Four at the oars, their backs to the bow (Marcos 6:48), each on the
        // thwart by his; they see Jesús come, over the side, last.
        const stroke = strokeOf(list[0], t);
        for (const seat of OARS.seats)
          for (const hand of [1, -1]) {
            const o = list[n++];
            inBoat(seat + ROWER.behind, 0.5 * hand, o, b.yaw + Math.PI);
            o.position.y += ROWER.up * unit;
            o.clip = has(o, ROW) ? { name: ROW, start: t - stroke, once: true } : undefined;
          }
        for (const [i, [along, across]] of WALK_PLACES.entries()) {
          const o = list[n++];
          const watching = i < 4 ? Math.PI / 2 : (hash(i, 3) - 0.5) * 1.2;
          inBoat(along, across, o, b.yaw + mix(watching, Math.PI + (i % 2 ? -0.15 : 0.15), homage));
          if (Math.abs(along) > ENDS.from) o.position.y += ENDS.up * unit;
          const from = 18.7 + hash(i, 15) * 0.4;
          o.clip = t >= from && has(o, "bow") ? { name: "bow", start: from, once: true } : undefined;
        }
      }
      crewOf(list[0], list, boats, n);
    } else if (scene === "sinai") {
      const [mx, mz] = at(SAFSAFA);
      const [fx, fz] = at(FOOT);
      const face = Math.atan2(mx - fx, mz - fz);
      // Moisés leads the people out of the camp to the foot of the mountain (19:17).
      const come = smooth(0, 6, t);
      const fromX = fx - Math.sin(face) * 120 * unit;
      const fromZ = fz - Math.cos(face) * 120 * unit;
      put(list[n++], mix(fromX, fx, come), mix(fromZ, fz, come), face, scale);
      put(list[n++], mix(fromX, fx, come) - Math.cos(face) * 3 * unit, mix(fromZ, fz, come) + Math.sin(face) * 3 * unit, face, scale);
      for (let i = 0; i < N.sinaiPeople; i++) {
        const row = Math.floor(i / 20);
        const col = (i % 20) - 9.5;
        const back = (10 + row * 3.2 + hash(i, 4) * 1.5) * unit;
        const across = (col * 2.4 + (hash(i, 6) - 0.5) * 1.4) * unit;
        const k = smooth(0 + row * 0.25, 6 + row * 0.3, t);
        const bx = mix(fromX, fx, k) - Math.sin(face) * back + Math.cos(face) * across;
        const bz = mix(fromZ, fz, k) - Math.cos(face) * back - Math.sin(face) * across;
        // The trembling: some step back as the sound grows (19:16).
        const shrink = smooth(9, 12, t) * hash(i, 8) * 4 * unit;
        put(list[n++], bx - Math.sin(face) * shrink, bz - Math.cos(face) * shrink, face + (hash(i, 2) - 0.5) * 0.5, scale);
      }
    } else if (scene === "bush") {
      const [bx, bz] = at(BUSH);
      // From his flock up to the bush; he stops short of it: "No te acerques más" (3:5).
      const come = smooth(0.5, 8, t);
      put(list[n++], bx - mix(17, 4.6, come) * unit, bz + mix(5, 1.2, come) * unit, Math.PI / 2 + 0.2, scale);
      // A man's height (3:2 only says a thorn bush).
      put(list[n++], bx, bz, 0.7, scale * 1.9);
      for (let i = 0; i < 22; i++) {
        const a = hash(i, 31) * Math.PI * 2;
        const r = 3 + 13 * Math.sqrt(hash(i, 32));
        put(list[n++], bx + (-30 + Math.cos(a) * r) * unit, bz + (10 + Math.sin(a) * r) * unit, hash(i, 33) * 6.28, scale);
      }
    } else if (scene === "ascension") {
      const [ax, az] = at(ASCENT);
      const ground = stand(ax, az);
      const up = ascent(t);
      const jesus = list[n++];
      // Lifted, not walking; the cloud takes him from their sight.
      jesus.ride = true;
      put(jesus, ax, az, 0, scale, ground + up * unit);
      jesus.visible = t < 11.4;
      // The apostles before him in a half ring, close; they look up after him
      // (leaning back a little from the feet: their models have no clip for it).
      for (let i = 0; i < N.apostles; i++) {
        const a = (0.12 + (0.76 * (i + 0.5)) / N.apostles) * Math.PI;
        const r = (3.6 + (i % 2) * 1.5 + hash(i, 21) * 0.7) * unit;
        const x = ax + Math.cos(a) * r;
        const z = az + Math.sin(a) * r;
        const o = list[n++];
        put(o, x, z, Math.atan2(ax - x, az - z) + (hash(i, 22) - 0.5) * 0.25, scale);
        const back = 0.13 * smooth(5.8 + hash(i, 23) * 1.2, 8 + hash(i, 23), t);
        o.tilt = back > 0.001 ? [-back, 0] : undefined;
      }
    } else {
      // The march: the Ark ahead (10:33), then Judá's division, the
      // tabernacle's carriers (Guersón and Merarí), Rubén's, the Cohatitas with
      // the holy things, Efraín's, and Dan's as the rear guard (10:14-28).
      // At the pace of people with their flocks, already on the way.
      const lead = (1150 + t * 1.6) * unit;
      const posAt = (d: number, across: number) => {
        const p = ways.march.at(d);
        // Turned smoothly where the way bends.
        const a = ways.march.at(d - 60 * unit);
        const b = ways.march.at(d + 60 * unit);
        const yaw = Math.atan2(b.x - a.x, b.z - a.z);
        return { x: (a.x + 2 * p.x + b.x) / 4 + Math.cos(yaw) * across, z: (a.z + 2 * p.z + b.z) / 4 - Math.sin(yaw) * across, yaw };
      };
      let d = lead;
      const ark = posAt(d, 0);
      put(list[n++], ark.x, ark.z, ark.yaw, scale);
      for (let i = 0; i < 6; i++) {
        const p = posAt(d - (2 + Math.floor(i / 2) * 1.6) * unit, (i % 2 ? 1 : -1) * 1.4 * unit);
        put(list[n++], p.x, p.z, p.yaw, scale);
      }
      d -= 24 * unit;
      let banner = 0;
      for (const div of order) {
        for (let ti = 0; ti < div.tribes.length; ti++) {
          // The tribe's banner at its head.
          if (!scratch) {
            const p = posAt(d + 2 * unit, 0);
            bannerAt[banner] = p;
          }
          banner++;
          for (let i = 0; i < N.perTribe; i++) {
            const row = Math.floor(i / 5);
            const p = posAt(d - (3 + row * 2.6 + hash(i, ti) * 1.2) * unit, ((i % 5) - 2) * 1.9 * unit + (hash(i, ti + 7) - 0.5) * 0.9 * unit);
            put(list[n++], p.x, p.z, p.yaw + (hash(i, ti + 3) - 0.5) * 0.2, scale);
          }
          d -= (Math.ceil(N.perTribe / 5) * 2.6 + 9) * unit;
        }
        if (div.levites) {
          for (let i = 0; i < 6; i++) {
            const p = posAt(d - Math.floor(i / 2) * 2.4 * unit, (i % 2 ? 1 : -1) * 1.3 * unit);
            put(list[n++], p.x, p.z, p.yaw, scale);
          }
          d -= 9 * unit;
          if (div.levites === "carts")
            for (let i = 0; i < 4; i++) {
              // Two carts, each with its ox ahead (Números 7:6-8).
              const p = posAt(d - Math.floor(i / 2) * 8 * unit - (i % 2 ? 0 : 3.6) * unit, 0);
              put(list[n++], p.x, p.z, p.yaw, scale);
            }
          d -= 18 * unit;
        }
        d -= 30 * unit;
      }
    }
    if (!scratch) {
      waterCuts.hulls = hulls;
      waterCuts.feet = feet;
    }
    return list;
  };

  // --- The weather and the sky -----------------------------------------------------

  /** How stormy a scene is at t (0-1). */
  function storm(scene: TaleScene, t: number) {
    if (isVoyage(scene)) return LEGS[scene].storm ?? 0;
    switch (scene) {
      case "jonahStorm":
        // Jehová hurls a great wind (1:4); calm the moment Jonás is in the sea (1:15).
        return smooth(0, 4, t) * (1 - smooth(12, 13, t));
      case "calm":
        // The squall comes down on the lake; still at his word (Marcos 4:39).
        return smooth(C.squall - 0.6, C.squall + 2.8, t) * (1 - smooth(C.still - 0.3, C.still + 0.4, t));
      case "walkWater":
        // A strong wind against them all night; it stops as they get in (Mateo 14:24, 32).
        return 0.75 * (1 - smooth(17.6, 18.4, t));
      case "cloud":
        return smooth(12.5, 15.5, t);
      case "run":
        return 0.6;
      case "sinai":
        return smooth(0, 3, t);
      default:
        return 0;
    }
  }

  /** How full of water the boat he sleeps in is (0-1): the waves come in as the squall grows; bailed a little once it is calm. */
  function swamped(t: number) {
    return smooth(C.squall + 0.9, C.full, t) * (1 - 0.25 * smooth(C.still + 0.5, C.still + 4, t));
  }

  /** The wind on the lake, m/s: a fair one they sail with before the squall, next to none in the calm after it. */
  const lakeWind = (scene: TaleScene, t: number) => mix(scene === "calm" && t < C.wake ? 4.5 : 1, scene === "calm" ? 8 : 7, storm(scene, t));

  const weatherOf = (scene: TaleScene, t: number): TaleWeather => {
    const k = storm(scene, t);
    if (isVoyage(scene)) {
      const { wind, toward } = LEGS[scene];
      return { mode: "clear", cover: k ? 0.7 : scene === "cnido" ? 0.15 : -0.15, overcast: k, rain: 0.7 * k, storm: 0.85 * k, wind, windDir: windToward(toward) };
    }
    switch (scene) {
      case "carmel":
        // Three and a half years without rain: hazy, hot, dusty (stories.md §3).
        return { mode: "clear", cover: -0.4, overcast: 0, haze: 0.4, dust: 0.15, wind: 3 };
      case "cloud": {
        // From the sea (west), so the wind blows toward the east (x).
        const grey = smooth(10.5, 15, t);
        return { mode: "clear", cover: -0.3 + 1 * grey, overcast: grey, haze: 0.12 * (1 - grey), rain: smooth(14.2, 16, t), storm: 0.5 * k, wind: mix(3, 15, grey), windDir: 0 };
      }
      case "run":
        return { mode: "rain", cover: 0.7, overcast: 1, rain: 0.85, storm: 0.3, wind: 11, windDir: 0.3 };
      case "jonahStorm":
        return { mode: "clear", cover: -0.2 + 0.9 * k, overcast: k, rain: 0.8 * k, storm: 0.9 * k, wind: mix(5, 26, k), windDir: Math.PI * 0.1 };
      case "calm":
      case "walkWater":
        return { mode: "clear", cover: -0.2 + 0.7 * k, overcast: 0.7 * k, rain: scene === "calm" ? 0.6 * k : 0.1 * k, storm: scene === "calm" ? 0.5 * k : 0, wind: lakeWind(scene, t), windDir: scene === "calm" ? 0.4 : Math.PI * 0.1 };
      case "sinai": {
        // A thick cloud on the mountain, thunder and lightning (19:16): the
        // storm held over the mountain and the foot of it.
        const [mx, mz] = at(SAFSAFA);
        // Warm: the third month (Éxodo 19:1), no snow on the peaks.
        return { mode: "clear", cover: 0.4, overcast: 0.8 * k, rain: 0.1, storm: k, wind: 8, windDir: 0.6, temp: 24, snowLine: 5000, cell: { x: mx, z: mz, r: 2600 * METER, y: stand(mx, mz) } };
      }
      case "march":
        return { mode: "clear", cover: -0.1, wind: 4 };
      case "bush":
        return { mode: "clear", cover: -0.2, wind: 2 };
      case "ascension":
        return { mode: "clear", cover: -0.25, wind: 2, haze: 0.1 };
    }
  };

  /** The sky held at each scene's hour (the moon at the walk on the water). */
  const hourOf = (scene: TaleScene, t: number) => {
    if (isVoyage(scene)) return since(LEGS[scene].hours, t);
    switch (scene) {
      case "carmel":
        // The test from morning to the evening grain offering (18:26, 29, 36).
        return 15;
      case "cloud":
        // (After the evening offering, 18:36; early enough for the sun to stand over the picture, not in it.)
        return Math.round(mix(16, 17.5, t / TALE_LENGTH.cloud) * 4) / 4;
      case "run":
        return 17.75;
      case "jonahStorm":
        return 11;
      case "calm":
        // Evening had come (Marcos 4:35), with light enough left to see the calm.
        return 17.5;
      case "walkWater":
        // The fourth watch of the night (Mateo 14:25), near Passover: a bright moon.
        return 4.75;
      case "sinai":
        // The third day, when morning came (19:16).
        return 7.5;
      case "march":
        return 9;
      case "bush":
        // Low light, so the fire is seen (an illustration).
        return 17;
      case "ascension":
        // The Bible gives no hour; the sun behind the camera, off the sky they look at.
        return 9.5;
    }
  };
  let skySet = "";
  const setSky = (scene: TaleScene | null, t = 0) => {
    const hour = scene ? hourOf(scene, t) : null;
    const key = String(hour);
    if (key === skySet) return;
    skySet = key;
    setCelestialOverride(hour == null ? null : { hour });
  };
  // The moon near Passover on the people in the boat and on the waves: without
  // it the end of the walk on the water was all but black.
  const MOONLIT: [number, number, number] = [0.42, 0.52, 0.72];
  const fill: [number, number, number] = [0, 0, 0];
  let filled = false;
  const setFill = (k: number) => {
    for (let i = 0; i < 3; i++) fill[i] = MOONLIT[i] * k;
    if (k > 0 === filled) return;
    filled = k > 0;
    setStoryFill(filled ? () => fill : null);
  };
  // The night's darkness the map adds over the hour's own sky (story.ts setStoryNight).
  const nightOf = (scene: TaleScene) => (scene === "walkWater" ? 0.12 : scene === "calm" ? 0.2 : 0);

  // --- The props at t ---------------------------------------------------------------
  const oarBasis = new THREE.Matrix4();
  const oarSize = new THREE.Matrix4();
  const oarHand = new THREE.Vector3();
  const oarTip = new THREE.Vector3();
  const oarX = new THREE.Vector3();
  const oarY = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0);
  /** Where in the stroke the rowed boat's oars are at `t` (0-1): by the way it has gone (wakes.ts); once they rest, on to where they are held. */
  let restsFrom: { t: number; at: number } | null = null;
  const strokeOf = (boat: ModelInstance, t: number) => {
    const row = rowing.get(boat);
    const at = row?.stroke ? row.at : (t / STROKE) % 1;
    if (t < REST.from) {
      restsFrom = null;
      return at;
    }
    // Finishes the stroke it is in, no faster than it was going.
    restsFrom ??= { t: Math.min(t, REST.from), at };
    const left = (REST.at - restsFrom.at + 1) % 1;
    return (restsFrom.at + Math.min(left, (t - restsFrom.t) / STROKE)) % 1;
  };
  /** The rowed boat's oars, over its rail and down to the water, where their stroke has them. */
  const layOars = (scene: TaleScene, t: number, unit: number) => {
    let n = 0;
    const level = lakeY() + LAKE_RAISE;
    if (scene === "walkWater")
      for (const boat of listOf(scene, false)) {
        if (boat.model !== "fishing-boat" || !rowing.has(boat) || !isDrawn(boat)) continue;
        // In the water drawn back past the seat, then up and forward again.
        const { back, lift } = strokeAt(strokeOf(boat, t));
        const [s, c] = [Math.sin(boat.yaw), Math.cos(boat.yaw)];
        const [bow, side] = [-Math.tan(boat.tilt?.[0] ?? 0), Math.tan(boat.tilt?.[1] ?? 0)];
        const put = (o: THREE.Vector3, along: number, across: number, up: number) => o.set(boat.position.x + (s * along + c * across) * unit, boat.position.y + (up + bow * along + side * across) * unit, boat.position.z + (c * along - s * across) * unit);
        for (const seat of OARS.seats)
          for (const hand of [1, -1]) {
            const reach = OARS.reach * (1 - 2 * back);
            put(oarTip, seat + reach, OARS.out * hand, BOAT_DRAFT);
            // From the water there as it is drawn: from the hull's own, a blade
            // hung in the air over a trough. But only so far: the rower's arms
            // (rowing.ts) don't know of the waves, and an oar that followed
            // each one down left its handle 30 cm out of his hands.
            const here = level + (drawnSea.heightAt?.(oarTip.x, oarTip.z) ?? 0) * METER;
            const give = 0.32 * unit;
            oarTip.y += give * Math.tanh((here - oarTip.y) / give) + (-0.2 + 0.65 * lift) * unit;
            // Over the rail, and its handle a little way in.
            put(oarX, seat, RAIL_OUT * hand, RAIL_UP);
            oarHand.copy(oarX).sub(oarTip);
            const outboard = oarHand.length();
            oarHand.multiplyScalar(1 + (0.85 * unit) / outboard).add(oarTip);
            const length = oarHand.distanceTo(oarTip);
            // z from the hand to the tip; the blade stands on edge as it pulls, lies flat as it comes back.
            const z = oarTip.clone().sub(oarHand).normalize();
            oarX.crossVectors(UP, z).normalize();
            oarY.crossVectors(z, oarX);
            const feather = lift * (Math.PI / 2);
            const x2 = oarX.clone().multiplyScalar(Math.cos(feather)).addScaledVector(oarY, Math.sin(feather));
            oarY.crossVectors(z, x2);
            oarBasis.makeBasis(x2, oarY, z).setPosition(oarHand);
            oars.setMatrixAt(n++, oarBasis.multiply(oarSize.makeScale(unit, unit, length)));
          }
      }
    oars.count = n;
    oars.visible = n > 0;
    if (n) oars.instanceMatrix.needsUpdate = true;
  };

  /**
   * The stern he lies on, his pillow, and the water in the boat, on the boat
   * as it lies now. The water keeps level as the boat leans, runs to its low
   * side and laps against the planks.
   */
  const layStern = (t: number, unit: number) => {
    const boat = listOf("calm", false)[0];
    for (const m of [stern, bilge]) {
      m.position.copy(boat.position);
      m.rotation.set(boat.tilt?.[0] ?? 0, boat.yaw, boat.tilt?.[1] ?? 0, "YXZ");
      m.scale.setScalar(unit);
      m.visible = true;
    }
    const full = swamped(t);
    bilge.visible = full > 0.02;
    if (!bilge.visible) return;
    const h = mix(0.45, 1.2, full);
    const rough = 0.35 + 0.65 * storm("calm", t);
    const [bow, side] = [-Math.tan(boat.tilt?.[0] ?? 0), Math.tan(boat.tilt?.[1] ?? 0)];
    const p = bilge.geometry.getAttribute("position") as THREE.BufferAttribute;
    const colour = bilge.geometry.getAttribute("color") as THREE.BufferAttribute;
    for (let r = 0, i = 0; r <= BILGE.rows; r++) {
      const z = (r / BILGE.rows - 0.5) * 6.7;
      const half = innerHalf(z, h);
      for (let a = 0; a <= BILGE.across; a++, i++) {
        const x = (a / BILGE.across - 0.5) * 2 * half;
        const lap = Math.sin(t * 3.1 + z * 2.1 + x * 1.3) * 0.035 + Math.sin(t * 5.3 - z * 3.7 + x * 4.1) * 0.02 + Math.sin(t * 1.9 + x * 2.6) * 0.03;
        const y = h - 0.7 * Math.max(-0.25, Math.min(0.25, bow * z + side * x)) + lap * rough;
        // Under the planks of the stern it stays under them.
        p.setXYZ(i, x, z < STERN.from + 0.1 ? Math.min(y, 0.52 + STERN.up - 0.08) : y, z);
        // Froth in broken streaks, and where it beats on the planks.
        const streaks = Math.sin(x * 7 + 2.3 * Math.sin(z * 2.9 + t * 1.3) + t * 0.9) * Math.sin(z * 8.3 - t * 1.7 + 2 * Math.sin(x * 3.7 - t));
        const foam = Math.min(1, 0.9 * smooth(0.45, 0.95, streaks) + 0.6 * smooth(0.8, 1, Math.abs(x) / Math.max(half, 0.01))) * rough;
        colour.setXYZ(i, mix(0.075, 0.6, foam), mix(0.16, 0.66, foam), mix(0.19, 0.68, foam));
      }
    }
    p.needsUpdate = colour.needsUpdate = true;
    bilge.geometry.computeVertexNormals();
  };

  const setProps = (scene: TaleScene, t: number, unit: number) => {
    for (const p of props) p.visible = false;
    layOars(scene, t, unit);
    if (scene === "calm" && isDrawn(listOf(scene, false)[0])) layStern(t, unit);
    group.visible = scene === "calm" || scene === "walkWater" || scene === "carmel" || scene === "cloud" || scene === "jonahStorm" || scene === "march" || scene === "ascension" || scene === "bush" || scene === "sinai" || isVoyage(scene);
    if (scene === "sinai") {
      // Over the side of the summit that Israel sees.
      const [[sx, sz], [fx, fz]] = [at(SAFSAFA), at(FOOT)];
      const [mx, mz] = [mix(sx, fx, 0.2), mix(sz, fz, 0.2)];
      const top = stand(mx, mz);
      smoking.at(t, new THREE.Vector3(mx, top, mz), (x, z) => (stand(mx + x * METER, mz + z * METER) - top) / METER, 0.45 + 0.55 * storm(scene, t));
    }
    if (scene === "bush" && isDrawn(listOf(scene, false)[1])) {
      const [bx, bz] = at(BUSH);
      altarFire.bush(t, unit, new THREE.Vector3(bx, stand(bx, bz), bz));
    }
    if (isVoyage(scene) && isDrawn(listOf(scene, false)[0])) {
      const leg = LEGS[scene];
      const ship = listOf(scene, false)[0];
      // In her own frame, as she lies on the waves.
      const lie = (o: THREE.Object3D, along: number, up: number, across: number) => {
        o.rotation.set(ship.tilt?.[0] ?? 0, ship.yaw, ship.tilt?.[1] ?? 0, "YXZ");
        o.position.set(across, up, along).applyEuler(o.rotation).multiplyScalar(unit).add(ship.position);
        o.scale.setScalar(unit);
        o.visible = true;
      };
      if (scene === "mira" && t > 4) lie(ladder, LADDER.along, 0, 0);
      // Streaming from the masthead in a wind, hanging down in a light one.
      lie(pennant, 0.75, 17.3, 0);
      const bearing = THREE.MathUtils.degToRad(leg.toward);
      pennant.rotation.set(0, Math.atan2(Math.cos(bearing), Math.sin(bearing)), 0);
      const blown = clamp01(leg.wind / 11);
      const p = pennant.geometry.getAttribute("position") as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const q = (i % 29) / 28;
        const beat = t * (3 + leg.wind * 0.7) - q * 9;
        const drop = (1 - blown) * q * 2.6;
        p.setXYZ(i, q * 5.5 * (0.35 + 0.65 * blown), -drop + (i < 29 ? 0.42 : -0.42) * (1 - 0.6 * q) + 0.2 * q * Math.sin(beat * 1.3), 0.45 * q * Math.sin(beat));
      }
      p.needsUpdate = true;
      pennant.geometry.computeVertexNormals();
    }
    if (scene === "cauda" && isDrawn(listOf(scene, false)[0])) {
      const ship = listOf(scene, false)[0];
      ropes.forEach((r, i) => {
        r.round.visible = r.haul.visible = t > ROPES[i].from;
        if (!r.round.visible) return;
        // Under her with some slack, then hauled tight against the planks.
        const slack = 1 - smooth(ROPES[i].from + 1.3, ROPES[i].tight, t);
        if (slack !== r.slack) layCables(r.round.geometry, i, (r.slack = slack));
        if (t !== r.at) layHauls(r.haul.geometry, i, (r.at = t));
        // Paid out over her side, under the keel and up to the hands across.
        r.round.geometry.setDrawRange(0, ropeOut(r.round.geometry.index!.count, Math.min(1, (t - ROPES[i].from) / 1.5)));
        for (const m of [r.round, r.haul]) {
          m.position.copy(ship.position);
          m.rotation.set(ship.tilt?.[0] ?? 0, ship.yaw, ship.tilt?.[1] ?? 0, "YXZ");
          m.scale.setScalar(unit);
        }
      });
    }
    if (scene === "march")
      banners.forEach((b, i) => {
        const { x, z, yaw } = bannerAt[i];
        const y = stand(x, z);
        const across = { x: Math.cos(yaw), z: -Math.sin(yaw) };
        const sway = Math.sin(t * 1.3 + i) * 0.1;
        b.pole.position.set(x, y + 2.2 * unit, z);
        b.pole.scale.set(0.1 * unit, 4.4 * unit, 0.1 * unit);
        // The cloth hangs from the top of the pole, two bands of colour.
        for (const [m, k] of [[b.a, 0], [b.b, 1]] as const) {
          m.position.set(x + across.x * 0.75 * unit, y + (3.95 - k * 0.6) * unit, z + across.z * 0.75 * unit);
          m.scale.set(1.5 * unit, 0.6 * unit, 0.04 * unit);
          m.rotation.set(0, yaw + sway, 0);
        }
        for (const m of [b.pole, b.a, b.b]) m.visible = true;
      });
    if (scene === "carmel") {
      const [ax, az] = at(ALTAR);
      const gy = stand(ax, az);
      // Built stone by stone (6-9 s), the wood laid, the trench filled (9-11 s);
      // all of it consumed by the fire (18:38).
      const gone = smooth(12, 13.6, t);
      altarStones.forEach((s, i) => {
        const k = smooth(6 + i * 0.22, 6.3 + i * 0.22, t) * (1 - gone);
        s.visible = k > 0.01;
        // Two courses of six, so that all twelve can be counted from any side.
        const [col, row, course] = [(i % 3) - 1, i % 6 < 3 ? -1 : 1, i < 6 ? 0 : 1];
        const [w, d] = [0.36 - 0.03 * course + 0.02 * Math.sin(i * 5), 0.36 - 0.03 * course];
        const [x, z] = [ax + (col * (0.68 - 0.06 * course) + 0.03 * Math.sin(i * 3)) * unit, az + (row * (0.35 - 0.03 * course) + 0.02 * Math.sin(i * 7)) * unit];
        if (course) {
          s.position.set(x, gy + (0.72 + 0.02 * Math.sin(i * 4)) * unit, z);
          s.scale.set(w * unit, 0.27 * unit, d * unit);
          s.rotation.set(0, 0.16 * Math.sin(i * 2.1), 0);
        } else {
          setStone(s, x, z, gy + (0.5 + 0.03 * Math.sin(i * 5)) * unit, w, 0.16 * Math.sin(i * 2.1), unit);
          s.scale.z = d * unit;
        }
        s.scale.multiplyScalar(k);
      });
      altarWood.visible = t > 8.8 && gone < 1;
      altarWood.position.set(ax, gy + 0.93 * unit, az);
      altarWood.scale.set(unit, unit * (1 - gone), unit);
      altarLogs.color.setScalar(1 - 0.85 * smooth(11.5, 12.4, t));
      altarFire.at(t, unit, new THREE.Vector3(ax, gy, az), stand);
      // Baal's heap, as it stood all day.
      const bx = ax - 32 * unit;
      const by = stand(bx, az);
      baalStones.forEach((s, i) => {
        const a = (i / 9) * Math.PI * 2;
        s.visible = true;
        // The three in the middle a little higher, the wood on them.
        const out = i % 3 ? 0.95 : 0.35;
        setStone(s, bx + Math.cos(a) * out * unit, az + Math.sin(a) * out * unit, by + (i % 3 ? 0.85 + 0.1 * Math.sin(i * 7) : 1.1) * unit, 0.52, i * 1.7, unit);
      });
      baalWood.visible = true;
      baalWood.position.set(bx, by + 1.02 * unit, az);
      baalWood.rotation.y = 0.5;
      baalWood.scale.setScalar(0.92 * unit);
      // Without a shadow at its foot each altar hung over the slope.
      seated = true;
      g.seats?.([...(t > 6.6 && gone < 0.5 ? [{ position: new THREE.Vector3(ax, gy, az), yaw: 0, width: 2.3 * unit, depth: 1.6 * unit }] : []), { position: new THREE.Vector3(bx, by, az), yaw: 0, width: 2.5 * unit, depth: 2.5 * unit }]);
    } else if (scene === "cloud") {
      handCloud.at(t, at(SEA_CLOUD), at(SUMMIT));
    } else if (scene === "ascension") {
      // "Una nube lo ocultó de su vista" (Hechos 1:9): white puffs drawn
      // together round him from both sides, thick by the time he is gone,
      // then slowly on their way up and east.
      const [ax, az] = at(ASCENT);
      const k = gathered(t);
      const drift = smooth(11, 17, t);
      const y = stand(ax, az) + (ascent(12) + 1 + 7 * drift) * unit;
      puffMaterial.color.setRGB(0.97, 0.97, 0.98);
      puffMaterial.opacity = 0.8 * smooth(0, 0.45, k);
      puffs.forEach((p, i) => {
        p.sprite.visible = k > 0.01;
        // Wide apart at first, close about him in the end: evenly spread
        // round him, large in the middle and small at the rim.
        const wide = mix(2.6, 1, k);
        const a = i * 2.4;
        const r = Math.sqrt((i + 0.3) / puffs.length);
        // Heaped above, nearly flat below, no two puffs alike.
        const up = Math.sin(a);
        p.sprite.position.set(ax + ((Math.cos(a) * r * 8.5 + p.dx) * wide + 5 * drift) * unit, y + (up > 0 ? up * r * 4.5 : up * r * 1.5) * unit, az + p.dz * 2.5 * wide * unit);
        p.sprite.scale.setScalar((12 - 5.5 * r) * p.s * mix(0.4, 1, k) * (1 + 0.15 * drift) * unit);
      });
    } else if (scene === "jonahStorm") {
      // The cargo thrown over (1:5): crates arcing into the sea and gone.
      const [x, z] = at(SHIP);
      const deck = listOf("jonahStorm", false)[0].position.y + SHIP_DRAFT * unit;
      // It comes up beside the ship with its mouth open, closes it on him, and
      // goes over and down, its back and its tail last.
      const swim = fishAt(t - FISH);
      greatFish.group.visible = !!swim;
      if (swim) {
        const [fx, fz] = [x + (0.87 + swim.x) * unit, z + (RAIL + 0.35 + OVERBOARD) * unit];
        greatFish.gape(swim.gape);
        greatFish.group.rotation.set(0, 0, swim.pitch);
        greatFish.group.position.set(fx - Math.cos(swim.pitch) * MOUTH * FISH_SIZE * unit, seaAt(fx, fz) + (swim.y - Math.sin(swim.pitch) * MOUTH * FISH_SIZE) * unit, fz);
        greatFish.group.scale.setScalar(FISH_SIZE * unit);
      }
      cargo.forEach((c, i) => {
        const t0 = 5 + i * 0.6;
        const k = clamp01((t - t0) / 1.1);
        c.visible = t > t0 && t < t0 + 1.4 && isDrawn(listOf(scene, false)[0]);
        const side = i % 2 ? 1 : -1;
        const [cx, cz] = [x + (i - 2.5) * 3 * unit, z + side * (4 + 7 * k) * unit];
        // From the deck, as the ship lies now, into the sea where it falls.
        c.position.set(cx, (3 + 2 * Math.sin(k * Math.PI) - 4.5 * k * k) * unit + mix(deck, seaAt(cx, cz), k), cz);
        c.scale.set(1.2 * unit, 0.9 * unit, 0.9 * unit);
        c.rotation.set(k * 3 * side, i, k * 2);
      });
    }
  };

  // --- Notes on screen ------------------------------------------------------------
  let noteShown: string | null = null;
  const note = (text: string | null) => {
    if (text === noteShown) return;
    noteShown = text;
    g.note?.(text);
  };
  const noteOf = (scene: TaleScene, t: number) => {
    if (isVoyage(scene)) return LEGS[scene].notes?.find(([from, until]) => t >= from && t < until)?.[2] ?? null;
    if (scene !== "cloud" || t > 11) return null;
    const n = Math.min(7, Math.floor(t / 1.2) + 1);
    return n < 7 ? `El ayudante mira hacia el mar: ${n === 1 ? "1 vez" : `${n} veces`}, nada` : "A la séptima vez, una nube pequeña sube del mar";
  };

  // --- Sounds, once each as their moment passes while playing --------------------------
  const SOUNDS: Partial<Record<TaleScene, [StorySound, number, number][]>> = {
    cauda: [["thunderNear", 2.5, 0.6], ["thunderFar", 8, 0.5]],
    carmel: [["crowd", 0.5, 0.45], ["fire", 11.5, 0.9], ["crowd", 13.5, 0.7]],
    cloud: [["thunderFar", 11.5, 0.6], ["thunderNear", 14, 0.6], ["downpour", 14.5, 0.7]],
    run: [["chariots", 0.4, 0.5], ["thunderFar", 6, 0.5]],
    jonahStorm: [["thunderNear", 3, 0.6], ["thunderNear", 8.5, 0.5]],
    calm: [["thunderFar", C.squall + 1.4, 0.5]],
    walkWater: [],
    sinai: [["thunderNear", 1.2, 0.8], ["ramsHorn", 3, 0.45], ["thunderNear", 6, 0.7], ["ramsHorn", 8, 0.7], ["longBlast", 11.5, 0.9]],
    march: [["ramsHorn", 0.6, 0.6], ["march", 2, 0.5], ["crowd", 6, 0.4]],
    ascension: [],
    bush: [["fire", 1, 0.35]],
  };
  let fired = new Set<string>();
  let lastT = 0;
  let current: TaleScene | null = null;

  /** How deep the bow of the boat in front lay a moment ago (metres of water over its line). */
  let bowDeep = 0;
  const thrown = new THREE.Vector3();
  /**
   * The sea thrown off a bow as it goes down into a wave: from both sides of
   * the stem, more the faster the water comes up it. `line`: the waterline
   * over the keel; `strong` 0-1.
   */
  const breakOn = (hull: ModelInstance, halfLength: number, halfWidth: number, line: number, strong: number, unit: number, rate: (n: number) => number, size: number) => {
    if (strong <= 0 || !isDrawn(hull)) return;
    const [s, c] = [Math.sin(hull.yaw), Math.cos(hull.yaw)];
    const bow = -Math.tan(hull.tilt?.[0] ?? 0);
    const level = current === "calm" || current === "walkWater" ? lakeY() + LAKE_RAISE : 0;
    const waterAt = (x: number, z: number) => level + (drawnSea.heightAt?.(x, z) ?? 0) * METER;
    const [bx, bz] = [hull.position.x + s * halfLength * 0.9 * unit, hull.position.z + c * halfLength * 0.9 * unit];
    const deep = (waterAt(bx, bz) - (hull.position.y + (line + bow * halfLength * 0.9) * unit)) / unit;
    const rises = Math.max(0, deep - bowDeep) * 60;
    bowDeep = deep;
    const n = rate(strong * Math.min(420, 40 + 170 * Math.min(2, rises) + 160 * Math.max(0, deep)));
    for (let i = 0; i < n; i++) {
      // Along the shoulder of the bow, not from its point alone.
      const q = Math.random() ** 1.6;
      const along = halfLength * (0.95 - 0.5 * q);
      // Outside her planks, which close in toward the stem: from inside them it came up through the deck.
      const across = (Math.random() < 0.5 ? -1 : 1) * halfWidth * (1.05 * (1 - (along / halfLength) ** 2) ** 0.55 + 0.12 * Math.random());
      const [x, z] = [hull.position.x + (s * along + c * across) * unit, hull.position.z + (c * along - s * across) * unit];
      g.emit("splash", thrown.set(x, waterAt(x, z) + 0.15 * unit, z), 1, (0.3 * size * unit) / METER, (size * (1 - 0.45 * q) * unit) / METER);
    }
  };
  /** Particles and sounds: only while playing. */
  const live = (scene: TaleScene, t: number, unit: number, list: ModelInstance[]) => {
    for (const [name, time, volume] of SOUNDS[scene] ?? []) {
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
    const v = new THREE.Vector3();
    if (scene === "carmel" && t > 11.3 && t < 15.5) {
      const [ax, az] = at(ALTAR);
      const gy = stand(ax, az);
      // Flames thrown up where it strikes, then steam where the water was.
      if (t > 11.7 && t < 13.2) for (let i = 0; i < rate(60); i++) g.emit("fire", v.set(ax, gy + Math.random() * 2 * unit, az), 1, 1.6 * scale, 1.2 * scale);
      if (t > 11.7 && t < 13.6) for (let i = 0; i < rate(50); i++) g.emit("spark", v.set(ax, gy + 1 * unit, az), 1, 2 * scale, scale);
      if (t > 12.3)
        for (let i = 0; i < rate(30); i++) {
          const a = Math.random() * Math.PI * 2;
          const x = ax + Math.cos(a) * TRENCH * unit;
          const z = az + Math.sin(a) * TRENCH * unit;
          g.emit("smoke", v.set(x, stand(x, z), z), 1, 0.4 * scale, 0.8 * scale);
        }
    }
    if (scene === "run") {
      // Drops off the chariot's wheels on the wet road (as spray they were white smoke).
      const c = list[1];
      for (let i = 0; i < rate(24); i++) g.emit("splash", c.position, 1, 0.8 * scale, 0.45 * scale);
    }
    if (scene === "jonahStorm") {
      const k = storm(scene, t);
      const ship = list[0];
      breakOn(ship, 13.5, 3.5, SHIP_DRAFT, k, unit, rate, 3);
      cargo.forEach((c, i) => {
        if (!c.visible) return;
        const sea = seaAt(c.position.x, c.position.z);
        if (c.position.y - sea < 0.3 * unit) for (let j = 0; j < rate(60); j++) g.emit("splash", v.set(c.position.x, sea, c.position.z), 1, 1.2 * scale, scale * (i % 2 ? 1.6 : 2));
      });
      // He goes in; then the fish has him.
      if ((t > 12.05 && t < 12.5) || (t > FISH - 0.35 && t < FISH + 0.3)) g.emit("splash", v.set(list[1].position.x, seaAt(list[1].position.x, list[1].position.z), list[1].position.z), rate(110), 1.1 * scale, 1.8 * scale);
      // The water it throws up as it breaks out, and as its back and its tail go under.
      const swim = fishAt(t - FISH);
      if (swim && t > FISH - 0.5 && t < FISH + 2.4) {
        const [fx, fz] = [at(SHIP)[0] + (0.87 + swim.x - (t > FISH + 0.9 ? 2 + 7 * Math.random() : 3 * Math.random())) * unit, at(SHIP)[1] + (RAIL + 0.35 + OVERBOARD + (Math.random() < 0.5 ? -1.6 : 1.6)) * unit];
        g.emit("splash", v.set(fx, seaAt(fx, fz), fz), rate(150), 0.9 * scale, 1.9 * scale);
      }
    }
    if (isVoyage(scene) && LEGS[scene].speed) {
      const leg = LEGS[scene];
      breakOn(list[0], 13.5, 3.5, SHIP_DRAFT, scene === "cauda" || scene === "cnido" ? 1 : leg.speed * 0.09, unit, rate, scene === "cauda" || scene === "cnido" ? 2.6 : 2);
    }
    if (scene === "calm" || scene === "walkWater") {
      const k = storm(scene, t);
      const y = lakeY();
      const boat = list[0];
      breakOn(boat, 3.8, 1.2, BOAT_DRAFT, k, unit, rate, 1.3);
      // Waves breaking on the hull, a burst at a time, on the side the wind comes from or at the bow.
      const burst = Math.max(0, Math.sin(t * 2.4) + 0.4 * Math.sin(t * 5.3)) ** 2;
      const fx = Math.sin(boat.yaw);
      const fz = Math.cos(boat.yaw);
      // (A fixed side had the spray of the walk on the water bursting to leeward.)
      const w = scene === "calm" ? 0.4 : Math.PI * 0.1;
      const windward = -fz * Math.cos(w) + fx * Math.sin(w) > 0 ? -1.4 : 1.4;
      for (let i = 0; i < rate(150 * k * burst); i++) {
        const along = (Math.random() * 1.3 - 0.35) * 4;
        g.emit("splash", v.set(boat.position.x + (fx * along - fz * windward) * unit, y + 0.5 * unit, boat.position.z + (fz * along + fx * windward) * unit), 1, 0.7 * scale, scale);
      }
      // What comes over the rail falls inside it, on the water there (Marcos 4:37).
      if (scene === "calm" && t > C.squall + 1 && t < C.still)
        for (let i = 0; i < rate(130 * k * burst); i++) {
          const along = (Math.random() - 0.4) * 4;
          const across = (0.95 - 1.7 * Math.random() ** 1.5) * Math.sign(windward);
          g.emit("splash", v.set(boat.position.x + (fx * along - fz * across) * unit, boat.position.y + (1.15 + 0.5 * Math.random()) * unit, boat.position.z + (fz * along + fx * across) * unit), 1, 0.35 * scale, 0.75 * scale);
        }
      // Pedro going down in the waves.
      if (scene === "walkWater" && t > 12.6 && t < 15) for (let i = 0; i < rate(20); i++) g.emit("splash", v.copy(list[2].position).setY(y + 0.3 * unit), 1, 0.8 * scale, scale);
    }
    if (scene === "bush") {
      const [bx, bz] = at(BUSH);
      const gy = stand(bx, bz);
      for (let i = 0; i < rate(22); i++) g.emit("fire", v.set(bx + (Math.random() - 0.5) * 1.6 * unit, gy + (0.3 + Math.random() * 1.3) * unit, bz + (Math.random() - 0.5) * 1.6 * unit), 1, 0.3 * scale, 0.5 * scale);
      for (let i = 0; i < rate(10); i++) g.emit("spark", v.set(bx, gy + 1.4 * unit, bz), 1, 0.9 * scale, 0.5 * scale);
    }
    if (scene === "march") for (let i = 0; i < rate(16); i++) g.emit("dust", list[Math.floor(Math.random() * list.length)].position, 1, 2 * scale, 0.12 * scale);
  };

  /** Where everyone is drawn, sampled for the shots without moving what is drawn. */
  const out = new THREE.Vector3();
  const ground = (x: number, z: number) => out.set(x, stand(x, z), z);
  const centroid = (list: ModelInstance[], from: number, to: number) => {
    let x = 0;
    let z = 0;
    let y = 0;
    let n = 0;
    for (let i = from; i < Math.min(to, list.length); i++) {
      x += list[i].position.x;
      y += list[i].position.y;
      z += list[i].position.z;
      n++;
    }
    return n ? out.set(x / n, y / n, z / n) : out.set(0, 0, 0);
  };

  return {
    /** Its meshes, hidden until its steps (their pipelines warmed ahead: scene.ts warmLater). */
    group,
    models: (scene: TaleScene) => listOf(scene, false).map((o) => o.model),
    begin(scene: TaleScene) {
      current = scene;
      fired = new Set();
      lastT = 0;
    },
    /** Draws the scene at t; its figures (one list per scene), darkness and weather. */
    at(scene: TaleScene, t: number, unit: number, playing: boolean) {
      if (current !== scene) this.begin(scene);
      const list = place(scene, t, unit);
      setProps(scene, t, unit);
      shown = { t, unit };
      if (playing) live(scene, t, unit, list);
      else lastT = t;
      setSky(scene, t);
      // (The foot of Sinaí is in the mountain's own shade, under its cloud: the people were lost on it.)
      setFill(scene === "walkWater" ? 1 + 0.1 * smooth(13, 14.5, t) - 0.35 * smooth(17, 19, t) : scene === "sinai" ? 0.32 : 0);
      g.strikeCamp?.(scene === "march" ? struckAt(t) : null);
      note(noteOf(scene, t));
      // The waves on the water follow the storm (water.ts).
      const k = storm(scene, t);
      if (scene === "jonahStorm") setSeaWeather({ wind: mix(1.5, 26, k), storm: k, direction: Math.PI * 0.1 });
      else if (isVoyage(scene)) setSeaWeather({ wind: LEGS[scene].sea ?? LEGS[scene].wind, storm: k, direction: windToward(LEGS[scene].toward) });
      // The lake's squall: the boats ride its waves (layOnWaves in place()).
      else if (scene === "calm" || scene === "walkWater") setSeaWeather({ wind: lakeWind(scene, t), storm: 0.45 * k, direction: scene === "calm" ? 0.4 : Math.PI * 0.1 });
      else setSeaWeather(null);
      return { list, night: nightOf(scene), weather: weatherOf(scene, t) };
    },
    /**
     * Lays the boats on the waves of this frame while the step stands still
     * (paused, or over): the sea runs on, and a hull left where the last
     * second put it hung over the next trough.
     */
    afloat() {
      if (!shown || !current || (current !== "jonahStorm" && current !== "calm" && current !== "walkWater" && !isVoyage(current))) return;
      place(current, shown.t, shown.unit);
      setProps(current, shown.t, shown.unit);
    },
    /** Where a shot's subject is (null: not one of these scenes'). */
    subject(ref: string, scene: TaleScene, unit: number): Subject | null {
      // A second list per scene would be needed to sample other moments without
      // moving what is drawn; these subjects are read at the step's own t or
      // fixed places, so the drawn list is sampled and put back.
      const sample = (t: number) => place(scene, t, unit, true);
      const of = (fn: (t: number) => THREE.Vector3, yaw?: number): Subject => (t) => ({ pos: out.copy(fn(t)), yaw });
      // How high the ship lies on the waves now, as drawn: the camera goes up
      // and down with her. From still water, a crest took her out of the picture.
      const lift = () => (shown && current === scene ? listOf(scene, false)[0].position.y + SHIP_DRAFT * unit : 0);
      const aboard = (fn: (t: number) => ModelInstance, yaw?: number): Subject => (t) => {
        out.copy(fn(t).position);
        out.y += lift();
        return { pos: out, yaw };
      };
      switch (ref) {
        case "@elias":
          // (On the run his heading is given: worked out from his motion it would turn at each cut.)
          if (scene === "run") return (t) => ({ pos: out.copy(sample(t)[0].position), yaw: sample(t)[0].yaw });
          return of((t) => sample(t)[0].position);
        case "@altar":
          return () => ({ pos: ground(...at(ALTAR)), yaw: -Math.PI / 2 });
        case "@baal": {
          const [ax, az] = at(ALTAR);
          return () => ({ pos: ground(ax - 32 * unit, az) });
        }
        case "@crowd":
          return of((t) => centroid(sample(t), 1 + N.baal, 1 + N.baal + N.crowd));
        case "@servant":
          return of((t) => sample(t)[1].position);
        case "@raincloud": {
          return (t) => {
            const [cx, cz] = at(SEA_CLOUD);
            const [sx, sz] = at(SUMMIT);
            const { along, high, wide } = cloudAt(t);
            return { pos: out.set(mix(cx, sx, along), (high + 0.15 * wide) * METER, mix(cz, sz, along)) };
          };
        }
        case "@chariot":
          return (t) => ({ pos: out.copy(sample(t)[1].position), yaw: sample(t)[1].yaw });
        case "@pablo":
          if (isVoyage(scene)) {
            const i = listOf(scene, true).findIndex((o) => o.model === "pablo");
            return aboard((t) => sample(t)[i], yawOf(LEGS[scene].heading));
          }
          return null;
        case "@ship":
          if (isVoyage(scene)) return (t) => ({ pos: out.copy(sample(t)[0].position).setY(lift()), yaw: yawOf(LEGS[scene].heading) });
          return () => ({ pos: out.set(...((p) => [p[0], lift(), p[1]] as const)(at(SHIP))), yaw: -Math.PI / 2 });
        case "@jonas":
          return aboard((t) => sample(Math.max(10.5, Math.min(t, 12.4)))[1]);
        case "@boat":
          if (isVoyage(scene)) {
            const i = listOf(scene, true).findIndex((o) => o.model === "fishing-boat");
            return i < 0 ? null : of((t) => sample(t)[i].position);
          }
          return of((t) => sample(t)[0].position, undefined);
        case "@jesus":
          // Asleep, the middle of him; the camera goes half way up and down with the boat.
          if (scene === "calm")
            return (t) => {
              const js = sample(t)[N.boatsCalm];
              const lying = t < C.stands ? 0.95 * unit : 0;
              const boat = listOf(scene, false)[0];
              out.copy(js.position);
              out.x -= Math.sin(boat.yaw) * lying;
              out.z -= Math.cos(boat.yaw) * lying;
              if (shown && current === scene) out.y += (boat.position.y + BOAT_DRAFT * unit - lakeY() - LAKE_RAISE) * 0.5;
              return { pos: out, yaw: ways.calm.at(300 * unit).yaw };
            };
          // Lifted out of sight, the shot stays on the cloud.
          return of((t) => sample(t)[scene === "ascension" ? 0 : 1].position);
        case "@pedro":
          return of((t) => sample(t)[scene === "calm" ? N.boatsCalm + 1 : 2].position);
        case "@bush":
          return () => ({ pos: ground(...at(BUSH)) });
        case "@mountain":
          return () => ({ pos: ground(...at(SAFSAFA)) });
        case "@people":
          return of((t) => (scene === "ascension" ? centroid(sample(t), 1, 1 + N.apostles) : centroid(sample(t), 0, 2 + N.sinaiPeople)));
        case "@ark":
          return (t) => {
            const ark = sample(t)[0];
            return { pos: out.copy(ark.position), yaw: ark.yaw };
          };
        case "@juda":
          // The division that goes first, its three tribes (Números 10:14-16).
          return of((t) => centroid(sample(t), 7, 7 + N.perTribe * 3));
        case "@column":
          return of((t) => centroid(sample(t), 7, 7 + N.perTribe * 6));
      }
      return null;
    },
    clear() {
      current = null;
      shown = null;
      waterCuts.hulls = [];
      waterCuts.feet = [];
      group.visible = false;
      setSky(null);
      setFill(0);
      g.strikeCamp?.(null);
      if (seated) g.seats?.([]);
      seated = false;
      note(null);
    },
    dispose() {
      this.clear();
      g.scene.remove(group);
      oars.dispose();
      greatFish.dispose();
      altarFire.dispose();
      handCloud.dispose();
      smoking.dispose();
      for (const m of [oars.geometry, ...ropeMeshes.map((m) => m.geometry), stern.geometry, bilge.geometry, stoneGeometry, boxGeometry, ladder.geometry, pennant.geometry, altarWood.geometry, ...cargo.map((c) => c.geometry)]) m.dispose();
      puffMaterial.map?.dispose();
      for (const m of [plankMaterial, bilgeMaterial, oarMaterial, ropeMaterial, pennantMaterial, stoneMaterial, woodMaterial, altarLogs, baalLogs, puffMaterial, ...clothMaterials.values()]) m.dispose();
    },
  };
}

export type Tales = ReturnType<typeof createTales>;
