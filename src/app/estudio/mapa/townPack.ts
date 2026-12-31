// A built town as plain data for the hand-over from the towns' worker
// (towns.worker.ts packBuilt, towns.ts unpackBuiltSteps).
import * as THREE from "three";
import { METER, type ModelInstance } from "./models";
import type { Instance } from "./cities";
import { crowdData, crowdFromData, type CrowdData } from "./crowd";
import type { Pad } from "./pads";
import type { CityWall } from "./cityWalls";
import { seeded, surfaceOf, type Built, type Raised, type Street, type Taken, type Walker } from "./townData";

// --- A built town as plain data (the worker hands it over) ------------------
// Typed arrays for the many (model copies, blocks, the wall's mesh, the
// crowd), transferred without a copy; the main thread makes the copies
// from them a batch at a time (unpackBuiltSteps) and only uploads.

type GeometryData = { attributes: Record<string, { array: Float32Array; itemSize: number; normalized: boolean }>; index: Uint32Array | Uint16Array | null; sphere: [number, number, number, number] | null };
export type BuiltData = {
  id: string;
  paving: string;
  paved: boolean;
  center: [number, number];
  noWall: boolean;
  noYards: boolean;
  fieldsWithin?: boolean;
  round?: [number, number][];
  open?: "village" | "camp";
  razed: boolean;
  poly: [number, number][] | null;
  taken: Taken[];
  pads: Pad[];
  padsIn: Pad[];
  raised: Raised[];
  randomState: number;
  houses: [number, number][];
  walkHouses: [number, number][];
  streets: Street[];
  exits: Street[];
  paths: Street[];
  plazas: [number, number, number][];
  network: Built["network"];
  strings: string[];
  /** Model copies: kind (into strings), x y z, yaw, scale, stretch (NaN: none), tilt (NaN: none), flags (1 dynamic, 2 varied). */
  model: Int32Array;
  pos: Float64Array;
  yaw: Float64Array;
  scale: Float64Array;
  stretch: Float64Array;
  tilt: Float64Array;
  flags: Uint8Array;
  /** The looping clip of those who stay in one place (townFolk.ts): which copy, its name into strings, its start. */
  clips: [number, number, number][];
  modelOff: Built["modelOff"];
  /** Blocks: x z y w h d yaw kind (NaN: none) height slope tilt; part, colour and monument id into strings (-1: none). */
  blk: Float64Array;
  blkStr: Int32Array;
  blockOff: Built["blockOff"];
  wall: (Omit<CityWall, "geometry" | "occlusion"> & { geometry: GeometryData }) | null;
  wallModels: [number, number][];
  wallHouse: number;
  walkers: (Omit<Walker, "inst"> & { inst: number })[];
  crowd: CrowdData | null;
};

const geometryData = (g: THREE.BufferGeometry, transfer: ArrayBuffer[]): GeometryData => {
  const attributes: GeometryData["attributes"] = {};
  for (const [name, a] of Object.entries(g.attributes)) {
    const array = (a as THREE.BufferAttribute).array as Float32Array;
    attributes[name] = { array, itemSize: a.itemSize, normalized: a.normalized };
    transfer.push(array.buffer as ArrayBuffer);
  }
  const index = (g.index?.array as Uint32Array | Uint16Array | undefined) ?? null;
  if (index) transfer.push(index.buffer as ArrayBuffer);
  const s = g.boundingSphere;
  return { attributes, index, sphere: s ? [s.center.x, s.center.y, s.center.z, s.radius] : null };
};
export const geometryFrom = (d: GeometryData) => {
  const g = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(d.attributes)) g.setAttribute(name, new THREE.BufferAttribute(a.array, a.itemSize, a.normalized));
  if (d.index) g.setIndex(new THREE.BufferAttribute(d.index, 1));
  if (d.sphere) g.boundingSphere = new THREE.Sphere(new THREE.Vector3(d.sphere[0], d.sphere[1], d.sphere[2]), d.sphere[3]);
  return g;
};
export const packGeometry = geometryData;

