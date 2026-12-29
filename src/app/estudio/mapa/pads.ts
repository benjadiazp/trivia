// Pads: the ground levelled under the great buildings, as their builders
// cut and filled the hill to set them on a terrace.
//
// A pad is a building's footprint with one height for its floor. The
// streamed tiles' heights (fine ~100 m, ultra ~30 m) are pulled to that
// height inside it and a margin round it, then eased back to the hill over
// a ramp. The pads change the tile's own height array, which the mesh and
// the ground's height function both read (terrain.ts, fineGround), so
// everything standing on the ground (houses, people, grass, roads, the
// walk) stands on the same reshaped ground.
//
// Pads are kept at full relief and in world x, z: the relief's scale
// (terrainGroup.scale.y) applies to them as to the rest, so zooming never
// redoes them. A mesh vertex every 30 m can't shape an 8 m house: houses
// stand on stone footings instead (towns.ts); pads are for buildings some
// tens of metres across and more.
import type { Chunk, FineGround } from "./terrain";

export type Pad = {
  x: number;
  z: number;
  /** Half width and half depth of the footprint (world units), turned by yaw as the building is. */
  hw: number;
  hd: number;
  yaw: number;
  /** The floor's height (full relief). */
  y: number;
  /** Fully level this far beyond the footprint, then back to the hill over `ramp`. */
  flat: number;
  ramp: number;
  /** At most this much cut or fill (full relief; the towns give it in metres): the rest is left to the building's base. */
  limit: number;
};

/** How much a pad holds a point: 1 on it and its level margin, easing to 0 over the ramp. */
function weight(p: Pad, x: number, z: number) {
  const dx = x - p.x;
  const dz = z - p.z;
  const c = Math.cos(p.yaw);
  const s = Math.sin(p.yaw);
  const ox = Math.max(0, Math.abs(dx * c - dz * s) - p.hw);
  const oz = Math.max(0, Math.abs(dx * s + dz * c) - p.hd);
  const d = Math.hypot(ox, oz);
  if (d <= p.flat) return 1;
  if (d >= p.flat + p.ramp) return 0;
  const t = (d - p.flat) / p.ramp;
  return 1 - t * t * (3 - 2 * t);
}

/** A pad's reach as a box in world x, z. */
export function reachOf(p: Pad) {
  const r = Math.hypot(p.hw, p.hd) + p.flat + p.ramp;
  return { minX: p.x - r, maxX: p.x + r, minZ: p.z - r, maxZ: p.z + r };
}

/**
 * The ground under the pads at a point. Where pads overlap, their pulls
 * are averaged by weight, so the order they come in doesn't matter.
 */
export function padY(pads: Pad[], x: number, z: number, base: number) {
  let sum = 0;
  let pull = 0;
  for (const p of pads) {
    const w = weight(p, x, z);
    if (w <= 0) continue;
    sum += w;
    pull += w * Math.max(-p.limit, Math.min(p.limit, p.y - base));
  }
  return sum > 0 ? base + pull / Math.max(1, sum) : base;
}

/**
 * A tile's ground as `apply` below would level it under these pads, before it
 * does: for what must stand on the ground its own pads are about to make.
 * Each sample is worked out when first asked for.
 */
export function levelledBy(pads: Pad[], ground: FineGround, project: (lat: number, lon: number) => [number, number]) {
  const { grid, base, latOf, lonOf, through } = ground;
  const [minX, minZ] = project(latOf(0), lonOf(0));
  const [maxX, maxZ] = project(latOf(grid.height - 1), lonOf(grid.width - 1));
  const mine = pads.filter((p) => {
    const r = reachOf(p);
    return r.maxX >= minX && r.minX <= maxX && r.maxZ >= minZ && r.minZ <= maxZ;
  });
  if (!mine.length) return ground.baseAt;
  const known = new Map<number, number>();
  const at = (px: number, py: number) => {
    const i = py * grid.width + px;
    let y = known.get(i);
    if (y === undefined) known.set(i, (y = padY(mine, ...project(latOf(py), lonOf(px)), base[i])));
    return y;
  };
  return (lat: number, lon: number) => through(at, lat, lon);
}

