// Towns without a researched plan (towns.ts builds them): their size, walls
// and gates by age (townSpec.mjs), their outline fitted to the ground
// (scripts/build-towns.mjs, "sites" in towns.json), and the way such a town
// grew: a few main ways from the gates to the square, lanes branching off
// them irregularly and bending with the hill, houses packed along them.
//
// Perspicacia «Ciudad» and «Calle» (~/trivia-research-cache/research/
// jerusalem-early.md): towns on high places, except by rivers and coasts;
// villages without walls; inside the gate an open square for the market and
// the elders; streets mostly narrow and winding; fields and pastures outside.
// «Casa»: houses close together (one could cross from roof to roof), each
// with its courtyard and oven.
import { PHILISTIA } from "./cityProfiles";
import townData from "@/data/towns.json";
import { METER } from "./units";
import { phaseOf, restyled, townSpec } from "./townSpec.mjs";
import { pointGrid, resample, type Street } from "./streets";
import { gapBetween, type Box } from "./townStanding";
import type { Style } from "./cities";
import { riversideOf } from "./riversides";

type LatLon = [number, number];
type XZ = [number, number];
export type Site = { phase: string; ha: number; lat: number; lon: number; r: number[]; down: number; high: number; flat: boolean };
const SITES = (townData as unknown as { sites?: Record<string, Record<string, Site>> }).sites ?? {};

/** What the plan needs of the map. */
export type PlanContext = {
  project: (lat: number, lon: number) => XZ;
  unproject: (x: number, z: number) => LatLon;
  waterAt: (x: number, z: number) => boolean;
  roads: () => { key: string; list: XZ[][] };
};
export type PlanPlace = { id: string; lat: number; lon: number; israel: boolean; open?: "village" | "camp" };

/** The age, walls, size and style of a place's generated town in a year: what makes it look different between two years. */
export function planKey(p: PlanPlace, year: number) {
  const s = townSpec(p, year);
  // The era's id made of this seeds the layout: a town in its first style keeps the key it had.
  return `${s.phase}-${s.walled ? "w" : "o"}-${s.ha}${restyled(p.id, year) ? `-${s.style}` : ""}`;
}

/**
 * The plan of a generated town in a year: its wall line (or, for a village,
 * its edge), gates toward the roads and the water, the spring or well, the
 * threshing floor on the highest open ground, and how its streets run.
 */
// Towns that really stood on both banks of their river (Babilonia on the
// Éufrates, Perspicacia «Babilonia»): the river keeps running through them.
const ASTRIDE = new Set(["babilonia"]);

