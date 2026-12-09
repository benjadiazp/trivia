// Towns at their real size (src/data/towns.json, built from the research in
// plans/research/jerusalem.json): the walls traced from the JW maps for each
// era, their gates and towers, the temple and the other buildings where the
// maps put them and in their measures, pools, and houses filling the rest.
// Buildings with a model (temples, altars, towers, gates, Rahab's house) use
// it; the others are stone blocks with the facade shader. Shown when the
// camera comes close; from afar the small town of cities.ts stands in.
import * as THREE from "three";
import townData from "@/data/towns.json";
import { KIND, createBlockLayer, type Instance } from "./cities";
import { METER, MODELS, type ModelInstance } from "./models";

type LatLon = [number, number];
type Building = {
  id: string;
  name: string;
  lat: number;
  lon: number;
  w: number;
  d: number;
  h: number;
  yaw: number;
  model?: string;
  fit?: boolean;
  flat?: boolean;
  /** Other buildings inside it stand on its top. */
  platform?: boolean;
  ruin?: boolean;
  from?: number;
  until?: number;
};
type Era = {
  id: string;
  from: number;
  until: number;
  razed?: boolean;
  walls: LatLon[];
  inner: { name: string; path: LatLon[]; from?: number }[];
  gates: { name: string; lat: number; lon: number }[];
  wallHouse?: { lat: number; lon: number };
  buildings: Building[];
  water: { id: string; name: string; lat: number; lon: number; w: number; d: number }[];
};
const TOWNS = (townData as unknown as { towns: { id: string; eras: Era[] }[] }).towns;

export const REAL_TOWNS = new Set(TOWNS.map((t) => t.id));

export type TownContext = {
  scene: THREE.Scene;
  project: (lat: number, lon: number) => [number, number];
  /** Ground height (world units, current relief) at a world position. */
  groundAt: (x: number, z: number) => number;
  /** Where each town is (its place on the map). */
  centerOf: (id: string) => LatLon | undefined;
};

/** A small random generator, so a town is always built the same way. */
const seeded = (text: string) => {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)) >>> 0) / 4294967296;
};

