// The steps up to the houses' doors (townBuild.ts), set down once all else of
// the town stands: along the house's front, from beside the door down to the
// ground. They used to be laid with their house, before the courtyards' and
// the yards' walls and the terraces, and one in four ended against one of
// those or ran into the house next door.
//
// Worked out from what stands already, never from the town's seeded draws,
// and nothing else is moved for them.
import { KIND, type Instance } from "./cities";
import { METER } from "./models";
import { pointGrid } from "./streets";
import { gapBetween, sampleFootprint, type Box } from "./townStanding";
import { homeBox, landingOf, type Foot, type Home } from "./townYards";

type XZ = [number, number];

/** A house whose door may need steps: the level of its floor, and how much wider than the house its base is (m). */
export type Doorway = { h: Home; top: number; out: number; color: string };
/**
 * Its steps, and where one steps off them (none off a landing: a block of
 * stone before the door, where no steps fit); `as`: how they were laid.
 */
export type Flight = { steps: Instance; /** The lower steps before a landing. */ lower?: Instance[]; foot?: Foot; as: "first" | "mirrored" | "steeper" | "narrow" | "straight" | "landing" };

/** Lower than this (m) a door needs no steps. */
const LEAST = 0.8;
/** How wide a flight is, how far beside the door's middle it begins, and how far on one needs room to step off it: as it is laid first, and where there is less room. */
type Size = { wide: number; beside: number; room: number };
const BROAD: Size = { wide: 1.1 * METER, beside: 0.8 * METER, room: 0.9 * METER };
const NARROW: Size = { wide: 0.8 * METER, beside: 0.35 * METER, room: 0.6 * METER };
/** How long a flight is for each metre it climbs: as it is laid first, and as steep as it may get to find room. */
const [EASY, STEEP, STEEPEST] = [1.3, 1, 0.8];
/** Metres up for each metre on: none is steeper (52 degrees). */
const MOST_STEEP = 1.28;
/** A flight straight out from the door is no longer than this, and no higher: with the ground falling on before it, its five treads grew huge. */
const LONGEST = 5 * METER;
const HIGHEST = 3 * METER;
/** The landing before a door without room for steps, and the least it may be. */
const SLABS = [[1.4 * METER, 0.9 * METER], [1.2 * METER, 0.6 * METER]];
/** Each step of stone laid before a landing: how deep, and how high at most. */
const TREAD = 0.42 * METER;
const RISER = 0.5 * METER;
/** A house's box is a little wider than its walls (eaves): this far into one is still clear. */
const TOUCH = 0.1 * METER;
/** From the low end to where a path begins. */
const OFF = 0.6 * METER;

/**
 * The steps of the doors that need them, in the order of `doors`: null where
 * a door needs none, "none" where nothing found room. Laid along the front to
 * one side; where something stands there, to the other, then steeper, then
 * narrower, then straight out from the door; then without room to step off at
 * its low end; and last only a landing, so that no door hangs over nothing.
 */