export function generatedPlan(p: PlanPlace, year: number, map: PlanContext) {
  // A river drawn beside it (riversides.ts), which the map's ground does not know: its wall stops at the bank.
  const beside = riversideOf(p.id, map.project);
  const ctx: PlanContext = beside ? { ...map, waterAt: (x, z) => map.waterAt(x, z) || beside.within(x, z, 8) } : map;
  const spec = townSpec(p, year);
  const site = SITES[p.id]?.[spec.phase] ?? SITES[p.id]?.[phaseOf(year)];
  const R0 = Math.sqrt((spec.ha * 1e4) / Math.PI);
  let lat0 = site?.lat ?? p.lat;
  let lon0 = site?.lon ?? p.lon;
  const kx = 111320 * Math.cos((lat0 * Math.PI) / 180);
  // A town stands beside a river, never astride it: when water runs within
  // half the town's radius of its middle, the middle moves to the nearest
  // spot with dry ground all round it.
  const wetNear = (la: number, lo: number, r: number) => {
    for (let k = 0; k <= 16; k++) {
      const a = (k / 16) * 2 * Math.PI;
      const rr = k === 16 ? 0 : r;
      if (ctx.waterAt(...ctx.project(la + (Math.sin(a) * rr) / 110940, lo + (Math.cos(a) * rr) / kx))) return true;
    }
    return false;
  };
  if (!ASTRIDE.has(p.id) && wetNear(lat0, lon0, R0 * 0.5)) {
    search: for (let d = R0 * 0.25; d <= R0 * 3; d += R0 * 0.25)
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * 2 * Math.PI;
        const la = lat0 + (Math.sin(a) * d) / 110940;
        const lo = lon0 + (Math.cos(a) * d) / kx;
        if (!wetNear(la, lo, R0 * 0.5)) {
          lat0 = la;
          lon0 = lo;
          break search;
        }
      }
  }
  const n = site?.r.length ?? 24;
  // From east, counter-clockwise toward north (as the build script measures).
  const ll = (a: number, r: number): LatLon => [lat0 + (Math.sin(a) * r) / 110940, lon0 + (Math.cos(a) * r) / kx];
  const xz = (a: number, r: number) => ctx.project(...ll(a, r));
  // The edge, drawn back from the water (a river or a shore cuts the town).
  const radii = Array.from({ length: n }, (_, k) => site?.r[k] ?? R0);
  // Each edge stops before the first water met going out from the middle,
  // so a river that crosses the town (not only one at its edge) cuts it.
  for (let k = 0; k < n && !ASTRIDE.has(p.id); k++) {
    const a = (k / n) * 2 * Math.PI;
    for (let r = 8; r <= radii[k] + 6; r += 8)
      if (ctx.waterAt(...xz(a, r))) {
        radii[k] = Math.max(R0 * 0.3, r - 14);
        break;
      }
  }
  const radiusAt = (a: number) => {
    const f = (((a / (2 * Math.PI)) * n) % n + n) % n;
    const i = Math.floor(f);
    const t = f - i;
    return radii[i] * (1 - t) + radii[(i + 1) % n] * t;
  };
  const walls = radii.map((r, k) => ll((k / n) * 2 * Math.PI, r));
  const [cx, cz] = ctx.project(lat0, lon0);
  const angleTo = (x: number, z: number) => {
    // World z grows to the south: the angle from east toward north.
    const [la, lo] = ctx.unproject(x, z);
    return Math.atan2((la - lat0) * 110940, (lo - lon0) * kx);
  };
  // Where the water is: the nearest river, lake or sea within 1.5 km, else
  // the valley below the town (its spring or well).
  let water: number | null = null;
  for (let r = R0; r < 1500 && water == null; r += 60)
    for (let k = 0; k < 16 && water == null; k++) {
      const a = (k / 16) * 2 * Math.PI;
      if (ctx.waterAt(...xz(a, r))) water = a;
    }
  const spring = water ?? ((site?.down ?? 0) / n) * 2 * Math.PI;
  // The roads: the nearest point of each highway within 5 km, nearest first.
  const roadDirs: { a: number; d: number }[] = [];
  for (const line of ctx.roads().list) {
    let best = 5000 * METER;
    let at: XZ | null = null;
    for (const q of line) {
      if (Math.abs(q[0] - cx) >= best || Math.abs(q[1] - cz) >= best) continue;
      const d = Math.hypot(q[0] - cx, q[1] - cz);
      if (d < best) [best, at] = [d, q];
    }
    if (at) roadDirs.push({ a: angleTo(...at), d: best });
  }
  roadDirs.sort((a, b) => a.d - b.d);
  const apart = (a: number, list: number[], min: number) => list.every((b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) > min);
  // The main gate toward the nearest road; a second toward the water; the
  // rest toward the other roads, or spread round.
  const want = Math.max(spec.gates, p.open ? 2 : 1);
  const dirs: number[] = [];
  if (roadDirs.length) dirs.push(roadDirs[0].a);
  if (dirs.length < want && apart(spring, dirs, Math.PI / 3)) dirs.push(spring);
  for (const r of roadDirs) if (dirs.length < want && apart(r.a, dirs, Math.PI / 3)) dirs.push(r.a);
  for (const turn of [1, 0.5, 1.5, 0.75, 1.25, 0.25, 1.75]) {
    const a = (dirs[0] ?? spring) + turn * Math.PI;
    if (dirs.length < want && apart(a, dirs, Math.PI / 3)) dirs.push(a);
  }
  if (!dirs.length) dirs.push(spring);
  const gates = dirs.map((a) => {
    const [lat, lon] = ll(a, radiusAt(a));
    return { name: "Puerta", lat, lon };
  });
  // The spring or well outside the gate nearest it; on a shore, at the water's edge.
  const wellAngle = dirs.reduce((b, a) => (Math.abs(Math.atan2(Math.sin(a - spring), Math.cos(a - spring))) < Math.abs(Math.atan2(Math.sin(b - spring), Math.cos(b - spring))) ? a : b), dirs[0] ?? spring);
  const well = ll(wellAngle, radiusAt(wellAngle) + Math.max(18, R0 * 0.25));
  const highA = ((site?.high ?? 0) / n) * 2 * Math.PI;
  const threshing = ll(highA, radiusAt(highA) * 1.45 + 25);
  return {
    spec,
    era: {
      id: `auto-${planKey(p, year)}`,
      walls,
      gates,
      well,
      threshing,
      layout: spec.layout as "grid" | "organic",
      open: p.open ?? (spec.walled ? undefined : ("village" as const)),
      look: { style: spec.style, israel: p.israel },
    },
    center: [cx, cz] as XZ,
    radius: Math.max(...radii) * METER,
  };
}

