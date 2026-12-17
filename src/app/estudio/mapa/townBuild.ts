// A town as it stood in a year, worked out from its plan (towns.json, or
// townPlan.ts for a place without one): its model copies, blocks, streets,
// walls, crowd and flocks. Kept apart from towns.ts, which shows them, so
// the towns' worker (towns.worker.ts) runs the very same code on a copy of
// the ground (townGround.ts) and hands the result over as typed arrays
// (packBuilt, unpackBuiltSteps): the main thread only makes the copies and
// uploads (plans/performance-assessment.md, package 3).
import * as THREE from "three";
import townData from "@/data/towns.json";
import siteData from "@/data/sites.json";
import HOUSE_SPOTS from "@/data/house-spots.json";
import DRESS_ZONES from "@/data/dress-zones.json";
import { KIND, type Instance, type Style } from "./cities";
import { METER, MODELS, type ModelInstance } from "./models";
import { PROCEDURAL, housesOf, type HouseStyle } from "./buildings";
import { cityProfile, dressOf, townStone, type CityProfile, type TownStone } from "./cityProfiles";
import { createCrowdSteps, crowdData, crowdFromData, type Crowd, type CrowdData, type Poi } from "./crowd";
import type { Pad } from "./pads";
import { exitRoad, joinNetwork, networkStats, pointGrid, pathFieldSteps, resample } from "./streets";
import { buildCityWall, gatesOnRing, wallSpec, type CityWall, type WallLine, type WallSpec } from "./cityWalls";
import { generatedPlan, growLanesSteps, guardOf, packHousesSteps } from "./townPlan";
import { cityRiver, type CityRiverPlan } from "./cityRiver";
import { wilsonFootprint } from "./monuments";

/** What building a town asks of the map (the ground, the roads, the pads): the main thread's, or the worker's copy. */
export type BuildContext = {
  project: (lat: number, lon: number) => [number, number];
  /** Ground height (world units, current relief) at a world position. */
  groundAt: (x: number, z: number) => number;
  /** The ground before pads level it (pads.ts): where the pads' heights come from. */
  baseGroundAt: (x: number, z: number) => number;
  /**
   * Levels the ground under a town's great buildings, at once: heights at
   * the current relief, `limit` in real metres. Gives back the pads as kept
   * (full relief), for the town to set again when it is shown again.
   */
  setPads: (id: string, pads: Pad[]) => Pad[];
  /** The highways of the year (world x, z lines) and a key that changes with them: the gates' roads join them. */
  roads: () => { key: string; list: [number, number][][] };
  /** Where each town is (its place on the map). */
  centerOf: (id: string) => LatLon | undefined;
  /** World x, z back to latitude and longitude. */
  unproject: (x: number, z: number) => LatLon;
  waterAt: (x: number, z: number) => boolean;
  /** People in one town at most (memory.ts BUDGET.crowd: the page's, a worker can't tell). */
  crowdCap: number;
};

// Gates: in walls of mud brick on a stone base (Jericó, Egypt, Mesopotamia)
// the Meshy city-gate model, made in that very style, set in a gap of its
// width at street height; in stone walls (Jerusalén's limestone, basalt,
// ashlar) gates built in code with the walls, two towers in the same stone
// and a passage at street height: there the model's red brick clashed and
// stood lower than the wall (both tried, 2026-12-09).
const GATE_MODEL_WIDTH = 16;
const gateModelFor = (spec: WallSpec) => spec.baseH > 0;

/** Each stretch of wall goes in its own moment, so the ring crumbles around: seconds after the start. */
export const fallDelay = (i: number) => ((((i * 2654435761) >>> 0) % 1000) / 1000) * 1.6;

export type LatLon = [number, number];
export type Building = {
  id: string;
  name: string;
  lat: number;
  lon: number;
  w: number;
  d: number;
  h: number;
  yaw: number;
  model?: string;
  fit?: boolean;
  /** Turned so its long side follows the plan, but not stretched (a building with towers). */
  along?: boolean;
  /** A fitted model's highest part (its tallest tower), when the plan's height is the walls'. */
  top?: number;
  flat?: boolean;
  /** Other buildings inside it stand on its top. */
  platform?: boolean;
  /** Its own outline (lat, lon corners), when it is no box: the temple mount's four corners. */
  polygon?: LatLon[];
  ruin?: boolean;
  from?: number;
  until?: number;
};
export type Era = {
  id: string;
  from: number;
  until: number;
  razed?: boolean;
  /** What happened to a city that is no more: its ruins, burned ruins, or nothing but scorched ground. */
  fate?: "ruins" | "burned" | "fire";
  walls: LatLon[];
  inner: { name: string; path: LatLon[]; from?: number }[];
  gates: { name: string; lat: number; lon: number }[];
  wallHouse?: { lat: number; lon: number };
  buildings: Building[];
  water: { id: string; name: string; lat: number; lon: number; w: number; d: number }[];
  /** The land's style of houses; Israelite (Canaanite before the conquest) if not given. */
  look?: { style: Style; israel: boolean };
  /** An open village (no walls), or a camp of tents. */
  open?: "village" | "camp";
  /** How the streets run: lanes in a grid (the default), or grown street by street (townPlan.ts). */
  layout?: "grid" | "organic";
  /** A generated town's well (at its spring or water) and threshing floor (on the highest open ground). */
  well?: LatLon;
  threshing?: LatLon;
  /** A river through the town (Babilonia): no houses, streets or walls on it (cityRiver.ts). */
  river?: CityRiverPlan;
};
export const TOWNS = (townData as unknown as { towns: { id: string; eras: Era[] }[] }).towns;
// Great buildings of the towns not researched in full (sites.json: the
// temple of Ártemis at Éfeso, the Parthenon...), where they really stood.
const SITES = (siteData as unknown as { sites: Record<string, Building[]> }).sites;

export const REAL_TOWNS = new Set(TOWNS.map((t) => t.id));


/** A place without a researched plan: it gets a walled town in its land's style. */
export type TownPlace = { id: string; lat: number; lon: number; from?: number; until?: number; size: number; style: Style; israel: boolean; open?: "village" | "camp"; fate?: "ruins" | "burned" | "fire" };

/** The houses a town has in a year: Israel's own after the conquest, its neighbours' theirs. */
function housesFor(era: Era, year: number, profile: CityProfile): string[] {
  const look = era.look ?? { style: "levant" as Style, israel: true };
  const style: HouseStyle =
    look.style === "classical"
      ? "classical"
      : look.style === "egypt"
        ? "egypt"
        : look.style === "mesopotamia"
          ? "mesopotamia"
          : look.israel && year >= -1473
            ? (profile.houses ?? "israelite")
            : "canaanite";
  return housesOf(style);
}

/** A town for a place with no researched plan, in a year (townPlan.ts). */
export function generatedEra(p: TownPlace, year: number, ctx: BuildContext): { era: Era; center: [number, number]; radius: number } {
  const plan = generatedPlan(p, year, ctx);
  return {
    era: { ...plan.era, from: p.from ?? -100000, until: p.until ?? 100000, inner: [], buildings: SITES[p.id] ?? [], water: [] },
    center: plan.center,
    radius: plan.radius,
  };
}

// Researched towns in the years they lay in ruins (their plans stop then):
// Jericó burned by Josué until Hiel rebuilt it (Josué 6:24; 1 Reyes 16:34);
// Jerusalén after the Romans destroyed it in 70 (Lucas 19:43, 44).
export const RUINED: Record<string, { from: number; until: number; fate: "ruins" | "burned" }[]> = {
  jerico: [{ from: -1472, until: -940, fate: "burned" }],
  jerusalen: [{ from: 70, until: 100000, fate: "burned" }],
};

/**
 * A small random generator, so a town is always built the same way. Its
 * state can be read and set: a town built in the worker hands it over, and
 * its crowd goes on drawing from where the build left off.
 */
export type Seeded = (() => number) & { state: () => number };
export const seeded = (text: string, from?: number): Seeded => {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  if (from != null) h = from;
  const r = (() => ((h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)) >>> 0) / 4294967296) as Seeded;
  r.state = () => h;
  return r;
};

