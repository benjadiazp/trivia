// Towns at their real size (src/data/towns.json, built from the research in
// plans/research/jerusalem.json): the walls traced from the JW maps for each
// era, their gates and towers, the temple and the other buildings where the
// maps put them and in their measures, pools, and houses filling the rest.
// Buildings with a model (temples, altars, towers, gates, Rahab's house) use
// it; the others are stone blocks with the facade shader. Shown when the
// camera comes close; from afar the small town of cities.ts stands in.
import * as THREE from "three";
import townData from "@/data/towns.json";
import { KIND, createBlockLayer, onLand, type Instance, type Style } from "./cities";
import { METER, MODELS, type ModelInstance } from "./models";
import { housesOf, type HouseStyle } from "./buildings";
import { monument } from "./monuments";
import { createMasonryMaterial } from "./masonry";
import type { Breakable } from "./debris";
import { withGroundDetail } from "./groundDetail";
import { cityProfile, dressOf, type CityProfile } from "./cityProfiles";
import { createCrowd, type Poi } from "./crowd";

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
  /** Turned so its long side follows the plan, but not stretched (a building with towers). */
  along?: boolean;
  /** A fitted model's highest part (its tallest tower), when the plan's height is the walls'. */
  top?: number;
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
  /** What happened to a city that is no more: its ruins, burned ruins, or nothing but scorched ground. */
  fate?: "ruins" | "burned" | "fire";
  walls: LatLon[];
  inner: { name: string; path: LatLon[]; from?: number }[];
  gates: { name: string; lat: number; lon: number }[];
  wallHouse?: { lat: number; lon: number };
  buildings: Building[];
  water: { id: string; name: string; lat: number; lon: number; w: number; d: number }[];
  /** The land's style of houses; Israelite (Canaanite before the conquest) if not given. */
  look?: { style: Style; israel: boolean };
  /** An open village (no walls), or a camp of tents. */
  open?: "village" | "camp";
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
  /** World x, z back to latitude and longitude. */
  unproject: (x: number, z: number) => LatLon;
  waterAt: (x: number, z: number) => boolean;
  /** Every other place on the map, to be given a town of its own. */
  places: TownPlace[];
};

/** A place without a researched plan: it gets a walled town in its land's style. */
export type TownPlace = { id: string; lat: number; lon: number; from?: number; until?: number; size: number; style: Style; israel: boolean; open?: "village" | "camp"; fate?: "ruins" | "burned" | "fire" };

/** The houses a town has in a year: Israel's own after the conquest, its neighbours' theirs. */
function housesFor(era: Era, year: number, profile: CityProfile): string[] {
  const look = era.look ?? { style: "levant" as Style, israel: true };
  const style: HouseStyle =
    look.style === "classical"
      ? "classical"
      : look.style === "egypt"
        ? "egypt"
        : look.style === "mesopotamia"
          ? "mesopotamia"
          : look.israel && year >= -1473
            ? (profile.houses ?? "israelite")
            : "canaanite";
  return housesOf(style);
}

/**
 * A town for a place with no researched plan: an uneven oval of wall (some
 * 160 to 260 m across, by how large the city was), two gates, and its
 * streets and houses laid out as in the researched towns. Moved off the
 * water, as the symbols are.
 */
function generatedEra(p: TownPlace, ctx: TownContext): { era: Era; center: [number, number]; radius: number } {
  const random = seeded(`auto/${p.id}`);
  const radius = (p.open === "camp" ? 70 : p.open === "village" ? 55 + p.size * 90 : 60 + p.size * 200) * METER;
  const [cx, cz] = onLand(...ctx.project(p.lat, p.lon), radius, ctx.waterAt);
  const squash = 0.62 + random() * 0.3;
  const turn = random() * Math.PI;
  const at = (a: number, r: number): LatLon => {
    const ex = Math.cos(a) * r;
    const ez = Math.sin(a) * r * squash;
    return ctx.unproject(cx + ex * Math.cos(turn) - ez * Math.sin(turn), cz + ex * Math.sin(turn) + ez * Math.cos(turn));
  };
  const walls: LatLon[] = [];
  for (let i = 0; i < 18; i++) walls.push(at((i / 18) * Math.PI * 2, radius * (0.93 + random() * 0.14)));
  const gate = (a: number) => {
    const [lat, lon] = at(a, radius);
    return { name: "Puerta", lat, lon };
  };
  return {
    era: {
      id: "auto",
      from: p.from ?? -100000,
      until: p.until ?? 100000,
      walls,
      inner: [],
      gates: [gate(0.3), gate(Math.PI + 0.3)],
      buildings: [],
      water: [],
      look: { style: p.style, israel: p.israel },
      open: p.open,
    },
    center: [cx, cz],
    radius,
  };
}

