// Towns at their real size (src/data/towns.json, built from the research in
// plans/research/jerusalem.json): the walls traced from the JW maps for each
// era, their gates and towers, the temple and the other buildings where the
// maps put them and in their measures, pools, and houses filling the rest.
// Buildings with a model (temples, altars, towers, gates, Rahab's house) use
// it; the others are stone blocks with the facade shader. Shown when the
// camera comes close; from afar the small town of cities.ts stands in.
import * as THREE from "three";
import townData from "@/data/towns.json";
import siteData from "@/data/sites.json";
import { KIND, createBlockLayer, onLand, type Instance, type Style } from "./cities";
import { METER, MODELS, type ModelInstance } from "./models";
import { PROCEDURAL, housesOf, type HouseStyle } from "./buildings";
import { monument } from "./monuments";
import { createMasonryMaterial } from "./masonry";
import type { Breakable } from "./debris";
import { withGroundDetail } from "./groundDetail";
import { cityProfile, dressOf, type CityProfile } from "./cityProfiles";
import { createCrowd, type Poi } from "./crowd";
import type { Pad } from "./pads";
import { exitRoad, joinNetwork, networkStats, pointGrid, pathFieldSteps, resample } from "./streets";
import { buildCityWall, gatesOnRing, regroundWall, wallBlocks, wallSpec, type CityWall, type WallLine, type WallSpec } from "./cityWalls";
import { createWallMaterial } from "./cityWallMaterial";
import { generatedPlan, growLanesSteps, guardOf, packHousesSteps, planKey } from "./townPlan";
import { cityRiver, type CityRiverPlan } from "./cityRiver";
import { BUDGET } from "./memory";
import { runAll, type FrameWork, type WorkHandle } from "./frameWork";

// Gates: in walls of mud brick on a stone base (Jericó, Egypt, Mesopotamia)
// the Meshy city-gate model, made in that very style, set in a gap of its
// width at street height; in stone walls (Jerusalén's limestone, basalt,
// ashlar) gates built in code with the walls, two towers in the same stone
// and a passage at street height: there the model's red brick clashed and
// stood lower than the wall (both tried, 2026-12-09).
const GATE_MODEL_WIDTH = 16;
const gateModelFor = (spec: WallSpec) => spec.baseH > 0;

/** Each stretch of wall goes in its own moment, so the ring crumbles around: seconds after the start. */
const fallDelay = (i: number) => ((((i * 2654435761) >>> 0) % 1000) / 1000) * 1.6;

type LatLon = [number, number];
type Building = {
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
  ruin?: boolean;
  from?: number;
  until?: number;
};
type Era = {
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
const TOWNS = (townData as unknown as { towns: { id: string; eras: Era[] }[] }).towns;
// Great buildings of the towns not researched in full (sites.json: the
// temple of Ártemis at Éfeso, the Parthenon...), where they really stood.
const SITES = (siteData as unknown as { sites: Record<string, Building[]> }).sites;

export const REAL_TOWNS = new Set(TOWNS.map((t) => t.id));

export type TownContext = {
  scene: THREE.Scene;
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
  /** The pads of the towns built now (as setPads gave them back); others' are let go. */
  keepPads: (pads: Map<string, Pad[]>) => void;
  /** The highways of the year (world x, z lines) and a key that changes with them: the gates' roads join them. */
  roads: () => { key: string; list: [number, number][][] };
  /** Where each town is (its place on the map). */
  centerOf: (id: string) => LatLon | undefined;
  /** World x, z back to latitude and longitude. */
  unproject: (x: number, z: number) => LatLon;
  waterAt: (x: number, z: number) => boolean;
  /** Every other place on the map, to be given a town of its own. */
  places: TownPlace[];
  /**
   * On the WebGPU path: the node materials (webgpu/materials.ts) for the
   * walls, the great buildings and the streets, in place of the GLSL ones.
   */
  gpu?: {
    wall: () => { material: THREE.Material; since: { value: number } };
    monument: () => THREE.Material;
    street: () => THREE.Material;
  };
  /** Shadow maps are drawn (WebGPU): the towns cast and receive. */
  shadows?: boolean;
  /** The frame budget the towns are built on (frameWork.ts); without it, at once. */
  work?: FrameWork;
};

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
function generatedEra(p: TownPlace, year: number, ctx: TownContext): { era: Era; center: [number, number]; radius: number } {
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
const RUINED: Record<string, { from: number; until: number; fate: "ruins" | "burned" }[]> = {
  jerico: [{ from: -1472, until: -940, fate: "burned" }],
  jerusalen: [{ from: 70, until: 100000, fate: "burned" }],
};

/** A small random generator, so a town is always built the same way. */
const seeded = (text: string) => {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)) >>> 0) / 4294967296;
};

