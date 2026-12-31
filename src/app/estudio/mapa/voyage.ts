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
const ROPE_SIDES = 5;
/** How much of a rope is out when the share `k` of it has been passed: whole rows of its triangles, from her left side down under the keel and up the other. */
export const ropeOut = (count: number, k: number) => Math.round(k * ROPE_ROWS) * (count / ROPE_ROWS);
/** `n` ropes of `rows` rows in one mesh, to be laid by layRope. Their triangles are listed row by row, so that a draw range pays all of them out together. */
export function ropes(n: number, rows: number) {
  const g = new THREE.BufferGeometry();
  const ring = ROPE_SIDES + 1;
  for (const name of ["position", "normal"]) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(n * (rows + 1) * ring * 3), 3));
  const index: number[] = [];
  for (let r = 0; r < rows; r++)
    for (let k = 0; k < n; k++)
      for (let i = 0; i < ROPE_SIDES; i++) {
        const a = (k * (rows + 1) + r) * ring + i;
        index.push(a, a + 1, a + ring, a + 1, a + ring + 1, a + ring);
      }
  g.setIndex(index);
  g.userData.rows = rows;
  return g;
}
/** Lays the `k`th of them along `at` (0 to 1). */
export function layRope(g: THREE.BufferGeometry, k: number, radius: number, at: (u: number, out: THREE.Vector3) => THREE.Vector3) {
  const rows = g.userData.rows as number;
  const [position, normal] = [g.getAttribute("position"), g.getAttribute("normal")];
  const points = Array.from({ length: rows + 1 }, (_, r) => at(r / rows, new THREE.Vector3()));
  const along = new THREE.Vector3();
  const side = new THREE.Vector3(0.3, 0.2, 1);
  const up = new THREE.Vector3();
  for (let r = 0; r <= rows; r++) {
    along.copy(points[Math.min(rows, r + 1)]).sub(points[Math.max(0, r - 1)]).normalize();
    // Carried on from the row before, so that it never twists.
    side.addScaledVector(along, -side.dot(along)).normalize();
    up.crossVectors(along, side);
    for (let i = 0; i <= ROPE_SIDES; i++) {
      const a = (i / ROPE_SIDES) * Math.PI * 2;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      const [x, y, z] = [side.x * c + up.x * s, side.y * c + up.y * s, side.z * c + up.z * s];
      const v = (k * (rows + 1) + r) * (ROPE_SIDES + 1) + i;
      normal.setXYZ(v, x, y, z);
      position.setXYZ(v, points[r].x + x * radius, points[r].y + y * radius, points[r].z + z * radius);
    }
  }
  position.needsUpdate = normal.needsUpdate = true;
}
/** Where a cable comes in over her rail (metres out from her middle, up from the keel). */
const railOf = (i: number): [number, number] => [GIRTHS[i].half[GIRTHS[i].half.length - 1][1] - 0.3, 4.42];
/** The doubled cable round her hull, from rail to rail, in the ship's own metres (its middle at the keel); `slack` 0-1: how far it still hangs under her. */
export const cables = () => ropes(2, ROPE_ROWS);
export function layCables(g: THREE.BufferGeometry, i: number, slack: number) {
  const { z, half } = GIRTHS[i];
  const [x, y] = railOf(i);
  const side = (s: number) => [...half.map(([h, w]) => new THREE.Vector3(s * (w + 0.06) * (1 + 0.12 * slack * (1 - h / 4.05)), h - 0.7 * slack * (1 - h / 4.05), z)), new THREE.Vector3(s * (x + 0.14), y, z), new THREE.Vector3(s * x, y, z)];
  const curve = new THREE.CatmullRomCurve3([...side(-1).reverse(), ...side(1)], false, "catmullrom", 0.35);
  [-0.16, 0.16].forEach((dz, k) => layRope(g, k, 0.04, (u, out) => curve.getPoint(u, out).setZ(z + dz)));
}

