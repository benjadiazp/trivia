// The ground as the towns' worker sees it (towns.worker.ts): a copy of what
// the main thread draws near the town being built, so a town built there
// stands exactly where one built on the main thread would.
//
// - The coarse maps (terrain.ts terrainMath), sent once.
// - The streamed tiles loaded near the town (ultra first, then fine), each
//   its `base` heights as fineGround made them, sent once per tile and kept.
// - The pads (pads.ts) of the towns standing, in the order the scene keeps
//   them (that order is the order their pulls are summed in), applied to the
//   tiles as padTile does: each sample's height pulled by every pad whose
//   reach takes in the tile.
// - The relief factor of the moment.
//
// The samplers mirror terrain.ts's fineGround and scene.ts's groundOf
// (finest tile first, then the coarse map); ?depurar's towns.groundCheck()
// compares them with the scene's own ground at points round a town.
import type { Pad } from "./pads";
import { padY, reachOf } from "./pads";
import { fineTile, terrainMath, type TerrainMeta } from "./terrain";

export type TileLevel = "ultra" | "fine";
/** A loaded tile: its level, key and heights before pads (fineGround's `base`). */
export type TileData = { level: TileLevel; key: string; base: Float32Array };

type Tile = {
  id: string;
  level: TileLevel;
  base: Float32Array;
  y: Float32Array;
  W: number;
  H: number;
  cols: number;
  rows: number;
  lon: [number, number];
  lat: [number, number];
  /** World x of each column and z of each row (padTile's). */
  wx: Float64Array;
  wz: Float64Array;
};