export const inside = (x: number, z: number, poly: [number, number][]) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    // Read by index: destructuring makes garbage where this runs each frame (the walkers).
    const xi = poly[i][0];
    const zi = poly[i][1];
    const xj = poly[j][0];
    const zj = poly[j][1];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
};
const distToSegment = (x: number, z: number, [x0, z0]: [number, number], [x1, z1]: [number, number]) => {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const t = Math.max(0, Math.min(1, ((x - x0) * dx + (z - z0) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - x0 - dx * t, z - z0 - dz * t);
};

// The research gives a bearing (degrees from north, clockwise) for where a
// front faces; models face +Z, and north is -Z on the map.
const yawOfBearing = (deg: number) => Math.PI - (deg * Math.PI) / 180;

// --- Standing on the ground --------------------------------------------------
// A thing is set on the ground by sampling it over its footprint, not only
// at its centre: on a slope one side of a house would float and the other
// sink into the hill.
//
// - Buildings (houses, walls, towers, great buildings) stand with their
//   floor at the uphill side, sunk into it at most `BURY`, and a footing of
//   stone the colour of the land's building stone fills down to the ground
//   on the downhill side (Perspicacia «Casa»: houses on stone foundations;
//   towns on slopes were built on terraces).
// - A gate's passage is at the ground where the street goes through it.
// - Low things lying on the ground (carts, threshing floors, folds, wine
//   presses, rubble) lean a little with the slope; others stand upright,
//   a little into the ground.
// - People and animals stand where their feet are (they move).
const BUILT = /^(house-(?!shell)|rahab-house|wall-section|wall-tower|city-gate|antonia$|palacio-|portico-|casa-bosque|templo-|temple-(?!altar|molten)|tabernacle|ziggurat|ishtar-gate|parthenon|artemis-temple|roman-theatre|aqueduct|lighthouse)/;
const LEANS = /^(cart|threshing-floor|sheepfold|wine-press|woodpile|rubble|wall-stub|house-shell|tent$)/;
const PROPS = new Set([...Object.keys(PROCEDURAL), "tent", "temple-altar", "temple-molten-sea", "chariot-egypt", "fishing-boat"]);
// A building's uphill side may be sunk this much before its floor rises (m).
const BURY = 0.7;
// No footing under a drop smaller than this (m): it wouldn't show.
const FOOTING_MIN = 0.35;

// Each modelled house its own proportions, so a street of the same few
// Meshy houses doesn't repeat them exactly: a little narrower or deeper,
// lower or a storey's parapet taller. Picked by a hash of the house's
// place, never by the town's seeded draws (those would move every house
// after it, and the ground levelled under them). It never grows past the
// circle the packing kept for it (townPlan.ts packHouses), nor deeper
// toward its street. ?variar=0: the houses as modelled, to compare.
// (The towns' worker is told by towns.ts: it can't see the page's address.)
let VARY = typeof window === "undefined" || new URLSearchParams(location.search).get("variar") !== "0";
export const setHouseVariety = (on: boolean) => (VARY = on);
const MODELLED_HOUSE = /^house-[a-z]+-m\d+$/;
export function hashOf(x: number, z: number, salt = 0) {
  let h = Math.imul(Math.round(x * 1e5) + salt * 7919, 73856093) ^ Math.imul(Math.round(z * 1e5), 19349663);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}
// What a household leaves on its roof and in its yard, on the flat open
// spots measured on each house model (scripts/models/house-roofs.mjs):
// clothes drying, flax laid out (Josué 2:6), figs on a mat, a shelter of
// branches (Nehemías 8:16), jars; the oven, the hand mill, firewood, a
// loom below. Picked by the house's place, as its shape.
type Extra = { model: string | string[]; roof?: boolean; yard?: boolean; weight: number; size?: number; thin?: boolean };
const EXTRAS: Extra[] = [
  { model: ["laundry-0", "laundry-1", "laundry-2"], roof: true, yard: true, weight: 3, size: 0.8, thin: true },
  { model: "roof-shade", roof: true, weight: 2, size: 0.75 },
  { model: "drying-flax", roof: true, weight: 1.5, size: 0.75 },
  { model: ["drying-mat-0", "drying-mat-1", "drying-mat-2"], roof: true, weight: 1.3, size: 0.8 },
  // (Smaller than the market's: a household's few.)
  { model: "jars", roof: true, yard: true, weight: 0.3, size: 0.65 },
  { model: "bread-oven", yard: true, weight: 3, size: 0.85 },
  { model: "hand-mill", yard: true, weight: 2 },
  { model: "woodpile", yard: true, weight: 1.5, size: 0.6 },
  { model: "loom", yard: true, weight: 1 },
];
// The level ground a thing needs round its middle (metres): turned any of
// four ways at up to 1.1 its size, its corners must stay on it (a line
// only its length: it is thin).
const roomFor = (e: Extra) => {
  const ids = Array.isArray(e.model) ? e.model : [e.model];
  return Math.max(...ids.map((id) => {
    const [w, , d] = MODELS[id]?.meters ?? [1, 1, 1];
    return ((e.thin ? Math.max(w, d) : Math.hypot(w, d)) / 2) * (e.size ?? 1) * 1.1;
  }));
};
let rooms: Map<Extra, number> | undefined;
export function houseExtras(house: ModelInstance): ModelInstance[] {
  const spots = (HOUSE_SPOTS as Record<string, number[][]>)[house.model];
  if (!VARY || !spots || !house.varied) return [];
  const [sx, sy, sz] = house.stretch ?? [1, 1, 1];
  const { x: hx, z: hz } = house.position;
  const k = house.scale * METER;
  const c = Math.cos(house.yaw);
  const s = Math.sin(house.yaw);
  const out: ModelInstance[] = [];
  const used = new Set<Extra>();
  // The spots in an order of the house's own, at most three things.
  const order = spots.map((sp, i) => ({ sp, key: hashOf(hx, hz, 10 + i) })).sort((a, b) => a.key - b.key);
  for (const [n, { sp }] of order.entries()) {
    if (out.length >= 3) break;
    const [x, z, y, r] = sp;
    const roof = y > 1;
    const room = r * house.scale * Math.min(sx, sz);
    rooms ??= new Map(EXTRAS.map((e) => [e, roomFor(e)]));
    const fits = EXTRAS.filter((e) => !used.has(e) && (roof ? e.roof : e.yard) && rooms!.get(e)! <= room);
    if (!fits.length) continue;
    // Half the spots are left bare; the rest get one of what fits, the
    // commoner things more often.
    if (hashOf(hx, hz, 50 + n) > 0.5) continue;
    let pick = hashOf(hx, hz, 30 + n) * fits.reduce((a, f) => a + f.weight, 0);
    const e = fits.find((f) => (pick -= f.weight) < 0) ?? fits[fits.length - 1];
    used.add(e);
    const id = Array.isArray(e.model) ? e.model[Math.floor(hashOf(hx, hz, 70 + n) * e.model.length)] : e.model;
    const lx = x * k * sx;
    const lz = z * k * sz;
    out.push({
      model: id,
      position: new THREE.Vector3(hx + c * lx + s * lz, house.position.y + y * k * sy, hz - s * lx + c * lz),
      // Square with the house, any of its four ways, a little off.
      yaw: house.yaw + Math.floor(hashOf(hx, hz, 90 + n) * 4) * (Math.PI / 2) + (hashOf(hx, hz, 110 + n) - 0.5) * 0.3,
      scale: (e.size ?? 1) * (0.9 + hashOf(hx, hz, 130 + n) * 0.2),
    });
  }
  return out;
}

export function houseShape(kind: string, x: number, z: number): [number, number, number] | undefined {
  if (!VARY || !MODELLED_HOUSE.test(kind)) return undefined;
  const m = MODELS[kind]?.meters;
  if (!m) return undefined;
  // Across up to the house's longer side (still in its circle), depth only less.
  const wide = Math.min(1.18, Math.max(m[0], m[2]) / m[0]);
  const sx = 0.86 + hashOf(x, z, 1) * (wide - 0.86);
  const sz = 0.86 + hashOf(x, z, 2) * 0.14;
  const sy = 0.88 + hashOf(x, z, 3) * 0.3;
  return [sx, sy, sz];
}
/** The stone a footing is built of, by what stands on it. */
// The footings in the town's own stone where its land has one (cityProfiles.ts
// townStone, as its walls), else by the house's style (row 2).
const LAND_FOOTING: Partial<Record<TownStone, string>> = { basalt: "#57524c", coast: "#a3957a", marble: "#cfc6b3", ashlar: "#c4baa5" };
const footingColor = (model: string, land: TownStone | null = null) =>
  land && LAND_FOOTING[land] && !model.startsWith("house-egy") && !model.startsWith("house-mes")
    ? LAND_FOOTING[land]!
    : model.startsWith("house-bas")
    ? "#57524c" // Galilee's basalt
    : model.startsWith("house-egy") || model.startsWith("house-mes")
      ? "#a08b6c" // a rubble base under mud brick
      : model.startsWith("house-cla")
        ? "#cfc6b3"
        : model.startsWith("house-jud") || /^(antonia|palacio-|portico-|casa-|templo-|temple-)/.test(model)
          ? "#bfb193" // Judea's limestone
          : "#b3a07e"; // fieldstone
/** Ground samples over a footprint (half sizes hw, hd, turned by yaw): n×n points, corners and edges included. */
function sampleFootprint(ground: (x: number, z: number) => number, x: number, z: number, yaw: number, hw: number, hd: number, n: number) {
  let min = Infinity;
  let max = -Infinity;
  let sum = 0;
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      const lx = (i / (n - 1) - 0.5) * 2 * hw;
      const lz = (j / (n - 1) - 0.5) * 2 * hd;
      const y = ground(x + lx * c + lz * s, z - lx * s + lz * c);
      min = Math.min(min, y);
      max = Math.max(max, y);
      sum += y;
    }
  return { min, max, mean: sum / (n * n) };
}
/** Points across a footprint: 3×3 for a house, a point every ~15 m for a great building. */
const samplesFor = (hw: number, hd: number) => Math.min(12, Math.max(3, Math.ceil((2 * Math.max(hw, hd)) / (15 * METER)) + 1));

/** One town in one era: its model copies and its blocks (built on the current ground). */
export type Street = { points: [number, number][]; width: number };
export type Walker = {
  inst: ModelInstance;
  heading: number;
  speed: number;
  poly: [number, number][] | null;
  home: [number, number];
  range: number;
  wait: number;
  /** On a street: which one, how far along it (in points), which way, and how far off its middle. */
  street?: number;
  at?: number;
  dir?: number;
  side?: number;
};
export type Taken = { x: number; z: number; hw: number; hd: number; yaw: number };
/** A platform, court or step people stand on: its box and how high its top stands over the ground under its middle. */
export type Raised = { x: number; z: number; w: number; d: number; yaw: number; top: number; c: number; s: number; over: number; /** Its outline in its own frame (world units, x z pairs), when it is no box. */ shape?: number[] };

/**
 * Whether a point in a platform's own frame is inside its outline (convex,
 * either way round), or within `pad` of it.
 */
export function inShape(lx: number, lz: number, shape: number[], pad = 0) {
  const n = shape.length / 2;
  let area = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    area += shape[i * 2] * shape[j * 2 + 1] - shape[j * 2] * shape[i * 2 + 1];
  }
  const sign = area > 0 ? 1 : -1;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const ex = shape[j * 2] - shape[i * 2];
    const ez = shape[j * 2 + 1] - shape[i * 2 + 1];
    // How far inside this edge (positive inside).
    const d = (sign * (ex * (lz - shape[i * 2 + 1]) - ez * (lx - shape[i * 2]))) / (Math.hypot(ex, ez) || 1);
    if (d < -pad) return false;
  }
  return true;
}
export type Built = { paving: string; paved: boolean; padsIn: Pad[]; raised: Raised[]; randomState: number; noWall: boolean; taken: Taken[]; surfaceAt: (x: number, z: number) => number; pads: Pad[]; houseGrid: ReturnType<typeof pointGrid>; exits: Street[]; network: ReturnType<typeof networkStats> | null; open?: "village" | "camp"; razed: boolean; id: string; modelOff: number[]; blockOff: number[]; key: string; epoch: number; exact: boolean; center: [number, number]; models: ModelInstance[]; blocks: Instance[]; wallHouse?: ModelInstance; wall: CityWall | null; wallModels: { inst: ModelInstance; delay: number }[]; walkers: Walker[]; houses: [number, number][]; streets: Street[]; poly: [number, number][] | null; crowd?: Crowd };

