// The ground under a town's crowd, for the GPU to stand people on
// (webgpu/crowd.ts; plans/performance-assessment.md #13). The CPU stands
// them on `surfaceAt`: the ground as drawn (the finest tile loaded, pads
// levelled, times the relief) and the raised courts and steps. The GPU gets
// a patch of the drawn ground's own vertices round the town's streets and
// samples it with the mesh's own rule (each cell split along the diagonal
// from its top right to its bottom left: terrain.ts fineGround and
// drawnFrom), times the relief: so a foot lands where the CPU's would, not
// on a smoothed copy.
//
// Every grid is regular in world x and z (the map's projection is linear in
// latitude and longitude), so a patch is an origin, a step, a size and the
// heights. Which grid draws the ground there (ultra tiles, fine tiles, the
// detailed map's every other sample, the wide map's) isn't asked of the
// scene: each is tried, finest first, and the first that agrees with the
// ground the CPU reads at points over the town is kept. If none does (tiles
// of two levels under one town while they stream), a grid of 2 m or finer
// samples stands in, as close as a few centimetres.
import type { TerrainMeta } from "./terrain";
import { METER } from "./units";

/** A patch in the town's own frame (x, z from its centre), heights at full relief. */
export type GroundPatch = { x0: number; z0: number; dx: number; dz: number; cols: number; rows: number; heights: Float32Array; kind: string; error: number };

type Box = { minX: number; minZ: number; maxX: number; maxZ: number };
type Grid = { lon: [number, number]; lat: [number, number]; width: number; height: number };

/** The patch's height at (x, z) in the town's frame, at full relief (the GPU's rule, here for checking). */
export function patchAt(g: GroundPatch, x: number, z: number) {
  const fx = Math.max(0, Math.min(g.cols - 1, (x - g.x0) / g.dx));
  const fy = Math.max(0, Math.min(g.rows - 1, (z - g.z0) / g.dz));
  const xi = Math.min(g.cols - 2, Math.floor(fx));
  const yi = Math.min(g.rows - 2, Math.floor(fy));
  const u = fx - xi;
  const v = fy - yi;
  const h = g.heights;
  const b = h[yi * g.cols + xi + 1];
  const c = h[(yi + 1) * g.cols + xi];
  if (u + v <= 1) {
    const a = h[yi * g.cols + xi];
    return a + (b - a) * u + (c - a) * v;
  }
  const d = h[(yi + 1) * g.cols + xi + 1];
  return d + (c - d) * (1 - u) + (b - d) * (1 - v);
}

// Agreement asked of a grid: 1 cm (world units: 1 = 10 km).
const TOLERANCE = 0.01 * METER;
// The stand-in grid's step and its largest size a side.
const DENSE = 2 * METER;
const MAX_SIDE = 640;

/**
 * The patch under a box of the town (world units), worked out in steps (a
 * few rows each). `groundAt` is the ground as drawn now (relief included),
 * `relief` the relief now, `project` the map's projection.
 */
