// A town's streets once its houses stand (townBuild.ts): the ends that lead
// nowhere cut back, the stretches so steep that they are stairs told apart,
// and the paths from the doors of the steep quarters to the street.
// Perspicacia «Calle»: the streets were mostly narrow and winding.
//
// Worked out from what stands already, never from the town's seeded draws.
import { METER } from "./units";
import { hashOf, type Box } from "./townStanding";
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

/** From this slope along it (rise over run) a street is a stair. */
const STAIR = 0.2;
/** Marks each street's stretches that climb so steeply that people cut steps in them (`stairs`: a flag for each stretch between two points). */
export function markStairs(streets: Street[], ground: (x: number, z: number) => number) {
  for (const st of streets) {
    const y = st.points.map(([x, z]) => ground(x, z));
    const slope = st.points.slice(1).map(([x, z], i) => Math.abs(y[i + 1] - y[i]) / (Math.hypot(x - st.points[i][0], z - st.points[i][1]) || 1));
    // (Over three stretches, so that a stair is not broken by one easier step.)
    const flags = slope.map((_, i) => (((slope[i - 1] ?? slope[i]) + slope[i] + (slope[i + 1] ?? slope[i])) / 3 > STAIR ? 1 : 0));
    if (flags.includes(1)) st.stairs = flags;
  }
}

/** How far a door may be from the street its path goes to (m), and how wide that path is. */
const PATH_REACH = 26;
const PATH_WIDTH = 1.3 * METER;

/**
 * The paths people have worn from the foot of each house's steps to the
 * street, or to a neighbour's path on the way: without them the steps of a
 * steep quarter ended on the bare hill. `feet`: where each begins. Round the
 * houses and terraces (`solid`), or none.
 */
export function* pathSteps(o: { feet: XZ[]; streets: Street[]; solid: Box[]; free: (x: number, z: number) => boolean; ground: (x: number, z: number) => number }): Generator<string, Street[], undefined> {
  const { feet, streets, solid } = o;
  const paths: Street[] = [];
  const streetGrid = pointGrid(streets);
  const pathGrid = pointGrid(paths);
  const solidGrid = pointGrid([{ points: solid.map((b): XZ => [b.x, b.z]), width: 0 }]);
  const turned = solid.map((b) => [Math.cos(b.yaw), Math.sin(b.yaw)]);
  /** Whether something stands there, a little room round it. */
  const inSolid = (x: number, z: number) => {
    let hit = false;
    solidGrid.near(x, z, 9 * METER, (_, i) => {
      if (hit) return;
      const b = solid[i];
      const [c, s] = turned[i];
      const dx = x - b.x;
      const dz = z - b.z;
      hit = Math.abs(dx * c - dz * s) < b.hw + 0.45 * METER && Math.abs(dx * s + dz * c) < b.hd + 0.45 * METER;
    });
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
  for (const [n, foot] of feet.entries()) {
    if (n % 24 === 23) yield "paths";
    const [x, z] = foot;
    const ends: { at: XZ; d: number }[] = [];
    let there = false;
    streetGrid.near(x, z, PATH_REACH * METER, (st, i, d) => {
      there ||= d < streets[st].width / 2 + METER;
      ends.push({ at: streets[st].points[i], d });
    });
    if (there) continue;
    // (A neighbour's path counts as a little farther than it is: the street first.)
    pathGrid.near(x, z, 14 * METER, (st, i, d) => ends.push({ at: paths[st].points[i], d: d + 3 * METER }));
    ends.sort((a, b) => a.d - b.d);
    let way: XZ[] | null = null;
    for (const { at } of ends.slice(0, 5))
      if (clear(foot, at)) {
        way = [foot, at];
        break;
      }
    // Round one corner: first along the hill or down it, then to the street.
    const start = hashOf(x, z, 250) * Math.PI * 2;
    for (let k = 0; k < 8 && !way && ends.length; k++) {
      const a = start + k * (Math.PI / 4);
      const r = 6 * METER;
      const by: XZ = [x + Math.sin(a) * r, z + Math.cos(a) * r];
      if (!clear(foot, by)) continue;
      const near = ends.map((q) => ({ at: q.at, d: Math.hypot(q.at[0] - by[0], q.at[1] - by[1]) })).sort((p, q) => p.d - q.d);
      for (const { at } of near.slice(0, 3))
        if (clear(by, at)) {
          way = [foot, by, at];
          break;
        }
    }
    if (!way) continue;
    // Points every 3 m, wandering a little, as feet do.
    const points: XZ[] = [way[0]];
    for (let i = 1; i < way.length; i++) {
      const [ax, az] = way[i - 1];
      const [bx, bz] = way[i];
      const len = Math.hypot(bx - ax, bz - az) || 1e-9;
      const m = Math.max(1, Math.round(len / (3 * METER)));
      for (let k = 1; k <= m; k++) {
        const off = k < m ? (hashOf(ax + k * METER, az, 251) - 0.5) * 0.9 * METER : 0;
        points.push([ax + ((bx - ax) * k) / m - ((bz - az) / len) * off, az + ((bz - az) * k) / m + ((bx - ax) / len) * off]);
      }
    }
    paths.push({ points, width: PATH_WIDTH });
    points.forEach((_, i) => pathGrid.add(paths.length - 1, i));
  }
  markStairs(paths, o.ground);
  // (A path is a stair from end to end or not at all: steps on its steep
  // stretches only read as loose scraps of stair on the hill.)
  for (const p of paths) if (p.stairs) p.stairs = p.stairs.filter(Boolean).length * 2 >= p.stairs.length ? p.stairs.map(() => 1) : undefined;
  return paths;
}
