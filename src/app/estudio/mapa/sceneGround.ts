// The ground of the map's scene (scene.ts): the wide and detailed maps'
// chunks, the finer tiles streamed round the camera, the pads levelled under
// the great buildings, and the pieces hidden behind hills. Split out of
// scene.ts; it is built at the same point of createMapScene as before, so the
// scene's objects keep their order.
import * as THREE from "three";
import type { SceneLifetime } from "./sceneLifetime";
import { createTerrainBatch, terrainBatchDefault, terrainBounds, updateTerrainSphere, type TerrainBatch, type TerrainPiece } from "./terrainBatch";
import { readTile, tileKey, writeTile, type PaintedTile } from "./tileCache";
import { pictureTexture, normalTexture } from "./life";
import { FINE_STEPS, fineGround, fineTile, fetchHeights as fetchHeightsOff, type Chunk, type FineGround, type FineHeights, type FineRegion, type TerrainMeta } from "./terrain";
import { levelledBy, padTile, type Pad } from "./pads";
import { buildFineTileOff, fineTileMeshOff, type buildTerrainOff } from "./terrainPaint";
import { BUDGET } from "./memory";
import type { loadColors } from "./terrain";

type Built = Awaited<ReturnType<typeof buildTerrainOff>>;
type Terrain = Built["m"];
type Gpu = typeof import("./webgpu");
type Shadows = ReturnType<Gpu["createShadows"]>;
type Colors = Awaited<ReturnType<typeof loadColors>> | undefined;

// Also keep the loaded tiles in their grid. Looking up a point outside
// the camera's own tile used to try up to 104 height functions in turn.
export class GroundMap extends Map<string, FineGround> {
  private readonly region?: FineRegion;
  private readonly columns: number;
  private readonly cells: (FineGround | undefined)[] = [];

  constructor(region?: FineRegion) {
    super();
    this.region = region;
    this.columns = region ? Math.ceil((region.width - 1) / region.tile) : 0;
  }

  private index(key: string) {
    const [x, y] = key.split("-").map(Number);
    return y * this.columns + x;
  }

  set(key: string, g: FineGround) {
    this.cells[this.index(key)] = g;
    return super.set(key, g);
  }
  delete(key: string) {
    this.cells[this.index(key)] = undefined;
    return super.delete(key);
  }
  clear() {
    this.cells.length = 0;
    super.clear();
  }

  tileAt(lat: number, lon: number) {
    const r = this.region;
    if (!r || !this.size) return;
    // A tile starts on the centre of its first sample. Neighbours share
    // their last sample. At a seam follow the original insertion order and
    // let each tile's own rounding decide which ones include the point.
    const x = ((lon - r.lon[0]) / (r.lon[1] - r.lon[0])) * r.width - 0.5;
    const y = ((r.lat[1] - lat) / (r.lat[1] - r.lat[0])) * r.height - 0.5;
    const epsilon = 1e-8;
    if (x < -epsilon || y < -epsilon || x > r.width - 1 + epsilon || y > r.height - 1 + epsilon) return;
    const u = x / r.tile, v = y / r.tile;
    if (x >= r.width - 1 - epsilon || y >= r.height - 1 - epsilon || Math.abs(u - Math.round(u)) < epsilon || Math.abs(v - Math.round(v)) < epsilon) {
      for (const g of this.values()) if (g.baseAt(lat, lon) != null) return g;
      return;
    }
    return this.cells[Math.floor(v) * this.columns + Math.floor(u)];
  }
}

/**
 * The ground as drawn, read at a point: a loaded fine tile's own heights where
 * there is one, else the coarse maps'. `base`: the ground as the data has it,
 * before pads level it under great buildings (pads.ts).
 */
export function createGroundLookup(terrain: Terrain) {
  const fineGrounds = new GroundMap(terrain.meta.regions.fine);
  const ultraGrounds = new GroundMap(terrain.meta.regions.ultra);
  // A town asks thousands of times in a row about the same few tiles.
  let lastUltra: FineGround | null = null;
  let lastFine: FineGround | null = null;
  const groundOf = (lat: number, lon: number, base: boolean) => {
    if (lastUltra) {
      const y = base ? lastUltra.baseAt(lat, lon) : lastUltra.at(lat, lon);
      if (y != null) return y;
    }
    const ultra = ultraGrounds.tileAt(lat, lon);
    if (ultra) {
      const y = base ? ultra.baseAt(lat, lon) : ultra.at(lat, lon);
      if (y != null) {
        lastUltra = ultra;
        return y;
      }
    }
    if (lastFine) {
      const y = base ? lastFine.baseAt(lat, lon) : lastFine.at(lat, lon);
      if (y != null) return y;
    }
    const fine = fineGrounds.tileAt(lat, lon);
    if (fine) {
      const y = base ? fine.baseAt(lat, lon) : fine.at(lat, lon);
      if (y != null) {
        lastFine = fine;
        return y;
      }
    }
    return terrain.groundY(lat, lon);
  };
  /** groundOf once these pads are standing, whatever stands now. */
  const groundWith = (pads: Pad[]) => {
    const levelled = new Map<FineGround, (lat: number, lon: number) => number | null>();
    return (lat: number, lon: number) => {
      const g = ultraGrounds.tileAt(lat, lon) ?? fineGrounds.tileAt(lat, lon);
      if (!g) return terrain.groundY(lat, lon);
      let at = levelled.get(g);
      if (!at) levelled.set(g, (at = levelledBy(pads, g, terrain.project)));
      return at(lat, lon) ?? terrain.groundY(lat, lon);
    };
  };
  /** A tile let go: no longer the one asked first. */
  const forget = (g: FineGround) => {
    if (lastUltra === g) lastUltra = null;
    if (lastFine === g) lastFine = null;
  };
  return { fineGrounds, ultraGrounds, fineAhead: new Map<string, FineGround>(), ultraAhead: new Map<string, FineGround>(), groundOf, groundWith, forget };
}
export type GroundLookup = ReturnType<typeof createGroundLookup>;

export type SceneTerrainDeps = {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  controls: { target: THREE.Vector3 };
  params: URLSearchParams;
  gpu: Gpu;
  shadows: Shadows;
  built: Built;
  meta: TerrainMeta;
  terrain: Terrain;
  colors: { wide: Colors; detail: Colors; fine: Colors };
  textures: { wide: THREE.Texture; detail: THREE.Texture; wideKind: THREE.Texture; detailKind: THREE.Texture; wideNormals: THREE.Texture | null; detailNormals: THREE.Texture | null };
  /** The stand-ins the wide and detailed maps' meshes are built with. */
  wideMaterial: THREE.Material;
  detailMaterial: THREE.Material;
  own: SceneLifetime["own"];
  maxAnisotropy: () => number;
  grounds: GroundLookup;
  groundY: (lat: number, lon: number) => number;
  /** The relief factor now (scene.ts setRelief). */
  relief: () => number;
  isDisposed: () => boolean;
  requestRender: () => void;
  /** The drawn ground changed: the feet on hills' ground is made again. */
  bumpEpoch: () => void;
  /** After a burst of tiles came or went: what stands on the ground there follows it. */
  onGroundChanged: (areas: THREE.Box3[]) => void;
  /** After the pads moved: what else stands on the ground follows it. */
  onPadsMoved: (areas: THREE.Box3[]) => void;
};

