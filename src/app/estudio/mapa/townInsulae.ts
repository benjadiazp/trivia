// What fills a walled town of the land between its modelled houses
// (townBuild.ts): blocks of rooms wall to wall, round small courtyards, as such
// towns were. Perspicacia «Casa»: houses of rooms some 3.5 to 4.5 m across,
// round a yard with its oven, their flat roofs of beams, branches and earth
// with a parapet (Deuteronomio 22:8), an outside stair or a ladder up to them,
// and so close that one could walk from roof to roof; «Calle»: narrow winding
// lanes. Set down alone, a few models over and over on bare earth, a town read
// as a camp of houses; here they are what stands out along its lanes.
//
// The rooms grow from what stands already, each against a wall of a house or of
// another room, as a household builds on: first the houses' neighbours, then
// theirs, until a lane, a door's way or another room stops them. The ground is
// kept as a grid of half-metre squares, so asking what stands there is one look.
//
// In Mesopotamia (`river`), whole houses in place of rooms: four wings of mud
// brick round an inner court, blank to the street but for one door, wall to wall.
// Perspicacia «Casa»: as a rule a single door gave onto the court, and from it
// one went into every room; roofs one could walk across, some houses of two
// storeys; «Arquitectura»: the south of Mesopotamia, without wood or stone, built
// above all with mud brick; at Ur, streets and buildings of two storeys. Between them
// walled gardens, with date palms in the south and olive trees in the north: «Cálah» had gardens and orchards within its
// walls, and the exiles in Babilonia were told to plant theirs (Jeremías 29:5). How
// large the houses are, how many gardens and where, is ours.
//
// Egypt's the same way (`river`): Perspicacia «Egipto»: common houses, and even
// palaces, of adobe; those of some size round open courts, where the bread was
// kneaded and the food cooked (Éxodo 8:3); the rich had gardens and orchards.
// That they stood wall to wall, and their flat roofs, is ours: nothing read says.
//
// In the Greek and Roman cities (`tiled`), blocks under tiles round an inner
// court. Roma's rich lived in palatial homes on its hills, its common people in
// the valleys (Perspicacia «Roma»): on its high ground (`rich`) large houses of one or
// two floors with gardens between them; how large, how many gardens and how far down are ours.
// The rest lived crowded in tenements of several floors, at most 21 m
// high by Augusto's order, between narrow winding streets (Perspicacia «Roma»);
// they had an inner court, every front on a street and, on the ground floor,
// flats let as shops (TNM de estudio, "Bloques de viviendas en la antigua Roma",
// drawn with pitched roofs and red over the windows). A city of the first century
// had houses of more than one floor along its paved streets and, lower down,
// small ones heaped in alleys or round little courts, and mansions with walled
// gardens (La Atalaya 1/1/2010). That those of the other cities had courts and
// tiles like Roma's, of one to three floors, is ours.
//
// In a place without walls (`village`), groups of them and open ground between:
// in Capernaúm, houses of one storey, likely gathered round a court they shared,
// whose groups made the streets and passages (La Atalaya 1/1/2010, pages 16-18).
// That other villages were alike, and how far apart, is ours.
//
// Worked out from where the houses stand, never from the town's seeded draws,
// and all of one shape with the yards and rooms there were (no draws of their own).
import { FLOOR, KIND, PITCH, WING, type Instance } from "./cities";
import { METER } from "./models";
import { hashOf, quarterOf, sampleFootprint, type Box } from "./townStanding";
import type { Street } from "./streets";

const M = METER;
/** What a square of the ground holds: nothing, a way or something no room may touch, a wall to build against, a courtyard. */
const FREE = 0;
const KEPT = 1;
const WALL = 2;
const COURT = 3;
/** A terrace before a house's door: built up to its very edge, or a walker who drops off it is shut in the slot. */
const TERRACE = 4;

/** A room's sides (m): the least, and what most have. */
const LEAST = 2.3;
const SIDE = [3.1, 5];
const DEEP = [3.2, 4.8];
/** What is tried against a wall: its sides (m), the least of them, the share of that size tried in turn, and from what depth it leaves room for another behind. */
type Cut = { side: number[]; deep: number[]; least: number; sizes: number[]; split: number };
const ROOM: Cut = { side: SIDE, deep: DEEP, least: LEAST, sizes: [1, 0.72], split: 6.2 };
/** Smaller, for what is still bare. */
const TIGHT: Cut = { ...ROOM, sizes: [0.72, 0.5] };
/** Mesopotamia's: a house round its court, a walled garden, and the rooms and stores between them, larger so as to be fewer. */
const HOUSE: Cut = { side: [10, 15], deep: [10, 14.5], least: 8, sizes: [1, 0.75], split: Infinity };
const GARDEN: Cut = { side: [13, 24], deep: [12, 20], least: 9, sizes: [1, 0.7], split: Infinity };
/** Roma's tenements, and what fills the ground they leave; the other cities' houses. */
const TENEMENT: Cut = { side: [15, 26], deep: [14, 22], least: 10, sizes: [1, 0.72], split: Infinity };
const SMALL: Cut = { side: [6.5, 11], deep: [6.5, 10], least: 5.6, sizes: [1, 0.85], split: Infinity };
/** The homes of Roma's rich, the gardens that fill the ground they leave, and the share of the places behind them that are gardens. */
const MANSION: Cut = { side: [18, 29], deep: [17, 26], least: 11, sizes: [1, 0.75], split: Infinity };
const GROUNDS: Cut = { side: [8, 16], deep: [6, 14], least: 4.5, sizes: [1, 0.7], split: Infinity };
const RICH_GARDENS = 0.6;
/** How many floors, least and most: Roma, and elsewhere. */
const FLOORS = { roma: [3, 6], other: [1, 3] };
const STORE: Cut = { side: [4, 8], deep: [3.4, 5.4], least: 3.2, sizes: [1, 0.75], split: 7 };
/** The share of its places that become a garden, by quarter; and from this many houses in from the lane, most do. */
const GARDENS = [0.02, 0.2];
const DEEP_IN = 3;
/**
 * In Mesopotamia and Egypt: how wide a passage is cut between two houses to one behind them (m),
 * and what is left at least of the house, the store or the garden that gives the ground for it.
 * That they had such passages is ours: the sources give the house's one door, not what lay before it.
 */
