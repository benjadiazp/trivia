// Pablo's way to Roma by sea (Hechos 27:5-28:13): the steps where nothing on
// land is told, each a scene of tales.ts («mira», «cnido», «salmone», «cauda»,
// «siracusa», «regio»). One ship, told by a table: where it is, how it lies to
// the wind, what its people do. Pure functions of the step's second, as all of
// tales.ts; the pictures and the weather are made there.
//
// Told by the text: the change to a grain ship of Alejandría (27:6), the wind
// against them and the many days to Cnido (27:7), Creta's shelter past Salmone
// (27:7), the euroaquilón, the gear lowered and the ropes passed under the hull
// (27:14-17), three days at Siracusa, Regio (28:12, 13). 276 were aboard
// (27:37): a few of them are drawn. Illustration: where each stands, the small
// boat at Mira and Siracusa, how the ropes were drawn tight, the hours.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { ModelInstance } from "./models";

export type VoyageScene = "mira" | "cnido" | "salmone" | "cauda" | "siracusa" | "regio";
export const VOYAGE_SCENES: VoyageScene[] = ["mira", "cnido", "salmone", "cauda", "siracusa", "regio"];
export const isVoyage = (s: string): s is VoyageScene => (VOYAGE_SCENES as string[]).includes(s);

/** Where a compass bearing points: as a facing (yaw), and as a wind's direction (water.ts SeaWeather). */
export const yawOf = (bearing: number) => Math.PI - THREE.MathUtils.degToRad(bearing);
export const windToward = (bearing: number) => THREE.MathUtils.degToRad(bearing - 90);

/**
 * The models of a story that have been on screen, told by inspect.ts as it
 * names them; null where nobody tells (scripts/check-houses.mjs). What is made
 * in code and who rides wait for their hull: on a page just opened its model
 * comes seconds later, and they lay and stood on the open sea.
 */
export const drawnModels: { names: Set<string> | null } = { names: null };
export const isDrawn = (hull: ModelInstance) => !drawnModels.names || drawnModels.names.has(hull.model);

type Leg = {
  /** Where the ship is as the step opens: open water, in sight of the land. */
  at: [number, number];
  heading: number;
  /** Metres a second. */
  speed: number;
  /** How much of her mainsail is gathered up to its yard; or from when till when it is gathered, and from how much to how much. */
  furled: number | [from: number, until: number, was: number, is: number];
  /** The wind and where it blows toward (a bearing). */
  wind: number;
  toward: number;
  /** How wild the sea is, and the wind that raises it (the lee of the land is quieter). */
  storm?: number;
  sea?: number;
  /** The hour at each cut: days pass between them. */
  hours: [from: number, hour: number][];
  notes?: [from: number, until: number, text: string][];
};
export const LEGS: Record<VoyageScene, Leg> = {
  // Off the port of Mira, at anchor.
  mira: { at: [36.2055, 29.972], heading: 285, speed: 0, furled: 1, wind: 3, toward: 120, hours: [[0, 9]] },
  // Working up to the cape against the north-westerlies of the season: the
  // wind and the seas on her bow, her sail half gathered, hardly any way on.
  cnido: { at: [36.6735, 27.374], heading: 285, speed: 0.6, furled: 0.55, wind: 15, toward: 125, sea: 15, hours: [[0, 8], [4.6, 17], [9.4, 13]], notes: [[1, 4.3, "Pasan los días con el viento en contra"]] },
  // Past the cape, southward, and round into the shelter of the island.
  salmone: { at: [35.314, 26.306], heading: 160, speed: 3, furled: 0, wind: 8, toward: 150, sea: 6, hours: [[0, 16.5]] },
  // To leeward of Cauda, driven on by the euroaquilón, a wind from the east-north-east (27:14).
  cauda: { at: [34.825, 24.0525], heading: 262, speed: 2.2, furled: 1, wind: 24, toward: 247, storm: 0.85, sea: 17, hours: [[0, 15]] },
  // Before the houses on the mainland beside the island of Ortigia.
  siracusa: { at: [37.0905, 15.299], heading: 350, speed: 0, furled: 1, wind: 2.5, toward: 60, hours: [[0, 9.5], [4.6, 11], [9.4, 8]], notes: [[0.6, 4.3, "Primer día"], [4.9, 9.1, "Segundo día"], [9.7, 13.4, "Tercer día"]] },
  // In from the strait, the town ahead; her sail comes in as she nears it.
  regio: { at: [38.1094, 15.6335], heading: 80, speed: 3.4, furled: [8.6, 13, 0, 0.9], wind: 7, toward: 40, hours: [[0, 16]] },
};
/** What a table says at `t` ([from, value], in order). */
export const since = <T>(rows: [number, T][], t: number) => rows.reduce((v, r) => (t >= r[0] ? r[1] : v), rows[0][1]);

