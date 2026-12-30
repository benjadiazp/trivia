// A town's streets once its houses stand (townBuild.ts): the ends that lead
// nowhere cut back, and the paths from the doors of the steep quarters to the street.
// Perspicacia «Calle»: the streets were mostly narrow and winding.
//
// Worked out from what stands already, never from the town's seeded draws.
import { METER } from "./units";
import { hashOf, type Box } from "./townStanding";
import type { Foot } from "./townYards";
import { pointGrid, type Street } from "./streets";

type XZ = [number, number];

/** A house this near (m, to its middle) is on the street: its end leads to that door. */
const SERVED = 13;
/** Two streets this near (m, over their half widths) meet. */
const MEETS = 1.5;

/**
 * Cuts each street's loose ends back to the last house or crossing: lanes
 * laid by the plan as far as the walls, or into a corner where no house found
 * room, ended in the open. `kept`: where an end does lead somewhere (gates,
 * squares, the temple's stairs, a bridge). Returns the streets, each with the
 * ends still loose (`loose`: 1 its start, 2 its end), which are drawn
 * narrowing (roads.ts).
 */
export function trimmed(streets: Street[], houses: XZ[], kept: (x: number, z: number) => boolean): Street[] {
  const grid = pointGrid(streets);
  const homes = pointGrid([{ points: houses, width: 0 }]);
  const crosses = (st: number, x: number, z: number) => {
    let hit = false;
    const half = streets[st].width / 2;
    grid.near(x, z, half + 5 * METER, (o, _, d) => (hit ||= o !== st && d < half + streets[o].width / 2 + MEETS * METER));
    return hit;
  };
  const out: Street[] = [];
  for (const [n, st] of streets.entries()) {
    const pts = st.points;
    let a = 0;
    let b = pts.length - 1;
    const leads = ([x, z]: XZ) => kept(x, z) || crosses(n, x, z);
    const served = ([x, z]: XZ) => homes.any(x, z, SERVED * METER);
    const from = leads(pts[a]);
    const to = leads(pts[b]);
    if (!from) while (a < b && !served(pts[a]) && !leads(pts[a])) a++;
    if (!to) while (b > a && !served(pts[b]) && !leads(pts[b])) b--;
    if (b - a < 1) continue;
    const loose = (leads(pts[a]) ? 0 : 1) | (leads(pts[b]) ? 0 : 2);
    out.push({ points: a || b < pts.length - 1 ? pts.slice(a, b + 1) : pts, width: st.width, ...(loose ? { loose } : {}) });
  }
  return out;
}

/** How far a door may be from the street its path goes to (m), and how wide that path is. */
const PATH_REACH = 26;
const PATH_WIDTH = 1.3 * METER;
/** Where neither a straight way nor one round a corner is free, one is looked for by squares this wide, over no more of them than this. */
const PACE = 1.2 * METER;
const MOST_PACES = 420;
/** Half the room a walker needs (walk.ts), where a path begins. */
const BODY = 0.3 * METER;

/**
 * The paths people have worn from the foot of each house's steps to the
 * street, or to a neighbour's path on the way: without them the steps of a
 * steep quarter ended on the bare hill. `feet`: where each begins. Round the
 * houses and terraces (`solid`), or none. None begins through a yard's wall or
 * a house (`walls`, among the `solid`), from the last of the steps on: those are left to the side.
 */