/**
 * A town as it stood in a year, built in steps (each `yield` a few
 * milliseconds at most for Jerusalén on a phone): the frame budget
 * (frameWork.ts) runs them between frames, so a town is no longer one lump of
 * 0.3–0.7 s on the main thread.
 */
export function* buildEraSteps(townId: string, era: Era, year: number, outerCtx: BuildContext, skipWall = false): Generator<unknown, Built, undefined> {
  // A river through the town (Babilonia) is water for everything built here;
  // the ground's data there is too coarse to know it (cityRiver.ts).
  const river = era.river ? cityRiver(era.river, era.walls, outerCtx.project) : null;
  const ctx: BuildContext = river ? { ...outerCtx, waterAt: (x, z) => outerCtx.waterAt(x, z) || river.wetAt(x, z) } : outerCtx;
  const random = seeded(`${townId}/${era.id}`);
  const look = era.look ?? { style: "levant" as Style, israel: true };
  const profile = cityProfile(townId, year, look.style, look.israel, era.open);
  // The town's stone and its streets (row 2): the Greek and Roman towns'
  // streets paved with slabs of their stone; elsewhere packed earth, as
  // Jerusalén's were (plans/research/jerusalem.md §4: unpaved), darker on
  // Galilee's basalt soil, the silt's colour in Egypt and Mesopotamia.
  const land = townStone(townId, look.style);
  const paved = look.style === "classical";
  const paving = paved
    ? land === "marble"
      ? "#bdb5a5"
      : "#a49a86"
    : land === "basalt"
      ? "#6e6558"
      : look.style === "egypt" || look.style === "mesopotamia"
        ? "#9a8566"
        : "#8f7a5a";
  const models: ModelInstance[] = [];
  const blocks: Instance[] = [];
  let wallHouse: ModelInstance | undefined;
  // Platforms (the temple mount): what stands inside them stands on their top.
  const platforms: { x: number; z: number; w: number; d: number; yaw: number; top: number; shape?: number[] }[] = [];
  const ground = (x: number, z: number) => {
    let y = ctx.groundAt(x, z);
    for (const p of platforms) {
      const dx = x - p.x;
      const dz = z - p.z;
      const lx = dx * Math.cos(p.yaw) - dz * Math.sin(p.yaw);
      const lz = dx * Math.sin(p.yaw) + dz * Math.cos(p.yaw);
      if (p.shape ? inShape(lx, lz, p.shape) : Math.abs(lx) < p.w / 2 && Math.abs(lz) < p.d / 2) y = Math.max(y, p.top);
    }
    return y;
  };
  // A platform's outline in its own frame (world units), from its corners.
  const shapeOf = (b: Building, x: number, z: number, yaw: number) =>
    b.polygon?.flatMap(([lat, lon]) => {
      const [px, pz] = ctx.project(lat, lon);
      const dx = px - x;
      const dz = pz - z;
      return [dx * Math.cos(yaw) - dz * Math.sin(yaw), dx * Math.sin(yaw) + dz * Math.cos(yaw)];
    });
  const exists = (b: { from?: number; until?: number }) => (b.from == null || year >= b.from) && (b.until == null || year < b.until);
  // Stone footings under the buildings on slopes (blocks, drawn many at once).
  const footing = (inst: ModelInstance, w: number, d: number, bottom: number, top: number) => {
    blocks.push({ part: "box", x: inst.position.x, z: inst.position.z, y: bottom - 0.3 * METER, w, h: top - bottom + 0.3 * METER, d, yaw: inst.yaw, color: footingColor(inst.model, land), kind: KIND.footing });
  };
  const model = (id: string, x: number, z: number, yaw: number, scale = 1, stretch?: [number, number, number]) => {
    // A generic person (one of a handful of models, in every crowd) of
    // their own height: within 6% either way, about the spread of a
    // people's heights; their clothes vary in the shader (webgpu/dress.ts).
    if (VARY && id in DRESS_ZONES && scale === 1) scale = 0.94 + 0.12 * hashOf(x, z, 7);
    const own = stretch ? undefined : houseShape(id, x, z);
    if (own) stretch = own;
    const inst: ModelInstance = { model: id, position: new THREE.Vector3(x, 0, z), yaw, scale, stretch };
    if (own) inst.varied = true;
    const m = MODELS[id]?.meters;
    const built = m && BUILT.test(id);
    if (!m || (!built && !PROPS.has(id))) {
      inst.position.y = ground(x, z);
    } else {
      const k = scale * METER;
      const hw = (m[0] * k * (stretch?.[0] ?? 1)) / 2;
      const hd = (m[2] * k * (stretch?.[2] ?? 1)) / 2;
      const f = sampleFootprint(ground, x, z, yaw, hw, hd, samplesFor(hw, hd));
      if (built) {
        // The floor at the uphill side, sunk into it a little (a gate: at the
        // street going through it); a footing down to the lowest ground.
        const big = Math.max(hw, hd) > 20 * METER;
        const floor = id === "city-gate" ? ground(x, z) : Math.max(f.mean, f.max - (big ? 1.5 : BURY) * METER);
        inst.position.y = floor - 0.1 * METER;
        if (floor - f.min > FOOTING_MIN * METER) footing(inst, hw * 2 * 0.93, hd * 2 * 0.93, f.min, inst.position.y + 0.15 * METER);
      } else if (LEANS.test(id)) {
        // Leaning with the ground under it, a little at most.
        const c = Math.cos(yaw);
        const s = Math.sin(yaw);
        const gx = (ground(x + hw * c, z - hw * s) - ground(x - hw * c, z + hw * s)) / (2 * hw || 1);
        const gz = (ground(x + hd * s, z + hd * c) - ground(x - hd * s, z - hd * c)) / (2 * hd || 1);
        const lim = 0.2;
        inst.tilt = [Math.max(-lim, Math.min(lim, -Math.atan(gz))), Math.max(-lim, Math.min(lim, Math.atan(gx)))];
        inst.position.y = f.mean - 0.05 * METER;
      } else {
        inst.position.y = f.min + (f.max - f.min) * 0.4 - 0.05 * METER;
      }
    }
    models.push(inst);
    if (own) models.push(...houseExtras(inst));
    return inst;
  };
  // The ground levelled under the great buildings (pads.ts), before anything
  // is set on it: each at the mean height of the hill under it, the
  // biggest first, and none for what stands on a bigger one (or on a
  // platform: the temple mount is built up to its own top).
  const pads: Pad[] = [];
  const onPad = (x: number, z: number) =>
    pads.some((p) => {
      const dx = x - p.x;
      const dz = z - p.z;
      return Math.abs(dx * Math.cos(p.yaw) - dz * Math.sin(p.yaw)) < p.hw && Math.abs(dx * Math.sin(p.yaw) + dz * Math.cos(p.yaw)) < p.hd;
    });
  const platformBoxes = era.buildings
    .filter((b) => b.platform && exists(b))
    .map((b) => {
      const c = ctx.project(b.lat, b.lon);
      const yaw = yawOfBearing(b.yaw);
      return { c, hw: (b.w * METER) / 2, hd: (b.d * METER) / 2, yaw, shape: shapeOf(b, c[0], c[1], yaw) };
    });
  /** Whether a point is on a platform (within `pad` of its edge). */
  const onPlatform = (x: number, z: number, pad = 0) =>
    platformBoxes.some(({ c: [px, pz], hw, hd, yaw, shape }) => {
      const dx = x - px;
      const dz = z - pz;
      const lx = dx * Math.cos(yaw) - dz * Math.sin(yaw);
      const lz = dx * Math.sin(yaw) + dz * Math.cos(yaw);
      return shape ? inShape(lx, lz, shape, pad) : Math.abs(lx) < hw + pad && Math.abs(lz) < hd + pad;
    });
  for (const b of [...era.buildings].sort((a, c) => c.w * c.d - a.w * a.d)) {
    // Some tens of metres across at least: the ground's mesh has a vertex every 30 m.
    // (By the short side: a long narrow wall or stair follows the hill.)
    if (!exists(b) || b.platform || b.ruin || Math.min(b.w, b.d) < 20) continue;
    const [x, z] = ctx.project(b.lat, b.lon);
    if (onPlatform(x, z) || onPad(x, z)) continue;
    const yaw = yawOfBearing(b.yaw);
    const hw = (b.w * METER) / 2;
    const hd = (b.d * METER) / 2;
    const f = sampleFootprint(ctx.baseGroundAt, x, z, yaw, hw, hd, samplesFor(hw, hd));
    // Flat a little beyond its walls (a cell of the mesh corner to corner),
    // back to the hill over two more.
    pads.push({ x, z, hw, hd, yaw, y: f.mean, flat: 30 * METER, ramp: 60 * METER, limit: 12 });
  }
  const kept = ctx.setPads(townId, pads);
  const poly = era.walls.length ? era.walls.map(([lat, lon]) => ctx.project(lat, lon)) : null;
  const [cx, cz] = poly
    ? [poly.reduce((a, p) => a + p[0], 0) / poly.length, poly.reduce((a, p) => a + p[1], 0) / poly.length]
    : ctx.project(...(ctx.centerOf(townId) ?? [0, 0]));

  // The walls (cityWalls.ts): planned here, built once the streets are laid
  // (a street through an inner wall makes a gate in it).
  const walled = !!poly && !era.open && !era.fate;
  const radius0 = poly ? Math.max(...poly.map(([x, z]) => Math.hypot(x - cx, z - cz))) / METER : 0;
  const spec = wallSpec({ town: townId, era: era.id, style: look.style, basalt: profile.houses === "basalt", judean: profile.houses === "judean", radius: radius0 });
  const half = spec.thick / 2;
  const gateModel = gateModelFor(spec);
  const planGatePoints = era.gates.map((g) => ctx.project(g.lat, g.lon));
  // Where each gate of the ring stands and its way out, square to the wall.
  const gateSpots = walled ? gatesOnRing(poly!, planGatePoints, spec, gateModel ? GATE_MODEL_WIDTH : 0) : [];
  // The plan's gates not on the ring: an inner wall's own.
  const ringGates = new Set(gateSpots.map((g) => g.index));
  const innerPlanGates = planGatePoints.filter((_, i) => !ringGates.has(i));
  const innerLines = era.inner.filter(exists).map((w) => w.path.map(([lat, lon]) => ctx.project(lat, lon)));
  // The inner walls' gates where the streets go through them.
  const innerGates: [number, number][][] = innerLines.map(() => []);
  yield "1";
  // A gate that opens onto the temple mount leads into its courts, not to a street.
  const platformGate = (g: { x: number; z: number; out: [number, number] }) => {
    const d = (half + 8) * METER;
    return onPlatform(g.x - g.out[0] * d, g.z - g.out[1] * d);
  };

  // The buildings, where and as large as the maps show them.
  // Where the great buildings and pools stand: their footprints, turned as they are.
  const taken: Taken[] = [];
  const inTaken = (x: number, z: number, d = 0) =>
    taken.some((t) => {
      const dx = x - t.x;
      const dz = z - t.z;
      if (Math.abs(dx) > t.hw + t.hd + d || Math.abs(dz) > t.hw + t.hd + d) return false;
      return Math.abs(dx * Math.cos(t.yaw) - dz * Math.sin(t.yaw)) < t.hw + d && Math.abs(dx * Math.sin(t.yaw) + dz * Math.cos(t.yaw)) < t.hd + d;
    });
  for (const b of [...era.buildings].sort((a, c) => Number(!!c.platform) - Number(!!a.platform))) {
    if (!exists(b)) continue;
    const [x, z] = ctx.project(b.lat, b.lon);
    const yaw = yawOfBearing(b.yaw);
    const shape = b.platform ? shapeOf(b, x, z, yaw) : undefined;
    // Kept from the houses: its footprint (a platform's outline's box), and
    // on the temple mount Wilson's bridge, whose arches stand over the
    // Tiropeón (monuments.ts).
    const keep = (x0: number, z0: number, x1: number, z1: number) => {
      const mx = (x0 + x1) / 2;
      const mz = (z0 + z1) / 2;
      taken.push({ x: x + mx * Math.cos(yaw) + mz * Math.sin(yaw), z: z - mx * Math.sin(yaw) + mz * Math.cos(yaw), hw: Math.abs(x1 - x0) / 2, hd: Math.abs(z1 - z0) / 2, yaw });
    };
    if (shape) {
      const xs = shape.filter((_, i) => i % 2 === 0);
      const zs = shape.filter((_, i) => i % 2 === 1);
      keep(Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs));
    } else taken.push({ x, z, hw: (b.w * METER) / 2, hd: (b.d * METER) / 2, yaw });
    if (b.id === "monte-templo") {
      const w = wilsonFootprint(b.h, shape?.map((v) => v / METER));
      keep((w.x0 - 2) * METER, w.z0 * METER, (w.x1 + 2) * METER, w.z1 * METER);
    }
    if (b.model) {
      const m = MODELS[b.model].meters;
      // Fitted: as wide and deep as the maps say, as tall as the text says.
      // A modelled building whose long side runs the other way is turned a
      // quarter round rather than squashed into the plan (`along`: turned
      // so, but kept in its own proportions, towers and all).
      const turn = (b.fit || b.along) && b.w !== b.d && b.w > b.d !== m[0] > m[2];
      const [w, d] = turn ? [b.d, b.w] : [b.w, b.d];
      const stretch: [number, number, number] | undefined = b.fit ? [w / m[0], (b.top ?? (b.h || m[1])) / m[1], d / m[2]] : undefined;
      model(b.model, x, z, yaw + (turn ? Math.PI / 2 : 0), 1, stretch);
      continue;
    }
    // On a slope a building stands on a base: from the lowest ground under
    // it up to the highest (sampled across it, not only at its corners, so
    // no rise in the middle comes through its floor).
    const hw = (b.w * METER) / 2;
    const hd = (b.d * METER) / 2;
    const { min: low, max: high } = sampleFootprint(ground, x, z, yaw, hw, hd, samplesFor(hw, hd));
    const h = (b.flat ? 0.6 : b.ruin ? Math.min(b.h, 3) : b.h) * METER + (high - low);
    if (b.flat) {
      // Courts, stairs and paved ways follow the ground: cut along their
      // length into steps no higher than a stair's rise, each on the ground
      // under it (a single slab over a slope floated above its low end,
      // with people walking under its edge). Each step is a surface people
      // stand on.
      const long = b.d >= b.w;
      const L = (long ? b.d : b.w) * METER;
      const n = Math.max(1, Math.min(Math.ceil((high - low) / (0.3 * METER)), Math.floor(L / (1.2 * METER)), 160));
      const sw = long ? b.w * METER : L / n;
      const sd = long ? L / n : b.d * METER;
      for (let i = 0; i < n; i++) {
        const t = -L / 2 + ((i + 0.5) * L) / n;
        const [lx, lz] = long ? [0, t] : [t, 0];
        const sx = x + lx * Math.cos(yaw) + lz * Math.sin(yaw);
        const sz = z - lx * Math.sin(yaw) + lz * Math.cos(yaw);
        const f = sampleFootprint(ground, sx, sz, yaw, sw / 2, sd / 2, 3);
        const top = f.max + 0.15 * METER;
        blocks.push({ part: "box", x: sx, z: sz, y: f.min - 0.5 * METER, w: sw, h: top - f.min + 0.5 * METER, d: sd, yaw, color: "#d9d1c0", kind: KIND.plain, monument: { id: b.id, height: 0.15, slope: 0 } });
        platforms.push({ x: sx, z: sz, w: sw, d: sd, yaw, top });
      }
      continue;
    }
    if (b.platform) platforms.push({ x, z, w: b.w * METER, d: b.d * METER, yaw, top: low + h - 0.5 * METER, shape });
    blocks.push({
      part: "box",
      x,
      z,
      y: low - 0.5 * METER,
      w: b.w * METER,
      h,
      d: b.d * METER,
      yaw,
      color: b.ruin ? "#8f8170" : b.flat ? "#d9d1c0" : "#e6dfcf",
      kind: b.flat ? KIND.plain : b.ruin ? KIND.wall : KIND.ashlar,
      monument: { id: b.id, height: b.flat ? b.h : b.ruin ? Math.min(b.h, 3) : b.h, slope: (high - low) / METER, ...(shape ? { shape: shape.map((v) => Math.round((v / METER) * 10) / 10) } : {}) },
    });
  }
  yield "2";
  for (const w of era.water) {
    const [x, z] = ctx.project(w.lat, w.lon);
    taken.push({ x, z, hw: (w.w * METER) / 2, hd: (w.d * METER) / 2, yaw: 0 });
    blocks.push({ part: "box", x, z, y: ground(x, z) - 0.4 * METER, w: w.w * METER, h: 0.6 * METER, d: w.d * METER, yaw: 0, color: "#3f7f95" });
  }

  // Streets and houses (Perspicacia «Calle», «Casa»): a main street from
  // each gate to the market or the middle of the town, round the great
  // buildings; lanes parallel to the first one, with cross streets, all
  // joined into one network (streets.ts); outside each gate, a road on to
  // the nearest highway. The houses stand in back-to-back rows between the
  // lanes, their doors on the street (a dense town of the time).
  const streets: Street[] = [];
  const exits: Street[] = [];
  const houses: [number, number][] = [];
  let network: ReturnType<typeof networkStats> | null = null;
  // The gates and their way out: the walls' gate pieces, or for an open
  // town the plan's gates, outward from its middle.
  const gateWays = (
    walled
      ? gateSpots.map((g) => ({ x: g.x, z: g.z, out: g.out }))
      : era.gates.map((g) => {
          const [x, z] = ctx.project(g.lat, g.lon);
          const len = Math.hypot(x - cx, z - cz) || 1;
          return { x, z, out: [(x - cx) / len, (z - cz) / len] };
        })
  ) as { x: number; z: number; out: [number, number] }[];
  // The market: in the square inside the main gate (Nehemías 8:1), or the
  // agora or forum in the middle of a Greek or Roman city.
  const planGates = era.open ? [] : era.gates.map((g) => ctx.project(g.lat, g.lon));
  const [mx, mz] = profile.market === "gate" && planGates.length ? [planGates[0][0] + (cx - planGates[0][0]) * 0.22, planGates[0][1] + (cz - planGates[0][1]) * 0.22] : [cx, cz];
  let streetGrid = pointGrid([]);
  const organic = era.layout === "organic" && !era.fate;
  const polyArea = poly ? Math.abs(poly.reduce((a, [x, z], i) => a + x * poly[(i + 1) % poly.length][1] - poly[(i + 1) % poly.length][0] * z, 0) / 2) : 0;
  if (poly && !era.razed) {
    const walls: [number, number][][] = [[...poly, poly[0]], ...innerLines];
    const nearWall = (x: number, z: number, d: number) => walls.some((line) => line.some((p, i) => i + 1 < line.length && distToSegment(x, z, p, line[i + 1]) < d));
    const closedPoly = [...poly, poly[0]];
    const nearOuter = (x: number, z: number, d: number) => closedPoly.some((p, i) => i + 1 < closedPoly.length && distToSegment(x, z, p, closedPoly[i + 1]) < d);
    const onBuilding = inTaken;
    // Clear of the walls by their thickness (Babilonia's are 6.5 m) and the
    // gates' towers, which stand out on the inside too.
    const clear = Math.max(4, half + 2.5) * METER;
    const open = (x: number, z: number) => inside(x, z, poly) && !nearWall(x, z, clear) && !onBuilding(x, z);
    // The square inside the main gate (or in the middle) stays open: the
    // market, the elders at the gate (Perspicacia «Ciudad», «Calle»).
    const plaza = (organic ? Math.min(22, Math.max(10, Math.sqrt(polyArea / METER ** 2) * 0.07)) : 0) * METER;
    const openOrganic = (x: number, z: number) => open(x, z) && Math.hypot(x - mx, z - mz) > plaza;
    // Lays a straight street, kept where it is in the open, in runs.
    const lay = (ax: number, az: number, bx: number, bz: number, width: number) => {
      const len = Math.hypot(bx - ax, bz - az);
      const n = Math.max(2, Math.round(len / (4 * METER)));
      let run: [number, number][] = [];
      const flush = () => {
        if (run.length > 2) streets.push({ points: run, width: width * METER });
        run = [];
      };
      for (let k = 0; k <= n; k++) {
        const x = ax + ((bx - ax) * k) / n;
        const z = az + ((bz - az) * k) / n;
        if (open(x, z)) run.push([x, z]);
        else flush();
      }
      flush();
    };
    // The way to the market from anywhere in the town, round the buildings
    // and along the walls' inside (cells of 6 m).
    const xs = poly.map((p) => p[0]);
    const zs = poly.map((p) => p[1]);
    const field = yield* pathFieldSteps({
      minX: Math.min(...xs),
      maxX: Math.max(...xs),
      minZ: Math.min(...zs),
      maxZ: Math.max(...zs),
      // Cells of 6 m; coarser in a great generated city (its main ways only need the general line).
      cell: (era.id.startsWith("auto") || river ? Math.max(6, Math.sqrt(polyArea / METER ** 2) / 90) : 6) * METER,
      free: (x, z) => inside(x, z, poly) && !nearOuter(x, z, Math.max(3, half + 2) * METER) && !onBuilding(x, z, 2.5 * METER) && !river?.wetForStreets(x, z),
      // Through an inner wall only where there is no way round.
      cost: (x, z) => (walls.length > 1 && nearWall(x, z, clear) ? 25 : 1),
      to: [mx, mz],
    });
    yield "3";
    // The main streets: from the gate's passage straight in, then on to the
    // market, or into a main street already laid where they meet it (gates
    // close together share their way in).
    const main = new Set<number>();
    const mainGrid = pointGrid(streets);
    const nearMain = (x: number, z: number, r: number) => {
      let best: [number, number] | null = null;
      let bd = r;
      mainGrid.near(x, z, r, (st, i, d) => {
        if (d < bd) {
          bd = d;
          best = streets[st].points[i];
        }
      });
      return best as [number, number] | null;
    };
    // In past the gate's towers, square to the wall.
    const inset = Math.max(12, half + 9) * METER;
    for (const g of gateWays) {
      if (walled && platformGate(g)) continue;
      const inner: [number, number] = [g.x - g.out[0] * inset, g.z - g.out[1] * inset];
      const route = field.route(field.nearestFree(inner[0], inner[1]), main.size ? (c) => nearMain(...field.centre(c), 5 * METER) != null : undefined);
      const pts: [number, number][] = [[g.x, g.z], inner, ...route];
      const end = pts[pts.length - 1];
      const meet = main.size ? nearMain(end[0], end[1], 6 * METER) : null;
      if (meet) pts.push(meet);
      main.add(streets.length);
      streets.push({ points: resample(pts), width: 6 * METER });
      streets[streets.length - 1].points.forEach((_, i) => mainGrid.add(streets.length - 1, i));
      yield "4";
    }
    // The grid, turned to follow the first main street.
    const gates = planGates.length ? planGates : gateWays.map((g) => [g.x, g.z] as [number, number]);
    const angle = gates.length ? Math.atan2(cz - gates[0][1], cx - gates[0][0]) : 0.3;
    const ux = Math.cos(angle);
    const uz = Math.sin(angle);
    const extent = Math.max(...poly.map(([x, z]) => Math.hypot(x - cx, z - cz)));
    const LANE = 24 * METER;
    const CROSS = 60 * METER;
    // A lane bends gently, as streets did in towns that grew over time.
    const bend = (u: number, v: number) => Math.sin(u / (70 * METER) + v * 37.0) * 3 * METER + Math.sin(u / (23 * METER) + v * 11.0) * 1 * METER;
    // A town that grew (the generated ones, Salem, Jebús): lanes branching
    // off the main streets, alleys into the corners (townPlan.ts).
    if (organic) {
      yield* growLanesSteps({
        streets,
        main,
        open: openOrganic,
        ground: ctx.groundAt,
        random,
        box: { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) },
        alley: (from, onStreet) => {
          const route = field.route(field.nearestFree(from[0], from[1], 3), (c) => onStreet(...field.centre(c)));
          if (route.length < 2 || !onStreet(...route[route.length - 1])) return null;
          const path = resample([from, ...route]);
          return path.length * 4 * METER < 160 * METER ? path : null;
        },
      });
      yield "5";
    } else
      for (let v = -extent; v <= extent; v += LANE) {
      const n = Math.round((2 * extent) / (4 * METER));
      let run: [number, number][] = [];
      const flush = () => {
        if (run.length > 2) streets.push({ points: run, width: 3.5 * METER });
        run = [];
      };
      for (let k = 0; k <= n; k++) {
        const u = -extent + (2 * extent * k) / n;
        const vv = v + bend(u, v);
        const x = cx + ux * u - uz * vv;
        const z = cz + uz * u + ux * vv;
        if (open(x, z)) run.push([x, z]);
        else flush();
      }
      flush();
      yield "6";
    }
    if (!organic) for (let u = -extent; u <= extent; u += CROSS) lay(cx + ux * u + uz * extent, cz + uz * u - ux * extent, cx + ux * u - uz * extent, cz + uz * u + ux * extent, 3.5);
    // One network: junctions where streets meet, cut-off stretches joined by
    // an alley along the way to the market (at most 60 m) or left out.
    const joined = joinNetwork(streets, main, (from, onMain) => {
      const route = field.route(field.nearestFree(from[0], from[1], 3), (c) => onMain(...field.centre(c)));
      if (route.length < 2 || !onMain(...route[route.length - 1])) return null;
      const path: [number, number][] = [from, ...route];
      let len = 0;
      for (let i = 1; i < path.length; i++) len += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
      return len < 60 * METER ? path : null;
    });
    yield "7";
    streets.length = 0;
    streets.push(...joined);
    // Where a street goes through an inner wall, the wall has a gate there
    // (the plans don't name the inner walls' gates; Nehemías 3 names many
    // more gates than the outer wall has).
    innerGates.forEach((list, w) => {
      const line = innerLines[w];
      for (const st of streets)
        for (let i = 0; i + 1 < st.points.length; i++) {
          const [ax, az] = st.points[i];
          const [bx, bz] = st.points[i + 1];
          for (let j = 0; j + 1 < line.length; j++) {
            const [cx2, cz2] = line[j];
            const [dx2, dz2] = line[j + 1];
            // Where the two segments cross, if they do.
            const den = (bx - ax) * (dz2 - cz2) - (bz - az) * (dx2 - cx2);
            if (Math.abs(den) < 1e-14) continue;
            const t = ((cx2 - ax) * (dz2 - cz2) - (cz2 - az) * (dx2 - cx2)) / den;
            const u = ((cx2 - ax) * (bz - az) - (cz2 - az) * (bx - ax)) / den;
            if (t >= 0 && t <= 1 && u >= 0 && u <= 1) list.push([ax + (bx - ax) * t, az + (bz - az) * t]);
          }
        }
    });
    // Out of each gate, a road to the nearest highway of the time.
    const highways = ctx.roads().list;
    const outside = (x: number, z: number) => inside(x, z, poly) || ctx.waterAt(x, z);
    for (const g of gateWays) {
      exits.push({ points: exitRoad([g.x, g.z], g.out, highways, outside), width: 4.5 * METER });
      yield "8";
    }
    // The gates with a street in (not those onto the temple mount's courts).
    network = networkStats(streets, gateWays.filter((g) => !walled || !platformGate(g)).map((g) => [g.x, g.z] as [number, number]), [mx, mz]);
    streetGrid = pointGrid(streets);
    // Houses in rows between the lanes. A big city gets fewer (gardens and
    // courtyards between).
    const area = Math.abs(poly.reduce((a, [x, z], i) => a + x * poly[(i + 1) % poly.length][1] - poly[(i + 1) % poly.length][0] * z, 0) / 2);
    const keep = area > (300 * METER) ** 2 ? 0.6 : 0.9;
    const nearStreet = (x: number, z: number, d: number) => {
      let hit = false;
      streetGrid.near(x, z, d + 3 * METER, (st, _, dd) => (hit ||= dd < d + streets[st].width / 2));
      return hit;
    };
    const STEP = (era.open === "camp" ? 16 : 8.5) * METER;
    const houseKinds = housesFor(era, year, profile);
    if (organic) {
      // Packed along the streets; a great city gets fewer (gardens and open lots), and at most 1,200.
      const ha = area / (100 * METER) ** 2;
      const placed = yield* packHousesSteps({
        streets,
        open: (x, z) => inside(x, z, poly) && !nearWall(x, z, Math.max(6, half + 3) * METER) && !onBuilding(x, z, 3 * METER) && Math.hypot(x - mx, z - mz) > plaza && !ctx.waterAt(x, z),
        random,
        kinds: era.open === "camp" ? ["tent"] : houseKinds,
        size: (k) => {
          const m = MODELS[k]?.meters ?? [8, 4, 8];
          const fit = /^house-(isr|bas|jud|can|egy|mes|cla)-\d+$/.test(k) ? 0.62 : 1;
          return [m[0] * fit, m[2] * fit];
        },
        keep: ha <= 10 ? 0.95 : ha <= 20 ? 0.85 : ha <= 40 ? 0.65 : ha <= 70 ? 0.5 : 0.4,
        // Babilonia's inner city (some 470 ha) is the largest town drawn.
        max: river ? 2400 : 1200,
      });
      yield "9";
      for (const [n, h] of placed.entries()) {
        if (n % 64 === 63) yield "10";
        houses.push([h.x, h.z]);
        const fit = /^house-(isr|bas|jud|can|egy|mes|cla)-\d+$/.test(h.kind) ? 0.62 : 1;
        model(h.kind, h.x, h.z, h.yaw, h.scale * fit);
      }
    } else
    for (let v = -extent; v <= extent; v += LANE) {
      yield "11";
      for (const [off, facing] of [
        [6.5, -1],
        [17.5, 1],
      ] as const)
        for (let u = -extent; u <= extent; u += STEP) {
          if (random() > keep) continue;
          const vv = v + bend(u, v) + (off + (random() - 0.5) * 2.5) * METER;
          const x = cx + ux * u - uz * vv;
          const z = cz + uz * u + ux * vv;
          if (!inside(x, z, poly) || nearWall(x, z, Math.max(9, half + 6) * METER) || onBuilding(x, z, 5 * METER)) continue;
          if (nearStreet(x, z, 2.5 * METER)) continue;
          houses.push([x, z]);
          // The door faces the lane it stands on.
          const fx = uz * facing;
          const fz = -ux * facing;
          if (ctx.waterAt(x, z)) continue;
          const kind = era.open === "camp" ? "tent" : houseKinds[Math.floor(random() * houseKinds.length)];
          // The houses made in code are full-size family houses (10-13 m):
          // in a crowded town the plots were smaller.
          const fit = /^house-(isr|bas|jud|can|egy|mes|cla)-\d+$/.test(kind) ? 0.62 : 1;
          model(kind, x, z, Math.atan2(-fx, -fz) + (random() - 0.5) * 0.3, (0.85 + random() * 0.35) * fit);
        }
    }
  }
  yield "12";

  // The walls themselves, now the gates are known; Rahab's house in Jericó's
  // (Josué 2:15) and, in mud-brick walls, the gate model in each gate.
  let wall: CityWall | null = null;
  const wallModels: { inst: ModelInstance; delay: number }[] = [];
  if (walled && !skipWall) {
    const platformsNow = platformBoxes;
    const ring: WallLine = { points: poly!, closed: true, inner: false, gates: planGatePoints, house: era.wallHouse ? ctx.project(era.wallHouse.lat, era.wallHouse.lon) : undefined };
    wall = buildCityWall({
      lines: [ring, ...innerLines.map((points, w): WallLine => ({ points, closed: false, inner: true, gates: [...innerPlanGates, ...innerGates[w]] }))],
      spec,
      ground: ctx.groundAt,
      // The temple mount's retaining walls are the town's wall where the line runs along them.
      skip: river
        ? (x, z) => river.inRiver(x, z)
        : platformsNow.length
        ? (x, z) => onPlatform(x, z, 6 * METER)
        : undefined,
      delayOf: fallDelay,
      gateModelWidth: gateModel ? GATE_MODEL_WIDTH : 0,
      houseWidth: MODELS["rahab-house"].meters[0] * 0.9,
    });
    if (wall) {
      yield* wall.occlusion(); // [wall AO hook, row 2] The wall's ambient occlusion, in steps (cityWalls.ts).
      for (const g of gateModel ? wall.gates : [])
        wallModels.push({ inst: model("city-gate", g.x, g.z, Math.atan2(g.out[0], g.out[1])), delay: fallDelay(wall.pieces.length + wallModels.length) });
      if (wall.house) wallHouse = model("rahab-house", wall.house.x, wall.house.z, Math.atan2(wall.house.out[0], wall.house.out[1]));
    }
  }

  yield "13";
  // A city that is no more: broken walls, roofless houses, heaps of stones,
  // grass growing over them. Fire leaves only scorched ground (Génesis 19:28).
  if (poly && era.fate) {
    const burned = era.fate !== "ruins";
    const tag = burned ? "-burned" : "";
    const radius = Math.max(...poly.map(([x, z]) => Math.hypot(x - cx, z - cz)));
    if (era.fate !== "fire")
      for (let i = 0; i < poly.length; i++) {
        if (random() < 0.35) continue; // whole stretches gone
        const [x0, z0] = poly[i];
        const [x1, z1] = poly[(i + 1) % poly.length];
        model(`wall-stub${tag}`, (x0 + x1) / 2, (z0 + z1) / 2, -Math.atan2(z1 - z0, x1 - x0), 1, [Math.hypot(x1 - x0, z1 - z0) / METER / 28, 1, 1]);
      }
    const count = Math.round((radius / METER) ** 2 / (era.fate === "fire" ? 2600 : 520));
    for (let k = 0; k < count; k++) {
      const a = random() * Math.PI * 2;
      const r = Math.sqrt(random()) * radius * 0.9;
      const x = cx + Math.cos(a) * r;
      const z = cz + Math.sin(a) * r;
      if (ctx.waterAt(x, z)) continue;
      const v = Math.floor(random() * 3);
      model(era.fate !== "fire" && random() < 0.45 ? `house-shell${tag}-${v}` : `rubble${tag}-${v}`, x, z, random() * Math.PI * 2, 0.8 + random() * 0.5);
    }
  }

  // Everyday things in the yards: storage jars, firewood, a loom.
  if (poly && !era.razed && era.open !== "camp") {
    const yard = ["jars", "jars", "woodpile", "loom"];
    // Each house's neighbours from a grid, not by testing every house
    // against every other (Jerusalén's 1,200 houses: ~0.3 s).
    const others = pointGrid([{ points: houses, width: 0 }]);
    for (const [n, [hx, hz]] of houses.entries()) {
      if (n % 128 === 127) yield "yards";
      if (random() > 0.4) continue;
      const a = random() * Math.PI * 2;
      const x = hx + Math.cos(a) * 6 * METER;
      const z = hz + Math.sin(a) * 6 * METER;
      let onStreet = false;
      streetGrid.near(x, z, 4.5 * METER, (st, _, dd) => (onStreet ||= dd < streets[st].width / 2 + 1.2 * METER));
      if (ctx.waterAt(x, z) || onStreet) continue;
      let crowded = false;
      others.near(x, z, 5 * METER, (_, i, d) => {
        const [ox, oz] = houses[i];
        crowded ||= (ox !== hx || oz !== hz) && d < 5 * METER;
      });
      if (crowded) continue;
      model(yard[Math.floor(random() * yard.length)], x, z, random() * Math.PI * 2);
    }
  }

  yield "14";
  // Life: people walking the streets, donkeys led along them, soldiers of
  // the time at the gates, and flocks grazing outside the walls.
  const walkers: Walker[] = [];
  // Nothing set down on the roads out of the gates.
  const onExit = (x: number, z: number, d: number) => exits.some((e) => e.points.some(([px, pz]) => Math.abs(px - x) < d + e.width && Math.abs(pz - z) < d + e.width && Math.hypot(px - x, pz - z) < d + e.width / 2));
  let wellAt: [number, number] | null = null;
  if (poly && !era.razed && streets.length) {
    // Soldiers at the gates: Canaanites before the conquest, Israelites in
    // the kingdom, Romans in the first century.
    const guard = guardOf(year, era.look, townId);
    // Just inside each gate, either side of the way in.
    const back = (half + 5) * METER;
    for (const g of era.open ? [] : gateSpots.filter((g) => !platformGate(g))) {
      const out = Math.atan2(g.out[0], g.out[1]);
      for (const side of [-1, 1]) {
        const x = g.x - g.out[0] * back - g.out[1] * side * 3 * METER;
        const z = g.z - g.out[1] * back + g.out[0] * side * 3 * METER;
        model(guard, x, z, out);
      }
    }
  }
  if (poly && !era.razed) {
    // Two flocks of sheep and goats on the land outside, each round its shepherd.
    const radius = Math.max(...poly.map(([x, z]) => Math.hypot(x - cx, z - cz)));
    for (let f = 0; f < 2; f++) {
      const a = random() * Math.PI * 2;
      const fx = cx + Math.cos(a) * radius * 1.9;
      const fz = cz + Math.sin(a) * radius * 1.9;
      walkers.push({ inst: model(dressOf(look.style, year, false).shepherd, fx, fz, a), heading: a, speed: 0.4 * METER, poly: null, home: [fx, fz], range: 25 * METER, wait: 0 });
      for (let k = 0; k < 14; k++) {
        const x = fx + (random() - 0.5) * 40 * METER;
        const z = fz + (random() - 0.5) * 40 * METER;
        const heading = random() * Math.PI * 2;
        walkers.push({ inst: model(random() < 0.65 ? "sheep" : "goat", x, z, heading), heading, speed: 0.25 * METER, poly: null, home: [fx, fz], range: 30 * METER, wait: random() * 6 });
      }
      // Their fold of stacked stones for the night, close by.
      if (f === 0 && !ctx.waterAt(fx + 30 * METER, fz) && !onExit(fx + 30 * METER, fz, 10 * METER)) model("sheepfold", fx + 30 * METER, fz, random() * Math.PI);
    }
    // The well outside the first gate (or in the middle of a village), where
    // the women draw water, a trough beside it.
    const gate0 = era.gates[0] ? ctx.project(era.gates[0].lat, era.gates[0].lon) : null;
    const [wx, wz] = era.well ? ctx.project(...era.well) : era.open || !gate0 ? [cx + 6 * METER, cz + 4 * METER] : [gate0[0] + (gate0[0] - cx) * 0.12, gate0[1] + (gate0[1] - cz) * 0.12];
    if (!ctx.waterAt(wx, wz)) {
      wellAt = [wx, wz];
      model("well", wx, wz, random() * Math.PI);
      for (let k = 0; k < 2; k++)
        walkers.push({ inst: model(dressOf(look.style, year, false).water, wx + (k ? 2 : -2) * METER, wz + 1.5 * METER, 0), heading: random() * 6, speed: 0.3 * METER, poly: null, home: [wx, wz], range: 6 * METER, wait: random() * 5 });
    }
    if (era.open !== "camp") {
      // A threshing floor on open ground, where the wind can blow the chaff away.
      const ta = random() * Math.PI * 2;
      // A generated town's on the highest open ground near it (townPlan.ts).
      const [tx, tz] = era.threshing ? ctx.project(...era.threshing) : [cx + Math.cos(ta) * radius * 1.45, cz + Math.sin(ta) * radius * 1.45];
      if (!ctx.waterAt(tx, tz) && !onExit(tx, tz, 9 * METER)) model("threshing-floor", tx, tz, 0);
      // Presses for the olives and the grapes, out among the groves and vineyards.
      for (const [kind, k] of [
        ["olive-press", 0.9],
        ["wine-press", 1.25],
      ] as const) {
        const pa = ta + k * 2;
        const px = cx + Math.cos(pa) * radius * 1.6;
        const pz = cz + Math.sin(pa) * radius * 1.6;
        if (!ctx.waterAt(px, pz) && !onExit(px, pz, 6 * METER)) model(kind, px, pz, random() * Math.PI);
      }
      // Carts waiting by the main gate.
      if (gate0)
        for (let k = 0; k < 2; k++) {
          const gx = gate0[0] + (gate0[0] - cx) * (0.1 + k * 0.03) + (k ? 6 : -6) * METER;
          const gz = gate0[1] + (gate0[1] - cz) * (0.1 + k * 0.03);
          if (!ctx.waterAt(gx, gz)) model("cart", gx, gz, Math.atan2(gate0[0] - cx, gate0[1] - cz) + (random() - 0.5));
        }
      // The fields, groves and vineyards round the town are farmland.ts's.
      // The draws the old strips of fields made are kept, so the seeded
      // layout after them (crowds, stalls) stays as it was.
      const count = 10 + Math.round(radius / METER / 20);
      for (let k = 0; k < count; k++) {
        const a = (k / count) * Math.PI * 2 + random() * 0.4;
        const r = radius * (1.35 + random() * 1.8) + 30 * METER;
        const fx = cx + Math.cos(a) * r;
        const fz = cz + Math.sin(a) * r;
        if (ctx.waterAt(fx, fz) || Math.hypot(fx - tx, fz - tz) < 30 * METER) continue;
        const crop = random();
        const w = (40 + random() * 60) * METER;
        const d = (18 + random() * 25) * METER;
        random();
        if (onExit(fx, fz, Math.hypot(w, d) / 2)) continue;
        if (crop < 0.7) random();
      }
    }
  }
  yield "15";
  // The crowd (crowd.ts): people with somewhere to go, by the city's profile.
  let crowd: Crowd | undefined;
  if (poly && !era.razed && streets.length) {
    const pois: Poi[] = [];
    const gates = era.open ? [] : era.gates.map((g) => ctx.project(g.lat, g.lon));
    for (const [gx, gz] of gates) pois.push({ kind: "gate", x: gx + (cx - gx) * 0.06, z: gz + (cz - gz) * 0.06 });
    pois.push({ kind: "market", x: mx, z: mz });
    if (wellAt) pois.push({ kind: "well", x: wellAt[0], z: wellAt[1] });
    for (const b of era.buildings) {
      if (!exists(b)) continue;
      const [bx, bz] = ctx.project(b.lat, b.lon);
      if (/^(templo|monte-templo|tabernaculo|patio-interior|recinto-templo|temple)/.test(b.id) || b.model?.startsWith("temple")) pois.push({ kind: "temple", x: bx, z: bz });
      if (/^(antonia|fortaleza|castillo|palacio)/.test(b.id)) pois.push({ kind: "fort", x: bx, z: bz });
    }
    // A town's own place of worship or its chief house, when the plan has none.
    if (!pois.some((p) => p.kind === "temple")) pois.push({ kind: "temple", x: cx + 15 * METER, z: cz - 10 * METER });
    // The shore: the nearest water round the town.
    if (profile.fishing || profile.port) {
      const radius = Math.max(...poly.map(([x, z]) => Math.hypot(x - cx, z - cz)));
      let shore: [number, number] | null = null;
      for (let r = radius * 0.6; r < radius * 3 && !shore; r += radius * 0.15)
        for (let k = 0; k < 24 && !shore; k++) {
          const a = (k / 24) * Math.PI * 2;
          if (ctx.waterAt(cx + Math.cos(a) * r, cz + Math.sin(a) * r)) shore = [cx + Math.cos(a) * (r - 18 * METER), cz + Math.sin(a) * (r - 18 * METER)];
        }
      if (shore) {
        pois.push({ kind: "shore", x: shore[0], z: shore[1] });
        // Nets drying on their racks, boats drawn up on the beach (Lucas 5:2).
        const toWater = Math.atan2(shore[0] - cx, shore[1] - cz);
        for (let k = -2; k <= 2; k++) {
          const along = toWater + Math.PI / 2;
          const x = shore[0] + Math.sin(along) * k * 9 * METER;
          const z = shore[1] + Math.cos(along) * k * 9 * METER;
          if (ctx.waterAt(x, z)) continue;
          if (profile.fishing) model("net-rack", x - Math.sin(toWater) * 4 * METER, z - Math.cos(toWater) * 4 * METER, along);
          if (k % 2 === 0 && profile.fishing) model("fishing-boat", x + Math.sin(toWater) * 6 * METER, z + Math.cos(toWater) * 6 * METER, toWater + 0.3 * k);
        }
      }
    }
    if (!pois.some((p) => p.kind === "fort")) pois.push(...pois.filter((p) => p.kind === "gate").slice(0, 1).map((g) => ({ ...g, kind: "fort" as const })));
    // Stalls along the streets round the market.
    let stalls = 0;
    for (const st of streets)
      for (let i = 1; i < st.points.length - 1 && stalls < (profile.market === "center" ? 14 : 9); i += 2) {
        const [px, pz] = st.points[i];
        if (Math.hypot(px - mx, pz - mz) > 28 * METER) continue;
        const [qx, qz] = st.points[i + 1];
        const len = Math.hypot(qx - px, qz - pz) || 1;
        const side = stalls % 2 ? 1 : -1;
        const off = st.width / 2 + 1.6 * METER;
        const sx = px + (-(qz - pz) / len) * off * side;
        const sz = pz + ((qx - px) / len) * off * side;
        if (inTaken(sx, sz, 2 * METER) || ctx.waterAt(sx, sz)) continue;
        // Its counter in the land's stone (buildings.ts STALL_STONE).
        const stone = look.style === "egypt" || look.style === "mesopotamia" ? "brick-" : land ? `${land}-` : "";
        model(`market-stall-${stone}${stalls % 4}`, sx, sz, Math.atan2(-(-(qz - pz) / len) * side, -((qx - px) / len) * side));
        stalls++;
      }
    if (profile.market === "center") model("market-awning", mx, mz, random() * Math.PI);
    const count = Math.min(ctx.crowdCap, Math.max(14, Math.round(houses.length * profile.crowd)));
    crowd = yield* createCrowdSteps({ streets, pois, roles: profile.roles, count, random, model: (k, x, z, yaw) => model(k, x, z, yaw), guard: guardOf(year, era.look, townId), houses, dress: dressOf(look.style, year, profile.port) });
  }
  yield "16";
  // How high each thing stands over the ground, so a new relief only moves
  // them up or down (no new layout while zooming).
  for (const w of walkers) w.inst.dynamic = true;
  const modelOff = models.map((m) => m.position.y - ctx.groundAt(m.position.x, m.position.z));
  const blockOff = blocks.map((b) => b.y - ctx.groundAt(b.x, b.z));
  // The houses in cells, for the flocks to keep out of them cheaply.
  const houseGrid = pointGrid([{ points: houses, width: 0 }]);
  // Where people stand: the ground, or the top of a platform, court or step
  // they are on (kept as a height over the ground under its middle, so it
  // follows the ground when the relief changes).
  const raised: Raised[] = platforms.map((p) => ({ ...p, c: Math.cos(p.yaw), s: Math.sin(p.yaw), over: p.top - ctx.groundAt(p.x, p.z) }));
  const surfaceAt = surfaceOf(raised, ctx.groundAt);
  return { paving, paved, padsIn: pads, raised, randomState: random.state(), taken, id: townId, modelOff, blockOff, key: "", epoch: 0, exact: true, noWall: walled && skipWall, center: [cx, cz], pads: kept, houseGrid, exits, network, open: era.open, razed: !!era.razed, models, blocks, wallHouse, wall, wallModels, walkers, houses, streets, poly, crowd, surfaceAt };
}



