// How a town's things stand on the ground (townBuild.ts), and the variety
// each modelled house gets from its place: its proportions and what its
// household leaves on the roof and in the yard.
import * as THREE from "three";
import HOUSE_SPOTS from "@/data/house-spots.json";
import { METER, MODELS, type ModelInstance } from "./models";
import { PROCEDURAL } from "./buildings";
import type { TownStone } from "./cityProfiles";

// --- Standing on the ground --------------------------------------------------
// A thing is set on the ground by sampling it over its footprint, not only
// at its centre: on a slope one side of a house would float and the other
// sink into the hill.
//
// - Buildings (houses, walls, towers, great buildings) stand with their
//   floor at the uphill side, sunk into it at most `BURY`, and a footing of
//   stone the colour of the land's building stone fills down to the ground
//   on the downhill side (Perspicacia «Casa»: houses on stone foundations).
// - A house on a steep slope is dug further into it (`sinkOf`), as far as its
//   door allows, and what still stands out downhill is a lower storey of the
//   house (`CELLAR`), not a pedestal.
// - A gate's passage is at the ground where the street goes through it.
// - Low things lying on the ground (carts, threshing floors, folds, wine
//   presses, rubble) lean a little with the slope; others stand upright,
//   a little into the ground.
// - People and animals stand where their feet are (they move).
export const BUILT = /^(house-(?!shell)|rahab-house|wall-section|wall-tower|city-gate|antonia$|palacio-|portico-|casa-bosque|templo-|temple-(?!altar|molten)|tabernacle|ziggurat|ishtar-gate|parthenon|artemis-temple|roman-theatre|aqueduct|lighthouse)/;
export const LEANS = /^(cart|threshing-floor|sheepfold|wine-press|woodpile|rubble|wall-stub|house-shell|tent$)/;
export const PROPS = new Set([...Object.keys(PROCEDURAL), "tent", "temple-altar", "temple-molten-sea", "chariot-egypt", "fishing-boat"]);
// A building's uphill side may be sunk this much before its floor rises (m).
export const BURY = 0.7;
// A house may be dug this deep into a steep hill (m), and at most half its
// own height: its back wall in the ground, the roof still over it.
const DUG = 3;
/**
 * How far (m) a house's front wall and doorways may stand back from its
 * box's edge, under eaves and arches (0.2-0.7 m in the models of 2026-12-24).
 * On Rabá's slope of 0.8 the hill rises half a metre in between.
 */
export const SET_BACK = 0.8;
/** One turned to face down the slope (townSlopes.ts) is dug in up to this share of its height: its door is on the open side, whatever the hill behind it. */
export const DIG_SHARE = 0.62;
/**
 * Models with the ground they were made on still under them: a slab of grey
 * earth as wide as the house, its top this high (m) over their foot. They
 * stand that much deeper, the slab in the hill or in their terrace.
 */
export const SLAB: Record<string, number> = { "house-jud-m2": 0.16, "house-isr-m2": 0.16 };
/** Models whose own yard lies in the middle of the house (the open spots measured near the ground; `house-cla-m0`'s is paved with a pool, so none was measured). */
const courts = new Map<string, boolean>([["house-cla-m0", true]]);
export const hasCourt = (id: string) => {
  let yes = courts.get(id);
  if (yes === undefined) {
    const [w, , d] = MODELS[id]?.meters ?? [8, 4, 8];
    yes = ((HOUSE_SPOTS as Record<string, number[][]>)[id] ?? []).some(([x, z, y]) => y < 1 && Math.abs(x) < w * 0.32 && Math.abs(z) < d * 0.32);
    courts.set(id, yes);
  }
  return yes;
};
/**
 * How deep (m) the floor of a house `high` metres tall lies under the uphill
 * side of the ground it stands on, which falls `drop` metres across it. One
 * with its yard inside its walls less: the hill would come up through the
 * yard, which starts about a fifth of the way across.
 */
export const sinkOf = (id: string, drop: number, high: number) => Math.max(BURY, Math.min(DUG, high * 0.5, hasCourt(id) ? drop * 0.18 + 0.25 : drop * 0.6));
/** A door facing a hill this much higher (m) than the ground behind the house opens downhill instead. */
export const TURNED = 1.8;
/** From this height on (m) a house's base is a lower storey, with its windows. */
export const CELLAR = 2.2;
// No footing under a drop smaller than this (m): it wouldn't show.
export const FOOTING_MIN = 0.35;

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
/** How wide a quarter of a town is, from the middle of one to the next. */
const QUARTER = 55 * METER;
/**
 * A number from 0 to 1 that changes slowly over a town, for what a whole
 * quarter shares (how old its plaster is, how closely it is built): with each
 * house drawn by itself, every quarter had the same mixture and a town read as
 * one pattern.
 */