export function createSceneTerrain(deps: SceneTerrainDeps) {
  const { scene, camera, controls, params, gpu, shadows, built, meta, terrain, own, maxAnisotropy, groundY, requestRender } = deps;
  const { x0, z0, perLat, perLon } = terrain.frame;
  const { wide: wideColors, detail: detailColors, fine: fineColors } = deps.colors;
  const { wide: wideTexture, detail: detailTexture, wideKind, detailKind, wideNormals, detailNormals } = deps.textures;
  const { wideMaterial, detailMaterial } = deps;
  // Level of detail: each chunk shows a finer mesh near the camera and a
  // coarser one far away, and chunks off screen aren't drawn at all. The
  // whole map at once used to be 1.2 million triangles on every frame.
  // Terrain chunks and their boxes: those behind a ridge, seen from low
  // down, are not drawn (see hideBehindHills).
  // (package 2) `?terreno=lotes`: on WebGPU the pieces of each map and level
  // are drawn together, one batch each (terrainBatch.ts); a piece stands in
  // for a LOD here.
  // [terrain batches hook, #12b] `?terreno=lotes|mapas|piezas` (mapas: only the wide and detailed maps batched); without it, terrainBatch.ts's default.
  const terreno = params.get("terreno") ?? terrainBatchDefault();
  const batched = terreno === "lotes" || terreno === "lotes-fijos" || terreno === "mapas";
  const batchedTiles = batched && terreno !== "mapas";
  const terrainBatches: TerrainBatch[] = [];
  const occluded = new Map<THREE.Object3D | TerrainPiece, { minX: number; maxX: number; minZ: number; maxZ: number; top: number }>();
  // The streamed tiles' LODs, levelled by the camera's distance to the tile
  // itself (updateTileLod), not to its centre as THREE.LOD does: a tile is
  // kilometres wide, and towns, roads and people stand on the ground as
  // sampled (terrain.ts FINE_STEPS), so the every-sample level must show
  // wherever the camera is near any part of the tile. With the centre, a
  // town at a tile's corner kept a coarser mesh that stood metres over the
  // sampled ground: houses buried to their roofs, guards in the ground.
  const tileLods = new Set<THREE.LOD>();
  // The parts of a fine tile that ultra tiles may cover (coveredCells): under
  // a loaded one its pixels are thrown away, so only what is left in sight
  // counts for its level. The tile under a street was drawn whole at its
  // finest, 131,000 triangles, for nothing.
  type Cell = { minX: number; maxX: number; minZ: number; maxZ: number; covered: () => boolean };
  const cellsOf = new WeakMap<THREE.LOD, Cell[]>();
  const updateTileLod = (lod: THREE.LOD) => {
    const box = occluded.get(lod);
    if (!box) return;
    const cam = camera.position;
    // Squares in local numbers, no call per cell: every tile asks each frame,
    // and what a call hands back is garbage (1.6 MB a second at a street).
    const cx = cam.x;
    const cz = cam.z;
    let flat = Infinity;
    const cells = cellsOf.get(lod);
    for (let i = 0, n = cells ? cells.length : 1; i < n; i++) {
      const b = cells ? cells[i] : box;
      if (!cells || !cells[i].covered()) {
        const dx = cx < b.minX ? b.minX - cx : cx > b.maxX ? cx - b.maxX : 0;
        const dz = cz < b.minZ ? b.minZ - cz : cz > b.maxZ ? cz - b.maxZ : 0;
        const q = dx * dx + dz * dz;
        if (q < flat) flat = q;
      }
    }
    const dy = Math.max(cam.y - box.top, 0);
    // (All of it covered: Infinity, its coarsest level.)
    const d = Math.sqrt(flat + dy * dy) / (camera.zoom ?? 1);
    const levels = lod.levels;
    const current = lod.getCurrentLevel();
    let level = 0;
    for (let i = 1; i < levels.length; i++) {
      let reach = levels[i].distance;
      if (i === current) reach -= reach * levels[i].hysteresis;
      if (d >= reach) level = i;
      else break;
    }
    // A fresh LOD has every level's mesh visible (three only sorts them out
    // in its own update): the first pass always applies the choice.
    if (level === current && lod.userData.levelled) return;
    lod.userData.levelled = true;
    for (let i = 0; i < levels.length; i++) levels[i].object.visible = i === level;
    (lod as unknown as { _currentLevel: number })._currentLevel = level;
  };
  /** The level a terrain piece draws now (positions relative to its centre). */
  const drawnOf = (o: THREE.Object3D | TerrainPiece): { p: ArrayLike<number>; center: THREE.Vector3; key: object } | null => {
    if ("positions" in o) {
      const p = o.positions();
      return p ? { p, center: o.center, key: p } : null;
    }
    const lod = o as THREE.LOD;
    const mesh = lod.levels[lod.getCurrentLevel()]?.object as THREE.Mesh | undefined;
    return mesh ? { p: mesh.geometry.getAttribute("position").array, center: lod.position, key: mesh } : null;
  };
  /**
   * The ground as it is drawn now around a point: the finest chunk there at
   * the level of detail it shows. Far from the camera a chunk is coarser than
   * the samples groundY reads, and in a valley its surface can stand metres
   * above them: what stands far off (Israel's camp, camp.ts) is set on this.
   * `key` changes when the chunk switches level.
   */
  const drawnGround = (x: number, z: number) => {
    let best: ReturnType<typeof drawnOf> = null;
    let bestCell = Infinity;
    for (const [o, b] of occluded) {
      if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ || !o.parent) continue;
      const drawn = drawnOf(o);
      if (!drawn) continue;
      const cell = Math.abs(drawn.p[3] - drawn.p[0]);
      if (cell < bestCell) {
        bestCell = cell;
        best = drawn;
      }
    }
    if (!best) return { key: null, at: (px: number, pz: number) => groundY((pz - z0) / perLat, (px - x0) / perLon) };
    const p = best.p;
    const [cx, cy, cz] = best.center.toArray();
    // The grid of the level: columns along the first row, rows down the first column.
    let cols = 1;
    while (cols * 3 + 2 < p.length && p[cols * 3 + 2] === p[2]) cols++;
    const dx = p[3] - p[0];
    // After the grid come the skirt's vertices, one for each edge vertex: 2 (cols + rows) - 4.
    const rows = Math.round((p.length / 3 - 2 * cols + 4) / (cols + 2));
    const dz = p[cols * 3 + 2] - p[2];
    const fallback = (px: number, pz: number) => groundY((pz - z0) / perLat, (px - x0) / perLon);
    const at = (px: number, pz: number) => {
      const u = (px - cx - p[0]) / dx;
      const v = (pz - cz - p[2]) / dz;
      const c = Math.floor(u);
      const r = Math.floor(v);
      if (c < 0 || r < 0 || c >= cols - 1 || r >= rows - 1) return fallback(px, pz);
      const fu = u - c;
      const fv = v - r;
      const y = (rr: number, cc: number) => p[(rr * cols + cc) * 3 + 1];
      // The two triangles of a cell (a c b, b c d).
      const h = fu + fv <= 1 ? y(r, c) + (y(r, c + 1) - y(r, c)) * fu + (y(r + 1, c) - y(r, c)) * fv : y(r + 1, c + 1) + (y(r + 1, c) - y(r + 1, c + 1)) * (1 - fu) + (y(r, c + 1) - y(r + 1, c + 1)) * (1 - fv);
      return (cy + h) * deps.relief();
    };
    return { key: best.key, at };
  };
  // The hills shade the valleys: each piece of ground casts through a twin
  // that only the shadow maps' cameras see (layer 1), with a material that
  // draws its shape and holes alone (webgpu/ground.ts `caster`).
  const addGroundCaster = (mesh: THREE.Mesh) => {
    const caster = (mesh.material as THREE.Material).userData.caster as THREE.Material | undefined;
    if (!shadows || !caster || mesh.children.length) return;
    const twin = new THREE.Mesh(mesh.geometry, caster);
    twin.layers.set(1);
    twin.castShadow = true;
    twin.frustumCulled = mesh.frustumCulled;
    mesh.add(twin);
  };
  // The ground is the dearest thing to paint, and houses, walls and plants
  // hide much of it near a town: drawn after every other solid thing, its
  // hidden pixels are thrown away before they are painted. The streamed
  // tiles first (nearest first), then the wide maps, which lie beyond them.
  const GROUND_ORDER = { tiles: 500, maps: 501 };
  // The shared index is separate from a geometry's vertex attributes.
  // Keep UV wrappers private: Three tracks them on each render object
  // and can destroy their buffers when a single tile leaves the scene.
  const tileIndices = new WeakMap<Uint16Array | Uint32Array, THREE.BufferAttribute>();
  const tileIndex = (array: Uint16Array | Uint32Array) => {
    let attribute = tileIndices.get(array);
    if (!attribute) {
      attribute = new THREE.BufferAttribute(array, 1);
      tileIndices.set(array, attribute);
    }
    return attribute;
  };
  const makeLod = (chunk: Chunk, material: THREE.Material, geometries: THREE.BufferGeometry[], tile = false) => {
    const lod = new THREE.LOD();
    lod.position.set(...chunk.center);
    let top = -Infinity;
    for (const level of chunk.levels) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.BufferAttribute(level.positions, 3));
      geometry.setAttribute("uv", new THREE.BufferAttribute(level.uvs, 2));
      geometry.setIndex(tile ? tileIndex(level.index) : new THREE.BufferAttribute(level.index, 1));
      const { sphere, box } = terrainBounds(level.positions);
      geometry.boundingSphere = sphere;
      if (level === chunk.levels[0]) top = box.max.y;
      geometries.push(geometry);
      // A little hysteresis, so a chunk on the edge of two levels doesn't flicker.
      const mesh = new THREE.Mesh(geometry, material);
      mesh.renderOrder = GROUND_ORDER.tiles;
      addGroundCaster(mesh);
      lod.addLevel(mesh, level.distance, 0.1);
    }
    lod.matrixAutoUpdate = false;
    lod.updateMatrix();
    // With shadows the levels are chosen for the camera before each frame
    // (render), not again for each shadow map's camera far above.
    if (shadows) lod.autoUpdate = false;
    // Its box (full relief), for hiding it when a ridge stands in between.
    const p = chunk.levels[chunk.levels.length - 1].positions;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < p.length; i += 3) {
      minX = Math.min(minX, p[i]);
      maxX = Math.max(maxX, p[i]);
      top = Math.max(top, p[i + 1]);
      minZ = Math.min(minZ, p[i + 2]);
      maxZ = Math.max(maxZ, p[i + 2]);
    }
    const [cx, cy, cz] = chunk.center;
    occluded.set(lod, { minX: cx + minX, maxX: cx + maxX, minZ: cz + minZ, maxZ: cz + maxZ, top: cy + top });
    return lod;
  };
  const terrainGeometries: THREE.BufferGeometry[] = [];
  const terrainGroup = new THREE.Group();
  scene.add(terrainGroup);
  if (!batched) for (const chunk of built.wideChunks) terrainGroup.add(makeLod(chunk, wideMaterial, terrainGeometries));
  if (!batched) for (const chunk of built.detailChunks) terrainGroup.add(makeLod(chunk, detailMaterial, terrainGeometries));
  own(...terrainGeometries);

  // --- Fine terrain, streamed -------------------------------------------------------
  // Near the camera, the land is drawn from finer heights, loaded tile by
  // tile as the view comes close and let go when it moves away: "fine" (~100 m,
  // Israel and the way out of Egypt) and closer still "ultra" (~30 m, the land
  // of Israel itself). A coarser map isn't drawn under a loaded finer tile:
  // a mask, one texel per tile, tells its shader where.
  type Level = {
    name: string;
    region: FineRegion;
    tilesX: number;
    tilesY: number;
    mask: THREE.DataTexture;
    maskData: Uint8Array;
    sampleAt: (col: number, row: number) => [number, number];
  };
  const levelOf = (name: string, region: FineRegion): Level => {
    const tilesX = Math.ceil((region.width - 1) / region.tile);
    const tilesY = Math.ceil((region.height - 1) / region.tile);
    const maskData = new Uint8Array(tilesX * tilesY);
    const mask = new THREE.DataTexture(maskData, tilesX, tilesY, THREE.RedFormat, THREE.UnsignedByteType);
    mask.magFilter = THREE.NearestFilter;
    mask.minFilter = THREE.NearestFilter;
    mask.needsUpdate = true;
    own(mask);
    const sampleAt = (col: number, row: number) =>
      terrain.project(
        region.lat[1] - ((row + 0.5) / region.height) * (region.lat[1] - region.lat[0]),
        region.lon[0] + ((col + 0.5) / region.width) * (region.lon[1] - region.lon[0])
      );
    return { name, region, tilesX, tilesY, mask, maskData, sampleAt };
  };
  const fine = meta.regions.fine;
  const fineLevel = levelOf("fine", fine);
  const ultraLevel = meta.regions.ultra ? levelOf("ultra", meta.regions.ultra) : null;
  /** A level's tiles as the ground material reads them: where it leaves a hole for the finer level's loaded tiles. */
  const holeMask = (level: Level) => {
    const origin = level.sampleAt(0, 0);
    const end = level.sampleAt(level.region.width - 1, level.region.height - 1);
    return {
      mask: level.mask,
      origin: new THREE.Vector2(...origin),
      step: new THREE.Vector2((end[0] - origin[0]) / (level.region.width - 1), (end[1] - origin[1]) / (level.region.height - 1)),
      size: new THREE.Vector2(level.region.width - 1, level.region.height - 1),
      tiles: new THREE.Vector2(level.tilesX, level.tilesY),
      tile: level.region.tile,
    };
  };
  // The ground's node materials in place of the stand-ins.
  const { lat, lon } = terrain.meta.regions.wide;
  const rim = { min: terrain.project(lat[1], lon[0]), max: terrain.project(lat[0], lon[1]), horizon: (scene.fog as THREE.Fog).color };
  const swap = new Map<THREE.Material, THREE.Material>([
    [wideMaterial, gpu.groundNodeMaterial({ rim, map: wideTexture, kind: wideKind, normals: wideNormals, photo: !!wideColors, hole: { min: [...terrain.hole.min], max: [...terrain.hole.max] }, shadow: shadows?.node })],
    [detailMaterial, gpu.groundNodeMaterial({ map: detailTexture, kind: detailKind, normals: detailNormals, photo: !!detailColors, under: holeMask(fineLevel), shadow: shadows?.node })],
  ]);
  const swapped: THREE.Mesh[] = [];
  terrainGroup.traverse((o) => {
    const mesh = o as THREE.Mesh;
    const next = mesh.isMesh && swap.get(mesh.material as THREE.Material);
    if (next) {
      mesh.material = next;
      swapped.push(mesh);
    }
  });
  for (const mesh of swapped) addGroundCaster(mesh);
  own(...swap.values());
  // (package 2) The wide and detailed maps' pieces, one batch each.
  if (batched)
    for (const [chunks, material] of [
      [built.wideChunks, swap.get(wideMaterial)!],
      [built.detailChunks, swap.get(detailMaterial)!],
    ] as const) {
      let vertices = 0;
      let indices = 0;
      for (const c of chunks)
        for (const l of c.levels) {
          vertices += l.positions.length / 3;
          indices += l.index.length;
        }
      // With shadows on, replacing the wide map's geometry on the first
      // descent leaves its pipeline compiling and the edges of the map
      // blank. That flight uses 53% of all its levels. Reserve a little
      // more here. The ordinary map and all streamed tiles grow on demand.
      const initialFraction = shadows && chunks === built.wideChunks ? 0.6 : undefined;
      const b = createTerrainBatch({ material, caster: shadows ? (material.userData.caster as THREE.Material) : null, slots: chunks.length, total: { vertices, indices }, initialFraction });
      for (const c of chunks) {
        const piece = b.add(c);
        occluded.set(piece, piece.box);
      }
      b.mesh.renderOrder = GROUND_ORDER.maps;
      terrainGroup.add(b.mesh);
      terrainBatches.push(b);
      own(b);
    }

  // When a fine tile comes or goes, what stands on the ground follows it
  // (once, after a burst of tiles).
  // Only the towns standing on the tiles that changed are built again: a
  // tile coming or going anywhere in view used to rebuild the towns by the
  // camera (~1.3 s at Jerusalén), about once a second while orbiting.
  let groundTimer = 0;
  // Grows as tiles come and go.
  let tilesVersion = 0;
  let changedAreas: THREE.Box3[] = [];
  const groundChanged = (area: THREE.Box3) => {
    // Releasing every tile on exit must not start another update.
    if (deps.isDisposed()) return;
    tilesVersion++;
    changedAreas.push(area);
    clearTimeout(groundTimer);
    groundTimer = window.setTimeout(() => {
      if (deps.isDisposed()) return;
      const areas = changedAreas;
      changedAreas = [];
      deps.onGroundChanged(areas);
      requestRender();
    }, 120);
  };
  // Where the camera is going (setBound), before it gets there: the tiles under
  // it are asked for at once. On a fresh page a story's cut came some 1.5 s
  // after it was known, its frames held while shaders were made.
  let bound: { x: number; z: number } | null = null;
  const BOUND_REACH = 0.4;
  const atBound = (box: THREE.Box3) => !!bound && bound.x + BOUND_REACH > box.min.x && bound.x - BOUND_REACH < box.max.x && bound.z + BOUND_REACH > box.min.z && bound.z - BOUND_REACH < box.max.z;
  let loading = 0;
  const PARALLEL = 3;
  const RETRIES = 6;

  type FineState = {
    center: THREE.Vector3;
    box: THREE.Box3;
    status: "idle" | "loading" | "ready";
    wanted: boolean;
    /** Failed loads in a row, and when it may be asked for again (loadTile). */
    failed?: number;
    retryAt?: number;
    retryTimer?: number;
    lod?: THREE.LOD;
    release?: () => void;
  };
  /**
   * One streamed level: tiles loaded within `load` units of the camera, let
   * go beyond `unload`, at most `max`; `grounds` gets each loaded tile's
   * heights; `under`: a finer level its tiles leave a hole for.
   */
  // --- Pads: the ground levelled under the great buildings (pads.ts) ------------
  // Set by the towns (in full relief); every loaded tile follows them.
  const padsByTown = new Map<string, Pad[]>();
  let allPads: Pad[] = [];
  let padKey = "";
  type Padded = { box: THREE.Box3; tile: ReturnType<typeof padTile>; geometries: THREE.BufferGeometry[]; piece?: TerrainPiece };
  const padTiles = new Map<string, Padded>();
  const movedPads = new Set<THREE.Box3>();
  const padOne = (t: Padded) => {
    if (!t.tile.apply(allPads)) return;
    movedPads.add(t.box);
    // A batched piece: its levels are views into the batch (terrainBatch.ts).
    t.piece?.changed();
    for (let i = 0; i < t.geometries.length; i++) {
      // A small footprint may miss every vertex at a coarser level.
      if (!t.tile.changed[i]) continue;
      const g = t.geometries[i];
      const position = g.getAttribute("position");
      position.needsUpdate = true;
      updateTerrainSphere(position.array as Float32Array, g.boundingSphere!);
    }
  };
  let othersTimer = 0;
  const updatePads = () => {
    deps.bumpEpoch();
    allPads = [...padsByTown.values()].flat();
    const key = allPads.map((p) => `${p.x.toFixed(6)},${p.z.toFixed(6)},${p.y.toFixed(6)},${p.hw.toFixed(6)},${p.hd.toFixed(6)},${p.limit.toFixed(6)}`).join(";");
    if (key === padKey) return;
    padKey = key;
    for (const t of padTiles.values()) padOne(t);
    // What else stands on the ground follows it (the towns have just been
    // built on it). Not the towns: they set the pads.
    clearTimeout(othersTimer);
    othersTimer = window.setTimeout(() => {
      if (deps.isDisposed()) return;
      deps.onPadsMoved([...movedPads]);
      movedPads.clear();
      requestRender();
    }, 150);
  };
  /** A tile's box cut by the finer level's tiles, and those touching it (the ground keeps a strip along an edge with no finer tile beyond: webgpu/ground.ts `keep`). */
  const coveredCells = (box: THREE.Box3, finer: Level): Cell[] => {
    const T = finer.region.tile;
    const [ox, oz] = finer.sampleAt(0, 0);
    const [ex, ez] = finer.sampleAt(T, T);
    const [w, h] = [ex - ox, ez - oz];
    const cells: Cell[] = [];
    for (let ty = Math.floor((box.min.z - oz) / h) - 1; ty <= Math.floor((box.max.z - oz) / h) + 1; ty++)
      for (let tx = Math.floor((box.min.x - ox) / w) - 1; tx <= Math.floor((box.max.x - ox) / w) + 1; tx++) {
        const inside = tx >= 0 && ty >= 0 && tx < finer.tilesX && ty < finer.tilesY;
        const i = ty * finer.tilesX + tx;
        // Cut to the tile (what touches it from outside: the edge itself).
        const clampX = (x: number) => Math.min(box.max.x, Math.max(box.min.x, x));
        const clampZ = (z: number) => Math.min(box.max.z, Math.max(box.min.z, z));
        cells.push({ minX: clampX(ox + tx * w), maxX: clampX(ox + (tx + 1) * w), minZ: clampZ(oz + ty * h), maxZ: clampZ(oz + (ty + 1) * h), covered: () => inside && finer.maskData[i] > 0 });
      }
    return cells;
  };
  // The streamed tiles' one material, made at once with a mesh of no size
  // that asks for its pipeline: it takes about a second to make on a fresh
  // page (asyncPipelines.ts leaves out what waits for it). Until it is there
  // a tile doesn't take the coarser map's place (its hole there, its heights
  // under people, plants and camera): the ground was white meanwhile, a hole,
  // or the coarser map seen from below by a camera set on the finer heights.
  const blank = [pictureTexture(new Uint8Array([90, 80, 60, 255]), 1, 1, { srgb: true, anisotropy: maxAnisotropy() }), pictureTexture(new Uint8Array([0, 0, 128, 255]), 1, 1, { srgb: false }), normalTexture(new Uint8Array([128, 128]), 1, 1)] as const;
  const tileMaterial: THREE.Material = gpu.groundNodeMaterial({ map: blank[0], kind: blank[1], normals: blank[2], photo: !!fineColors, shadow: shadows?.node, perTile: true });
  own(tileMaterial, ...blank);
  // (`?pipelines=frame`: made in the frame itself, nothing to wait for.)
  const synchronous = params.get("pipelines") === "frame";
  let tilesDrawable = batchedTiles || synchronous;
  /** The levels' tiles that wait to take their place, the coarser level first. */
  const settlers: (() => void)[] = [];
  const settleTiles = () => {
    if (tilesDrawable) for (const settle of settlers) settle();
  };
  if (!tilesDrawable) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(9), 3));
    g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(6), 2));
    g.setIndex(new THREE.BufferAttribute(new Uint16Array([0, 1, 2]), 1));
    const asks = new THREE.Mesh(g, tileMaterial);
    asks.frustumCulled = false;
    addGroundCaster(asks);
    terrainGroup.add(asks);
    own(g);
    tileMaterial.userData.drawnFirst = () => {
      if (deps.isDisposed()) return;
      terrainGroup.remove(asks);
      tilesDrawable = true;
      settleTiles();
      requestRender();
    };
  }
  /** `over`: the coarser streamed level, whose tiles come first: the ultra's alone would stand under the detailed map, which has no hole for it. */
  const createStream = (level: Level, opts: { load: number; unload: number; max: number; grounds: Map<string, FineGround>; under?: Level | null; over?: Level; ahead: Map<string, FineGround>; underneath?: (box: THREE.Box3) => void }) => {
    const region = level.region;
    const tiles = new Map<string, FineState>();
    for (const key of Object.keys(region.tiles)) {
      const { tx, ty, cols, rows } = fineTile(region, key);
      const a = level.sampleAt(tx * region.tile, ty * region.tile);
      const b = level.sampleAt(tx * region.tile + cols - 1, ty * region.tile + rows - 1);
      const box = new THREE.Box3(new THREE.Vector3(Math.min(a[0], b[0]), -1, Math.min(a[1], b[1])), new THREE.Vector3(Math.max(a[0], b[0]), 3, Math.max(a[1], b[1])));
      tiles.set(key, { center: box.getCenter(new THREE.Vector3()).setY(0), box, status: "idle", wanted: false });
    }
    const under = opts.under ? holeMask(opts.under) : null;
    // Heights of tiles let go lately, so coming back doesn't fetch them again.
    const heightsCache = new Map<string, Int16Array>();
    const fetchHeights = async (key: string) => {
      const cached = heightsCache.get(key);
      if (cached) {
        heightsCache.delete(key);
        heightsCache.set(key, cached);
        return cached;
      }
      const heights = await fetchHeightsOff(region.tiles[key], region.tile + 2);
      heightsCache.set(key, heights);
      if (heightsCache.size > opts.max) heightsCache.delete(heightsCache.keys().next().value!);
      return heights;
    };
    // (package 2) `?terreno=lotes`: the level's tiles in one batch, made with its first tile.
    let levelBatch: TerrainBatch | null = null;
    // A batch has its own shader for the level's texture arrays. Keep
    // the coarser terrain in place until that shader actually draws.
    let batchDrawable = !batchedTiles || synchronous;
    const tileBatch = () => {
      if (levelBatch) return levelBatch;
      // Room for a full tile at each level (terrain.ts patch: every
      // FINE_STEPS sample across, a skirt round the edge).
      const slot = FINE_STEPS.map((s) => {
        const n = Math.ceil(region.tile / s) + 1;
        const edge = 4 * n - 4;
        return { vertices: n * n + edge, indices: (n - 1) * (n - 1) * 6 + edge * 6 };
      });
      const b = createTerrainBatch({ material: new THREE.MeshBasicMaterial(), slots: opts.max + PARALLEL + 1, slot, fixed: params.get("terreno") === "lotes-fijos", pictures: { size: region.tile + 2, normals: true, anisotropy: maxAnisotropy() } });
      const layers = b.layers()!;
      const material = gpu.groundNodeMaterial({ map: layers.map, kind: layers.kind, normals: layers.normals, photo: !!fineColors, under: opts.under ? holeMask(opts.under) : null, shadow: shadows?.node, layers: () => b.layers() });
      b.setMaterial(material, shadows ? (material.userData.caster as THREE.Material) : null);
      if (!batchDrawable) material.userData.drawnFirst = () => {
        if (deps.isDisposed()) return;
        batchDrawable = true;
        settleTiles();
        requestRender();
      };
      b.mesh.renderOrder = GROUND_ORDER.tiles;
      terrainGroup.add(b.mesh);
      terrainBatches.push(b);
      own(b, material);
      return (levelBatch = b);
    };
    const setMask = (key: string, on: boolean) => {
      const { tx, ty } = fineTile(region, key);
      level.maskData[ty * level.tilesX + tx] = on ? 255 : 0;
      level.mask.needsUpdate = true;
    };
    // Tiles loaded that wait to take the coarser map's place, since when.
    const taking = new Map<string, { since: number; take: () => void }>();
    const queueTile = (key: string, state: FineState, ground: FineGround, lod?: THREE.LOD) => {
      opts.ahead.set(key, ground);
      taking.set(key, {
        since: performance.now(),
        take: () => {
          if (lod) terrainGroup.add(lod);
          opts.ahead.delete(key);
          opts.grounds.set(key, ground);
          setMask(key, true);
          groundChanged(state.box);
        },
      });
    };
    const { over } = opts;
    const overThere = new Set<number>();
    for (const key of over ? Object.keys(over.region.tiles) : []) {
      const { tx, ty } = fineTile(over!.region, key);
      overThere.add(ty * over!.tilesX + tx);
    }
    /** Whether the coarser level's tiles under this one have taken theirs (those there are). */
    const isOver = (box: THREE.Box3) => {
      if (!over) return true;
      const [ox, oz] = over.sampleAt(0, 0);
      const [ex, ez] = over.sampleAt(over.region.tile, over.region.tile);
      for (const fx of [0.02, 0.98])
        for (const fz of [0.02, 0.98]) {
          const tx = Math.floor((box.min.x + (box.max.x - box.min.x) * fx - ox) / (ex - ox));
          const ty = Math.floor((box.min.z + (box.max.z - box.min.z) * fz - oz) / (ez - oz));
          const i = ty * over.tilesX + tx;
          if (overThere.has(i) && !over.maskData[i]) return false;
        }
      return true;
    };
    settlers.push(() => {
      if (!batchDrawable) return;
      for (const [key, t] of taking)
        // (Not for ever: the coarser tile may have failed to load.)
        if (isOver(tiles.get(key)!.box) || performance.now() - t.since > 6000) {
          taking.delete(key);
          t.take();
        }
    });
    const isAway = (state: FineState) => camera.position.distanceTo(state.center) > opts.unload && !atBound(state.box);
    const loadTile = async (key: string, state: FineState) => {
      if (state.retryTimer !== undefined) clearTimeout(state.retryTimer);
      state.status = "loading";
      loading++;
      try {
        const heights = await fetchHeights(key);
        if (deps.isDisposed()) return;
        // Painting takes a few milliseconds: one tile per turn, so the map keeps moving.
        await new Promise((resolve) => setTimeout(resolve, 0));
        // Kept unless the camera has gone far away meanwhile (a fly-over).
        if (deps.isDisposed() || isAway(state)) {
          state.status = "idle";
          return;
        }
        // (package 2) Its pictures as painted before, kept in IndexedDB
        // (tileCache.ts), or painted now and kept for next time.
        const cacheKey = tileKey(region.tiles[key], !!fineColors);
        const cached = await readTile(cacheKey);
        if (deps.isDisposed() || isAway(state)) {
          state.status = "idle";
          return;
        }
        let pictures: PaintedTile;
        let chunk: Chunk;
        let own: FineHeights;
        if (cached) {
          pictures = cached;
          ({ chunk, ground: own } = await fineTileMeshOff(terrain, level.name as "fine" | "ultra", region, key, heights));
          if (deps.isDisposed() || isAway(state)) {
            state.status = "idle";
            return;
          }
        } else {
          // Painted in terrainPaint.ts's worker where it runs (several tiles
          // arriving together painted in one ~0.5 s frame on the main thread).
          const painted = await buildFineTileOff(terrain, level.name as "fine" | "ultra", region, key, heights, built.rivers, fineColors);
          if (deps.isDisposed() || isAway(state)) {
            state.status = "idle";
            return;
          }
          chunk = painted.chunk;
          own = painted.ground;
          pictures = { width: painted.width, height: painted.height, color: painted.color, kind: painted.kind, normals: painted.normals };
          void writeTile(cacheKey, pictures);
        }
        const { color, normals } = pictures;
        if (batchedTiles) {
          // (package 2) Into the level's batch: its pictures a layer of the
          // batch's texture arrays, its levels in a slot.
          const ground = fineGround(region, key, own);
          const piece = tileBatch().add(chunk, { map: color, kind: pictures.kind, normals });
          const padded: Padded = { box: state.box, tile: padTile(ground, chunk, terrain.project), geometries: [], piece };
          if (padded.tile.apply(allPads)) piece.changed();
          occluded.set(piece, piece.box);
          padTiles.set(`${level.name}/${key}`, padded);
          queueTile(key, state, ground);
          state.release = () => {
            taking.delete(key);
            opts.ahead.delete(key);
            piece.release();
            occluded.delete(piece);
            opts.grounds.delete(key);
            padTiles.delete(`${level.name}/${key}`);
            deps.grounds.forget(ground);
            groundChanged(state.box);
          };
          state.status = "ready";
          state.failed = 0;
          settleTiles();
          return;
        }
        const map = pictureTexture(color, pictures.width, pictures.height, { srgb: true, anisotropy: maxAnisotropy() });
        const kindMap = pictureTexture(pictures.kind, pictures.width, pictures.height, { srgb: false });
        const normalMap = normals ? normalTexture(normals, pictures.width, pictures.height) : null;
        const geometries: THREE.BufferGeometry[] = [];
        // Levelled under the great buildings already standing, before it is drawn.
        const ground = fineGround(region, key, own);
        const padded = { box: state.box, tile: padTile(ground, chunk, terrain.project), geometries };
        padded.tile.apply(allPads);
        const lod = makeLod(chunk, tileMaterial, geometries, true);
        // Each mesh, and its shadow twin, brings its own pictures and hole (groundNodeMaterial `perTile`).
        for (const l of lod.levels) l.object.traverse((o) => (o.userData.ground = { map, kind: kindMap, normals: normalMap, under }));
        // Levelled by distance to the tile itself (updateTileLod), never by three.
        lod.autoUpdate = false;
        tileLods.add(lod);
        if (opts.under) cellsOf.set(lod, coveredCells(state.box, opts.under));
        updateTileLod(lod);
        state.lod = lod;
        padTiles.set(`${level.name}/${key}`, padded);
        queueTile(key, state, ground, lod);
        state.release = () => {
          taking.delete(key);
          opts.ahead.delete(key);
          terrainGroup.remove(lod);
          occluded.delete(lod);
          tileLods.delete(lod);
          opts.grounds.delete(key);
          padTiles.delete(`${level.name}/${key}`);
          deps.grounds.forget(ground);
          groundChanged(state.box);
          for (const g of geometries) {
            // Three frees every attached buffer on dispose. Keep the shared
            // index alive for other tiles until the renderer drops the device.
            g.setIndex(null);
            g.dispose();
          }
          map.dispose();
          kindMap.dispose();
          normalMap?.dispose();
        };
        state.status = "ready";
        state.failed = 0;
        settleTiles();
      } catch (e) {
        if (deps.isDisposed()) return;
        // Offline and never saved, or a network hiccup: the coarser map
        // stays, and the tile is asked for again later and later (2 s to
        // 1 min), at most RETRIES times; one that isn't there, never again.
        // It was asked for again at once, without end.
        state.status = "idle";
        state.failed = /: 40[34]$/.test(String(e)) ? Infinity : (state.failed ?? 0) + 1;
        const wait = Math.min(60000, 1000 * 2 ** state.failed);
        state.retryAt = state.failed > RETRIES ? Infinity : performance.now() + wait;
        if (state.retryAt < Infinity) state.retryTimer = window.setTimeout(requestStream, wait + 50);
      } finally {
        loading--;
        if (!deps.isDisposed()) {
          scheduleStream(32);
          requestRender();
        }
      }
    };
    const unloadTile = (key: string, state: FineState) => {
      state.release?.();
      state.release = undefined;
      state.lod = undefined;
      state.status = "idle";
      setMask(key, false);
    };
    const ask = (key: string, state: FineState) => {
      if (state.status === "idle" && !(state.retryAt && performance.now() < state.retryAt)) loadTile(key, state);
    };
    // Tiles share their outermost samples: neighbours are not over each other.
    const EDGE = 0.01;
    return {
      stream(frustum: THREE.Frustum) {
        const near: [string, FineState, number][] = [];
        // forEach and one pass for the count: a [key, tile] pair for each of
        // the ~580 tiles, twice, was thrown away at every look round.
        let held = 0;
        tiles.forEach((state, key) => {
          const d = camera.position.distanceTo(state.center);
          const there = atBound(state.box);
          state.wanted = there || (d < opts.load && frustum.intersectsBox(state.box));
          if (state.wanted) near.push([key, state, there ? 0 : d]);
          else if (state.status === "ready" && d > opts.unload) unloadTile(key, state);
          if (state.status === "ready") held++;
        });
        near.sort((a, b) => a[2] - b[2]);
        // Over the budget: let go of the ones out of view first, then the
        // farthest. Farthest alone let go of tiles ahead of the camera while
        // nearer ones behind it stayed, so orbiting loaded the same tiles
        // again and again (~20 a second at Jerusalén from 1 km, each painted
        // anew: most of a frame's time on WebGPU, which also makes normals).
        if (held > opts.max) {
          [...tiles]
            .filter(([, st]) => st.status === "ready")
            .map(([key, st]) => [key, st, camera.position.distanceTo(st.center)] as const)
            .sort((a, b) => Number(a[1].wanted) - Number(b[1].wanted) || b[2] - a[2])
            .slice(0, held - opts.max)
            .forEach(([key, st]) => {
              st.wanted = false;
              unloadTile(key, st);
            });
          requestRender();
        }
        for (const [key, state] of near.slice(0, opts.max)) {
          if (loading >= PARALLEL) break;
          // The coarser tile under it first: this one waits for it to take its
          // place (isOver). Asked for last, it kept Jerusalén's fine ground
          // ready but unseen for 0.8 s.
          if (state.status === "idle") opts.underneath?.(state.box);
          if (loading >= PARALLEL) break;
          ask(key, state);
        }
      },
      /** Asks for the tiles over a box, whatever the view (stream lets go of them later). */
      askOver(box: THREE.Box3) {
        tiles.forEach((state, key) => {
          if (loading < PARALLEL && state.status === "idle" && state.box.max.x > box.min.x + EDGE && state.box.min.x < box.max.x - EDGE && state.box.max.z > box.min.z + EDGE && state.box.min.z < box.max.z - EDGE) ask(key, state);
        });
      },
      /** Whether tiles over this box are on their way: asked for, not yet made. */
      coming: (box: { minX: number; maxX: number; minZ: number; maxZ: number }) => {
        for (const st of tiles.values()) if (st.wanted && !st.failed && (st.status === "idle" || st.status === "loading") && st.box.max.x > box.minX && st.box.min.x < box.maxX && st.box.max.z > box.minZ && st.box.min.z < box.maxZ) return true;
        return false;
      },
      /** The network is back: what failed for lack of it is asked for again. */
      retry() {
        for (const state of tiles.values())
          if (state.failed && state.failed < Infinity) state.failed = state.retryAt = 0;
      },
      /** For checking: how many tiles, wanted, loading, ready, and the nearest. */
      report() {
        const list = [...tiles.values()];
        const nearest = Math.min(...list.map((t) => camera.position.distanceTo(t.center)));
        return { tiles: list.length, wanted: list.filter((t) => t.wanted).length, ready: list.filter((t) => t.status === "ready").length, nearest };
      },
      dispose() {
        for (const [key, state] of tiles) {
          if (state.retryTimer !== undefined) clearTimeout(state.retryTimer);
          if (state.status === "ready") unloadTile(key, state);
        }
      },
    };
  };
  // Fine within 160 km (a cell of the detailed map covers several pixels
  // from there); ultra within 25 km (a 30 m cell is about a pixel there).
  // Ultra tiles are ~7.7 km: some 33 lie within 25 km, so a budget of 24
  // let go of the ones behind the camera and loaded them again as it turned.
  // 40 keeps the whole ring around the camera once seen.
  // (memory.ts: fewer and nearer on phones and tablets.)
  const fineStream = createStream(fineLevel, { load: BUDGET.fineLoad, unload: BUDGET.fineUnload, max: BUDGET.fineTiles, grounds: deps.grounds.fineGrounds, ahead: deps.grounds.fineAhead, under: ultraLevel });
  const ultraStream = ultraLevel ? createStream(ultraLevel, { load: BUDGET.ultraLoad, unload: BUDGET.ultraUnload, max: BUDGET.ultraTiles, grounds: deps.grounds.ultraGrounds, ahead: deps.grounds.ultraAhead, over: fineLevel, underneath: (box) => fineStream.askOver(box) }) : null;
  const frustum = new THREE.Frustum();
  const viewProjection = new THREE.Matrix4();
  let streamTimer = 0;
  let streamDue = 0;
  // The tiles are streamed for the view as it is in clear weather: a storm's
  // or rain's fog pulls the far plane in, and the tiles past it were let go
  // and fetched again when it lifted, each regrounding the towns (a rebuild
  // of Jerusalén, ~1 s, at the start of every storm).
  let clearFar = 0;
  const streamCamera = new THREE.PerspectiveCamera();
  const stream = () => {
    clearTimeout(streamTimer);
    streamTimer = 0;
    if (deps.isDisposed()) return;
    settleTiles();
    streamCamera.copy(camera);
    if (clearFar * 1.02 > camera.far) {
      streamCamera.far = clearFar * 1.02;
      streamCamera.updateProjectionMatrix();
    }
    viewProjection.multiplyMatrices(streamCamera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(viewProjection);
    // The finest first: close in, it is what the eye sees.
    ultraStream?.stream(frustum);
    fineStream.stream(frustum);
  };
  // The camera polls every 120 ms. When a loading slot opens, refill
  // sooner so the worker doesn't sit idle between batches of three.
  const scheduleStream = (delay: number) => {
    const due = performance.now() + delay;
    if (streamTimer && streamDue <= due) return;
    clearTimeout(streamTimer);
    streamDue = due;
    streamTimer = window.setTimeout(stream, delay);
  };
  const requestStream = () => {
    if (!streamTimer) scheduleStream(120);
  };

  const backOnline = () => {
    fineStream.retry();
    ultraStream?.retry();
    requestStream();
  };
  window.addEventListener("online", backOnline);

  // Hiding what hills cover: seen from low down, a terrain chunk whose top
  // is hidden from the eye, all across it, by higher ground in between is
  // not drawn. A few height samples along each line are enough; checked a
  // few times a second while the view moves.
  // A quarter of the pieces a frame, in turn (all of them together every
  // 200 ms came as a spike), and on for a whole round after the view rests.
  let hideAt = 0;
  let hideLeft = 0;
  const hidePose = new THREE.Vector3(Infinity, 0, 0);
  const hideTarget = new THREE.Vector3();
  let hideKey = "";
  const eyeAt = new THREE.Vector3();
  const blocked = (qx: number, qy: number, qz: number) => {
    for (let k = 1; k <= 7; k++) {
      const t = k / 8;
      const x = eyeAt.x + (qx - eyeAt.x) * t;
      const z = eyeAt.z + (qz - eyeAt.z) * t;
      const y = eyeAt.y + (qy - eyeAt.y) * t;
      if (groundY((z - z0) / perLat, (x - x0) / perLon) > y + 0.002) return true;
    }
    return false;
  };
  /** How close a piece must be to be drawn whatever stands in between (5 km), and the points across it looked at. */
  const HIDE_BEYOND = 0.5;
  const HIDE_GRID = 4;
  const boxReach = (b: { minX: number; maxX: number; minZ: number; maxZ: number }, p: THREE.Vector3) =>
    Math.hypot(Math.max(b.minX - p.x, 0, p.x - b.maxX), Math.max(b.minZ - p.z, 0, p.z - b.maxZ));
  const hideBehindHills = (distance: number) => {
    // Pieces come and go, and the relief moves them: a round again.
    const key = `${occluded.size}|${tilesVersion}|${deps.relief()}`;
    if (key !== hideKey || !hidePose.equals(camera.position) || !hideTarget.equals(controls.target)) {
      hideKey = key;
      hidePose.copy(camera.position);
      hideTarget.copy(controls.target);
      hideLeft = occluded.size;
    }
    if (hideLeft <= 0) return;
    const share = Math.max(1, Math.ceil(occluded.size / 4));
    const from = hideAt >= occluded.size ? 0 : hideAt;
    const to = from + share;
    hideAt = to;
    hideLeft -= share;
    // Frames are drawn on demand: the round is finished whatever the view does.
    if (hideLeft > 0) requestRender();
    eyeAt.copy(camera.position);
    // Only worth it when looking across the land, not down on it.
    const across = (camera.position.y - controls.target.y) / distance < 0.5;
    let n = -1;
    for (const [lod, b] of occluded) {
      n++;
      if (!across) {
        lod.visible = true;
        continue;
      }
      // Never the ground around the eye or under what it looks at: a tile
      // is kilometres wide, its corners can lie behind a ridge while the
      // camera stands on it, and the coarser maps leave a hole under it
      // (the hill at Jerusalén gone, and the sky seen through).
      if (boxReach(b, eyeAt) < HIDE_BEYOND || boxReach(b, controls.target) < HIDE_BEYOND) {
        lod.visible = true;
        continue;
      }
      if (n < from || n >= to) continue;
      const top = b.top * deps.relief() + 0.001;
      let hidden = true;
      for (let i = 0; i <= HIDE_GRID && hidden; i++)
        for (let j = 0; j <= HIDE_GRID && hidden; j++)
          hidden = blocked(b.minX + ((b.maxX - b.minX) * i) / HIDE_GRID, top, b.minZ + ((b.maxZ - b.minZ) * j) / HIDE_GRID);
      lod.visible = !hidden;
    }
  };
  /** For ?depurar: the pieces hidden now, and how many of them lie round the eye or the target (should be none). */
  const hiddenReport = () => {
    let hidden = 0;
    let near = 0;
    for (const [lod, b] of occluded) {
      if (!lod.parent || lod.visible) continue;
      hidden++;
      if (boxReach(b, camera.position) < HIDE_BEYOND || boxReach(b, controls.target) < HIDE_BEYOND) near++;
    }
    return { pieces: occluded.size, hidden, near };
  };
  return {
    terrainGroup,
    terrainBatches,
    occluded,
    tileLods,
    updateTileLod,
    drawnOf,
    drawnGround,
    padsByTown,
    /** The pads standing now (all towns'), at full relief. */
    allPads: () => allPads,
    updatePads,
    fineStream,
    ultraStream,
    requestStream,
    /** The place the camera is on its way to (null: there, or nowhere): its tiles are asked for now and not let go. */
    setBound(at: { x: number; z: number } | null) {
      if (at?.x === bound?.x && at?.z === bound?.z) return;
      bound = at;
      if (at) stream();
    },
    /** Whether finer ground is on its way over a box: wanted by the view, not yet made. */
    coming: (box: { minX: number; maxX: number; minZ: number; maxZ: number }) => fineStream.coming(box) || !!ultraStream?.coming(box),
    /** The far plane of the view in clear weather: the tiles are streamed for it. */
    setClearFar: (far: number) => {
      clearFar = far;
    },
    hideBehindHills,
    hiddenReport,
    /** Stops the streaming and lets go of the tiles. */
    dispose() {
      clearTimeout(streamTimer);
      clearTimeout(groundTimer);
      clearTimeout(othersTimer);
      window.removeEventListener("online", backOnline);
      fineStream.dispose();
      ultraStream?.dispose();
    },
  };
}