/** Where people stand: the ground, or the top of a platform, court or step they are on. */
export function surfaceOf(raised: Raised[], groundAt: (x: number, z: number) => number) {
  return (gx: number, gz: number) => {
    let y = groundAt(gx, gz);
    // An index, not for-of: this runs for every person every frame.
    for (let k = 0; k < raised.length; k++) {
      const p = raised[k];
      const dx = gx - p.x;
      const dz = gz - p.z;
      if (Math.abs(dx) > p.w + p.d || Math.abs(dz) > p.w + p.d) continue;
      const lx = dx * p.c - dz * p.s;
      const lz = dx * p.s + dz * p.c;
      if (p.shape ? inShape(lx, lz, p.shape) : Math.abs(lx) < p.w / 2 && Math.abs(lz) < p.d / 2) y = Math.max(y, groundAt(p.x, p.z) + p.over);
    }
    return y;
  };
}

// --- A built town as plain data (the worker hands it over) ------------------
// Typed arrays for the many (model copies, blocks, the wall's mesh, the
// crowd), transferred without a copy; the main thread makes the copies
// from them a batch at a time (unpackBuiltSteps) and only uploads.

type GeometryData = { attributes: Record<string, { array: Float32Array; itemSize: number; normalized: boolean }>; index: Uint32Array | Uint16Array | null; sphere: [number, number, number, number] | null };
export type BuiltData = {
  id: string;
  paving: string;
  paved: boolean;
  center: [number, number];
  noWall: boolean;
  open?: "village" | "camp";
  razed: boolean;
  poly: [number, number][] | null;
  taken: Taken[];
  pads: Pad[];
  padsIn: Pad[];
  raised: Raised[];
  randomState: number;
  houses: [number, number][];
  streets: Street[];
  exits: Street[];
  network: Built["network"];
  strings: string[];
  /** Model copies: kind (into strings), x y z, yaw, scale, stretch (NaN: none), tilt (NaN: none), flags (1 dynamic, 2 varied). */
  model: Int32Array;
  pos: Float64Array;
  yaw: Float64Array;
  scale: Float64Array;
  stretch: Float64Array;
  tilt: Float64Array;
  flags: Uint8Array;
  modelOff: Float64Array;
  /** Blocks: x z y w h d yaw kind (NaN: none) height slope; part, colour and monument id into strings (-1: none). */
  blk: Float64Array;
  blkStr: Int32Array;
  blockOff: Float64Array;
  wall: (Omit<CityWall, "geometry" | "occlusion"> & { geometry: GeometryData }) | null;
  wallModels: [number, number][];
  wallHouse: number;
  walkers: (Omit<Walker, "inst"> & { inst: number })[];
  crowd: CrowdData | null;
};

