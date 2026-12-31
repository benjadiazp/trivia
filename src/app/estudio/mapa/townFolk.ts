// People who stay in one place along a town's lanes, and what they have by
// them. The crowd (crowd.ts) walks: a great city shares its 600 between over a
// hundred kilometres of lanes, and most of them were empty. These stand still
// in the layout, so the card draws only those near the camera, and a longer
// lane simply has more of them.
//
// What they do: they talked at their doors (Ezequiel 33:30); the old sat in the
// open places while boys and girls played there (Zacarías 8:4, 5; Mateo 11:16);
// women ground grain at the hand mill, two at a time (Mateo 24:41); sellers sat
// by their wares (Nehemías 13:16, 20); donkeys carried loads (Nehemías 13:15).
// How many there are, where, and beside which door is ours.
//
// By a hash of the place, never by the town's seeded draws: who walks where, and
// every layout, stay as they were.
import { KIND, type Instance } from "./cities";
import type { Dress } from "./cityProfiles";
import type { Street } from "./streets";
import { gapBetween, hashOf, type Box } from "./townStanding";
import { METER as M } from "./units";

/** Whether a box touches one of `boxes`, asked of those near it. */
export function boxesNear(boxes: Box[]) {
  const CELL = 8 * M;
  const cells = new Map<number, number[]>();
  const each = (b: Box, see: (key: number) => boolean | void) => {
    const rx = Math.abs(Math.cos(b.yaw)) * b.hw + Math.abs(Math.sin(b.yaw)) * b.hd;
    const rz = Math.abs(Math.sin(b.yaw)) * b.hw + Math.abs(Math.cos(b.yaw)) * b.hd;
    for (let i = Math.floor((b.x - rx) / CELL); i <= Math.floor((b.x + rx) / CELL); i++)
      for (let j = Math.floor((b.z - rz) / CELL); j <= Math.floor((b.z + rz) / CELL); j++) if (see(i * 4194304 + j)) return true;
    return false;
  };
  boxes.forEach((b, n) =>
    each(b, (key) => {
      const list = cells.get(key);
      if (list) list.push(n);
      else cells.set(key, [n]);
    }),
  );
  return (b: Box) => each(b, (key) => !!cells.get(key)?.some((n) => gapBetween(boxes[n], b) < 0));
}

export type Folk = { id: string; x: number; z: number; yaw: number; scale?: number; clip?: string };

/** One group or none every this many metres of lane, each side in turn. */
const EVERY = 17;
/** The share of those places that have one, where nothing thins them. */
const SHARE = 0.62;
/** A lane narrower than this has nobody standing in it: the crowd passes through. */
const NARROW = 2.2 * M;
/** The top of a seat, for the clip `sit` (tableau.ts bench). */
const SEAT = 0.43;

const THINGS = /^(jars|drying-mat|hand-mill|donkey)/;

/** What a group is made of, in metres: across the lane from its edge (+: into it), and along it. */
type Part = { id: string; along: number; into: number; turn: number; scale?: number; clip?: string; seat?: boolean };