export function* groundPatchSteps(o: { meta: TerrainMeta; project: (lat: number, lon: number) => [number, number]; groundAt: (x: number, z: number) => number; relief: number; center: [number, number]; box: Box; seed: number }): Generator<unknown, GroundPatch, undefined> {
  const { meta, project, groundAt, center, box } = o;
  const relief = o.relief || 1;
  const [cx, cz] = center;
  // Points to check each grid against: the box's corners and middle, and some within.
  let s = o.seed >>> 0 || 1;
  const rand = () => ((s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0) / 4294967296;
  const probes: [number, number][] = [
    [box.minX, box.minZ],
    [box.maxX, box.maxZ],
    [box.minX, box.maxZ],
    [box.maxX, box.minZ],
    [(box.minX + box.maxX) / 2, (box.minZ + box.maxZ) / 2],
  ];
  for (let i = 0; i < 59; i++) probes.push([box.minX + rand() * (box.maxX - box.minX), box.minZ + rand() * (box.maxZ - box.minZ)]);
  const truth = probes.map(([x, z]) => groundAt(x, z) / relief);
  const check = (g: GroundPatch) => {
    let worst = 0;
    probes.forEach(([x, z], i) => (worst = Math.max(worst, Math.abs(patchAt(g, x - cx, z - cz) - truth[i]) * relief)));
    return worst;
  };
  // [x, z] of a grid's sample (col, row) (its centre: terrain.ts's rule).
  const at = (r: Grid, col: number, row: number) => project(r.lat[1] - ((row + 0.5) / r.height) * (r.lat[1] - r.lat[0]), r.lon[0] + ((col + 0.5) / r.width) * (r.lon[1] - r.lon[0]));
  const regions: [string, Grid | undefined, number][] = [
    ["ultra", meta.regions.ultra, 1],
    ["fine", meta.regions.fine, 1],
    ["detail", meta.regions.detail, 2],
    ["wide", meta.regions.wide, 2],
  ];
  let best: GroundPatch | null = null;
  for (const [kind, r, stride] of regions) {
    if (!r) continue;
    // The grid in world units: sample (0, 0) and the step between samples.
    const [ax, az] = at(r, 0, 0);
    const [bx, bz] = at(r, 1, 1);
    const sx = bx - ax;
    const sz = bz - az;
    // The vertices round the box (a vertex beyond each side), on the grid's stride.
    const colA = Math.floor(Math.min((box.minX - ax) / sx, (box.maxX - ax) / sx) / stride) * stride - stride;
    const colB = Math.ceil(Math.max((box.minX - ax) / sx, (box.maxX - ax) / sx) / stride) * stride + stride;
    const rowA = Math.floor(Math.min((box.minZ - az) / sz, (box.maxZ - az) / sz) / stride) * stride - stride;
    const rowB = Math.ceil(Math.max((box.minZ - az) / sz, (box.maxZ - az) / sz) / stride) * stride + stride;
    if (colA < 0 || rowA < 0 || colB > r.width - 1 || rowB > r.height - 1) continue;
    const cols = (colB - colA) / stride + 1;
    const rows = (rowB - rowA) / stride + 1;
    if (cols > MAX_SIDE || rows > MAX_SIDE) continue;
    const [x0, z0] = at(r, colA, rowA);
    const heights = new Float32Array(cols * rows);
    for (let j = 0; j < rows; j++) {
      const [, z] = at(r, colA, rowA + j * stride);
      for (let i = 0; i < cols; i++) {
        const [x] = at(r, colA + i * stride, rowA);
        heights[j * cols + i] = groundAt(x, z) / relief;
      }
      if (j % 16 === 15) yield "crowd ground";
    }
    const g: GroundPatch = { x0: x0 - cx, z0: z0 - cz, dx: sx * stride, dz: sz * stride, cols, rows, heights, kind, error: 0 };
    g.error = check(g);
    if (g.error <= TOLERANCE) return g;
    if (!best || g.error < best.error) best = g;
  }
  // No grid agrees all over the town: fine samples of the ground as the CPU reads it.
  const w = box.maxX - box.minX;
  const h = box.maxZ - box.minZ;
  const step = Math.max(DENSE, w / (MAX_SIDE - 3), h / (MAX_SIDE - 3));
  const cols = Math.ceil(w / step) + 3;
  const rows = Math.ceil(h / step) + 3;
  const heights = new Float32Array(cols * rows);
  const x0 = box.minX - step;
  const z0 = box.minZ - step;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) heights[j * cols + i] = groundAt(x0 + i * step, z0 + j * step) / relief;
    if (j % 16 === 15) yield "crowd ground";
  }
  const g: GroundPatch = { x0: x0 - cx, z0: z0 - cz, dx: step, dz: step, cols, rows, heights, kind: `dense ${Math.round(step / METER)} m`, error: 0 };
  g.error = check(g);
  return best && best.error < g.error ? best : g;
}