/**
 * The soldiers at a town's gates: its own people's. A Greek city before Rome
 * has a watchman in Greek clothes, without arms: no model is a Greek soldier,
 * and Israel's or Rome's at the gates of Atenas would be wrong. Roma has its own.
 */
export function guardOf(year: number, look?: { style: Style; israel: boolean }, id?: string) {
  if (look && !look.israel) {
    if (year >= -63 && look.style !== "egypt" && look.style !== "mesopotamia") return "soldier-rome";
    if (look.style === "classical") return id === "roma" ? "soldier-rome" : "greek-man";
    if (look.style === "egypt") return "soldier-egypt";
    if (look.style === "mesopotamia") return year >= -537 ? "soldier-persia" : year >= -632 && id !== "ninive" ? "soldier-babylon" : "soldier-assyria";
    if (look.style === "levant") return PHILISTIA.has(id ?? "") ? "soldier-philistine" : "soldier-canaan";
  }
  return year < -1473 ? "soldier-canaan" : year >= -63 ? "soldier-rome" : year >= -607 && year < -537 ? "soldier-babylon" : "soldier-israel";
}

/**
 * Lanes grown from the main streets: off a main street every 20-35 m on one
 * side or the other, wandering a little, turning to run along the hill where
 * it is steep, ending where they meet another street, the wall or a great
 * building; some branch again. Then short alleys into what is still far from
 * any street. Added to `streets` (the main ones stay first).
 */