/**
 * The merchant ship's decks (metres, from its middle along its keel and to its
 * left): the long waist, and the raised ones fore and aft. Read off the model:
 * 3.4 and 4.7 m over the keel.
 */
export const WAIST = 3.4;
export const RAISED = 4.7;
export const deckAt = (along: number) => (along < -8.5 || along > 6.8 ? RAISED : WAIST);

/** Half her breadth (metres) at each height over the keel, at five places along her: where the ropes lie. */
const GIRTHS: { z: number; half: [number, number][] }[] = [
  { z: 4, half: [[0.05, 0.3], [0.8, 1.65], [1.2, 2.4], [1.6, 2.8], [2, 3.1], [2.4, 3.3], [2.8, 3.5], [3.2, 3.6], [4.05, 3.55]] },
  { z: 1.4, half: [[0.05, 0.3], [0.8, 1.85], [1.2, 2.65], [1.6, 3], [2, 3.3], [2.4, 3.4], [2.8, 3.6], [3.2, 3.8], [4.05, 3.75]] },
  { z: -1.4, half: [[0.05, 0.3], [0.8, 1.8], [1.2, 2.7], [1.6, 3.05], [2, 3.3], [2.4, 3.45], [2.8, 3.6], [3.2, 3.8], [4.05, 3.75]] },
  { z: -4.2, half: [[0.05, 0.3], [0.8, 1.8], [1.2, 2.6], [1.6, 3], [2, 3.25], [2.4, 3.45], [2.8, 3.6], [3.2, 3.75], [4.05, 3.75]] },
];
/** When each rope goes under her, and when it is tight (seconds). */
export const ROPES = GIRTHS.map((g, i) => ({ z: g.z, from: 1.6 + i * 2.2, tight: 4.4 + i * 2.2 }));
const ROPE_ROWS = 200;
/** How much of a rope is out when the share `k` of it has been passed: whole rows of its triangles, from her left side down under the keel and up the other. */
export const ropeOut = (count: number, k: number) => Math.round(k * ROPE_ROWS) * (count / ROPE_ROWS);
/** The ropes round her hull, each a doubled cable from rail to rail and in over it to the hands that haul it: in the ship's own metres, its middle at the keel. */
export function ropeGeometry(i: number) {
  const { z, half } = GIRTHS[i];
  const side = (s: number) => half.map(([y, x]) => new THREE.Vector3(s * (x + 0.07), y, z));
  // Over the rail, sagging to the hands at a man's waist, and its slack falling
  // behind them to lie in a bight on the deck: straight and cut off at the
  // hands, it looked like a pole held out.
  const inboard = (s: number) =>
    [[half[half.length - 1][1] - 0.2, 4.4, 0], [3.05, WAIST + 0.84, 0], [2.4, WAIST + 0.93, 0], [1.95, WAIST + 0.6, 0.02], [1.6, WAIST + 0.16, 0.05], [1.2, WAIST + 0.06, 0.14], [0.75, WAIST + 0.06, 0.3], [0.5, WAIST + 0.06, 0.02], [0.8, WAIST + 0.06, -0.26], [1.2, WAIST + 0.07, -0.3]].map(([x, y, dz]) => new THREE.Vector3(s * x, y, z + dz));
  const points = [...inboard(-1).reverse(), ...side(-1).reverse(), ...side(1), ...inboard(1)];
  const cables = [-0.16, 0.16].map((dz) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => p.clone().setZ(p.z + dz)), false, "catmullrom", 0.35), ROPE_ROWS, 0.05, 6));
  return cables;
}