/** A built town as plain data and the buffers to transfer with it. */
export function packBuilt(b: Built): { data: BuiltData; transfer: ArrayBuffer[] } {
  const transfer: ArrayBuffer[] = [];
  const strings: string[] = [];
  const ids = new Map<string, number>();
  const str = (t: string) => {
    let i = ids.get(t);
    if (i == null) {
      ids.set(t, (i = strings.length));
      strings.push(t);
    }
    return i;
  };
  const n = b.models.length;
  const model = new Int32Array(n);
  const pos = new Float64Array(n * 3);
  const yaw = new Float64Array(n);
  const scale = new Float64Array(n);
  const stretch = new Float64Array(n * 3).fill(NaN);
  const tilt = new Float64Array(n * 2).fill(NaN);
  const flags = new Uint8Array(n);
  const index = new Map<ModelInstance, number>();
  const clips: BuiltData["clips"] = [];
  b.models.forEach((m, i) => {
    index.set(m, i);
    model[i] = str(m.model);
    pos[i * 3] = m.position.x;
    pos[i * 3 + 1] = m.position.y;
    pos[i * 3 + 2] = m.position.z;
    yaw[i] = m.yaw;
    scale[i] = m.scale;
    if (m.stretch) stretch.set(m.stretch, i * 3);
    if (m.tilt) tilt.set(m.tilt, i * 2);
    if (m.clip) clips.push([i, str(m.clip.name), m.clip.start]);
    flags[i] = (m.dynamic ? 1 : 0) | (m.varied ? 2 : 0);
  });
  const k = b.blocks.length;
  const blk = new Float64Array(k * 11);
  const blkStr = new Int32Array(k * 3);
  b.blocks.forEach((q, i) => {
    blk.set([q.x, q.z, q.y, q.w, q.h, q.d, q.yaw, q.kind ?? NaN, q.monument?.height ?? NaN, q.monument?.slope ?? NaN, q.monument?.tilt ?? NaN], i * 11);
    blkStr[i * 3] = str(q.part);
    blkStr[i * 3 + 1] = str(q.color);
    // The outline rides with the id ("id@x,z,…").
    blkStr[i * 3 + 2] = q.monument ? str(q.monument.shape ? `${q.monument.id}@${q.monument.shape.join(",")}` : q.monument.id) : -1;
  });
  const { modelOff, blockOff } = b;
  transfer.push(model.buffer, pos.buffer, yaw.buffer, scale.buffer, stretch.buffer, tilt.buffer, flags.buffer, blk.buffer, blkStr.buffer, modelOff.buffer, blockOff.buffer);
  const of = (m: ModelInstance) => index.get(m) ?? -1;
  let crowd: CrowdData | null = null;
  if (b.crowd) {
    const c = crowdData(b.crowd, of);
    crowd = c.data;
    transfer.push(...c.transfer);
  }
  // (Its occlusion, a function, is done already: aAO is in the geometry.)
  const wall = b.wall ? (({ occlusion: _o, ...w }) => (void _o, { ...w, geometry: geometryData(b.wall!.geometry, transfer) }))(b.wall) : null;
  if (wall) for (const v of Object.values(wall.relief)) if (ArrayBuffer.isView(v)) transfer.push(v.buffer as ArrayBuffer);
  return {
    data: {
      id: b.id,
      paving: b.paving,
      paved: b.paved,
      center: b.center,
      noWall: b.noWall,
      noYards: b.noYards,
      fieldsWithin: b.fieldsWithin,
      round: b.round,
      open: b.open,
      razed: b.razed,
      poly: b.poly,
      taken: b.taken,
      pads: b.pads,
      padsIn: b.padsIn,
      raised: b.raised,
      randomState: b.randomState,
      houses: b.houses,
      walkHouses: b.walkHouses,
      streets: b.streets,
      exits: b.exits,
      paths: b.paths,
      plazas: b.plazas,
      network: b.network,
      strings,
      model,
      pos,
      yaw,
      scale,
      stretch,
      tilt,
      flags,
      clips,
      modelOff,
      blk,
      blkStr,
      blockOff,
      wall,
      wallModels: b.wallModels.map((w) => [of(w.inst), w.delay]),
      wallHouse: b.wallHouse ? of(b.wallHouse) : -1,
      walkers: b.walkers.map((w) => ({ ...w, inst: of(w.inst) })),
      crowd,
    },
    transfer: [...new Set(transfer)],
  };
}

/**
 * A town from a worker's data, made a batch of copies per step: the same
 * town as built here (its copies, blocks, wall, crowd and flocks), on this
 * thread's ground for what follows the ground later (surfaceAt).
 */