type LaneOptions = {
  streets: Street[];
  main: Set<number>;
  open: (x: number, z: number) => boolean;
  ground: (x: number, z: number) => number;
  random: () => number;
  box: { minX: number; maxX: number; minZ: number; maxZ: number };
  alley: (from: XZ, onStreet: (x: number, z: number) => boolean, nearest: (r: number) => XZ | null) => XZ[] | null;
  /** Streets at most: enough for the town's hectares, or its far quarters are left without any (and so without houses). */
  max: number;
  /** How much wider than usual the lanes lie apart (1: close, as in a town). */
  spread?: number;
};
// How far apart the lanes stand (m). Room between them for the houses along
// both and a row or two behind: with one every 22-28 m and lanes joined at
// 9 m, a small town was a web of them round slivers no house fitted in
// (Mahanaim: 27 m of street a house; a quarter of it past nothing).
/** Along a main street, from one lane to the next. */
const LANE_EVERY = 44;
/** Along a lane, from one to the next off it. */
const ALLEY_EVERY = 36;
/** Nearer than this to another street a lane joins it. */
const JOIN_AT = 14;
/** Farther than this from any street, a way is laid there. */
const FAR_FROM_ALL = 28;
export function growLanes(o: LaneOptions) {
  const steps = growLanesSteps(o);
  while (!steps.next().done);
}
/** As growLanes, in steps of a few milliseconds (frameWork.ts). */
export function* growLanesSteps(o: LaneOptions): Generator<unknown, void, undefined> {
  const { streets, random, max, spread = 1 } = o;
  const grid = pointGrid(streets);
  const STEP = 4 * METER;
  type Seed = { x: number; z: number; h: number; depth: number; from: number };
  const seeds: Seed[] = [];
  const branch = (s: number, depth: number, every: number) => {
    const pts = streets[s].points;
    let next = Math.floor((every * (0.4 + random() * 0.6)) / STEP);
    for (let i = 1; i < pts.length - 1; i++) {
      if (i < next) continue;
      next = i + Math.floor((every * (0.7 + random() * 0.6)) / STEP);
      const [ax, az] = pts[i - 1];
      const [bx, bz] = pts[i + 1];
      const dir = Math.atan2(bz - az, bx - ax);
      for (const side of [-1, 1]) {
        if (random() > (depth === 1 ? 0.6 : 0.4)) continue;
        seeds.push({ x: pts[i][0], z: pts[i][1], h: dir + side * (Math.PI / 2) + (random() - 0.5) * 0.8, depth, from: s });
      }
    }
  };
  for (const s of o.main) branch(s, 1, LANE_EVERY * spread * METER);
  const e = 3 * METER;
  let q = 0;
  const grow = function* () {
    for (; q < seeds.length && streets.length < max; q++) {
      if (q % 16 === 15) yield "lanes";
      const sd = seeds[q];
      let { x, z, h } = sd;
      const pts: XZ[] = [[x, z]];
      const budget = (sd.depth === 1 ? 30 + random() * 60 : 16 + random() * 34) * spread * METER;
      let len = 0;
      let joined = false;
      while (len < budget) {
        // Along the hill where it is steep: lanes followed the contours.
        const gx = (o.ground(x + e, z) - o.ground(x - e, z)) / (2 * e);
        const gz = (o.ground(x, z + e) - o.ground(x, z - e)) / (2 * e);
        const slope = Math.hypot(gx, gz);
        if (slope > 0.06) {
          const t = Math.atan2(gx, -gz); // along the contour
          const t2 = Math.abs(Math.atan2(Math.sin(t - h), Math.cos(t - h))) < Math.PI / 2 ? t : t + Math.PI;
          const w = Math.min(0.35, slope * 1.2);
          h += Math.atan2(Math.sin(t2 - h), Math.cos(t2 - h)) * w;
        }
        h += (random() - 0.5) * 0.35;
        const nx = x + Math.cos(h) * STEP;
        const nz = z + Math.sin(h) * STEP;
        if (!o.open(nx, nz)) break;
        // Coming near another street (a lane needs a row of houses between):
        // joined to it there, the streets making a block.
        if (len > 8 * METER) {
          let hit: XZ | null = null;
          let bd = JOIN_AT * spread * METER;
          grid.near(nx, nz, bd, (s, i, d) => {
            if (s !== sd.from && d < bd) {
              bd = d;
              hit = streets[s].points[i];
            }
          });
          if (hit) {
            pts.push(hit);
            joined = true;
            break;
          }
        }
        pts.push([nx, nz]);
        [x, z] = [nx, nz];
        len += STEP;
      }
      if (pts.length < (joined ? 3 : 4)) continue;
      const s = streets.length;
      streets.push({ points: pts, width: (2.5 + random() * 1) * METER });
      pts.forEach((_, i) => grid.add(s, i));
      if (sd.depth < 3) branch(s, sd.depth + 1, ALLEY_EVERY * spread * METER);
    }
  };
  yield* grow();
  // Alleys into the parts still far from a street, from which lanes grow
  // again (a great city's quarters away from the main ways).
  const cell = 14 * METER;
  for (let round = 0; round < 6 && streets.length < max; round++) {
    let added = 0;
    for (let x = o.box.minX; x <= o.box.maxX; x += cell) {
      yield "alleys";
      for (let z = o.box.minZ; z <= o.box.maxZ; z += cell) {
        const px = x + (random() - 0.5) * cell * 0.6;
        const pz = z + (random() - 0.5) * cell * 0.6;
        if (streets.length >= max || !o.open(px, pz)) continue;
        if (grid.any(px, pz, FAR_FROM_ALL * spread * METER)) continue;
        const nearest = (r: number) => {
          let to: XZ | null = null;
          grid.near(px, pz, r, (s, i, d) => {
            if (d < r) [r, to] = [d, streets[s].points[i]];
          });
          return to;
        };
        const path = o.alley([px, pz], (ax, az) => grid.any(ax, az, 4 * METER), nearest);
        if (!path || path.length < 2) continue;
        const s = streets.length;
        streets.push({ points: path, width: 2.5 * METER });
        path.forEach((_, i) => grid.add(s, i));
        branch(s, 2, ALLEY_EVERY * spread * METER);
        added++;
      }
    }
    yield* grow();
    if (!added) break;
  }
}

