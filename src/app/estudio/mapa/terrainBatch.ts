// The terrain's pieces drawn together (plans/performance-assessment.md,
// package 2, #12b; WebGPU, `?terreno=lotes` while it is tried).
//
// Each terrain chunk used to be a THREE.LOD of meshes, one draw each, and
// three's per-draw work (bind groups, uniforms, the render object) was most
// of the ground's CPU time at street level (~0.8 ms for ~100 pieces in
// view). Here every piece of one material (the wide map, the detailed one,
// each streamed level) is an instance of one BatchedMesh: its levels of
// detail are geometries of the batch, and the level a piece shows is the
// geometry its instance draws. On WebGPU three draws a batch as one render
// object, a drawIndexed for each piece in view, so it costs about what one
// mesh costs. What the pieces did one by one they still do:
// - each chooses its level of detail as THREE.LOD did (the same distances
//   and hysteresis), from the camera, once a frame (`update`);
// - the ridge test hides a piece (`visible`: the instance is hidden);
// - `positions()` is the level drawn now (relative to `center`), for
//   drawnGround; it is a view into the batch's own array, so pads.ts
//   levelling it changes what is drawn (`changed()` sends it again);
// - the shadow twin is a second batch on layer 1 with the caster material,
//   sharing this one's geometry, instances and matrices, with its own draw
//   list (each shadow camera culls for itself).
// Streamed tiles reuse slots (instances). Only the level a piece draws is in
// the batch's buffers: geometries are kept by level and handed from piece to
// piece as they change level, and the buffers grow by a quarter when full (every
// level of every slot took +420 MB at street level). Their pictures are
// layers of texture arrays (`layers`, made for every slot at once with the
// level's first tile), the layer being the slot (= instance) number.
import * as THREE from "three";
import type { Chunk, ChunkLevel } from "./terrain";

type Box = { minX: number; maxX: number; minZ: number; maxZ: number; top: number };

/** A piece of ground in a batch: what scene.ts asks of a terrain chunk. */
export type TerrainPiece = {
  readonly center: THREE.Vector3;
  readonly box: Box;
  /** Shown (false: behind a ridge). */
  visible: boolean;
  /** In the scene (null once released), as Object3D.parent is. */
  readonly parent: object | null;
  /** The level drawn now, relative to `center`. */
  positions(): Float32Array | null;
  /** Its vertices were changed in place (pads.ts): send them again. */
  changed(): void;
  /** Lets it go (a streamed tile leaving). */
  release(): void;
  /** The slot: the layer of the batch's texture arrays. */
  readonly slot: number;
};

/**
 * How the ground is drawn on WebGPU when the page doesn't say
 * (`?terreno=lotes|mapas|piezas`): "lotes" every map and streamed level
 * batched, "mapas" only the wide and detailed maps, "piezas" a LOD each.
 *
 * "mapas" (2026-12-11, plans/performance-assessment.md #12b): within the
 * +30 MB of the pieces on the Mac and the phone proxy (buffers +14-22 MB:
 * the maps' pieces kept 16-bit indices), with fewer draws and less render
 * CPU at 1 km and the street on both. "lotes" saves more draws, and 115 MB
 * at street level on the Mac, but at 1 km takes +82 MB (Mac) and +43 MB
 * (phone): the streamed levels' texture arrays are made for every slot at
 * once, and their indices are 32-bit.
 */
export const terrainBatchDefault = (): "lotes" | "mapas" | "piezas" => "mapas";

/** A streamed level's pictures, one layer per slot (webgpu/ground.ts reads them by instance). */
export type TileLayers = { map: THREE.DataArrayTexture; kind: THREE.DataArrayTexture; normals: THREE.DataArrayTexture | null; size: number };

/** Terrain has plain xyz positions and no morph targets. Read them
 * directly to match Three's box centre and farthest vertex in two passes. */
export function terrainBounds(p: Float32Array) {
  const box = new THREE.Box3();
  const sphere = new THREE.Sphere();
  for (let i = 0; i < p.length; i += 3) {
    if (p[i] < box.min.x) box.min.x = p[i];
    if (p[i] > box.max.x) box.max.x = p[i];
    if (p[i + 1] < box.min.y) box.min.y = p[i + 1];
    if (p[i + 1] > box.max.y) box.max.y = p[i + 1];
    if (p[i + 2] < box.min.z) box.min.z = p[i + 2];
    if (p[i + 2] > box.max.z) box.max.z = p[i + 2];
  }
  box.getCenter(sphere.center);
  setRadius(p, sphere);
  return { box, sphere };
}