type Post = { model: string; along: number; across: number; face: number; clip?: string };
const NAMED = ["pablo", "lucas", "aristarco"];
const OTHERS = ["sailor", "townsman", "soldier-rome", "sailor", "greek-man", "merchant", "sailor", "townsman", "soldier-rome", "roman-citizen"];
const hash = (i: number, s: number) => {
  const h = Math.sin(i * 127.1 + s * 311.7) * 43758.5453;
  return h - Math.floor(h);
};
/** Room round the mast, at the ship's middle. */
const atMast = (along: number, across: number) => Math.abs(across) < 2 && along > -0.7 && along < 2.2;
/**
 * Who stands where on her deck. `first`: those with a part in the scene; then
 * others on the free places of the waist, no two within 80 cm, and room round
 * the first: closer, the camera took them for one body. Faces are from
 * the bow to the left.
 */
function crowd(first: Post[], n: number, face: (along: number, across: number) => number, seed: number): Post[] {
  const all = [...first];
  for (let i = 0; all.length < first.length + n && i < 900; i++) {
    const along = -7.4 + hash(i, seed) * 13.4;
    const across = (hash(i, seed + 1) - 0.5) * 5.4;
    if (atMast(along, across) || all.some((p, k) => Math.hypot(p.along - along, p.across - across) < (k < first.length ? 1.3 : 0.8))) continue;
    const k = all.length - first.length;
    all.push({ model: OTHERS[k % OTHERS.length], along, across, face: face(along, across) + (hash(i, seed + 2) - 0.5) * 0.9, clip: k % 5 === 1 ? "talk" : undefined });
  }
  return all;
}
/** The two at her steering oars, one each side of the raised deck aft. */
const HELM: Post[] = [-1, 1].map((s) => ({ model: "sailor", along: -10.2, across: s * 1.9, face: 0, clip: "pull" }));
const LEFT = Math.PI / 2;
const RIGHT = -Math.PI / 2;
const three = (along: number, across: number, face: number, clips: (string | undefined)[] = []): Post[] =>
  NAMED.map((model, i) => ({ model, along: along + [0, -0.95, 0.95][i], across: across - Math.sign(across) * [0, 0.35, 0.3][i], face, clip: clips[i] }));

/** Where her ladder hangs at Mira (metres from her middle, ahead and to her left). */
export const LADDER = { along: 2.5, across: 3.95 };
/** Who goes up it: from when till when, and where he stands then on her deck. */
export const CLIMB: Record<string, [from: number, until: number, along: number, across: number] | undefined> = {
  aristarco: [9.6, 11, 3.9, 2.3],
  pablo: [10.3, 12.2, 2.5, 2.3],
  lucas: [12, 13.8, 1.1, 2.3],
};
/** Their places at its head, with no one in them. */
function landing(): Post[] {
  return Object.values(CLIMB).map((c) => ({ model: "", along: c![2], across: c![3], face: 0 }));
}
/** The ladder: two ropes from her rail to the water and a rung every 35 cm, in the ship's own metres (its middle at the keel). */
export function ladderGeometry() {
  // Down her side as her planks go (GIRTHS), a hand clear of them.
  const out = (y: number) => {
    const half = GIRTHS[1].half;
    let i = 0;
    while (i < half.length - 2 && y > half[i + 1][0]) i++;
    const [[y0, x0], [y1, x1]] = [half[i], half[i + 1]];
    return x0 + ((x1 - x0) * Math.min(1, Math.max(0, (y - y0) / (y1 - y0)))) + 0.16;
  };
  const heights = Array.from({ length: 8 }, (_, i) => 1.75 + i * 0.35);
  const side = (dz: number) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(heights.map((y) => new THREE.Vector3(out(y), y, dz))), 24, 0.03, 6);
  const rung = (y: number) => new THREE.CylinderGeometry(0.035, 0.035, 0.5, 6).rotateX(Math.PI / 2).translate(out(y), y, 0);
  return mergeGeometries([side(-0.23), side(0.23), ...heights.slice(0, -1).map((y) => rung(y + 0.12))])!;
}

