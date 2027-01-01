// A town as it stood in a year, worked out from its plan (towns.json, or
// townPlan.ts for a place without one): its model copies, blocks, streets,
// walls, crowd and flocks. Kept apart from towns.ts, which shows them, so
// the towns' worker (towns.worker.ts) runs the very same code on a copy of
// the ground (townGround.ts) and hands the result over as typed arrays
// (packBuilt, unpackBuiltSteps): the main thread only makes the copies and
// uploads (plans/performance-assessment.md, package 3).
import * as THREE from "three";
import { isGeneric } from "./aliases";
import { KIND, type Instance, type Style } from "./cities";
import { METER, MODELS, type ModelInstance } from "./models";
import { castOf, cityProfile, dressOf, townStone } from "./cityProfiles";
import { createCrowdSteps, type Crowd, type Poi } from "./crowd";
import type { Pad } from "./pads";
import { exitRoad, joinNetwork, networkStats, pointGrid, pathFieldSteps, resample } from "./streets";
import { buildCityWallSteps, gatesOnRing, wallKeepOut, wallSpec, type CityWall, type WallKeepOut, type WallLine, type WallOptions, type WallSpec } from "./cityWalls";
import { growLanesSteps, guardOf, packHousesSteps, rowHousesSteps, type Court } from "./townPlan";
import { cityRiver, cityWaterside } from "./cityRiver";
import { ACROPOLIS_FOOT, ACROPOLIS_TOP, ANTONIA_FOOT, AVENUE_GATE, AVENUE_PIECE, COURT_LEVEL, courtFlights, courtStairs, GATED, LEVEL_COURT, mountStairs, poolEdge, wilsonFootprint } from "./monuments";
import { hullOf } from "./roadRoute";
import { SPOTS } from "./stageSpots.mjs";
import { inSea, precinctPart } from "./cityWorks";
import { riversideOf } from "./riversides";
import { overgrown, ruinSteps, stoodBefore } from "./townRuins";
import { RUINED, REAL_TOWNS, TOWNS, distToSegment, fallDelay, generatedEra, housesFor, inShape, localHousesFor, inside, seeded, surfaceOf, yawOfBearing, type BuildContext, type Built, type Building, type Era, type LatLon, type Raised, type Seeded, type Street, type TownPlace, type Taken, type Walker } from "./townData";
import { fitToSlopeSteps, type Plot } from "./townSlopes";
import { pathSteps, trimmed } from "./townStreets";
import { BUILT, BURY, CELLAR, FOOTING_MIN, LEANS, PROPS, buildOf, footingColor, hashOf, houseExtras, houseShape, houseVariety, gapBetween, sampleFootprint, samplesFor, setHouseVariety, sinkOf, TURNED, yardColor, type Box, SET_BACK, SLAB } from "./townStanding";
import { agedColor, roomLook, upperRoom, wingSteps } from "./townRooms";
import { boxesNear, folkSteps } from "./townFolk";
import { givenUp, insulaSteps, inVillage } from "./townInsulae";
import { COURT_THICK, bankSteps, homeBox, streetsIn, yardSteps, type Based, type Foot, type Fronted, type Home } from "./townYards";
import { doorSteps, type Doorway } from "./townDoors";
import { housesInReach } from "./townWalkers";

// Kept here for those who import them from the towns' building (towns.ts, the worker).
export { RUINED, REAL_TOWNS, TOWNS, fallDelay, generatedEra, inShape, inside, seeded, surfaceOf, type BuildContext, type Built, type Building, type Era, type LatLon, type Raised, type Seeded, type Street, type TownPlace, type Taken, type Walker };
export { hashOf, houseExtras, houseShape, setHouseVariety };
export { geometryFrom, monumentKey, packBuilt, packGeometry, unpackBuiltSteps, type BuiltData } from "./townPack";

// Gates: in walls of mud brick on a stone base (Jericó, Egypt, Mesopotamia)
// the Meshy city-gate model, made in that very style, set in a gap of its
// width at street height; in stone walls (Jerusalén's limestone, basalt,
// ashlar) gates built in code with the walls, two towers in the same stone
// and a passage at street height: there the model's red brick clashed and
// stood lower than the wall (both tried, 2026-12-09).
const GATE_MODEL_WIDTH = 16;
// Lanes at most for a grown town's hectares: a limit against a runaway, well
// over what fills it (with 700 for any size, 38% of Nínive's 103 ha had no
// street and so no house). Cities over 40 ha have wider blocks (`spread`),
// with open ground in them, and Babilonia's 470 ha wider still.
const STREETS_PER_HA = 40;
/** The share of Roma that is its rich quarter (ours). */
const RICH_SHARE = 0.2;
const gateModelFor = (spec: WallSpec) => spec.baseH > 0;

/** The plaster of the Greek and Roman cities' blocks: cream in the drawing of Roma's (TNM de estudio); the others are ours. */
const STREET_FRONTS = ["#e4d6bd", "#e4d6bd", "#dcc39c", "#d3ae8c", "#e9e0d0"];
/**
 * A town as it stood in a year, built in steps (each `yield` a few
 * milliseconds at most for Jerusalén on a phone): the frame budget
 * (frameWork.ts) runs them between frames, so a town is no longer one lump of
 * 0.3–0.7 s on the main thread.
 */