const inside = (x: number, z: number, poly: [number, number][]) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i];
    const [xj, zj] = poly[j];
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
/** The stone a footing is built of, by what stands on it. */
const footingColor = (model: string) =>
  model.startsWith("house-bas")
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
type Street = { points: [number, number][]; width: number };
type Walker = {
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
type Taken = { x: number; z: number; hw: number; hd: number; yaw: number };
type Built = { noWall: boolean; taken: Taken[]; surfaceAt: (x: number, z: number) => number; pads: Pad[]; houseGrid: ReturnType<typeof pointGrid>; exits: Street[]; network: ReturnType<typeof networkStats> | null; open?: "village" | "camp"; razed: boolean; id: string; modelOff: number[]; blockOff: number[]; key: string; epoch: number; exact: boolean; center: [number, number]; models: ModelInstance[]; blocks: Instance[]; wallHouse?: ModelInstance; wall: CityWall | null; wallModels: { inst: ModelInstance; delay: number }[]; walkers: Walker[]; houses: [number, number][]; streets: Street[]; poly: [number, number][] | null; crowd?: ReturnType<typeof createCrowd> };

/**
 * A town as it stood in a year, built in steps (each `yield` a few
 * milliseconds at most for Jerusalén on a phone): the frame budget
 * (frameWork.ts) runs them between frames, so a town is no longer one lump of
 * 0.3–0.7 s on the main thread.
 */
function* buildEraSteps(townId: string, era: Era, year: number, outerCtx: TownContext, skipWall = false): Generator<unknown, Built, undefined> {
  // A river through the town (Babilonia) is water for everything built here;
  // the ground's data there is too coarse to know it (cityRiver.ts).
  const river = era.river ? cityRiver(era.river, era.walls, outerCtx.project) : null;
  const ctx: TownContext = river ? { ...outerCtx, waterAt: (x, z) => outerCtx.waterAt(x, z) || river.wetAt(x, z) } : outerCtx;
  const random = seeded(`${townId}/${era.id}`);
  const look = era.look ?? { style: "levant" as Style, israel: true };
  const profile = cityProfile(townId, year, look.style, look.israel, era.open);
  const models: ModelInstance[] = [];
  const blocks: Instance[] = [];
  let wallHouse: ModelInstance | undefined;
  // Platforms (the temple mount): what stands inside them stands on their top.
  const platforms: { x: number; z: number; w: number; d: number; yaw: number; top: number }[] = [];
  const ground = (x: number, z: number) => {
    let y = ctx.groundAt(x, z);
    for (const p of platforms) {
      const dx = x - p.x;
      const dz = z - p.z;
      const lx = dx * Math.cos(p.yaw) - dz * Math.sin(p.yaw);
      const lz = dx * Math.sin(p.yaw) + dz * Math.cos(p.yaw);
      if (Math.abs(lx) < p.w / 2 && Math.abs(lz) < p.d / 2) y = Math.max(y, p.top);
    }
    return y;
  };
  const exists = (b: { from?: number; until?: number }) => (b.from == null || year >= b.from) && (b.until == null || year < b.until);
  // Stone footings under the buildings on slopes (blocks, drawn many at once).
  const footing = (inst: ModelInstance, w: number, d: number, bottom: number, top: number) => {
    blocks.push({ part: "box", x: inst.position.x, z: inst.position.z, y: bottom - 0.3 * METER, w, h: top - bottom + 0.3 * METER, d, yaw: inst.yaw, color: footingColor(inst.model), kind: KIND.footing });
  };
  const model = (id: string, x: number, z: number, yaw: number, scale = 1, stretch?: [number, number, number]) => {
    const inst: ModelInstance = { model: id, position: new THREE.Vector3(x, 0, z), yaw, scale, stretch };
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
  const platformBoxes = era.buildings.filter((b) => b.platform && exists(b)).map((b) => ({ c: ctx.project(b.lat, b.lon), hw: (b.w * METER) / 2, hd: (b.d * METER) / 2, yaw: yawOfBearing(b.yaw) }));
  const onPlatform = (x: number, z: number) =>
    platformBoxes.some(({ c: [px, pz], hw, hd, yaw }) => {
      const dx = x - px;
      const dz = z - pz;
      return Math.abs(dx * Math.cos(yaw) - dz * Math.sin(yaw)) < hw && Math.abs(dx * Math.sin(yaw) + dz * Math.cos(yaw)) < hd;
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
    taken.push({ x, z, hw: (b.w * METER) / 2, hd: (b.d * METER) / 2, yaw });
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
    if (b.platform) platforms.push({ x, z, w: b.w * METER, d: b.d * METER, yaw, top: low + h - 0.5 * METER });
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
      monument: { id: b.id, height: b.flat ? b.h : b.ruin ? Math.min(b.h, 3) : b.h, slope: (high - low) / METER },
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
        ? (x, z) =>
            platformsNow.some(({ c: [px, pz], hw, hd, yaw }) => {
              const dx = x - px;
              const dz = z - pz;
              const pad = 6 * METER;
              return Math.abs(dx * Math.cos(yaw) - dz * Math.sin(yaw)) < hw + pad && Math.abs(dx * Math.sin(yaw) + dz * Math.cos(yaw)) < hd + pad;
            })
        : undefined,
      delayOf: fallDelay,
      gateModelWidth: gateModel ? GATE_MODEL_WIDTH : 0,
      houseWidth: MODELS["rahab-house"].meters[0] * 0.9,
    });
    if (wall) {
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
  let crowd: ReturnType<typeof createCrowd> | undefined;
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
        model(`market-stall-${stalls % 4}`, sx, sz, Math.atan2(-(-(qz - pz) / len) * side, -((qx - px) / len) * side));
        stalls++;
      }
    if (profile.market === "center") model("market-awning", mx, mz, random() * Math.PI);
    const count = Math.min(BUDGET.crowd, Math.max(14, Math.round(houses.length * profile.crowd)));
    crowd = createCrowd({ streets, pois, roles: profile.roles, count, random, model: (k, x, z, yaw) => model(k, x, z, yaw), guard: guardOf(year, era.look, townId), houses, dress: dressOf(look.style, year, profile.port) });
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
  const raised = platforms.map((p) => ({ ...p, c: Math.cos(p.yaw), s: Math.sin(p.yaw), over: p.top - ctx.groundAt(p.x, p.z) }));
  const surfaceAt = (gx: number, gz: number) => {
    let y = ctx.groundAt(gx, gz);
    for (const p of raised) {
      const dx = gx - p.x;
      const dz = gz - p.z;
      if (Math.abs(dx) > p.w + p.d || Math.abs(dz) > p.w + p.d) continue;
      if (Math.abs(dx * p.c - dz * p.s) < p.w / 2 && Math.abs(dx * p.s + dz * p.c) < p.d / 2) y = Math.max(y, ctx.groundAt(p.x, p.z) + p.over);
    }
    return y;
  };
  return { taken, id: townId, modelOff, blockOff, key: "", epoch: 0, exact: true, noWall: walled && skipWall, center: [cx, cz], pads: kept, houseGrid, exits, network, open: era.open, razed: !!era.razed, models, blocks, wallHouse, wall, wallModels, walkers, houses, streets, poly, crowd, surfaceAt };
}


export function createTowns(ctx: TownContext) {
  const group = new THREE.Group();
  ctx.scene.add(group);
  const blockLayer = createBlockLayer(group, { shadows: ctx.shadows });
  let year = NaN;
  let near = false;
  let built: Built[] = [];
  let onChange: (models: ModelInstance[]) => void = () => {};
  // Walls brought down by a story (Jericó): seconds since they gave way.
  // Kept here so a rebuild (new ground, new relief) keeps them down.
  const fallen = new Map<string, number>();
  // The walls (cityWalls.ts): one mesh for each town, built in metres around
  // its middle and placed there.
  const makeWall = (): { material: THREE.Material; since: { value: number } } => (ctx.gpu ? ctx.gpu.wall() : createWallMaterial());
  const wallMaterial = makeWall();
  // A town whose walls are falling gets a material of its own (the same
  // shader), with its own time since they gave way.
  const fallMaterials = new Map<string, ReturnType<typeof makeWall>>();
  const wallMeshes = new Map<Built, THREE.Mesh>();
  // Merlons and doors are drawn only this close to the town's edge (world units).
  const WALL_DETAIL = 1500 * METER;
  const wallMesh = (b: Built) => {
    let m = wallMeshes.get(b);
    if (!m && b.wall) {
      m = new THREE.Mesh(b.wall.geometry, wallMaterial.material);
      m.position.set(...b.wall.origin);
      m.scale.setScalar(METER);
      m.castShadow = m.receiveShadow = !!ctx.shadows;
      const c = b.wall.collider;
      m.userData.reach = Math.hypot(c.maxX - c.minX, c.maxZ - c.minZ) / 2 + WALL_DETAIL;
      m.userData.detail = true;
      wallMeshes.set(b, m);
    }
    return m;
  };
  const dropWall = (b: Built) => {
    const m = wallMeshes.get(b);
    if (m) group.remove(m);
    wallMeshes.delete(b);
    b.wall?.geometry.dispose();
  };
  /** Merlons and small detail only near the camera's focus (by draw range: nothing to do per frame). */
  const wallDetail = () => {
    if (!focus) return;
    for (const [b, m] of wallMeshes) {
      const near = Math.hypot(b.center[0] - focus.x, b.center[1] - focus.z) < m.userData.reach;
      if (near === m.userData.detail) continue;
      m.userData.detail = near;
      m.geometry.setDrawRange(0, near ? Infinity : b.wall!.detailStart);
    }
  };
  const drawWalls = () => {
    const now = new Set(built);
    for (const [b, m] of wallMeshes) if (!now.has(b)) group.remove(m);
    for (const b of built) {
      const m = wallMesh(b);
      if (m && !m.parent) group.add(m);
    }
    wallDetail();
  };
  const applyFall = () => {
    for (const b of built) {
      const since = fallen.get(b.id);
      const m = wallMeshes.get(b);
      if (m) {
        if (since == null) m.material = wallMaterial.material;
        else {
          let f = fallMaterials.get(b.id);
          if (!f) fallMaterials.set(b.id, (f = makeWall()));
          f.since.value = since;
          m.material = f.material;
        }
      }
      // The gate models, gone once their blocks take over (debris.ts draws
      // them falling). Rahab's house stood (Josué 6:22, 23).
      for (const w of b.wallModels) w.inst.visible = since == null || since < w.delay + 0.05;
    }
  };
  // The streets: ribbons of packed earth laid on the ground.
  let streetMaterial: THREE.Material;
  if (ctx.gpu) streetMaterial = ctx.gpu.street();
  else {
    streetMaterial = new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    // Streets of packed earth and pebbles.
    streetMaterial.onBeforeCompile = (shader) => withGroundDetail(shader, "soil", 0.8);
  }
  let streetMesh: THREE.Mesh | null = null;
  // The great buildings, each made by monuments.ts, merged into one mesh.
  const monumentMaterial = ctx.gpu ? ctx.gpu.monument() : createMasonryMaterial(METER, {}, undefined, true);
  const monumentCache = new Map<string, THREE.BufferGeometry>();
  let monumentMesh: THREE.Mesh | null = null;
  /** The great buildings merged into one geometry, in steps (`pause` before each), not yet shown. */
  function* monumentSteps(list: Instance[], pause: () => void): Generator<unknown, THREE.BufferGeometry | null, undefined> {
    const parts: THREE.BufferGeometry[] = [];
    const m = new THREE.Matrix4();
    for (const k of list) {
      pause();
      yield "monuments";
      const mo = k.monument!;
      const W = k.w / METER;
      const D = k.d / METER;
      const key = `${mo.id}|${W.toFixed(1)}|${D.toFixed(1)}|${mo.height}|${mo.slope.toFixed(1)}`;
      let g = monumentCache.get(key);
      if (!g) monumentCache.set(key, (g = monument(mo.id, W, D, mo.height, mo.slope)));
      // Metres to world units, turned and set where the block stands.
      m.makeRotationY(k.yaw).premultiply(new THREE.Matrix4().makeTranslation(k.x, k.y, k.z)).multiply(new THREE.Matrix4().makeScale(METER, METER, METER));
      parts.push(g.clone().applyMatrix4(m));
    }
    pause();
    yield "monuments";
    if (!parts.length) return null;
    let count = 0;
    for (const p of parts) count += p.getAttribute("position").count;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const nor = new Float32Array(count * 3);
    const ao = new Float32Array(count);
    let o = 0;
    for (const p of parts) {
      pos.set(p.getAttribute("position").array as Float32Array, o * 3);
      col.set(p.getAttribute("color").array as Float32Array, o * 3);
      nor.set(p.getAttribute("normal").array as Float32Array, o * 3);
      const occ = p.getAttribute("aAO");
      if (occ) ao.set(occ.array as Float32Array, o);
      o += p.getAttribute("position").count;
      p.dispose();
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geometry.setAttribute("color", new THREE.BufferAttribute(col, 3));
    geometry.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
    geometry.setAttribute("aAO", new THREE.BufferAttribute(ao, 1));
    return geometry;
  }
  const attachMonuments = (geometry: THREE.BufferGeometry | null) => {
    if (monumentMesh) {
      group.remove(monumentMesh);
      monumentMesh.geometry.dispose();
      monumentMesh = null;
    }
    if (!geometry) return;
    monumentMesh = new THREE.Mesh(geometry, monumentMaterial);
    monumentMesh.castShadow = monumentMesh.receiveShadow = !!ctx.shadows;
    group.add(monumentMesh);
  };
  // Where streets cross: a grid of cells listing the street points in each.
  let crossings: Map<string, [number, number][]>[] = [];
  const CELL = 5 * METER;
  const cellOf = (x: number, z: number) => `${Math.round(x / CELL)},${Math.round(z / CELL)}`;

  /** The streets' ribbons of these towns as one geometry, in steps (a town each), not yet shown. */
  function* streetSteps(towns: Built[], pause: () => void): Generator<unknown, THREE.BufferGeometry | null, undefined> {
    const pos: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    const nor: number[] = [];
    const c = new THREE.Color();
    let seed = 1;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (const b of towns) {
      pause();
      yield "streets";
      const firstVertex = pos.length / 3;
      const firstIndex = idx.length;
      for (const st of [...b.streets, ...b.exits]) {
        const pts = st.points;
        // The roads out of the gates in the colour of the highways (roads.ts).
        const tone = b.exits.includes(st) ? "#9b8260" : "#8f7a5a";
        for (let i = 0; i < pts.length; i++) {
          const [x, z] = pts[i];
          const [ax, az] = pts[Math.max(0, i - 1)];
          const [bx, bz] = pts[Math.min(pts.length - 1, i + 1)];
          const len = Math.hypot(bx - ax, bz - az) || 1;
          const nx = (-(bz - az) / len) * (st.width / 2);
          const nz = ((bx - ax) / len) * (st.width / 2);
          const base = pos.length / 3;
          for (const side of [-1, 1]) {
            const px = x + nx * side;
            const pz = z + nz * side;
            pos.push(px, ctx.groundAt(px, pz) + 0.25 * METER, pz);
            // Packed earth, a little uneven, worn lighter in the middle.
            c.set(tone).multiplyScalar(0.92 + rnd() * 0.12);
            col.push(c.r, c.g, c.b);
          }
          if (i > 0) idx.push(base - 2, base - 1, base, base - 1, base + 1, base);
        }
      }
      // Its normals now, as computeVertexNormals would make them for the
      // whole mesh (a town's triangles use only its own vertices), so the
      // last step is only the copy into the mesh.
      for (let v = pos.length / 3 - firstVertex; v > 0; v--) nor.push(0, 0, 0);
      for (let t = firstIndex; t < idx.length; t += 3) {
        const [a, b2, c2] = [idx[t] * 3, idx[t + 1] * 3, idx[t + 2] * 3];
        const cbx = pos[c2] - pos[b2], cby = pos[c2 + 1] - pos[b2 + 1], cbz = pos[c2 + 2] - pos[b2 + 2];
        const abx = pos[a] - pos[b2], aby = pos[a + 1] - pos[b2 + 1], abz = pos[a + 2] - pos[b2 + 2];
        const nx = cby * abz - cbz * aby, ny = cbz * abx - cbx * abz, nz = cbx * aby - cby * abx;
        for (const k of [a, b2, c2]) {
          nor[k] += nx;
          nor[k + 1] += ny;
          nor[k + 2] += nz;
        }
      }
      for (let k = firstVertex * 3; k < nor.length; k += 3) {
        const l = Math.hypot(nor[k], nor[k + 1], nor[k + 2]) || 1;
        nor[k] /= l;
        nor[k + 1] /= l;
        nor[k + 2] /= l;
      }
    }
    pause();
    yield "streets";
    if (!pos.length) return null;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    geometry.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    geometry.setIndex(idx);
    return geometry;
  }
  const attachStreets = (geometry: THREE.BufferGeometry | null) => {
    if (streetMesh) {
      group.remove(streetMesh);
      streetMesh.geometry.dispose();
      streetMesh = null;
    }
    if (!geometry) return;
    streetMesh = new THREE.Mesh(geometry, streetMaterial);
    streetMesh.receiveShadow = !!ctx.shadows;
    group.add(streetMesh);
  };

  // Every town on the map: the researched ones, and one for each other place.
  const generated = new Map<string, ReturnType<typeof generatedEra>>();
  // The plans used in each of the last few years. A plan is keyed by the
  // year's highways too, so moving along the timeline made one for every
  // town and every set of highways, and kept them all. The last eight years
  // stay, so going back and forth between two years plans nothing again.
  const generatedUsed: Set<string>[] = [];
  let usedNow = new Set<string>();
  const KEEP_YEARS = BUDGET.keepYears;
  // By age and walls, and by the highways (its gates face them).
  const generatedFor = (p: TownPlace) => {
    const key = `${p.id}|${planKey(p, year)}|${ctx.roads().key}`;
    usedNow.add(key);
    let g = generated.get(key);
    if (!g) generated.set(key, (g = generatedEra(p, year, ctx)));
    return g;
  };
  const pruneGenerated = () => {
    generatedUsed.push(usedNow);
    usedNow = new Set();
    if (generatedUsed.length > KEEP_YEARS) generatedUsed.shift();
    for (const key of generated.keys()) if (!generatedUsed.some((s) => s.has(key))) generated.delete(key);
  };
  const realCenter = new Map<string, [number, number]>();
  for (const t of TOWNS) {
    const c = ctx.centerOf(t.id);
    if (c) realCenter.set(t.id, ctx.project(...c));
  }
  // Every other place's, for telling how far its town is before it is built.
  const placeCenter = new Map(ctx.places.map((p) => [p.id, ctx.project(p.lat, p.lon)] as const));
  // Every town standing in the year is built, near or far: from afar the
  // model layer draws it with less detail, so it looks the same as close in,
  // only simpler. Only the towns near the camera move their people.
  const REACH = 0.35;
  // Past this (30 km) new ground under a town waits until the camera comes (reground).
  const FAR = 3;
  // Each outline's box (contains()).
  const boxes = new WeakMap<[number, number][], number[]>();
  let focus: { x: number; z: number } | null = null;
  let epoch = 0;
  const cache = new Map<string, Built>();
  const allTowns = () => {
    const list: { id: string; era: Era }[] = [];
    if (!near) return list;
    const planned = new Set<string>();
    for (const t of TOWNS) {
      const era = t.eras.find((e) => year >= e.from && year < e.until);
      if (era && realCenter.has(t.id)) {
        list.push({ id: t.id, era });
        planned.add(t.id);
      }
    }
    for (const p of ctx.places) {
      if (planned.has(p.id) || (p.from != null && year < p.from)) continue;
      // A city that is no more: its ruins, as what happened to it left them.
      const ruined = RUINED[p.id]?.find((r) => year >= r.from && year < r.until);
      const fate = ruined?.fate ?? (p.until != null && year >= p.until ? p.fate : undefined);
      if (p.until != null && year >= p.until && !fate) continue;
      const base = generatedFor(p).era;
      // A researched town in years its plan doesn't cover (Jericó rebuilt) gets a generated one.
      list.push({ id: p.id, era: fate ? { ...base, id: `ruins-${fate}`, fate, razed: true, look: base.look } : base });
    }
    return list;
  };
  // What makes a town look different between two years: its era, the
  // buildings standing, the soldiers at its gates.
  const keyOf = (id: string, era: Era) =>
    `${id}|${era.id}|${guardOf(year, era.look, id)}|${era.buildings
      .filter((b) => (b.from == null || year >= b.from) && (b.until == null || year < b.until))
      .map((b) => b.id)
      .join(",")}|${era.inner.filter((w) => w.from == null || year >= w.from).length}|${ctx.roads().key}`;
  // Walls brought down go back up before anything is measured again.
  const raiseWalls = () => {
    for (const b of cache.values()) for (const w of b.wallModels) w.inst.visible = true;
  };
  const regroundOne = (b: Built) => {
    b.models.forEach((m, i) => (m.position.y = ctx.groundAt(m.position.x, m.position.z) + b.modelOff[i]));
    b.blocks.forEach((k, i) => (k.y = ctx.groundAt(k.x, k.z) + b.blockOff[i]));
    // The walls, each part with the ground at its own place along them.
    if (b.wall) regroundWall(b.wall, ctx.groundAt);
    b.epoch = epoch;
    // Close enough to the old ground for afar; built again when the camera comes.
    b.exact = false;
  };
  // How far a town reaches from its centre (streets, houses, blocks, walls,
  // the roads out of its gates), for telling which ground it stands on.
  const extents = new WeakMap<Built, number>();
  const extentOf = (b: Built) => {
    let r = extents.get(b);
    if (r !== undefined) return r;
    r = 0;
    const reach = (x: number, z: number) => (r = Math.max(r!, Math.hypot(x - b.center[0], z - b.center[1])));
    for (const st of [...b.streets, ...b.exits]) for (const [x, z] of st.points) reach(x, z);
    for (const [x, z] of b.houses) reach(x, z);
    for (const k of b.blocks) reach(k.x, k.z);
    for (const m of b.models) reach(m.position.x, m.position.z);
    for (const p of b.poly ?? []) reach(p[0], p[1]);
    // A margin for the pads and anything placed past the last point.
    r += 0.02;
    extents.set(b, r);
    return r;
  };
  const isNear = (b: Built) => !!focus && Math.hypot(b.center[0] - focus.x, b.center[1] - focus.z) < REACH;
  // Phones (memory.ts): a town past WALL_REACH (15 km) is built without its
  // walls (their geometry and relief were ~175 MB for every walled town on
  // the map), and again with them once the camera is within 14 km of it (a
  // margin: a built town's centre is its walls' middle, not the place's
  // point the first build measured from), or when a story brings them down.
  const WALL_REACH = 1.5;
  const wallsAsked = new Set<string>();
  const wallsWanted = (c: [number, number] | undefined, reach = WALL_REACH) => BUDGET.tier !== "low" || !focus || !c || Math.hypot(c[0] - focus.x, c[1] - focus.z) < reach;
  const stale = (b: Built) => (isNear(b) && (!b.exact || b.epoch !== epoch)) || (b.noWall && (wallsAsked.has(b.id) || wallsWanted(b.center, WALL_REACH - 0.1)));

  // For ?depurar: how long the last rebuild took, and each town built in it (ms).
  let lastRebuild = { ms: 0, towns: [] as [string, number][], frames: 0, restarts: 0, planMs: 0, finishMs: 0, changeMs: 0, swapMs: 0 };
  // For the benchmarks (scripts/bench-map/perf/towns.mjs), read without
  // finishing anything: the main thread's time in the towns' building
  // (planning, steps, the swap and what it calls), the longest single piece
  // of it, and how many towns were built in the worker or here.
  const work = { mainMs: 0, longest: 0, longestName: "", worker: 0, inline: 0, lastShownAt: 0 };
  const timeMain = (name: string, ms: number) => {
    work.mainMs += ms;
    if (ms > work.longest) {
      work.longest = ms;
      work.longestName = name;
    }
  };
  /** A task's steps, each timed as main-thread work of the towns. */
  function* timed<T>(name: string, g: Generator<unknown, T, undefined>): Generator<unknown, T, undefined> {
    for (;;) {
      const t0 = performance.now();
      const r = g.next();
      timeMain(typeof r.value === "string" ? `${name} ${r.value}` : name, performance.now() - t0);
      if (r.done) return r.value;
      yield r.value;
    }
  }
  let planMs = 0;
  // Rebuilds asked for while one was under way (?depurar).
  let restarts = 0;
  // A rebuild builds the towns that changed step by step between frames
  // (frameWork.ts, the nearest first), so a new year doesn't hold the map
  // still; the towns shown change together once all are built, so what is
  // drawn is the same as building them at once. Anything that must see the
  // new towns at once (a story's walls, ?depurar) finishes it first (flush).
  type Todo = { id: string; era: Era; key: string };
  // The town being built when a rebuild came (new ground streaming in): it
  // goes on from where it was rather than starting again, so a stream of
  // tiles can't keep a great town from ever being finished. It is regrounded
  // at the end, and built again exactly once the ground rests (stale).
  type Current = { todo: Todo; steps: Generator<unknown, Built, undefined>; epoch: number; cpu: number };
  type Job = { list: Todo[]; todo: Todo[]; done: Map<string, Built>; t0: number; timed: [string, number][]; year: number; frames: number; handle: WorkHandle | null; current: Current | null };
  let job: Job | null = null;
  const stopJob = () => {
    job?.handle?.cancel();
    job = null;
  };
  const rebuild = () => {
    // Towns a rebuild still under way has built already are kept, if still
    // wanted: a new ground (tiles streaming in) only regrounds those away
    // from the focus, as it would have done had they been built at once.
    const carried = job?.done ?? new Map<string, Built>();
    const going = job?.current ?? null;
    if (job) {
      job.handle?.cancel();
      restarts++;
    }
    const tPlan = performance.now();
    const list = allTowns().map((t) => ({ ...t, key: keyOf(t.id, t.era) }));
    planMs = Math.round(performance.now() - tPlan);
    timeMain("plan", performance.now() - tPlan);
    const done = new Map<string, Built>();
    const todo = list.filter((t) => {
      const c = carried.get(t.id);
      if (c && c.key === t.key && (c.epoch === epoch || !isNear(c))) {
        done.set(t.id, c);
        return false;
      }
      const b = cache.get(t.id);
      return !b || b.key !== t.key || stale(b);
    });
    const at = (t: { id: string }) => {
      const c = realCenter.get(t.id) ?? cache.get(t.id)?.center;
      return focus && c ? Math.hypot(c[0] - focus.x, c[1] - focus.z) : Infinity;
    };
    todo.sort((a, b) => at(a) - at(b));
    // The town half built goes on first, if it is still wanted as it was.
    const keep = going && todo.find((t) => t.id === going.todo.id && t.key === going.todo.key);
    if (keep) todo.splice(todo.indexOf(keep), 1);
    job = { list, todo, done, t0: performance.now(), timed: [], year, frames: 0, handle: null, current: keep ? going : null };
    const steps = timed("towns", jobSteps(job));
    if (ctx.work) job.handle = ctx.work.add("towns", steps);
    else runAll(steps);
  };
  /** Builds the job's towns step by step, then shows them once none is left. */
  function* jobSteps(j: Job): Generator<unknown, void, undefined> {
    for (;;) {
      if (!j.current) {
        const t = j.todo.shift();
        if (!t) break;
        // The ground it is built on: a change while it is built is caught when it is shown.
        j.current = { todo: t, epoch, cpu: 0, steps: buildEraSteps(t.id, t.era, j.year, ctx, !wallsAsked.has(t.id) && !wallsWanted(realCenter.get(t.id) ?? placeCenter.get(t.id))) };
      }
      const c = j.current;
      const t1 = performance.now();
      let r: IteratorResult<unknown, Built>;
      try {
        r = c.steps.next();
      } catch (err) {
        // A town that fails to build is left out, not retried at every
        // rebuild (its generator is closed now): the others go on.
        if (ctx.work) ctx.work.fail(`towns ${c.todo.id}`, err);
        else console.error(`towns: ${c.todo.id} failed`, err);
        j.current = null;
        continue;
      }
      c.cpu += performance.now() - t1;
      if (r.done) {
        // Stored before yielding: a rebuild that cancels this job at the
        // yield must find the town done, not carry a finished generator on.
        const b = r.value;
        j.current = null;
        j.timed.push([c.todo.id, Math.round(c.cpu)]);
        work.inline++;
        b.key = c.todo.key;
        b.epoch = c.epoch;
        j.done.set(c.todo.id, b);
        j.frames++;
        yield `${c.todo.id} done`;
        continue;
      }
      // Named for ?depurar's slowest steps: the town and the part just built.
      yield `${c.todo.id} ${r.value}`;
    }
    yield* finishSteps(j);
  }
  // A year change waiting for the timeline to rest (setYear).
  let lastYearAt = -Infinity;
  let settleTimer = 0;
  let settleSince = 0;
  const SETTLE_MAX_MS = 1500;
  const settle = () => {
    clearTimeout(settleTimer);
    settleTimer = 0;
    settleSince = 0;
    rebuild();
    if (near) pruneGenerated();
  };
  /** A rebuild still under way (or waiting for the timeline to rest) is finished now. */
  const flush = () => {
    if (settleTimer) settle();
    job?.handle?.drain();
  };
  /** As flush, with this town's walls built even if it was built without them (a story brings them down). */
  const flushWalls = (id: string) => {
    flush();
    if (BUDGET.tier !== "low" || wallsAsked.has(id)) return;
    wallsAsked.add(id);
    if (built.some((b) => b.id === id && b.noWall)) {
      rebuild();
      flush();
    }
  };
  // The new towns' streets as crossing cells (walkers turn at crossings).
  const crossingsOf = (b: Built) => {
    const grid = new Map<string, [number, number][]>();
    b.streets.forEach((st, s) =>
      st.points.forEach(([x, z], i) => {
        const key = cellOf(x, z);
        const list = grid.get(key);
        if (list) list.push([s, i]);
        else grid.set(key, [[s, i]]);
      })
    );
    return grid;
  };
  /**
   * Shows the job's towns: the heavy part (regrounding, the great buildings'
   * and the streets' meshes) in steps, out of sight; then everything swapped
   * in one step, so no frame shows new streets under old houses.
   */
  function* finishSteps(j: Job): Generator<unknown, void, undefined> {
    let cpu = 0;
    let t = performance.now();
    const pause = () => {
      cpu += performance.now() - t;
      t = performance.now();
    };
    const next = j.list.map((x) => j.done.get(x.id) ?? cache.get(x.id)!);
    for (const b of next)
      if (b.epoch !== epoch) {
        regroundOne(b);
        pause();
        yield "finish";
      }
    const nextCrossings: Map<string, [number, number][]>[] = [];
    for (const b of next) {
      nextCrossings.push(crossingsOf(b));
      pause();
      yield "finish";
    }
    const allBlocks = next.flatMap((b) => b.blocks);
    const monuments = yield* monumentSteps(allBlocks.filter((k) => k.monument), pause);
    const streetGeometry = yield* streetSteps(next, pause);
    // The swap, at once.
    const tFinish = performance.now();
    if (job === j) job = null;
    raiseWalls();
    for (const x of j.list) {
      const fresh = j.done.get(x.id);
      if (!fresh) continue;
      const old = cache.get(x.id);
      if (old && old !== fresh) dropWall(old);
      cache.set(x.id, fresh);
    }
    built = next;
    // On phones (memory.ts) only the towns standing now are kept: going back
    // to a year builds its towns again rather than holding every town seen.
    if (BUDGET.tier === "low") {
      const standing = new Set(j.list.map((x) => x.id));
      for (const [id, b] of cache)
        if (!standing.has(id)) {
          dropWall(b);
          cache.delete(id);
        }
    }
    crossings = nextCrossings;
    ctx.keepPads(new Map(built.map((b) => [b.id, b.pads])));
    blockLayer.draw(allBlocks.filter((k) => !k.monument));
    attachMonuments(monuments);
    drawWalls();
    applyFall();
    attachStreets(streetGeometry);
    const tChange = performance.now();
    onChange(built.flatMap((b) => b.models));
    const end = performance.now();
    pause();
    work.lastShownAt = end;
    lastRebuild = { ms: Math.round(end - j.t0), towns: j.timed.sort((a, b) => b[1] - a[1]), frames: j.frames, restarts, planMs, finishMs: Math.round(cpu - (end - tFinish)), changeMs: Math.round(end - tChange), swapMs: Math.round(tChange - tFinish) };
  }


  return {
    group,
    /** Is this spot inside a built town's walls (or near its middle, for an open town)? */
    /**
     * The towns built now, for their farmland (farmland.ts): middle, radius,
     * outline, the streets out of their gates and what they set down outside
     * (threshing floors, presses, folds, the well), which no field covers.
     */
    countryside() {
      const SPOTS: Record<string, number> = { "threshing-floor": 14, "olive-press": 9, "wine-press": 9, sheepfold: 12, well: 8, cart: 5 };
      return built.map((b) => ({
        id: b.id,
        key: b.key,
        x: b.center[0],
        z: b.center[1],
        r: b.poly ? Math.max(...b.poly.map(([x, z]) => Math.hypot(x - b.center[0], z - b.center[1]))) : 60 * METER,
        poly: b.poly,
        open: b.open,
        razed: b.razed,
        exits: b.exits.map((e) => ({ points: e.points, width: e.width })),
        spots: b.models.filter((m) => SPOTS[m.model] != null).map((m) => [m.position.x, m.position.z, SPOTS[m.model] * METER] as [number, number, number]),
      }));
    },
    contains(x: number, z: number) {
      return built.some((b) => {
        if (!b.poly) return false;
        // A box first: asked thousands of times a frame by the plants.
        let box = boxes.get(b.poly);
        if (!box) boxes.set(b.poly, (box = b.poly.reduce((m, [px, pz]) => [Math.min(m[0], px), Math.min(m[1], pz), Math.max(m[2], px), Math.max(m[3], pz)], [Infinity, Infinity, -Infinity, -Infinity])));
        return x > box[0] && z > box[1] && x < box[2] && z < box[3] && inside(x, z, b.poly);
      });
    },
    /** Brings a town's walls down: seconds since they gave way, or null standing. */
    fall(id: string, since: number | null) {
      flushWalls(id);
      if (fallen.get(id) === (since ?? undefined)) return;
      if (since != null) fallen.set(id, since);
      else fallen.delete(id);
      applyFall();
    },
    /**
     * A town's walls as pieces to break (debris.ts): each stretch, tower and
     * gate with its size, when it gives way and which way is out. Not the
     * part with Rahab's house, which stood.
     */
    breakables(id: string, color: string): Breakable[] {
      flushWalls(id);
      const b = built.find((t) => t.id === id);
      if (!b) return [];
      // Each stretch of wall (~10 m) and each tower, at the ground under it.
      const out: Breakable[] = (b.wall?.pieces ?? []).map((p) => ({ ...p, color }));
      for (const { inst: p, delay } of b.wallModels) {
        const m = MODELS[p.model].meters;
        const st = p.stretch ?? [1, 1, 1];
        out.push({ x: p.position.x, z: p.position.z, y: p.position.y, yaw: p.yaw, w: m[0] * st[0] * p.scale, h: m[1] * st[1] * p.scale, d: m[2] * st[2] * p.scale, delay, out: [Math.sin(p.yaw), Math.cos(p.yaw)], color });
      }
      return out;
    },
    /** A built town's wall, as world x, z points (none when it isn't built). */
    outline: (id: string) => (flush(), built).find((b) => b.id === id)?.poly ?? null,
    /**
     * What each built town takes on the ground, for what grows round it
     * (read only): its outline, middle, the great buildings' and pools'
     * footprints (half sizes, turned by yaw) and its houses (fields are farmland.ts).
     */
    layouts: () => built.map((b) => ({ id: b.id, outline: b.poly, center: b.center, taken: b.taken, houses: b.houses })),
    /**
     * Where smoke rises in the towns near the camera: a few bread ovens in
     * each town, a campfire in each camp. Key changes when the set changes.
     */
    hearths() {
      const out: { x: number; z: number; camp: boolean }[] = [];
      for (const b of built) {
        if (!isNear(b)) continue;
        const camp = cache.get(b.id)?.models.some((m) => m.model === "tent") ?? false;
        if (camp) out.push({ x: b.center[0], z: b.center[1], camp: true });
        const step = Math.max(1, Math.floor(b.houses.length / 5));
        for (let i = 0; i < b.houses.length && out.length < 40; i += step) out.push({ x: b.houses[i][0], z: b.houses[i][1], camp: false });
      }
      return out;
    },
    /** The towns built at real size now (their symbols step aside). */
    standing: () => new Set(built.map((b) => b.id)),
    /** Where the camera looks: the towns within reach are built. */
    setFocus(x: number, z: number) {
      focus = { x, z };
      if (near && !job && built.some(stale)) rebuild();
      wallDetail();
    },
    onModels(fn: (models: ModelInstance[]) => void) {
      onChange = fn;
    },
    /** The blocks built now (great buildings drawn in code, pools): the name tags find them here (inspect.ts). */
    blocks: () => built.flatMap((b) => b.blocks),
    /** Where a person stands here: the ground, or a town's platform, court or step under them. */
    surfaceAt(x: number, z: number) {
      let y = -Infinity;
      for (const b of built) if (Math.hypot(x - b.center[0], z - b.center[1]) < 3000 * METER) y = Math.max(y, b.surfaceAt(x, z));
      return y;
    },
    setYear(y: number) {
      if (y === year) return;
      year = y;
      // Years coming fast (the timeline dragged): the towns wait for it to
      // rest (BUDGET.settleMs), or at most SETTLE_MAX_MS while it keeps
      // moving. Ten years scrubbed through used to start ten rebuilds, each
      // holding the last one's towns while it built: the peak that made iOS
      // reload the page. A single change still builds at once.
      const now = performance.now();
      const quick = now - lastYearAt < BUDGET.settleMs;
      lastYearAt = now;
      clearTimeout(settleTimer);
      settleTimer = 0;
      if (quick && now - (settleSince || now) < SETTLE_MAX_MS) {
        settleSince ||= now;
        // The rebuild under way is for a year already gone.
        stopJob();
        settleTimer = window.setTimeout(settle, BUDGET.settleMs);
        return;
      }
      settle();
    },
    /** Hidden in Hoy. */
    setShown(on: boolean) {
      if (on === near) return;
      near = on;
      rebuild();
    },
    /** Moves the people and the flocks (seconds since the last call). */
    tick(dt: number) {
      if (!near || !focus) return false;
      let moved = false;
      built.forEach((b, bi) => {
        // Only the towns near where the camera looks: the others stand still.
        if (Math.hypot(b.center[0] - focus!.x, b.center[1] - focus!.z) > REACH) return;
        if (b.crowd?.step(dt, b.surfaceAt)) moved = true;
        for (const w of b.walkers) {
          if (w.wait > 0) {
            w.wait -= dt;
            continue;
          }
          if (w.street != null) {
            // Along its street; at a crossing, now and then into the other street.
            const st = b.streets[w.street];
            const before = Math.floor(w.at!);
            w.at! += (w.dir! * w.speed * dt) / (4 * METER);
            if (w.at! <= 0 || w.at! >= st.points.length - 1) {
              w.at = Math.max(0, Math.min(st.points.length - 1.001, w.at!));
              w.dir = -w.dir!;
              w.wait = Math.random() < 0.5 ? 1 + Math.random() * 4 : 0;
            } else if (Math.floor(w.at!) !== before) {
              const [px, pz] = st.points[Math.floor(w.at!)];
              const others = crossings[bi]?.get(cellOf(px, pz))?.filter(([s]) => s !== w.street);
              if (others?.length && Math.random() < 0.35) {
                const [s, i] = others[Math.floor(Math.random() * others.length)];
                w.street = s;
                w.at = i;
                w.dir = Math.random() < 0.5 ? 1 : -1;
              } else if (Math.random() < 0.01) w.wait = 3 + Math.random() * 6; // a word with a neighbour
            }
            const pts = b.streets[w.street].points;
            const i0 = Math.min(pts.length - 2, Math.floor(w.at!));
            const t = w.at! - i0;
            const [ax, az] = pts[i0];
            const [bx, bz] = pts[i0 + 1];
            const len = Math.hypot(bx - ax, bz - az) || 1;
            const x = ax + (bx - ax) * t + (-(bz - az) / len) * w.side!;
            const z = az + (bz - az) * t + ((bx - ax) / len) * w.side!;
            w.inst.position.set(x, ctx.groundAt(x, z), z);
            w.inst.yaw = Math.atan2((bx - ax) * w.dir!, (bz - az) * w.dir!);
            moved = true;
            continue;
          }
          const p = w.inst.position;
          const nx = p.x + Math.sin(w.heading) * w.speed * dt;
          const nz = p.z + Math.cos(w.heading) * w.speed * dt;
          let onHouse = false;
          b.houseGrid.near(nx, nz, 5 * METER, () => (onHouse = true));
          const blocked = (w.poly && !inside(nx, nz, w.poly)) || Math.hypot(nx - w.home[0], nz - w.home[1]) > w.range || onHouse;
          if (blocked) {
            // Turn and, for an animal, graze a moment.
            w.heading += Math.PI * (0.5 + Math.random());
            if (w.range !== Infinity) w.wait = 1 + Math.random() * 4;
          } else {
            p.set(nx, ctx.groundAt(nx, nz), nz);
            // Wandering a little as they go.
            w.heading += (Math.random() - 0.5) * dt * 0.6;
            if (w.range !== Infinity && Math.random() < dt * 0.15) w.wait = 2 + Math.random() * 5;
          }
          w.inst.yaw = w.heading;
          moved = true;
        }
      });
      return moved;
    },
    /**
     * For the walk: whether a body of radius r (world units) at x, z would be
     * inside a house, a great building, a wall or a tower (a gate lets
     * people through, its sides don't).
     */
    blocked(x: number, z: number, r: number) {
      const inBox = (cx: number, cz: number, yaw: number, hw: number, hd: number) => {
        const dx = x - cx;
        const dz = z - cz;
        const lx = dx * Math.cos(yaw) - dz * Math.sin(yaw);
        const lz = dx * Math.sin(yaw) + dz * Math.cos(yaw);
        return Math.abs(lx) < hw + r && Math.abs(lz) < hd + r;
      };
      for (const b of built) {
        if (Math.hypot(b.center[0] - x, b.center[1] - z) > 0.3) continue;
        for (const [hx, hz] of b.houses) if (Math.abs(hx - x) < 5 * METER && Math.abs(hz - z) < 5 * METER && Math.hypot(hx - x, hz - z) < 3.4 * METER + r) return true;
        // Not the footings: low, under what stands on them (and a gate's passage).
        for (const k of b.blocks) if (k.kind !== KIND.footing && (!k.monument || k.monument.height > 1.5)) if (Math.abs(k.x - x) < k.w + k.d && Math.abs(k.z - z) < k.w + k.d && inBox(k.x, k.z, k.yaw, k.w / 2, k.d / 2)) return true;
        if (b.wall && wallBlocks(b.wall.collider, x, z, r)) return true;
        for (const m of [...b.wallModels.map((w) => w.inst), ...(b.wallHouse ? [b.wallHouse] : [])]) {
          const p = m.position;
          if (Math.abs(p.x - x) > 0.004 || Math.abs(p.z - z) > 0.004) continue;
          const size = MODELS[m.model]?.meters ?? [10, 10, 8];
          const sx = (m.stretch?.[0] ?? 1) * m.scale;
          if (m.model === "city-gate") {
            // The two sides of the gate, the way through between them.
            const half = (size[0] * sx * METER) / 2;
            const along = Math.cos(m.yaw);
            const across = -Math.sin(m.yaw);
            for (const side of [-1, 1])
              if (inBox(p.x + along * side * half * 0.7, p.z + across * side * half * 0.7, m.yaw, half * 0.3, (size[2] * METER) / 2)) return true;
            continue;
          }
          if (inBox(p.x, p.z, m.yaw, (size[0] * sx * METER) / 2, (size[2] * m.scale * METER) / 2)) return true;
        }
      }
      return false;
    },
    /** For the walk: the street point nearest x, z in a town close by, if any. */
    streetNear(x: number, z: number) {
      flush();
      let best: [number, number] | null = null;
      let bd = 0.02;
      for (const b of built)
        for (const st of b.streets)
          for (const [px, pz] of st.points) {
            const d = Math.hypot(px - x, pz - z);
            if (d < bd) {
              bd = d;
              best = [px, pz];
            }
          }
      return best;
    },
    /** For the benchmarks: the towns' main-thread time so far, without finishing anything. */
    workStats: () => ({ ...work, longest: Math.round(work.longest * 10) / 10, mainMs: Math.round(work.mainMs) }),
    resetLongest() {
      work.longest = 0;
      work.longestName = "";
    },
    /**
     * For the benchmarks: each town shown now, hashed (without finishing
     * anything): `layout` its models' kinds and places on the map, streets,
     * exits, houses, blocks, pads and crowd; `heights` how high each stands;
     * `wall` its wall's mesh. Equal hashes, the same towns.
     */
    fingerprint() {
      const hash = (text: string) => {
        let x = 2166136261;
        for (let i = 0; i < text.length; i++) x = Math.imul(x ^ text.charCodeAt(i), 16777619);
        return (x >>> 0).toString(36);
      };
      const f = (n: number | undefined) => (n == null ? "-" : String(n));
      const towns: Record<string, { models: number; layout: string; heights: string; wall: string; crowd: number }> = {};
      const all: string[] = [];
      for (const b of built) {
        const layout: string[] = [];
        const heights: string[] = [];
        for (const m of b.models) {
          if (m.dynamic) {
            layout.push(m.model);
            continue;
          }
          layout.push(`${m.model} ${f(m.position.x)} ${f(m.position.z)} ${f(m.yaw)} ${f(m.scale)} ${m.stretch?.map(f).join(",") ?? ""} ${m.tilt?.map(f).join(",") ?? ""}`);
          heights.push(f(Math.round(m.position.y * 1e7)));
        }
        for (const st of [...b.streets, ...b.exits]) layout.push(`st ${f(st.width)} ${st.points.map(([x, z]) => `${f(x)},${f(z)}`).join(" ")}`);
        layout.push(`houses ${b.houses.map(([x, z]) => `${f(x)},${f(z)}`).join(" ")}`);
        for (const k of b.blocks) {
          layout.push(`bl ${k.part} ${f(k.x)} ${f(k.z)} ${f(k.w)} ${f(k.d)} ${f(k.yaw)} ${k.color} ${f(k.kind)} ${k.monument ? `${k.monument.id} ${k.monument.height} ${k.monument.slope}` : ""}`);
          heights.push(`${f(Math.round(k.y * 1e7))} ${f(Math.round(k.h * 1e7))}`);
        }
        for (const p of b.pads) layout.push(`pad ${f(p.x)} ${f(p.z)} ${f(p.hw)} ${f(p.hd)} ${f(p.yaw)} ${f(p.y)} ${f(p.limit)}`);
        for (const a of b.crowd?.agents ?? []) layout.push(`ag ${a.role} ${a.home} ${f(a.speed)} ${f(a.lane)} ${a.members.map((m) => `${m.inst.model}/${m.behind}/${m.side}`).join(" ")}`);
        const wall: string[] = [];
        if (b.wall) {
          const pos = b.wall.geometry.getAttribute("position").array as Float32Array;
          let sum = 0;
          for (let i = 0; i < pos.length; i++) sum += pos[i] * ((i % 7) + 1);
          wall.push(`${pos.length} ${b.wall.detailStart} ${b.wall.pieces.length} ${b.wall.gates.map((g) => `${f(g.x)},${f(g.z)}`).join(" ")} ${Math.round(sum)}`);
        }
        const t = { models: b.models.length, layout: hash(layout.join("\n")), heights: hash(heights.join("\n")), wall: hash(wall.join("\n")), crowd: b.crowd?.agents.length ?? 0 };
        towns[b.id] = t;
        all.push(`${b.id} ${t.layout}`);
      }
      const meshSum = (m: THREE.Mesh | null) => {
        if (!m) return "none";
        const pos = m.geometry.getAttribute("position").array as Float32Array;
        let sum = 0;
        for (let i = 0; i < pos.length; i++) sum += Math.round(pos[i] * 1e5) * ((i % 7) + 1);
        return `${pos.length}:${sum}`;
      };
      return { all: hash(all.join("\n")), towns, streets: meshSum(streetMesh), monuments: meshSum(monumentMesh), building: !!job };
    },
    /** For ?depurar: the last rebuild's time and the towns built in it, slowest first (ms). */
    rebuildStats: () => (flush(), lastRebuild),
    /** For ?depurar: how a town's streets hold together (parts, share of the largest, gates that reach the market). */
    network: (id: string) => (flush(), built).find((t) => t.id === id)?.network ?? null,
    /** For ?depurar: a town's walls (gates, pieces, triangles) and its mesh. */
    wall(id: string) {
      flush();
      const b = built.find((t) => t.id === id);
      return b?.wall ? { ...b.wall, mesh: wallMeshes.get(b) ?? null, houseModel: b.wallHouse ?? null } : null;
    },
    /** For ?depurar: a town's streets and the roads out of its gates. */
    streets: (id: string) => {
      flush();
      const b = built.find((t) => t.id === id);
      return b ? { streets: b.streets, exits: b.exits } : null;
    },
    /** For ?depurar: where a town's crowd is and what each one is doing. */
    people(id: string) {
      flush();
      const b = built.find((t) => t.id === id);
      return b?.crowd?.agents.map((a) => ({ role: a.role, goal: a.goal, model: a.inst.model, x: a.inst.position.x, z: a.inst.position.z, linger: a.linger, inst: a.inst })) ?? [];
    },
    /**
     * The ground changed (relief, fine tiles): build again on it. With
     * `areas` (tiles streamed in or let go, boxes in world units) only the
     * towns that stand on them; the rest keep their ground, and if none
     * does nothing is built (a rebuild of the towns by the camera takes
     * about a second).
     */
    reground(areas?: { min: { x: number; z: number }; max: { x: number; z: number } }[]) {
      epoch++;
      if (areas) {
        const touched = (b: Built) => {
          const r = extentOf(b);
          return areas.some((a) => Math.hypot(b.center[0] - Math.min(Math.max(b.center[0], a.min.x), a.max.x), b.center[1] - Math.min(Math.max(b.center[1], a.min.z), a.max.z)) <= r);
        };
        // Built on the ground as it still is there: current as they stand.
        // Far from the view (tiles 100 km off come and go as the camera
        // turns), a town on new ground waits until the camera comes near,
        // when it is built again exactly (setFocus): there a few metres of
        // ground are less than a pixel, and regrounding means drawing all
        // the towns' blocks and streets again (~1 s).
        const keep = (b: Built) => {
          if (b.epoch !== epoch - 1) return;
          if (!touched(b)) b.epoch = epoch;
          else if (focus && Math.hypot(b.center[0] - focus.x, b.center[1] - focus.z) > FAR) {
            b.exact = false;
            b.epoch = epoch;
          }
        };
        for (const b of cache.values()) keep(b);
        if (job) for (const b of job.done.values()) keep(b);
        if (!job && built.every((b) => b.epoch === epoch)) return;
      }
      if (near) rebuild();
    },
    dispose() {
      stopJob();
      clearTimeout(settleTimer);
      blockLayer.dispose();
      streetMesh?.geometry.dispose();
      streetMaterial.dispose();
      monumentMesh?.geometry.dispose();
      monumentMaterial.dispose();
      for (const g of monumentCache.values()) g.dispose();
      for (const b of cache.values()) dropWall(b);
      wallMaterial.material.dispose();
      for (const f of fallMaterials.values()) f.material.dispose();
      ctx.scene.remove(group);
    },
  };
}