export function* folkSteps(o: {
  streets: Street[];
  dress: Dress;
  /** People of the land who can sit, talk and work (the crowd's plainest only walk). */
  men: string[];
  women: string[];
  /** Whether it is taken: a house, a room, a stall, a wall, a door's steps, what an account keeps clear. */
  taken: (b: Box) => boolean;
  /** At most this many people. */
  most: number;
  ground: (x: number, z: number) => number;
  stone: (x: number, z: number) => string;
}): Generator<string, { folk: Folk[]; seats: Instance[] }, undefined> {
  const folk: Folk[] = [];
  const seats: Instance[] = [];
  let long = 0;
  for (const st of o.streets) for (let i = 1; i < st.points.length; i++) long += Math.hypot(st.points[i][0] - st.points[i - 1][0], st.points[i][1] - st.points[i - 1][1]);
  // (About 1.7 people a group.)
  const share = Math.min(SHARE, o.most / Math.max(1, (long / (EVERY * M)) * 1.7));
  let people = 0;
  let n = 0;
  // Where the groups so far stand: at a crossing one street's stood in another's.
  const rings = new Map<string, [number, number, number][]>();
  const [cell, key] = [3 * M, (i: number, j: number) => `${i},${j}`];
  const meets = (x: number, z: number, r: number) => {
    const [i, j] = [Math.floor(x / cell), Math.floor(z / cell)];
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (rings.get(key(i + a, j + b))?.some(([ox, oz, or]) => Math.hypot(ox - x, oz - z) < (r + or) * M)) return true;
    return false;
  };
  for (const st of o.streets) {
    if (st.width < NARROW) continue;
    let left = EVERY * M * (0.3 + hashOf(st.points[0][0], st.points[0][1], 600) * 0.6);
    for (let i = 1; i < st.points.length; i++) {
      const [ax, az] = st.points[i - 1];
      const [bx, bz] = st.points[i];
      const len = Math.hypot(bx - ax, bz - az);
      if (!len) continue;
      const [ux, uz] = [(bx - ax) / len, (bz - az) / len];
      for (; left < len; left += EVERY * M) {
        if (++n % 64 === 0) yield "folk";
        const [px, pz] = [ax + ux * left, az + uz * left];
        const h = (salt: number) => hashOf(px, pz, salt);
        if (h(601) > share || people >= o.most) continue;
        const side = h(602) < 0.5 ? 1 : -1;
        // The edge of the lane, and the way into it.
        const [ox, oz] = [uz * side, -ux * side];
        const [ex, ez] = [px - ox * (st.width / 2 + 0.05 * M), pz - oz * (st.width / 2 + 0.05 * M)];
        const facing = Math.atan2(ox, oz);
        const man = (salt: number) => o.men[Math.floor(h(salt) * o.men.length)];
        const woman = (salt: number) => o.women[Math.floor(h(salt) * o.women.length)];
        const parts = group(h, st.width, man, woman, o.dress);
        const made = parts.map((q) => ({
          q,
          x: ex + ux * q.along * M + ox * q.into * M,
          z: ez + uz * q.along * M + oz * q.into * M,
          yaw: facing + q.turn,
        }));
        const spread = parts.reduce((a, q) => Math.max(a, Math.abs(q.along)), 0) + 0.45;
        const box: Box = { x: ex + ox * 0.3 * M, z: ez + oz * 0.3 * M, yaw: facing, hw: spread * M, hd: 0.42 * M };
        // (On a slope a group along the lane would stand on steps of air.)
        const heights = [-spread, 0, spread].map((t) => o.ground(ex + ux * t * M, ez + uz * t * M));
        if (Math.max(...heights) - Math.min(...heights) > 0.7 * M || o.taken(box) || made.some(({ x, z }) => meets(x, z, 0.35))) continue;
        for (const { x, z } of made) {
          const at = key(Math.floor(x / cell), Math.floor(z / cell));
          rings.set(at, [...(rings.get(at) ?? []), [x, z, 0.35]]);
        }
        for (const { q, x, z, yaw } of made) {
          folk.push({ id: q.id, x, z, yaw, scale: q.scale, clip: q.clip });
          if (!THINGS.test(q.id)) people++;
          if (!q.seat) continue;
          const y = o.ground(x, z);
          seats.push({ part: "box", x: x + Math.sin(yaw) * 0.05 * M, z: z + Math.cos(yaw) * 0.05 * M, y: y - 0.2 * M, w: 0.62 * M, h: (SEAT + 0.2) * M, d: 0.4 * M, yaw, color: o.stone(x, z), kind: KIND.footing });
        }
      }
      left -= len;
    }
  }
  return { folk, seats };
}

function group(h: (salt: number) => number, width: number, man: (salt: number) => string, woman: (salt: number) => string, dress: Dress): Part[] {
  const r = h(610);
  const near = (h(611) - 0.5) * 0.3;
  // Two who have met, turned to each other.
  if (r < 0.34) {
    const pair = h(612) < 0.55 ? man : woman;
    const gap = 0.45 + h(613) * 0.12;
    return [
      { id: pair(614), along: -gap, into: 0.3, turn: Math.PI / 2 + near, clip: "talk" },
      { id: pair(615), along: gap, into: 0.34, turn: -Math.PI / 2 + near, clip: h(616) < 0.5 ? "talk" : undefined },
    ];
  }
  // Someone seated by the wall, and now and then one more.
  if (r < 0.54) {
    const one: Part = { id: man(620), along: 0, into: 0.12, turn: near, clip: "sit", seat: true };
    return h(621) < 0.4 ? [one, { id: man(622), along: 0.95, into: 0.12, turn: near - 0.35, clip: "sit", seat: true }] : [one];
  }
  // A seller seated by the wares.
  if (r < 0.7)
    return [
      { id: h(630) < 0.5 ? man(631) : woman(631), along: 0, into: 0.1, turn: near, clip: "sit", seat: true },
      { id: "jars", along: 1.05, into: 0.25, turn: 0, scale: 0.5 },
      { id: `drying-mat-${Math.floor(h(632) * 3)}`, along: -1.05, into: 0.35, turn: 0, scale: 0.75 },
    ];
  // Women at the mill.
  if (r < 0.8)
    return [
      { id: "hand-mill", along: 0, into: 0.25, turn: 0, scale: 0.75 },
      { id: woman(640), along: -0.72, into: 0.25, turn: Math.PI / 2, clip: "kneel" },
      { id: woman(641), along: 0.72, into: 0.25, turn: -Math.PI / 2, clip: "kneel" },
    ];
  // Children.
  if (r < 0.92) {
    const many = 2 + Math.floor(h(650) * 2);
    return Array.from({ length: many }, (_, k) => ({ id: dress.child, along: (k - (many - 1) / 2) * 0.75, into: 0.25 + h(651 + k) * 0.35, turn: h(655 + k) * 6.28 }));
  }
  // A donkey tied along the wall, where it leaves room to pass.
  if (width > 3 * M) return [{ id: "donkey", along: 0, into: 0.2, turn: Math.PI / 2 }, { id: man(660), along: 1.35, into: 0.35, turn: -Math.PI / 2 }];
  return [{ id: man(661), along: 0, into: 0.2, turn: near }];
}