const geometryData = (g: THREE.BufferGeometry, transfer: ArrayBuffer[]): GeometryData => {
  const attributes: GeometryData["attributes"] = {};
  for (const [name, a] of Object.entries(g.attributes)) {
    const array = (a as THREE.BufferAttribute).array as Float32Array;
    attributes[name] = { array, itemSize: a.itemSize, normalized: a.normalized };
    transfer.push(array.buffer as ArrayBuffer);
  }
  const index = (g.index?.array as Uint32Array | Uint16Array | undefined) ?? null;
  if (index) transfer.push(index.buffer as ArrayBuffer);
  const s = g.boundingSphere;
  return { attributes, index, sphere: s ? [s.center.x, s.center.y, s.center.z, s.radius] : null };
};
export const geometryFrom = (d: GeometryData) => {
  const g = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(d.attributes)) g.setAttribute(name, new THREE.BufferAttribute(a.array, a.itemSize, a.normalized));
  if (d.index) g.setIndex(new THREE.BufferAttribute(d.index, 1));
  if (d.sphere) g.boundingSphere = new THREE.Sphere(new THREE.Vector3(d.sphere[0], d.sphere[1], d.sphere[2]), d.sphere[3]);
  return g;
};
export const packGeometry = geometryData;

/** A built town as plain data and the buffers to transfer with it. */
export function packBuilt(b: Built): { data: BuiltData; transfer: ArrayBuffer[] } {
  const transfer: ArrayBuffer[] = [];
  const strings: string[] = [];
  const ids = new Map<string, number>();
  const str = (t: string) => {
    let i = ids.get(t);
    if (i == null) {
      ids.set(t, (i = strings.length));
      strings.push(t);
    }
    return i;
  };
  const n = b.models.length;
  const model = new Int32Array(n);
  const pos = new Float64Array(n * 3);
  const yaw = new Float64Array(n);
  const scale = new Float64Array(n);
  const stretch = new Float64Array(n * 3).fill(NaN);
  const tilt = new Float64Array(n * 2).fill(NaN);
  const flags = new Uint8Array(n);
  const index = new Map<ModelInstance, number>();
  b.models.forEach((m, i) => {
    index.set(m, i);
    model[i] = str(m.model);
    pos[i * 3] = m.position.x;
    pos[i * 3 + 1] = m.position.y;
    pos[i * 3 + 2] = m.position.z;
    yaw[i] = m.yaw;
    scale[i] = m.scale;
    if (m.stretch) stretch.set(m.stretch, i * 3);
    if (m.tilt) tilt.set(m.tilt, i * 2);
    flags[i] = (m.dynamic ? 1 : 0) | (m.varied ? 2 : 0);
  });
  const k = b.blocks.length;
  const blk = new Float64Array(k * 10);
  const blkStr = new Int32Array(k * 3);
  b.blocks.forEach((q, i) => {
    blk.set([q.x, q.z, q.y, q.w, q.h, q.d, q.yaw, q.kind ?? NaN, q.monument?.height ?? NaN, q.monument?.slope ?? NaN], i * 10);
    blkStr[i * 3] = str(q.part);
    blkStr[i * 3 + 1] = str(q.color);
    // The outline rides with the id ("id@x,z,…").
    blkStr[i * 3 + 2] = q.monument ? str(q.monument.shape ? `${q.monument.id}@${q.monument.shape.join(",")}` : q.monument.id) : -1;
  });
  const modelOff = Float64Array.from(b.modelOff);
  const blockOff = Float64Array.from(b.blockOff);
  transfer.push(model.buffer, pos.buffer, yaw.buffer, scale.buffer, stretch.buffer, tilt.buffer, flags.buffer, blk.buffer, blkStr.buffer, modelOff.buffer, blockOff.buffer);
  const of = (m: ModelInstance) => index.get(m) ?? -1;
  let crowd: CrowdData | null = null;
  if (b.crowd) {
    const c = crowdData(b.crowd, of);
    crowd = c.data;
    transfer.push(...c.transfer);
  }
  // (Its occlusion, a function, is done already: aAO is in the geometry.)
  const wall = b.wall ? (({ occlusion: _o, ...w }) => (void _o, { ...w, geometry: geometryData(b.wall!.geometry, transfer) }))(b.wall) : null;
  if (wall) for (const v of Object.values(wall.relief)) if (ArrayBuffer.isView(v)) transfer.push(v.buffer as ArrayBuffer);
  return {
    data: {
      id: b.id,
      paving: b.paving,
      paved: b.paved,
      center: b.center,
      noWall: b.noWall,
      open: b.open,
      razed: b.razed,
      poly: b.poly,
      taken: b.taken,
      pads: b.pads,
      padsIn: b.padsIn,
      raised: b.raised,
      randomState: b.randomState,
      houses: b.houses,
      streets: b.streets,
      exits: b.exits,
      network: b.network,
      strings,
      model,
      pos,
      yaw,
      scale,
      stretch,
      tilt,
      flags,
      modelOff,
      blk,
      blkStr,
      blockOff,
      wall,
      wallModels: b.wallModels.map((w) => [of(w.inst), w.delay]),
      wallHouse: b.wallHouse ? of(b.wallHouse) : -1,
      walkers: b.walkers.map((w) => ({ ...w, inst: of(w.inst) })),
      crowd,
    },
    transfer: [...new Set(transfer)],
  };
}

