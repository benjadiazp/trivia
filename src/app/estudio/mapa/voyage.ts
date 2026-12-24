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
import type { ModelInstance } from "./models";

export type VoyageScene = "mira" | "cnido" | "salmone" | "cauda" | "siracusa" | "regio";
export const VOYAGE_SCENES: VoyageScene[] = ["mira", "cnido", "salmone", "cauda", "siracusa", "regio"];
export const isVoyage = (s: string): s is VoyageScene => (VOYAGE_SCENES as string[]).includes(s);

/** Where a compass bearing points: as a facing (yaw), and as a wind's direction (water.ts SeaWeather). */
export const yawOf = (bearing: number) => Math.PI - THREE.MathUtils.degToRad(bearing);
export const windToward = (bearing: number) => THREE.MathUtils.degToRad(bearing - 90);

type Leg = {
  /** Where the ship is as the step opens: open water, in sight of the land. */
  at: [number, number];
  heading: number;
  /** Metres a second. */
  speed: number;
  /** How much of her mainsail is gathered up to its yard. */
  furled: number;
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
  // Working up to the cape against the north-westerlies of the season.
  cnido: { at: [36.6735, 27.374], heading: 285, speed: 1.2, furled: 0, wind: 12, toward: 135, hours: [[0, 8], [4.6, 17], [9.4, 13]], notes: [[1, 4.3, "Pasan los días con el viento en contra"]] },
  // Past the cape, southward, and round into the shelter of the island.
  salmone: { at: [35.314, 26.306], heading: 160, speed: 3, furled: 0, wind: 8, toward: 150, sea: 6, hours: [[0, 16.5]] },
  // To leeward of Cauda, driven on by the euroaquilón, a wind from the east-north-east (27:14).
  cauda: { at: [34.825, 24.0525], heading: 262, speed: 2.2, furled: 1, wind: 24, toward: 247, storm: 0.85, sea: 17, hours: [[0, 15]] },
  siracusa: { at: [37.0905, 15.299], heading: 350, speed: 0, furled: 1, wind: 2.5, toward: 60, hours: [[0, 9.5], [4.6, 16.8], [9.4, 8]], notes: [[0.6, 4.3, "Primer día"], [4.9, 9.1, "Segundo día"], [9.7, 13.4, "Tercer día"]] },
  // In from the strait, the land ahead.
  regio: { at: [38.108, 15.6235], heading: 62, speed: 3.4, furled: 0, wind: 7, toward: 40, hours: [[0, 9.5]] },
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
/** The ropes round her hull, each a doubled cable from rail to rail and in over it to the hands that haul it: in the ship's own metres, its middle at the keel. */
export function ropeGeometry(i: number) {
  const { z, half } = GIRTHS[i];
  const side = (s: number) => half.map(([y, x]) => new THREE.Vector3(s * (x + 0.07), y, z));
  // Over the rail and down to the hands at a man's waist.
  const inboard = (s: number) => [new THREE.Vector3(s * (half[half.length - 1][1] - 0.2), 4.4, z), new THREE.Vector3(s * 2.75, WAIST + 1.02, z), new THREE.Vector3(s * 1.7, WAIST + 0.9, z)];
  const points = [...inboard(-1).reverse(), ...side(-1).reverse(), ...side(1), ...inboard(1)];
  const cables = [-0.16, 0.16].map((dz) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => p.clone().setZ(p.z + dz)), false, "catmullrom", 0.2), 110, 0.065, 6));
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

/** The people on the ship's deck in each scene. */
export const ABOARD: Record<VoyageScene, Post[]> = {
  // They look out for the boat that brings the prisoners.
  mira: crowd([...HELM.map((p) => ({ ...p, clip: undefined }))], 20, (_, across) => (across > -1 ? LEFT : 0.6), 41),
  // Into the wind: heads down, looking ahead.
  cnido: crowd([...HELM, ...three(4.6, 1.9, 0.3, ["look"]), { model: "centurion", along: 2.9, across: 2.3, face: 0.2 }], 22, () => 0.1, 43),
  // The cape goes by on her right; they look at it.
  salmone: crowd([...HELM, ...three(3.4, -2.75, RIGHT, ["point", undefined, "look"]), { model: "centurion", along: 5.6, across: -2.4, face: RIGHT }], 24, (_, across) => (across < 1.5 ? RIGHT : 0.4), 47),
  // Two men a side at each rope; the travellers together aft of them.
  cauda: crowd(
    [
      ...HELM,
      ...ROPES.flatMap(({ z }) => [1, -1].flatMap((s) => [0, 1].map((k): Post => ({ model: k ? "townsman" : "sailor", along: z + (k ? 0.42 : -0.42), across: s * (1.75 + k * 0.25), face: s * LEFT, clip: "pull" })))),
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
    { model: "pablo", along: 0.45, across: 0.42, face: 0 },
    { model: "lucas", along: 0.45, across: -0.42, face: 0 },
    { model: "aristarco", along: 1.5, across: 0, face: 0 },
    { model: "centurion", along: -0.45, across: 0.4, face: 0 },
    { model: "soldier-rome", along: -1.4, across: -0.35, face: 0 },
    { model: "sailor", along: -2.3, across: 0.1, face: 0 },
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
export const BOAT_WAY: Partial<Record<VoyageScene, { from: [number, number]; to: [number, number]; t: [number, number] }>> = {
  mira: { from: [-13, 50], to: [2.5, 7.4], t: [-6, 14] },
  siracusa: { from: [30, 70], to: [8, 11], t: [-4, 16] },
};

export const voyageCast = (s: VoyageScene) => ["merchant-ship", ...ABOARD[s].map((p) => p.model), ...(IN_BOAT[s] ? ["fishing-boat", ...IN_BOAT[s]!.map((p) => p.model)] : []), ...(s === "mira" ? ["merchant-ship", ...COASTER.crew.map((p) => p.model)] : [])];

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