export function* unpackBuiltSteps(d: BuiltData, groundAt: (x: number, z: number) => number, townSeed: string): Generator<unknown, Built, undefined> {
  const S = d.strings;
  const n = d.model.length;
  const models: ModelInstance[] = new Array(n);
  for (let i = 0; i < n; i++) {
    if (i % 2048 === 2047) yield "unpack models";
    const position = new THREE.Vector3(d.pos[i * 3], d.pos[i * 3 + 1], d.pos[i * 3 + 2]);
    // What moves is read every frame, fifty thousand copies of it
    // (webgpu/models.ts update). Every field is there from the start, in one
    // order, so they are all one kind of object to the engine: with fields
    // added to some and not to others there were five kinds, and reading them
    // cost 0.7 ms a frame (measured 2026-12-23). Static copies reserve
    // their few optional fields too, including the tint added at handoff.
    const m: ModelInstance =
      d.flags[i] & 1
        ? { model: S[d.model[i]], slotA: -1, slotB: -1, position, yaw: d.yaw[i], scale: d.scale[i], stretch: undefined, varied: undefined, visible: undefined, dynamic: undefined, driven: undefined, ride: undefined, tilt: undefined, clip: undefined, tint: undefined, sail: undefined }
        : { model: S[d.model[i]], slotA: -1, slotB: -1, position, yaw: d.yaw[i], scale: d.scale[i], stretch: undefined, varied: undefined, tilt: undefined, clip: undefined, tint: undefined };
    if (!Number.isNaN(d.stretch[i * 3])) m.stretch = [d.stretch[i * 3], d.stretch[i * 3 + 1], d.stretch[i * 3 + 2]];
    if (!Number.isNaN(d.tilt[i * 2])) m.tilt = [d.tilt[i * 2], d.tilt[i * 2 + 1]];
    if (d.flags[i] & 1) m.dynamic = true;
    if (d.flags[i] & 2) m.varied = true;
    models[i] = m;
  }
  for (const [i, name, start] of d.clips) models[i].clip = { name: S[name], start };
  const k = d.blkStr.length / 3;
  const blocks: Instance[] = new Array(k);
  for (let i = 0; i < k; i++) {
    if (i % 4096 === 4095) yield "unpack blocks";
    const f = d.blk;
    const at = i * 11;
    const q: Instance = { part: S[d.blkStr[i * 3]], x: f[at], z: f[at + 1], y: f[at + 2], w: f[at + 3], h: f[at + 4], d: f[at + 5], yaw: f[at + 6], color: S[d.blkStr[i * 3 + 1]], kind: Number.isNaN(f[at + 7]) ? undefined : f[at + 7] };
    if (d.blkStr[i * 3 + 2] >= 0) {
      const [id, shape] = S[d.blkStr[i * 3 + 2]].split("@");
      q.monument = { id, height: f[at + 8], slope: f[at + 9], ...(Number.isNaN(f[at + 10]) ? {} : { tilt: f[at + 10] }), ...(shape ? { shape: shape.split(",").map(Number) } : {}) };
    }
    blocks[i] = q;
  }
  yield "unpack crowd";
  const random = seeded(townSeed, d.randomState);
  const crowd = d.crowd ? crowdFromData(d.crowd, models, random) : undefined;
  const wall: CityWall | null = d.wall ? { ...d.wall, geometry: geometryFrom(d.wall.geometry), occlusion: function* () {} } : null;
  return {
    paving: d.paving,
    paved: d.paved,
    padsIn: d.padsIn,
    raised: d.raised,
    randomState: d.randomState,
    noWall: d.noWall,
    noYards: d.noYards,
    fieldsWithin: d.fieldsWithin,
    round: d.round,
    taken: d.taken,
    surfaceAt: surfaceOf(d.raised, groundAt),
    pads: d.pads,
    exits: d.exits,
    paths: d.paths,
    plazas: d.plazas,
    network: d.network,
    open: d.open,
    razed: d.razed,
    id: d.id,
    modelOff: d.modelOff,
    blockOff: d.blockOff,
    key: "",
    epoch: 0,
    exact: true,
    center: d.center,
    models,
    blocks,
    wallHouse: d.wallHouse >= 0 ? models[d.wallHouse] : undefined,
    wall,
    wallModels: d.wallModels.map(([i, delay]) => ({ inst: models[i], delay })),
    walkers: d.walkers.map((w) => ({ ...w, inst: models[w.inst] })),
    houses: d.houses,
    walkHouses: d.walkHouses,
    streets: d.streets,
    poly: d.poly,
    crowd,
  };
}

/** The key a great building's geometry is kept under (monuments.ts makes it in metres). */
export const monumentKey = (k: Instance) => {
  const mo = k.monument!;
  return `${mo.id}|${(k.w / METER).toFixed(1)}|${(k.d / METER).toFixed(1)}|${mo.height}|${mo.slope.toFixed(1)}`;
};
