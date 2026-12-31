// The towns' plans (towns.json, sites.json, townPlan.ts for a place without
// one), the shape of a town once built, and the small geometry that the
// building (townBuild.ts), the worker's hand-over (townPack.ts) and the
// towns shown (towns.ts) share.
import townData from "@/data/towns.json";
import siteData from "@/data/sites.json";
import type { Instance, Style } from "./cities";
import type { ModelInstance } from "./models";
import { housesOf, type HouseStyle } from "./buildings";
import type { CityProfile } from "./cityProfiles";
import type { Crowd } from "./crowd";
import type { Pad } from "./pads";
import type { networkStats, Street } from "./streets";
import type { CityWall } from "./cityWalls";
import { generatedPlan } from "./townPlan";
import type { CityRiverPlan, WatersidePlan } from "./cityRiver";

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
  /** Ground a town keeps open for the accounts staged in it: middle and metres round it (stageSpots.mjs clearingsOf); with a year, only the town of that time. */
  clearings: [lat: number, lon: number, metres: number, year?: number][];
};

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
  /**
   * A great street with a portico along each side (`w` from back to back, `d` long): how wide the way between them
   * is. In a town on a grid it takes the place of its middle lane, the way from the first gate on, by whichever of
   * the grid's two ways is nearest to `yaw`, and is no longer than the town's walls leave it (townBuild.ts).
   */
  road?: number;
  /** A monumental gate at each end of a great street. */
  arches?: boolean;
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
  /** The part of it built up, where the walls hold open ground too (Nínive): its fields and gardens are the countryside's (farmland.ts). */
  built?: LatLon[];
  /** So long in ruins that only mounds are left. */
  buried?: boolean;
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
  /** A river beside the town and the moat round its walls (Nínive; drawn by nineveh.ts). */
  waterside?: WatersidePlan;
};
export const TOWNS = (townData as unknown as { towns: { id: string; eras: Era[] }[] }).towns;
// Great buildings of the towns not researched in full (sites.json: the
// temple of Ártemis at Éfeso, the Parthenon...), where they really stood.
const SITES = (siteData as unknown as { sites: Record<string, Building[]> }).sites;

export const REAL_TOWNS = new Set(TOWNS.map((t) => t.id));


/** A place without a researched plan: it gets a walled town in its land's style. */
export type TownPlace = { id: string; lat: number; lon: number; from?: number; until?: number; size: number; israel: boolean; open?: "village" | "camp"; fate?: "ruins" | "burned" | "fire" };

/** The houses a town has in a year: Israel's own after the conquest, its neighbours' theirs. */
export function housesFor(era: Era, year: number, profile: CityProfile): string[] {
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

/**
 * The houses of the land itself in a Greek or Roman town of Canaan, Siria or
 * the other side of the Jordán: Rabá was Ammón's city long before it was
 * called Filadelfia. (That its people went on building flat-roofed houses of
 * their own beside the Greek ones is a guess, from what they built before and
 * what the country round it built then; no source read says it of Rabá.)
 */
export function localHousesFor(era: Era, at: LatLon | undefined): string[] | undefined {
  if (era.look?.style !== "classical" || !at || at[1] < 34 || at[0] > 37) return undefined;
  return housesOf("judean");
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
export const distToSegment = (x: number, z: number, [x0, z0]: [number, number], [x1, z1]: [number, number]) => {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const t = Math.max(0, Math.min(1, ((x - x0) * dx + (z - z0) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - x0 - dx * t, z - z0 - dz * t);
};

// The research gives a bearing (degrees from north, clockwise) for where a
// front faces; models face +Z, and north is -Z on the map.
export const yawOfBearing = (deg: number) => Math.PI - (deg * Math.PI) / 180;

/** One town in one era: its model copies and its blocks (built on the current ground). */
export type { Street };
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
export type Built = { /** Its open squares (x, z, radius): the market of a town grown by itself, where an account is staged. */ plazas: [number, number, number][]; paving: string; paved: boolean; /** The paths worn from the doors of its steep quarters to the streets (townStreets.ts): only painted. */ paths: Street[]; padsIn: Pad[]; raised: Raised[]; randomState: number; noWall: boolean; /** Built without the yards between its houses, from afar (townYards.ts). */ noYards: boolean; taken: Taken[]; surfaceAt: (x: number, z: number) => number; pads: Pad[]; exits: Street[]; network: ReturnType<typeof networkStats> | null; open?: "village" | "camp"; razed: boolean; /** Its walls hold open land beyond its houses (Era.built): fields in there too (farmland.ts). */ fieldsWithin?: boolean; /** What the highways go round, where it is not its outline (Nínive's moat). */ round?: [number, number][]; id: string; modelOff: Float64Array<ArrayBuffer>; blockOff: Float64Array<ArrayBuffer>; key: string; epoch: number; exact: boolean; center: [number, number]; models: ModelInstance[]; blocks: Instance[]; wallHouse?: ModelInstance; wall: CityWall | null; wallModels: { inst: ModelInstance; delay: number }[]; walkers: Walker[]; walkHouses: [number, number][]; houses: [number, number][]; streets: Street[]; poly: [number, number][] | null; crowd?: Crowd };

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