const inside = (x: number, z: number, poly: [number, number][]) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i];
    const [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
};
const distToSegment = (x: number, z: number, [x0, z0]: [number, number], [x1, z1]: [number, number]) => {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const t = Math.max(0, Math.min(1, ((x - x0) * dx + (z - z0) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - x0 - dx * t, z - z0 - dz * t);
};

// The research gives a bearing (degrees from north, clockwise) for where a
// front faces; models face +Z, and north is -Z on the map.
const yawOfBearing = (deg: number) => Math.PI - (deg * Math.PI) / 180;

/** One town in one era: its model copies and its blocks (built on the current ground). */
type Walker = { inst: ModelInstance; heading: number; speed: number; poly: [number, number][] | null; home: [number, number]; range: number; wait: number };
type Built = { models: ModelInstance[]; blocks: Instance[]; wallHouse?: ModelInstance; wallPieces: ModelInstance[]; walkers: Walker[]; houses: [number, number][] };

function buildEra(townId: string, era: Era, year: number, ctx: TownContext): Built {
  const random = seeded(`${townId}/${era.id}`);
  const models: ModelInstance[] = [];
  const blocks: Instance[] = [];
  const wallPieces: ModelInstance[] = [];
  let wallHouse: ModelInstance | undefined;
  // Platforms (the temple mount): what stands inside them stands on their top.
  const platforms: { x: number; z: number; w: number; d: number; yaw: number; top: number }[] = [];
  const ground = (x: number, z: number) => {
    let y = ctx.groundAt(x, z);
    for (const p of platforms) {
      const dx = x - p.x;
      const dz = z - p.z;
      const lx = dx * Math.cos(p.yaw) - dz * Math.sin(p.yaw);
      const lz = dx * Math.sin(p.yaw) + dz * Math.cos(p.yaw);
      if (Math.abs(lx) < p.w / 2 && Math.abs(lz) < p.d / 2) y = Math.max(y, p.top);
    }
    return y;
  };
  const model = (id: string, x: number, z: number, yaw: number, scale = 1, stretch?: [number, number, number]) => {
    const inst: ModelInstance = { model: id, position: new THREE.Vector3(x, ground(x, z), z), yaw, scale, stretch };
    models.push(inst);
    return inst;
  };
  const exists = (b: { from?: number; until?: number }) => (b.from == null || year >= b.from) && (b.until == null || year < b.until);
  const poly = era.walls.length ? era.walls.map(([lat, lon]) => ctx.project(lat, lon)) : null;
  const [cx, cz] = poly
    ? [poly.reduce((a, p) => a + p[0], 0) / poly.length, poly.reduce((a, p) => a + p[1], 0) / poly.length]
    : ctx.project(...(ctx.centerOf(townId) ?? [0, 0]));

  // A wall along a line, in pieces of about one model's length; towers at the corners.
  const sectionLength = MODELS["wall-section"].meters[0];
  const wallAlong = (points: [number, number][], closed: boolean, gates: [number, number][] = [], house?: [number, number]) => {
    const pieces: { x: number; z: number; len: number; yaw: number; corner: boolean }[] = [];
    const n = closed ? points.length : points.length - 1;
    for (let i = 0; i < n; i++) {
      const [x0, z0] = points[i];
      const [x1, z1] = points[(i + 1) % points.length];
      const len = Math.hypot(x1 - x0, z1 - z0);
      const k = Math.max(1, Math.round(len / (sectionLength * METER)));
      for (let j = 0; j < k; j++) {
        const t = (j + 0.5) / k;
        pieces.push({ x: x0 + (x1 - x0) * t, z: z0 + (z1 - z0) * t, len: len / k, yaw: -Math.atan2(z1 - z0, x1 - x0), corner: j === 0 });
      }
    }
    if (!pieces.length) return;
    const nearest = ([x, z]: [number, number]) =>
      pieces.reduce((best, p, i) => (Math.hypot(p.x - x, p.z - z) < Math.hypot(pieces[best].x - x, pieces[best].z - z) ? i : best), 0);
    const gateSet = new Set(gates.map(nearest));
    const houseAt = house ? nearest(house) : -1;
    const outward = (x: number, z: number) => Math.atan2(x - cx, z - cz);
    pieces.forEach((p, i) => {
      if (gateSet.has(i)) wallPieces.push(model("city-gate", p.x, p.z, outward(p.x, p.z)));
      else if (i === houseAt) wallPieces.push((wallHouse = model("rahab-house", p.x, p.z, outward(p.x, p.z))));
      else {
        wallPieces.push(model("wall-section", p.x, p.z, p.yaw, 1, [p.len / METER / sectionLength, 1, 1]));
        if (p.corner && !gateSet.has(i - 1)) wallPieces.push(model("wall-tower", p.x, p.z, p.yaw));
      }
    });
  };
  if (poly) {
    wallAlong(
      poly,
      true,
      era.gates.map((g) => ctx.project(g.lat, g.lon)),
      era.wallHouse ? ctx.project(era.wallHouse.lat, era.wallHouse.lon) : undefined
    );
  }
  for (const w of era.inner) if (exists(w)) wallAlong(w.path.map(([lat, lon]) => ctx.project(lat, lon)), false);

  // The buildings, where and as large as the maps show them.
  const taken: { x: number; z: number; r: number }[] = [];
  for (const b of [...era.buildings].sort((a, c) => Number(!!c.platform) - Number(!!a.platform))) {
    if (!exists(b)) continue;
    const [x, z] = ctx.project(b.lat, b.lon);
    const yaw = yawOfBearing(b.yaw);
    taken.push({ x, z, r: (Math.hypot(b.w, b.d) / 2) * METER });
    if (b.model) {
      const m = MODELS[b.model].meters;
      // Fitted: as wide and deep as the maps say, as tall as the text says.
      const stretch: [number, number, number] | undefined = b.fit ? [b.w / m[0], (b.h || m[1]) / m[1], b.d / m[2]] : undefined;
      model(b.model, x, z, yaw, 1, stretch);
      continue;
    }
    // On a slope a building stands on a base: from the lowest corner up.
    const corners = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([sx, sz]) => {
      const lx = (sx * b.w * METER) / 2;
      const lz = (sz * b.d * METER) / 2;
      return ground(x + lx * Math.cos(yaw) + lz * Math.sin(yaw), z - lx * Math.sin(yaw) + lz * Math.cos(yaw));
    });
    const low = Math.min(...corners);
    const high = Math.max(...corners);
    const h = (b.flat ? 0.6 : b.ruin ? Math.min(b.h, 3) : b.h) * METER + (high - low);
    if (b.platform) platforms.push({ x, z, w: b.w * METER, d: b.d * METER, yaw, top: low + h - 0.5 * METER });
    blocks.push({
      part: "box",
      x,
      z,
      y: low - 0.5 * METER,
      w: b.w * METER,
      h,
      d: b.d * METER,
      yaw,
      color: b.ruin ? "#8f8170" : b.flat ? "#d9d1c0" : "#e6dfcf",
      kind: b.flat ? KIND.plain : b.ruin ? KIND.wall : KIND.ashlar,
    });
  }
  for (const w of era.water) {
    const [x, z] = ctx.project(w.lat, w.lon);
    taken.push({ x, z, r: (Math.hypot(w.w, w.d) / 2) * METER });
    blocks.push({ part: "box", x, z, y: ground(x, z) - 0.4 * METER, w: w.w * METER, h: 0.6 * METER, d: w.d * METER, yaw: 0, color: "#3f7f95" });
  }

  // Houses fill the rest: not on the walls, nor on the buildings, nor on each other.
  if (poly && !era.razed) {
    const house = MODELS["house-israelite"].meters;
    const size = (Math.max(house[0], house[2]) + 2.5) * METER;
    const area = Math.abs(poly.reduce((a, [x, z], i) => a + x * poly[(i + 1) % poly.length][1] - poly[(i + 1) % poly.length][0] * z, 0) / 2);
    // Houses close together, as in the towns of the time; a big city a
    // little less dense, so it stays light enough for a TV.
    const perHectare = area > (300 * METER) ** 2 ? 26 : 60;
    const want = Math.round((area / (100 * METER) ** 2) * perHectare);
    const xs = poly.map((p) => p[0]);
    const zs = poly.map((p) => p[1]);
    const [minX, maxX, minZ, maxZ] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
    const walls: [number, number][][] = [poly, ...era.inner.filter(exists).map((w) => w.path.map(([lat, lon]) => ctx.project(lat, lon)))];
    const placed: [number, number][] = [];
    const clear = 10 * METER;
    for (let tries = 0; placed.length < want && tries < want * 25; tries++) {
      const x = minX + random() * (maxX - minX);
      const z = minZ + random() * (maxZ - minZ);
      if (!inside(x, z, poly)) continue;
      if (walls.some((line) => line.some((p, i) => i + 1 < line.length && distToSegment(x, z, p, line[i + 1]) < clear))) continue;
      if (taken.some((t) => Math.hypot(x - t.x, z - t.z) < t.r + size / 2)) continue;
      if (placed.some(([hx, hz]) => Math.hypot(x - hx, z - hz) < size)) continue;
      placed.push([x, z]);
      model("house-israelite", x, z, Math.floor(random() * 4) * (Math.PI / 2) + (random() - 0.5) * 0.2, 0.9 + random() * 0.3);
    }
  }
  // Life: people in the streets, and flocks grazing outside the walls.
  const walkers: Walker[] = [];
  const houses = models.filter((m) => m.model === "house-israelite").map((m) => [m.position.x, m.position.z] as [number, number]);
  if (poly && !era.razed) {
    const people = ["israelite-man", "israelite-woman", "israelite-man", "israelite-child"];
    const xs = poly.map((p) => p[0]);
    const zs = poly.map((p) => p[1]);
    for (let n = 0, tries = 0; n < Math.min(60, Math.max(12, houses.length * 0.5)) && tries < 2000; tries++) {
      const x = Math.min(...xs) + random() * (Math.max(...xs) - Math.min(...xs));
      const z = Math.min(...zs) + random() * (Math.max(...zs) - Math.min(...zs));
      if (!inside(x, z, poly) || houses.some(([hx, hz]) => Math.hypot(hx - x, hz - z) < 6 * METER)) continue;
      const heading = random() * Math.PI * 2;
      walkers.push({ inst: model(people[n % people.length], x, z, heading), heading, speed: (0.6 + random() * 0.7) * METER, poly, home: [x, z], range: Infinity, wait: 0 });
      n++;
    }
    // Two flocks of sheep and goats on the land outside, each round its shepherd.
    const radius = Math.max(...poly.map(([x, z]) => Math.hypot(x - cx, z - cz)));
    for (let f = 0; f < 2; f++) {
      const a = random() * Math.PI * 2;
      const fx = cx + Math.cos(a) * radius * 1.9;
      const fz = cz + Math.sin(a) * radius * 1.9;
      walkers.push({ inst: model("israelite-man", fx, fz, a), heading: a, speed: 0.4 * METER, poly: null, home: [fx, fz], range: 25 * METER, wait: 0 });
      for (let k = 0; k < 14; k++) {
        const x = fx + (random() - 0.5) * 40 * METER;
        const z = fz + (random() - 0.5) * 40 * METER;
        const heading = random() * Math.PI * 2;
        walkers.push({ inst: model(random() < 0.65 ? "sheep" : "goat", x, z, heading), heading, speed: 0.25 * METER, poly: null, home: [fx, fz], range: 30 * METER, wait: random() * 6 });
      }
    }
  }
  return { models, blocks, wallHouse, wallPieces, walkers, houses };
}

export function createTowns(ctx: TownContext) {
  const group = new THREE.Group();
  ctx.scene.add(group);
  const blockLayer = createBlockLayer(group);
  let year = NaN;
  let near = false;
  let built: Built[] = [];
  let onChange: (models: ModelInstance[]) => void = () => {};

  const rebuild = () => {
    built = [];
    if (near)
      for (const t of TOWNS) {
        const era = t.eras.find((e) => year >= e.from && year < e.until);
        if (era) built.push(buildEra(t.id, era, year, ctx));
      }
    blockLayer.draw(built.flatMap((b) => b.blocks));
    onChange(built.flatMap((b) => b.models));
  };

  return {
    group,
    /** The towns that have a real-size version in this year. */
    standing: (y: number) => new Set(TOWNS.filter((t) => t.eras.some((e) => y >= e.from && y < e.until)).map((t) => t.id)),
    onModels(fn: (models: ModelInstance[]) => void) {
      onChange = fn;
    },
    setYear(y: number) {
      if (y === year) return;
      year = y;
      rebuild();
    },
    /** Built only while the camera is close (the symbolic towns stand in from afar). */
    setNear(on: boolean) {
      if (on === near) return;
      near = on;
      rebuild();
    },
    /** Moves the people and the flocks (seconds since the last call). */
    tick(dt: number) {
      if (!near) return false;
      let moved = false;
      for (const b of built)
        for (const w of b.walkers) {
          if (w.wait > 0) {
            w.wait -= dt;
            continue;
          }
          const p = w.inst.position;
          const nx = p.x + Math.sin(w.heading) * w.speed * dt;
          const nz = p.z + Math.cos(w.heading) * w.speed * dt;
          const blocked =
            (w.poly && !inside(nx, nz, w.poly)) ||
            Math.hypot(nx - w.home[0], nz - w.home[1]) > w.range ||
            b.houses.some(([hx, hz]) => Math.hypot(hx - nx, hz - nz) < 5 * METER);
          if (blocked) {
            // Turn and, for an animal, graze a moment.
            w.heading += Math.PI * (0.5 + Math.random());
            if (w.range !== Infinity) w.wait = 1 + Math.random() * 4;
          } else {
            p.set(nx, ctx.groundAt(nx, nz), nz);
            // Wandering a little as they go.
            w.heading += (Math.random() - 0.5) * dt * 0.6;
            if (w.range !== Infinity && Math.random() < dt * 0.15) w.wait = 2 + Math.random() * 5;
          }
          w.inst.yaw = w.heading;
          moved = true;
        }
      return moved;
    },
    /** The ground changed (relief, fine tiles): build again on it. */
    reground() {
      if (near) rebuild();
    },
    dispose() {
      blockLayer.dispose();
      ctx.scene.remove(group);
    },
  };
}