/** Pads only move vertices up and down. The box keeps its x and z centre. */
export function updateTerrainSphere(p: Float32Array, sphere: THREE.Sphere) {
  let low = Infinity, high = -Infinity;
  for (let i = 1; i < p.length; i += 3) {
    low = Math.min(low, p[i]);
    high = Math.max(high, p[i]);
  }
  sphere.center.y = (low + high) * 0.5;
  setRadius(p, sphere);
}

function setRadius(p: Float32Array, sphere: THREE.Sphere) {
  const { x, y, z } = sphere.center;
  let r2 = 0;
  for (let i = 0; i < p.length; i += 3) r2 = Math.max(r2, (p[i] - x) ** 2 + (p[i + 1] - y) ** 2 + (p[i + 2] - z) ** 2);
  sphere.radius = Math.sqrt(r2);
}

const boxOf = (chunk: Chunk): Box => {
  const p = chunk.levels[chunk.levels.length - 1].positions;
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, top = -Infinity;
  for (let i = 0; i < p.length; i += 3) {
    minX = Math.min(minX, p[i]);
    maxX = Math.max(maxX, p[i]);
    top = Math.max(top, p[i + 1]);
    minZ = Math.min(minZ, p[i + 2]);
    maxZ = Math.max(maxZ, p[i + 2]);
  }
  // The finest level has the peaks the coarse one steps over.
  const fine = chunk.levels[0].positions;
  for (let i = 1; i < fine.length; i += 3) top = Math.max(top, fine[i]);
  const [cx, cy, cz] = chunk.center;
  return { minX: cx + minX, maxX: cx + maxX, minZ: cz + minZ, maxZ: cz + maxZ, top: cy + top };
};

// A normal for the batch's vertices, all of them straight up. The ground's
// light is in its pictures, but three's batch shader
// turns each vertex's normal by its piece's matrix, and without the
// attribute every pipeline warned 'Vertex attribute "normal" not found'.
// Up and not zero: three moves the point it looks up in the shadow maps along
// the normal, made one long first, and a zero one gave no place at all: no
// ground outside the land of Israel's tiles had any shadow (until 2026-12-31).
// Four signed bytes a vertex (WebGPU strides are whole words: two would be
// padded, and three then changes the attribute's size), sent to the GPU once
// (makeGeometry); the levels' copies are views of one shared array.
const up = (normals: Int8Array<ArrayBuffer>) => {
  for (let i = 1; i < normals.length; i += 4) normals[i] = 127;
  return normals;
};
let upNormals = new Int8Array(0);
const normalsFor = (n: number) => {
  if (upNormals.length < n * 4) upNormals = up(new Int8Array(n * 4));
  return new THREE.BufferAttribute(upNormals.subarray(0, n * 4), 4, true);
};

const levelGeometry = (level: ChunkLevel) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(level.positions, 3));
  g.setAttribute("uv", new THREE.BufferAttribute(level.uvs, 2));
  g.setAttribute("normal", normalsFor(level.positions.length / 3));
  g.setIndex(new THREE.BufferAttribute(level.index, 1));
  return g;
};

// three's BatchedMesh keeps these as private fields; the twin shares them.
type Internals = {
  _geometryInfo: { vertexStart: number; vertexCount: number; boundingBox: unknown; boundingSphere: unknown }[];
  _instanceInfo: unknown[];
  _matricesTexture: THREE.DataTexture;
  _geometryInitialized: boolean;
  _geometryCount: number;
  _maxVertexCount: number;
  _maxIndexCount: number;
};

/**
 * One batch of terrain pieces. `slot`: room each piece keeps, per level (a
 * streamed tile's largest; without it, each piece exactly its own size and
 * no reuse). `slots`: instances at most (fixed: three can't resize a batch's
 * instance textures under a built material). `pictures`: the texture
 * arrays' layer size, for a streamed level.
 */
