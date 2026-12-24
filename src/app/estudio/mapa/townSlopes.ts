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
import { type Box, DIG_SHARE, hashOf, hasCourt, houseShape } from "./townStanding";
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
/** The farthest a house is moved from its plot (m). */
const MOVED = 3.2;
/** Kept between a door and the street below it, for its terrace (m; townYards.ts), where there is room. */
const DOORSTEP = 1.5;
const ROUNDS = 10;

type Fit = { p: Plot; b: Box; c: number; s: number; r: number; steep: boolean; ox: number; oz: number };

const boxOf = (p: Plot): Box => {
  const m = MODELS[p.kind].meters;
  const own = p.stretch ?? houseShape(p.kind, p.x, p.z) ?? [1, 1, 1];
  return { x: p.x, z: p.z, yaw: p.yaw, hw: (m[0] * p.scale * own[0] * METER) / 2, hd: (m[2] * p.scale * own[2] * METER) / 2 };
};

export function* fitToSlopeSteps(o: {
  plots: Plot[];
  kinds: string[];
  ground: (x: number, z: number) => number;
  streets: Street[];
  /** Whether a house may not stand so (walls, great buildings, stairs, water, a story's clearing). */
  blocked: (kind: string, b: Box) => boolean;
}): Generator<string, Plot[], undefined> {
  const { ground } = o;
  const e = 6 * METER;
  const fits: Fit[] = [];
  let any = false;
  for (const [n, p] of o.plots.entries()) {
    if (n % 256 === 255) yield "slopes";
    const dx = (ground(p.x - e, p.z) - ground(p.x + e, p.z)) / (2 * e);
    const dz = (ground(p.x, p.z - e) - ground(p.x, p.z + e)) / (2 * e);
    const slope = Math.hypot(dx, dz);
    let steep = false;
    if (slope > STEEP && p.kind.startsWith("house-")) {
      const b = boxOf(p);
      const turn = Math.atan2(dx, dz) - p.yaw;
      steep = slope * 2 * (Math.abs(Math.sin(turn)) * b.hw + Math.abs(Math.cos(turn)) * b.hd) > FALL * METER;
    }
    let q = p;
    if (steep) {
      any = true;
      // How each house of the land would stand here: its base once it is dug in.
      const tried = (o.kinds.includes(p.kind) ? o.kinds : [p.kind]).map((kind) => {
        const m = MODELS[kind].meters;
        const own = houseShape(kind, p.x, p.z) ?? [1, 1, 1];
        // (`scale` holds the smaller plots of the houses made in code, the same for all of a land.)
        const high = m[1] * p.scale * own[1];
        const stands = (deep: number) => {
          const fall = slope * m[2] * p.scale * deep;
          const dig = Math.min(fall, high * DIG_SHARE, hasCourt(kind) ? fall * 0.18 + 0.25 : Infinity);
          return { dig, base: fall - dig };
        };
        let deep = own[2];
        while (deep > SHALLOW && stands(deep).base > LOW_BASE * 0.6) deep = Math.max(SHALLOW, deep - 0.05);
        return { kind, stretch: [own[0], own[1], deep] as [number, number, number], ...stands(deep) };
      });
      const least = Math.min(...tried.map((t) => t.base));
      const good = tried.filter((t) => t.base <= Math.max(LOW_BASE, least + 0.3));
      const pick = good.find((t) => t.kind === p.kind) ?? good[Math.floor(hashOf(p.x, p.z, 240) * good.length)];
      q = { ...p, kind: pick.kind, stretch: pick.stretch, dig: pick.dig, yaw: Math.atan2(dx, dz) };
    }
    const b = boxOf(q);
    fits.push({ p: q, b, c: Math.cos(q.yaw), s: Math.sin(q.yaw), r: Math.hypot(b.hw, b.hd), steep, ox: p.x, oz: p.z });
  }
  if (!any) return o.plots;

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
  return fits.filter((_, i) => stood[i]).map((f) => ({ ...f.p, x: f.b.x, z: f.b.z }));
}
