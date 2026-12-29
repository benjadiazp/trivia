// A town's streets as one network (towns.ts lays them): from each gate a
// main street runs into the town to its market or middle, finding its way
// round the great buildings; lanes and cross streets meet the streets they
// reach at a junction; a stretch of lane cut off by a building is joined to
// the rest by a short alley, or dropped. Outside each gate the street goes
// on as a road to the nearest highway of the time (roads.ts), so the way
// out of the town through each gate shows.
//
// The crowd (crowd.ts) walks this network: it links points of different
// streets within 3.5 m, so a junction here is a shared point.
import { METER } from "./units";

/** `loose`: an end that leads to no other street (1 its first point, 2 its last; townStreets.ts). */
export type Street = { points: [number, number][]; width: number; loose?: number };
type XZ = [number, number];

const JOIN = 3.5 * METER; // the crowd's own rule for a crossing

/** A grid of cells over a box: where a street may run, and the way to one spot from anywhere. */
type FieldOptions = { minX: number; maxX: number; minZ: number; maxZ: number; cell: number; free: (x: number, z: number) => boolean; to: XZ; cost?: (x: number, z: number) => number };
export function pathField(o: FieldOptions) {
  const steps = pathFieldSteps(o);
  for (;;) {
    const r = steps.next();
    if (r.done) return r.value;
  }
}
/** As pathField, in steps of a few milliseconds (a town is built on the frame budget, frameWork.ts). */
export function* pathFieldSteps(o: FieldOptions) {
  const { minX, minZ, cell } = o;
  const nx = Math.max(2, Math.ceil((o.maxX - minX) / cell) + 1);
  const nz = Math.max(2, Math.ceil((o.maxZ - minZ) / cell) + 1);
  const free = new Uint8Array(nx * nz);
  // How dear each cell is to cross (an inner wall: only where it must).
  const dear = new Float32Array(nx * nz).fill(1);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const x = minX + i * cell;
      const z = minZ + j * cell;
      free[j * nx + i] = o.free(x, z) ? 1 : 0;
      if (o.cost && free[j * nx + i]) dear[j * nx + i] = o.cost(x, z);
    }
    if (j % 8 === 7) yield "field";
  }
  const cellOf = (x: number, z: number) => {
    const i = Math.min(nx - 1, Math.max(0, Math.round((x - minX) / cell)));
    const j = Math.min(nz - 1, Math.max(0, Math.round((z - minZ) / cell)));
    return j * nx + i;
  };
  const centre = (c: number): XZ => [minX + (c % nx) * cell, minZ + Math.floor(c / nx) * cell];
  /** The free cell nearest a point (rings outward), or -1. */
  const nearestFree = (x: number, z: number, reach = 12) => {
    const c = cellOf(x, z);
    if (free[c]) return c;
    const ci = c % nx;
    const cj = Math.floor(c / nx);
    let best = -1;
    let bd = Infinity;
    for (let r = 1; r <= reach && best < 0; r++)
      for (let j = cj - r; j <= cj + r; j++)
        for (let i = ci - r; i <= ci + r; i++) {
          if (i < 0 || j < 0 || i >= nx || j >= nz || (Math.abs(i - ci) !== r && Math.abs(j - cj) !== r)) continue;
          const k = j * nx + i;
          if (!free[k]) continue;
          const [px, pz] = centre(k);
          const d = Math.hypot(px - x, pz - z);
          if (d < bd) {
            bd = d;
            best = k;
          }
        }
    return best;
  };
  // Dijkstra from the target over the free cells (8 neighbours): `prev`
  // leads from any cell to it.
  const dist = new Float32Array(nx * nz).fill(Infinity);
  const prev = new Int32Array(nx * nz).fill(-1);
  const goal = nearestFree(o.to[0], o.to[1], 30);
  if (goal >= 0) {
    const heap: number[] = [];
    const push = (c: number) => {
      heap.push(c);
      let i = heap.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (dist[heap[p]] <= dist[heap[i]]) break;
        [heap[p], heap[i]] = [heap[i], heap[p]];
        i = p;
      }
    };
    const pop = () => {
      const top = heap[0];
      const last = heap.pop()!;
      if (heap.length) {
        heap[0] = last;
        let i = 0;
        for (;;) {
          const l = 2 * i + 1;
          const r = l + 1;
          let m = i;
          if (l < heap.length && dist[heap[l]] < dist[heap[m]]) m = l;
          if (r < heap.length && dist[heap[r]] < dist[heap[m]]) m = r;
          if (m === i) break;
          [heap[m], heap[i]] = [heap[i], heap[m]];
          i = m;
        }
      }
      return top;
    };
    dist[goal] = 0;
    push(goal);
    const done = new Uint8Array(nx * nz);
    let popped = 0;
    while (heap.length) {
      if (++popped % 4000 === 0) yield "paths";
      const c = pop();
      if (done[c]) continue;
      done[c] = 1;
      const ci = c % nx;
      const cj = Math.floor(c / nx);
      for (let dj = -1; dj <= 1; dj++)
        for (let di = -1; di <= 1; di++) {
          if (!di && !dj) continue;
          const i = ci + di;
          const j = cj + dj;
          if (i < 0 || j < 0 || i >= nx || j >= nz) continue;
          const k = j * nx + i;
          if (!free[k] || done[k]) continue;
          // No cutting a corner between two blocked cells.
          if (di && dj && (!free[cj * nx + i] || !free[j * nx + ci])) continue;
          const nd = dist[c] + (di && dj ? Math.SQRT2 : 1) * dear[k];
          if (nd < dist[k]) {
            dist[k] = nd;
            prev[k] = c;
            push(k);
          }
        }
    }
  }
  /** Is the straight line between two points over free cells? */
  const clear = (a: XZ, b: XZ) => {
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (cell * 0.5)));
    // Not across a dear cell either: the way kept where it crossed.
    for (let k = 0; k <= n; k++) {
      const c = cellOf(a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n);
      if (!free[c] || (dear[c] > 1 && k > 0 && k < n)) return false;
    }
    return true;
  };
  return {
    cellOf,
    centre,
    nearestFree,
    reachable: (c: number) => c >= 0 && dist[c] < Infinity,
    /** Cells from a cell to the target (or until `stop` says so), as points; straightened where the way is clear. */
    route(from: number, stop?: (c: number) => boolean): XZ[] {
      if (from < 0 || dist[from] === Infinity) return [];
      const cells: number[] = [from];
      let c = from;
      while (prev[c] >= 0 && !(stop && cells.length > 1 && stop(c))) {
        c = prev[c];
        cells.push(c);
      }
      const pts = cells.map(centre);
      // String pulling: from each kept point, on to the farthest one in sight.
      const out: XZ[] = [pts[0]];
      let i = 0;
      while (i < pts.length - 1) {
        let j = pts.length - 1;
        while (j > i + 1 && !clear(pts[i], pts[j])) j--;
        out.push(pts[j]);
        i = j;
      }
      return out;
    },
  };
}

