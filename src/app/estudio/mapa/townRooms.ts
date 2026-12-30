// The rooms a household built on to its house (townBuild.ts, townYards.ts): an
// upper room on the roof, a room or two across the yard from wall to wall.
// The land's houses are a handful of models, and set down alone each showed
// itself again and again; what joins them is different every time, and costs
// no more to draw than the walls it stands in place of (one shape, all of a
// town's at once). Perspicacia «Casa», «Cámara superior»: rooms added on the
// flat roof (2 Reyes 4:10), a parapet round it (Deuteronomio 22:8).
//
// Worked out from each house's place, never from the town's seeded draws.
import HOUSE_SPOTS from "@/data/house-spots.json";
import { KIND, type Instance } from "./cities";
import { METER, type ModelInstance } from "./models";
import { pointGrid } from "./streets";
import { gapBetween, hashOf, houseVariety, quarterOf, sampleFootprint, type Box } from "./townStanding";

/** The plaster of the rooms by the land of their house (models.json's pictures), then bare stone's. */
const PLASTER: Record<string, string> = { jud: "#dcc5a6", can: "#bf9f78", isr: "#a78c69", bas: "#a68f73", mes: "#c09c6e", egy: "#c6a67a" };
/** Limewashed lately, or after years of rain and smoke: the quarter's age and the house's own. */
const TONES = [0.8, 0.88, 0.95, 1.02, 1.08];
const toned = new Map<string, string>();
/** A colour a little lighter or darker by where it stands: `spread` steps of `TONES` to either side. */
export function agedColor(color: string, x: number, z: number, salt = 0) {
  if (!houseVariety()) return color;
  const n = Math.max(0, Math.min(TONES.length - 1, Math.floor((quarterOf(x, z, 300) * 0.55 + hashOf(x, z, 301 + salt) * 0.45) * TONES.length)));
  const key = color + n;
  let c = toned.get(key);
  if (!c) {
    const v = parseInt(color.slice(1), 16);
    // (The darker, the yellower: dust and smoke.)
    const part = (at: number, k: number) => Math.max(0, Math.min(255, Math.round(((v >> at) & 255) * k))).toString(16).padStart(2, "0");
    c = `#${part(16, TONES[n])}${part(8, TONES[n])}${part(0, TONES[n] * (0.94 + 0.02 * n))}`;
    toned.set(key, c);
  }
  return c;
}

/** The wall of a room by a house: plastered as it, or of the yards' stone. */
export function roomLook(model: string, stone: string, x: number, z: number): { color: string; kind: number } {
  const plaster = PLASTER[model.slice(6, 9)];
  // (More of the bare ones where the quarter is poor, and by the field-stone houses of the villages.)
  const bare = model.startsWith("house-isr") ? 0.45 : 0.12;
  if (!plaster || hashOf(x, z, 310) < bare + quarterOf(x, z, 311) * 0.4) return { color: agedColor(stone, x, z), kind: KIND.shed };
  return { color: agedColor(plaster, x, z), kind: KIND.room };
}

/** The share of the houses with an upper room, least and most by quarter. */
const UPPER = [0.12, 0.6];
/** The lands whose flat roofs carried them. */
const FLAT_ROOFED = /^house-(jud|can|isr|bas)-m/;

/**
 * The upper room on a house's roof, on one of the open spots measured there
 * (houseExtras), and which spot that is: nothing else is set on it. Null for most.
 */
export function upperRoom(house: ModelInstance, stone: string): { block: Instance; spot: number } | null {
  if (!houseVariety() || !FLAT_ROOFED.test(house.model)) return null;
  const { x: hx, z: hz } = house.position;
  if (hashOf(hx, hz, 320) > UPPER[0] + (UPPER[1] - UPPER[0]) * quarterOf(hx, hz, 321)) return null;
  const spots = (HOUSE_SPOTS as Record<string, number[][]>)[house.model] ?? [];
  const [sx, sy, sz] = house.stretch ?? [1, 1, 1];
  let spot = -1;
  let best = -1;
  spots.forEach(([, , y, r], i) => {
    if (y < 2 || r < 1.1) return;
    const key = hashOf(hx, hz, 322 + i) + r * 0.4;
    if (key > best) [spot, best] = [i, key];
  });
  if (spot < 0) return null;
  const [x, z, y, r] = spots[spot];
  const k = house.scale * METER;
  const c = Math.cos(house.yaw);
  const s = Math.sin(house.yaw);
  const lx = x * k * sx;
  const lz = z * k * sz;
  // (A little over the open circle: its corners stand against the parapet or the next room.)
  const w = r * 2 * (0.8 + hashOf(hx, hz, 330) * 0.16) * k * sx;
  const d = r * 2 * (0.76 + hashOf(hx, hz, 331) * 0.16) * k * sz;
  const foot = 0.3 * METER;
  const look = roomLook(house.model, stone, hx, hz);
  const block: Instance = { part: "yard", x: hx + c * lx + s * lz, z: hz - s * lx + c * lz, y: house.position.y + y * k * sy - foot, w, h: (2.45 + hashOf(hx, hz, 332) * 0.5) * METER + foot, d, yaw: house.yaw, color: look.color, kind: look.kind };
  return { block, spot };
}