/**
 * Houses packed along the streets, their doors on the street, a second row
 * back to back behind the first where there is room, and the blocks between
 * filled, each house turned to its nearest street. Gives where each stands.
 */
type PackOptions = {
  streets: Street[];
  open: (x: number, z: number) => boolean;
  random: () => number;
  kinds: string[];
  /** A kind at a scale, standing at x, z: its sides as modelled and half its sides as it is drawn there (world units). */
  size: (kind: string, scale: number, x: number, z: number) => { w: number; d: number; hw: number; hd: number };
  keep: number;
  /** The share of the stretches of street (some 30 m) that get a compound: houses round a shared courtyard. */
  compounds?: number;
  /** Filled with the compounds' courtyards placed: middle, the way to the street and half their side (world units). */
  courts?: Court[];
};
/** `open`: the sides with no house (0 the back, 1 and 2 the left and right seen from the street), closed by a wall. */
export type Court = { x: number; z: number; yaw: number; half: number; open: number[] };
/** A shared courtyard's half side (m), at least: as wide as the houses round it need, or two of them met at its corner. */
const COURT_HALF = 3.8;
const COURT_MOST = 5;

/** What stands in a town so far and its streets, asked before each house is set down: a house as it is drawn, never a circle round it. */
function occupied(streets: Street[]) {
  // Tens of thousands of spots are tried in a great city: numbers for the
  // cells' keys, plain lists, and only the cells the house's own box reaches.
  const keyOf = (cx: number, cz: number) => cx * 4194304 + cz;
  const CELL = 20 * METER;
  const houses = new Map<number, (Box & { r: number })[]>();
  // The streets as spots (at their points and halfway to the next): x, z and half the street's width, three numbers each.
  const SPOT = 8 * METER;
  const spots = new Map<number, number[]>();
  let widest = 0;
  for (const { points, width } of streets) {
    widest = Math.max(widest, width / 2);
    for (let i = 0; i < points.length; i++) {
      const [px, pz] = points[i];
      const [qx, qz] = points[i + 1] ?? points[i];
      for (const t of i + 1 < points.length ? [0, 0.5] : [0]) {
        const x = px + (qx - px) * t;
        const z = pz + (qz - pz) * t;
        const key = keyOf(Math.floor(x / SPOT), Math.floor(z / SPOT));
        const list = spots.get(key);
        if (list) list.push(x, z, width / 2);
        else spots.set(key, [x, z, width / 2]);
      }
    }
  }
  return {
    add(b: Box) {
      const key = keyOf(Math.floor(b.x / CELL), Math.floor(b.z / CELL));
      const h = { ...b, r: Math.hypot(b.hw, b.hd) };
      const list = houses.get(key);
      if (list) list.push(h);
      else houses.set(key, [h]);
    },
    /** What a house would stand in: another, a street or nothing. */
    hits(b: Box): "house" | "street" | null {
      const { x, z, hw, hd } = b;
      const r = Math.hypot(hw, hd);
      const cx = Math.floor(x / CELL);
      const cz = Math.floor(z / CELL);
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++) {
          const list = houses.get(keyOf(cx + i, cz + j));
          if (!list) continue;
          for (const h of list) {
            const far = r + h.r + 0.1 * METER;
            if ((h.x - x) * (h.x - x) + (h.z - z) * (h.z - z) < far * far && gapBetween(b, h) < 0.1 * METER) return "house";
          }
        }
      const cos = Math.cos(b.yaw);
      const sin = Math.sin(b.yaw);
      const ex = Math.abs(cos) * hw + Math.abs(sin) * hd + widest;
      const ez = Math.abs(sin) * hw + Math.abs(cos) * hd + widest;
      for (let i = Math.floor((x - ex) / SPOT); i <= Math.floor((x + ex) / SPOT); i++)
        for (let j = Math.floor((z - ez) / SPOT); j <= Math.floor((z + ez) / SPOT); j++) {
          const list = spots.get(keyOf(i, j));
          if (!list) continue;
          for (let k = 0; k < list.length; k += 3) {
            const dx = list[k] - x;
            const dz = list[k + 1] - z;
            const ox = Math.max(0, Math.abs(dx * cos - dz * sin) - hw);
            const oz = Math.max(0, Math.abs(dx * sin + dz * cos) - hd);
            if (ox * ox + oz * oz < list[k + 2] * list[k + 2]) return "street";
          }
        }
      return null;
    },
  };
}