/** A line through points, cut into steps of about `step`. */
export function resample(points: XZ[], step = 4 * METER): XZ[] {
  const out: XZ[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const [ax, az] = points[i];
    const [bx, bz] = points[i + 1];
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / step));
    for (let k = 0; k < n; k++) out.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n]);
  }
  if (points.length) out.push(points[points.length - 1]);
  return out;
}

/** Street points in cells, to find the ones near a spot quickly. */
export function pointGrid(streets: Street[], cell = 6 * METER) {
  // A town spans a few hundred cells at most. Count from its first point
  // to keep the keys small integers even far from the map's origin.
  // Consecutive street, index pairs in insertion order, without a new
  // array per point in every grid built while laying a town.
  const cells = new Map<number, number[]>();
  let origin = 0;
  const keyOf = (cx: number, cz: number) => cx * 65536 + cz - origin;
  const add = (s: number, i: number) => {
    const [x, z] = streets[s].points[i];
    const cx = Math.floor(x / cell);
    const cz = Math.floor(z / cell);
    if (!cells.size) origin = cx * 65536 + cz;
    const k = keyOf(cx, cz);
    const list = cells.get(k);
    if (list) list.push(s, i);
    else cells.set(k, [s, i]);
  };
  streets.forEach((st, s) => st.points.forEach((_, i) => add(s, i)));
  return {
    add,
    /** Each street point within r of x, z: calls fn(street, index, distance). */
    near(x: number, z: number, r: number, fn: (s: number, i: number, d: number) => void) {
      // (Only the cells the circle reaches, and the far points left out before
      // the square root: the towns' building asks this by the hundred thousand.)
      const a1 = Math.floor((x + r) / cell);
      const b0 = Math.floor((z - r) / cell);
      const b1 = Math.floor((z + r) / cell);
      const most = r * r * 1.0001;
      for (let a = Math.floor((x - r) / cell); a <= a1; a++)
        for (let b = b0; b <= b1; b++) {
          const list = cells.get(keyOf(a, b));
          if (!list) continue;
          for (let k = 0; k < list.length; k += 2) {
            const s = list[k];
            const i = list[k + 1];
            const [px, pz] = streets[s].points[i];
            if ((px - x) * (px - x) + (pz - z) * (pz - z) > most) continue;
            const d = Math.hypot(px - x, pz - z);
            if (d <= r) fn(s, i, d);
          }
        }
    },
    /** The street point nearest to x, z, closer than r, or null: the cells farther than the best so far are not read. */
    nearest(x: number, z: number, r: number): XZ | null {
      const span = Math.ceil(r / cell);
      const cx = Math.floor(x / cell);
      const cz = Math.floor(z / cell);
      let best: XZ | null = null;
      let bd = r * r;
      for (let ring = 0; ring <= span; ring++) {
        // The nearest any cell of this ring can be.
        const least = ring ? Math.min(x - (cx - ring + 1) * cell, (cx + ring) * cell - x, z - (cz - ring + 1) * cell, (cz + ring) * cell - z) : 0;
        if (least > 0 && least * least >= bd) break;
        for (let a = -ring; a <= ring; a++)
          for (let b = -ring; b <= ring; b += Math.abs(a) === ring ? 1 : 2 * ring) {
            const list = cells.get(keyOf(cx + a, cz + b));
            if (!list) continue;
            for (let k = 0; k < list.length; k += 2) {
              const p = streets[list[k]].points[list[k + 1]];
              const d = (p[0] - x) * (p[0] - x) + (p[1] - z) * (p[1] - z);
              if (d < bd) {
                bd = d;
                best = p;
              }
            }
          }
      }
      return best;
    },
    /** Whether any point is within r of x, z (no callback: asked every frame). */
    any(x: number, z: number, r: number) {
      const span = Math.ceil(r / cell);
      const cx = Math.floor(x / cell);
      const cz = Math.floor(z / cell);
      // An alley looks for any street up to 56 m away. Start at its own
      // cell: most probes have a street much nearer than the outer ring.
      const most = r * r * 1.0001;
      for (let ring = 0; ring <= span; ring++)
        for (let a = -ring; a <= ring; a++)
          for (let b = -ring; b <= ring; b += Math.abs(a) === ring ? 1 : 2 * ring) {
            const list = cells.get(keyOf(cx + a, cz + b));
            if (!list) continue;
            for (let k = 0; k < list.length; k += 2) {
              const p = streets[list[k]].points[list[k + 1]];
              const dx = p[0] - x;
              const dz = p[1] - z;
              if (dx * dx + dz * dz <= most && Math.hypot(dx, dz) <= r) return true;
            }
          }
      return false;
    },
  };
}