/** A town along a shore: which way it lies from the ship (a bearing), how far along the water and how many rows deep. */
type Shore = { bearing: number; houses: number; rows: number; temple?: boolean };
export const ON_SHORE: Partial<Record<VoyageScene, Shore>> = {
  // Greek since its founding; its temple to be seen from the sea was a landmark. Where each house stood is illustration.
  siracusa: { bearing: 255, houses: 25, rows: 7, temple: true },
  regio: { bearing: 80, houses: 25, rows: 7 },
};
const CLASSICAL = ["house-cla-m0", "house-cla-m1", "house-cla-m2"];
const shoreModels = (s: Shore) => [...Array.from({ length: s.houses * s.rows }, (_, i) => CLASSICAL[i % 3]), ...(s.temple ? ["artemis-temple"] : [])];
/**
 * Where each of the shore's buildings stands: rows behind the waterline, which
 * is looked for from the ship at every house's width. null: no room for it
 * (a lane, or no land there).
 */
export function onShore(s: Shore, x0: number, z0: number, unit: number, stand: (x: number, z: number) => number) {
  const b = THREE.MathUtils.degToRad(s.bearing);
  const [ox, oz] = [Math.sin(b), -Math.cos(b)];
  const at = (out: number, along: number): [number, number] => [x0 + (ox * out - oz * along) * unit, z0 + (oz * out + ox * along) * unit];
  const spots: ({ x: number; z: number; yaw: number; size: number } | null)[] = [];
  // Its houses look to the water.
  const face = Math.atan2(-ox, -oz);
  const lines = Array.from({ length: s.houses }, (_, c) => {
    const along = (c - (s.houses - 1) / 2) * 19;
    for (let out = 100; out < 2500; out += 8) if (stand(...at(out, along)) > 1.4 * unit) return { along, out };
    return null;
  });
  for (let i = 0; i < s.houses * s.rows; i++) {
    const [c, r] = [i % s.houses, Math.floor(i / s.houses)];
    const line = lines[c];
    // Lanes up from the water, gaps between, and fewer houses toward its ends and its back.
    const edge = Math.abs(c / (s.houses - 1) - 0.5) * 2;
    if (!line || c % 6 === 3 || hash(i, 71) < 0.08 + 0.4 * edge ** 3 + 0.05 * r) {
      spots.push(null);
      continue;
    }
    const [x, z] = at(line.out + 24 + r * 23 + (hash(i, 72) - 0.5) * 6, line.along + (hash(i, 73) - 0.5) * 5);
    spots.push({ x, z, yaw: face + (hash(i, 74) < 0.3 ? Math.PI / 2 : 0) + (hash(i, 75) - 0.5) * 0.16, size: 0.92 + 0.25 * hash(i, 76) });
  }
  if (s.temple) {
    const line = lines[Math.floor(s.houses * 0.62)];
    const p = line && at(line.out + 24 + s.rows * 23 + 34, line.along);
    spots.push(p ? { x: p[0], z: p[1], yaw: face, size: 0.5 } : null);
  }
  return spots;
}

/** The people on the ship's deck in each scene. */
export const ABOARD: Record<VoyageScene, Post[]> = {
  // They look out for the boat that brings the prisoners.
  // (Room is kept at the head of the ladder for those who come up it.)
  mira: crowd([...HELM.map((p) => ({ ...p, clip: undefined })), ...landing()], 20, (_, across) => (across > -1 ? LEFT : 0.6), 41).filter((p) => p.model !== ""),
  // Into the wind: heads down, looking ahead.
  // Four haul on the ropes of the yard.
  cnido: crowd([...HELM, ...three(4.6, 1.9, 0.3, ["look"]), { model: "centurion", along: 2.9, across: 2.3, face: 0.2 }, ...[-1.6, -2.7].flatMap((along) => [1, -1].map((s): Post => ({ model: "sailor", along, across: s * 1.9, face: 0, clip: "pull" })))], 20, () => 0.1, 43),
  // The cape goes by on her right; they look at it.
  salmone: crowd([...HELM, ...three(3.4, -2.75, RIGHT, ["point", undefined, "look"]), { model: "centurion", along: 5.6, across: -2.4, face: RIGHT }], 24, (_, across) => (across < 1.5 ? RIGHT : 0.4), 47),
  // Two men a side at each rope, all of them sailors: a townsman's mantle was
  // drawn out into wings as he bent to it. The travellers together aft of them.
  cauda: crowd(
    [
      ...HELM,
      ...ROPES.flatMap(({ z }) => [1, -1].flatMap((s) => [0, 1].map((k): Post => ({ model: "sailor", along: z + (k ? 0.42 : -0.42), across: s * (1.75 + k * 0.25), face: s * LEFT, clip: "pull" })))),
      ...three(-6.7, 1.2, 0.25, [undefined, undefined, "pray"]),
      { model: "centurion", along: -6.4, across: -1.3, face: 0, clip: "point" },
    ],
    7,
    () => 0,
    53,
  ),
  // At the rail toward the open sea, the shore behind them.
  siracusa: crowd([...three(2.9, -2.6, RIGHT, ["talk", undefined, undefined]), { model: "centurion", along: 5.2, across: -2.2, face: RIGHT }], 13, (_, across) => (across > 0 ? LEFT : -0.5), 59),
  regio: crowd([...HELM, ...NAMED.map((model, i): Post => ({ model, along: 5.4 - i * 0.2, across: [0.3, 1.5, -0.9][i], face: 0, clip: ["point", undefined, "look"][i] })), { model: "centurion", along: 3.6, across: 2, face: 0 }], 24, () => 0, 61),
};