const PASSAGE = 1.7;
const LEFT = { home: 6.2, room: 2.3, garden: 5 };
/** The least of a house's wall that must be free for a door in it (m). */
const DOORWAY = 1.2;
/** The beds of a garden: greens, and turned earth. */
export const GREENS = ["#66713f", "#74783f", "#5a6a3c", "#857d4c", "#7a6244"];
/** A room is made this much longer (m) at most to close the slot beside it. */
const SLOT = 2.2;
/** A courtyard's sides (m), and the share of the places that become one, in the closest quarter and the openest. */
const YARD = [3.6, 6];
const YARDS = [0.16, 0.34];
/** In a village: how many rooms and yards out from a house its group goes, and the share of the places by it that are yards. */
const GROUP = 2;
const SHARED_YARDS = 0.34;
/** And the share of a house's sides nothing is built against: open ground between the groups. */
const LEFT_OPEN = 0.42;
/** How far a room runs into the wall it is built against (m): the two share it. */
const SHARED = 0.32;
/** And into a terrace before a door (m): beside it a slot narrower than a man was left, and who dropped into it stayed there. */
const INTO = 0.35;
/** The most a room's floor is dug into the hill (m), and the most its door may stand over the ground before it. */
const DUG = 1.7;
const SILL = 0.55;
/** From a room's floor to its parapet's top (m; webgpu/blocks.ts draws the door and the beams from the top), and one storey more. */
const HIGH = [2.75, 3.5];
const STOREY = 2.75;
/** The most of a wall under its floor (m), down a slope. */
const BASE = 2.6;

/** `kind`'s part after the point, for the shader (webgpu/blocks.ts): a room with its door in the lower of two storeys, or without any. */
export const LOWER_DOOR = 0.2;
export const NO_DOOR = 0.4;
/** And a hundredth part, for a block under tiles without shops on the street (a rich man's house). */
export const PLAIN_FRONT = 0.04;

/**
 * The models that give every plot of theirs to such rooms (31-12-2026): the
 * arched one of two storeys, which reads as a castle's, and Mesopotamia's,
 * Egypt's and the Greek and Roman ones, whose painted shadows, black frames
 * and grey or orange smudges stood out in every street of clean walls.
 * (Egypt's villa with its garden, m3, stays here and there.)
 */
const GONE = new Set(["house-jud-m0", "house-cla-m0", "house-cla-m1", "house-cla-m2", "house-mes-m0", "house-mes-m2", "house-mes-m3", "house-egy-m0", "house-egy-m1", "house-egy-m2"]);
/**
 * The share of another kind's plots that go the same way: of the ones modelled
 * open to the sky more, which side by side read as ruins, and most of Israel's
 * of rubble with heavy corner blocks (m2), whose dark roof was a dot from 2 km.
 */
const GIVEN: Record<string, number> = { "house-isr-m1": 0.6, "house-isr-m2": 0.95, "house-jud-m1": 0.6, "house-can-m1": 0.65, "house-egy-m3": 0.8 };
export const givenUp = (kind: string, x: number, z: number) => GONE.has(kind) || hashOf(x, z, 400) < (GIVEN[kind] ?? 0.38) * (0.7 + 0.6 * quarterOf(x, z, 401));
/**
 * What stands in its place in a village, where every plot keeps its house (an
 * account may tell of it): one of the same land, no larger than it was either way.
 */
const INSTEAD: Record<string, [string, number]> = { "house-jud-m0": ["house-jud-m2", 0.86], "house-isr-m2": ["house-isr-m1", 0.82] };
export const inVillage = <T extends { kind: string; scale: number }>(plot: T): T => {
  const other = INSTEAD[plot.kind];
  return other ? { ...plot, kind: other[0], scale: plot.scale * other[1] } : plot;
};

/** Where a room's door is along its front, as webgpu/blocks.ts draws it: a number made from the front's width. */
export const doorOf = (wide: number) => (((wide * 91733) % 1) - 0.5) * Math.max(wide - 1.9 * M, 0);
/** The width, at most 11 cm less, whose door is `t` from the middle of the front (as near as a door may be to its corner). */
const withDoorAt = (wide: number, t: number) => {
  const part = Math.min(0.98, Math.max(0.02, t / Math.max(wide - 1.9 * M, 1e-9) + 0.5));
  const whole = Math.floor(wide * 91733);
  return (whole + part) / 91733 > wide ? (whole - 1 + part) / 91733 : (whole + part) / 91733;
};

type Placed = Box & { is: "house" | "room" | "court" | "home" | "garden"; /** How many stand between it and what it grew from. */ far?: number; /** Where its middle was before it drew back from a passage: what is drawn by its place stays. */ was?: [number, number] };
export type Household = { id: string; x: number; z: number; yaw: number; scale: number; /** On a roof: its height; else the ground's. */ y?: number };