// Researched towns in the years they lay in ruins (their plans stop then):
// Jericó burned by Josué until Hiel rebuilt it (Josué 6:24; 1 Reyes 16:34);
// Jerusalén after the Romans destroyed it in 70 (Lucas 19:43, 44).
const RUINED: Record<string, { from: number; until: number; fate: "ruins" | "burned" }[]> = {
  jerico: [{ from: -1472, until: -940, fate: "burned" }],
  jerusalen: [{ from: 70, until: 100000, fate: "burned" }],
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
type Street = { points: [number, number][]; width: number };
type Walker = {
  inst: ModelInstance;
  heading: number;
  speed: number;
  poly: [number, number][] | null;
  home: [number, number];
  range: number;
  wait: number;
  /** On a street: which one, how far along it (in points), which way, and how far off its middle. */
  street?: number;
  at?: number;
  dir?: number;
  side?: number;
};
/** A field: centre, size, turn, and what grows (0 wheat, 1 barley, 2 ploughed, 3 fallow). */
type Field = { x: number; z: number; w: number; d: number; yaw: number; kind: number };
type Built = { fields: Field[]; id: string; modelOff: number[]; blockOff: number[]; key: string; epoch: number; exact: boolean; center: [number, number]; models: ModelInstance[]; blocks: Instance[]; wallHouse?: ModelInstance; wallPieces: ModelInstance[]; walkers: Walker[]; houses: [number, number][]; streets: Street[]; poly: [number, number][] | null; crowd?: ReturnType<typeof createCrowd> };

function buildEra(townId: string, era: Era, year: number, ctx: TownContext): Built {
  const random = seeded(`${townId}/${era.id}`);
  const look = era.look ?? { style: "levant" as Style, israel: true };
  const profile = cityProfile(townId, year, look.style, look.israel, era.open);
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
  if (poly && !era.open && !era.fate) {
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
      // A modelled building whose long side runs the other way is turned a
      // quarter round rather than squashed into the plan (`along`: turned
      // so, but kept in its own proportions, towers and all).
      const turn = (b.fit || b.along) && b.w !== b.d && b.w > b.d !== m[0] > m[2];
      const [w, d] = turn ? [b.d, b.w] : [b.w, b.d];
      const stretch: [number, number, number] | undefined = b.fit ? [w / m[0], (b.top ?? (b.h || m[1])) / m[1], d / m[2]] : undefined;
      model(b.model, x, z, yaw + (turn ? Math.PI / 2 : 0), 1, stretch);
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
      monument: { id: b.id, height: b.flat ? b.h : b.ruin ? Math.min(b.h, 3) : b.h, slope: (high - low) / METER },
    });
  }
  for (const w of era.water) {
    const [x, z] = ctx.project(w.lat, w.lon);
    taken.push({ x, z, r: (Math.hypot(w.w, w.d) / 2) * METER });
    blocks.push({ part: "box", x, z, y: ground(x, z) - 0.4 * METER, w: w.w * METER, h: 0.6 * METER, d: w.d * METER, yaw: 0, color: "#3f7f95" });
  }

  // Streets and houses. The main streets run from each gate to the middle of
  // the town; lanes run parallel to the first one, with cross streets, and
  // the houses stand in back-to-back rows between the lanes, their doors on
  // the street (a dense town of the time; Perspicacia «Calle», «Casa»).
  const streets: Street[] = [];
  const houses: [number, number][] = [];
  if (poly && !era.razed) {
    const walls: [number, number][][] = [poly, ...era.inner.filter(exists).map((w) => w.path.map(([lat, lon]) => ctx.project(lat, lon)))];
    const nearWall = (x: number, z: number, d: number) => walls.some((line) => line.some((p, i) => i + 1 < line.length && distToSegment(x, z, p, line[i + 1]) < d));
    const onBuilding = (x: number, z: number, d = 0) => taken.some((t) => Math.hypot(x - t.x, z - t.z) < t.r + d);
    const open = (x: number, z: number) => inside(x, z, poly) && !nearWall(x, z, 4 * METER) && !onBuilding(x, z);
    // Lays a straight street, kept where it is in the open, in runs.
    const lay = (ax: number, az: number, bx: number, bz: number, width: number) => {
      const len = Math.hypot(bx - ax, bz - az);
      const n = Math.max(2, Math.round(len / (4 * METER)));
      let run: [number, number][] = [];
      const flush = () => {
        if (run.length > 2) streets.push({ points: run, width: width * METER });
        run = [];
      };
      for (let k = 0; k <= n; k++) {
        const x = ax + ((bx - ax) * k) / n;
        const z = az + ((bz - az) * k) / n;
        if (open(x, z)) run.push([x, z]);
        else flush();
      }
      flush();
    };
    const gates = era.gates.map((g) => ctx.project(g.lat, g.lon));
    for (const [gx, gz] of gates) lay(gx, gz, cx, cz, 6);
    // The grid, turned to follow the first main street.
    const angle = gates.length ? Math.atan2(cz - gates[0][1], cx - gates[0][0]) : 0.3;
    const ux = Math.cos(angle);
    const uz = Math.sin(angle);
    const extent = Math.max(...poly.map(([x, z]) => Math.hypot(x - cx, z - cz)));
    const LANE = 24 * METER;
    const CROSS = 60 * METER;
    // A lane bends gently, as streets did in towns that grew over time.
    const bend = (u: number, v: number) => Math.sin(u / (70 * METER) + v * 37.0) * 3 * METER + Math.sin(u / (23 * METER) + v * 11.0) * 1 * METER;
    for (let v = -extent; v <= extent; v += LANE) {
      const n = Math.round((2 * extent) / (4 * METER));
      let run: [number, number][] = [];
      const flush = () => {
        if (run.length > 2) streets.push({ points: run, width: 3.5 * METER });
        run = [];
      };
      for (let k = 0; k <= n; k++) {
        const u = -extent + (2 * extent * k) / n;
        const vv = v + bend(u, v);
        const x = cx + ux * u - uz * vv;
        const z = cz + uz * u + ux * vv;
        if (open(x, z)) run.push([x, z]);
        else flush();
      }
      flush();
    }
    for (let u = -extent; u <= extent; u += CROSS) lay(cx + ux * u + uz * extent, cz + uz * u - ux * extent, cx + ux * u - uz * extent, cz + uz * u + ux * extent, 3.5);
    // Houses in rows between the lanes. A big city gets fewer (gardens and
    // courtyards between).
    const area = Math.abs(poly.reduce((a, [x, z], i) => a + x * poly[(i + 1) % poly.length][1] - poly[(i + 1) % poly.length][0] * z, 0) / 2);
    const keep = area > (300 * METER) ** 2 ? 0.6 : 0.9;
    const nearStreet = (x: number, z: number, d: number) =>
      streets.some((st) => st.points.some(([px, pz]) => Math.abs(px - x) < d + st.width && Math.abs(pz - z) < d + st.width && Math.hypot(px - x, pz - z) < d + st.width / 2));
    const STEP = (era.open === "camp" ? 16 : 8.5) * METER;
    const houseKinds = housesFor(era, year, profile);
    for (let v = -extent; v <= extent; v += LANE)
      for (const [off, facing] of [
        [6.5, -1],
        [17.5, 1],
      ] as const)
        for (let u = -extent; u <= extent; u += STEP) {
          if (random() > keep) continue;
          const vv = v + bend(u, v) + (off + (random() - 0.5) * 2.5) * METER;
          const x = cx + ux * u - uz * vv;
          const z = cz + uz * u + ux * vv;
          if (!inside(x, z, poly) || nearWall(x, z, 9 * METER) || onBuilding(x, z, 5 * METER)) continue;
          if (nearStreet(x, z, 2.5 * METER)) continue;
          houses.push([x, z]);
          // The door faces the lane it stands on.
          const fx = uz * facing;
          const fz = -ux * facing;
          if (ctx.waterAt(x, z)) continue;
          const kind = era.open === "camp" ? "tent" : houseKinds[Math.floor(random() * houseKinds.length)];
          // The houses made in code are full-size family houses (10-13 m):
          // in a crowded town the plots were smaller.
          const fit = /^house-(isr|bas|jud|can|egy|mes|cla)-\d+$/.test(kind) ? 0.62 : 1;
          model(kind, x, z, Math.atan2(-fx, -fz) + (random() - 0.5) * 0.3, (0.85 + random() * 0.35) * fit);
        }
  }

  // A city that is no more: broken walls, roofless houses, heaps of stones,
  // grass growing over them. Fire leaves only scorched ground (Génesis 19:28).
  if (poly && era.fate) {
    const burned = era.fate !== "ruins";
    const tag = burned ? "-burned" : "";
    const radius = Math.max(...poly.map(([x, z]) => Math.hypot(x - cx, z - cz)));
    if (era.fate !== "fire")
      for (let i = 0; i < poly.length; i++) {
        if (random() < 0.35) continue; // whole stretches gone
        const [x0, z0] = poly[i];
        const [x1, z1] = poly[(i + 1) % poly.length];
        model(`wall-stub${tag}`, (x0 + x1) / 2, (z0 + z1) / 2, -Math.atan2(z1 - z0, x1 - x0), 1, [Math.hypot(x1 - x0, z1 - z0) / METER / 28, 1, 1]);
      }
    const count = Math.round((radius / METER) ** 2 / (era.fate === "fire" ? 2600 : 520));
    for (let k = 0; k < count; k++) {
      const a = random() * Math.PI * 2;
      const r = Math.sqrt(random()) * radius * 0.9;
      const x = cx + Math.cos(a) * r;
      const z = cz + Math.sin(a) * r;
      if (ctx.waterAt(x, z)) continue;
      const v = Math.floor(random() * 3);
      model(era.fate !== "fire" && random() < 0.45 ? `house-shell${tag}-${v}` : `rubble${tag}-${v}`, x, z, random() * Math.PI * 2, 0.8 + random() * 0.5);
    }
  }

  // Everyday things in the yards: storage jars, firewood, a loom.
  if (poly && !era.razed && era.open !== "camp") {
    const yard = ["jars", "jars", "woodpile", "loom"];
    for (const [hx, hz] of houses) {
      if (random() > 0.4) continue;
      const a = random() * Math.PI * 2;
      const x = hx + Math.cos(a) * 6 * METER;
      const z = hz + Math.sin(a) * 6 * METER;
      if (ctx.waterAt(x, z) || streets.some((st) => st.points.some(([px, pz]) => Math.abs(px - x) < st.width && Math.abs(pz - z) < st.width && Math.hypot(px - x, pz - z) < st.width / 2 + 1.2 * METER)) || houses.some(([ox, oz]) => (ox !== hx || oz !== hz) && Math.hypot(ox - x, oz - z) < 5 * METER)) continue;
      model(yard[Math.floor(random() * yard.length)], x, z, random() * Math.PI * 2);
    }
  }

  // Life: people walking the streets, donkeys led along them, soldiers of
  // the time at the gates, and flocks grazing outside the walls.
  const walkers: Walker[] = [];
  const fields: Field[] = [];
  let wellAt: [number, number] | null = null;
  if (poly && !era.razed && streets.length) {
    // Soldiers at the gates: Canaanites before the conquest, Israelites in
    // the kingdom, Romans in the first century.
    const guard = guardOf(year);
    for (const [gx, gz] of era.open ? [] : era.gates.map((g) => ctx.project(g.lat, g.lon))) {
      const out = Math.atan2(gx - cx, gz - cz);
      for (const side of [-1, 1]) {
        const x = gx - Math.sin(out) * 7 * METER + Math.cos(out) * side * 4 * METER;
        const z = gz - Math.cos(out) * 7 * METER - Math.sin(out) * side * 4 * METER;
        model(guard, x, z, out);
      }
    }
  }
  if (poly && !era.razed) {
    // Two flocks of sheep and goats on the land outside, each round its shepherd.
    const radius = Math.max(...poly.map(([x, z]) => Math.hypot(x - cx, z - cz)));
    for (let f = 0; f < 2; f++) {
      const a = random() * Math.PI * 2;
      const fx = cx + Math.cos(a) * radius * 1.9;
      const fz = cz + Math.sin(a) * radius * 1.9;
      walkers.push({ inst: model(dressOf(look.style, year, false).shepherd, fx, fz, a), heading: a, speed: 0.4 * METER, poly: null, home: [fx, fz], range: 25 * METER, wait: 0 });
      for (let k = 0; k < 14; k++) {
        const x = fx + (random() - 0.5) * 40 * METER;
        const z = fz + (random() - 0.5) * 40 * METER;
        const heading = random() * Math.PI * 2;
        walkers.push({ inst: model(random() < 0.65 ? "sheep" : "goat", x, z, heading), heading, speed: 0.25 * METER, poly: null, home: [fx, fz], range: 30 * METER, wait: random() * 6 });
      }
      // Their fold of stacked stones for the night, close by.
      if (f === 0 && !ctx.waterAt(fx + 30 * METER, fz)) model("sheepfold", fx + 30 * METER, fz, random() * Math.PI);
    }
    // The well outside the first gate (or in the middle of a village), where
    // the women draw water, a trough beside it.
    const gate0 = era.gates[0] ? ctx.project(era.gates[0].lat, era.gates[0].lon) : null;
    const [wx, wz] = era.open || !gate0 ? [cx + 6 * METER, cz + 4 * METER] : [gate0[0] + (gate0[0] - cx) * 0.12, gate0[1] + (gate0[1] - cz) * 0.12];
    if (!ctx.waterAt(wx, wz)) {
      wellAt = [wx, wz];
      model("well", wx, wz, random() * Math.PI);
      for (let k = 0; k < 2; k++)
        walkers.push({ inst: model(dressOf(look.style, year, false).water, wx + (k ? 2 : -2) * METER, wz + 1.5 * METER, 0), heading: random() * 6, speed: 0.3 * METER, poly: null, home: [wx, wz], range: 6 * METER, wait: random() * 5 });
    }
    if (era.open !== "camp") {
      // A threshing floor on open ground, where the wind can blow the chaff away.
      const ta = random() * Math.PI * 2;
      const tx = cx + Math.cos(ta) * radius * 1.45;
      const tz = cz + Math.sin(ta) * radius * 1.45;
      if (!ctx.waterAt(tx, tz)) model("threshing-floor", tx, tz, 0);
      // Presses for the olives and the grapes, out among the groves and vineyards.
      for (const [kind, k] of [
        ["olive-press", 0.9],
        ["wine-press", 1.25],
      ] as const) {
        const pa = ta + k * 2;
        const px = cx + Math.cos(pa) * radius * 1.6;
        const pz = cz + Math.sin(pa) * radius * 1.6;
        if (!ctx.waterAt(px, pz)) model(kind, px, pz, random() * Math.PI);
      }
      // Carts waiting by the main gate.
      if (gate0)
        for (let k = 0; k < 2; k++) {
          const gx = gate0[0] + (gate0[0] - cx) * (0.1 + k * 0.03) + (k ? 6 : -6) * METER;
          const gz = gate0[1] + (gate0[1] - cz) * (0.1 + k * 0.03);
          if (!ctx.waterAt(gx, gz)) model("cart", gx, gz, Math.atan2(gate0[0] - cx, gate0[1] - cz) + (random() - 0.5));
        }
      // The fields round the town: grain, ploughed land and fallow, in strips
      // that follow the slope outward (each family's share).
      const count = 10 + Math.round(radius / METER / 20);
      for (let k = 0; k < count; k++) {
        const a = (k / count) * Math.PI * 2 + random() * 0.4;
        const r = radius * (1.35 + random() * 1.8) + 30 * METER;
        const fx = cx + Math.cos(a) * r;
        const fz = cz + Math.sin(a) * r;
        if (ctx.waterAt(fx, fz) || Math.hypot(fx - tx, fz - tz) < 30 * METER) continue;
        const crop = random();
        fields.push({ x: fx, z: fz, w: (40 + random() * 60) * METER, d: (18 + random() * 25) * METER, yaw: a + (random() - 0.5) * 0.4, kind: crop < 0.45 ? 0 : crop < 0.7 ? 1 : crop < 0.88 ? 2 : 3 });
        // A watchman's booth in some of the grain fields.
        if (crop < 0.7 && random() < 0.25) model("booth", fx, fz, a);
      }
    }
  }
  // The crowd (crowd.ts): people with somewhere to go, by the city's profile.
  let crowd: ReturnType<typeof createCrowd> | undefined;
  if (poly && !era.razed && streets.length) {
    const pois: Poi[] = [];
    const gates = era.open ? [] : era.gates.map((g) => ctx.project(g.lat, g.lon));
    for (const [gx, gz] of gates) pois.push({ kind: "gate", x: gx + (cx - gx) * 0.06, z: gz + (cz - gz) * 0.06 });
    // The market: in the square inside the main gate (Nehemías 8:1), or the
    // agora or forum in the middle of a Greek or Roman city.
    const [mx, mz] = profile.market === "gate" && gates.length ? [gates[0][0] + (cx - gates[0][0]) * 0.22, gates[0][1] + (cz - gates[0][1]) * 0.22] : [cx, cz];
    pois.push({ kind: "market", x: mx, z: mz });
    if (wellAt) pois.push({ kind: "well", x: wellAt[0], z: wellAt[1] });
    for (const b of era.buildings) {
      if (!exists(b)) continue;
      const [bx, bz] = ctx.project(b.lat, b.lon);
      if (/^(templo|monte-templo|tabernaculo|patio-interior|recinto-templo|temple)/.test(b.id) || b.model?.startsWith("temple")) pois.push({ kind: "temple", x: bx, z: bz });
      if (/^(antonia|fortaleza|castillo|palacio)/.test(b.id)) pois.push({ kind: "fort", x: bx, z: bz });
    }
    // A town's own place of worship or its chief house, when the plan has none.
    if (!pois.some((p) => p.kind === "temple")) pois.push({ kind: "temple", x: cx + 15 * METER, z: cz - 10 * METER });
    // The shore: the nearest water round the town.
    if (profile.fishing || profile.port) {
      const radius = Math.max(...poly.map(([x, z]) => Math.hypot(x - cx, z - cz)));
      let shore: [number, number] | null = null;
      for (let r = radius * 0.6; r < radius * 3 && !shore; r += radius * 0.15)
        for (let k = 0; k < 24 && !shore; k++) {
          const a = (k / 24) * Math.PI * 2;
          if (ctx.waterAt(cx + Math.cos(a) * r, cz + Math.sin(a) * r)) shore = [cx + Math.cos(a) * (r - 18 * METER), cz + Math.sin(a) * (r - 18 * METER)];
        }
      if (shore) {
        pois.push({ kind: "shore", x: shore[0], z: shore[1] });
        // Nets drying on their racks, boats drawn up on the beach (Lucas 5:2).
        const toWater = Math.atan2(shore[0] - cx, shore[1] - cz);
        for (let k = -2; k <= 2; k++) {
          const along = toWater + Math.PI / 2;
          const x = shore[0] + Math.sin(along) * k * 9 * METER;
          const z = shore[1] + Math.cos(along) * k * 9 * METER;
          if (ctx.waterAt(x, z)) continue;
          if (profile.fishing) model("net-rack", x - Math.sin(toWater) * 4 * METER, z - Math.cos(toWater) * 4 * METER, along);
          if (k % 2 === 0 && profile.fishing) model("fishing-boat", x + Math.sin(toWater) * 6 * METER, z + Math.cos(toWater) * 6 * METER, toWater + 0.3 * k);
        }
      }
    }
    if (!pois.some((p) => p.kind === "fort")) pois.push(...pois.filter((p) => p.kind === "gate").slice(0, 1).map((g) => ({ ...g, kind: "fort" as const })));
    // Stalls along the streets round the market.
    let stalls = 0;
    for (const st of streets)
      for (let i = 1; i < st.points.length - 1 && stalls < (profile.market === "center" ? 14 : 9); i += 2) {
        const [px, pz] = st.points[i];
        if (Math.hypot(px - mx, pz - mz) > 28 * METER) continue;
        const [qx, qz] = st.points[i + 1];
        const len = Math.hypot(qx - px, qz - pz) || 1;
        const side = stalls % 2 ? 1 : -1;
        const off = st.width / 2 + 1.6 * METER;
        const sx = px + (-(qz - pz) / len) * off * side;
        const sz = pz + ((qx - px) / len) * off * side;
        if (taken.some((t) => Math.hypot(sx - t.x, sz - t.z) < t.r + 2 * METER) || ctx.waterAt(sx, sz)) continue;
        model(`market-stall-${stalls % 4}`, sx, sz, Math.atan2(-(-(qz - pz) / len) * side, -((qx - px) / len) * side));
        stalls++;
      }
    if (profile.market === "center") model("market-awning", mx, mz, random() * Math.PI);
    const count = Math.min(600, Math.max(14, Math.round(houses.length * profile.crowd)));
    crowd = createCrowd({ streets, pois, roles: profile.roles, count, random, model: (k, x, z, yaw) => model(k, x, z, yaw), guard: guardOf(year), houses, dress: dressOf(look.style, year, profile.port) });
  }
  // How high each thing stands over the ground, so a new relief only moves
  // them up or down (no new layout while zooming).
  for (const w of walkers) w.inst.dynamic = true;
  const modelOff = models.map((m) => m.position.y - ctx.groundAt(m.position.x, m.position.z));
  const blockOff = blocks.map((b) => b.y - ctx.groundAt(b.x, b.z));
  return { id: townId, modelOff, blockOff, key: "", epoch: 0, exact: true, center: [cx, cz], fields, models, blocks, wallHouse, wallPieces, walkers, houses, streets, poly, crowd };
}