/** The small boat between the ships at Mira and from the shore at Siracusa: who is in it. */
export const IN_BOAT: Partial<Record<VoyageScene, Post[]>> = {
  mira: [
    // Along her, not side by side: their names lay one over another.
    { model: "pablo", along: 1.3, across: 0.2, face: 0 },
    { model: "lucas", along: 0.15, across: -0.2, face: 0 },
    { model: "aristarco", along: 2.4, across: 0, face: 0 },
    { model: "centurion", along: -0.75, across: 0.35, face: 0 },
    { model: "soldier-rome", along: -1.6, across: -0.35, face: 0 },
    { model: "sailor", along: -2.4, across: 0.1, face: 0 },
  ],
  siracusa: [
    { model: "sailor", along: 1.4, across: 0, face: 0 },
    { model: "townsman", along: 0.3, across: 0.3, face: 0 },
    { model: "sailor", along: -1.6, across: 0, face: 0 },
  ],
};
/** The ship they came in from Cesarea, at Mira: a coaster, smaller; how many times the grain ship's size, and where she lies from her (metres ahead, to the left). */
export const COASTER = {
  size: 0.68,
  along: -14,
  across: 62,
  turn: 0.35,
  crew: [[2.8, 1], [1.7, -1.2], [-1, -1.5], [-2.4, -1.2], [-3.2, 0.8], [-4.4, -0.6]].map(([along, across], i): Post => ({ model: i % 3 === 1 ? "townsman" : "sailor", along, across, face: -1.9 })),
};
/** The way of the small boat, from the ship's middle (metres ahead, to the left), and when it goes. */
export const BOAT_WAY: Partial<Record<VoyageScene, { from: [number, number]; to: [number, number]; t: [number, number]; down: [number, number] }>> = {
  // Under sail nearly to the ship's side; it is in as she lies alongside.
  mira: { from: [-13, 50], to: [1.2, 5.6], t: [-3, 9.4], down: [7, 9.2] },
  // Alongside, her sail in, as the step ends (14 s: storyTimes.ts): what comes later never plays.
  siracusa: { from: [40, 80], to: [17, 9], t: [-4, 14], down: [11.4, 13.4] },
};

export const voyageCast = (s: VoyageScene) => ["merchant-ship", ...ABOARD[s].map((p) => p.model), ...(IN_BOAT[s] ? ["fishing-boat", ...IN_BOAT[s]!.map((p) => p.model)] : []), ...(s === "mira" ? ["merchant-ship", ...COASTER.crew.map((p) => p.model)] : []), ...(ON_SHORE[s] ? shoreModels(ON_SHORE[s]!) : [])];

/** Puts everyone aboard on her deck as she lies: `fore` and `left`, her axes in the world; `floor` the height of a point of her deck. */
export function man(list: ModelInstance[], from: number, posts: Post[], put: (o: ModelInstance, along: number, across: number, yaw: number) => void, has: (o: ModelInstance, clip: string) => boolean, yaw: number) {
  posts.forEach((p, i) => {
    const o = list[from + i];
    // The ship moves them: no walking on her deck.
    o.ride = true;
    put(o, p.along, p.across, yaw + p.face);
    o.clip = p.clip && has(o, p.clip) ? { name: p.clip, start: -i * 1.7 } : undefined;
  });
  return from + posts.length;
}