export function* pathSteps(o: { feet: Foot[]; streets: Street[]; solid: Box[]; walls: Box[]; free: (x: number, z: number) => boolean }): Generator<string, Street[], undefined> {
  const { feet, streets, solid } = o;
  const paths: Street[] = [];
  const streetGrid = pointGrid(streets);
  const pathGrid = pointGrid(paths);
  const solidGrid = pointGrid([{ points: solid.map((b): XZ => [b.x, b.z]), width: 0 }]);
  const turned = solid.map((b) => [Math.cos(b.yaw), Math.sin(b.yaw)]);
  // (As far as the longest reaches from its middle: a shared courtyard's wall is over 18 m.)
  const reach = solid.reduce((r, b) => Math.max(r, Math.hypot(b.hw, b.hd)), 8 * METER) + METER;
  /** Whether something stands there, a little room round it. */
  const inSolid = (x: number, z: number) => {
    let hit = false;
    solidGrid.near(x, z, reach, (_, i) => {
      if (hit) return;
      const b = solid[i];
      const [c, s] = turned[i];
      const dx = x - b.x;
      const dz = z - b.z;
      hit = Math.abs(dx * c - dz * s) < b.hw + 0.45 * METER && Math.abs(dx * s + dz * c) < b.hd + 0.45 * METER;
    });
    return hit;
  };
  const wallGrid = pointGrid([{ points: o.walls.map((b): XZ => [b.x, b.z]), width: 0 }]);
  const longest = o.walls.reduce((r, b) => Math.max(r, Math.hypot(b.hw, b.hd)), 0);
  /** Whether a foot's way to its first point goes through a wall (`all`: to its end; `room`: or this near one): `clear` keeps its distance from the first point on, not before. */
  let walled = false;
  const throughWall = (a: XZ, b: XZ, all = false, room = 0) => {
    let hit = false;
    const n = all ? 1 : Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (1.2 * METER)));
    const [ux, uz] = [(b[0] - a[0]) / n / 12, (b[1] - a[1]) / n / 12];
    wallGrid.near(a[0], a[1], longest + 1.3 * METER, (_, i) => {
      const w = o.walls[i];
      const [c, s] = [Math.cos(w.yaw), Math.sin(w.yaw)];
      for (let k = 0; k <= 12 && !hit; k++) {
        const dx = a[0] + ux * k - w.x;
        const dz = a[1] + uz * k - w.z;
        hit = Math.abs(dx * c - dz * s) < w.hw + room && Math.abs(dx * s + dz * c) < w.hd + room;
      }
    });
    walled ||= hit;
    return hit;
  };
  const clear = (a: XZ, b: XZ) => {
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (1.2 * METER)));
    for (let k = 1; k <= n; k++) {
      const x = a[0] + ((b[0] - a[0]) * k) / n;
      const z = a[1] + ((b[1] - a[1]) * k) / n;
      if (inSolid(x, z) || !o.free(x, z)) return false;
    }
    return true;
  };
  /** The way from a foot to the street, `there` if it is on one already, or null. */
  const wayFrom = ({ from, at: foot }: Foot): XZ[] | "there" | null => {
    const [x, z] = foot;
    const ends: { at: XZ; d: number }[] = [];
    let there = false;
    streetGrid.near(x, z, PATH_REACH * METER, (st, i, d) => {
      there ||= d < streets[st].width / 2 + METER;
      ends.push({ at: streets[st].points[i], d });
    });
    if (there) return "there";
    // (From the last of the steps on, not from where the path begins: that is past what stands before them.)
    if (throughWall(from, foot, true) || throughWall(foot, foot, true, BODY)) return null;
    // (A neighbour's path counts as a little farther than it is: the street first.)
    pathGrid.near(x, z, 14 * METER, (st, i, d) => ends.push({ at: paths[st].points[i], d: d + 3 * METER }));
    ends.sort((a, b) => a.d - b.d);
    for (const { at } of ends.slice(0, 5)) if (clear(foot, at) && !throughWall(foot, at, false, 0.2 * METER)) return [foot, at];
    // Round one corner: first along the hill or down it, then to the street.
    const start = hashOf(x, z, 250) * Math.PI * 2;
    for (let k = 0; k < 8 && ends.length; k++) {
      const a = start + k * (Math.PI / 4);
      const r = 6 * METER;
      const by: XZ = [x + Math.sin(a) * r, z + Math.cos(a) * r];
      if (!clear(foot, by)) continue;
      const near = ends.map((q) => ({ at: q.at, d: Math.hypot(q.at[0] - by[0], q.at[1] - by[1]) })).sort((p, q) => p.d - q.d);
      for (const { at } of near.slice(0, 3)) if (clear(by, at) && !throughWall(foot, by, false, 0.2 * METER)) return [foot, by, at];
    }
    return ends.length ? wayRound(foot) : null;
  };
  /** The shortest way by squares to a street or a path within reach, its corners only; or null. */
  const wayRound = ([x, z]: XZ): XZ[] | null => {
    const key = (i: number, j: number) => i * 1000 + j;
    const at = (i: number, j: number): XZ => [x + i * PACE, z + j * PACE];
    const from = new Map<number, number>([[0, 0]]);
    let edge: [number, number][] = [[0, 0]];
    let end: { i: number; j: number; to: XZ } | null = null;
    // (All of the squares as far on at once: the first to come by a street is the nearest.)
    while (edge.length && !end && from.size < MOST_PACES) {
      const next: [number, number][] = [];
      for (const [i, j] of edge) {
        for (const [a, b] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
          const [p, q] = [i + a, j + b];
          if (from.has(key(p, q)) || Math.hypot(p, q) * PACE > PATH_REACH * METER) continue;
          const [px, pz] = at(p, q);
          from.set(key(p, q), key(i, j));
          if (inSolid(px, pz) || !o.free(px, pz) || (!i && !j && throughWall([x, z], [px, pz], false, 0.2 * METER))) continue;
          let to: XZ | null = null;
          let d0 = Infinity;
          streetGrid.near(px, pz, 6 * METER, (st, k, d) => {
            if (d < streets[st].width / 2 + PACE && d < d0) [to, d0] = [streets[st].points[k], d];
          });
          pathGrid.near(px, pz, PACE, (st, k, d) => {
            if (d < d0) [to, d0] = [paths[st].points[k], d];
          });
          if (to) {
            end = { i: p, j: q, to };
            break;
          }
          next.push([p, q]);
        }
        if (end) break;
      }
      edge = next;
    }
    if (!end) return null;
    const back: XZ[] = [end.to];
    for (let k = key(end.i, end.j); k; k = from.get(k)!) {
      const i = Math.round(k / 1000);
      back.push(at(i, k - i * 1000));
    }
    back.push([x, z]);
    back.reverse();
    // Straight over what it goes round in steps, wherever that is clear.
    const way: XZ[] = [back[0]];
    for (let k = 0; k < back.length - 1; ) {
      let on = back.length - 1;
      while (on > k + 1 && !(clear(back[k], back[on]) && (k || !throughWall(back[0], back[on], false, 0.2 * METER)))) on--;
      way.push(back[on]);
      k = on;
    }
    return way;
  };
  for (const [n, foot] of feet.entries()) {
    if (n % 24 === 23) yield "paths";
    walled = false;
    let way = wayFrom(foot);
    for (let by = foot.aside; !way && walled && by; by = by.aside) way = wayFrom(by);
    if (!way || way === "there") continue;
    // Points every 3 m, wandering a little, as feet do.
    const points: XZ[] = [way[0]];
    for (let i = 1; i < way.length; i++) {
      const [ax, az] = way[i - 1];
      const [bx, bz] = way[i];
      const len = Math.hypot(bx - ax, bz - az) || 1e-9;
      const m = Math.max(1, Math.round(len / (3 * METER)));
      for (let k = 1; k <= m; k++) {
        const off = k < m ? (hashOf(ax + k * METER, az, 251) - 0.5) * 0.9 * METER : 0;
        const by = (o: number): XZ => [ax + ((bx - ax) * k) / m - ((bz - az) / len) * o, az + ((bz - az) * k) / m + ((bx - ax) / len) * o];
        // (Not out to what the way keeps clear of: beside a house there was no room left for a body.)
        points.push(inSolid(...by(off)) ? by(0) : by(off));
      }
    }
    paths.push({ points, width: PATH_WIDTH });
    points.forEach((_, i) => pathGrid.add(paths.length - 1, i));
  }
  return paths;
}