/**
 * A town from a worker's data, made a batch of copies per step: the same
 * town as built here (its copies, blocks, wall, crowd and flocks), on this
 * thread's ground for what follows the ground later (surfaceAt).
 */
export function* unpackBuiltSteps(d: BuiltData, groundAt: (x: number, z: number) => number, townSeed: string): Generator<unknown, Built, undefined> {
  const S = d.strings;
  const n = d.model.length;
  const models: ModelInstance[] = new Array(n);
  for (let i = 0; i < n; i++) {
    if (i % 2048 === 2047) yield "unpack models";
    const m: ModelInstance = { model: S[d.model[i]], position: new THREE.Vector3(d.pos[i * 3], d.pos[i * 3 + 1], d.pos[i * 3 + 2]), yaw: d.yaw[i], scale: d.scale[i] };
    if (!Number.isNaN(d.stretch[i * 3])) m.stretch = [d.stretch[i * 3], d.stretch[i * 3 + 1], d.stretch[i * 3 + 2]];
    if (!Number.isNaN(d.tilt[i * 2])) m.tilt = [d.tilt[i * 2], d.tilt[i * 2 + 1]];
    if (d.flags[i] & 1) m.dynamic = true;
    if (d.flags[i] & 2) m.varied = true;
    models[i] = m;
  }
  const k = d.blkStr.length / 3;
  const blocks: Instance[] = new Array(k);
  for (let i = 0; i < k; i++) {
    if (i % 4096 === 4095) yield "unpack blocks";
    const f = d.blk.subarray(i * 10, i * 10 + 10);
    const q: Instance = { part: S[d.blkStr[i * 3]], x: f[0], z: f[1], y: f[2], w: f[3], h: f[4], d: f[5], yaw: f[6], color: S[d.blkStr[i * 3 + 1]] };
    if (!Number.isNaN(f[7])) q.kind = f[7];
    if (d.blkStr[i * 3 + 2] >= 0) {
      const [id, shape] = S[d.blkStr[i * 3 + 2]].split("@");
      q.monument = { id, height: f[8], slope: f[9], ...(shape ? { shape: shape.split(",").map(Number) } : {}) };
    }
    blocks[i] = q;
  }
  yield "unpack crowd";
  const random = seeded(townSeed, d.randomState);
  const crowd = d.crowd ? crowdFromData(d.crowd, models, random) : undefined;
  const wall: CityWall | null = d.wall ? { ...d.wall, geometry: geometryFrom(d.wall.geometry), occlusion: function* () {} } : null;
  return {
    paving: d.paving,
    paved: d.paved,
    padsIn: d.padsIn,
    raised: d.raised,
    randomState: d.randomState,
    noWall: d.noWall,
    taken: d.taken,
    surfaceAt: surfaceOf(d.raised, groundAt),
    pads: d.pads,
    houseGrid: pointGrid([{ points: d.houses, width: 0 }]),
    exits: d.exits,
    network: d.network,
    open: d.open,
    razed: d.razed,
    id: d.id,
    modelOff: Array.from(d.modelOff),
    blockOff: Array.from(d.blockOff),
    key: "",
    epoch: 0,
    exact: true,
    center: d.center,
    models,
    blocks,
    wallHouse: d.wallHouse >= 0 ? models[d.wallHouse] : undefined,
    wall,
    wallModels: d.wallModels.map(([i, delay]) => ({ inst: models[i], delay })),
    walkers: d.walkers.map((w) => ({ ...w, inst: models[w.inst] })),
    houses: d.houses,
    streets: d.streets,
    poly: d.poly,
    crowd,
  };
}


/** The key a great building's geometry is kept under (monuments.ts makes it in metres). */
export const monumentKey = (k: Instance) => {
  const mo = k.monument!;
  return `${mo.id}|${(k.w / METER).toFixed(1)}|${(k.d / METER).toFixed(1)}|${mo.height}|${mo.slope.toFixed(1)}`;
};
