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
// Streamed tiles reuse slots: a slot keeps room for a full tile's levels,
// and the batch's geometry grows (×2) when all are taken. Their pictures
// are layers of texture arrays (`layers`, made for every slot at once with
// the level's first tile), the layer being the slot (= instance) number.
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

/** A streamed level's pictures, one layer per slot (webgpu/ground.ts reads them by instance). */
export type TileLayers = { map: THREE.DataArrayTexture; kind: THREE.DataArrayTexture; normals: THREE.DataArrayTexture | null; size: number };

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
  const [cx, cy, cz] = chunk.center;
  return { minX: cx + minX, maxX: cx + maxX, minZ: cz + minZ, maxZ: cz + maxZ, top: cy + top };
};

const levelGeometry = (level: ChunkLevel) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(level.positions, 3));
  g.setAttribute("uv", new THREE.BufferAttribute(level.uvs, 2));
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
  /** Vertices and indices each level of a slot keeps (streamed levels). */
  slot?: { vertices: number; indices: number }[];
  /** Total room when every piece is known at once (the wide and detailed maps). */
  total?: { vertices: number; indices: number };
  /** All slots made at once (no growing): for checking. */
  fixed?: boolean;
  pictures?: { size: number; normals: boolean; anisotropy: number };
}) {
  const growing = !!o.slot;
  const perSlot = o.slot ? o.slot.reduce((s, l) => ({ vertices: s.vertices + l.vertices, indices: s.indices + l.indices }), { vertices: 0, indices: 0 }) : null;
  let capacity = growing && !o.fixed ? Math.min(o.slots, 8) : o.slots;
  const room = () => (perSlot ? { vertices: perSlot.vertices * capacity, indices: perSlot.indices * capacity } : o.total!);
  const batch = new THREE.BatchedMesh(o.slots, room().vertices, room().indices, o.material);
  batch.frustumCulled = false;
  batch.perObjectFrustumCulled = true;
  // Front to back: the GPU skips what nearer ground hides.
  batch.sortObjects = true;
  const self = batch as unknown as Internals;

  let twin: THREE.BatchedMesh | null = null;
  // The twin reads the batch's own fields, always the current ones: the batch
  // gains geometries and replaces its geometry as tiles come (a copy went
  // stale, and the shadow pass then failed on a geometry it didn't know).
  const shareTwin = (t: THREE.BatchedMesh) => {
    const fields = ["geometry", "_geometryInfo", "_instanceInfo", "_matricesTexture", "_geometryInitialized", "_geometryCount", "_maxVertexCount", "_maxIndexCount"] as const;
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
    // Its own matrices texture is never read: the batch's is shared.
    (twin as unknown as Internals)._matricesTexture.dispose();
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
    geometries: number[];
    instance: number;
    levels: ChunkLevel[];
    current: number;
    attached: boolean;
    shown: boolean;
    center: THREE.Vector3;
    box: Box;
  };
  const slots: Slot[] = [];
  const free: Slot[] = [];
  const matrix = new THREE.Matrix4();

  // The batch's position array changed (it grew): every slot's views follow.
  const repoint = () => {
    const pos = batch.geometry.getAttribute("position").array as Float32Array;
    for (const s of slots)
      s.geometries.forEach((g, i) => {
        const info = self._geometryInfo[g];
        if (s.levels[i]) s.levels[i].positions = pos.subarray(info.vertexStart * 3, (info.vertexStart + info.vertexCount) * 3);
      });
  };
  const grow = () => {
    capacity = Math.min(o.slots, capacity * 2);
    const r = room();
    batch.setGeometrySize(r.vertices, r.indices);
    repoint();
  };

  const newSlot = (chunk: Chunk): Slot => {
    const geometries = chunk.levels.map((level, i) => {
      const g = levelGeometry(level);
      const id = batch.addGeometry(g, o.slot ? o.slot[i].vertices : -1, o.slot ? o.slot[i].indices : -1);
      return id;
    });
    makeTwin();
    const instance = batch.addInstance(geometries[geometries.length - 1]);
    const slot: Slot = {
      geometries,
      instance,
      levels: [],
      current: geometries.length - 1,
      attached: false,
      shown: true,
      center: new THREE.Vector3(),
      box: { minX: 0, maxX: 0, minZ: 0, maxZ: 0, top: 0 },
      slot: instance,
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
        const attr = batch.geometry.getAttribute("position") as THREE.BufferAttribute;
        for (const g of this.geometries) {
          const info = self._geometryInfo[g];
          attr.addUpdateRange(info.vertexStart * 3, info.vertexCount * 3);
          info.boundingBox = null;
          info.boundingSphere = null;
        }
        attr.needsUpdate = true;
      },
      release() {
        if (!this.attached) return;
        this.attached = false;
        batch.setVisibleAt(this.instance, false);
        free.push(this);
      },
    };
    slots.push(slot);
    return slot;
  };

  /** Shows a chunk (a streamed tile: in a free slot, its levels copied in). */
  const add = (chunk: Chunk, pictures?: { map: Uint8Array; kind: Uint8Array; normals?: Uint8Array | null }): TerrainPiece => {
    let slot = growing ? free.pop() : undefined;
    if (slot) {
      chunk.levels.forEach((level, i) => batch.setGeometryAt(slot!.geometries[i], levelGeometry(level)));
    } else {
      if (growing && slots.length >= capacity) {
        if (capacity >= o.slots) throw new Error("terrainBatch: no free slot");
        grow();
      }
      slot = newSlot(chunk);
    }
    // The levels from now on are views into the batch's array: pads level
    // them in place and drawnGround reads what is drawn.
    const pos = batch.geometry.getAttribute("position").array as Float32Array;
    slot.levels = chunk.levels.map((level, i) => {
      const info = self._geometryInfo[slot!.geometries[i]];
      level.positions = pos.subarray(info.vertexStart * 3, (info.vertexStart + info.vertexCount) * 3);
      return level;
    });
    slot.center.set(...chunk.center);
    slot.box = boxOf(chunk);
    slot.current = chunk.levels.length - 1;
    batch.setGeometryIdAt(slot.instance, slot.geometries[slot.current]);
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
    /** Each piece's level of detail for this camera (as THREE.LOD chose it, 10 % hysteresis). */
    update(camera: THREE.Camera) {
      at.setFromMatrixPosition(camera.matrixWorld);
      const zoom = (camera as THREE.PerspectiveCamera).zoom ?? 1;
      for (const s of slots) {
        if (!s.attached) continue;
        const d = Math.hypot(at.x - s.center.x, at.y, at.z - s.center.z) / zoom;
        let level = 0;
        for (let i = 1; i < s.levels.length; i++) {
          let reach = s.levels[i].distance;
          if (i === s.current) reach -= reach * 0.1;
          if (d >= reach) level = i;
          else break;
        }
        if (level !== s.current) {
          s.current = level;
          batch.setGeometryIdAt(s.instance, s.geometries[level]);
        }
      }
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
      return {
        slots: slots.length,
        capacity,
        attached: on.length,
        visible: on.filter((s) => s.shown).length,
        levels: on.map((s) => s.current).join(""),
        layers: l ? { depth: l.map.image.depth, version: l.map.version, painted: on.filter((s) => painted(s)).length } : null,
      };
    },
    dispose() {
      batch.dispose();
      twin?.dispose();
      if (layers) for (const t of [layers.map, layers.kind, layers.normals]) t?.dispose();
    },
  };
}
export type TerrainBatch = ReturnType<typeof createTerrainBatch>;