type Packed = { x: number; z: number; yaw: number; kind: string; scale: number };
export function packHouses(o: PackOptions) {
  const steps = packHousesSteps(o);
  for (;;) {
    const r = steps.next();
    if (r.done) return r.value;
  }
}
/** As packHouses, in steps of a few milliseconds (frameWork.ts). */
export function* packHousesSteps(o: PackOptions): Generator<string, Packed[], undefined> {
  const { streets, random } = o;
  const out: Packed[] = [];
  // The streets in points every 2 m: a great city's alleys have one every 6-14 m.
  const fine = streets.map((st) => ({ points: resample(st.points, 2 * METER), width: st.width }));
  const taken = occupied(fine);
  /** A house set down where it touches nothing, facing fx, fz; a smaller one of its kind where there is no room for it. */
  const put = (h: House, at: (scale: number) => [number, number], fx: number, fz: number) => {
    const yaw = Math.atan2(fx, fz) + (random() - 0.5) * 0.12;
    const smaller = h.scale > SMALLEST + 0.04;
    for (const scale of smaller ? [h.scale, SMALLEST] : [h.scale]) {
      const [x, z] = at(scale);
      const { hw, hd } = o.size(h.kind, scale, x, z);
      const b = { x, z, yaw, hw, hd };
      // What stands there first: cheaper to ask than whether the ground is open.
      const hit = taken.hits(b);
      if (hit && (scale === SMALLEST || !smaller)) return null;
      if (!o.open(x, z)) return null;
      if (hit) continue;
      taken.add(b);
      out.push({ x, z, yaw, kind: h.kind, scale });
      return b;
    }
    return null;
  };
  type House = { kind: string; scale: number; w: number; d: number };
  const pick = (): House => {
    const kind = o.kinds[Math.floor(random() * o.kinds.length)];
    const { w, d } = o.size(kind, 1, 0, 0);
    return { kind, scale: SMALLEST + random() * 0.25, w, d };
  };
  // Compounds first, while there is room: related families' houses round
  // three sides of a shared courtyard, open to the street through the wall on
  // the fourth (Perspicacia «Casa», «Patio»). Where only two of the three
  // fit, a wall closes the other side; with fewer, no compound.
  if (o.compounds && o.courts) {
    for (const [n, st] of streets.entries()) {
      if (n % 8 === 7) yield "compounds";
      const pts = st.points;
      for (const side of [-1, 1]) {
        let next = random() * 30 * METER;
        let walked = 0;
        for (let i = 0; i + 1 < pts.length; i++) {
          const [ax, az] = pts[i];
          const [bx, bz] = pts[i + 1];
          const seg = Math.hypot(bx - ax, bz - az) || 1e-9;
          const ux = (bx - ax) / seg;
          const uz = (bz - az) / seg;
          for (; next <= walked + seg; next += (20 + random() * 10) * METER) {
            if (random() > o.compounds) continue;
            const t = next - walked;
            // The way out to the street, and the courtyard's middle.
            const fx = uz * side;
            const fz = -ux * side;
            const three = [pick(), pick(), pick()];
            // Wide enough that the house behind and those beside it don't meet at its corners.
            const wide = three.map((h) => (h.w * h.scale) / 2 + 0.3 * METER);
            const half = Math.min(COURT_MOST * METER, Math.max(COURT_HALF * METER, Math.min(wide[0], Math.max(wide[1], wide[2]))));
            const off = st.width / 2 + 0.6 * METER + half;
            const x = ax + ux * t - fx * off;
            const z = az + uz * t - fz * off;
            const court: Box = { x, z, yaw: Math.atan2(fx, fz), hw: half * 0.94, hd: half * 0.94 };
            if (!o.open(x, z) || taken.hits(court)) continue;
            // Behind the court looking to the street, and at its two sides looking in.
            const spots = [[fx, fz], [fz, -fx], [-fz, fx]].map(([gx, gz], k) => {
              const h = three[k];
              const at = (scale: number): [number, number] => {
                const d = half + (h.d * scale) / 2 + 0.15 * METER;
                return [x - gx * d, z - gz * d];
              };
              const [hx, hz] = at(SMALLEST);
              const { hw, hd } = o.size(h.kind, SMALLEST, hx, hz);
              return { h, at, gx, gz, fits: o.open(hx, hz) && !taken.hits({ x: hx, z: hz, yaw: Math.atan2(gx, gz), hw: hw + 0.3 * METER, hd }) };
            });
            if (spots.filter((s) => s.fits).length < 2) continue;
            // The court itself keeps other houses out.
            taken.add(court);
            const stands = spots.map((s) => s.fits && !!put(s.h, s.at, s.gx, s.gz));
            o.courts.push({ x, z, yaw: court.yaw, half, open: [0, 1, 2].filter((k) => !stands[k]) });
          }
          walked += seg;
        }
      }
    }
  }
  // Along each street, both sides; a second row behind.
  for (const [n, st] of streets.entries()) {
    if (n % 8 === 7) yield "houses";
    const pts = st.points;
    for (const side of [-1, 1]) {
      // Where the next house's near wall is.
      let along = random() * 4 * METER - 3 * METER;
      let h = pick();
      let walked = 0;
      let tries = 0;
      for (let i = 0; i + 1 < pts.length; i++) {
        const [ax, az] = pts[i];
        const [bx, bz] = pts[i + 1];
        const seg = Math.hypot(bx - ax, bz - az) || 1e-9;
        const ux = (bx - ax) / seg;
        const uz = (bz - az) / seg;
        // The way out of the house, to the street.
        const fx = uz * side;
        const fz = -ux * side;
        for (;;) {
          const w = h.w * h.scale;
          const t = along + w / 2 - walked;
          if (t > seg) break;
          const on = (off: number): [number, number] => [ax + ux * t - fx * off, az + uz * t - fz * off];
          if (random() < o.keep) {
            const front = st.width / 2 + 0.6 * METER;
            const b = put(h, (scale) => on(front + (h.d * scale) / 2), fx, fz);
            // Back to back with it, the next row (its door on the yard behind).
            if (random() < 0.7) {
              const p = pick();
              put(p, (scale) => on(front + (b ? b.hd * 2 : h.d * h.scale) + 0.5 * METER + (p.d * scale) / 2), -fx, -fz);
            }
            // No room here: a little further on, not a whole house.
            if (!b && ++tries < 4) {
              along += 2 * METER;
              continue;
            }
          }
          tries = 0;
          along += w + (0.3 + random() * 1.6) * METER;
          h = pick();
        }
        walked += seg;
      }
    }
  }
  // The blocks between the streets: what is left, each house toward its nearest street.
  if (out.length) {
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const st of streets)
      for (const [x, z] of st.points) {
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minZ = Math.min(minZ, z);
        maxZ = Math.max(maxZ, z);
      }
    const step = 7.5 * METER;
    // Coarse cells for the nearest street: a fine grid's ring of cells is dear at 45 m.
    const coarse = pointGrid(streets, 15 * METER);
    for (let x = minX; x <= maxX; x += step) {
      yield "blocks";
      for (let z = minZ; z <= maxZ; z += step) {
        if (random() > o.keep * 0.85) continue;
        // A few tries around the spot: most of the ground is taken by now.
        for (let n = 0; n < 4; n++) {
          const px = x + (random() - 0.5) * step;
          const pz = z + (random() - 0.5) * step;
          // Most spots are in a house or a street already (the draws a house takes are still made).
          if (taken.hits({ x: px, z: pz, yaw: 0, hw: 0, hd: 0 })) {
            pick();
            random();
            continue;
          }
          const best = coarse.nearest(px, pz, 30 * METER);
          if (!best) break;
          const [sx, sz] = best;
          const len = Math.hypot(sx - px, sz - pz) || 1;
          if (put(pick(), () => [px, pz], (sx - px) / len, (sz - pz) / len)) break;
        }
      }
    }
  }
  return out;
}