export function* buildEraSteps(townId: string, era: Era, year: number, outerCtx: BuildContext, skipWall = false, skipYards = false): Generator<unknown, Built, undefined> {
  // A river through the town (Babilonia) is water for everything built here;
  // the ground's data there is too coarse to know it (cityRiver.ts).
  const river = era.river ? cityRiver(era.river, era.walls, outerCtx.project) : null;
  const waterside = era.waterside ? cityWaterside(era.waterside, era.walls, era.gates, outerCtx.project) : null;
  const wet = river ?? waterside ?? riversideOf(townId, outerCtx.project);
  const ctx: BuildContext = wet ? { ...outerCtx, waterAt: (x, z) => outerCtx.waterAt(x, z) || wet.wetAt(x, z) } : outerCtx;
  // A city in ruins whose plan is known: laid first as it stood, to break it where it was (townRuins.ts).
  const stood = stoodBefore(townId, era);
  const before = stood ? yield* buildEraSteps(townId, stood, era.from - 1, { ...outerCtx, crowdCap: 0 }, true, skipYards) : null;
  const random = seeded(`${townId}/${era.id}`);
  const look = era.look ?? { style: "levant" as Style, israel: true };
  const profile = cityProfile(townId, year, look.style, look.israel, era.open);
  // The town's stone and its streets (row 2): the Greek and Roman towns'
  // streets paved with slabs of their stone; elsewhere packed earth, as
  // Jerusalén's were (plans/research/jerusalem.md §4: unpaved), darker on
  // Galilee's basalt soil, the silt's colour in Egypt and Mesopotamia.
  const land = townStone(townId, look.style);
  const paved = look.style === "classical";
  const paving = paved
    ? land === "marble"
      ? "#bdb5a5"
      : "#a49a86"
    : land === "basalt"
      ? "#6e6558"
      : look.style === "egypt" || look.style === "mesopotamia"
        ? "#9a8566"
        : "#8f7a5a";
  const models: ModelInstance[] = [];
  const blocks: Instance[] = [];
  let wallHouse: ModelInstance | undefined;
  // Platforms (the temple mount): what stands inside them stands on their top.
  const platforms: { x: number; z: number; w: number; d: number; yaw: number; top: number; shape?: number[] }[] = [];
  const ground = (x: number, z: number) => {
    let y = ctx.groundAt(x, z);
    for (const p of platforms) {
      const dx = x - p.x;
      const dz = z - p.z;
      // Most ground asked for is far from it: told without turning (its corners
      // stand out a little of the square its size gives: hence twice).
      if (Math.abs(dx) + Math.abs(dz) > (p.w + p.d) * (p.shape ? 2 : 1)) continue;
      const lx = dx * Math.cos(p.yaw) - dz * Math.sin(p.yaw);
      const lz = dx * Math.sin(p.yaw) + dz * Math.cos(p.yaw);
      if (p.shape ? inShape(lx, lz, p.shape) : Math.abs(lx) < p.w / 2 && Math.abs(lz) < p.d / 2) y = Math.max(y, p.top);
    }
    return y;
  };
  // A platform's outline in its own frame (world units), from its corners.
  const shapeOf = (b: Building, x: number, z: number, yaw: number) =>
    b.id === "acropolis" ? ACROPOLIS_TOP.map((v) => v * METER) : b.polygon?.flatMap(([lat, lon]) => {
      const [px, pz] = ctx.project(lat, lon);
      const dx = px - x;
      const dz = pz - z;
      return [dx * Math.cos(yaw) - dz * Math.sin(yaw), dx * Math.sin(yaw) + dz * Math.cos(yaw)];
    });
  const exists = (b: { from?: number; until?: number }) => (b.from == null || year >= b.from) && (b.until == null || year < b.until);
  // Stone footings under the buildings on slopes (blocks, drawn many at
  // once). A house's base has the house's own sides: a wide one with a lower
  // step before it read as a tower on a pyramid, a quarter of them, where the
  // ground is steep. A tall one is the house's lower storey, dug into the hill;
  // the yards beside it are the terraces (townYards.ts). Steps go up to its
  // door.
  // (A house's in Galilee as its yard's walls: in the bare basalt's near black it stuck out under the house as a slab.)
  const houseStone = (id: string) => (footingColor(id, land) === footingColor("house-bas") ? yardColor(id, land) : footingColor(id, land));
  // `w`, `d`: the building's own footprint.
  // `room`: how far it may reach out on each side (metres): not into the house next door.
  // `fitted`: turned to its slope, its terrace laid later (townYards.ts bankSteps).
  const footing = (inst: ModelInstance, w: number, d: number, bottom: number, top: number, room = 9, fitted = false) => {
    const color = inst.model.startsWith("house-") ? agedColor(houseStone(inst.model), inst.position.x, inst.position.z) : footingColor(inst.model, land);
    const box = (grow: number, up: number, kind: number = KIND.footing) =>
      blocks.push({ part: "box", x: inst.position.x, z: inst.position.z, y: bottom - 0.3 * METER, w: w + grow * METER, h: up - bottom + 0.3 * METER, d: d + grow * METER, yaw: inst.yaw, color, kind });
    const drop = (top - bottom) / METER;
    if (!inst.model.startsWith("house-")) {
      box(-0.07 * (Math.min(w, d) / METER), top);
      return;
    }
    const out = Math.min(0.2, Math.max(0.04, room * 2));
    box(out, top, drop > CELLAR ? KIND.cellar : KIND.footing);
    if (fitted) return;
    doors.push({ h: { inst, w, d }, top, out, color });
  };
  // The doors on ground lower than their floor: their steps are laid last (townDoors.ts).
  const doors: Doorway[] = [];
  // The houses' terraces wait until every house stands: one reaches out no
  // further than its neighbour's wall.
  let terraces: Based[] | null = [];
  // The houses turned to their slope, for the terraces before their doors (townYards.ts).
  const fronts: Fronted[] = [];
  const homes: Home[] = [];
  function* terraceSteps(): Generator<string, void, undefined> {
    const list = terraces ?? [];
    const fitted = new Set(fronts.map((h) => h.inst));
    terraces = null;
    const grid = pointGrid([{ points: homes.map((h) => [h.inst.position.x, h.inst.position.z]), width: 0 }]);
    for (const [n, t] of list.entries()) {
      if (n % 128 === 127) yield "terraces";
      let room = 9 * METER;
      const { x, z } = t.inst.position;
      const reach = (Math.hypot(t.w, t.d) / 2 + 9 * METER);
      grid.near(x, z, reach, (_, i) => {
        const o = homes[i];
        if (o.inst !== t.inst) room = Math.min(room, gapBetween(homeBox(t), homeBox(o)));
      });
      footing(t.inst, t.w, t.d, t.bottom, t.top, room / METER - 0.05, fitted.has(t.inst));
    }
  }
  // `dig`: a house fitted to its slope (townSlopes.ts), facing down it: how deep (m) its back is in the hill.
  const model = (id: string, x: number, z: number, yaw: number, scale = 1, stretch?: [number, number, number], dig?: number) => {
    // A generic person (one of a handful of models, in every crowd) of
    // their own height: within 6% either way, about the spread of a
    // people's heights; their clothes vary in the shader (webgpu/dress.ts).
    if (houseVariety() && isGeneric(id) && scale === 1) scale = 0.94 + 0.12 * hashOf(x, z, 7);
    // And of their own build, thinner or stouter (a child less so).
    const person = houseVariety() && isGeneric(id) && !stretch;
    const own = person ? buildOf(id, x, z) : dig != null || (stretch && id.startsWith("house-")) ? stretch : stretch ? undefined : houseShape(id, x, z);
    if (own) stretch = own;
    const inst: ModelInstance = { model: id, position: new THREE.Vector3(x, 0, z), yaw, scale, stretch };
    if (own) inst.varied = true;
    const m = MODELS[id]?.meters;
    const built = m && BUILT.test(id);
    if (!m || (!built && !PROPS.has(id))) {
      inst.position.y = ground(x, z);
    } else {
      const k = scale * METER;
      const hw = (m[0] * k * (stretch?.[0] ?? 1)) / 2;
      const hd = (m[2] * k * (stretch?.[2] ?? 1)) / 2;
      const f = sampleFootprint(ground, x, z, yaw, hw, hd, samplesFor(hw, hd));
      if (built) {
        // The floor at the uphill side, sunk into it a little (a gate: at the
        // street going through it); a footing down to the lowest ground.
        const big = Math.max(hw, hd) > 20 * METER;
        const house = terraces && id.startsWith("house-");
        const slab = (SLAB[id] ?? 0) * scale * (stretch?.[1] ?? 1) * METER;
        let floor = id === "city-gate" ? ground(x, z) : Math.max(f.mean, f.max - (big ? 1.5 : BURY) * METER);
        if (house && dig != null) {
          // Its floor over the highest ground along its front wall, which
          // stands back from its box's edge (by the edge, or by the
          // middle alone, a hill that rises to one side came up over the door
          // and over the near edge of its terrace, which then read as a loose
          // wall), or as low as it may be dug.
          const lz = hd - SET_BACK * METER;
          const c = Math.cos(yaw);
          const s = Math.sin(yaw);
          let before = -Infinity;
          for (const lx of [-hw, -hw / 2, 0, hw / 2, hw]) before = Math.max(before, ground(x + lx * c + lz * s, z - lx * s + lz * c));
          floor = Math.max(before + 0.15 * METER, f.max - dig * METER);
        } else if (house) {
          // Dug into a steep hill, but its door no deeper than it always was:
          // where the street runs above it, the door is on the lower side and
          // the street passes behind, by the roof.
          const lz = hd + 0.4 * METER;
          const sin = Math.sin(yaw) * lz;
          const cos = Math.cos(yaw) * lz;
          let door = ground(x + sin, z + cos);
          const back = ground(x - sin, z - cos);
          if (door - back > TURNED * METER) {
            inst.yaw += Math.PI;
            door = back;
          }
          floor = Math.min(floor, Math.max(door - 0.3 * METER, f.max - sinkOf(id, (f.max - f.min) / METER, m[1] * scale * (stretch?.[1] ?? 1)) * METER));
        }
        inst.position.y = floor - 0.1 * METER - slab;
        if (house) homes.push({ inst, w: hw * 2, d: hd * 2 });
        if (house && dig != null) fronts.push({ inst, w: hw * 2, d: hd * 2, floor });
        if (floor - f.min > FOOTING_MIN * METER) {
          const top = floor + 0.05 * METER;
          if (house) terraces!.push({ inst, w: hw * 2, d: hd * 2, bottom: f.min, top });
          else footing(inst, hw * 2, hd * 2, f.min, top);
        }
      } else if (LEANS.test(id)) {
        // Leaning with the ground under it, a little at most.
        const c = Math.cos(yaw);
        const s = Math.sin(yaw);
        const gx = (ground(x + hw * c, z - hw * s) - ground(x - hw * c, z + hw * s)) / (2 * hw || 1);
        const gz = (ground(x + hd * s, z + hd * c) - ground(x - hd * s, z - hd * c)) / (2 * hd || 1);
        const lim = 0.2;
        inst.tilt = [Math.max(-lim, Math.min(lim, -Math.atan(gz))), Math.max(-lim, Math.min(lim, Math.atan(gx)))];
        inst.position.y = f.mean - 0.05 * METER;
      } else {
        inst.position.y = f.min + (f.max - f.min) * 0.4 - 0.05 * METER;
      }
    }
    models.push(inst);
    if (own) {
      const upper = upperRoom(inst, yardColor(id, land));
      // (With the yards: too small to see from where a town has none.)
      if (upper && !skipYards) blocks.push(upper.block);
      models.push(...houseExtras(inst, upper?.spot));
    }
    return inst;
  };
  // The ground levelled under the great buildings (pads.ts), before anything
  // is set on it: each at the mean height of the hill under it, the
  // biggest first, and none for what stands on a bigger one (or on a
  // platform: the temple mount is built up to its own top).
  // (A ruin keeps those of what stood there: its walls are on that ground.)
  const pads: Pad[] = [...(before?.padsIn ?? [])];
  const onPad = (x: number, z: number) =>
    pads.some((p) => {
      const dx = x - p.x;
      const dz = z - p.z;
      return Math.abs(dx * Math.cos(p.yaw) - dz * Math.sin(p.yaw)) < p.hw && Math.abs(dx * Math.sin(p.yaw) + dz * Math.cos(p.yaw)) < p.hd;
    });
  const platformBoxes = era.buildings
    .filter((b) => b.platform && exists(b))
    .map((b) => {
      const c = ctx.project(b.lat, b.lon);
      const yaw = yawOfBearing(b.yaw);
      return { c, hw: (b.w * METER) / 2, hd: (b.d * METER) / 2, yaw, shape: shapeOf(b, c[0], c[1], yaw) };
    });
  /** Whether a point is on a platform (within `pad` of its edge). */
  const onPlatform = (x: number, z: number, pad = 0) =>
    platformBoxes.some(({ c: [px, pz], hw, hd, yaw, shape }) => {
      const dx = x - px;
      const dz = z - pz;
      const lx = dx * Math.cos(yaw) - dz * Math.sin(yaw);
      const lz = dx * Math.sin(yaw) + dz * Math.cos(yaw);
      return shape ? inShape(lx, lz, shape, pad) : Math.abs(lx) < hw + pad && Math.abs(lz) < hd + pad;
    });
  for (const b of [...era.buildings].sort((a, c) => c.w * c.d - a.w * a.d)) {
    // Some tens of metres across at least: the ground's mesh has a vertex every 30 m.
    // (By the short side: a long narrow wall or stair follows the hill.)
    // (Nor for what stands in the sea: the shore beside it was dug down to the seabed.)
    if (!exists(b) || b.platform || b.ruin || b.road || inSea(b.id) || Math.min(b.w, b.d) < 20) continue;
    const [x, z] = ctx.project(b.lat, b.lon);
    if (onPlatform(x, z) || onPad(x, z)) continue;
    const yaw = yawOfBearing(b.yaw);
    const hw = (b.w * METER) / 2;
    const hd = (b.d * METER) / 2;
    const f = sampleFootprint(ctx.baseGroundAt, x, z, yaw, hw, hd, samplesFor(hw, hd));
    // Flat a little beyond its walls (a cell of the mesh corner to corner),
    // back to the hill over two more.
    pads.push({ x, z, hw, hd, yaw, y: f.mean, flat: 30 * METER, ramp: 60 * METER, limit: 12 });
  }
  // The pools with the edge round them (monuments.ts), turned as the maps are; a level place for each, as for the buildings.
  const wallLines = [era.walls.length ? [...era.walls, era.walls[0]] : [], ...era.inner.filter(exists).map((w) => w.path)].map((line) => line.map(([lat, lon]) => ctx.project(lat, lon)));
  const pools = era.water.map((w) => {
    let [x, z] = ctx.project(w.lat, w.lon);
    const edge = 2 * poolEdge(w.id);
    const [wide, deep] = [(w.w + edge) * METER, (w.d + edge) * METER];
    // Clear of the walls, on the side its middle is on: their places are
    // approximate, and the wall of Ezequías' day ran through the lower pool.
    for (let tries = 0; tries < 8; tries++) {
      let push: [number, number] | null = null;
      let most = 0;
      for (const line of wallLines)
        for (let i = 0; i + 1 < line.length; i++) {
          const [[x0, z0], [x1, z1]] = [line[i], line[i + 1]];
          const t = Math.max(0, Math.min(1, ((x - x0) * (x1 - x0) + (z - z0) * (z1 - z0)) / ((x1 - x0) ** 2 + (z1 - z0) ** 2 || 1)));
          const [ox, oz] = [x - x0 - (x1 - x0) * t, z - z0 - (z1 - z0) * t];
          const d = Math.hypot(ox, oz) || 1e-9;
          const short = (wide * Math.abs(ox) + deep * Math.abs(oz)) / (2 * d) + 9 * METER - d;
          if (short > most) [most, push] = [short, [(ox / d) * short, (oz / d) * short]];
        }
      if (!push) break;
      x += push[0];
      z += push[1];
    }
    return { id: w.id, x, z, wide, deep, hw: wide / 2, hd: deep / 2, yaw: 0 };
  });
  for (const { x, z, hw, hd } of pools) {
    // (The small ones too: on its slope Guihón's spring stood as a box of stone 3 m high.)
    if (onPlatform(x, z) || onPad(x, z)) continue;
    const f = sampleFootprint(ctx.baseGroundAt, x, z, 0, hw, hd, samplesFor(hw, hd));
    pads.push({ x, z, hw, hd, yaw: 0, y: f.mean, flat: 12 * METER, ramp: 45 * METER, limit: 12 });
  }
  const kept = ctx.setPads(townId, pads);
  const ring = era.walls.length ? era.walls.map(([lat, lon]) => ctx.project(lat, lon)) : null;
  // What is built on: all that the walls hold, but where the plan says how much of it was (`built`).
  const poly = era.built ? era.built.map(([lat, lon]) => ctx.project(lat, lon)) : ring;
  const [cx, cz] = poly
    ? [poly.reduce((a, p) => a + p[0], 0) / poly.length, poly.reduce((a, p) => a + p[1], 0) / poly.length]
    : ctx.project(...(ctx.centerOf(townId) ?? [0, 0]));

  // The walls (cityWalls.ts): planned here, built once the streets are laid
  // (a street through an inner wall makes a gate in it).
  const walled = !!poly && !era.open && !era.fate;
  const radius0 = ring ? Math.max(...ring.map(([x, z]) => Math.hypot(x - cx, z - cz))) / METER : 0;
  const spec = wallSpec({ town: townId, era: era.id, style: look.style, basalt: profile.houses === "basalt", judean: profile.houses === "judean", radius: radius0 });
  const half = spec.thick / 2;
  // A walled town of the land: built up wall to wall between its houses
  // (townInsulae.ts), some of whose plots go to that too. (From afar neither.)
  const landHouses = localHousesFor(era, ctx.centerOf(townId));
  // (Of the Greek and Roman ones only as far north as Damasco: in Antioquía or
  // Tarso such houses are a few among others.)
  const inLand = (ctx.centerOf(townId)?.[0] ?? 90) < 33.7;
  // And of Mesopotamia's, all of them (townInsulae.ts `river`).
  // Egypt's too: its larger houses stood round open courts (Perspicacia «Egipto»).
  const riverLand = look.style === "mesopotamia" || look.style === "egypt";
  // And the villages, more loosely (`village`).
  const village = era.open === "village" && look.style === "levant" && !!poly && !era.fate;
  // And the Greek and Roman cities, where the land's own rooms do not fill them: blocks under tiles.
  const tiled = look.style === "classical" && !(landHouses?.length && inLand) ? (townId === "roma" ? "roma" : "other") : undefined;
  const dense = (walled || village) && !era.razed && (look.style === "levant" || riverLand || !!tiled || (!!landHouses?.length && inLand)) && !skipYards && houseVariety();
  const gateModel = gateModelFor(spec);
  const planGatePoints = era.gates.map((g) => ctx.project(g.lat, g.lon));
  // Where each gate of the ring stands and its way out, square to the wall.
  const gateScale = spec.gateScale ?? 1;
  const gateWidth = gateModel ? GATE_MODEL_WIDTH * gateScale : 0;
  const gateSpots = walled ? gatesOnRing(ring!, planGatePoints, spec, gateWidth) : [];
  // The plan's gates not on the ring: an inner wall's own.
  const ringGates = new Set(gateSpots.map((g) => g.index));
  const innerPlanGates = planGatePoints.filter((_, i) => !ringGates.has(i));
  const innerLines = era.inner.filter(exists).map((w) => w.path.map(([lat, lon]) => ctx.project(lat, lon)));
  // The inner walls' gates where the streets go through them.
  const innerGates: [number, number][][] = innerLines.map(() => []);
  yield "1";
  // A gate that opens onto the temple mount leads into its courts, not to a street.
  const platformGate = (g: { x: number; z: number; out: [number, number] }) => {
    const d = (half + 8) * METER;
    return onPlatform(g.x - g.out[0] * d, g.z - g.out[1] * d);
  };

  // The buildings, where and as large as the maps show them.
  // Where the great buildings and pools stand: their footprints, turned as they are.
  const taken: Taken[] = [];
  // The stairs up to the temple mount's gates (monuments.ts): no house on
  // them. Not in `taken`: the streets run up to them, and a house left out
  // after its draws leaves the seeded layout after it as it was.
  const stairs: Taken[] = [];
  // The great streets with a portico along each side: the same, and once the
  // houses stand, a street of their own between the two (`porticoes`).
  const avenues: { of: Building; box: Taken; street: Street }[] = [];
  /** Where a great street runs: on the grid's middle line, as far as the walls. */
  const avenueLine = (b: Building, x: number, z: number, yaw: number) => {
    const first = era.gates[0];
    if (poly && first && era.layout !== "organic") {
      const [gx, gz] = ctx.project(first.lat, first.lon);
      const grid = Math.atan2(cx - gx, cz - gz);
      yaw = grid + (Math.round((yaw - grid) / (Math.PI / 2)) * Math.PI) / 2;
      const along = (x - cx) * Math.sin(yaw) + (z - cz) * Math.cos(yaw);
      [x, z] = [cx + along * Math.sin(yaw), cz + along * Math.cos(yaw)];
    }
    const at = (t: number, across = 0): [number, number] => [x + t * Math.sin(yaw) + across * Math.cos(yaw), z + t * Math.cos(yaw) - across * Math.sin(yaw)];
    const free = (t: number) =>
      !poly ||
      [-1, 0, 1].every((s) => {
        const p = at(t, (s * b.w * METER) / 2);
        return inside(p[0], p[1], poly) && poly.every((q, i) => distToSegment(p[0], p[1], q, poly[(i + 1) % poly.length]) > (half + 12) * METER);
      });
    const end = (s: number) => {
      let t = 0;
      while (t < (b.d * METER) / 2 && free(s * (t + METER))) t += METER;
      return s * t;
    };
    const [from, to] = [end(-1), end(1)];
    const n = Math.round((to - from) / (4 * METER));
    const [mx, mz] = at((from + to) / 2);
    return { box: { x: mx, z: mz, hw: (b.w * METER) / 2, hd: (to - from) / 2, yaw }, points: Array.from({ length: n + 1 }, (_, i) => at(from + ((to - from) * i) / n)) };
  };
  const porticoes: Taken[] = [];
  const onAny = (boxes: Taken[], x: number, z: number, d: number) => {
    const over = (t: Taken) => Math.abs((x - t.x) * Math.cos(t.yaw) - (z - t.z) * Math.sin(t.yaw)) < t.hw + d && Math.abs((x - t.x) * Math.sin(t.yaw) + (z - t.z) * Math.cos(t.yaw)) < t.hd + d;
    return boxes.some(over);
  };
  const onAvenue = (x: number, z: number, d: number) => onAny(avenues.map((a) => a.box), x, z, d);
  const onStairs = (x: number, z: number, d: number) => onAny(stairs, x, z, d) || onAvenue(x, z, d);
  // Before the gate of a palace or temple (monuments.ts GATED): streets may come up to it, no house.
  const forecourts: Taken[] = [];
  const inFront = (x: number, z: number) =>
    forecourts.some((t) => Math.abs((x - t.x) * Math.cos(t.yaw) - (z - t.z) * Math.sin(t.yaw)) < t.hw && Math.abs((x - t.x) * Math.sin(t.yaw) + (z - t.z) * Math.cos(t.yaw)) < t.hd);
  // Where the streets to the temple mount's west gates start.
  const gateStreets: [number, number][] = [];
  const inTaken = (x: number, z: number, d = 0) =>
    taken.some((t) => {
      const dx = x - t.x;
      const dz = z - t.z;
      if (Math.abs(dx) > t.hw + t.hd + d || Math.abs(dz) > t.hw + t.hd + d) return false;
      return Math.abs(dx * Math.cos(t.yaw) - dz * Math.sin(t.yaw)) < t.hw + d && Math.abs(dx * Math.sin(t.yaw) + dz * Math.cos(t.yaw)) < t.hd + d;
    });
  // Where an account is staged among its houses (`inTown`, tableaux.json):
  // no house, yard, stall or grown lane, whatever the plan round it. Jonás
  // preached at a crossroads until the lanes moved, and then in a house.
  const clearings = ctx.clearings.flatMap(([lat, lon, r, of]): [number, number, number][] => {
    if (of !== undefined && !(of >= era.from && of < era.until)) return [];
    const [x, z] = ctx.project(lat, lon);
    return poly && !era.razed && inside(x, z, poly) ? [[x, z, r * METER]] : [];
  });
  const inClearing = (x: number, z: number, d = 0) => clearings.some(([a, b, r]) => Math.hypot(x - a, z - b) < r + d);
  // From a house's middle to its corner, at most.
  const HOUSE_REACH = 8 * METER;
  type Span = { min: number; max: number };
  let esplanade: Span | null = null;
  // The platforms first, then the stairs that come up to a court and the level
  // courts, the wider before the one inside it: the rest stands on them.
  const turnOf = (b: Building) => (b.platform ? 0 : b.id in LEVEL_COURT ? 2 : era.buildings.some((c) => c.id in LEVEL_COURT) && b.id.startsWith("escalera") ? 1 : 3);
  for (const b of [...era.buildings].sort((a, c) => turnOf(a) - turnOf(c) || (a.id in LEVEL_COURT ? c.w * c.d - a.w * a.d : 0))) {
    if (!exists(b)) continue;
    const [x, z] = ctx.project(b.lat, b.lon);
    const yaw = yawOfBearing(b.yaw);
    if (b.road) {
      const { box, points } = avenueLine(b, x, z, yaw);
      avenues.push({ of: b, box, street: { points, width: b.road * METER } });
      const deep = (b.w - b.road) / 2;
      for (const s of [-1, 1]) {
        const off = (s * (b.w - deep) * METER) / 2;
        porticoes.push({ ...box, x: box.x + off * Math.cos(box.yaw), z: box.z - off * Math.sin(box.yaw), hw: (deep * METER) / 2 });
      }
      continue;
    }
    const shape = b.platform ? shapeOf(b, x, z, yaw) : undefined;
    // Kept from the houses: its footprint (a platform's outline's box), and
    // on the temple mount Wilson's bridge, whose arches stand over the
    // Tiropeón (monuments.ts).
    const keep = (x0: number, z0: number, x1: number, z1: number) => {
      const mx = (x0 + x1) / 2;
      const mz = (z0 + z1) / 2;
      taken.push({ x: x + mx * Math.cos(yaw) + mz * Math.sin(yaw), z: z - mx * Math.sin(yaw) + mz * Math.cos(yaw), hw: Math.abs(x1 - x0) / 2, hd: Math.abs(z1 - z0) / 2, yaw });
    };
    if (shape && b.id !== "acropolis") {
      const xs = shape.filter((_, i) => i % 2 === 0);
      const zs = shape.filter((_, i) => i % 2 === 1);
      keep(Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs));
    } else if (b.id === "acropolis") keep(...(ACROPOLIS_FOOT.map((v) => v * METER) as [number, number, number, number]));
    else if (b.id === "antonia" && !b.model) keep((-b.w / 2 - ANTONIA_FOOT.W) * METER, (-b.d / 2 - ANTONIA_FOOT.N) * METER, (b.w / 2 + ANTONIA_FOOT.E) * METER, (b.d / 2) * METER);
    else taken.push({ x, z, hw: (b.w * METER) / 2, hd: (b.d * METER) / 2, yaw });
    if (GATED.has(b.id)) {
      // 24 m deep and 28 m wide, and the half of a house more.
      const out = (b.d / 2 + 12) * METER;
      forecourts.push({ x: x + out * Math.sin(yaw), z: z + out * Math.cos(yaw), hw: 18 * METER, hd: 16 * METER, yaw });
    }
    if (b.id === "monte-templo") {
      const w = wilsonFootprint(shape?.map((v) => v / METER));
      keep((w.x0 - 2) * METER, w.z0 * METER, (w.x1 + 2) * METER, w.z1 * METER);
    }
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
    // On a slope a building stands on a base: from the lowest ground under
    // it up to the highest (sampled across it, not only at its corners, so
    // no rise in the middle comes through its floor).
    const hw = (b.w * METER) / 2;
    const hd = (b.d * METER) / 2;
    // Herodes' temple courts, one above the other: what stands in them (the
    // altar, the sanctuary, people) stands on their floor (monuments.ts).
    // Both counted from the esplanade: they touch, and the second would
    // stand on the first.
    const level = (COURT_LEVEL[b.id] ?? 0) * METER;
    const footprint: Span = (level && esplanade) || sampleFootprint(ground, x, z, yaw, hw, hd, samplesFor(hw, hd));
    if (level) esplanade = footprint;
    const { min: low } = footprint;
    // (A mole stands on the sea's floor and is so high over the sea; its first metres lie on the shore.)
    const high = inSea(b.id) ? Math.max(0, low) : footprint.max;
    const h = (b.flat ? 0.6 : b.ruin ? Math.min(b.h, 3) : b.h) * METER + (high - low);
    if (b.id in LEVEL_COURT) {
      // One level court on its own retaining walls (monuments.ts levelCourt),
      // with steps before its gates. Low by its number, so that people may
      // walk inside it.
      const over = LEVEL_COURT[b.id] * METER;
      const drop = (high - low) / METER;
      blocks.push({ part: "box", x, z, y: low - 0.5 * METER, w: b.w * METER, h: high - low + over + 3.5 * METER, d: b.d * METER, yaw, color: "#d9d1c0", kind: KIND.plain, monument: { id: b.id, height: 1, slope: drop } });
      platforms.push({ x, z, w: b.w * METER, d: b.d * METER, yaw, top: high + over });
      const place = ([x0, z0, x1, z1]: number[]) => {
        const mx = ((x0 + x1) / 2) * METER;
        const mz = ((z0 + z1) / 2) * METER;
        return { x: x + mx * Math.cos(yaw) + mz * Math.sin(yaw), z: z - mx * Math.sin(yaw) + mz * Math.cos(yaw), yaw };
      };
      for (const { whole, slabs } of courtFlights(b.id, b.w, b.d, drop)) {
        stairs.push({ ...place(whole), hw: ((whole[2] - whole[0]) * METER) / 2, hd: ((whole[3] - whole[1]) * METER) / 2 });
        for (const { box, y } of slabs) platforms.push({ ...place(box), w: (box[2] - box[0]) * METER, d: (box[3] - box[1]) * METER, top: high + over + y * METER });
      }
      continue;
    }
    if (b.flat) {
      // Courts, stairs and paved ways follow the ground: cut along their
      // length into steps no higher than a stair's rise, each on the ground
      // under it (a single slab over a slope floated above its low end,
      // with people walking under its edge). Each step is a surface people
      // stand on.
      const long = b.d >= b.w;
      const L = (long ? b.d : b.w) * METER;
      // (The ziggurat's precinct in 33 at least: its paved ways are some of them.)
      const n = Math.max(b.id === "recinto-etemenanki" ? 33 : 1, Math.min(Math.ceil((high - low) / (0.3 * METER)), Math.floor(L / (1.2 * METER)), 160));
      const sw = long ? b.w * METER : L / n;
      const sd = long ? L / n : b.d * METER;
      const paved = b.id === "recinto-etemenanki" || b.id === "via-procesional";
      const slices = Array.from({ length: n }, (_, i) => {
        const t = -L / 2 + ((i + 0.5) * L) / n;
        const [lx, lz] = long ? [0, t] : [t, 0];
        return { t, sx: x + lx * Math.cos(yaw) + lz * Math.sin(yaw), sz: z - lx * Math.sin(yaw) + lz * Math.cos(yaw) };
      });
      const under = ({ sx, sz }: { sx: number; sz: number }) => sampleFootprint(ground, sx, sz, yaw, sw / 2, sd / 2, 3);
      // Babilonia's paving is measured before any of it is laid: a slice took
      // the edge of the last one for ground and lay a kerb higher, and so on
      // in a saw's teeth.
      const measured = paved ? slices.map(under) : null;
      for (const [i, slice] of slices.entries()) {
        const { t, sx, sz } = slice;
        const f = measured ? measured[i] : under(slice);
        const top = f.max + 0.15 * METER;
        // Drawn from its foot, half a metre down, Babilonia's paving was never seen: it lay under the ground.
        const foot = paved ? top - 0.15 * METER : f.min - 0.5 * METER;
        blocks.push({ part: "box", x: sx, z: sz, y: foot, w: sw, h: top - foot, d: sd, yaw, color: "#d9d1c0", kind: KIND.plain, monument: { id: b.id, height: b.id === "recinto-etemenanki" ? precinctPart(t / METER) : 0.15, slope: 0 } });
        platforms.push({ x: sx, z: sz, w: sw, d: sd, yaw, top });
      }
      // The ziggurat's precinct has one wall round it all (its paving is cut
      // in slices). Low by its number, so that people may walk inside it.
      if (b.id === "recinto-etemenanki") blocks.push({ part: "box", x, z, y: low, w: b.w * METER, h: 7 * METER, d: b.d * METER, yaw, color: "#d9d1c0", kind: KIND.plain, monument: { id: "cerca-etemenanki", height: 1, slope: 0 } });
      continue;
    }
    if (b.platform) platforms.push({ x, z, w: b.w * METER, d: b.d * METER, yaw, top: low + h - 0.5 * METER, shape });
    if (b.id === "monte-templo") {
      const { boxes, tops, gates } = mountStairs(b.h, shape?.map((v) => v / METER));
      const place = (q: { x0: number; x1: number; z0: number; z1: number }) => {
        const mx = ((q.x0 + q.x1) / 2) * METER;
        const mz = ((q.z0 + q.z1) / 2) * METER;
        return { x: x + mx * Math.cos(yaw) + mz * Math.sin(yaw), z: z - mx * Math.sin(yaw) + mz * Math.cos(yaw), yaw };
      };
      for (const [gx, gz] of gates) {
        const p = place({ x0: gx, x1: gx, z0: gz, z1: gz });
        gateStreets.push([p.x, p.z]);
      }
      for (const q of boxes) stairs.push({ ...place(q), hw: ((q.x1 - q.x0) * METER) / 2, hd: ((q.z1 - q.z0) * METER) / 2 });
      // People go up the Huldah steps, not through them. The mount's frame
      // counts from its highest corner (its block starts 50 cm under its lowest).
      for (const q of tops) platforms.push({ ...place(q), w: (q.x1 - q.x0) * METER, d: (q.z1 - q.z0) * METER, top: high + (q.y - 0.5) * METER });
    }
    if (level) {
      platforms.push({ x, z, w: b.w * METER, d: b.d * METER, yaw, top: high + level });
      if (b.id === "patio-mujeres")
        for (const q of courtStairs(b.d)) {
          const mx = ((q.x0 + q.x1) / 2) * METER;
          const mz = ((q.z0 + q.z1) / 2) * METER;
          platforms.push({ x: x + mx * Math.cos(yaw) + mz * Math.sin(yaw), z: z - mx * Math.sin(yaw) + mz * Math.cos(yaw), yaw, w: (q.x1 - q.x0) * METER, d: (q.z1 - q.z0) * METER, top: high + q.y * METER });
        }
    }
    blocks.push({
      part: "box",
      x,
      z,
      // (What is left of a temple, on its floor over the earth: level with it, half its stones were buried.)
      y: low - (b.ruin ? 0.2 : 0.5) * METER,
      w: b.w * METER,
      h: h + level,
      d: b.d * METER,
      yaw,
      color: b.ruin ? "#8f8170" : b.flat ? "#d9d1c0" : "#e6dfcf",
      kind: b.flat ? KIND.plain : b.ruin ? KIND.wall : KIND.ashlar,
      monument: { id: b.id, height: b.flat ? b.h : b.ruin ? Math.min(b.h, 3) : b.h, slope: (high - low) / METER, ...(shape && b.id !== "acropolis" ? { shape: shape.map((v) => Math.round((v / METER) * 10) / 10) } : {}) },
    });
  }
  yield "2";
  // The pools (monuments.ts pool): their stone edge over the highest ground
  // round them, the water down inside. As a plate laid at the height of its
  // middle, one end of it hung over the hill and the other was under it.
  for (const p of pools) {
    taken.push({ x: p.x, z: p.z, hw: p.hw, hd: p.hd, yaw: 0 });
    const { min, max } = sampleFootprint(ground, p.x, p.z, 0, p.hw, p.hd, samplesFor(p.hw, p.hd));
    const tall = p.id === "betzata" ? 8 : 2;
    blocks.push({ part: "box", x: p.x, z: p.z, y: min - 0.5 * METER, w: p.wide, h: max - min + tall * METER, d: p.deep, yaw: 0, color: "#d9d1c0", kind: KIND.plain, monument: { id: p.id, height: tall, slope: (max - min) / METER } });
  }

  // Streets and houses (Perspicacia «Calle», «Casa»): a main street from
  // each gate to the market or the middle of the town, round the great
  // buildings; lanes parallel to the first one, with cross streets, all
  // joined into one network (streets.ts); outside each gate, a road on to
  // the nearest highway. The houses stand in back-to-back rows between the
  // lanes, their doors on the street (a dense town of the time).
  const streets: Street[] = [];
  const exits: Street[] = [];
  const fort = era.buildings.find((b) => b.id === "antonia" && !b.model && exists(b));
  const fortBox = fort && (([x, z]) => ({ x, z, hw: (fort.w / 2 + 2) * METER, hd: (fort.d / 2) * METER, yaw: yawOfBearing(fort.yaw) }))(ctx.project(fort.lat, fort.lon));
  const onAntonia = (x: number, z: number) => !!fortBox && onAny([fortBox], x, z, 0);
  // What the walls are built from, once the streets have cut the inner walls' gates.
  const wallOptions = (): WallOptions => ({
    lines: [
      { points: ring!, closed: true, inner: false, gates: planGatePoints, house: era.wallHouse ? ctx.project(era.wallHouse.lat, era.wallHouse.lon) : undefined },
      ...innerLines.map((points, w): WallLine => ({ points, closed: false, inner: true, gates: [...innerPlanGates, ...innerGates[w]] })),
    ],
    spec,
    ground: ctx.groundAt,
    // The temple mount's retaining walls are the town's wall where the line runs along them.
    // And the Antonia's own wall is, where it runs along its east side.
    skip: river ? (x, z) => river.inRiver(x, z) : platformBoxes.length ? (x, z) => onPlatform(x, z, 6 * METER) || onAntonia(x, z) : undefined,
    delayOf: fallDelay,
    gateModelWidth: gateWidth,
    houseWidth: MODELS["rahab-house"].meters[0] * 0.9,
  });
  // Where the walls, towers and gates will stand (also in a town whose walls
  // are left out from afar: its houses are the same). A house is left out
  // after its draws, so the ones after it stay as they were.
  let keepOut: WallKeepOut | null = null;
  /** Whether a house set down so would reach into the walls (half a metre of terrace round it). */
  const inWall = (id: string, x: number, z: number, yaw: number, scale: number) => {
    const m = MODELS[id]?.meters;
    if (!keepOut || !m) return false;
    const own = houseShape(id, x, z);
    return keepOut.hits(x, z, yaw, ((m[0] * scale * (own?.[0] ?? 1)) / 2 + 0.5) * METER, ((m[2] * scale * (own?.[2] ?? 1)) / 2 + 0.5) * METER);
  };
  const houses: [number, number][] = [];
  // The courtyards shared by two or three houses (a town grown by itself).
  const courts: Court[] = [];
  const courtWalls: Box[] = [];
  /** A body's width through each shared courtyard's way in: no door's steps stand there. */
  const courtWays: Box[] = [];
  let network: ReturnType<typeof networkStats> | null = null;
  // The gates and their way out: the walls' gate pieces, or for an open
  // town the plan's gates, outward from its middle.
  const gateWays = (
    walled
      ? gateSpots.map((g) => ({ x: g.x, z: g.z, out: g.out }))
      : era.gates.map((g) => {
          const [x, z] = ctx.project(g.lat, g.lon);
          const len = Math.hypot(x - cx, z - cz) || 1;
          return { x, z, out: [(x - cx) / len, (z - cz) / len] };
        })
  ) as { x: number; z: number; out: [number, number] }[];
  // The market: in the square inside the main gate (Nehemías 8:1), or the
  // agora or forum in the middle of a Greek or Roman city.
  const planGates = era.open ? [] : era.gates.map((g) => ctx.project(g.lat, g.lon));
  // (Atenas' middle is its Acrópolis: the plaza lay to the north-west of it, «Testimonio cabal» cap. 18 párr. 4.)
  const hill = era.buildings.find((b) => b.id === "acropolis" && exists(b));
  const middle: [number, number] = hill ? (([x, z]) => [x - 95 * METER, z - (hill.d / 2 + 45) * METER] as [number, number])(ctx.project(hill.lat, hill.lon)) : [cx, cz];
  const [mx, mz] = profile.market === "gate" && planGates.length ? [planGates[0][0] + (cx - planGates[0][0]) * 0.22, planGates[0][1] + (cz - planGates[0][1]) * 0.22] : middle;
  let streetGrid = pointGrid([]);
  let plazaR = 0;
  // (Jerusalén's own plans name no streets; they were narrow and winding,
  // plans/research/jerusalem.md. Only a Greek or Roman town has a grid.)
  const organic = (era.layout === "organic" || (walled && look.style === "levant" && !era.layout)) && !era.fate;
  const polyArea = poly ? Math.abs(poly.reduce((a, [x, z], i) => a + x * poly[(i + 1) % poly.length][1] - poly[(i + 1) % poly.length][0] * z, 0) / 2) : 0;
  if (poly && !era.razed) {
    const walls: [number, number][][] = [[...ring!, ring![0]], ...innerLines];
    const nearWall = (x: number, z: number, d: number, outerOnly = false) => {
      for (let n = 0; n < (outerOnly ? 1 : walls.length); n++) {
        const line = walls[n];
        for (let i = 0; i + 1 < line.length; i++) {
          const p = line[i];
          const q = line[i + 1];
          // Most stretches are far off: told by their ends alone (asked for every house tried).
          if ((p[0] < x - d && q[0] < x - d) || (p[0] > x + d && q[0] > x + d) || (p[1] < z - d && q[1] < z - d) || (p[1] > z + d && q[1] > z + d)) continue;
          if (distToSegment(x, z, p, q) < d) return true;
        }
      }
      return false;
    };
    const onBuilding = inTaken;
    // Clear of the walls by their thickness (Babilonia's are 6.5 m) and the
    // gates' towers, which stand out on the inside too.
    const clear = Math.max(4, half + 2.5) * METER;
    const open = (x: number, z: number) => inside(x, z, poly) && !nearWall(x, z, clear) && !onBuilding(x, z);
    // The square inside the main gate (or in the middle) stays open: the
    // market, the elders at the gate (Perspicacia «Ciudad», «Calle»).
    const plaza = plazaR = (organic ? Math.min(22, Math.max(10, Math.sqrt(polyArea / METER ** 2) * 0.07)) : 0) * METER;
    const openOrganic = (x: number, z: number) => open(x, z) && Math.hypot(x - mx, z - mz) > plaza && !inClearing(x, z);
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
    // The way to the market from anywhere in the town, round the buildings
    // and along the walls' inside (cells of 6 m).
    // (Over all the walls hold: the ways to the far gates go through its open ground.)
    const xs = ring!.map((p) => p[0]);
    const zs = ring!.map((p) => p[1]);
    const field = yield* pathFieldSteps({
      minX: Math.min(...xs),
      maxX: Math.max(...xs),
      minZ: Math.min(...zs),
      maxZ: Math.max(...zs),
      // Cells of 6 m; coarser in a great generated city (its main ways only need the general line).
      cell: (era.id.startsWith("auto") || wet ? Math.max(6, Math.sqrt(polyArea / METER ** 2) / 90) : 6) * METER,
      free: (x, z) => inside(x, z, ring!) && !nearWall(x, z, Math.max(3, half + 2) * METER, true) && !onBuilding(x, z, 2.5 * METER) && !wet?.wetForStreets(x, z),
      // Through an inner wall only where there is no way round.
      cost: (x, z) => (walls.length > 1 && nearWall(x, z, clear) ? 25 : 1),
      to: [mx, mz],
    });
    yield "3";
    // The main streets: from the gate's passage straight in, then on to the
    // market, or into a main street already laid where they meet it (gates
    // close together share their way in).
    const main = new Set<number>();
    const mainGrid = pointGrid(streets);
    const nearMain = (x: number, z: number, r: number) => {
      let best: [number, number] | null = null;
      let bd = r;
      mainGrid.near(x, z, r, (st, i, d) => {
        if (d < bd) {
          bd = d;
          best = streets[st].points[i];
        }
      });
      return best as [number, number] | null;
    };
    // In past the gate's towers, square to the wall.
    const inset = Math.max(12, half + 9) * METER;
    for (const g of gateWays) {
      if (walled && platformGate(g)) continue;
      const inner: [number, number] = [g.x - g.out[0] * inset, g.z - g.out[1] * inset];
      const route = field.route(field.nearestFree(inner[0], inner[1]), main.size ? (c) => nearMain(...field.centre(c), 5 * METER) != null : undefined);
      const pts: [number, number][] = [[g.x, g.z], inner, ...route];
      const end = pts[pts.length - 1];
      const meet = main.size ? nearMain(end[0], end[1], 6 * METER) : null;
      if (meet) pts.push(meet);
      main.add(streets.length);
      streets.push({ points: resample(pts), width: 6 * METER });
      streets[streets.length - 1].points.forEach((_, i) => mainGrid.add(streets.length - 1, i));
      yield "4";
    }
    // The grid, turned to follow the first main street.
    const gates = planGates.length ? planGates : gateWays.map((g) => [g.x, g.z] as [number, number]);
    const angle = gates.length ? Math.atan2(cz - gates[0][1], cx - gates[0][0]) : 0.3;
    const ux = Math.cos(angle);
    const uz = Math.sin(angle);
    const extent = Math.max(...poly.map(([x, z]) => Math.hypot(x - cx, z - cz)));
    const LANE = 24 * METER;
    const CROSS = 60 * METER;
    // A lane bends gently, as streets did in towns that grew over time. In a
    // city of the land they wind over the hill together, and their cross
    // streets with them, cut short here and there: from above Jerusalén was a
    // ruled grid of lanes 24 m apart, all at one angle.
    const winding = look.style === "levant" && !era.fate;
    const bend = (u: number, v: number) => winding ? (Math.sin(u / (105 * METER) + v / (260 * METER) + 1) * 13 + Math.sin(u / (43 * METER) - v / (120 * METER) + 2) * 5) * METER : Math.sin(u / (70 * METER) + v * 37.0) * 3 * METER + Math.sin(u / (23 * METER) + v * 11.0) * 1 * METER;
    // A town that grew (the generated ones, Salem, Jebús): lanes branching
    // off the main streets, alleys into the corners (townPlan.ts).
    if (organic) {
      const spread = river || waterside ? 2 : polyArea > 4e5 * METER ** 2 ? 1.5 : 1;
      // The market right inside the gate: every alley, led on to the market,
      // ran straight to it, a fan of them (Mahanaim). There they join the
      // nearest lane instead, the way in branching as it goes on.
      const mainLong = [...main].reduce((n, i) => n + streets[i].points.length * 4 * METER, 0);
      // (And in the land's walled towns, whose lanes nobody has drawn: Rabá was
      // such a fan from its market to every wall.)
      const byGate = mainLong < extent * 0.35 || (walled && look.style === "levant");
      yield* growLanesSteps({
        streets,
        main,
        open: openOrganic,
        ground: ctx.groundAt,
        random,
        max: Math.max(700, Math.round((polyArea / METER ** 2 / 1e4) * STREETS_PER_HA) / spread ** 2),
        spread,
        box: { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) },
        alley: (from, onStreet, nearest) => {
          const to = byGate ? nearest(80 * METER) : null;
          if (to) {
            const n = Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / (3 * METER));
            // (Not dead straight, nor from one side of a way to the next as if ruled.)
            const sway = (hashOf(from[0], from[1], 371) - 0.5) * 0.3;
            const way = Array.from({ length: n + 1 }, (_, i): [number, number] => {
              const t = i / n;
              const off = Math.sin(t * Math.PI) * sway;
              return [from[0] + (to[0] - from[0]) * t - (to[1] - from[1]) * off, from[1] + (to[1] - from[1]) * t + (to[0] - from[0]) * off];
            });
            if (n > 1 && way.slice(0, -1).every((p) => openOrganic(...p))) return resample(way);
          }
          const route = field.route(field.nearestFree(from[0], from[1], 3), (c) => onStreet(...field.centre(c)));
          if (route.length < 2 || !onStreet(...route[route.length - 1])) return null;
          const path = resample([from, ...route]);
          return path.length * 4 * METER < 160 * spread * METER ? path : null;
        },
      });
      yield "5";
    } else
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
      yield "6";
    }
    if (!organic && winding) {
      const step = 4 * METER;
      let n = 0;
      for (let u = -extent; u <= extent; u += CROSS * (0.75 + 0.5 * hashOf(n, extent, 381)), n++) {
        let run: [number, number][] = [];
        const flush = () => {
          if (run.length > 2) streets.push({ points: run, width: 3.5 * METER });
          run = [];
        };
        for (let v = -extent; v <= extent; v += step) {
          const uu = u + (Math.sin(v / (75 * METER) + n * 0.6) * 9 + Math.sin(v / (31 * METER) + n * 1.7) * 2) * METER;
          const [x, z] = [cx + ux * uu - uz * v, cz + uz * uu + ux * v];
          // From one lane to the next at least, or not at all.
          const block = Math.floor((v - bend(uu, v) + extent) / LANE);
          if (open(x, z) && hashOf(n, block, 382) > 0.28) run.push([x, z]);
          else flush();
        }
        flush();
      }
    } else if (!organic) for (let u = -extent; u <= extent; u += CROSS) lay(cx + ux * u + uz * extent, cz + uz * u - ux * extent, cx + ux * u - uz * extent, cz + uz * u + ux * extent, 3.5);
    // One network: junctions where streets meet, cut-off stretches joined by
    // an alley along the way to the market (at most 60 m) or left out.
    const joined = joinNetwork(streets, main, (from, onMain) => {
      const route = field.route(field.nearestFree(from[0], from[1], 3), (c) => onMain(...field.centre(c)));
      if (route.length < 2 || !onMain(...route[route.length - 1])) return null;
      const path: [number, number][] = [from, ...route];
      let len = 0;
      for (let i = 1; i < path.length; i++) len += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
      return len < 60 * METER ? path : null;
    });
    yield "7";
    streets.length = 0;
    streets.push(...joined);
    // Up to the temple mount's west gates, from the nearest street on the
    // way to the market. After the others, so that the houses' draws, which
    // pass over what is near a street, stay as they were (`onGateStreet`).
    const gateGrid = pointGrid(streets);
    for (const [gx, gz] of gateStreets) {
      const nearest = (x: number, z: number, r: number) => {
        let best: [number, number] | null = null;
        let bd = r;
        gateGrid.near(x, z, r, (st, i, d) => {
          if (d < bd) {
            bd = d;
            best = streets[st].points[i];
          }
        });
        return best as [number, number] | null;
      };
      const route = field.route(field.nearestFree(gx, gz, 6), (c) => nearest(...field.centre(c), 6 * METER) != null);
      const end = route.length ? nearest(...route[route.length - 1], 8 * METER) : null;
      if (end) streets.push({ points: resample([[gx, gz], ...route, end]), width: 3.5 * METER });
    }
    const gateLanes = pointGrid(streets.slice(joined.length));
    const onGateStreet = (x: number, z: number) => {
      let hit = false;
      gateLanes.near(x, z, 6 * METER, () => (hit = true));
      return hit;
    };
    // Over the river on its bridge, not beside it.
    if (river) for (const st of streets) st.points = st.points.map(river.ontoBridge);
    // Where a street goes through an inner wall, the wall has a gate there
    // (the plans don't name the inner walls' gates; Nehemías 3 names many
    // more gates than the outer wall has).
    innerGates.forEach((list, w) => {
      const line = innerLines[w];
      for (const st of streets)
        for (let i = 0; i + 1 < st.points.length; i++) {
          const [ax, az] = st.points[i];
          const [bx, bz] = st.points[i + 1];
          for (let j = 0; j + 1 < line.length; j++) {
            const [cx2, cz2] = line[j];
            const [dx2, dz2] = line[j + 1];
            // Where the two segments cross, if they do.
            const den = (bx - ax) * (dz2 - cz2) - (bz - az) * (dx2 - cx2);
            if (Math.abs(den) < 1e-14) continue;
            const t = ((cx2 - ax) * (dz2 - cz2) - (cz2 - az) * (dx2 - cx2)) / den;
            const u = ((cx2 - ax) * (bz - az) - (cz2 - az) * (bx - ax)) / den;
            if (t >= 0 && t <= 1 && u >= 0 && u <= 1) list.push([ax + (bx - ax) * t, az + (bz - az) * t]);
          }
        }
    });
    if (walled) keepOut = yield* wallKeepOut(wallOptions(), gateModel ? [MODELS["city-gate"].meters[0] * gateScale, MODELS["city-gate"].meters[2] * gateScale] : undefined);
    yield "keep out";
    // Out of each gate, a road to the nearest highway of the time.
    const highways = ctx.roads().list;
    // (Nor through a pool outside the walls.)
    const outside = (x: number, z: number) => inside(x, z, ring!) || ctx.waterAt(x, z) || onAny(pools, x, z, 4 * METER);
    for (const g of gateWays) {
      exits.push({ points: exitRoad([g.x, g.z], g.out, highways, outside), width: 4.5 * METER });
      yield "8";
    }
    // The gates with a street in (not those onto the temple mount's courts).
    network = networkStats(streets, gateWays.filter((g) => !walled || !platformGate(g)).map((g) => [g.x, g.z] as [number, number]), [mx, mz]);
    streetGrid = pointGrid(streets);
    // Houses in rows between the lanes. A big city gets fewer (gardens and
    // courtyards between).
    const area = Math.abs(poly.reduce((a, [x, z], i) => a + x * poly[(i + 1) % poly.length][1] - poly[(i + 1) % poly.length][0] * z, 0) / 2);
    const keep = area > (300 * METER) ** 2 ? 0.6 : 0.9;
    const houseKinds = housesFor(era, year, profile);
    // The houses made in code are full-size family houses (10-13 m): in a
    // crowded town the plots were smaller.
    const fitOf = (kind: string) => (/^house-(isr|bas|jud|can|egy|mes|cla)-\d+$/.test(kind) ? 0.62 : 1);
    /** A house at x, z: the scale to draw it at, its sides as modelled and half its sides with its own proportions (houseShape). */
    const houseSize = (kind: string, scale: number, x: number, z: number) => {
      const k = scale * fitOf(kind);
      const m = MODELS[kind]?.meters ?? [8, 4, 8];
      const own = houseShape(kind, x, z);
      return { scale: k, w: m[0] * k * METER, d: m[2] * k * METER, hw: (m[0] * k * (own?.[0] ?? 1) * METER) / 2, hd: (m[2] * k * (own?.[2] ?? 1) * METER) / 2 };
    };
    /** The houses stood on their plots, those of the steep ground fitted to it. `off`: where no house's middle may be moved to. */
    const standSteps = function* (plots: Plot[], off: (x: number, z: number) => boolean): Generator<string, void, undefined> {
      const fitted = yield* fitToSlopeSteps({
        plots,
        kinds: houseKinds,
        local: localHousesFor(era, ctx.centerOf(townId)),
        ground,
        streets,
        blocked: (_, b) => !inside(b.x, b.z, poly) || inFront(b.x, b.z) || inClearing(b.x, b.z, HOUSE_REACH) || ctx.waterAt(b.x, b.z) || off(b.x, b.z) || !!keepOut?.hits(b.x, b.z, b.yaw, b.hw + 0.5 * METER, b.hd + 0.5 * METER),
      });
      for (const [n, h] of fitted.entries()) {
        if (n % 32 === 31) yield "stand";
        houses.push([h.x, h.z]);
        // (Not in a village: each house may be an account's.)
        if (dense && !village && givenUp(h.kind, h.x, h.z)) continue;
        model(h.kind, h.x, h.z, h.yaw, h.scale, h.stretch, h.dig);
      }
    };
    if (organic) {
      // Packed along the streets; a great city less so (gardens and open
      // lots), but with no limit on the number: with one, the greater the
      // city, the emptier it stood. Perspicacia «Nínive» puts some 65,000
      // people in Cálah, whose 358 ha held gardens and orchards too
      // («Cálah»): 180 a hectare, about 36 houses of five (the five are a
      // guess). These shares give 35-45 in a city of 100 ha.
      const ha = area / (100 * METER) ** 2;
      const placed = yield* packHousesSteps({
        compounds: era.open === "camp" ? 0 : ha > 70 ? 0.5 : 0.7,
        courts,
        streets,
        open: (x, z) => inside(x, z, poly) && !nearWall(x, z, Math.max(6, half + 3) * METER) && !onBuilding(x, z, 3 * METER) && Math.hypot(x - mx, z - mz) > plaza && !inClearing(x, z, HOUSE_REACH) && !ctx.waterAt(x, z),
        random,
        kinds: era.open === "camp" ? ["tent"] : houseKinds,
        size: houseSize,
        keep: ha <= 10 ? 0.95 : ha <= 20 ? 0.85 : ha <= 40 ? 0.65 : ha <= 70 ? 0.5 : 0.3,
      });
      yield "9";
      const drawn = placed.map((h) => ({ kind: h.kind, x: h.x, z: h.z, yaw: h.yaw, scale: h.scale * fitOf(h.kind) }));
      const plots = (era.open === "village" ? drawn.map(inVillage) : drawn).filter((h) => !inFront(h.x, h.z) && !inWall(h.kind, h.x, h.z, h.yaw, h.scale));
      yield* standSteps(plots, (x, z) => nearWall(x, z, Math.max(6, half + 3) * METER) || onBuilding(x, z, 3 * METER) || Math.hypot(x - mx, z - mz) <= plaza);
      // The shared courtyards: a wall of field stone to the street with its
      // way in, and the families' oven and hand mill inside.
      const near = pointGrid([{ points: houses, width: 0 }]);
      const stood = pointGrid([{ points: homes.map((h) => [h.inst.position.x, h.inst.position.z]), width: 0 }]);
      for (const [n, k] of courts.entries()) {
        if (n % 32 === 31) yield "courts";
        // (A great city keeps only a share of its houses: no yard left without them.)
        let round = 0;
        near.near(k.x, k.z, k.half * 2.6, () => round++);
        if (round < 3 - k.open.length) continue;
        const c = Math.cos(k.yaw);
        const s = Math.sin(k.yaw);
        const at = (lx: number, lz: number): [number, number] => [k.x + lx * c + lz * s, k.z - lx * s + lz * c];
        const yardWall = (lx: number, lz: number, len: number, turn = 0) => {
          const [x, z] = at(lx, lz);
          const yaw = k.yaw + turn;
          const f = sampleFootprint(ground, x, z, yaw, len / 2, COURT_THICK / 2, 3);
          blocks.push({ part: "box", x, z, y: f.min - 0.3 * METER, w: len, h: f.max - f.min + 1.8 * METER, d: COURT_THICK, yaw, color: yardColor(houseKinds[0], land), kind: KIND.footing });
          courtWalls.push({ x, z, yaw, hw: len / 2, hd: COURT_THICK / 2 });
        };
        // Along each side wherever no house stands against it, so that every
        // wall ends at a house or at another wall: the houses are narrower
        // than the yard, and walls laid only on the sides without one stood by
        // themselves in the grass.
        const beside: (Box & { c: number; s: number })[] = [];
        stood.near(k.x, k.z, k.half + 14 * METER, (_, i) => {
          const b = homeBox(homes[i]);
          beside.push({ ...b, c: Math.cos(b.yaw), s: Math.sin(b.yaw) });
        });
        const atHouse = (lx: number, lz: number) => {
          const [x, z] = at(lx, lz);
          return beside.some((b) => {
            const dx = x - b.x;
            const dz = z - b.z;
            const reach = 0.2 * METER;
            return Math.abs(dx * b.c - dz * b.s) < b.hw + reach && Math.abs(dx * b.s + dz * b.c) < b.hd + reach;
          });
        };
        const every = 0.25 * METER;
        const steps = Math.round((k.half * 2) / every);
        const along = Array.from({ length: steps + 1 }, (_, n) => -k.half + (k.half * 2 * n) / steps);
        // (0 the street's, 1 the back, 2 and 3 the left and right.)
        const spotOn = (side: number, t: number, off = 0): [number, number] => {
          const l = (side % 2 ? -1 : 1) * (k.half + off);
          return side < 2 ? [t, l] : [l, t];
        };
        // The way in: in the middle of the street's side; where a house's front
        // stands right behind that, where there is room, on another side if need
        // be. (A wall may run right before a house's door: only a walker passes
        // it there, townQueries.ts `atDoor`. Cut at the doors, each was two blocks
        // to draw for one, and the yard no longer read as closed.)
        const half = 0.9 * METER;
        const room = (side: number, t: number, off: number, deep: number) => {
          const [lx, lz] = spotOn(side, t, off);
          const [x, z] = at(lx, lz);
          const b: Box = { x, z, yaw: k.yaw + (side < 2 ? 0 : Math.PI / 2), hw: half * 0.9, hd: deep / 2 };
          return !beside.some((h) => gapBetween(b, h) < 0);
        };
        const wayIn = (() => {
          const middle = { side: 0, t: 0 };
          if (room(0, 0, -0.45 * METER, 0.9 * METER)) return middle;
          const spots = along.filter((t) => Math.abs(t) < k.half - 1.2 * METER).sort((p, q) => Math.abs(p) - Math.abs(q));
          for (const deep of [1.5 * METER, 0.9 * METER])
            for (const side of [0, 2, 3, 1])
              for (const t of spots) if (room(side, t, -deep / 2, deep) && (side === 0 || room(side, t, deep / 2, deep))) return { side, t };
          return middle;
        })();
        const [wx, wz] = at(...spotOn(wayIn.side, wayIn.t));
        courtWays.push({ x: wx, z: wz, yaw: k.yaw + (wayIn.side < 2 ? 0 : Math.PI / 2), hw: 0.45 * METER, hd: 0.6 * METER });
        for (let side = 0; side < 4; side++) {
          const way = wayIn.side === side ? wayIn.t : null;
          let from: number | null = null;
          for (let n = 0; n <= steps + 1; n++) {
            const t = -k.half + (k.half * 2 * n) / steps;
            const bare = n <= steps && !(way !== null && Math.abs(t - way) < half) && !atHouse(...spotOn(side, t));
            if (bare) from ??= t;
            else if (from != null) {
              // Into the house that stopped it, or to the corner; not over the way in.
              const to = t - (k.half * 2) / steps;
              const more = (end: number) => (way !== null && Math.abs(end - way) <= half + 0.3 * METER ? 0 : k.half - Math.abs(end) < 0.1 * METER ? 0.25 : 0.6) * METER;
              const a = from - more(from);
              const b = to + more(to);
              if (to - from > 0.3 * METER) yardWall(...spotOn(side, (a + b) / 2), b - a, side < 2 ? 0 : Math.PI / 2);
              from = null;
            }
          }
        }
        model("bread-oven", ...at(-0.55 * k.half, -0.35 * k.half), k.yaw);
        if (hashOf(k.x, k.z, 5) < 0.6) model("hand-mill", ...at(0.45 * k.half, 0.2 * k.half), k.yaw + 0.6);
      }
    } else
    {
      const camp = era.open === "camp";
      const broad = houseKinds.reduce((a, k) => a + (MODELS[k]?.meters[0] ?? 8), 0) / houseKinds.length > 9;
      const placed = yield* rowHousesSteps({
        middle: [cx, cz],
        along: [ux, uz],
        extent,
        lane: LANE,
        width: 3.5 * METER,
        bend,
        together: winding,
        streets,
        near: streetGrid,
        random,
        kinds: camp ? ["tent"] : houseKinds,
        // One house every so many metres of a row (the lots between are courtyards
        // and gardens): about as many houses as when the plots were 8.5 m each
        // and `keep` the share of them built on. (The narrower houses find
        // room where the broad ones don't, so they are asked for less often.)
        pitch: ((camp ? 16 : keep === 0.9 ? 8.5 : broad ? 9 : 10.2) / keep) * METER,
        size: houseSize,
        open: (x, z) => inside(x, z, poly) && !nearWall(x, z, Math.max(9, half + 6) * METER) && !onBuilding(x, z, 5 * METER) && !onAny(stairs, x, z, 6 * METER) && !onGateStreet(x, z) && !inClearing(x, z, HOUSE_REACH) && !ctx.waterAt(x, z),
      });
      yield "11";
      // (Off a great street only now: left out before their draws, half the town's other houses moved.)
      yield* standSteps(placed.filter((h) => !onAvenue(h.x, h.z, 6 * METER) && !inWall(h.kind, h.x, h.z, h.yaw, h.scale)), (x, z) => nearWall(x, z, Math.max(9, half + 6) * METER) || onBuilding(x, z, 5 * METER) || onStairs(x, z, 6 * METER) || onGateStreet(x, z));
    }
    // The streets as far as the last house on them. (Before anyone walks
    // them, after the houses, whose draws pass over what is near a street.)
    const cut = trimmed(streets, houses, (x, z) =>
      gateWays.some((g) => Math.hypot(g.x - x, g.z - z) < 14 * METER) || gateStreets.some(([a, b]) => Math.hypot(a - x, b - z) < 8 * METER) || Math.hypot(x - mx, z - mz) < plazaR + 8 * METER || inClearing(x, z, 8 * METER) || !!wet?.wetForStreets(x, z) || (!!era.built && !inside(x, z, poly)));
    if (cut.length) {
      streets.length = 0;
      streets.push(...cut);
      network = networkStats(streets, gateWays.filter((g) => !walled || !platformGate(g)).map((g) => [g.x, g.z] as [number, number]), [mx, mz]);
      streetGrid = pointGrid(streets);
    }
    // The great streets, now that no house's draw or lane's end is asked of them. The
    // lanes that ran where one runs, or close beside it, are gone into it: only those that cross it go on.
    for (const { of: b, box, street } of avenues) {
      const along = (x: number, z: number) => (x - box.x) * Math.sin(box.yaw) + (z - box.z) * Math.cos(box.yaw);
      const across = (x: number, z: number) => (x - box.x) * Math.cos(box.yaw) - (z - box.z) * Math.sin(box.yaw);
      const swallowed = (pts: [number, number][], i: number, reach: number) => {
        const [p, q] = [pts[Math.max(0, i - 1)], pts[Math.min(pts.length - 1, i + 1)]];
        return Math.abs(across(...pts[i])) < box.hw + reach * METER && Math.abs(along(...pts[i])) < box.hd + 3 * METER && Math.abs(along(...q) - along(...p)) > 0.8 * Math.hypot(q[0] - p[0], q[1] - p[1]);
      };
      const kept = streets.flatMap((st) => {
        const gone = st.points.map((_, i) => swallowed(st.points, i, 5));
        if (!gone.includes(true)) return [st];
        // (And as far as that lane keeps beside it: the lanes sway, and one would leave it and come back all along.)
        for (let i = 1; i < gone.length; i++) gone[i] ||= gone[i - 1] && swallowed(st.points, i, 13);
        for (let i = gone.length - 2; i >= 0; i--) gone[i] ||= gone[i + 1] && swallowed(st.points, i, 13);
        const runs: Street[] = [];
        for (let i = 0; i < gone.length; i++) {
          if (gone[i]) continue;
          let j = i;
          while (j + 1 < gone.length && !gone[j + 1]) j++;
          // What is left of a lane that swung out of the street and back is no way of its own.
          const [cutA, cutB] = [i > 0, j < gone.length - 1];
          if (!(cutA && cutB && j - i < 8)) {
            const into = ([x, z]: [number, number]) => street.points.reduce((a, p) => (Math.hypot(p[0] - x, p[1] - z) < Math.hypot(a[0] - x, a[1] - z) ? p : a));
            const points = [...(cutA ? [into(st.points[i])] : []), ...st.points.slice(i, j + 1), ...(cutB ? [into(st.points[j])] : [])];
            const loose = (st.loose ?? 0) & ((cutA ? 0 : 1) | (cutB ? 0 : 2));
            if (points.length > 1) runs.push({ points, width: st.width, ...(loose ? { loose } : {}) });
          }
          i = j;
        }
        return runs;
      });
      streets.length = 0;
      streets.push(...kept);
      // Its porticoes stand in pieces a column wide, each leaning with the ground
      // along it, so that their roofs meet; where a lane comes in, one without a back wall.
      const width = (b.w * METER - street.width) / 2;
      const stand = (side: number, from: number, to: number, w: number, d: number, turn: number, height: number, level: (t: number) => number) => {
        const t = (from + to) / 2;
        const [y0, y1] = [level(from), level(to)];
        const x = box.x + side * Math.cos(box.yaw) + t * Math.sin(box.yaw);
        const z = box.z - side * Math.sin(box.yaw) + t * Math.cos(box.yaw);
        const tilt = turn ? (-Math.sign(turn) * (y1 - y0)) / (to - from) : 0;
        blocks.push({ x, z, yaw: box.yaw + turn, part: "box", y: (y0 + y1) / 2 - 0.1 * METER, w, h: 6 * METER, d, color: "#e6dfcf", kind: KIND.ashlar, monument: { id: b.id, height, slope: 0, ...(tilt ? { tilt } : {}) } });
      };
      /** The highest ground across a portico there, or across the whole street. */
      const level = (side: number, w: number) => (t: number) =>
        Math.max(...[-1, 0, 1].map((k) => ground(box.x + (side + (k * w) / 2) * Math.cos(box.yaw) + t * Math.sin(box.yaw), box.z - (side + (k * w) / 2) * Math.sin(box.yaw) + t * Math.cos(box.yaw))));
      const gate = b.arches ? AVENUE_GATE * METER : 0;
      const long = box.hd * 2 - gate * 2;
      const pieces = Math.round(long / (4 * METER));
      const lanes = streetsIn(streets);
      // Where lanes cross it, by how far along.
      const crossings = streets.flatMap((st) => st.points.slice(1).flatMap((q, i) => {
        const p = st.points[i];
        return ([-1, 1] as const).flatMap((s) => {
          const [a, c] = [across(...p) - s * (box.hw - width / 2), across(...q) - s * (box.hw - width / 2)];
          return a * c <= 0 && a !== c ? [{ s, t: along(...p) + ((along(...q) - along(...p)) * a) / (a - c) }] : [];
        });
      }));
      const middle = Math.floor(pieces / 2);
      // (Its middle last, or its gate at the town's end: the street's name stands over the last, inspect.ts.)
      for (const i of [...Array.from({ length: pieces }, (_, k) => k).filter((k) => k !== middle), middle])
        for (const s of [-1, 1]) {
          const [from, to] = [-long / 2 + (i * long) / pieces, -long / 2 + ((i + 1) * long) / pieces];
          const side = s * (box.hw - width / 2);
          const t = (from + to) / 2;
          const back = { x: box.x + side * Math.cos(box.yaw) + t * Math.sin(box.yaw), z: box.z - side * Math.sin(box.yaw) + t * Math.cos(box.yaw), yaw: box.yaw, hw: width / 2, hd: long / pieces / 2 };
          const inWay = crossings.some((c) => c.s === s && Math.abs(c.t - t) < 1.9 * METER);
          // (Low by its number, so that people may walk under it: townQueries.ts. The number also says which piece it is: monuments.ts.)
          stand(side, from, to, long / pieces, width, (-s * Math.PI) / 2, inWay ? AVENUE_PIECE.way : lanes(back) ? AVENUE_PIECE.open : AVENUE_PIECE.shops, level(side, width));
        }
      if (gate) for (const s of [1, -1]) stand(0, s * box.hd - (s > 0 ? gate : 0), s * box.hd + (s > 0 ? 0 : gate), b.w * METER, gate, 0, AVENUE_PIECE.gate, level(0, b.w * METER));
      streets.push(street);
    }
    if (avenues.length) {
      streetGrid = pointGrid(streets);
      network = networkStats(streets, gateWays.filter((g) => !walled || !platformGate(g)).map((g) => [g.x, g.z] as [number, number]), [mx, mz]);
    }
    yield "streets";
  }
  yield* terraceSteps();
  /** Whether something else of the town's stands in a box, or nothing may: a great building, a square, a scene's place, water. */
  const takenHere = (b: Box) => {
    const c = Math.cos(b.yaw);
    const s = Math.sin(b.yaw);
    for (const [i, j] of [[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const x = b.x + i * b.hw * c + j * b.hd * s;
      const z = b.z - i * b.hw * s + j * b.hd * c;
      if (inTaken(x, z, METER) || onStairs(x, z, METER) || inFront(x, z) || ctx.waterAt(x, z) || Math.hypot(x - mx, z - mz) < plazaR || inClearing(x, z)) return true;
    }
    return false;
  };
  /** The same for a yard or a terrace: not in the town's wall nor in a shared courtyard either. */
  const takenBox = (b: Box) =>
    takenHere(b) || !!keepOut?.hits(b.x, b.z, b.yaw, b.hw, b.hd) || courts.some((k) => Math.abs(k.x - b.x) < 0.003 && Math.abs(k.z - b.z) < 0.003 && gapBetween(b, { x: k.x, z: k.z, yaw: k.yaw, hw: k.half * 0.9, hd: k.half * 0.9 }) < 0);
  // (Listed once for the yards, the terraces, the steps and the household's things, and only if one of them asks.)
  let streetBoxes: ReturnType<typeof streetsIn> | null = null;
  const inStreet = (b: Box, edge?: number) => (streetBoxes ??= streetsIn(streets))(b, edge);
  // The yards between neighbours, in the lands whose houses had them so
  // (the Greek, Egyptian and Mesopotamian models have their court inside).
  // Left out of a town far from the camera: thousands of walls too small to
  // see from there (towns.ts builds it again on the way in).
  // (Of a Greek or Roman town, only between the land's own houses.)
  const joined = !!poly && !era.razed && era.open !== "camp" && (look.style === "levant" || !!landHouses);
  const yardWalls: Instance[] = [];
  const yardBoxes: Box[] = [];
  if (joined && !skipYards && !dense) {
    const joins = (h: { inst: ModelInstance }) => look.style === "levant" || landHouses!.includes(h.inst.model);
    const yards = yield* yardSteps({
      homes,
      joins,
      ground,
      inStreet,
      color: yardColor(look.style === "levant" ? (homes[0]?.inst.model ?? "") : landHouses![0], land),
      taken: takenBox,
    });
    for (const k of yards) {
      blocks.push(k);
      yardBoxes.push({ x: k.x, z: k.z, yaw: k.yaw, hw: k.w / 2, hd: k.d / 2 });
      if (k.kind !== KIND.terrace) yardWalls.push(k);
    }
    // The wings, where the yards left the ground free.
    const laid = pointGrid([{ points: [...yardBoxes, ...courtWalls].map((k) => [k.x, k.z]), width: 0 }]);
    const inWay = [...yardBoxes, ...courtWalls];
    const wings = yield* wingSteps({
      homes,
      joins,
      ground,
      inStreet,
      stoneOf: (h) => yardColor(h.inst.model, land),
      taken: (b) => {
        let hit = false;
        laid.near(b.x, b.z, Math.hypot(b.hw, b.hd) + 10 * METER, (_, i) => (hit ||= gapBetween(b, inWay[i]) < 0.05 * METER));
        return hit || takenBox(b);
      },
    });
    for (const k of wings) {
      blocks.push(k);
      yardBoxes.push({ x: k.x, z: k.z, yaw: k.yaw, hw: k.w / 2, hd: k.d / 2 });
      yardWalls.push(k);
    }
  }
  // The terraces of the steep quarters, clear of the yards: a yard's wall cut
  // straight through one.
  const yardGrid = pointGrid([{ points: yardBoxes.map((k) => [k.x, k.z]), width: 0 }]);
  const inYard = (b: Box) => {
    let hit = false;
    yardGrid.near(b.x, b.z, Math.hypot(b.hw, b.hd) + 9 * METER, (_, i) => (hit ||= gapBetween(b, yardBoxes[i]) < 0.05 * METER));
    return hit;
  };
  const boxOf = (k: Instance): Box => ({ x: k.x, z: k.z, yaw: k.yaw, hw: k.w / 2, hd: k.d / 2 });
  /** The box of a thing as it stands. */
  const thingBox = (id: string, x: number, z: number, yaw: number, scale = 1, stretch?: [number, number, number]): Box => {
    const m = MODELS[id].meters;
    return { x, z, yaw, hw: (m[0] * scale * (stretch?.[0] ?? 1) * METER) / 2, hd: (m[2] * scale * (stretch?.[2] ?? 1) * METER) / 2 };
  };
  // The stalls along the streets round the market, set down below, with the crowd.
  // (Beside a street, and clear of the ones that cross it: where several meet, a
  // stall beside one stood in the middle of the next, up to 9 of a town's 14.)
  const stalls: { id: string; x: number; z: number; yaw: number }[] = [];
  const stallBoxes: Box[] = [];
  const clearOf = (b: Box) => !inStreet(b, 0.3 * METER) && ![...stallBoxes, ...porticoes].some((q) => gapBetween(b, q) < 0.3 * METER) && !homes.some((h) => Math.hypot(h.inst.position.x - b.x, h.inst.position.z - b.z) < 20 * METER && gapBetween(b, homeBox(h)) < 0);
  /** Beside a street at one of its points: `off` from its middle, its back to the houses. */
  const beside = ({ points }: Street, i: number, off: number, side: number): [number, number, number] => {
    const [px, pz] = points[i];
    const [qx, qz] = points[i + 1];
    const len = Math.hypot(qx - px, qz - pz) || 1;
    const [ox, oz] = [(-(qz - pz) / len) * side, ((qx - px) / len) * side];
    return [px + ox * off, pz + oz * off, Math.atan2(-ox, -oz)];
  };
  // In a Greek or Roman city, an awning over the market too. It stood on the very
  // point every main street is led to; now it is beside one of them, as near as there is room.
  const awning = ((): Box | null => {
    if (!poly || era.razed || profile.market !== "center") return null;
    const [w, , d] = MODELS["market-awning"].meters;
    const spots: { b: Box; far: number }[] = [];
    for (const st of streets)
      for (let i = 0; i < st.points.length - 1; i++) {
        if (Math.hypot(st.points[i][0] - mx, st.points[i][1] - mz) > 60 * METER) continue;
        for (const side of [1, -1]) {
          const [x, z, yaw] = beside(st, i, st.width / 2 + (d / 2 + 0.6) * METER, side);
          spots.push({ b: { x, z, yaw, hw: (w / 2 + 0.2) * METER, hd: (d / 2 + 0.2) * METER }, far: Math.hypot(x - mx, z - mz) });
        }
      }
    return spots.sort((a, c) => a.far - c.far).find(({ b }) => clearOf(b) && !takenBox(b) && !inYard(b))?.b ?? null;
  })();
  if (awning) stallBoxes.push(awning);
  for (const reach of poly && !era.razed ? [28, 45] : [])
    for (const st of streets)
      for (let i = 1; i < st.points.length - 1 && stalls.length < (profile.market === "center" ? 14 : 9); i += 2) {
        if (Math.hypot(st.points[i][0] - mx, st.points[i][1] - mz) > reach * METER) continue;
        // Its counter in the land's stone (buildings.ts STALL_STONE).
        const stone = look.style === "egypt" || look.style === "mesopotamia" ? "brick-" : land ? `${land}-` : "";
        const id = `market-stall-${stone}${stalls.length % 4}`;
        // On one side of it and the other by turns, where there is room.
        const first = stalls.length % 2 ? 1 : -1;
        for (const side of [first, -first]) {
          const [x, z, yaw] = beside(st, i, st.width / 2 + 1.6 * METER, side);
          const b = thingBox(id, x, z, yaw);
          if (inTaken(x, z, 2 * METER) || inClearing(x, z, 2 * METER) || ctx.waterAt(x, z) || !clearOf(b)) continue;
          stalls.push({ id, x, z, yaw });
          stallBoxes.push(b);
          break;
        }
      }
  const { blocks: banks, feet: ways, sills } = fronts.length ? yield* bankSteps({ homes, fronts, ground, inStreet, close: dense, taken: (b) => takenBox(b) || inYard(b), atStall: (b) => stallBoxes.some((q) => gapBetween(b, q) < 0), colorOf: (h) => agedColor(yardColor(h.inst.model, land), h.inst.position.x, h.inst.position.z), walls: [...courtWalls, ...yardWalls.map(boxOf)] }) : { blocks: [], feet: [], sills: [] };
  // The steps of the doors without a terrace, now that all they could run into stands.
  const wanting = ways.filter((w) => "inst" in w);
  const flights = yield* doorSteps({
    doors: [...wanting.map((h) => ({ h, top: h.floor, out: 0.2, color: agedColor(houseStone(h.inst.model), h.inst.position.x, h.inst.position.z) })), ...doors],
    ground,
    homes,
    // (The things set down already: a courtyard's oven and mill, a cart, a wood pile.)
    solid: () => ({
      courts: courtWalls,
      built: [...yardBoxes, ...banks.map(boxOf)],
      things: [
        ...stallBoxes,
        ...courtWays,
        ...models.filter((m) => MODELS[m.model] && (LEANS.test(m.model) || PROPS.has(m.model))).map((m) => thingBox(m.model, m.position.x, m.position.z, m.yaw, m.scale, m.stretch)),
      ],
    }),
    inWall: (b) => !!keepOut?.hits(b.x, b.z, b.yaw, b.hw, b.hd),
    inStreet,
    taken: takenHere,
  });
  // Each door's way down, in the order of the houses: over its terrace or its steps (none for a door level with the hill, or without room for any).
  const feet: Foot[] = [];
  let n = 0;
  for (const w of ways) {
    const f = "inst" in w ? flights[n++] : w;
    if (!f || f === "none") continue;
    if (!("steps" in f)) feet.push(f);
    else if (f.foot) feet.push(f.foot);
  }
  const doorstairs = flights.flatMap((f) => (f && f !== "none" ? [f.steps, ...(f.lower ?? [])] : []));
  banks.push(...doorstairs);
  blocks.push(...banks);
  // The paths from those doors to the street.
  const paths = feet.length
    ? yield* pathSteps({
        feet,
        streets,
        walls: [...homes.map(homeBox), ...yardWalls.map(boxOf), ...courtWalls],
        solid: [...homes.map(homeBox), ...yardBoxes, ...courtWalls, ...banks.map(boxOf)],
        free: (x, z) => !inTaken(x, z, METER) && !ctx.waterAt(x, z) && !keepOut?.hits(x, z, 0, 0.7 * METER, 0.7 * METER),
      })
    : [];
  // The rooms and small yards between, last of all: every door keeps its steps and its way to the street.
  let filled: ((x: number, z: number) => boolean) | null = null;
  if (dense && poly) {
    const round = (x: number, z: number, r: number): [number, number, number] => [x, z, r * METER];
    // Roma's rich on its high ground (townInsulae.ts). The map's ground has no seven
    // hills there, only a low ridge: the highest fifth of the town, away from Pablo's rented house.
    let rich: ((x: number, z: number) => boolean) | undefined;
    if (tiled === "roma") {
      const heights: number[] = [];
      const [xs, zs] = [poly!.map((p) => p[0]), poly!.map((p) => p[1])];
      for (let x = Math.min(...xs); x < Math.max(...xs); x += 25 * METER)
        for (let z = Math.min(...zs); z < Math.max(...zs); z += 25 * METER) if (inside(x, z, poly!)) heights.push(ground(x, z));
      const high = heights.sort((a, b) => b - a)[Math.floor(heights.length * RICH_SHARE)];
      rich = (x, z) => ground(x, z) > high && !inClearing(x, z, 50 * METER);
    }
    const own = look.style === "egypt" ? "house-egy-m0" : riverLand ? "house-mes-m0" : tiled ? "house-cla-m0" : look.style === "levant" ? (homes[0]?.inst.model ?? "house-jud-m0") : landHouses![0];
    const insulae = yield* insulaSteps({
      river: riverLand || !!tiled,
      tiled,
      rich,
      village,
      // Babilonia, Ur, Susa and Egypt; not Asiria, Harán nor the heights of Ecbátana.
      palms: (ctx.centerOf(townId)?.[0] ?? 90) < 34,
      poly,
      // (The houses along a great street begin behind its porticoes.)
      streets: [...streets.filter((st) => !avenues.some((a) => a.street === st)), ...avenues.map((a) => ({ points: a.street.points, width: a.box.hw * 2 }))],
      paths,
      homes: homes.map(homeBox),
      kept: [
        { boxes: keepOut?.boxes ?? [], by: 1.8 },
        { boxes: [...taken, ...stairs, ...forecourts, ...stallBoxes], by: 1 },
        { boxes: [...banks.filter((k) => k.kind === KIND.steps).map(boxOf), ...courtWays], by: 0.6 },
      ],
      circles: [...clearings, round(mx, mz, Math.max(plazaR / METER, 11)), ...gateWays.map((g) => round(g.x - g.out[0] * 6 * METER, g.z - g.out[1] * 6 * METER, 7))],
      terraces: banks.filter((k) => k.kind !== KIND.steps).map(boxOf),
      courts: courts.map((k) => ({ x: k.x, z: k.z, yaw: k.yaw, hw: k.half, hd: k.half })),
      ground,
      wet: ctx.waterAt,
      look: (x, z) => (tiled ? { color: agedColor(STREET_FRONTS[Math.floor(hashOf(x, z, 312) * STREET_FRONTS.length)], x, z), kind: KIND.tiled } : roomLook(own, yardColor(own, land), x, z)),
      stone: (x, z) => agedColor(yardColor(own, land), x, z),
    });
    blocks.push(...insulae.blocks);
    for (const t of insulae.things) {
      const inst = model(t.id, t.x, t.z, t.yaw, t.scale);
      if (t.y != null) inst.position.y = t.y;
    }
    filled = insulae.built;
  }
  // A few with a vine, a fig or the household's jars on the earth behind the wall.
  for (const k of banks) {
    const pick = hashOf(k.x, k.z, 230);
    if (pick > 0.2 || k.part !== "bank" || k.d < 1.6 * METER) continue;
    // (Nothing growing before a door: only on the lanes' lengths.)
    if (pick < 0.15 && k.w > 4 * METER) continue;
    const at = (hashOf(k.x, k.z, 231) - 0.5) * (k.w - 1.6 * METER);
    const front = k.d / 2 - 0.75 * METER;
    const inst = model(pick < 0.11 ? "grapevine" : pick < 0.15 ? "olive-tree" : "jars", k.x + at * Math.cos(k.yaw) + front * Math.sin(k.yaw), k.z - at * Math.sin(k.yaw) + front * Math.cos(k.yaw), k.yaw, pick < 0.11 ? 0.55 : pick < 0.15 ? 0.4 : 0.7);
    inst.position.y = k.y + k.h - 0.03 * METER;
  }
  yield "12";

  // The walls themselves, now the gates are known; Rahab's house in Jericó's
  // (Josué 2:15) and, in mud-brick walls, the gate model in each gate.
  let wall: CityWall | null = null;
  const wallModels: { inst: ModelInstance; delay: number }[] = [];
  if (walled && !skipWall) {
    wall = yield* buildCityWallSteps(wallOptions());
    if (wall) {
      yield* wall.occlusion(); // [wall AO hook, row 2] The wall's ambient occlusion, in steps (cityWalls.ts).
      // The attribute is baked. Inline builds can release the generator's
      // solids and temporary arrays just as the worker does on transfer.
      wall.occlusion = function* () {};
      for (const g of gateModel ? wall.gates : [])
        wallModels.push({ inst: model("city-gate", g.x, g.z, Math.atan2(g.out[0], g.out[1]), gateScale), delay: fallDelay(wall.pieces.length + wallModels.length) });
      if (wall.house) wallHouse = model("rahab-house", wall.house.x, wall.house.z, Math.atan2(wall.house.out[0], wall.house.out[1]));
    }
  }

  yield "13";
  // A city that is no more: broken walls, roofless houses, heaps of stones,
  // grass growing over them. Fire leaves only scorched ground (Génesis 19:28).
  if (poly && era.fate) {
    const burned = era.fate !== "ruins";
    const tag = burned ? "-burned" : "";
    const radius = Math.max(...poly.map(([x, z]) => Math.hypot(x - cx, z - cz)));
    if (before) {
      const spots = ctx.clearings.filter(([, , , of]) => of === undefined || (of >= era.from && of < era.until)).map(([lat, lon, r]) => [...ctx.project(lat, lon), r * METER]);
      const left = yield* ruinSteps(before, {
        ground,
        weeds: overgrown(era, year),
        // What is left of the temple, or built there again, lies clear of the houses, and so does what is staged there.
        clear: (x, z) => spots.some(([a, b, r]) => Math.hypot(x - a, z - b) < r + 4 * METER) || era.buildings.some((b) => ((p) => Math.hypot(x - p[0], z - p[1]) < (Math.hypot(b.w, b.d) / 2 + 12) * METER)(ctx.project(b.lat, b.lon))),
      });
      models.push(...left.models);
      blocks.push(...left.blocks);
      // Its wall, pulled down all round (2 Reyes 25:10): stretches of its foot, and gaps.
      // (As much more of it as it was larger than Jerusalén's 12 m by 5.)
      const [tall, deep] = [Math.max(1, spec.height / 14), Math.max(1, spec.thick / 7)];
      for (let i = 0; i < ring!.length; i++) {
        const [[x0, z0], [x1, z1]] = [ring![i], ring![(i + 1) % ring!.length]];
        const long = Math.hypot(x1 - x0, z1 - z0);
        const n = Math.max(1, Math.round(long / (22 * METER)));
        for (let k = 0; k < n; k++) {
          const [x, z] = [x0 + ((x1 - x0) * (k + 0.5)) / n, z0 + ((z1 - z0) * (k + 0.5)) / n];
          if (hashOf(x, z, 709) > 0.25) model(`wall-stub${tag}`, x, z, -Math.atan2(z1 - z0, x1 - x0), 1, [long / n / METER / 28, (0.7 + hashOf(x, z, 710) * 0.6) * tall, deep]);
        }
      }
    } else if (era.buried) {
      // Its wall is a bank of earth (nineveh.ts): only stones here and there at its foot.
      for (let i = 0; i < ring!.length; i++) {
        const [[x0, z0], [x1, z1]] = [ring![i], ring![(i + 1) % ring!.length]];
        const long = Math.hypot(x1 - x0, z1 - z0);
        const n = Math.max(1, Math.round(long / (26 * METER)));
        for (let k = 0; k < n; k++) {
          const [x, z] = [x0 + ((x1 - x0) * (k + 0.5)) / n, z0 + ((z1 - z0) * (k + 0.5)) / n];
          const r = hashOf(x, z, 717);
          const off = (r < 0.35 ? 1 : -1) * (19 + hashOf(x, z, 718) * 9) * METER;
          if (r < 0.7) model(`rubble-${Math.floor(hashOf(x, z, 719) * 3)}`, x + ((z1 - z0) / long) * off, z - ((x1 - x0) / long) * off, r * 9, 0.35 + hashOf(x, z, 720) * 0.35);
        }
      }
    } else if (era.fate !== "fire")
      for (let i = 0; i < poly.length; i++) {
        if (random() < 0.35) continue; // whole stretches gone
        const [x0, z0] = poly[i];
        const [x1, z1] = poly[(i + 1) % poly.length];
        model(`wall-stub${tag}`, (x0 + x1) / 2, (z0 + z1) / 2, -Math.atan2(z1 - z0, x1 - x0), 1, [Math.hypot(x1 - x0, z1 - z0) / METER / 28, 1, 1]);
      }
    const count = before || era.buried ? 0 : Math.round((radius / METER) ** 2 / (era.fate === "fire" ? 2600 : REAL_TOWNS.has(townId) ? 150 : 520));
    for (let k = 0; k < count; k++) {
      const a = random() * Math.PI * 2;
      const r = Math.sqrt(random()) * radius * 0.9;
      const x = cx + Math.cos(a) * r;
      const z = cz + Math.sin(a) * r;
      if (ctx.waterAt(x, z)) continue;
      const v = Math.floor(random() * 3);
      const what = era.fate !== "fire" && random() < (REAL_TOWNS.has(townId) ? 0.85 : 0.45) ? `house-shell${tag}-${v}` : `rubble${tag}-${v}`;
      const [yaw, size] = [random() * Math.PI * 2, 0.8 + random() * 0.5];
      // A real outline (Jerusalén's) is no circle, and what is left of the temple lies clear of the houses.
      if (REAL_TOWNS.has(townId) && (!inside(x, z, poly) || era.buildings.some((b) => ((p) => Math.hypot(x - p[0], z - p[1]) < (Math.hypot(b.w, b.d) / 2 + 12) * METER)(ctx.project(b.lat, b.lon))))) continue;
      model(what, x, z, yaw, size);
    }
  }

  // Everyday things in the yards: storage jars, firewood, a loom.
  if (poly && !era.razed && era.open !== "camp") {
    const yard = ["jars", "jars", "woodpile", "loom"];
    // Each house's neighbours from a grid, not by testing every house
    // against every other (Jerusalén's 1,200 houses: ~0.3 s).
    const others = pointGrid([{ points: houses, width: 0 }]);
    // On a hill they stand before the door, on its terrace, or not at all:
    // six metres off, a loom and a few jars stood by themselves on the slope.
    const sillOf = new Map(sills.map((q) => [`${q.inst.position.x},${q.inst.position.z}`, q]));
    const onHill = new Set(fronts.map((h) => `${h.inst.position.x},${h.inst.position.z}`));
    const wallGrid = pointGrid([{ points: [...yardWalls, ...banks].map((k) => [k.x, k.z]), width: 0 }]);
    /** Whether a wall between two yards, or a terrace, runs through here. */
    const onYardWall = (x: number, z: number) => {
      let hit = false;
      const b = { x, z, yaw: 0, hw: 0.7 * METER, hd: 0.7 * METER };
      wallGrid.near(x, z, 8 * METER, (_, i) => {
        const k = i < yardWalls.length ? yardWalls[i] : banks[i - yardWalls.length];
        hit ||= gapBetween(b, { x: k.x, z: k.z, yaw: k.yaw, hw: k.w / 2, hd: k.d / 2 }) < 0;
      });
      return hit;
    };
    const stairGrid = pointGrid([{ points: doorstairs.map((k) => [k.x, k.z]), width: 0 }]);
    const onStairsOf = (b: Box) => {
      let hit = false;
      stairGrid.near(b.x, b.z, 8 * METER, (_, i) => (hit ||= gapBetween(b, boxOf(doorstairs[i])) < 0));
      return hit;
    };
    for (const [n, [hx, hz]] of houses.entries()) {
      if (n % 128 === 127) yield "yards";
      if (random() > 0.4) continue;
      const a = random() * Math.PI * 2;
      const x = hx + Math.cos(a) * 6 * METER;
      const z = hz + Math.sin(a) * 6 * METER;
      const key = `${hx},${hz}`;
      if (onHill.has(key)) {
        const q = sillOf.get(key);
        // (Its draws taken as below, so what is drawn after them stays.)
        const thing = yard[Math.floor(random() * yard.length)];
        random();
        if (!q || thing === "loom") continue;
        const inst = model(thing, q.x, q.z, q.yaw, thing === "jars" ? 0.6 : 0.55);
        inst.position.y = q.y - 0.02 * METER;
        inst.tilt = undefined;
        continue;
      }
      let onStreet = false;
      streetGrid.near(x, z, 4.5 * METER, (st, _, dd) => (onStreet ||= dd < streets[st].width / 2 + 1.2 * METER));
      if (ctx.waterAt(x, z) || onStreet) continue;
      let crowded = false;
      others.near(x, z, 5 * METER, (_, i, d) => {
        const [ox, oz] = houses[i];
        crowded ||= (ox !== hx || oz !== hz) && d < 5 * METER;
      });
      if (crowded) continue;
      const thing = yard[Math.floor(random() * yard.length)];
      const turn = random() * Math.PI * 2;
      if (keepOut?.hits(x, z, turn, 1 * METER, 1 * METER) || onYardWall(x, z) || inClearing(x, z, METER)) continue;
      // (Told after the draws, so what is drawn after them stays: not in a street nor on a door's steps.)
      const b = thingBox(thing, x, z, turn);
      if (!inStreet(b) && !onStairsOf(b) && !filled?.(x, z)) model(thing, x, z, turn);
    }
  }

  yield "14";
  // Life: people walking the streets, donkeys led along them, soldiers of
  // the time at the gates, and flocks grazing outside the walls.
  const walkers: Walker[] = [];
  // Nothing set down on the roads out of the gates.
  const onExit = (x: number, z: number, d: number) => exits.some((e) => e.points.some(([px, pz]) => Math.abs(px - x) < d + e.width && Math.abs(pz - z) < d + e.width && Math.hypot(px - x, pz - z) < d + e.width / 2));
  let wellAt: [number, number] | null = null;
  if (poly && !era.razed && streets.length) {
    // Soldiers at the gates: Canaanites before the conquest, Israelites in
    // the kingdom, Romans in the first century.
    const guard = guardOf(year, era.look, townId);
    // Just inside each gate, either side of the way in.
    const back = (half + 5) * METER;
    for (const g of era.open ? [] : gateSpots.filter((g) => !platformGate(g))) {
      const out = Math.atan2(g.out[0], g.out[1]);
      for (const side of [-1, 1]) {
        const x = g.x - g.out[0] * back - g.out[1] * side * 3 * METER;
        const z = g.z - g.out[1] * back + g.out[0] * side * 3 * METER;
        model(guard, x, z, out);
      }
    }
  }
  if (poly && !era.razed) {
    // Two flocks of sheep and goats on the land outside, each round its shepherd.
    const radius = Math.max(...poly.map(([x, z]) => Math.hypot(x - cx, z - cz)));
    for (let f = 0; f < 2; f++) {
      // (Round from where they were drawn to the first dry land: some stood in the sea or a river.)
      const drawn = random() * Math.PI * 2;
      const ashore = (q: number) => {
        const [x, z] = [cx + Math.cos(q) * radius * 1.9, cz + Math.sin(q) * radius * 1.9];
        return [[0, 0], [45, 0], [-45, 0], [0, 45], [0, -45]].every(([u, w]) => !ctx.waterAt(x + u * METER, z + w * METER));
      };
      const a = Array.from({ length: 24 }, (_, i) => drawn + (i * Math.PI) / 12).find(ashore) ?? drawn;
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
      if (f === 0 && !ctx.waterAt(fx + 30 * METER, fz) && !onExit(fx + 30 * METER, fz, 10 * METER)) {
        const turn = random() * Math.PI;
        // Not where an account is staged: Betel's stood behind the stairway of
        // Jacob's dream, and its wall shone through the steps.
        const staged = Object.values(SPOTS).some(({ at }) => {
          const [x, z] = ctx.project(at[0], at[1]);
          return Math.hypot(x - fx - 30 * METER, z - fz) < 90 * METER;
        });
        if (!staged) model("sheepfold", fx + 30 * METER, fz, turn);
      }
    }
    // The well outside the first gate (or in the middle of a village), where
    // the women draw water, a trough beside it.
    const gate0 = era.gates[0] ? ctx.project(era.gates[0].lat, era.gates[0].lon) : null;
    const [wx, wz] = era.well ? ctx.project(...era.well) : era.open || !gate0 ? [cx + 6 * METER, cz + 4 * METER] : [gate0[0] + (gate0[0] - cx) * 0.12, gate0[1] + (gate0[1] - cz) * 0.12];
    if (!ctx.waterAt(wx, wz)) {
      wellAt = [wx, wz];
      model("well", wx, wz, random() * Math.PI);
      for (let k = 0; k < 2; k++)
        walkers.push({ inst: model(dressOf(look.style, year, false).water, wx + (k ? 2 : -2) * METER, wz + 1.5 * METER, 0), heading: random() * 6, speed: 0.3 * METER, poly: null, home: [wx, wz], range: 6 * METER, wait: random() * 5 });
    }
    if (era.open !== "camp") {
      // A threshing floor on open ground, where the wind can blow the chaff away.
      const ta = random() * Math.PI * 2;
      // A generated town's on the highest open ground near it (townPlan.ts).
      const [tx, tz] = era.threshing ? ctx.project(...era.threshing) : [cx + Math.cos(ta) * radius * 1.45, cz + Math.sin(ta) * radius * 1.45];
      if (!ctx.waterAt(tx, tz) && !onExit(tx, tz, 9 * METER)) model("threshing-floor", tx, tz, 0);
      // Presses for the olives and the grapes, out among the groves and vineyards.
      for (const [kind, k] of [
        ["olive-press", 0.9],
        ["wine-press", 1.25],
      ] as const) {
        const pa = ta + k * 2;
        const px = cx + Math.cos(pa) * radius * 1.6;
        const pz = cz + Math.sin(pa) * radius * 1.6;
        if (!ctx.waterAt(px, pz) && !onExit(px, pz, 6 * METER)) model(kind, px, pz, random() * Math.PI);
      }
      // Carts waiting by the main gate.
      if (gate0)
        for (let k = 0; k < 2; k++) {
          const gx = gate0[0] + (gate0[0] - cx) * (0.1 + k * 0.03) + (k ? 6 : -6) * METER;
          const gz = gate0[1] + (gate0[1] - cz) * (0.1 + k * 0.03);
          if (!ctx.waterAt(gx, gz)) model("cart", gx, gz, Math.atan2(gate0[0] - cx, gate0[1] - cz) + (random() - 0.5));
        }
      // The fields, groves and vineyards round the town are farmland.ts's.
      // The draws the old strips of fields made are kept, so the seeded
      // layout after them (crowds, stalls) stays as it was.
      const count = 10 + Math.round(radius / METER / 20);
      for (let k = 0; k < count; k++) {
        const a = (k / count) * Math.PI * 2 + random() * 0.4;
        const r = radius * (1.35 + random() * 1.8) + 30 * METER;
        const fx = cx + Math.cos(a) * r;
        const fz = cz + Math.sin(a) * r;
        if (ctx.waterAt(fx, fz) || Math.hypot(fx - tx, fz - tz) < 30 * METER) continue;
        const crop = random();
        const w = (40 + random() * 60) * METER;
        const d = (18 + random() * 25) * METER;
        random();
        if (onExit(fx, fz, Math.hypot(w, d) / 2)) continue;
        if (crop < 0.7) random();
      }
    }
  }
  yield "15";
  // The crowd (crowd.ts): people with somewhere to go, by the city's profile.
  let crowd: Crowd | undefined;
  /** Those who stay in one place, x and z in turn. */
  const still: number[] = [];
  if (poly && !era.razed && streets.length) {
    const pois: Poi[] = [];
    const gates = era.open ? [] : era.gates.map((g) => ctx.project(g.lat, g.lon));
    for (const [gx, gz] of gates) pois.push({ kind: "gate", x: gx + (cx - gx) * 0.06, z: gz + (cz - gz) * 0.06 });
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
    for (const q of stalls) model(q.id, q.x, q.z, q.yaw);
    // (The draw its turn once took is kept: the crowd's come after it.)
    if (profile.market === "center" && !inClearing(mx, mz, 5 * METER)) random();
    if (awning) model("market-awning", awning.x, awning.z, awning.yaw);
    const count = Math.min(ctx.crowdCap, Math.max(14, Math.round(houses.length * profile.crowd)));
    const folk = { id: townId, year, style: look.style, israel: look.israel, port: profile.port };
    crowd = yield* createCrowdSteps({ streets, pois, roles: profile.roles, count, random, model: (k, x, z, yaw) => model(castOf(k, folk, x, z), x, z, yaw), guard: guardOf(year, era.look, townId), houses, busy: avenues.flatMap((a) => a.street.points), dress: dressOf(look.style, year, profile.port) });
    // And those who stay in one place along the lanes (townFolk.ts), once all that stands is known.
    if (!era.fate && !skipYards && houseVariety()) {
      const dress = dressOf(look.style, year, profile.port);
      const solid = boxesNear([...homes.map(homeBox), ...blocks.filter((k) => !k.monument).map(boxOf), ...stallBoxes, ...stairs, ...porticoes, ...avenues.map((a) => ({ ...a.box, hw: a.street.width / 2 - 1.2 * METER }))]);
      // (Nobody sits down in the middle of a great street, where a lane crosses it. The land's plainest people only walk and stand.)
      const able = (ids: string[], other: string) => ids.map((id) => (MODELS[id]?.anim?.clips.sit ? id : other));
      const { folk: staying, seats } = yield* folkSteps({
        streets,
        dress,
        men: able([...dress.men, dress.merchant], "townsman"),
        women: able(dress.women, "townswoman"),
        most: ctx.crowdCap * 6,
        taken: (b) => solid(b) || inTaken(b.x, b.z, 1.5 * METER) || inClearing(b.x, b.z, 3 * METER) || !!ctx.waterAt(b.x, b.z) || !!keepOut?.hits(b.x, b.z, b.yaw, b.hw, b.hd) || !inside(b.x, b.z, poly),
        ground,
        stone: (x, z) => agedColor(yardColor(homes[0]?.inst.model ?? "house-jud-m0", land), x, z),
      });
      blocks.push(...seats);
      for (const f of staying) {
        const cast = castOf(f.id, folk, f.x, f.z);
        const inst = model(f.clip && !MODELS[cast]?.anim?.clips[f.clip] ? f.id : cast, f.x, f.z, f.yaw, f.scale);
        still.push(f.x, f.z);
        // Each at its own moment of it: side by side they moved as one.
        if (f.clip) inst.clip = { name: f.clip, start: -hashOf(f.x, f.z, 620) * 9 };
      }
    }
  }
  yield "16";
  // How high each thing stands over the ground, so a new relief only moves
  // them up or down (no new layout while zooming).
  // (Once the crowd has its places, below.)
  for (const w of walkers) w.inst.dynamic = true;
  // The bridge's deck and the steps up to it (drawn by babylon.ts), so people
  // cross on it and not over the water under it.
  if (river) {
    const [bx, bz] = river.bridge;
    const base = ctx.groundAt(bx, bz);
    for (const p of river.bridgeParts)
      platforms.push({ x: bx + Math.cos(river.bridgeYaw) * p.at * METER, z: bz - Math.sin(river.bridgeYaw) * p.at * METER, w: p.length * METER, d: river.bridgeWidth * METER, yaw: river.bridgeYaw, top: base + p.top * METER });
  }
  // The highways go round a pool outside the walls too: Betzata's had one through it.
  const outer = ring ? pools.filter((p) => !inside(p.x, p.z, ring)).flatMap(({ x, z, hw, hd }): [number, number][] => [[x - hw, z - hd], [x + hw, z - hd], [x + hw, z + hd], [x - hw, z + hd]]) : [];
  const roundPools = outer.length && walled ? hullOf([...ring!, ...outer]) : undefined;
  // Where people stand: the ground, or the top of a platform, court or step
  // they are on (kept as a height over the ground under its middle, so it
  // follows the ground when the relief changes).
  const raised: Raised[] = platforms.map((p) => ({ ...p, c: Math.cos(p.yaw), s: Math.sin(p.yaw), over: p.top - ctx.groundAt(p.x, p.z) }));
  const surfaceAt = surfaceOf(raised, ctx.groundAt);
  crowd?.settle(still, surfaceAt);
  // Transfer these heights as they are, without a second copy at either end.
  const modelOff = new Float64Array(models.length);
  const blockOff = new Float64Array(blocks.length);
  models.forEach((m, i) => (modelOff[i] = m.position.y - ctx.groundAt(m.position.x, m.position.z)));
  blocks.forEach((b, i) => (blockOff[i] = b.y - ctx.groundAt(b.x, b.z)));
  return { plazas: [...(plazaR ? [[mx, mz, plazaR] as [number, number, number]] : []), ...clearings], paving, paved, paths, padsIn: pads, raised, randomState: random.state(), taken, id: townId, modelOff, blockOff, key: "", epoch: 0, exact: true, noWall: walled && skipWall, // (Of any land: the rooms, courts and people left out are not only the yards of `joined`.)
    noYards: skipYards, center: [cx, cz], pads: kept, exits, network, open: era.open, razed: !!era.razed, fieldsWithin: !!era.built, round: waterside?.round ?? roundPools, models, blocks, wallHouse, wall, wallModels, walkers, walkHouses: housesInReach(walkers, houses), houses, streets, poly, crowd, surfaceAt };
}