export function createTerrainBatch(o: {
  material: THREE.Material;
  caster?: THREE.Material | null;
  slots: number;
  /** Vertices and indices a streamed tile's levels take at most (a geometry kept for a level has this room, to be reused by any tile). */
  slot?: { vertices: number; indices: number }[];
  /** Every piece's levels together (the wide and detailed maps): the room to start from. */
  total?: { vertices: number; indices: number };
  /** Fraction of all map levels to reserve before the first flight. */
  initialFraction?: number;
  /** Was: all slots made at once (no growing), for checking. No longer used. */
  fixed?: boolean;
  pictures?: { size: number; normals: boolean; anisotropy: number };
}) {
  // Room to start with: one tile's levels, or a sixteenth of every map
  // piece's levels (most draw a coarse level); it grows by a quarter more
  // than it lacks when full (makeGeometry). Room is never given back (the
  // geometries a level no longer draws are kept for the next piece that does).
  const perSlot = o.slot ? o.slot.reduce((s, l) => ({ vertices: s.vertices + l.vertices, indices: s.indices + l.indices }), { vertices: 0, indices: 0 }) : null;
  const fraction = o.initialFraction ?? 1 / 16;
  const start = perSlot ?? { vertices: Math.ceil(o.total!.vertices * fraction), indices: Math.ceil(o.total!.indices * fraction) };
  const batch = new THREE.BatchedMesh(o.slots, start.vertices, start.indices, o.material);
  batch.frustumCulled = false;
  batch.perObjectFrustumCulled = true;
  // Front to back: the GPU skips what nearer ground hides.
  batch.sortObjects = true;
  const self = batch as unknown as Internals;

  let twin: THREE.BatchedMesh | null = null;
  let unshareTwin: (() => void) | null = null;
  // The twin reads the batch's own fields, always the current ones: the batch
  // gains geometries and replaces its geometry as tiles come (a copy went
  // stale, and the shadow pass then failed on a geometry it didn't know).
  const shareTwin = (t: THREE.BatchedMesh) => {
    const fields = ["geometry", "_geometryInfo", "_instanceInfo", "_matricesTexture", "_geometryInitialized", "_geometryCount", "_maxVertexCount", "_maxIndexCount"] as const;
    // BatchedMesh.dispose destroys its geometry and clears its matrices.
    // Give the caster its own resources back first, otherwise it tries
    // to dispose the main mesh's already cleared texture and cleanup stops.
    const own = Object.fromEntries(fields.map((f) => [f, Object.getOwnPropertyDescriptor(t, f)!]));
    unshareTwin = () => Object.defineProperties(t, own);
    for (const f of fields)
      Object.defineProperty(t, f, { get: () => (batch as unknown as Record<string, unknown>)[f], set: () => {}, configurable: true });
  };
  const makeTwin = () => {
    if (!o.caster || twin) return;
    twin = new THREE.BatchedMesh(o.slots, 1, 2, o.caster);
    twin.frustumCulled = false;
    twin.perObjectFrustumCulled = true;
    twin.sortObjects = false;
    twin.layers.set(1);
    twin.castShadow = true;
    shareTwin(twin);
    batch.add(twin);
  };

  // The texture arrays of a streamed level, grown with the slots.
  let layers: TileLayers | null = null;
  const makeLayers = (count: number, old: TileLayers | null): TileLayers | null => {
    const p = o.pictures;
    if (!p) return null;
    const S = p.size;
    const array = (channels: number, format: THREE.PixelFormat, srgb: boolean, before: THREE.DataArrayTexture | null | undefined) => {
      const data = new Uint8Array(S * S * channels * count);
      if (before) data.set((before.image.data as Uint8Array).subarray(0, Math.min(data.length, (before.image.data as Uint8Array).length)));
      const t = new THREE.DataArrayTexture(data, S, S, count);
      t.format = format;
      t.type = THREE.UnsignedByteType;
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.generateMipmaps = true;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.magFilter = THREE.LinearFilter;
      t.anisotropy = srgb ? p.anisotropy : 1;
      t.needsUpdate = true;
      before?.dispose();
      return t;
    };
    return {
      size: S,
      map: array(4, THREE.RGBAFormat, true, old?.map),
      kind: array(4, THREE.RGBAFormat, false, old?.kind),
      normals: p.normals ? array(2, THREE.RGFormat, false, old?.normals) : null,
    };
  };
  // All the slots' layers at once: a texture replaced under a built
  // material kept being read as the old one (the tiles drew blank once the
  // batch grew), so only the geometry grows.
  layers = makeLayers(o.slots, null);

  type Slot = TerrainPiece & {
    instance: number;
    /** Its levels, as the chunk has them (pads.ts levels them in place; `changed()` sends the drawn one again). */
    levels: ChunkLevel[];
    current: number;
    /** The geometry of the batch drawing it now, and the level that geometry holds (-1: none). */
    gid: number;
    glevel: number;
    attached: boolean;
    shown: boolean;
    center: THREE.Vector3;
    box: Box;
  };
  const slots: Slot[] = [];
  const free: Slot[] = [];
  const matrix = new THREE.Matrix4();

  // Only the level each piece draws is in the batch (it was every level of
  // every slot: +420 MB of buffers at street level, where most tiles draw a
  // coarse level). Geometries are kept by level for reuse: a piece that
  // changes level gives its geometry back and takes (or makes) one of its
  // new level, which is filled from the chunk's own arrays.
  type Kept = { id: number; vertices: number; indices: number };
  const kept = new Map<number, Kept[]>();
  const room = new Map<number, Kept>();
  // The normals of the batch's present buffer, all up from the start: later ones are not sent (makeGeometry).
  let filled: unknown = null;
  const fillNormals = () => {
    const normals = batch.geometry.getAttribute("normal") as THREE.BufferAttribute | undefined;
    if (normals && normals.array !== filled) filled = up(normals.array as Int8Array<ArrayBuffer>);
  };
  const reserveOf = (level: number, l: ChunkLevel) => ({ vertices: Math.max(l.positions.length / 3, o.slot?.[level]?.vertices ?? 0), indices: Math.max(l.index.length, o.slot?.[level]?.indices ?? 0) });
  // Where the next geometry goes (three's own counters, read through its fields).
  const next = () => {
    const s = batch as unknown as { _nextVertexStart: number; _nextIndexStart: number; _maxVertexCount: number; _maxIndexCount: number };
    return s;
  };
  // Plan the same increments as one piece at a time. Growing by a
  // quarter of a whole flight's needs left several extra MB unused.
  const planRoom = () => {
    const s = next();
    let v = s._nextVertexStart;
    let i = s._nextIndexStart;
    let vertices = s._maxVertexCount;
    let indices = s._maxIndexCount;
    return {
      add(r: { vertices: number; indices: number }) {
        v += r.vertices;
        i += r.indices;
        if (v > vertices || i > indices) {
          vertices = Math.ceil(Math.max(vertices, v * 1.25));
          indices = Math.ceil(Math.max(indices, i * 1.25));
        }
      },
      apply() {
        if (vertices > s._maxVertexCount || indices > s._maxIndexCount) batch.setGeometrySize(vertices, indices);
        fillNormals();
      },
    };
  };
  const makeGeometry = (level: number, l: ChunkLevel): Kept => {
    const r = reserveOf(level, l);
    // addGeometry already copies the arrays. Give it the bounds too
    // so only a reused slot has to be filled by hand.
    const geometry = levelGeometry(l);
    const bounds = boundsOf(l);
    geometry.boundingBox = bounds.box;
    geometry.boundingSphere = bounds.sphere;
    const id = batch.addGeometry(geometry, r.vertices, r.indices);
    // The normals copied in change nothing: no upload of the whole normal
    // buffer for them (three marks it all changed); a new buffer (the batch
    // grown) is filled here once, and sent whole when made.
    const normals = batch.geometry.getAttribute("normal") as THREE.BufferAttribute;
    fillNormals();
    normals.clearUpdateRanges();
    normals.addUpdateRange(0, 0);
    const k = { id, ...r };
    room.set(id, k);
    return k;
  };
  const reuse = (level: number, l: ChunkLevel): number => {
    const list = kept.get(level);
    const need = l.positions.length / 3;
    const at = list ? list.findIndex((k) => k.vertices >= need && k.indices >= l.index.length) : -1;
    if (at < 0) return -1;
    const id = list!.splice(at, 1)[0].id;
    fill(id, l);
    return id;
  };
  const takeGeometry = (level: number, l: ChunkLevel) => {
    const id = reuse(level, l);
    if (id >= 0) return id;
    const plan = planRoom();
    plan.add(reserveOf(level, l));
    plan.apply();
    return makeGeometry(level, l).id;
  };
  const giveBack = (s: Slot) => {
    if (s.gid < 0) return;
    const list = kept.get(s.glevel) ?? [];
    list.push(room.get(s.gid)!);
    kept.set(s.glevel, list);
    s.gid = -1;
    s.glevel = -1;
  };
  /** A level's vertices and indices into a geometry of the batch (typed-array copies: three's own copy goes value by value). */
  const fill = (id: number, l: ChunkLevel) => {
    const info = self._geometryInfo[id] as Internals["_geometryInfo"][number] & { indexStart: number; indexCount: number; start: number; count: number };
    const g = batch.geometry;
    const pos = g.getAttribute("position") as THREE.BufferAttribute;
    const uv = g.getAttribute("uv") as THREE.BufferAttribute;
    const index = g.getIndex()!;
    const v0 = info.vertexStart;
    const n = l.positions.length / 3;
    (pos.array as Float32Array).set(l.positions, v0 * 3);
    (uv.array as Float32Array).set(l.uvs, v0 * 2);
    const dst = index.array as Uint32Array | Uint16Array;
    const src = l.index;
    const i0 = info.indexStart;
    for (let i = 0; i < src.length; i++) dst[i0 + i] = v0 + src[i];
    pos.addUpdateRange(v0 * 3, n * 3);
    pos.needsUpdate = true;
    uv.addUpdateRange(v0 * 2, n * 2);
    uv.needsUpdate = true;
    index.addUpdateRange(i0, src.length);
    index.needsUpdate = true;
    info.vertexCount = n;
    info.indexCount = src.length;
    info.start = i0;
    info.count = src.length;
    // Its bounds from the level's own vertices, kept (three would walk the
    // index for them, twice, at every level change: ~400,000 reads for a
    // tile's finest level). The same box; the sphere round the box's centre.
    const b = boundsOf(l);
    info.boundingBox = b.box.clone();
    info.boundingSphere = b.sphere.clone();
    (batch as unknown as { _visibilityChanged: boolean })._visibilityChanged = true;
  };
  const bounds = new WeakMap<ChunkLevel, { box: THREE.Box3; sphere: THREE.Sphere }>();
  const boundsOf = (l: ChunkLevel) => {
    let b = bounds.get(l);
    if (b) return b;
    b = terrainBounds(l.positions);
    bounds.set(l, b);
    return b;
  };
  /** A piece draws this level now: its geometry in the batch. */
  const show = (s: Slot, level: number) => {
    if (s.gid >= 0 && s.glevel === level) return;
    giveBack(s);
    s.gid = takeGeometry(level, s.levels[level]);
    s.glevel = level;
    batch.setGeometryIdAt(s.instance, s.gid);
  };

  const newSlot = (): Slot => {
    const slot: Slot = {
      instance: -1,
      levels: [],
      current: 0,
      gid: -1,
      glevel: -1,
      attached: false,
      shown: true,
      center: new THREE.Vector3(),
      box: { minX: 0, maxX: 0, minZ: 0, maxZ: 0, top: 0 },
      get slot() {
        return this.instance;
      },
      get visible() {
        return this.shown;
      },
      set visible(v: boolean) {
        if (v === this.shown) return;
        this.shown = v;
        if (this.attached) batch.setVisibleAt(this.instance, v);
      },
      get parent() {
        return this.attached ? batch : null;
      },
      positions() {
        return this.attached ? this.levels[this.current]?.positions ?? null : null;
      },
      changed() {
        // Levelled by pads: every level's bounds again (when next drawn), the drawn one sent now.
        for (const l of this.levels) bounds.delete(l);
        if (this.attached && this.gid >= 0) fill(this.gid, this.levels[this.glevel]);
      },
      release() {
        if (!this.attached) return;
        this.attached = false;
        batch.setVisibleAt(this.instance, false);
        giveBack(this);
        // Only the batch's space is reused. The old tile can let its
        // positions go now, even if the camera stays outside Israel.
        this.levels = [];
        free.push(this);
      },
    };
    slots.push(slot);
    return slot;
  };

  /** Shows a chunk (a streamed tile: in a free slot). */
  const add = (chunk: Chunk, pictures?: { map: Uint8Array; kind: Uint8Array; normals?: Uint8Array | null }): TerrainPiece => {
    let slot = free.pop();
    const fresh = !slot;
    if (!slot) {
      if (slots.length >= o.slots) throw new Error("terrainBatch: no free slot");
      slot = newSlot();
    }
    slot.levels = chunk.levels;
    slot.center.set(...chunk.center);
    slot.box = boxOf(chunk);
    slot.current = chunk.levels.length - 1;
    // The coarsest level first, as THREE.LOD showed a new chunk; update() picks the right one.
    if (fresh) {
      slot.gid = takeGeometry(slot.current, slot.levels[slot.current]);
      slot.glevel = slot.current;
      makeTwin();
      slot.instance = batch.addInstance(slot.gid);
    } else show(slot, slot.current);
    batch.setMatrixAt(slot.instance, matrix.makeTranslation(slot.center));
    slot.attached = true;
    slot.shown = true;
    batch.setVisibleAt(slot.instance, true);
    if (layers && pictures) {
      const S = layers.size;
      const L = slot.instance;
      (layers.map.image.data as Uint8Array).set(pictures.map, L * S * S * 4);
      (layers.kind.image.data as Uint8Array).set(pictures.kind, L * S * S * 4);
      if (layers.normals && pictures.normals) (layers.normals.image.data as Uint8Array).set(pictures.normals, L * S * S * 2);
      for (const t of [layers.map, layers.kind, layers.normals]) {
        if (!t) continue;
        t.addLayerUpdate(L);
        t.needsUpdate = true;
      }
    }
    return slot;
  };

  const at = new THREE.Vector3();
  const changing: Slot[] = [];
  return {
    mesh: batch,
    /** The texture arrays of a streamed level. */
    layers: () => layers,
    add,
    /** The material, once the texture arrays it reads exist (a streamed level), and its shadow caster. */
    setMaterial(material: THREE.Material, caster: THREE.Material | null) {
      batch.material = material;
      o.caster = caster;
      if (twin && caster) twin.material = caster;
    },
    /** Each piece's level of detail for this camera (10 % hysteresis).
     *  Measured to the piece's own ground, not its centre: a streamed tile
     *  is kilometres wide, and towns, roads and people stand on the ground
     *  as sampled (terrain.ts FINE_STEPS), so the every-sample level must
     *  show wherever the camera is near any part of the tile. */
    update(camera: THREE.Camera) {
      at.setFromMatrixPosition(camera.matrixWorld);
      const zoom = (camera as THREE.PerspectiveCamera).zoom ?? 1;
      for (const s of slots) {
        if (!s.attached) continue;
        const dx = Math.max(s.box.minX - at.x, 0, at.x - s.box.maxX);
        const dz = Math.max(s.box.minZ - at.z, 0, at.z - s.box.maxZ);
        const dy = Math.max(at.y - s.box.top, 0);
        const d = Math.hypot(dx, dy, dz) / zoom;
        let level = 0;
        for (let i = 1; i < s.levels.length; i++) {
          let reach = s.levels[i].distance;
          if (i === s.current) reach -= reach * 0.1;
          if (d >= reach) level = i;
          else break;
        }
        if (level !== s.current) {
          giveBack(s);
          s.current = level;
          changing.push(s);
        }
      }
      if (!changing.length) return;
      // A flight can move dozens of pieces between levels in one frame.
      // Reuse all their old slots first, then grow the batch once. Each
      // resize copies every attribute and the full index buffer.
      const plan = planRoom();
      for (const s of changing) {
        const l = s.levels[s.current];
        s.gid = reuse(s.current, l);
        if (s.gid < 0) plan.add(reserveOf(s.current, l));
      }
      plan.apply();
      for (const s of changing) {
        if (s.gid < 0) s.gid = makeGeometry(s.current, s.levels[s.current]).id;
        s.glevel = s.current;
        batch.setGeometryIdAt(s.instance, s.gid);
      }
      changing.length = 0;
    },
    /** How many pieces are shown, of how many slots (for checking). */
    report: () => {
      const l = layers;
      // A layer with pictures has some colour in its middle row.
      const painted = (s: Slot) => {
        if (!l) return null;
        const S = l.size;
        const d = l.map.image.data as Uint8Array;
        const o = (s.instance * S * S + (S >> 1) * S) * 4;
        let sum = 0;
        for (let i = 0; i < S * 4; i++) sum += d[o + i];
        return sum > 0;
      };
      const on = slots.filter((s) => s.attached);
      const g = batch.geometry;
      return {
        slots: slots.length,
        geometries: room.size,
        vertices: (g.getAttribute("position") as THREE.BufferAttribute | undefined)?.count ?? 0,
        indices: g.getIndex()?.count ?? 0,
        index16: g.getIndex()?.array instanceof Uint16Array,
        attached: on.length,
        visible: on.filter((s) => s.shown).length,
        levels: on.map((s) => s.current).join(""),
        layers: l ? { depth: l.map.image.depth, version: l.map.version, painted: on.filter((s) => painted(s)).length } : null,
      };
    },
    dispose() {
      unshareTwin?.();
      twin?.dispose();
      batch.dispose();
      if (layers) for (const t of [layers.map, layers.kind, layers.normals]) t?.dispose();
    },
  };
}
export type TerrainBatch = ReturnType<typeof createTerrainBatch>;
