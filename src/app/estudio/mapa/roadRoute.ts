// The highways led round the towns (roads.ts paints them). Their lines come
// from maps that name towns as points, so they run straight through the
// walls and houses built there. A road that passes a walled town goes round
// it outside the wall, the shorter way; one that ends in it goes round to
// the nearest gate and in. Round an open town it only stops at its edge: the
// town's own streets go on from there.
type XZ = [number, number];
export type RoadTown = {
  id: string;
  poly: XZ[];
  /** The outline's box: least x, least z, most x, most z. */
  box: [number, number, number, number];
  walled: boolean;
  gates: XZ[];
};

const METER = 0.0001;
/** How far outside the wall a road goes round: where the ways out of the gates turn (streets.ts exitRoad), clear of the towers. */
const CLEAR = 35 * METER;

export const insidePoly = (x: number, z: number, poly: XZ[]) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i];
    const [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
};

const distToOutline = (x: number, z: number, poly: XZ[]) => {
  let best = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const [ax, az] = poly[i];
    const [bx, bz] = poly[(i + 1) % poly.length];
    const l2 = (bx - ax) ** 2 + (bz - az) ** 2 || 1e-18;
    const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / l2));
    best = Math.min(best, Math.hypot(ax + (bx - ax) * t - x, az + (bz - az) * t - z));
  }
  return best;
};

/**
 * The way round a town: its convex hull, `CLEAR` outside (rounded at the
 * corners). The hull, not the outline: a path beside a dented wall cuts
 * across the dent, and its offset can't cross itself.
 */
const rings = new WeakMap<XZ[], XZ[]>();
export function ringOf(poly: XZ[]): XZ[] {
  const known = rings.get(poly);
  if (known) return known;
  const pts: XZ[] = [];
  for (const [x, z] of poly)
    for (let k = 0; k < 12; k++) pts.push([x + Math.cos((k * Math.PI) / 6) * CLEAR, z + Math.sin((k * Math.PI) / 6) * CLEAR]);
  const ring = hullOf(pts);
  rings.set(poly, ring);
  return ring;
}

/** The convex outline round some points (which it puts in order). */
export function hullOf(pts: XZ[]): XZ[] {
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list: XZ[]) => {
    const h: XZ[] = [];
    for (const p of list) {
      while (h.length > 1 && (h[h.length - 1][0] - h[h.length - 2][0]) * (p[1] - h[h.length - 2][1]) - (h[h.length - 1][1] - h[h.length - 2][1]) * (p[0] - h[h.length - 2][0]) <= 0) h.pop();
      h.push(p);
    }
    h.pop();
    return h;
  };
  return [...half(pts), ...half([...pts].reverse())];
}

/** Where on a ring a point lies nearest: how far along it, in corners. */
const onRing = (p: XZ, ring: XZ[]) => {
  let best = 0;
  let bd = Infinity;
  let at: XZ = ring[0];
  for (let i = 0; i < ring.length; i++) {
    const [ax, az] = ring[i];
    const [bx, bz] = ring[(i + 1) % ring.length];
    const l2 = (bx - ax) ** 2 + (bz - az) ** 2 || 1e-18;
    const t = Math.max(0, Math.min(1, ((p[0] - ax) * (bx - ax) + (p[1] - az) * (bz - az)) / l2));
    const q: XZ = [ax + (bx - ax) * t, az + (bz - az) * t];
    const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (d < bd) {
      bd = d;
      best = i + t;
      at = q;
    }
  }
  return { s: best, at };
};
const lengthOf = (line: XZ[]) => line.reduce((m, p, i) => (i ? m + Math.hypot(p[0] - line[i - 1][0], p[1] - line[i - 1][1]) : 0), 0);
/** Along the ring from one point to another, the shorter way. */
const along = (from: XZ, to: XZ, ring: XZ[]): XZ[] => {
  const a = onRing(from, ring);
  const b = onRing(to, ring);
  const n = ring.length;
  const walk = (s0: number, s1: number) => {
    const out: XZ[] = [];
    const end = s1 < s0 ? s1 + n : s1;
    for (let i = Math.floor(s0) + 1; i <= end; i++) out.push(ring[i % n]);
    return out;
  };
  const one: XZ[] = [a.at, ...walk(a.s, b.s), b.at];
  const other: XZ[] = [a.at, ...walk(b.s, a.s).reverse(), b.at];
  return lengthOf(one) <= lengthOf(other) ? one : other;
};
/** A way with its sharp turns eased: carts swing round into a gate, no corner is square. */
const EASE = 16 * METER;
export function eased(line: XZ[]): XZ[] {
  if (line.length < 3) return line;
  const out: XZ[] = [line[0]];
  for (let i = 1; i + 1 < line.length; i++) {
    const [a, b, c] = [line[i - 1], line[i], line[i + 1]];
    const l1 = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const l2 = Math.hypot(c[0] - b[0], c[1] - b[1]);
    const cos = l1 && l2 ? ((b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1])) / (l1 * l2) : 1;
    // Under ~25° it is smooth enough.
    if (cos > 0.9) {
      out.push(b);
      continue;
    }
    const r1 = Math.min(EASE, l1 / 2) / l1;
    const r2 = Math.min(EASE, l2 / 2) / l2;
    const p: XZ = [b[0] + (a[0] - b[0]) * r1, b[1] + (a[1] - b[1]) * r1];
    const q: XZ = [b[0] + (c[0] - b[0]) * r2, b[1] + (c[1] - b[1]) * r2];
    for (let k = 0; k <= 5; k++) {
      const t = k / 5;
      const [u, v, w] = [(1 - t) ** 2, 2 * t * (1 - t), t * t];
      out.push([u * p[0] + v * b[0] + w * q[0], u * p[1] + v * b[1] + w * q[1]]);
    }
  }
  out.push(line[line.length - 1]);
  return out;
}
/** From a point on the ring round to the town's nearest gate, and in. */
const toGate = (from: XZ, town: RoadTown, ring: XZ[]): XZ[] => {
  let best: XZ[] = [];
  let bd = Infinity;
  for (const g of town.gates) {
    const way = [...along(from, g, ring), g];
    const d = lengthOf(way);
    if (d < bd) {
      bd = d;
      best = way;
    }
  }
  return best;
};

