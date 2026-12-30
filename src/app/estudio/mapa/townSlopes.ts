// The houses of a steep quarter fitted to its hill (townBuild.ts), before
// they are built. Laid square to streets that run aslant over the slope, a
// house 11 m across had 4 m of fall under it on half of Rabá's plots and 8 m
// on a tenth: it stood on a base as tall as itself, cut to a wedge by the hill
// under its lowest corner. So here each is turned to face down the slope,
// its back in the hill and its door on the open side; one too deep or too low for the hill gives way to another of
// the same land that fits it, and those that then stand in each other's way
// are moved apart by a step or two. (That hill towns were built so is not in
// Perspicacia «Casa» or «Ciudad», read on 2026-12-24: «Casa» tells only of
// foundations on the rock or as deep as the stone wall over them. It is what
// lets a house stand on a slope without a pedestal.)
//
// Worked out from where the houses were put, never from the town's seeded
// draws: the rest of its plan stays as it was.
import { METER, MODELS } from "./models";
import { type Box, DIG_SHARE, hashOf, hasCourt, houseShape, houseVariety, quarterOf } from "./townStanding";
import { pointGrid, type Street } from "./streets";

/** A house to be built: its model, place and scale; `stretch` and `dig` (m) once fitted to a slope. */
export type Plot = { kind: string; x: number; z: number; yaw: number; scale: number; stretch?: [number, number, number]; dig?: number };

/**
 * The fall under a house (m) from which it is turned to the slope, and the
 * least slope (rise over run). Under it a house keeps its place in its row,
 * wall to wall with its neighbours round their yards.
 */
const FALL = 2.6;
const STEEP = 0.2;
/** A base up to this high (m) is a lower storey of the house; over it, another house is looked for. */
const LOW_BASE = 1.7;
/** A house is made at most this much shallower than its model: narrower still, its side windows read as slits. */
const SHALLOW = 0.72;
/** Between two houses (m), as the packing leaves at least. */
const APART = 0.15;
/** A house of a kind too deep for a slope may be built this much smaller all round: plots were smaller up a hill. */
const SMALLER = 0.86;
/** The share of a Greek or Roman hill town's steep plots with a house of the land's own (`local`). */
const LOCAL_SHARE = 0.5;
/**
 * The house of several floors under a red tiled roof (more a Roman town's
 * tenement than a house of the land): in a Greek or Roman town of Canaan and
 * round it, this share of those drawn keep it, by quarter. It was the only
 * Greek house narrow enough for most slopes, so a third of Rabá's were it.
 */
const TENEMENT = "house-cla-m1";
const TENEMENTS = [0.05, 0.55];
/** The two-storey houses told apart most easily, and the low ones as wide that stand in place of some: few in one quarter, most in another. */
const LOWER: Record<string, string[]> = { "house-jud-m0": ["house-jud-m2"], "house-can-m1": ["house-can-m0", "house-can-m2"] };
const LOWERED = [0, 0.75];
/** How far (radians) the houses of a quarter are turned from straight down their slope, and each by itself: rows on one hill all looked one way. */
const TURN = [0.3, 0.12];
/** The most such a turn may add to the fall along a house's front (m): its base is that much higher at one end. */
const TURN_FALL = 0.25;
/** The share of the steep plots with a second house built against the first, where there is room, on the same level of the hill. */
const PAIRED = 0.45;
/** The farthest a house is moved from its plot (m). */
const MOVED = 3.2;
/** Kept between a door and the street below it, for its terrace (m; townYards.ts), where there is room. */
const DOORSTEP = 1.5;
/** Kept open before a door when a second house is set by another's (m). */
const DOORWAY = 1.6;
const ROUNDS = 10;

type Fit = { p: Plot; b: Box; c: number; s: number; r: number; steep: boolean; ox: number; oz: number };

const boxOf = (p: Plot): Box => {
  const m = MODELS[p.kind].meters;
  const own = p.stretch ?? houseShape(p.kind, p.x, p.z) ?? [1, 1, 1];
  return { x: p.x, z: p.z, yaw: p.yaw, hw: (m[0] * p.scale * own[0] * METER) / 2, hd: (m[2] * p.scale * own[2] * METER) / 2 };
};

/**
 * The kind a house is built as, where the one drawn for it would repeat too
 * much round there: never wider than the one drawn, so it stands in its place
 * as it is. Its `stretch` is given where it must be shallower than its own.
 */