export function* insulaSteps(o: {
  /** A town of Mesopotamia or Egypt: houses round their courts, and gardens. */
  river?: boolean;
  /** A Greek or Roman city: blocks under tiles, Roma's of many floors. (Laid as `river` is.) */
  tiled?: "roma" | "other";
  /** Whether the rich live there (Roma's high ground): mansions among gardens. */
  rich?: (x: number, z: number) => boolean;
  /** A place without walls: a few rooms and a court by each house, of one storey, and nothing where none stands. */
  village?: boolean;
  /** Whether date palms grow there; if not, olive trees (2 Reyes 18:32: Asiria, a land of vineyards and olive trees). */
  palms?: boolean;
  poly: [number, number][];
  streets: Street[];
  paths: Street[];
  /** The modelled houses. */
  homes: Box[];
  /** What no room touches, and how far it stays from it (m): great buildings, pools, stairs, the town's walls, terraces, doors' steps, stalls. */
  kept: { boxes: Box[]; by: number }[];
  circles: [number, number, number][];
  terraces: Box[];
  /** The courtyards houses share already. */
  courts: Box[];
  ground: (x: number, z: number) => number;
  wet: (x: number, z: number) => boolean;
  /** A room's wall by where it stands, and the stone of the yards. */
  look: (x: number, z: number) => { color: string; kind: number };
  stone: (x: number, z: number) => string;
}): Generator<string, { blocks: Instance[]; things: Household[]; /** Whether a room or its yard's wall stands there. */ built: (x: number, z: number) => boolean }, undefined> {
  const { ground } = o;
  const whole = o.tiled === "roma" ? TENEMENT : HOUSE;
  // (Roma's common people were crowded: fewer gardens within its blocks.)
  const inner = o.tiled === "roma" ? 0.3 : 0.75;
  const xs = o.poly.map((p) => p[0]);
  const zs = o.poly.map((p) => p[1]);
  const x0 = Math.min(...xs);
  const z0 = Math.min(...zs);
  const wide = Math.max(...xs) - x0;
  const long = Math.max(...zs) - z0;
  const cell = Math.max(0.5 * M, Math.sqrt((wide * long) / 1.6e7));
  const nx = Math.ceil(wide / cell) + 1;
  const nz = Math.ceil(long / cell) + 1;
  const map = new Uint8Array(nx * nz).fill(KEPT);
  const at = (x: number, z: number) => {
    const i = Math.floor((x - x0) / cell);
    const j = Math.floor((z - z0) / cell);
    return i < 0 || j < 0 || i >= nx || j >= nz ? KEPT : map[j * nx + i];
  };
  // Inside the town's outline.
  for (let j = 0; j < nz; j++) {
    if (j % 256 === 255) yield "insulae ground";
    const z = z0 + (j + 0.5) * cell;
    const cuts: number[] = [];
    for (let i = 0; i < o.poly.length; i++) {
      const [ax, az] = o.poly[i];
      const [bx, bz] = o.poly[(i + 1) % o.poly.length];
      if (az > z !== bz > z) cuts.push(ax + ((z - az) / (bz - az)) * (bx - ax));
    }
    cuts.sort((a, b) => a - b);
    for (let i = 0; i + 1 < cuts.length; i += 2) map.fill(FREE, j * nx + Math.ceil((cuts[i] - x0) / cell), j * nx + Math.max(0, Math.floor((cuts[i + 1] - x0) / cell)));
  }
  const stamp = (b: Box, by: number, what: number, over = 255) => {
    const c = Math.cos(b.yaw);
    const s = Math.sin(b.yaw);
    const hw = b.hw + by;
    const hd = b.hd + by;
    const rx = Math.abs(c) * hw + Math.abs(s) * hd;
    const rz = Math.abs(s) * hw + Math.abs(c) * hd;
    const i1 = Math.min(nx - 1, Math.floor((b.x + rx - x0) / cell));
    const j1 = Math.min(nz - 1, Math.floor((b.z + rz - z0) / cell));
    for (let j = Math.max(0, Math.floor((b.z - rz - z0) / cell)); j <= j1; j++) {
      const dz = z0 + (j + 0.5) * cell - b.z;
      for (let i = Math.max(0, Math.floor((b.x - rx - x0) / cell)); i <= i1; i++) {
        const dx = x0 + (i + 0.5) * cell - b.x;
        if (Math.abs(dx * c - dz * s) < hw && Math.abs(dx * s + dz * c) < hd && map[j * nx + i] <= over) map[j * nx + i] = what;
      }
    }
  };
  /** A way along a line, `half` wide to each side. */
  const way = (points: [number, number][], half: number) => {
    for (let i = 0; i + 1 < points.length; i++) {
      const [ax, az] = points[i];
      const [bx, bz] = points[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      if (len) stamp({ x: (ax + bx) / 2, z: (az + bz) / 2, yaw: Math.atan2(bx - ax, bz - az), hw: half, hd: len / 2 + half * 0.6 }, 0, KEPT);
    }
  };
  for (const { boxes, by } of o.kept) for (const b of boxes) stamp(b, by * M, KEPT);
  for (const [x, z, r] of o.circles) stamp({ x, z, yaw: 0, hw: r, hd: r }, 0, KEPT);
  yield "insulae ground";
  for (const st of o.streets) way(st.points, st.width / 2 + 0.4 * M);
  for (const st of o.paths) way(st.points, 0.8 * M);
  yield "insulae ground";
  for (const b of o.terraces) stamp(b, 0.05 * M, TERRACE);
  for (const b of o.courts) stamp(b, 0.2 * M, COURT);
  for (const b of o.homes) stamp(b, 0, WALL);
  // The way out of every house's door, as far as the lane; where none is near, a yard before it.
  for (const b of o.homes) {
    const [sx, sz] = [Math.sin(b.yaw), Math.cos(b.yaw)];
    let far = 0;
    let what = FREE;
    for (let d = 0.6 * M; d < 13 * M; d += cell) {
      what = at(b.x + sx * (b.hd + d), b.z + sz * (b.hd + d));
      if (what !== FREE) break;
      far = d;
    }
    const out = what === KEPT ? far + cell : Math.min(far, 2.6 * M);
    if (out > 0) stamp({ x: b.x + sx * (b.hd + out / 2), z: b.z + sz * (b.hd + out / 2), yaw: b.yaw, hw: (out < 3 * M ? 1.3 : 0.9) * M, hd: out / 2 }, 0, KEPT, FREE);
  }
  yield "insulae ground";

  const spotOf = (b: Box & { was?: [number, number] }) => b.was ?? [b.x, b.z] as const;
  const own = (b: Box, salt: number) => hashOf(...spotOf(b), salt);
  const between = ([a, b]: number[], t: number) => (a + (b - a) * t) * M;
  /**
   * How far the ground is free from a line outward: the line's start, its way,
   * its length, the way out. And what stops it there.
   */
  let met = FREE;
  const freeFrom = (px: number, pz: number, tx: number, tz: number, len: number, ox: number, oz: number, most: number) => {
    const n = Math.max(2, Math.ceil((len - 0.3 * M) / cell));
    const step = (len - 0.3 * M) / n;
    for (let d = 0.45 * M; d < most; d += cell)
      for (let k = 0; k <= n; k++) {
        const t = 0.15 * M + k * step;
        met = at(px + tx * t + ox * d, pz + tz * t + oz * d);
        if (met !== FREE) return d - (met === KEPT ? 1 : 0.5) * cell;
      }
    met = FREE;
    return most;
  };
  const placed: Placed[] = o.homes.map((b) => ({ ...b, is: "house" as const }));
  const corners = (b: Box, by: number) => [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([i, j]): [number, number] => {
    const [lx, lz] = [i * (b.hw + by), j * (b.hd + by)];
    return [b.x + lx * Math.cos(b.yaw) + lz * Math.sin(b.yaw), b.z - lx * Math.sin(b.yaw) + lz * Math.cos(b.yaw)];
  });
  /** A room or a yard against one side of what stands (0 its front, then round to its right), from one corner of it; null where there is none. */
  const against = (p: Placed, side: number, corner: number, court: boolean, salt: number, cut = ROOM, is: Placed["is"] = court ? "court" : "room"): Placed | null => {
    const yaw = p.yaw + (side * Math.PI) / 2;
    // Outward, and along the wall from the corner it starts at.
    const [ox, oz] = [Math.sin(yaw), Math.cos(yaw)];
    const [tx, tz] = [Math.cos(yaw) * corner, -Math.sin(yaw) * corner];
    const [half, out] = side % 2 ? [p.hd, p.hw] : [p.hw, p.hd];
    // (A yard's own edge is not a wall: what is built there stands on it.)
    const px = p.x + ox * out - tx * half;
    const pz = p.z + oz * out - tz * half;
    // (Most sides are taken already: told by their first square.)
    if (at(px + tx * 0.15 * M + ox * 0.45 * M, pz + tz * 0.15 * M + oz * 0.45 * M) !== FREE) return null;
    const sides = court && cut === ROOM ? { side: YARD, deep: YARD, least: LEAST } : cut;
    for (const small of cut.sizes) {
      let len = Math.max(sides.least * M, between(sides.side, own(p, salt)) * small);
      let deep = freeFrom(px, pz, tx, tz, len, ox, oz, Math.max(9, sides.deep[1] + 3) * M);
      const end = met;
      if (deep < (cut === ROOM && court ? YARD[0] * M * small : sides.least * M)) continue;
      const want = between(sides.deep, own(p, salt + 1)) * (cut === ROOM || cut === TIGHT ? 1 : small);
      if (deep > want && deep - want < LEAST * M && deep > cut.split * M) deep = deep - (LEAST + 0.2) * M;
      else if (deep - want >= LEAST * M) deep = want;
      else if (end === WALL) deep += court ? 0 : SHARED * M;
      else if (end === TERRACE) deep += court ? 0 : INTO * M;
      else deep -= own(p, salt + 2) * 0.55 * M;
      if (deep < sides.least * M) continue;
      // The slot left at either end is taken too.
      let from = 0;
      const next = freeFrom(px + tx * (len - 0.45 * M), pz + tz * (len - 0.45 * M), ox, oz, deep - 0.4 * M, tx, tz, (SLOT + 0.45) * M) - 0.45 * M;
      if (met !== FREE && next > 0.05 * M) len += next + (met === WALL && !court ? SHARED * M : met === TERRACE && !court ? INTO * M : -0.05 * M);
      const before = freeFrom(px + tx * 0.45 * M, pz + tz * 0.45 * M, ox, oz, deep - 0.4 * M, -tx, -tz, (SLOT + 0.45) * M) - 0.45 * M;
      if (met !== FREE && before > 0.05 * M) from = before + (met === WALL && !court ? SHARED * M : met === TERRACE && !court ? INTO * M : -0.05 * M);
      const into = p.is === "court" || p.is === "garden" ? 0 : 0.15 * M;
      const [a, d] = [(len - from) / 2, (deep - into) / 2];
      const b: Placed = { x: px + tx * a + ox * d, z: pz + tz * a + oz * d, yaw, hw: (len + from) / 2, hd: (deep + into) / 2, is, far: (p.far ?? 0) + 1 };
      if (o.wet(b.x, b.z) || (o.river && corners(b, 1 * M).some(([x, z]) => o.wet(x, z)))) continue;
      if (!court) {
        const f = sampleFootprint(ground, b.x, b.z, b.yaw, b.hw, b.hd, 2);
        if (f.max - f.min > (BASE + DUG - 0.4) * M) continue;
      }
      stamp(b, 0, court ? COURT : WALL, FREE);
      return b;
    }
    return null;
  };
  let i = 0;
  const grow = function* () { for (; i < placed.length; i++) {
    if (i % 64 === 63) yield "insulae";
    const p = placed[i];
    if (o.village && (p.far ?? 0) >= GROUP) continue;
    const yards = o.village ? SHARED_YARDS : YARDS[0] + (YARDS[1] - YARDS[0]) * quarterOf(p.x, p.z, 402);
    const first = Math.floor(own(p, 403) * 4);
    for (let n = 0; n < 4; n++) {
      const side = (first + n) % 4;
      if (o.village && own(p, 456 + side) < LEFT_OPEN) continue;
      const corner = own(p, 404 + side) < 0.5 ? 1 : -1;
      if (o.river) {
        const far = p.far ?? 0;
        const fine = !!o.rich?.(p.x, p.z);
        const share = fine ? RICH_GARDENS : far >= DEEP_IN ? inner : GARDENS[0] + (GARDENS[1] - GARDENS[0]) * quarterOf(p.x, p.z, 402);
        const green = p.is !== "garden" && far > 0 && own(p, 408 + side) < share;
        for (const [k, c] of [corner, -corner].entries()) {
          const salt = 412 + side * 8 + k * 4;
          const b = (green && k === 0 ? against(p, side, c, true, salt, GARDEN, "garden") : null) ?? against(p, side, c, false, salt, fine ? MANSION : whole, "home");
          if (b) placed.push(b);
        }
        continue;
      }
      // (No yard opens on another, nor a room's every side on one.)
      const court = p.is !== "court" && own(p, 408 + side) < yards;
      for (const [k, c] of [corner, -corner].entries()) {
        const b = against(p, side, c, court && k === 0, 412 + side * 8 + k * 4);
        if (b) placed.push(b);
      }
    }
  } };
  yield* grow();
  // The blocks no modelled house stands in: from their lanes in.
  for (const st of o.village ? [] : o.streets)
    for (let k = 1; k < st.points.length; k += 2) {
      const [ax, az] = st.points[k - 1];
      const [x, z] = st.points[k];
      for (const side of [0, Math.PI]) {
        const lane: Placed = { x, z, yaw: Math.atan2(-(z - az), x - ax) + side, hw: 2 * M, far: -1, hd: st.width / 2 + 0.7 * M, is: "court" };
        const b = o.river ? against(lane, 0, 1, false, side ? 460 : 464, o.rich?.(x, z) ? MANSION : whole, "home") : against(lane, 0, 1, false, side ? 460 : 464);
        if (b) placed.push(b);
      }
      if (i < placed.length) yield* grow();
    }
  yield "insulae";

  // What is still bare between them: smaller rooms, against any wall that has the ground.
  const stood = o.village ? 0 : placed.length;
  for (let n = 0; n < stood; n++) {
    if (n % 128 === 127) yield "insulae";
    for (let side = 0; side < 4; side++)
      for (const c of [1, -1]) {
        const fine = !!o.rich?.(placed[n].x, placed[n].z);
        const b = placed[n].is === "court" || (placed[n].is === "garden" && !fine) ? null : fine ? against(placed[n], side, c, true, 470 + side * 4 + c, GROUNDS, "garden") : against(placed[n], side, c, false, 470 + side * 4 + c, o.tiled ? SMALL : o.river ? STORE : TIGHT, o.tiled ? "home" : undefined);
        if (b) placed.push(b);
      }
  }
  // (Mesopotamia's stores are the last: another round of houses against them would find no room.)
  if (!o.river && !o.village) yield* grow();
  /** One side of a box (0 its front): the way out of it, the way along it, half its length and how far out it lies. */
  const sideOf = (b: Box, side: number) => {
    const yaw = b.yaw + (side * Math.PI) / 2;
    const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
    const [half, far] = side % 2 ? [b.hd, b.hw] : [b.hw, b.hd];
    return { half, far, spot: (t: number, out: number): [number, number] => [b.x + s * (far + out) + c * t, b.z + c * (far + out) - s * t] };
  };
  /** The longest stretch of such ground before a side of a box: its middle along the side, and its length. */
  const stretch = (b: Box, side: number, what: number) => {
    const { half, spot } = sideOf(b, side);
    const n = Math.max(3, Math.round((half * 2) / (0.4 * M)));
    const step = (half * 2) / n;
    const best = { t: 0, long: 0 };
    let run = 0;
    for (let k = 0; k < n; k++) {
      const t = -half + (k + 0.5) * step;
      run = at(...spot(t, 0.55 * M)) === what ? run + 1 : 0;
      if (run * step > best.long) Object.assign(best, { t: t - ((run - 1) * step) / 2, long: run * step });
    }
    return best;
  };
  // A way in for the houses that stand behind others: they were wall to wall as
  // far as the middle of a block, half of them with no door anywhere. What stands
  // between one and the lane draws back a little along one side, and that is
  // the passage; the next house in goes on from its end.
  const passages = function* () {
    const CELL = 20 * M;
    const key = (x: number, z: number) => Math.floor(x / CELL) * 1e5 + Math.floor(z / CELL);
    const near = new Map<number, Placed[]>();
    for (const p of placed) if (p.is === "home" || p.is === "room" || p.is === "garden") near.set(key(p.x, p.z), [...(near.get(key(p.x, p.z)) ?? []), p]);
    const inside = (b: Box, [x, z]: [number, number]) => {
      const [dx, dz, c, s] = [x - b.x, z - b.z, Math.cos(b.yaw), Math.sin(b.yaw)];
      return Math.abs(dx * c - dz * s) < b.hw + 0.05 * M && Math.abs(dx * s + dz * c) < b.hd + 0.05 * M;
    };
    /** The bare ground joined to a way, where a body fits (a metre): as good as the way itself. */
    const open: number[] = [];
    const spread = (i: number, j: number) => {
      if (i < 1 || j < 1 || i >= nx - 1 || j >= nz - 1 || map[j * nx + i] !== FREE) return;
      const bare = (a: number, b: number) => map[(j + b) * nx + i + a] <= KEPT;
      if (![1, -1].some((a) => bare(a, 0) && [1, -1].some((b) => bare(0, b) && bare(a, b)))) return;
      map[j * nx + i] = KEPT;
      open.push(i, j);
    };
    const flood = () => {
      while (open.length) {
        const j = open.pop()!;
        const i = open.pop()!;
        spread(i - 1, j);
        spread(i + 1, j);
        spread(i, j - 1);
        spread(i, j + 1);
      }
    };
    for (let j = 1; j < nz - 1; j++) {
      if (j % 256 === 255) yield "insulae passages";
      for (let i = 1; i < nx - 1; i++) {
        const c = j * nx + i;
        if (map[c] !== FREE || (map[c - 1] !== KEPT && map[c + 1] !== KEPT && map[c - nx] !== KEPT && map[c + nx] !== KEPT)) continue;
        spread(i, j);
        flood();
      }
    }
    /** What a strip cut out of a house or a garden opens onto. */
    const opened = (b: Box) => {
      const r = Math.hypot(b.hw, b.hd) + 2 * cell;
      for (let j = Math.floor((b.z - r - z0) / cell); j <= (b.z + r - z0) / cell; j++)
        for (let i = Math.floor((b.x - r - x0) / cell); i <= (b.x + r - x0) / cell; i++) {
          if (i < 1 || j < 1 || i >= nx - 1 || j >= nz - 1) continue;
          const c = j * nx + i;
          if (map[c] === FREE && (map[c - 1] === KEPT || map[c + 1] === KEPT || map[c - nx] === KEPT || map[c + nx] === KEPT)) spread(i, j);
        }
      flood();
    };
    // (Asked again only when something beside it has changed.)
    let shut = new Set(placed.filter((p) => p.is === "home"));
    const reached = (h: Box) => [0, 1, 2, 3].some((side) => stretch(h, side, KEPT).long >= DOORWAY * M);
    for (let pass = 0; pass < 8 && shut.size; pass++) {
      const again = new Set<Placed>();
      let n = 0;
      for (const h of shut) {
        if (n++ % 64 === 63) yield "insulae passages";
        if (reached(h)) continue;
        let best: { q: Placed; side: number } | null = null;
        let least = Infinity;
        for (let i = -1; i <= 1; i++)
          for (let j = -1; j <= 1; j++)
            for (const q of near.get(key(h.x + i * CELL, h.z + j * CELL)) ?? []) {
              if (Math.hypot(q.x - h.x, q.z - h.z) > Math.hypot(q.hw, q.hd) + Math.hypot(h.hw, h.hd)) continue;
              for (let side = 0; side < 4; side++) {
                const { half, far, spot } = sideOf(q, side);
                const cost = half * (q.is === "garden" ? 0.5 : q === h ? 1.2 : 1);
                if (cost >= least || far * 2 - PASSAGE * M < LEFT[q.is as keyof typeof LEFT] * M) continue;
                // Past an end of the strip: a way there already (or the house itself).
                const past = (end: number, is: (p: [number, number]) => boolean) => [0.25, 0.5, 0.75].every((k) => is(spot(end * (half + 0.45 * M), -k * PASSAGE * M)));
                const way = (p: [number, number]) => at(...p) === KEPT;
                const from = past(1, way) ? 1 : past(-1, way) ? -1 : 0;
                if (!from && stretch(q, side, KEPT).long < DOORWAY * M) continue;
                if (q !== h) {
                  let along = 0;
                  let run = 0;
                  for (let t = -half + 0.2 * M; t < half; t += 0.4 * M) along = Math.max(along, (run = inside(h, spot(t, 0.4 * M)) ? run + 0.4 * M : 0));
                  if (along < DOORWAY * M && !(from !== 1 && past(1, (p) => inside(h, p))) && !(from !== -1 && past(-1, (p) => inside(h, p)))) continue;
                }
                best = { q, side };
                least = cost;
              }
            }
        if (!best) continue;
        const { q, side } = best;
        const { half, spot } = sideOf(q, side);
        const [x, z] = spot(0, (-PASSAGE / 2) * M);
        const back = (PASSAGE / 2) * M;
        const [cx, cz] = spot(0, 0);
        const out = Math.hypot(cx - q.x, cz - q.z);
        const [ox, oz] = [(cx - q.x) / out, (cz - q.z) / out];
        const strip = { x, z, yaw: q.yaw + (side * Math.PI) / 2, hw: half, hd: back };
        stamp(strip, 0, KEPT);
        opened(strip);
        q.was ??= [q.x, q.z];
        q.x -= ox * back;
        q.z -= oz * back;
        if (side % 2) q.hw -= back;
        else q.hd -= back;
        for (let i = -1; i <= 1; i++)
          for (let j = -1; j <= 1; j++)
            for (const p of near.get(key(q.x + i * CELL, q.z + j * CELL)) ?? []) if (p.is === "home" && Math.hypot(q.x - p.x, q.z - p.z) < 26 * M) again.add(p);
      }
      shut = again;
    }
  };
  if (o.river && !o.tiled) yield* passages();
  const blocks: Instance[] = [];
  const things: Household[] = [];
  /** What lies `out` before a side of a box: the share of it that is each kind of square. */
  const beside = (b: Box, side: number, out: number) => {
    const yaw = b.yaw + (side * Math.PI) / 2;
    const [half, far] = side % 2 ? [b.hd, b.hw] : [b.hw, b.hd];
    const seen = [0, 0, 0, 0, 0];
    for (let k = 0; k < 7; k++) {
      const t = ((k + 0.5) / 7 - 0.5) * 2 * half * 0.92;
      seen[at(b.x + Math.sin(yaw) * (far + out) + Math.cos(yaw) * t, b.z + Math.cos(yaw) * (far + out) - Math.sin(yaw) * t)] += 1 / 7;
    }
    return seen;
  };
  // The yards: closed to the lane and to the open ground by a wall, with a way in.
  const THICK = 0.4 * M;
  for (const [n, b] of placed.entries()) {
    if (n % 128 === 127) yield "insulae yards";
    if (b.is !== "court" && b.is !== "garden") continue;
    const color = o.stone(b.x, b.z);
    const high = (1.5 + own(b, 420) * 0.9) * M;
    let open = false;
    for (let side = 0; side < 4; side++) {
      const yaw = b.yaw + (side * Math.PI) / 2;
      const [half, far] = side % 2 ? [b.hd, b.hw] : [b.hw, b.hd];
      const [cx, cz] = [Math.cos(yaw), -Math.sin(yaw)];
      const edge = (t: number, off: number): [number, number] => [b.x + Math.sin(yaw) * (far + off) + cx * t, b.z + Math.cos(yaw) * (far + off) + cz * t];
      const bare = (t: number) => at(...edge(t, 0.5 * M)) !== WALL;
      const step = 0.4 * M;
      const count = Math.max(2, Math.round((half * 2) / step));
      let from: number | null = null;
      for (let k = 0; k <= count + 1; k++) {
        const t = -half + (half * 2 * k) / count;
        if (k <= count && bare(t)) from ??= t;
        else if (from != null) {
          let a = from - 0.35 * M;
          let e = t - step + 0.35 * M;
          from = null;
          if (e - a < 0.9 * M) continue;
          if (!open && e - a > 2.2 * M && at(...edge((a + e) / 2, 0.9 * M)) === KEPT) {
            open = true;
            if (own(b, 421) < 0.5) a += 1.15 * M;
            else e -= 1.15 * M;
          }
          const [x, z] = edge((a + e) / 2, -THICK / 2);
          const f = sampleFootprint(ground, x, z, yaw, (e - a) / 2, THICK / 2, 2);
          // (A plain box: thousands of them, and nobody sees their underside or needs a floor behind their rim.)
          blocks.push({ part: "box", x, z, y: f.min - 0.3 * M, w: e - a, h: f.max - f.min + high + 0.3 * M, d: THICK, yaw, color, kind: KIND.yard });
          stamp({ x, z, yaw, hw: (e - a) / 2, hd: 0.45 * M }, 0, WALL);
        }
      }
    }
    if (b.is === "garden") {
      // Beds of greens between trodden ways, under their trees and a few of another kind.
      const spot = (lx: number, lz: number): [number, number] => [b.x + lx * Math.cos(b.yaw) + lz * Math.sin(b.yaw), b.z - lx * Math.sin(b.yaw) + lz * Math.cos(b.yaw)];
      const rows = Math.max(2, Math.round((b.hd * 2) / (5 * M)));
      const deep = (b.hd * 2 - 1.6 * M) / rows;
      for (let k = 0; k < rows; k++) {
        const lz = -b.hd + 0.8 * M + (k + 0.5) * deep;
        const [x, z] = spot(0, lz);
        const f = sampleFootprint(ground, x, z, b.yaw, b.hw - 1.2 * M, deep / 2 - 0.5 * M, 3);
        if (f.max - f.min < 0.8 * M && own(b, 480 + k) < 0.85) blocks.push({ part: "box", x, z, y: f.min - 0.2 * M, w: b.hw * 2 - 2.4 * M, h: f.max - f.min + 0.3 * M, d: deep - 1 * M, yaw: b.yaw, color: GREENS[Math.floor(own(b, 490 + k) * GREENS.length)], kind: KIND.yard });
        const palms = own(b, 500 + k) < 0.75 ? 1 + Math.floor((own(b, 510 + k) * b.hw) / (7 * M)) : 0;
        for (let q = 0; q < palms; q++) {
          const lx = (((q + 0.2 + own(b, 520 + k * 4 + q) * 0.6) / palms) * 2 - 1) * (b.hw - 1.6 * M);
          const [px, pz] = spot(lx, lz + deep / 2);
          if (Math.abs(lz + deep / 2) > b.hd - 1.2 * M) continue;
          const fruit = own(b, 530 + k * 4 + q) < 0.22;
          const tall = own(b, 550 + k * 4 + q);
          things.push({ id: fruit ? "sycamore-fig" : o.palms ? "date-palm" : "olive-tree", x: px, z: pz, yaw: own(b, 540 + k * 4 + q) * 6.28, scale: fruit ? 0.35 : o.palms ? 0.6 + tall * 0.4 : 0.45 + tall * 0.25 });
        }
      }
      continue;
    }
    // The household's things in it (Perspicacia «Casa», «Horno»).
    const pick = own(b, 430);
    if (pick < 0.62) {
      const id = pick < 0.2 ? "bread-oven" : pick < 0.32 ? "jars" : pick < 0.4 ? "hand-mill" : pick < 0.47 ? "woodpile" : pick < 0.52 ? "loom" : pick < 0.57 ? "olive-tree" : `laundry-${Math.floor(own(b, 431) * 3)}`;
      const side = own(b, 432) < 0.5 ? -1 : 1;
      const [lx, lz] = id === "olive-tree" || id.startsWith("laundry") ? [0, 0] : [side * (b.hw - 1.2 * M), -(b.hd - 1.2 * M)];
      things.push({ id, x: b.x + lx * Math.cos(b.yaw) + lz * Math.sin(b.yaw), z: b.z - lx * Math.sin(b.yaw) + lz * Math.cos(b.yaw), yaw: b.yaw + (own(b, 433) - 0.5) * 0.4, scale: id === "olive-tree" ? 0.45 : id === "jars" ? 0.7 : 0.8 });
    }
  }
  for (const [n, b] of placed.entries()) {
    // (Firewood, or the water jars, in another corner of some.)
    if (b.is === "court" && own(b, 434) < 0.45) {
      const side = own(b, 435) < 0.5 ? -1 : 1;
      const [lx, lz] = [side * (b.hw - 1.1 * M), b.hd - 1.3 * M];
      things.push({ id: own(b, 436) < 0.5 ? "woodpile" : "jars", x: b.x + lx * Math.cos(b.yaw) + lz * Math.sin(b.yaw), z: b.z - lx * Math.sin(b.yaw) + lz * Math.cos(b.yaw), yaw: b.yaw + (side * Math.PI) / 2, scale: 0.65 });
    }
    if (n % 128 === 127) yield "insulae rooms";
    if (b.is !== "room" && b.is !== "home") continue;
    const home = b.is === "home";
    // Its door on the side that opens onto a lane or a yard.
    let door = -1;
    let best = 0.45;
    const open = [0, 1, 2, 3].map((side) => {
      const s = beside(b, side, 0.55 * M);
      const score = s[KEPT] * 1.15 + s[COURT] + s[FREE] * 0.4 + s[TERRACE] * 0.3;
      if (score > best) [door, best] = [side, score];
      return s;
    });
    // In the river lands, wherever there is room for one: on a lane or a passage; if not, on a garden.
    let doorAt: number | null = null;
    if (o.river && !o.tiled)
      for (const what of [KEPT, COURT]) {
        if (doorAt != null) break;
        let long = DOORWAY * M;
        for (let side = 0; side < 4; side++) {
          const free = stretch(b, side, what);
          if (free.long >= long) [door, doorAt, long] = [side, free.t, free.long];
        }
      }
    const f = sampleFootprint(ground, b.x, b.z, b.yaw, b.hw, b.hd, 3);
    const yaw = b.yaw + (Math.max(0, door) * Math.PI) / 2;
    const [wide, hd] = door > 0 && door % 2 ? [b.hd, b.hw] : [b.hw, b.hd];
    const hw = doorAt == null ? wide : withDoorAt(wide * 2, doorAt) / 2;
    const along = doorAt ?? 0;
    const before = door < 0 ? f.max : ground(b.x + Math.sin(yaw) * (hd + 0.5 * M) + Math.cos(yaw) * along, b.z + Math.cos(yaw) * (hd + 0.5 * M) - Math.sin(yaw) * along);
    // Dug into the hill behind it, its floor at its door.
    const floor = Math.max(before + 0.12 * M, f.max - DUG * M);
    const entered = door >= 0 && floor - before < SILL * M;
    const r = own(b, 440);
    const two = r < (home ? 0.22 + 0.4 * quarterOf(...spotOf(b), 441) : o.river || o.village ? 0 : 0.1 + 0.16 * quarterOf(b.x, b.z, 441));
    if (o.tiled) {
      const [least, most] = FLOORS[o.tiled];
      const small = Math.min(hw, hd) < 5 * M;
      const fine = !!o.rich?.(b.x, b.z);
      const floors = fine ? (r < 0.4 ? 2 : 1) : Math.max(1, Math.min(most, least + Math.floor((r * 0.6 + quarterOf(b.x, b.z, 441) * 0.4) * (most - least + 1))) - (small ? 1 : 0));
      const y = f.min - 0.3 * M;
      blocks.push({ part: "tiled", x: b.x, z: b.z, y, w: hw * 2, h: floor + floors * FLOOR * M + Math.min(hw, hd) * 2 * PITCH - y, d: hd * 2, yaw, color: o.look(b.x, b.z).color, kind: KIND.tiled + floors / 10 + (fine ? PLAIN_FRONT : 0) });
      continue;
    }
    const top = floor + between(HIGH, own(b, 442)) + (two ? STOREY * M : 0);
    const look = o.look(...spotOf(b));
    const y = f.min - 0.3 * M;
    blocks.push({ part: home ? "court" : "yard", x: b.x, z: b.z, y, w: hw * 2, h: top - y, d: hd * 2, yaw, color: look.color, kind: look.kind + (entered ? (two ? LOWER_DOOR : 0.1) : NO_DOOR) });
    const roof = top - 0.45 * M;
    // By a door on the lane, what a household leaves there: a bench of stones
    // (they sat and talked at their doors, Ezequiel 33:30), jars, firewood.
    // (Where the door is not: webgpu/blocks.ts puts it by the room's width.)
    if (entered && open[door][KEPT] > 0.6 && hw > 1.6 * M) {
      const lean = own(b, 460);
      const its = doorOf(hw * 2);
      const [from, to] = its > 0 ? [-hw + 0.1 * M, its - 0.65 * M] : [its + 0.65 * M, hw - 0.1 * M];
      if (lean < 0.42 && to - from > 0.9 * M) {
        const long = Math.min(to - from, (1 + own(b, 461) * 0.9) * M);
        const lx = its > 0 ? to - long / 2 : from + long / 2;
        const [x, z] = [b.x + lx * Math.cos(yaw) + (hd + 0.2 * M) * Math.sin(yaw), b.z - lx * Math.sin(yaw) + (hd + 0.2 * M) * Math.cos(yaw)];
        if (lean < 0.3) {
          const g = sampleFootprint(ground, x, z, yaw, long / 2, 0.2 * M, 2);
          if (g.max - g.min < 0.4 * M) blocks.push({ part: "box", x, z, y: g.min - 0.2 * M, w: long, h: g.max - g.min + 0.62 * M, d: 0.42 * M, yaw, color: o.stone(b.x, b.z), kind: KIND.footing });
        } else things.push({ id: lean < 0.37 ? "jars" : "woodpile", x, z, yaw, scale: 0.55 });
      }
    }
    // The roof: an upper room (2 Reyes 4:10), or what is dried on it (Josué 2:6).
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const on = (lx: number, lz: number): [number, number] => [b.x + lx * c + lz * s, b.z - lx * s + lz * c];
    const up = own(b, 443);
    if (home) {
      // On one of its wings, and in the court what a household uses there.
      const [wing, long] = [hw * 2 * WING, hd * 2];
      const side = own(b, 446) < 0.5 ? -1 : 1;
      const lx = side * (hw - wing / 2);
      if (up < 0.2) {
        const d = long * (0.28 + own(b, 445) * 0.2);
        const [x, z] = on(lx, (own(b, 444) - 0.5) * (long - d) * 0.9);
        blocks.push({ part: "yard", x, z, y: roof - 0.2 * M, w: wing - 0.1 * M, h: (2.5 + own(b, 447) * 0.4) * M + 0.2 * M, d, yaw: yaw, color: look.color, kind: look.kind + 0.1 });
      } else if (up > 0.86) {
        const [x, z] = on(lx, (own(b, 444) - 0.5) * long * 0.6);
        things.push({ id: up < 0.9 ? "drying-flax" : up < 0.94 ? "roof-shade" : up < 0.98 ? `drying-mat-${Math.floor(own(b, 448) * 3)}` : "jars", x, z, yaw, scale: 0.7, y: roof });
      }
      const inside = own(b, 451);
      if (inside < 0.4) {
        const [x, z] = on((own(b, 452) - 0.5) * hw * 0.3, -hd * (0.5 - WING) * 1.1);
        things.push({ id: inside < 0.14 ? "bread-oven" : inside < 0.24 ? "jars" : inside < 0.31 ? "hand-mill" : o.palms ? "date-palm" : "olive-tree", x, z, yaw, scale: inside < 0.31 ? 0.7 : o.palms ? 0.55 + own(b, 453) * 0.25 : 0.45 });
      }
      continue;
    }
    if (up < 0.14 && Math.min(hw, hd) > 1.7 * M) {
      const [w, d] = [hw * (0.5 + own(b, 444) * 0.16), hd * (0.5 + own(b, 445) * 0.2)];
      const side = own(b, 446) < 0.5 ? -1 : 1;
      const [x, z] = on(side * (hw - w - 0.12 * M), -(hd - d - 0.12 * M));
      blocks.push({ part: "yard", x, z, y: roof - 0.2 * M, w: w * 2, h: (2.5 + own(b, 447) * 0.4) * M + 0.2 * M, d: d * 2, yaw, color: look.color, kind: look.kind + 0.1 });
    } else if (up > 0.9 && Math.min(hw, hd) > 1.6 * M) {
      const id = up < 0.93 ? "drying-flax" : up < 0.955 ? "roof-shade" : up < 0.98 ? `drying-mat-${Math.floor(own(b, 448) * 3)}` : up < 0.99 ? "jars" : `laundry-${Math.floor(own(b, 448) * 3)}`;
      things.push({ id, x: b.x, z: b.z, yaw, scale: id === "jars" ? 0.6 : 0.7, y: roof });
    }
    // An outside stair up to it, in the yard or along the free ground beside it.
    if (two || o.river || own(b, 449) > 0.4) continue;
    for (let side = 0; side < 4; side++) {
      if (side === door || open[side][COURT] + open[side][FREE] < 0.99) continue;
      const wallYaw = b.yaw + (side * Math.PI) / 2;
      const [half, far] = side % 2 ? [b.hd, b.hw] : [b.hw, b.hd];
      const [nxOut, nzOut] = [Math.sin(wallYaw), Math.cos(wallYaw)];
      const mid = far + 0.42 * M;
      const g = sampleFootprint(ground, b.x + nxOut * mid, b.z + nzOut * mid, wallYaw, half, 0.4 * M, 2);
      const run = Math.min(half * 2 - 0.2 * M, (roof - g.min) * 1.05);
      if (run < (roof - g.min) * 0.8 || beside(b, side, 1 * M)[WALL] > 0.01) continue;
      const turn = own(b, 450) < 0.5 ? 0 : Math.PI;
      const flight: Box = { x: b.x + nxOut * mid, z: b.z + nzOut * mid, yaw: wallYaw + turn, hw: run / 2, hd: 0.4 * M };
      blocks.push({ part: "steps", x: flight.x, z: flight.z, y: g.min - 0.1 * M, w: run, h: roof - g.min + 0.1 * M, d: 0.8 * M, yaw: flight.yaw, color: o.stone(b.x, b.z), kind: KIND.steps });
      stamp(flight, 0, WALL);
      break;
    }
  }
  return { blocks, things, built: (x, z) => at(x, z) === WALL };
}