export function* doorSteps(o: {
  doors: Doorway[];
  ground: (x: number, z: number) => number;
  homes: Home[];
  /** What else stands there (asked only when a door needs steps): the shared courtyards' walls, other walls and terraces; and a courtyard's oven, the market's stalls. */
  solid: () => { courts: Box[]; built: Box[]; things: Box[] };
  /** Whether it reaches into the town's own wall. */
  inWall: (b: Box) => boolean;
  /** Whether a flight extends beyond the allowed street margin. */
  inStreet: (b: Box, edge?: number) => boolean;
  /** Whether a flight laid another way than the first may not stand there (a great building, water). */
  taken: (b: Box) => boolean;
}): Generator<string, (Flight | "none" | null)[], undefined> {
  const { ground } = o;
  const placeOf = ({ h, out: wider }: Doorway) => {
    const a = homeBox(h);
    const c = Math.cos(a.yaw);
    const s = Math.sin(a.yaw);
    // (`edgeOf`: from the edge of its base on.)
    return { a, edgeOf: a.hd + (wider / 2) * METER, at: (lx: number, lz: number): XZ => [a.x + lx * c + lz * s, a.z - lx * s + lz * c] };
  };
  const needs = o.doors.map((door) => {
    const { edgeOf, at } = placeOf(door);
    return door.top - ground(...at(BROAD.beside, edgeOf + BROAD.wide / 2)) >= LEAST * METER;
  });
  // (Most towns of the plains have none: nothing is listed for them.)
  if (!needs.includes(true)) return needs.map(() => null);
  const houses = o.homes.map(homeBox);
  // (Each flight laid joins them: none runs into another.)
  const { courts, built, things } = o.solid();
  const firstHouse = courts.length + built.length;
  const boxes = [...courts, ...built, ...houses, ...things];
  const list = { points: boxes.map((b): XZ => [b.x, b.z]), width: 0 };
  const grid = pointGrid([list]);
  const reach = boxes.reduce((r, b) => Math.max(r, Math.hypot(b.hw, b.hd)), 0);
  const own = new Map(o.homes.map((h, i) => [h.inst, firstHouse + i]));
  const hits = (b: Box, but: number, into: number, from = 0) => {
    let hit = false;
    const r = Math.hypot(b.hw, b.hd);
    grid.near(b.x, b.z, r + reach, (_, i, d) => {
      const k = boxes[i];
      if (!hit && i >= from && i !== but && d < r + Math.hypot(k.hw, k.hd)) hit = gapBetween(b, k) < -into;
    });
    return hit;
  };
  const out: (Flight | "none" | null)[] = [];
  for (const [n, door] of o.doors.entries()) {
    if (n % 32 === 31) yield "doors";
    if (!needs[n]) {
      out.push(null);
      continue;
    }
    const { h, top, color } = door;
    const { a, edgeOf, at } = placeOf(door);
    const me = own.get(h.inst) ?? -1;
    const make = (as: Flight["as"], x: number, z: number, yaw: number, run: number, low: number, size: Size): Flight | null => {
      if (low >= top || (top - low) / run > MOST_STEEP) return null;
      const steps: Instance = { part: "steps", x, z, y: low - 0.1 * METER, w: run, h: top - low + 0.1 * METER, d: size.wide, yaw, color, kind: KIND.steps };
      const [fc, fs] = [Math.cos(yaw), Math.sin(yaw)];
      const on = (lx: number, lz: number): XZ => [x + lx * fc + lz * fs, z - lx * fs + lz * fc];
      // Off its side, away from the house: a flight to the other side is turned round.
      const side = Math.cos(yaw - a.yaw) < -0.5 ? -1 : 1;
      const edge = run / 2 - 0.35 * METER;
      return { steps, as, foot: { from: on(run / 2, 0), at: on(run / 2 + OFF, 0), aside: { from: on(edge, 0), at: on(edge, side * (size.wide / 2 + 0.45 * METER)) } } };
    };
    /** Along the front, to one side of the door. */
    const along = (as: Flight["as"], side: number, pitch: number, size: Size) => {
      const front = edgeOf + size.wide / 2;
      const near = ground(...at(side * size.beside, front));
      const rise = top - near;
      if (rise < LEAST * METER) return null;
      const run = Math.min(a.hw * 1.5, rise * pitch);
      return make(as, ...at(side * (size.beside + run / 2), front), a.yaw + (side < 0 ? Math.PI : 0), run, Math.min(near, ground(...at(side * (size.beside + run), front))), size);
    };
    /** Straight out: the ground falls on before the door, and the flight goes on down to it. */
    const straight = (pitch: number, size: Size) => {
      let run = 0;
      for (let k = 0; k < 8; k++) {
        const next = (top - ground(...at(0, edgeOf + run))) * pitch;
        if (next > LONGEST) return null;
        if (Math.abs(next - run) < 0.05 * METER) break;
        run = next;
      }
      if (run < 0.5 * METER) return null;
      const near = ground(...at(0, edgeOf + 0.3 * METER));
      const low = Math.min(near, ground(...at(0, edgeOf + run)));
      if (top - low > Math.min(HIGHEST, 2 * (top - near))) return null;
      return make("straight", ...at(0, edgeOf + run / 2), a.yaw - Math.PI / 2, run, low, size);
    };
    const landing = (w: number, d: number): Flight => {
      const [x, z] = at(0, edgeOf + d / 2);
      const low = sampleFootprint(ground, x, z, a.yaw, w / 2, d / 2, 3).min;
      return { steps: { part: "bank", x, z, y: low - 0.1 * METER, w, h: top - low + 0.1 * METER, d, yaw: a.yaw, color, kind: KIND.terrace }, as: "landing" };
    };
    const boxOf = ({ steps: k }: Flight): Box => ({ x: k.x, z: k.z, yaw: k.yaw, hw: k.w / 2, hd: k.d / 2 });
    // Keep the original flight if no other one has room to step off.
    // Let a replacement reach 30 cm over the kerb, leaving another 10 cm
    // before the strip where the crowd would walk through the steps.
    let kerb: Flight | null = null;
    const stands = (f: Flight, from = 0) => {
      const b = boxOf(f);
      return !hits(b, me, TOUCH, from) && !o.inWall(b) && (f.as === "first" || (!o.inStreet(b, kerb ? 0.3 * METER : undefined) && !o.taken(b)));
    };
    const roomToStepOff = (f: Flight, size: Size) => {
      const b = landingOf(boxOf(f), size.room);
      return !hits(b, me, 0) && !o.inWall(b);
    };
    const tries = function* (): Generator<[Flight | null, Size], undefined> {
      yield [along("first", 1, EASY, BROAD), BROAD];
      yield [along("mirrored", -1, EASY, BROAD), BROAD];
      for (const side of [1, -1]) yield [along("steeper", side, STEEP, BROAD), BROAD];
      for (const pitch of [EASY, STEEP]) for (const side of [1, -1]) yield [along("narrow", side, pitch, NARROW), NARROW];
      for (const size of [BROAD, NARROW]) for (const pitch of [EASY, STEEP]) yield [straight(pitch, size), size];
      for (const size of [BROAD, NARROW]) for (const side of [1, -1]) yield [along("steeper", side, STEEPEST, size), size];
    };
    let laid: Flight | null = null;
    // Those that stand clear but end close before something: the first is kept when none has room at its low end.
    let close: Flight | null = null;
    // Then one through a shared courtyard's wall, which may run half a metre before the door.
    let through: Flight | null = null;
    for (const [f, size] of tries()) {
      if (!f) continue;
      if (!stands(f)) {
        if (!through && stands(f, courts.length)) through = f;
        continue;
      }
      if (roomToStepOff(f, size)) {
        if (f.as === "first" && o.inStreet(boxOf(f), 0.4 * METER)) {
          kerb = f;
          continue;
        }
        laid = f;
        break;
      }
      close ??= f;
    }
    laid ??= kerb ?? close ?? through;
    for (const [w, d] of laid ? [] : SLABS) {
      const f = landing(w, d);
      const b = boxOf(f);
      // (It may stand on a neighbour's lower terrace or against a wall, not in a house.)
      if (hits(b, me, TOUCH, firstHouse) || o.inWall(b) || o.inStreet(b) || o.taken(b)) continue;
      laid = f;
      // Steps of stone down before it or to one side, as many as there is room
      // for: alone, up to 2.5 m high, it read as a pillar, and nobody could climb it.
      for (const side of [0, 1, -1]) {
        const lower: Instance[] = [];
        for (let k = 0; k < 4; k++) {
          const out = TREAD * (k + 0.5);
          const [x, z] = side ? at(side * (w / 2 + out), edgeOf + d / 2) : at(0, edgeOf + d + out);
          const [sw, sd] = side ? [TREAD, d] : [w, TREAD];
          const g = sampleFootprint(ground, x, z, a.yaw, sw / 2, sd / 2, 3);
          const high = top - RISER * (k + 1);
          if (high < g.max + 0.12 * METER) break;
          const s: Instance = { part: "bank", x, z, y: g.min - 0.1 * METER, w: sw, h: high - g.min + 0.1 * METER, d: sd, yaw: a.yaw, color, kind: KIND.terrace };
          const t = boxOf({ steps: s, as: "landing" });
          if (hits(t, me, TOUCH) || o.inWall(t) || o.inStreet(t) || o.taken(t)) break;
          lower.push(s);
        }
        if (lower.length > (f.lower?.length ?? 0)) f.lower = lower;
      }
      break;
    }
    for (const k of laid ? [laid.steps, ...(laid.lower ?? [])] : []) {
      const b = boxOf({ steps: k, as: "landing" });
      boxes.push(b);
      list.points.push([b.x, b.z]);
      grid.add(0, boxes.length - 1);
    }
    out.push(laid ?? "none");
  }
  return out;
}