/** The share of the houses with a wing where there is room for one, in the openest quarter and the closest. */
const WINGED = [0.45, 0.9];
/** A room's height from its floor to its parapet's top (m), and the most of its base over the ground. */
const ROOM_HIGH = 3;
const WING_BASE = 1.9;
/** Kept free before every door (m). */
const BEFORE = 1.8;
/** The houses whose outside stair goes up on their right: a wing there would close it. */
const STAIRED = /^house-jud-m[02]$/;

/**
 * The wings: a room of one floor against a house's side or its back, where the
 * ground is free. They are what makes two copies of one house, seen from above
 * or along the street, two different houses; and they take up the bare lots
 * between, where the yards (townYards.ts) find no neighbour to join.
 */
export function* wingSteps(o: {
  homes: { inst: ModelInstance; w: number; d: number }[];
  joins: (h: { inst: ModelInstance }) => boolean;
  ground: (x: number, z: number) => number;
  /** Whether a street runs there. */
  inStreet: (box: Box) => boolean;
  /** Whether something else of the town's stands there, or nothing may. */
  taken: (box: Box) => boolean;
  stoneOf: (h: { inst: ModelInstance }) => string;
}): Generator<string, Instance[], undefined> {
  const { homes, ground } = o;
  const out: Instance[] = [];
  if (!houseVariety()) return out;
  const boxes = homes.map((h): Box => ({ x: h.inst.position.x, z: h.inst.position.z, yaw: h.inst.yaw, hw: h.w / 2, hd: h.d / 2 }));
  // Each house with the ground before its door.
  const kept = boxes.map((b): Box => {
    const far = (BEFORE * METER) / 2;
    return { ...b, x: b.x + Math.sin(b.yaw) * far, z: b.z + Math.cos(b.yaw) * far, hd: b.hd + far };
  });
  const grid = pointGrid([{ points: boxes.map((b): [number, number] => [b.x, b.z]), width: 0 }]);
  const wings: Box[] = [];
  const list = { points: [] as [number, number][], width: 0 };
  const wingGrid = pointGrid([list]);
  const free = (b: Box, i: number) => {
    let hit = false;
    grid.near(b.x, b.z, 17 * METER, (_, j) => (hit ||= j !== i && gapBetween(b, kept[j]) < 0.05 * METER));
    if (!hit) wingGrid.near(b.x, b.z, 12 * METER, (_, j) => (hit ||= gapBetween(b, wings[j]) < 0.05 * METER));
    return !hit && !o.inStreet({ ...b, hw: b.hw + 0.4 * METER, hd: b.hd + 0.4 * METER }) && !o.taken(b);
  };
  for (const [i, h] of homes.entries()) {
    if (i % 32 === 31) yield "wings";
    if (!o.joins(h)) continue;
    const a = boxes[i];
    const own = (salt: number) => hashOf(a.x, a.z, salt);
    if (own(340) > WINGED[0] + (WINGED[1] - WINGED[0]) * quarterOf(a.x, a.z, 311)) continue;
    const c = Math.cos(a.yaw);
    const s = Math.sin(a.yaw);
    const floor = h.inst.position.y + 0.1 * METER;
    const sides = own(341) < 0.5 ? [-1, 1, 0] : [0, -1, 1];
    let laid = 0;
    for (const side of sides) {
      // (Few houses with two.)
      if (laid && own(342) > 0.3) break;
      if (side === 1 && STAIRED.test(h.inst.model)) continue;
      for (const small of [1, 0.7]) {
        const wide = (side ? 2.7 + own(343 + side) * 2.5 : 3.2 + own(346) * 3.4) * METER * small;
        const deep = side ? Math.min(a.hd * 1.75, (3 + own(349 + side) * 3.4) * METER * small) : (2.6 + own(352) * 1.8) * METER * small;
        // Along the side, from its back or up to a little behind its front; behind, to either end.
        const lx = side ? side * (a.hw + wide / 2 - 0.12 * METER) : (own(353) < 0.5 ? -1 : 1) * (a.hw - wide / 2);
        const lz = side ? (own(354 + side) < 0.6 ? -a.hd + deep / 2 : a.hd - deep / 2 - (0.4 + own(357) * 1.2) * METER) : -a.hd - deep / 2 + 0.12 * METER;
        const b: Box = { x: a.x + lx * c + lz * s, z: a.z - lx * s + lz * c, yaw: a.yaw, hw: wide / 2, hd: deep / 2 };
        if (!free(b, i)) continue;
        const f = sampleFootprint(ground, b.x, b.z, b.yaw, b.hw, b.hd, 3);
        // Its floor with the house's; higher where the hill rises over that.
        const level = Math.max(floor, f.max - (side ? 0.5 : 1.3) * METER);
        const top = level + (ROOM_HIGH + own(360 + side) * 0.7) * METER;
        if (level - f.min > WING_BASE * METER || top > floor + h.d + 6 * METER) continue;
        out.push({ part: "yard", x: b.x, z: b.z, y: f.min - 0.3 * METER, w: b.hw * 2, h: top - f.min + 0.3 * METER, d: b.hd * 2, yaw: b.yaw, ...roomLook(h.inst.model, o.stoneOf(h), a.x, a.z) });
        wings.push(b);
        list.points.push([b.x, b.z]);
        wingGrid.add(0, wings.length - 1);
        laid++;
        break;
      }
    }
  }
  return out;
}