/** Parts of the network that touch, by the crowd's rule: a number per street point. */
export function components(streets: Street[]) {
  const offset: number[] = [];
  let n = 0;
  for (const st of streets) {
    offset.push(n);
    n += st.points.length;
  }
  const parent = new Int32Array(n).map((_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  const union = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[ra] = rb;
  };
  streets.forEach((st, s) => st.points.forEach((_, i) => i > 0 && union(offset[s] + i, offset[s] + i - 1)));
  const grid = pointGrid(streets);
  streets.forEach((st, s) => st.points.forEach(([x, z], i) => grid.near(x, z, JOIN, (s2, i2) => union(offset[s] + i, offset[s2] + i2))));
  return { of: (s: number, i: number) => find(offset[s] + i), count: () => new Set(Array.from({ length: n }, (_, i) => find(i))).size, total: n };
}

/** How well a network holds together: its parts, the share of the largest, and the gates that reach the market. */
export function networkStats(streets: Street[], gates: XZ[], market: XZ) {
  if (!streets.length) return { points: 0, parts: 0, largest: 0, gatesToMarket: 0, gates: gates.length };
  const comp = components(streets);
  const sizes = new Map<number, number>();
  streets.forEach((st, s) => st.points.forEach((_, i) => sizes.set(comp.of(s, i), (sizes.get(comp.of(s, i)) ?? 0) + 1)));
  const nearest = ([x, z]: XZ) => {
    let best: [number, number] = [0, 0];
    let bd = Infinity;
    streets.forEach((st, s) =>
      st.points.forEach(([px, pz], i) => {
        const d = Math.hypot(px - x, pz - z);
        if (d < bd) {
          bd = d;
          best = [s, i];
        }
      })
    );
    return { c: comp.of(...best), d: bd };
  };
  const m = nearest(market);
  return {
    points: comp.total,
    parts: sizes.size,
    largest: Math.max(...sizes.values()) / comp.total,
    // A gate counts if a street starts within 15 m of it and its part reaches the market's.
    gatesToMarket: gates.filter((g) => {
      const n = nearest(g);
      return n.d < 15 * METER && n.c === m.c;
    }).length,
    gates: gates.length,
  };
}

/**
 * Joins the network: a street ending near another gets the junction point
 * (a T where a lane meets a street); a part cut off from the main one gets
 * an alley along the way to the market (`link`), when short, or is dropped.
 * `main`: the streets that start at the gates.
 */
export function joinNetwork(streets: Street[], main: Set<number>, link: (from: XZ, to: (x: number, z: number) => boolean) => XZ[] | null): Street[] {
  // Ends to the nearest point of another street within 8 m.
  const grid = pointGrid(streets);
  streets.forEach((st, s) => {
    for (const end of [0, st.points.length - 1]) {
      const [x, z] = st.points[end];
      let best: XZ | null = null;
      let bd = 8 * METER;
      grid.near(x, z, bd, (s2, i2, d) => {
        if (s2 === s || d >= bd || d < 0.2 * METER) return;
        bd = d;
        best = streets[s2].points[i2];
      });
      if (!best) continue;
      if (end === 0) st.points.unshift(best);
      else st.points.push(best);
    }
  });
  // Parts not joined to the gates' streets.
  const comp = components(streets);
  const roots = new Set([...main].map((s) => comp.of(s, 0)));
  const out = [...streets];
  const dropped = new Set<number>();
  const groups = new Map<number, number[]>();
  streets.forEach((_, s) => {
    const r = comp.of(s, 0);
    if (roots.has(r)) return;
    const g = groups.get(r);
    if (g) g.push(s);
    else groups.set(r, [s]);
  });
  // The main network's points, to know when an alley has reached it.
  const mainStreets = streets.filter((_, s) => roots.has(comp.of(s, 0)));
  const mainGrid = pointGrid(mainStreets);
  const onMain = (x: number, z: number) => {
    let hit = false;
    mainGrid.near(x, z, 5 * METER, () => (hit = true));
    return hit;
  };
  for (const list of groups.values()) {
    // Try from a few of its points; the shortest alley wins.
    let best: XZ[] | null = null;
    for (const s of list)
      for (const i of [0, Math.floor(streets[s].points.length / 2), streets[s].points.length - 1]) {
        const path = link(streets[s].points[i], onMain);
        if (path && (!best || path.length < best.length)) best = path;
      }
    if (best && best.length >= 2) {
      // Its last step onto the nearest point of the network, so the two share it.
      const [ex, ez] = best[best.length - 1];
      let snap: XZ | null = null;
      let sd = 6 * METER;
      mainGrid.near(ex, ez, sd, (s2, i2, d) => {
        if (d < sd) {
          sd = d;
          snap = mainStreets[s2].points[i2];
        }
      });
      if (snap) best.push(snap);
      out.push({ points: resample(best), width: 3 * METER });
    }
    else for (const s of list) dropped.add(s);
  }
  return out.filter((_, s) => !dropped.has(s));
}

/**
 * The road out of a gate: on from the gate along its way out, then to the
 * nearest point of a highway of the time that lies outside the town and
 * can be reached without crossing it or water; with none near, a short
 * track out.
 */
export function exitRoad(gate: XZ, out: XZ, highways: XZ[][], blocked: (x: number, z: number) => boolean, reach = 3000 * METER): XZ[] {
  const start: XZ = [gate[0] + out[0] * 35 * METER, gate[1] + out[1] * 35 * METER];
  const passable = (a: XZ, b: XZ) => {
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (10 * METER)));
    for (let k = 1; k <= n; k++) if (blocked(a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n)) return false;
    return true;
  };
  let best: XZ | null = null;
  let bd = reach;
  for (const line of highways)
    for (let i = 0; i < line.length - 1; i++) {
      const [ax, az] = line[i];
      const [bx, bz] = line[i + 1];
      // Every candidate lies on this segment. The direction penalty
      // can only increase its distance, so far segments cannot win.
      if ((ax < start[0] - bd && bx < start[0] - bd) || (ax > start[0] + bd && bx > start[0] + bd) ||
          (az < start[1] - bd && bz < start[1] - bd) || (az > start[1] + bd && bz > start[1] + bd)) continue;
      const dx = bx - ax;
      const dz = bz - az;
      const len2 = dx * dx + dz * dz || 1;
      // Its nearest point, and a few along it, for one that can be reached.
      const t0 = Math.max(0, Math.min(1, ((start[0] - ax) * dx + (start[1] - az) * dz) / len2));
      for (const t of [t0, t0 - 0.1, t0 + 0.1, t0 - 0.25, t0 + 0.25]) {
        if (t < 0 || t > 1) continue;
        const p: XZ = [ax + dx * t, az + dz * t];
        const d = Math.hypot(p[0] - start[0], p[1] - start[1]);
        // A little further but straight on from the gate is better than near but behind it.
        const ahead = ((p[0] - start[0]) * out[0] + (p[1] - start[1]) * out[1]) / (d || 1);
        const score = d * (1.3 - 0.3 * ahead);
        if (score >= bd || blocked(p[0], p[1]) || !passable(start, p)) continue;
        bd = score;
        best = p;
      }
    }
  const pts: XZ[] = [gate, start];
  if (best) pts.push(best);
  else pts.push([gate[0] + out[0] * 140 * METER, gate[1] + out[1] * 140 * METER]);
  return resample(pts);
}