/** How far along a→b (0–1) it crosses an outline. */
const crossings = (a: XZ, b: XZ, outline: XZ[]) => {
  const out: number[] = [];
  for (let i = 0; i < outline.length; i++) {
    const c = outline[i];
    const d = outline[(i + 1) % outline.length];
    const den = (b[0] - a[0]) * (d[1] - c[1]) - (b[1] - a[1]) * (d[0] - c[0]);
    if (Math.abs(den) < 1e-18) continue;
    const t = ((c[0] - a[0]) * (d[1] - c[1]) - (c[1] - a[1]) * (d[0] - c[0])) / den;
    const u = ((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / den;
    if (t >= 0 && t <= 1 && u >= 0 && u < 1) out.push(t);
  }
  return out;
};

/** A road's line led round the towns: the stretches to paint. */
export function routeRoad(line: XZ[], towns: RoadTown[]): XZ[][] {
  const runs: XZ[][] = [];
  if (line.length < 2) return runs;
  const edge = (t: RoadTown) => (t.walled ? ringOf(t.poly) : t.poly);
  // A highway can span hundreds of kilometres. Reject whole towns
  // outside its bounds before looking at individual segments.
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const [x, z] of line) {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minZ = Math.min(minZ, z);
    maxZ = Math.max(maxZ, z);
  }
  const overlaps = (t: RoadTown, x0: number, z0: number, x1: number, z1: number) => {
    const m = 2 * CLEAR;
    return x0 < t.box[2] + m && x1 > t.box[0] - m && z0 < t.box[3] + m && z1 > t.box[1] - m;
  };
  const touches = (t: RoadTown, p: XZ, q: XZ) => overlaps(t, Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[0], q[0]), Math.max(p[1], q[1]));
  const touching = towns.filter((t) => {
    if (!overlaps(t, minX, minZ, maxX, maxZ)) return false;
    for (let i = 1; i < line.length; i++) if (touches(t, line[i - 1], line[i])) return true;
    return false;
  });
  if (!touching.length) return [line];
  let run: XZ[] = [];
  const end = () => {
    if (run.length > 1) runs.push(eased(run));
    run = [];
  };
  const startIn = touching.find((t) => insidePoly(...line[0], edge(t))) ?? null;
  let town: RoadTown | null = startIn;
  // Where it came to the town it is in; null for a road that began there.
  let entry: XZ | null = null;
  if (!town) run.push(line[0]);
  const marks: { s: number; t: RoadTown }[] = [];
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i];
    const b = line[i + 1];
    marks.length = 0;
    for (const t of touching) if (touches(t, a, b)) {
      for (const s of crossings(a, b, edge(t))) marks.push({ s, t });
    }
    if (marks.length > 1) marks.sort((p, q) => p.s - q.s);
    for (const { s, t } of marks) {
      const p: XZ = [a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s];
      if (!town) {
        run.push(p);
        town = t;
        entry = p;
        if (!t.walled) end();
      } else if (town === t) {
        if (t.walled) {
          const ring = ringOf(t.poly);
          if (entry) run.push(...along(entry, p, ring));
          else run = [...toGate(p, t, ring).reverse()];
        }
        run.push(p);
        town = null;
        entry = null;
      }
    }
    if (!town) run.push(b);
  }
  if (town?.walled && entry) run.push(...toGate(entry, town, ringOf(town.poly)));
  end();
  return runs;
}

/**
 * A gate's way out (streets.ts exitRoad) as painted: one that joins a highway
 * hard by the wall goes along the way round instead, where that highway now
 * runs.
 */
export function exitWay(points: XZ[], t: RoadTown): XZ[] {
  if (!t.walled || points.length < 2) return points;
  const ring = ringOf(t.poly);
  if (!insidePoly(...points[points.length - 1], ring)) return points;
  const [gate] = points;
  return eased([gate, ...along(gate, points[points.length - 1], ring)]);
}

/** For the check: whether a point lies within a town's walls by more than a wall's thickness. */
export const wellInside = (x: number, z: number, t: RoadTown) => insidePoly(x, z, t.poly) && distToOutline(x, z, t.poly) > 12 * METER;