/** The two men a side at each rope: how far from it along her, and how far out from her middle. */
const HAULERS = [0, 1].map((k) => ({ along: k ? 0.42 : -0.42, across: 1.75 + k * 0.25 }));
/** The hands of a sailor in the clip `pull`, a tenth of it apart: up from his feet and ahead of him (metres; measured on his own skeleton). */
const PULL = { seconds: 4.6667, up: [0.87, 0.88, 0.6, 0.33, 0.3, 0.33, 0.42, 0.6, 0.86, 0.9], ahead: [0.06, 0.06, 0.13, 0.24, 0.25, 0.23, 0.19, 0.12, 0.1, 0.07] };
const pulled = (row: number[], q: number) => {
  const i = Math.floor(q * 10);
  const k = q * 10 - i;
  return row[i % 10] * (1 - k) + row[(i + 1) % 10] * k;
};
/** What comes in over the rail at one rope: to each of the four men at it (her left side's, then her right's), through his hands, and its end in a coil on the deck. */
export const hauls = () => ropes(4, HAUL_ROWS);
const HAUL_ROWS = 72;
/** How much of the hauls is there: the left side's from the start, the right side's once the cable has come round to them. */
export function layHauls(g: THREE.BufferGeometry, i: number, t: number) {
  const { z } = GIRTHS[i];
  const [rx, ry] = railOf(i);
  const round = smoothstep(ROPES[i].from + 1.4, ROPES[i].from + 2, t);
  let k = 0;
  for (const s of [-1, 1])
    HAULERS.forEach(({ along, across }, m) => {
      const dir = Math.sign(along);
      // The same second of the clip as he has it (man()): their place in the list sets it.
      const post = HELM.length + i * 4 + (s > 0 ? 0 : 2) + m;
      const q = ((((t + post * 1.7) / PULL.seconds) % 1) + 1) % 1;
      const hand = new THREE.Vector3(across + pulled(PULL.ahead, q), WAIST + pulled(PULL.up, q), z + along);
      const rail = new THREE.Vector3(rx, ry, z + dir * 0.16);
      // So much rope between the rail and his hands: it sags as they near it, and swings with the ship.
      const span = rail.distanceTo(hand);
      const sag = Math.sqrt(Math.max(0.004, 0.375 * span * (1.86 - span))) * (1 + 0.12 * Math.sin(t * 3.1 + k * 2));
      const swing = 0.07 * Math.sin(t * 2.3 + k * 1.7);
      const drawn = s > 0 ? round : 1;
      layRope(g, k++, 0.028, (v, out) => {
        const u = v * drawn;
        if (u < 0.36) {
          const w = u / 0.36;
          out.lerpVectors(rail, hand, w);
          const hang = 4 * w * (1 - w);
          out.y = Math.max(WAIST + 0.05, out.y - sag * hang);
          out.z += swing * hang;
        } else {
          // Down past his knee, and round and round behind him, no turn quite on the last.
          const w = (u - 0.36) / 0.64;
          const a = w * 15.5;
          const wide = 0.3 + 0.06 * Math.sin(a * 0.63 + k * 2.1);
          const [cx, cz] = [across - 0.52, z + along + dir * 0.2];
          const fall = Math.min(1, w / 0.2);
          const ease = fall * fall * (3 - 2 * fall);
          out.set(cx + Math.cos(a) * wide, WAIST + 0.04 + 0.012 * a * 0.5, cz + dir * Math.sin(a) * wide * 0.85);
          out.x += (hand.x - out.x) * (1 - ease);
          out.z += (hand.z + dir * 0.12 * Math.sin(fall * Math.PI) - out.z) * (1 - ease);
          out.y += (hand.y - out.y) * (1 - fall) ** 1.6;
        }
        out.x *= s;
        return out;
      });
    });
}
const smoothstep = (a: number, b: number, t: number) => THREE.MathUtils.smoothstep(t, a, b);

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
      ...ROPES.flatMap(({ z }) => [1, -1].flatMap((s) => HAULERS.map(({ along, across }): Post => ({ model: "sailor", along: z + along, across: s * across, face: s * LEFT, clip: "pull" })))),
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