function recast(p: Plot, local?: string[]): Plot {
  if (!houseVariety()) return p;
  let kind = p.kind;
  if (kind === TENEMENT && local?.length && hashOf(p.x, p.z, 245) > TENEMENTS[0] + (TENEMENTS[1] - TENEMENTS[0]) * quarterOf(p.x, p.z, 246) ** 2) kind = local[Math.floor(hashOf(p.x, p.z, 247) * local.length)];
  const lower = LOWER[kind];
  if (lower && hashOf(p.x, p.z, 248) < LOWERED[0] + (LOWERED[1] - LOWERED[0]) * quarterOf(p.x, p.z, 249)) kind = lower[Math.floor(hashOf(p.x, p.z, 239) * lower.length)];
  const own = kind !== p.kind && houseShape(kind, p.x, p.z);
  const drawn = houseShape(p.kind, p.x, p.z);
  if (!own || !drawn) return p;
  const [a, b] = [MODELS[p.kind].meters, MODELS[kind].meters];
  return { ...p, kind, stretch: [Math.min(own[0], (a[0] * drawn[0]) / b[0]), own[1], Math.min(own[2], (a[2] * drawn[2]) / b[2])] };
}

export function* fitToSlopeSteps(o: {
  plots: Plot[];
  kinds: string[];
  /** The land's own houses, among a Greek or Roman town's: smaller, so they fit where a deep one doesn't. */
  local?: string[];
  ground: (x: number, z: number) => number;
  streets: Street[];
  /** Whether a house may not stand so (walls, great buildings, stairs, water, a story's clearing). */
  blocked: (kind: string, b: Box) => boolean;
}): Generator<string, Plot[], undefined> {
  const { ground } = o;
  const e = 6 * METER;
  /** The way down at a point, and how steep it is. */
  const fallAt = (x: number, z: number) => {
    const dx = (ground(x - e, z) - ground(x + e, z)) / (2 * e);
    const dz = (ground(x, z - e) - ground(x, z + e)) / (2 * e);
    return { dx, dz, slope: Math.hypot(dx, dz) };
  };
  /** The house for a steep plot: of its own kind if that fits the hill, else of another that does; how it is made to fit and how deep it is dug in. */
  const fitted = (p: Plot, { dx, dz, slope }: ReturnType<typeof fallAt>): Plot => {
    const local = !!o.local?.length && (o.local.includes(p.kind) || (o.kinds.includes(p.kind) && hashOf(p.x, p.z, 243) < LOCAL_SHARE));
    // How each house of the land would stand here: its base once it is dug in.
    const tried = (local ? o.local! : o.kinds.includes(p.kind) ? o.kinds : [p.kind]).map((kind) => {
      const m = MODELS[kind].meters;
      const own = houseShape(kind, p.x, p.z) ?? [1, 1, 1];
      const stands = (deep: number, small: number) => {
        // (`scale` holds the smaller plots of the houses made in code, the same for all of a land.)
        const high = m[1] * p.scale * own[1] * small;
        const fall = slope * m[2] * p.scale * deep * small;
        const dig = Math.min(fall, high * DIG_SHARE, hasCourt(kind) ? fall * 0.18 + 0.25 : Infinity);
        return { dig, base: fall - dig };
      };
      let deep = own[2];
      while (deep > SHALLOW && stands(deep, 1).base > LOW_BASE * 0.6) deep = Math.max(SHALLOW, deep - 0.05);
      // (Only the large ones: a small one made smaller has doors for children.)
      let small = 1;
      while (m[2] > 9 && small > SMALLER && stands(deep, small).base > LOW_BASE) small = Math.max(SMALLER, small - 0.07);
      return { kind, stretch: [own[0] * small, own[1] * small, deep * small] as [number, number, number], ...stands(deep, small) };
    });
    const least = Math.min(...tried.map((t) => t.base));
    const good = tried.filter((t) => t.base <= Math.max(LOW_BASE, least + 0.3));
    const pick = good.find((t) => t.kind === p.kind) ?? good[Math.floor(hashOf(p.x, p.z, 240) * good.length)];
    if (pick.kind === TENEMENT && p.kind !== TENEMENT && o.local?.length) {
      // (Only for want of another that fits.)
      const other = recast({ ...p, kind: TENEMENT }, o.local);
      if (other.kind !== TENEMENT) return fitted(other, { dx, dz, slope });
    }
    const most = TURN_FALL / (slope * MODELS[pick.kind].meters[0]);
    const turn = houseVariety() ? Math.max(-most, Math.min(most, (quarterOf(p.x, p.z, 236) - 0.5) * 2 * TURN[0] + (hashOf(p.x, p.z, 237) - 0.5) * 2 * TURN[1])) : 0;
    return { ...p, kind: pick.kind, stretch: pick.stretch, dig: pick.dig, yaw: Math.atan2(dx, dz) + turn };
  };
  const fitOf = (p: Plot, steep: boolean, ox = p.x, oz = p.z): Fit => {
    const b = boxOf(p);
    return { p, b, c: Math.cos(p.yaw), s: Math.sin(p.yaw), r: Math.hypot(b.hw, b.hd), steep, ox, oz };
  };
  const fits: Fit[] = [];
  let any = false;
  for (const [n, drawn] of o.plots.entries()) {
    if (n % 256 === 255) yield "slopes";
    const p = recast(drawn, o.local);
    const way = fallAt(p.x, p.z);
    let steep = false;
    if (way.slope > STEEP && p.kind.startsWith("house-")) {
      const b = boxOf(p);
      const turn = Math.atan2(way.dx, way.dz) - p.yaw;
      steep = way.slope * 2 * (Math.abs(Math.sin(turn)) * b.hw + Math.abs(Math.cos(turn)) * b.hd) > FALL * METER;
    }
    any ||= steep;
    fits.push(fitOf(steep ? fitted(p, way) : p, steep));
  }
  if (!any) return fits.map((f) => f.p);

  /** How far two houses must be moved apart, and which way (from a to b); null when clear. */
  const clash = (a: Fit, b: Fit): { by: number; x: number; z: number } | null => {
    const dx = b.b.x - a.b.x;
    const dz = b.b.z - a.b.z;
    const far = a.r + b.r + APART * METER;
    if (dx * dx + dz * dz > far * far) return null;
    let by = Infinity;
    let nx = 0;
    let nz = 0;
    for (let i = 0; i < 4; i++) {
      const t = i < 2 ? a : b;
      const [ax, az] = i % 2 ? [t.s, t.c] : [t.c, -t.s];
      const d = dx * ax + dz * az;
      const half = (q: Fit) => Math.abs(q.c * ax - q.s * az) * q.b.hw + Math.abs(q.s * ax + q.c * az) * q.b.hd;
      const over = half(a) + half(b) + APART * METER - Math.abs(d);
      if (over <= 1e-9) return null;
      if (over < by) {
        by = over;
        nx = d < 0 ? -ax : ax;
        nz = d < 0 ? -az : az;
      }
    }
    return { by, x: nx, z: nz };
  };
  const streetGrid = pointGrid(o.streets);
  /** How deep a street runs into a house, or into the ground `before` its door, and the way out of it. */
  const onStreet = (f: Fit, before = 0) => {
    let by = 0;
    let x = 0;
    let z = 0;
    streetGrid.near(f.b.x, f.b.z, f.r + 9 * METER + before, (st, i) => {
      const { points, width } = o.streets[st];
      const p = points[i];
      const q = points[i + 1] ?? p;
      for (const t of [0, 0.5]) {
        const dx = f.b.x - (p[0] + (q[0] - p[0]) * t);
        const dz = f.b.z - (p[1] + (q[1] - p[1]) * t);
        const lx = Math.max(0, Math.abs(dx * f.c - dz * f.s) - f.b.hw);
        // (`dx`, `dz` from the street to the house: before its door they point back.)
        const deep = dx * f.s + dz * f.c;
        const lz = Math.max(0, Math.abs(deep) - f.b.hd - (deep < 0 ? before : 0));
        const over = width / 2 - Math.hypot(lx, lz);
        if (over > by) {
          by = over;
          const len = Math.hypot(dx, dz) || 1e-9;
          x = dx / len;
          z = dz / len;
        }
      }
    });
    return { by, x, z };
  };
  const move = (f: Fit, dx: number, dz: number) => {
    let x = f.b.x + dx - f.ox;
    let z = f.b.z + dz - f.oz;
    const len = Math.hypot(x, z);
    if (len > MOVED * METER) {
      x *= (MOVED * METER) / len;
      z *= (MOVED * METER) / len;
    }
    f.b.x = f.ox + x;
    f.b.z = f.oz + z;
  };
  const grid = pointGrid([{ points: fits.map((f) => [f.ox, f.oz]), width: 0 }]);
  const near = fits.map((f, i) => {
    const list: number[] = [];
    if (f.steep) grid.near(f.ox, f.oz, 20 * METER, (_, j) => j !== i && list.push(j));
    return list;
  });
  for (let round = 0; round < ROUNDS; round++) {
    yield "slopes";
    let moved = false;
    for (const [i, f] of fits.entries()) {
      if (!f.steep) continue;
      if (i % 256 === 255) yield "slopes";
      for (const j of near[i]) {
        const g = fits[j];
        if (g.steep && j < i) continue;
        const hit = clash(f, g);
        if (!hit) continue;
        moved = true;
        const part = g.steep ? 0.5 : 1;
        move(f, -hit.x * hit.by * part, -hit.z * hit.by * part);
        if (g.steep) move(g, hit.x * hit.by * part, hit.z * hit.by * part);
      }
      const street = onStreet(f, DOORSTEP * METER);
      if (street.by > 0) {
        moved = true;
        move(f, street.x * street.by, street.z * street.by);
      }
    }
    if (!moved) break;
  }
  // Those still in the way are built smaller, or not at all: a hill town had
  // its open lots, and a house through another is worse than one fewer.
  const stood = fits.map((f) => !f.steep);
  const clear = (f: Fit, i: number) => !near[i].some((j) => stood[j] && clash(f, fits[j])) && onStreet(f).by <= 0 && !o.blocked(f.p.kind, f.b);
  const late: number[] = [];
  for (const [i, f] of fits.entries()) {
    if (i % 256 === 255) yield "slopes";
    if (f.steep && !(stood[i] = clear(f, i))) late.push(i);
  }
  for (const i of late) {
    const f = fits[i];
    const { hw, hd } = f.b;
    for (const [w, d] of [[0.9, 0.95], [0.8, 0.9], [0.75, 0.8]]) {
      f.b.hw = hw * w;
      f.b.hd = hd * d;
      f.r = Math.hypot(f.b.hw, f.b.hd);
      if (!clear(f, i)) continue;
      const [sx, sy, sz] = f.p.stretch!;
      f.p.stretch = [sx * w, sy * Math.max(w, 0.85), sz * d];
      stood[i] = true;
      break;
    }
  }
  // A second house built against some of them, side by side on the same level
  // of the hill («Casa»: houses so close that one could cross from roof to
  // roof). One by one on a slope they stood as separate boxes with bare
  // hillside between.
  const all = fits.filter((_, i) => stood[i]);
  const standing = pointGrid([{ points: all.map((f) => [f.b.x, f.b.z]), width: 0 }]);
  const added: [number, number][] = [];
  const later = [{ points: added, width: 0 }];
  const addedGrid = pointGrid(later);
  const first = all.length;
  const among = (f: Fit) => {
    let hit = false;
    standing.near(f.b.x, f.b.z, 20 * METER, (_, j) => (hit ||= !!clash(f, all[j])));
    if (!hit) addedGrid.near(f.b.x, f.b.z, 20 * METER, (_, j) => (hit ||= !!clash(f, all[first + j])));
    return hit;
  };
  /** The ground before a house's front, all along it. */
  const before = (f: Fit): Fit => {
    const b = { x: f.b.x + (f.b.hd + (DOORWAY * METER) / 2) * f.s, z: f.b.z + (f.b.hd + (DOORWAY * METER) / 2) * f.c, yaw: f.p.yaw, hw: f.b.hw, hd: (DOORWAY * METER) / 2 };
    return { ...f, b, r: Math.hypot(b.hw, b.hd) };
  };
  /** Whether a house would stand before another's door, or another before its own. */
  const atDoor = (g: Fit) => {
    let hit = false;
    const own = before(g);
    const look = (q: Fit) => (hit ||= !!clash(own, q) || !!clash(g, before(q)));
    standing.near(g.b.x, g.b.z, 22 * METER, (_, j) => look(all[j]));
    if (!hit) addedGrid.near(g.b.x, g.b.z, 22 * METER, (_, j) => look(all[first + j]));
    return hit;
  };
  for (let i = 0; i < first; i++) {
    if (i % 64 === 63) yield "slopes";
    const f = all[i];
    if (!f.steep || hashOf(f.ox, f.oz, 241) > PAIRED) continue;
    const kinds = o.kinds.includes(f.p.kind) ? o.kinds : (o.local ?? [f.p.kind]);
    const start = hashOf(f.ox, f.oz, 242) < 0.5 ? -1 : 1;
    for (const side of [start, -start]) {
      // Tried where a house as wide as this one would stand, then set wall to wall.
      const kind = kinds[Math.floor(hashOf(f.ox, f.oz, 244 + side) * kinds.length)];
      const wide = f.b.hw + (MODELS[kind].meters[0] * f.p.scale * METER) / 2;
      const x = f.b.x + side * wide * f.c;
      const z = f.b.z - side * wide * f.s;
      const way = fallAt(x, z);
      // (Not round a spur or a gully, where the two would turn from each other.)
      const yaw = Math.atan2(way.dx, way.dz);
      if (way.slope < STEEP || Math.cos(yaw - f.p.yaw) < 0.9) continue;
      const p = { ...fitted(recast({ kind, x, z, yaw, scale: f.p.scale }, o.local), way), yaw: f.p.yaw };
      const b = boxOf(p);
      // Fronts in one line.
      const across = side * (f.b.hw + b.hw + (APART + 0.02) * METER);
      const along = f.b.hd - b.hd;
      p.x = f.b.x + across * f.c + along * f.s;
      p.z = f.b.z - across * f.s + along * f.c;
      const g = fitOf(p, true);
      if (among(g) || onStreet(g, DOORSTEP * METER).by > 0 || o.blocked(p.kind, g.b) || atDoor(g)) continue;
      all.push(g);
      added.push([g.b.x, g.b.z]);
      addedGrid.add(0, added.length - 1);
      break;
    }
  }
  return all.map((f) => ({ ...f.p, x: f.b.x, z: f.b.z }));
}