const guardOf = (year: number) => (year < -1473 ? "soldier-canaan" : year >= -63 ? "soldier-rome" : year >= -607 && year < -537 ? "soldier-babylon" : "soldier-israel");

export function createTowns(ctx: TownContext) {
  const group = new THREE.Group();
  ctx.scene.add(group);
  const blockLayer = createBlockLayer(group);
  let year = NaN;
  let near = false;
  let built: Built[] = [];
  let onChange: (models: ModelInstance[]) => void = () => {};
  // Walls brought down by a story (Jericó): seconds since they gave way.
  // Kept here so a rebuild (new ground, new relief) keeps them down.
  const fallen = new Map<string, number>();
  // Each stretch of wall goes in its own moment, so the ring crumbles
  // around: seconds after the start.
  const delayOf = (i: number) => ((((i * 2654435761) >>> 0) % 1000) / 1000) * 1.6;
  const applyFall = () => {
    for (const b of built) {
      const since = fallen.get(b.id);
      b.wallPieces.forEach((p, i) => {
        // The part of the wall with Rahab's house stood (Josué 6:22, 23).
        if (p === b.wallHouse) return;
        // Gone once its blocks take over (debris.ts draws them falling).
        p.visible = since == null || since < delayOf(i) + 0.05;
      });
    }
  };
  // The streets: ribbons of packed earth laid on the ground.
  const streetMaterial = new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  let streetMesh: THREE.Mesh | null = null;
  // The fields: draped on the ground, in rows (furrows, or the lines of grain).
  const fieldMaterial = new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  fieldMaterial.onBeforeCompile = (shader) => {
    // Soil and dry stalks between the rows, like the open ground around.
    withGroundDetail(shader, "litter", 0.9);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aRow;\nvarying float vRow;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvRow = aRow;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vRow;")
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        // A row every metre and a half, faded before it would shimmer.
        float rowFade = 1.0 - smoothstep(0.15, 0.5, fwidth(vRow));
        diffuseColor.rgb *= 1.0 + (sin(vRow * 4.19) * 0.5 - 0.1) * 0.22 * rowFade;`
      );
  };
  // Streets of packed earth and pebbles.
  streetMaterial.onBeforeCompile = (shader) => withGroundDetail(shader, "soil", 0.8);
  let fieldMesh: THREE.Mesh | null = null;
  // The great buildings, each made by monuments.ts, merged into one mesh.
  const monumentMaterial = createMasonryMaterial(METER);
  const monumentCache = new Map<string, THREE.BufferGeometry>();
  let monumentMesh: THREE.Mesh | null = null;
  const drawMonuments = (list: Instance[]) => {
    if (monumentMesh) {
      group.remove(monumentMesh);
      monumentMesh.geometry.dispose();
      monumentMesh = null;
    }
    const parts: THREE.BufferGeometry[] = [];
    const m = new THREE.Matrix4();
    for (const k of list) {
      const mo = k.monument!;
      const W = k.w / METER;
      const D = k.d / METER;
      const key = `${mo.id}|${W.toFixed(1)}|${D.toFixed(1)}|${mo.height}|${mo.slope.toFixed(1)}`;
      let g = monumentCache.get(key);
      if (!g) monumentCache.set(key, (g = monument(mo.id, W, D, mo.height, mo.slope)));
      // Metres to world units, turned and set where the block stands.
      m.makeRotationY(k.yaw).premultiply(new THREE.Matrix4().makeTranslation(k.x, k.y, k.z)).multiply(new THREE.Matrix4().makeScale(METER, METER, METER));
      parts.push(g.clone().applyMatrix4(m));
    }
    if (!parts.length) return;
    let count = 0;
    for (const p of parts) count += p.getAttribute("position").count;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const nor = new Float32Array(count * 3);
    let o = 0;
    for (const p of parts) {
      pos.set(p.getAttribute("position").array as Float32Array, o * 3);
      col.set(p.getAttribute("color").array as Float32Array, o * 3);
      nor.set(p.getAttribute("normal").array as Float32Array, o * 3);
      o += p.getAttribute("position").count;
      p.dispose();
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geometry.setAttribute("color", new THREE.BufferAttribute(col, 3));
    geometry.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
    monumentMesh = new THREE.Mesh(geometry, monumentMaterial);
    group.add(monumentMesh);
  };
  const FIELD_COLORS = ["#c9ad5e", "#b9b070", "#7d5a3c", "#9c9466"];
  const drawFields = () => {
    if (fieldMesh) {
      group.remove(fieldMesh);
      fieldMesh.geometry.dispose();
      fieldMesh = null;
    }
    const pos: number[] = [];
    const col: number[] = [];
    const row: number[] = [];
    const idx: number[] = [];
    const c = new THREE.Color();
    for (const b of built)
      for (const f of b.fields) {
        const nu = Math.max(2, Math.ceil(f.w / (10 * METER)));
        const nv = Math.max(2, Math.ceil(f.d / (10 * METER)));
        const base = pos.length / 3;
        const cos = Math.cos(f.yaw);
        const sin = Math.sin(f.yaw);
        c.set(FIELD_COLORS[f.kind]).multiplyScalar(0.92 + ((f.x * 7919) % 1) * 0.0 + Math.abs(Math.sin(f.x * 1e4)) * 0.16);
        for (let j = 0; j <= nv; j++)
          for (let i = 0; i <= nu; i++) {
            const lu = (i / nu - 0.5) * f.w;
            const lv = (j / nv - 0.5) * f.d;
            const x = f.x + lu * cos - lv * sin;
            const z = f.z + lu * sin + lv * cos;
            pos.push(x, ctx.groundAt(x, z) + 0.15 * METER, z);
            col.push(c.r, c.g, c.b);
            row.push(f.kind === 3 ? 0 : lv / METER);
          }
        for (let j = 0; j < nv; j++)
          for (let i = 0; i < nu; i++) {
            const a = base + j * (nu + 1) + i;
            idx.push(a, a + nu + 1, a + 1, a + 1, a + nu + 1, a + nu + 2);
          }
      }
    if (!pos.length) return;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    geometry.setAttribute("aRow", new THREE.Float32BufferAttribute(row, 1));
    geometry.setIndex(idx);
    geometry.computeVertexNormals();
    fieldMesh = new THREE.Mesh(geometry, fieldMaterial);
    group.add(fieldMesh);
  };
  // Where streets cross: a grid of cells listing the street points in each.
  let crossings: Map<string, [number, number][]>[] = [];
  const CELL = 5 * METER;
  const cellOf = (x: number, z: number) => `${Math.round(x / CELL)},${Math.round(z / CELL)}`;

  const drawStreets = () => {
    if (streetMesh) {
      group.remove(streetMesh);
      streetMesh.geometry.dispose();
      streetMesh = null;
    }
    const pos: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    const c = new THREE.Color();
    let seed = 1;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (const b of built)
      for (const st of b.streets) {
        const pts = st.points;
        for (let i = 0; i < pts.length; i++) {
          const [x, z] = pts[i];
          const [ax, az] = pts[Math.max(0, i - 1)];
          const [bx, bz] = pts[Math.min(pts.length - 1, i + 1)];
          const len = Math.hypot(bx - ax, bz - az) || 1;
          const nx = (-(bz - az) / len) * (st.width / 2);
          const nz = ((bx - ax) / len) * (st.width / 2);
          const base = pos.length / 3;
          for (const side of [-1, 1]) {
            const px = x + nx * side;
            const pz = z + nz * side;
            pos.push(px, ctx.groundAt(px, pz) + 0.25 * METER, pz);
            // Packed earth, a little uneven, worn lighter in the middle.
            c.set("#8f7a5a").multiplyScalar(0.92 + rnd() * 0.12);
            col.push(c.r, c.g, c.b);
          }
          if (i > 0) idx.push(base - 2, base - 1, base, base - 1, base + 1, base);
        }
      }
    if (!pos.length) return;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    geometry.setIndex(idx);
    geometry.computeVertexNormals();
    streetMesh = new THREE.Mesh(geometry, streetMaterial);
    group.add(streetMesh);
  };

  // Every town on the map: the researched ones, and one for each other place.
  const generated = new Map<string, ReturnType<typeof generatedEra>>();
  const generatedFor = (p: TownPlace) => {
    let g = generated.get(p.id);
    if (!g) generated.set(p.id, (g = generatedEra(p, ctx)));
    return g;
  };
  const realCenter = new Map<string, [number, number]>();
  for (const t of TOWNS) {
    const c = ctx.centerOf(t.id);
    if (c) realCenter.set(t.id, ctx.project(...c));
  }
  // Every town standing in the year is built, near or far: from afar the
  // model layer draws it with less detail, so it looks the same as close in,
  // only simpler. Only the towns near the camera move their people.
  const REACH = 0.35;
  let focus: { x: number; z: number } | null = null;
  let epoch = 0;
  const cache = new Map<string, Built>();
  const allTowns = () => {
    const list: { id: string; era: Era }[] = [];
    if (!near) return list;
    const planned = new Set<string>();
    for (const t of TOWNS) {
      const era = t.eras.find((e) => year >= e.from && year < e.until);
      if (era && realCenter.has(t.id)) {
        list.push({ id: t.id, era });
        planned.add(t.id);
      }
    }
    for (const p of ctx.places) {
      if (planned.has(p.id) || (p.from != null && year < p.from)) continue;
      // A city that is no more: its ruins, as what happened to it left them.
      const ruined = RUINED[p.id]?.find((r) => year >= r.from && year < r.until);
      const fate = ruined?.fate ?? (p.until != null && year >= p.until ? p.fate : undefined);
      if (p.until != null && year >= p.until && !fate) continue;
      const base = generatedFor(p).era;
      // A researched town in years its plan doesn't cover (Jericó rebuilt) gets a generated one.
      list.push({ id: p.id, era: fate ? { ...base, id: `ruins-${fate}`, fate, razed: true, look: base.look } : base });
    }
    return list;
  };
  // What makes a town look different between two years: its era, the
  // buildings standing, the soldiers at its gates.
  const keyOf = (id: string, era: Era) =>
    `${id}|${era.id}|${guardOf(year)}|${era.buildings
      .filter((b) => (b.from == null || year >= b.from) && (b.until == null || year < b.until))
      .map((b) => b.id)
      .join(",")}|${era.inner.filter((w) => w.from == null || year >= w.from).length}`;
  // Walls brought down go back up before anything is measured again.
  const raiseWalls = () => {
    for (const b of cache.values()) for (const p of b.wallPieces) p.visible = true;
  };
  const regroundOne = (b: Built) => {
    b.models.forEach((m, i) => (m.position.y = ctx.groundAt(m.position.x, m.position.z) + b.modelOff[i]));
    b.blocks.forEach((k, i) => (k.y = ctx.groundAt(k.x, k.z) + b.blockOff[i]));
    b.epoch = epoch;
    // Close enough to the old ground for afar; built again when the camera comes.
    b.exact = false;
  };
  const isNear = (b: Built) => !!focus && Math.hypot(b.center[0] - focus.x, b.center[1] - focus.z) < REACH;
  const stale = (b: Built) => isNear(b) && (!b.exact || b.epoch !== epoch);

  const rebuild = () => {
    raiseWalls();
    built = allTowns().map((t) => {
      const key = keyOf(t.id, t.era);
      let b = cache.get(t.id);
      if (!b || b.key !== key || stale(b)) {
        b = buildEra(t.id, t.era, year, ctx);
        b.key = key;
        b.epoch = epoch;
        cache.set(t.id, b);
      } else if (b.epoch !== epoch) regroundOne(b);
      return b;
    });
    crossings = built.map((b) => {
      const grid = new Map<string, [number, number][]>();
      b.streets.forEach((st, s) =>
        st.points.forEach(([x, z], i) => {
          const key = cellOf(x, z);
          const list = grid.get(key);
          if (list) list.push([s, i]);
          else grid.set(key, [[s, i]]);
        })
      );
      return grid;
    });
    const allBlocks = built.flatMap((b) => b.blocks);
    blockLayer.draw(allBlocks.filter((k) => !k.monument));
    drawMonuments(allBlocks.filter((k) => k.monument));
    applyFall();
    drawStreets();
    drawFields();
    onChange(built.flatMap((b) => b.models));
  };

  return {
    group,
    /** Is this spot inside a built town's walls (or near its middle, for an open town)? */
    contains(x: number, z: number) {
      return built.some((b) => b.poly != null && inside(x, z, b.poly));
    },
    /** Brings a town's walls down: seconds since they gave way, or null standing. */
    fall(id: string, since: number | null) {
      if (fallen.get(id) === (since ?? undefined)) return;
      if (since != null) fallen.set(id, since);
      else fallen.delete(id);
      applyFall();
    },
    /**
     * A town's walls as pieces to break (debris.ts): each stretch, tower and
     * gate with its size, when it gives way and which way is out. Not the
     * part with Rahab's house, which stood.
     */
    breakables(id: string, color: string): Breakable[] {
      const b = built.find((t) => t.id === id);
      if (!b) return [];
      const [cx, cz] = b.center;
      const out: Breakable[] = [];
      b.wallPieces.forEach((p, i) => {
        if (p === b.wallHouse) return;
        const m = MODELS[p.model].meters;
        const st = p.stretch ?? [1, 1, 1];
        const ox = p.position.x - cx;
        const oz = p.position.z - cz;
        const len = Math.hypot(ox, oz) || 1;
        out.push({
          x: p.position.x,
          z: p.position.z,
          y: ctx.groundAt(p.position.x, p.position.z),
          yaw: p.yaw,
          w: m[0] * st[0] * p.scale,
          h: m[1] * st[1] * p.scale,
          d: m[2] * st[2] * p.scale,
          delay: delayOf(i),
          out: [ox / len, oz / len],
          color,
        });
      });
      return out;
    },
    /** A built town's wall, as world x, z points (none when it isn't built). */
    outline: (id: string) => built.find((b) => b.id === id)?.poly ?? null,
    /**
     * Where smoke rises in the towns near the camera: a few bread ovens in
     * each town, a campfire in each camp. Key changes when the set changes.
     */
    hearths() {
      const out: { x: number; z: number; camp: boolean }[] = [];
      for (const b of built) {
        if (!isNear(b)) continue;
        const camp = cache.get(b.id)?.models.some((m) => m.model === "tent") ?? false;
        if (camp) out.push({ x: b.center[0], z: b.center[1], camp: true });
        const step = Math.max(1, Math.floor(b.houses.length / 5));
        for (let i = 0; i < b.houses.length && out.length < 40; i += step) out.push({ x: b.houses[i][0], z: b.houses[i][1], camp: false });
      }
      return out;
    },
    /** The towns built at real size now (their symbols step aside). */
    standing: () => new Set(built.map((b) => b.id)),
    /** Where the camera looks: the towns within reach are built. */
    setFocus(x: number, z: number) {
      focus = { x, z };
      if (near && built.some(stale)) rebuild();
    },
    onModels(fn: (models: ModelInstance[]) => void) {
      onChange = fn;
    },
    setYear(y: number) {
      if (y === year) return;
      year = y;
      rebuild();
    },
    /** Hidden in Hoy. */
    setShown(on: boolean) {
      if (on === near) return;
      near = on;
      rebuild();
    },
    /** Moves the people and the flocks (seconds since the last call). */
    tick(dt: number) {
      if (!near || !focus) return false;
      let moved = false;
      built.forEach((b, bi) => {
        // Only the towns near where the camera looks: the others stand still.
        if (Math.hypot(b.center[0] - focus!.x, b.center[1] - focus!.z) > REACH) return;
        if (b.crowd?.step(dt, ctx.groundAt)) moved = true;
        for (const w of b.walkers) {
          if (w.wait > 0) {
            w.wait -= dt;
            continue;
          }
          if (w.street != null) {
            // Along its street; at a crossing, now and then into the other street.
            const st = b.streets[w.street];
            const before = Math.floor(w.at!);
            w.at! += (w.dir! * w.speed * dt) / (4 * METER);
            if (w.at! <= 0 || w.at! >= st.points.length - 1) {
              w.at = Math.max(0, Math.min(st.points.length - 1.001, w.at!));
              w.dir = -w.dir!;
              w.wait = Math.random() < 0.5 ? 1 + Math.random() * 4 : 0;
            } else if (Math.floor(w.at!) !== before) {
              const [px, pz] = st.points[Math.floor(w.at!)];
              const others = crossings[bi]?.get(cellOf(px, pz))?.filter(([s]) => s !== w.street);
              if (others?.length && Math.random() < 0.35) {
                const [s, i] = others[Math.floor(Math.random() * others.length)];
                w.street = s;
                w.at = i;
                w.dir = Math.random() < 0.5 ? 1 : -1;
              } else if (Math.random() < 0.01) w.wait = 3 + Math.random() * 6; // a word with a neighbour
            }
            const pts = b.streets[w.street].points;
            const i0 = Math.min(pts.length - 2, Math.floor(w.at!));
            const t = w.at! - i0;
            const [ax, az] = pts[i0];
            const [bx, bz] = pts[i0 + 1];
            const len = Math.hypot(bx - ax, bz - az) || 1;
            const x = ax + (bx - ax) * t + (-(bz - az) / len) * w.side!;
            const z = az + (bz - az) * t + ((bx - ax) / len) * w.side!;
            w.inst.position.set(x, ctx.groundAt(x, z), z);
            w.inst.yaw = Math.atan2((bx - ax) * w.dir!, (bz - az) * w.dir!);
            moved = true;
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
      });
      return moved;
    },
    /**
     * For the walk: whether a body of radius r (world units) at x, z would be
     * inside a house, a great building, a wall or a tower (a gate lets
     * people through, its sides don't).
     */
    blocked(x: number, z: number, r: number) {
      const inBox = (cx: number, cz: number, yaw: number, hw: number, hd: number) => {
        const dx = x - cx;
        const dz = z - cz;
        const lx = dx * Math.cos(yaw) - dz * Math.sin(yaw);
        const lz = dx * Math.sin(yaw) + dz * Math.cos(yaw);
        return Math.abs(lx) < hw + r && Math.abs(lz) < hd + r;
      };
      for (const b of built) {
        if (Math.hypot(b.center[0] - x, b.center[1] - z) > 0.3) continue;
        for (const [hx, hz] of b.houses) if (Math.abs(hx - x) < 5 * METER && Math.abs(hz - z) < 5 * METER && Math.hypot(hx - x, hz - z) < 3.4 * METER + r) return true;
        for (const k of b.blocks) if (!k.monument || k.monument.height > 1.5) if (Math.abs(k.x - x) < k.w + k.d && Math.abs(k.z - z) < k.w + k.d && inBox(k.x, k.z, k.yaw, k.w / 2, k.d / 2)) return true;
        for (const m of b.wallPieces) {
          const p = m.position;
          if (Math.abs(p.x - x) > 0.004 || Math.abs(p.z - z) > 0.004) continue;
          const size = MODELS[m.model]?.meters ?? [10, 10, 8];
          const sx = (m.stretch?.[0] ?? 1) * m.scale;
          if (m.model === "city-gate") {
            // The two sides of the gate, the way through between them.
            const half = (size[0] * sx * METER) / 2;
            const along = Math.cos(m.yaw);
            const across = -Math.sin(m.yaw);
            for (const side of [-1, 1])
              if (inBox(p.x + along * side * half * 0.7, p.z + across * side * half * 0.7, m.yaw, half * 0.3, (size[2] * METER) / 2)) return true;
            continue;
          }
          if (inBox(p.x, p.z, m.yaw, (size[0] * sx * METER) / 2, (size[2] * m.scale * METER) / 2)) return true;
        }
      }
      return false;
    },
    /** For the walk: the street point nearest x, z in a town close by, if any. */
    streetNear(x: number, z: number) {
      let best: [number, number] | null = null;
      let bd = 0.02;
      for (const b of built)
        for (const st of b.streets)
          for (const [px, pz] of st.points) {
            const d = Math.hypot(px - x, pz - z);
            if (d < bd) {
              bd = d;
              best = [px, pz];
            }
          }
      return best;
    },
    /** For ?depurar: where a town's crowd is and what each one is doing. */
    people(id: string) {
      const b = built.find((t) => t.id === id);
      return b?.crowd?.agents.map((a) => ({ role: a.role, goal: a.goal, model: a.inst.model, x: a.inst.position.x, z: a.inst.position.z, linger: a.linger, inst: a.inst })) ?? [];
    },
    /** The ground changed (relief, fine tiles): build again on it. */
    reground() {
      epoch++;
      if (near) rebuild();
    },
    dispose() {
      blockLayer.dispose();
      streetMesh?.geometry.dispose();
      streetMaterial.dispose();
      fieldMesh?.geometry.dispose();
      fieldMaterial.dispose();
      monumentMesh?.geometry.dispose();
      monumentMaterial.dispose();
      for (const g of monumentCache.values()) g.dispose();
      ctx.scene.remove(group);
    },
  };
}