type Rect = { x0: number; x1: number; y0: number; y1: number };

/**
 * A loaded tile that pads can reshape: its heights, its mesh levels and
 * where each of its samples lies in the world.
 */
export function padTile(ground: FineGround, chunk: Chunk, project: (lat: number, lon: number) => [number, number]) {
  const { grid, base, drop } = ground;
  const W = grid.width;
  const wx = new Float64Array(W);
  const wz = new Float64Array(grid.height);
  for (let px = 0; px < W; px++) wx[px] = project(ground.latOf(0), ground.lonOf(px))[0];
  for (let py = 0; py < grid.height; py++) wz[py] = project(ground.latOf(py), ground.lonOf(0))[1];
  // Coordinates and level samples both increase with their index.
  const span = (arr: Float64Array | number[], lo: number, hi: number): [number, number] | null => {
    if (hi < arr[0] || lo > arr[arr.length - 1]) return null;
    let a = 0, b = arr.length;
    while (a < b) {
      const mid = (a + b) >>> 1;
      if (arr[mid] < lo) a = mid + 1;
      else b = mid;
    }
    if (arr[a] > hi) return null;
    const start = a;
    b = arr.length;
    while (a < b) {
      const mid = (a + b) >>> 1;
      if (arr[mid] <= hi) a = mid + 1;
      else b = mid;
    }
    return [start, a - 1];
  };
  let touched: Rect[] = [];
  const changed = chunk.levels.map(() => false);
  return {
    /** Mesh levels whose stored positions changed on the last application. */
    changed,
    /**
     * Levels the tile under these pads (and lets the ground go back where
     * pads were before). True if anything was redone, for the mesh to be
     * sent to the GPU again.
     */
    apply(pads: Pad[]): boolean {
      changed.fill(false);
      const rects: Rect[] = [];
      const mine: Pad[] = [];
      for (const p of pads) {
        const b = reachOf(p);
        const xr = span(wx, b.minX, b.maxX);
        if (!xr) continue;
        const zr = span(wz, b.minZ, b.maxZ);
        if (!zr) continue;
        rects.push({ x0: xr[0], x1: xr[1], y0: zr[0], y1: zr[1] });
        mine.push(p);
      }
      const all = [...touched, ...rects];
      if (!all.length) return false;
      // Its own copy of the heights from the first pad on it to the last.
      const y = ground.own();
      // Restore the previous footprints first. Only current footprints
      // need blending, with all overlapping pads in their original order.
      for (const r of touched)
        for (let row = r.y0; row <= r.y1; row++) {
          const end = row * W + r.x1;
          for (let i = row * W + r.x0; i <= end; i++) y[i] = base[i];
        }
      for (const r of rects)
        for (let py = r.y0; py <= r.y1; py++)
          for (let px = r.x0; px <= r.x1; px++) {
            const i = py * W + px;
            y[i] = padY(mine, wx[px], wz[py], base[i]);
          }
      // Search the sample lists so a small pad only visits its own
      // vertices. The final row and column may be closer than one step.
      for (let k = 0; k < chunk.levels.length; k++) {
        const { xs, ys, positions, edge, skirt } = chunk.levels[k];
        const cols = xs.length;
        for (const r of all) {
          const xr = span(xs, r.x0, r.x1);
          if (!xr) continue;
          const yr = span(ys, r.y0, r.y1);
          if (!yr) continue;
          for (let j = yr[0]; j <= yr[1]; j++) {
            for (let i = xr[0]; i <= xr[1]; i++) {
              const sample = ys[j] * W + xs[i];
              const height = Math.fround(y[sample] - (drop ? drop[sample] : 0));
              const at = (j * cols + i) * 3 + 1;
              if (Object.is(positions[at], height)) continue;
              positions[at] = height;
              changed[k] = true;
            }
          }
        }
        if (changed[k]) {
          const top = cols * ys.length;
          for (let i = 0; i < edge.length; i++) positions[(top + i) * 3 + 1] = positions[edge[i] * 3 + 1] - skirt;
        }
      }
      touched = rects;
      if (!rects.length) ground.restore();
      return true;
    },
  };
}