/**
 * The houses of a town on a grid: two rows back to back between each lane and
 * the next, their doors on the lane. Each house takes the plot it needs: the
 * next one starts at its wall, and where the room is short (the row behind, a
 * cross street) a smaller one of its kind stands there, or none. With plots
 * of one width whatever stood on them, most houses of a Greek town stood in
 * their neighbour and half of them in the street (npm run check:casas).
 */
type RowOptions = {
  middle: XZ;
  /** The lanes' way (a unit vector), how far they reach from the middle, how far apart they lie, how wide they are and how they bend. */
  along: XZ;
  extent: number;
  lane: number;
  width: number;
  bend: (u: number, v: number) => number;
  /** Whether a lane bends nearly as the one beside it does: the row behind then follows the lane it opens on. */
  together?: boolean;
  streets: Street[];
  /** The points of those streets. */
  near: ReturnType<typeof pointGrid>;
  random: () => number;
  kinds: string[];
  /** One house each so much of a row, open lots counted. */
  pitch: number;
  /** A kind at a scale, standing at x, z: the scale to draw it at, its sides as modelled and half its sides as it is drawn there. */
  size: (kind: string, scale: number, x: number, z: number) => { scale: number; w: number; d: number; hw: number; hd: number };
  open: (x: number, z: number) => boolean;
};
export type RowHouse = Box & { kind: string; scale: number };
export function* rowHousesSteps(o: RowOptions): Generator<unknown, RowHouse[], undefined> {
  const { random, streets, lane } = o;
  const [cx, cz] = o.middle;
  const [ux, uz] = o.along;
  const out: RowHouse[] = [];
  const taken = occupied(streets);
  // Half the ground between two lanes: what a house may take in depth, so that the row behind has its own.
  const deep = (lane - o.width) / 2 - 0.6 * METER;
  const e = 2 * METER;
  /** A house whose near wall is at u, on the row's side of the lane v; how far along its far wall is, or what is in the way. */
  const place = (u: number, v: number, back: boolean): number | "house" | "street" => {
    const kind = o.kinds[Math.floor(random() * o.kinds.length)];
    const drawn = 0.85 + random() * 0.35;
    const turn = (random() - 0.5) * 0.08;
    const set = (0.3 + random() * 0.4) * METER;
    const whole = o.size(kind, 1, 0, 0);
    let why: "house" | "street" = "street";
    for (const scale of [Math.max(SMALLEST, Math.min(drawn, deep / whole.d)), SMALLEST]) {
      const at = u + (whole.w * scale) / 2;
      const off = o.width / 2 + set + (whole.d * scale) / 2;
      const own = back && o.together ? v + lane : v;
      const vv = v + o.bend(at, own) + (back ? lane - off : off);
      const x = cx + ux * at - uz * vv;
      const z = cz + uz * at + ux * vv;
      if (!o.open(x, z)) return "street";
      // The door to its lane, square to it where it bends.
      const slope = Math.atan((o.bend(at + e, own) - o.bend(at - e, own)) / (2 * e));
      const face = back ? 1 : -1;
      const { hw, hd, scale: k } = o.size(kind, scale, x, z);
      const b: RowHouse = { kind, scale: k, x, z, yaw: Math.atan2(-uz * face, ux * face) - slope + turn, hw, hd };
      const hit = taken.hits(b);
      if (hit) {
        why = hit;
        continue;
      }
      out.push(b);
      taken.add(b);
      return at + hw;
    }
    return why;
  };
  for (let v = -o.extent; v <= o.extent; v += lane) {
    // The two rows together, so that neither takes all the room.
    const next = [-o.extent, -o.extent];
    // Houses still owed to each row for the ground it has gone past.
    const owed = [0, 0];
    for (let n = 1; ; n++) {
      if (n % 32 === 0) yield "rows";
      const r = next[0] <= next[1] ? 0 : 1;
      const u = next[r];
      if (u > o.extent) break;
      const end = place(u, v, r === 1);
      if (typeof end === "string") {
        next[r] = u + 2 * METER;
        if (end === "house") owed[r] += (2 * METER) / o.pitch;
        continue;
      }
      // Wall to wall with the next, or an open lot between when the row has more than its share.
      next[r] = end + (0.15 + random() * 0.5) * METER;
      owed[r] += (next[r] - u) / o.pitch - 1;
      if (random() < -owed[r]) {
        const lot = LOT * (0.6 + random() * 0.8);
        next[r] += lot;
        owed[r] += lot / o.pitch;
      }
    }
  }
  return out;
}
/** The smallest a house is drawn (its door still lets a person in). */
const SMALLEST = 0.8;
/** An open lot between two houses of a row. */
const LOT = 8 * METER;
