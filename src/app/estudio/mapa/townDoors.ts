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
import { gapBetween, type Box } from "./townStanding";
import { homeBox, landingOf, type Foot, type Home } from "./townYards";

type XZ = [number, number];

/** A house whose door may need steps: the level of its floor, and how much wider than the house its base is (m). */
export type Doorway = { h: Home; top: number; out: number; color: string };
/** Its steps, and where one steps off them; `as`: how they were laid. */
export type Flight = { steps: Instance; foot: Foot; as: "first" | "mirrored" | "shorter" | "straight" };

/** Lower than this (m) a door needs no steps. */
const LEAST = 0.8;
/** How wide a flight is, and how far beside the door's middle it begins. */
const WIDE = 1.1 * METER;
const BESIDE = 0.8 * METER;
/** How long a flight is for each metre it climbs: as it is laid first, and as steep as it may get to find room. */
const PITCHES = [1.3, 1, 0.8];
/** A flight straight out from the door is no longer than this. */
const LONGEST = 5 * METER;
/** A house's box is a little wider than its walls (eaves): this far into one is still clear. */
const TOUCH = 0.1 * METER;
/** From the low end to where a path begins. */
const OFF = 0.6 * METER;

/**
 * The steps of the doors that need them, in the order of `doors`: null where
 * a door needs none, "none" where they found no room and were left out. Laid along the front to one side;
 * where something stands there, to the other, then steeper, then straight out
 * from the door.
 */
export function* doorSteps(o: {
  doors: Doorway[];
  ground: (x: number, z: number) => number;
  homes: Home[];
  /** What else stands there: walls, terraces, a courtyard's oven. */
  solid: Box[];
  /** Whether it reaches into the town's own wall. */
  inWall: (b: Box) => boolean;
  /** Whether a flight laid another way than the first may not stand there (a street, a great building, water). */
  taken: (b: Box) => boolean;
}): Generator<string, (Flight | "none" | null)[], undefined> {
  const { ground } = o;
  const houses = o.homes.map(homeBox);
  // (Each flight laid joins them: none runs into another.)
  const boxes = [...houses, ...o.solid];
  const list = { points: boxes.map((b): XZ => [b.x, b.z]), width: 0 };
  const grid = pointGrid([list]);
  const reach = boxes.reduce((r, b) => Math.max(r, Math.hypot(b.hw, b.hd)), 0);
  const own = new Map(o.homes.map((h, i) => [h.inst, i]));
  const hits = (b: Box, but: number, into: number) => {
    let hit = false;
    const r = Math.hypot(b.hw, b.hd);
    grid.near(b.x, b.z, r + reach, (_, i, d) => {
      const k = boxes[i];
      if (!hit && i !== but && d < r + Math.hypot(k.hw, k.hd)) hit = gapBetween(b, k) < -into;
    });
    return hit;
  };
  const out: (Flight | "none" | null)[] = [];
  for (const [n, { h, top, out: wider, color }] of o.doors.entries()) {
    if (n % 32 === 31) yield "doors";
    const a = homeBox(h);
    const me = own.get(h.inst) ?? -1;
    const c = Math.cos(a.yaw);
    const s = Math.sin(a.yaw);
    const at = (lx: number, lz: number): XZ => [a.x + lx * c + lz * s, a.z - lx * s + lz * c];
    // (From the edge of its base on.)
    const edgeOf = a.hd + (wider / 2) * METER;
    const front = edgeOf + WIDE / 2;
    const make = (as: Flight["as"], x: number, z: number, yaw: number, run: number, low: number): Flight | null => {
      if (low >= top) return null;
      const steps: Instance = { part: "steps", x, z, y: low - 0.1 * METER, w: run, h: top - low + 0.1 * METER, d: WIDE, yaw, color, kind: KIND.steps };
      const [fc, fs] = [Math.cos(yaw), Math.sin(yaw)];
      const on = (lx: number, lz: number): XZ => [x + lx * fc + lz * fs, z - lx * fs + lz * fc];
      // Off its side, away from the house: a flight to the other side is turned round.
      const side = Math.cos(yaw - a.yaw) < -0.5 ? -1 : 1;
      const edge = run / 2 - 0.35 * METER;
      return { steps, as, foot: { from: on(run / 2, 0), at: on(run / 2 + OFF, 0), aside: { from: on(edge, 0), at: on(edge, side * (WIDE / 2 + 0.45 * METER)) } } };
    };
    /** Along the front, to one side of the door. */
    const along = (as: Flight["as"], side: number, pitch: number) => {
      const near = ground(...at(side * BESIDE, front));
      const rise = top - near;
      if (rise < LEAST * METER) return null;
      const run = Math.min(a.hw * 1.5, rise * pitch);
      const far = side * (BESIDE + run);
      return make(as, ...at(side * (BESIDE + run / 2), front), a.yaw + (side < 0 ? Math.PI : 0), run, Math.min(near, ground(...at(far, front))));
    };
    /** Straight out: the ground falls on before the door, and the flight goes on down to it. */
    const straight = (pitch: number) => {
      let run = 0;
      for (let k = 0; k < 8; k++) {
        const next = (top - ground(...at(0, edgeOf + run))) * pitch;
        if (next > LONGEST) return null;
        if (Math.abs(next - run) < 0.05 * METER) break;
        run = next;
      }
      if (run < 0.5 * METER) return null;
      return make("straight", ...at(0, edgeOf + run / 2), a.yaw - Math.PI / 2, run, Math.min(ground(...at(0, edgeOf + 0.3 * METER)), ground(...at(0, edgeOf + run))));
    };
    const clear = (f: Flight) => {
      const { steps } = f;
      const b: Box = { x: steps.x, z: steps.z, yaw: steps.yaw, hw: steps.w / 2, hd: steps.d / 2 };
      if (hits(b, me, TOUCH) || o.inWall(b)) return false;
      const landing = landingOf(b);
      if (hits(landing, me, 0) || o.inWall(landing)) return false;
      return f.as === "first" || !o.taken(b);
    };
    const first = along("first", 1, PITCHES[0]);
    if (!first) {
      out.push(null);
      continue;
    }
    let laid: Flight | null = null;
    const tries = function* () {
      yield first;
      yield along("mirrored", -1, PITCHES[0]);
      for (const pitch of PITCHES.slice(1)) for (const side of [1, -1]) yield along("shorter", side, pitch);
      for (const pitch of PITCHES) yield straight(pitch);
    };
    for (const f of tries())
      if (f && clear(f)) {
        laid = f;
        break;
      }
    if (laid) {
      const { x, z, yaw, w, d } = laid.steps;
      boxes.push({ x, z, yaw, hw: w / 2, hd: d / 2 });
      list.points.push([x, z]);
      grid.add(0, boxes.length - 1);
    }
    out.push(laid ?? "none");
  }
  return out;
}