export function quarterOf(x: number, z: number, salt = 0) {
  const i = Math.floor(x / QUARTER);
  const j = Math.floor(z / QUARTER);
  const u = x / QUARTER - i;
  const v = z / QUARTER - j;
  const su = u * u * (3 - 2 * u);
  const sv = v * v * (3 - 2 * v);
  const at = (a: number, b: number) => hashOf(a * 1e-3, b * 1e-3, salt);
  const n = (at(i, j) * (1 - su) + at(i + 1, j) * su) * (1 - sv) + (at(i, j + 1) * (1 - su) + at(i + 1, j + 1) * su) * sv;
  // (Between four numbers the middle comes up most: spread out again.)
  return Math.max(0, Math.min(1, (n - 0.5) * 1.5 + 0.5));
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
/** `bare`: a spot with something built on it already (townRooms.ts). */
export function houseExtras(house: ModelInstance, bare = -1): ModelInstance[] {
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
  const order = spots.map((sp, i) => ({ sp, i, key: hashOf(hx, hz, 10 + i) })).sort((a, b) => a.key - b.key);
  for (const [n, { sp, i }] of order.entries()) {
    if (out.length >= 3) break;
    if (i === bare) continue;
    const [x, z, y, r] = sp;
    const roof = y > 1;
    // Half the spots stay bare. Decide before looking up everything
    // that would fit there: the draw depends only on the spot's index.
    if (hashOf(hx, hz, 50 + n) > 0.5) continue;
    const room = r * house.scale * Math.min(sx, sz);
    rooms ??= new Map(EXTRAS.map((e) => [e, roomFor(e)]));
    const fits = EXTRAS.filter((e) => !used.has(e) && (roof ? e.roof : e.yard) && rooms!.get(e)! <= room);
    if (!fits.length) continue;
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
/** A thing's box on the ground: its middle, how it is turned and half its sides (world units). */
export type Box = { x: number; z: number; yaw: number; hw: number; hd: number };
/** The gap between two turned boxes, the widest of those seen along either's sides; under 0, how far they reach into each other. */
export function gapBetween(a: Box, b: Box) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  let gap = -Infinity;
  for (let i = 0; i < 4; i++) {
    const t = (i < 2 ? a.yaw : b.yaw) + (i % 2 ? Math.PI / 2 : 0);
    const half = Math.abs(Math.cos(a.yaw - t)) * a.hw + Math.abs(Math.sin(a.yaw - t)) * a.hd + Math.abs(Math.cos(b.yaw - t)) * b.hw + Math.abs(Math.sin(b.yaw - t)) * b.hd;
    gap = Math.max(gap, Math.abs(dx * Math.cos(t) - dz * Math.sin(t)) - half);
  }
  return gap;
}
/** The stone a footing is built of, by what stands on it. */
// The footings in the town's own stone where its land has one (cityProfiles.ts
// townStone, as its walls), else by the house's style (row 2).
const LAND_FOOTING: Partial<Record<TownStone, string>> = { basalt: "#57524c", coast: "#a3957a", marble: "#cfc6b3", ashlar: "#c4baa5" };
export const footingColor = (model: string, land: TownStone | null = null) =>
  // (The land's own houses in a Greek or Roman town stand on field stone, as anywhere else.)
  land === "ashlar" && model.startsWith("house-jud")
    ? "#c4ab8b"
    : land && LAND_FOOTING[land] && !model.startsWith("house-egy") && !model.startsWith("house-mes")
    ? LAND_FOOTING[land]!
    : model.startsWith("house-bas")
    ? "#57524c" // Galilee's basalt
    : model.startsWith("house-egy") || model.startsWith("house-mes")
      ? "#a08b6c" // a rubble base under mud brick
      : model.startsWith("house-cla")
        ? "#cfc6b3"
        : model.startsWith("house-jud")
          ? "#cdb294" // the same limestone, warm as the houses' own walls
          : /^(antonia|palacio-|portico-|casa-|templo-|temple-)/.test(model)
            ? "#bfb193" // Judea's limestone
            : "#b89f7c"; // fieldstone
/**
 * The walls of its yards: as the footings, but round the Mar de Galilea the
 * basalt laid in brown mud, as its houses' own walls (cityProfiles.ts). In the
 * bare stone's near black they read as slabs stood on end between the houses.
 */
export const yardColor = (model: string, land: TownStone | null = null) => {
  // (Egypt's and Mesopotamia's of sun-dried brick, as their houses: webgpu/blocks.ts.)
  if (model.startsWith("house-egy") || model.startsWith("house-mes")) return "#bb9a6c";
  const c = footingColor(model, land);
  return c === LAND_FOOTING.basalt ? "#9c8468" : c;
};
/** Ground samples over a footprint (half sizes hw, hd, turned by yaw): n×n points, corners and edges included. */
export function sampleFootprint(ground: (x: number, z: number) => number, x: number, z: number, yaw: number, hw: number, hd: number, n: number) {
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
export const samplesFor = (hw: number, hd: number) => Math.min(12, Math.max(3, Math.ceil((2 * Math.max(hw, hd)) / (15 * METER)) + 1));
/** A person's build: how much wider and deeper than their model (webgpu/dress.ts gives them their clothes). */
export function buildOf(id: string, x: number, z: number): [number, number, number] {
  // Most about as modelled, a few clearly thin or stout (squared: more in the middle).
  const h = hashOf(x, z, 8) * 2 - 1;
  const b = h * Math.abs(h) * (id === "israelite-child" || id === "girl" ? 0.06 : 0.13);
  return [1 + b, 1, 1 + b * 1.25];
}

/** Whether the houses are varied (?variar=0 or the worker's setHouseVariety: as modelled). */
export const houseVariety = () => VARY;