export function townGround(meta: TerrainMeta, wide: Int16Array, detail: Int16Array) {
  const m = terrainMath(meta, wide, detail);
  const tiles = new Map<string, Tile>();
  // The tiles near the town, in the order groundOf asks them.
  let order: Tile[] = [];
  let relief = 1;
  // The pads of the towns standing, by town, in the scene's order.
  let pads = new Map<string, Pad[]>();
  const [x0, z0] = m.project(0, 0);
  const perLon = m.project(0, 1)[0] - x0;
  const perLat = m.project(1, 0)[1] - z0;

  const makeTile = (t: TileData): Tile => {
    const region = t.level === "ultra" ? meta.regions.ultra! : meta.regions.fine;
    const { grid, cols, rows } = fineTile(region, t.key);
    const W = grid.width;
    const H = grid.height;
    const lonOf = (px: number) => grid.lon[0] + ((px + 0.5) / grid.width) * (grid.lon[1] - grid.lon[0]);
    const latOf = (py: number) => grid.lat[1] - ((py + 0.5) / grid.height) * (grid.lat[1] - grid.lat[0]);
    const wx = new Float64Array(W);
    const wz = new Float64Array(H);
    for (let px = 0; px < W; px++) wx[px] = m.project(latOf(0), lonOf(px))[0];
    for (let py = 0; py < H; py++) wz[py] = m.project(latOf(py), lonOf(0))[1];
    return { id: `${t.level}/${t.key}`, level: t.level, base: t.base, y: t.base.slice(), W, H, cols, rows, lon: grid.lon, lat: grid.lat, wx, wz };
  };
  // fineGround's sampler: the mesh's own triangles, null outside the tile's inner part.
  const sample = (t: Tile, heights: Float32Array, lat: number, lon: number): number | null => {
    const fx = ((lon - t.lon[0]) / (t.lon[1] - t.lon[0])) * t.W - 0.5;
    const fy = ((t.lat[1] - lat) / (t.lat[1] - t.lat[0])) * t.H - 0.5;
    if (fx < 1 || fy < 1 || fx > t.cols || fy > t.rows) return null;
    const xi = Math.min(t.W - 2, Math.floor(fx));
    const yi = Math.min(t.H - 2, Math.floor(fy));
    const u = fx - xi;
    const v = fy - yi;
    const b = heights[yi * t.W + xi + 1];
    const c = heights[(yi + 1) * t.W + xi];
    if (u + v <= 1) {
      const a = heights[yi * t.W + xi];
      return a + (b - a) * u + (c - a) * v;
    }
    const d = heights[(yi + 1) * t.W + xi + 1];
    return d + (c - d) * (1 - u) + (b - d) * (1 - v);
  };
  // padTile.apply: each sample under a pad's reach pulled by the pads that reach the tile.
  const applyPads = (t: Tile, all: Pad[]) => {
    t.y.set(t.base);
    const span = (arr: Float64Array, lo: number, hi: number): [number, number] | null => {
      let a = 0;
      while (a < arr.length && arr[a] < lo) a++;
      let b = arr.length - 1;
      while (b >= 0 && arr[b] > hi) b--;
      return a <= b ? [a, b] : null;
    };
    const rects: [number, number, number, number][] = [];
    const mine: Pad[] = [];
    for (const p of all) {
      const r = reachOf(p);
      const xr = span(t.wx, r.minX, r.maxX);
      const zr = span(t.wz, r.minZ, r.maxZ);
      if (!xr || !zr) continue;
      rects.push([xr[0], xr[1], zr[0], zr[1]]);
      mine.push(p);
    }
    for (const [ax, bx, az, bz] of rects)
      for (let py = az; py <= bz; py++)
        for (let px = ax; px <= bx; px++) {
          const i = py * t.W + px;
          t.y[i] = padY(mine, t.wx[px], t.wz[py], t.base[i]);
        }
  };
  const allPads = () => [...pads.values()].flat();
  const repad = () => {
    const all = allPads();
    for (const t of order) applyPads(t, all);
  };
  const groundOf = (lat: number, lon: number, base: boolean) => {
    for (const t of order) {
      const y = sample(t, base ? t.base : t.y, lat, lon);
      if (y != null) return y;
    }
    return m.groundY(lat, lon);
  };
  // Where the town asked about the ground: the main thread checks that no
  // tile it had there was left out of the copy (towns.ts).
  const asked = { minX: Infinity, minZ: Infinity, maxX: -Infinity, maxZ: -Infinity };
  const groundY = (x: number, z: number, base: boolean) => {
    if (x < asked.minX) asked.minX = x;
    if (x > asked.maxX) asked.maxX = x;
    if (z < asked.minZ) asked.minZ = z;
    if (z > asked.maxZ) asked.maxZ = z;
    const lat = (z - z0) / perLat;
    const lon = (x - x0) / perLon;
    for (const t of order) {
      const y = sample(t, base ? t.base : t.y, lat, lon);
      if (y != null) return y * relief;
    }
    return m.groundY(lat, lon) * relief;
  };

  return {
    m,
    project: m.project,
    unproject: (x: number, z: number): [number, number] => [(z - z0) / perLat, (x - x0) / perLon],
    /**
     * The ground for the next town: the tiles near it (ids in groundOf's
     * order; their heights sent before or now), the pads standing and the relief.
     */
    set(o: { tiles: string[]; add: TileData[]; pads: [string, Pad[]][]; relief: number }) {
      for (const t of o.add) tiles.set(`${t.level}/${t.key}`, makeTile(t));
      order = o.tiles.map((id) => tiles.get(id)).filter((t): t is Tile => !!t);
      relief = o.relief;
      pads = new Map(o.pads);
      repad();
      asked.minX = asked.minZ = Infinity;
      asked.maxX = asked.maxZ = -Infinity;
    },
    /** Tiles the scene let go: dropped here too. */
    drop(ids: string[]) {
      for (const id of ids) tiles.delete(id);
    },
    has: (id: string) => tiles.has(id),
    /** scene.ts setPads: kept at full relief, `limit` from metres; the tiles levelled at once. */
    setPads(id: string, list: Pad[]) {
      const kept = list.map((p) => ({ ...p, y: p.y / relief, limit: m.yRift(p.limit) }));
      if (kept.length) pads.set(id, kept);
      else pads.delete(id);
      repad();
      return kept;
    },
    groundAt: (x: number, z: number) => groundY(x, z, false),
    baseGroundAt: (x: number, z: number) => groundY(x, z, true),
    waterAt: (x: number, z: number) => {
      const lat = (z - z0) / perLat;
      const lon = (x - x0) / perLon;
      return m.waterAt(m.heightAt(lat, lon), lat, lon);
    },
    groundOf,
    asked: () => ({ ...asked }),
    tileCount: () => tiles.size,
  };
}
export type TownGround = ReturnType<typeof townGround>;
