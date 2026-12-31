// How many of each town's houses stand inside another, or in a street:
// builds the towns of the given years with the map's own code
// (townBuild.ts), on the ground the page gives them near by (the fine tiles
// at the near relief: on the coarse map at full relief the hills were 4.67
// times steeper and the towns other ones), and measures the houses' boxes.
//
//   npm run check:casas                          every year below, towns on a grid
//   npm run check:casas -- --years 30 --all      one year, the grown towns too
//   npm run check:casas -- --towns efeso,jerusalen --max 0
//
// Then every tableau, staged account and life-size step of the journeys
// (tableaux.json, stageSpots.mjs, journeys.json) in its own year, in the towns round it: exits 1 when one of
// its people or things is in a house, a yard wall or a great building.
// The scenes told in code (tales.ts, gabaon.ts, babylon.ts, stages.ts) are
// played here by that same code, a moment every half second, so that nobody
// is checked where he stood before the code moved him.
//
// Of the tableaux, that nobody stands where the sea is.
// Of the scenes on the water, that who is aboard stands in the boat, on its deck.
//
// Not covered, their places being known only on the open map: Jericó's march
// and its men (story.ts: round the walls as drawn, then into the town, as
// Josué 6:20 has it) and the baptism (stages.ts: as far out as the river is
// painted; its spot in stageSpots.mjs is checked).
//
// `--max N`: exits 1 when a town on a grid has more than N houses that reach
// over 10 cm into another; with `--all`, any town, and houses in a street count
// too. Not part of check:mapa: it takes some seconds a year.
import { readFileSync } from "node:fs";
import { map, SRC } from "./map-imports.mjs";
import { gunzipSync } from "node:zlib";

const args = process.argv.slice(2);
const opt = (name, otherwise) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : otherwise);
const YEARS = opt("years", "-1000,-539,-300,30").split(",").map(Number);
const ONLY = opt("towns", "")?.split(",").filter(Boolean);
const ALL = args.includes("--all");
const MAX = opt("max", null);

const { MODELS } = await map("models.ts");
const { riversideOf } = await map("riversides.ts");
const { METER, NEAR_RELIEF } = await map("units.ts");
const { KIND } = await map("cities.ts");
const { buildEraSteps } = await map("townBuild.ts");
const { RUINED, TOWNS, generatedEra } = await map("townData.ts");
const { townGround } = await map("townGround.ts");
const { townReach } = await map("townSites.ts");
const { fineHeights, fineTile } = await map("terrain.ts");
const { createRoads } = await map("roads.ts");
const { townKind } = await map("townSpec.mjs");
const { places } = await map("atlas.mjs");
const { GROUND, SPOTS, clearingsOf, degreesOf } = await map("stageSpots.mjs");
const json = (name) => JSON.parse(readFileSync(new URL(`data/${name}.json`, SRC), "utf8"));
const { tableaux } = json("tableaux");
const clearings = clearingsOf(tableaux);

const meta = JSON.parse(readFileSync(new URL("../public/terrain/terrain.json", import.meta.url), "utf8"));
const heights = (r) => {
  const raw = gunzipSync(readFileSync(new URL(`../public${r.file}`, import.meta.url)));
  const h = new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
  for (let i = 1; i < h.length; i++) h[i] += i % r.width ? h[i - 1] : h[i - r.width];
  return h;
};
const wide = heights(meta.regions.wide);
const detail = heights(meta.regions.detail);
/** A streamed tile's heights before pads, as the page's worker has them (the same for every year). */
const bases = new Map();
const baseOf = (m, level, key) => {
  const id = `${level}/${key}`;
  const region = meta.regions[level];
  if (!bases.has(id)) bases.set(id, fineHeights(m, region, key, heights({ file: region.tiles[key], width: fineTile(region, key).grid.width })).base);
  return bases.get(id);
};
/** Stands `g` on every tile there is over these boxes in world x, z (towns.ts tilesOver, once all have loaded); how many. */
const standOn = (g, boxes) => {
  const tiles = [];
  const add = [];
  for (const level of ["ultra", "fine"])
    for (const key of Object.keys(meta.regions[level]?.tiles ?? {})) {
      const { grid } = fineTile(meta.regions[level], key);
      const [x0, z1] = g.project(grid.lat[0], grid.lon[0]);
      const [x1, z0] = g.project(grid.lat[1], grid.lon[1]);
      if (!boxes.some((b) => x0 <= b.maxX && x1 >= b.minX && z0 <= b.maxZ && z1 >= b.minZ)) continue;
      const id = `${level}/${key}`;
      tiles.push(id);
      if (!g.has(id)) add.push({ level, key, base: baseOf(g.m, level, key) });
    }
  g.set({ tiles, add, pads: [], relief: NEAR_RELIEF });
  return tiles.length;
};
/** `made()` on the tiles of `boxes`, and again with those under what it asked about beyond them (towns.ts `missed`). */
const onTiles = (g, boxes, made) => {
  let count = standOn(g, boxes);
  for (;;) {
    const out = made();
    const asked = g.asked();
    if (Number.isFinite(asked.minX)) boxes = [...boxes, asked];
    const now = standOn(g, boxes);
    if (now === count) return out;
    count = now;
  }
};
const centers = Object.fromEntries(places.map((p) => [p.id, [p.lat, p.lon]]));

// The scenes told in code draw on a canvas as they are made; nothing is painted here.
globalThis.document ??= {
  createElement: () => {
    const nothing = new Proxy(function () {}, { get: (_, k) => (k === "width" ? 0 : nothing), apply: () => nothing, set: () => true });
    return { width: 0, height: 0, getContext: () => nothing };
  },
};
const { Camera, Scene } = await import("three");
const { createTales, ENDS, STERN } = await map("tales.ts");
const { createGabaon } = await map("gabaon.ts");
const { createBabylon } = await map("babylon.ts");
const { createStages } = await map("stages.ts");
const { createActs } = await map("acts.ts");
const { GABAON_LENGTH, BABYLON_LENGTH, TALE_LENGTH, STAGE_LENGTH } = await map("storyTimes.ts");
/**
 * Of the scenes on the water, whoever a boat carries (`ride`) must stand in
 * one, on its planks: inside a hull (water.ts waterCuts, the same the waves are
 * cut to) and on its floor. Not who is meant to be out of it: Jonás once he is
 * thrown, and his fall.
 */
const { waterCuts } = await map("water.ts");
const { CLIMB, VOYAGE_SCENES, deckAt } = await map("voyage.ts");
const { ROW, ROWER } = await map("rowing.ts");
const AT_SEA = new Set(["jonahStorm", "calm", "walkWater", ...VOYAGE_SCENES]);
const overboard = (part, t, list, unit, aboard) => {
  for (const o of list) {
    if (o.visible === false || !o.ride || !MODELS[o.model].anim || (part === "jonahStorm" && o.model === "jonas" && t > 8.5)) continue;
    // On the ladder from the boat to the ship at Mira.
    if (part === "mira" && CLIMB[o.model] && t > CLIMB[o.model][0] && t < CLIMB[o.model][1]) continue;
    aboard.looks++;
    const why = waterCuts.hulls.map((h) => {
      const [dx, dz] = [o.position.x - h.x, o.position.z - h.z];
      const along = (dx * Math.sin(h.yaw) + dz * Math.cos(h.yaw)) / unit;
      const across = (dx * Math.cos(h.yaw) - dz * Math.sin(h.yaw)) / unit;
      const ship = h.halfLength > h.halfWidth * 3;
      // The storm's boat has its stern planked over, where Jesús sleeps; the other night's, both ends decked.
      const planks = (z) => (part === "calm" && h === waterCuts.hulls[0] && z < STERN.from ? STERN.up : part === "walkWater" && Math.abs(z) > ENDS.from ? ENDS.up : 0);
      // The gunwale of a fishing boat's cut is 58 cm over its floor; a ship's is its waist deck.
      const floor = (h.gunwale + (h.bow * along + h.side * across) * unit) / unit + (ship ? deckAt(along) - deckAt(0) : -0.58) + planks(along);
      if (Math.abs(along) > h.halfLength / unit - 0.3 || Math.abs(across) > (h.halfWidth / unit) * Math.sqrt(1 - (along / (h.halfLength / unit)) ** 2 * 0.8)) return "is outside the hull";
      // Who rows is raised by the thwart he sits on.
      const off = o.position.y / unit - floor - (o.clip?.name === ROW ? ROWER.up : 0);
      return Math.abs(off) > (part === "calm" && o.model === "jesus" ? 0.3 : 0.1) ? `stands ${off.toFixed(2)} m off the deck` : null;
    });
    if (why.some((w) => w === null)) continue;
    const key = `${part}: ${o.model} ${why.find((w) => w.includes("deck")) ?? why[0]}`;
    if (!aboard.wet.has(key)) aboard.wet.set(key, t);
  }
};
/**
 * Everyone and everything a scene told in code shows, on the ground `g`, as
 * [who, x, z, half its size in metres, seconds]: once for each half metre it
 * passes. `aboard`: how many were looked at in the boats, and who was not on the planks.
 */
const played = (e, scale, g) => {
  const ctx = { scene: new Scene(), camera: new Camera(), project: g.project, groundAt: g.groundAt, sound() {}, emit() {}, fallWalls() {}, requestRender() {} };
  const made = { tale: createTales, gabaon: createGabaon, babylon: createBabylon, stage: createStages, act: createActs }[e.type](ctx);
  const part = e.scene ?? e.phase ?? e.stage;
  const length = { tale: TALE_LENGTH, gabaon: GABAON_LENGTH, babylon: BABYLON_LENGTH, stage: STAGE_LENGTH }[e.type]?.[part] ?? e.seconds;
  const out = new Map();
  const aboard = { looks: 0, wet: new Map() };
  const unit = scale * METER;
  for (let t = 0; t <= length; t += 0.5) {
    const { list } = e.type === "tale" || e.type === "gabaon" ? made.at(part, t, scale * METER, false) : made.at(part, t, false);
    if (e.type === "tale" && AT_SEA.has(part)) overboard(part, t, list, unit, aboard);
    for (const o of list) {
      if (o.visible === false) continue;
      const [w, , d] = MODELS[o.model].meters;
      const [x, z] = [o.position.x, o.position.z];
      // A person's half is 0.3 m, whatever his model holds out; an animal's or a cart's, half its narrow side.
      const half = (MODELS[o.model].anim ? 0.3 : Math.max(0.3, Math.min(w, d) / 2)) * (o.scale ?? 1);
      const key = `${o.model},${Math.round((x / METER) * 2)},${Math.round((z / METER) * 2)}`;
      if (!out.has(key)) out.set(key, [o.model, x, z, half, t]);
    }
  }
  made.dispose();
  return { spots: [...out.values()], aboard };
};

/** The boxes of the houses, in metres. */
const boxesOf = (built) =>
  built.models
    .filter((m) => m.model.startsWith("house-") && !m.model.startsWith("house-shell"))
    .map((m) => {
      const [w, , d] = MODELS[m.model].meters;
      return { x: m.position.x / METER, z: m.position.z / METER, hw: (w * m.scale * (m.stretch?.[0] ?? 1)) / 2, hd: (d * m.scale * (m.stretch?.[2] ?? 1)) / 2, c: Math.cos(m.yaw), s: Math.sin(m.yaw) };
    });
/** How far two boxes reach into each other (m): the shortest way to part them. */
const depth = (a, b) => {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  let least = Infinity;
  for (const [ax, az] of [[a.c, -a.s], [a.s, a.c], [b.c, -b.s], [b.s, b.c]]) {
    const half = (o) => Math.abs(o.c * ax - o.s * az) * o.hw + Math.abs(o.s * ax + o.c * az) * o.hd;
    least = Math.min(least, half(a) + half(b) - Math.abs(dx * ax + dz * az));
  }
  return least;
};
const measure = (built) => {
  const list = boxesOf(built);
  const CELL = 20;
  const cells = new Map();
  const near = (x, z) => {
    const out = [];
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) out.push(...(cells.get(`${Math.floor(x / CELL) + i},${Math.floor(z / CELL) + j}`) ?? []));
    return out;
  };
  const worst = new Float64Array(list.length);
  list.forEach((a, i) => {
    for (const j of near(a.x, a.z)) {
      const d = depth(a, list[j]);
      worst[i] = Math.max(worst[i], d);
      worst[j] = Math.max(worst[j], d);
    }
    const k = `${Math.floor(a.x / CELL)},${Math.floor(a.z / CELL)}`;
    cells.set(k, [...(cells.get(k) ?? []), i]);
  });
  // Under a roof: cells of a metre, each counted once.
  const roofs = new Set();
  for (const b of list) {
    const r = Math.ceil(Math.hypot(b.hw, b.hd));
    for (let x = Math.floor(b.x) - r; x <= b.x + r; x++)
      for (let z = Math.floor(b.z) - r; z <= b.z + r; z++) {
        const dx = x + 0.5 - b.x;
        const dz = z + 0.5 - b.z;
        if (Math.abs(dx * b.c - dz * b.s) < b.hw && Math.abs(dx * b.s + dz * b.c) < b.hd) roofs.add(x * 1e6 + z);
      }
  }
  // Houses over half a metre into a street, at its points and halfway between them.
  const inStreet = new Set();
  for (const st of built.streets)
    st.points.forEach((p, i) => {
      const q = st.points[i + 1] ?? p;
      for (const t of [0, 0.5]) {
        const x = (p[0] + (q[0] - p[0]) * t) / METER;
        const z = (p[1] + (q[1] - p[1]) * t) / METER;
        for (const j of near(x, z)) {
          const b = list[j];
          const dx = x - b.x;
          const dz = z - b.z;
          const out = Math.hypot(Math.max(0, Math.abs(dx * b.c - dz * b.s) - b.hw), Math.max(0, Math.abs(dx * b.s + dz * b.c) - b.hd));
          if (out < st.width / METER / 2 - 0.5) inStreet.add(j);
        }
      }
    });
  const poly = built.poly?.map(([x, z]) => [x / METER, z / METER]) ?? [];
  const area = Math.abs(poly.reduce((a, [x, z], i) => a + x * poly[(i + 1) % poly.length][1] - poly[(i + 1) % poly.length][0] * z, 0) / 2);
  return { houses: list.length, over10cm: worst.filter((d) => d > 0.1).length, over50cm: worst.filter((d) => d > 0.5).length, inStreet: inStreet.size, roofs: area ? (100 * roofs.size) / area : 0 };
};

let failed = false;
/** The map's ground and roads in a year, and what builds a town of that year on them (null: none stands then). */
const yearOf = (year) => {
  const g = townGround(meta, wide, detail);
  const roads = createRoads(g.project, meta.regions.wide, meta.regions.detail);
  roads.setYear(year);
  const ctx = { project: g.project, unproject: g.unproject, groundAt: g.groundAt, baseGroundAt: g.baseGroundAt, waterAt: g.waterAt, setPads: g.setPads, roads: () => roads.lines(), centerOf: (id) => centers[id], crowdCap: 600, clearings };
  const eraOf = (p) => {
    const kind = { ...p, ...townKind(p.id) };
    if (p.kind !== "city" && kind.open !== "camp") return null;
    const from = kind.years?.[0] ?? p.from;
    const until = kind.years?.[1] ?? p.stoodUntil ?? p.until;
    const planned = TOWNS.find((t) => t.id === p.id)?.eras.find((e) => year >= e.from && year < e.until);
    if (!planned && ((from != null && year < from) || (until != null && year >= until) || RUINED[p.id]?.some((r) => year >= r.from && year < r.until))) return null;
    return planned ?? generatedEra({ id: p.id, lat: p.lat, lon: p.lon, from, until, size: 1, israel: kind.israel, open: kind.open }, year, ctx).era;
  };
  const build = (p, era) => {
    const box = townReach({ id: p.id, era }, g.project, ctx.centerOf);
    return onTiles(g, [box], () => {
      const steps = buildEraSteps(p.id, era, year, ctx, true);
      let r = steps.next();
      while (!r.done) r = steps.next();
      return r.value;
    });
  };
  return { g, eraOf, build };
};

for (const year of YEARS) {
  const { eraOf, build } = yearOf(year);
  const rows = [];
  let ms = 0;
  for (const p of places) {
    if (ONLY.length && !ONLY.includes(p.id)) continue;
    const era = eraOf(p);
    if (!era) continue;
    const grid = era.layout !== "organic";
    if (era.razed || (!grid && !ALL)) continue;
    const t0 = performance.now();
    const built = build(p, era);
    ms += performance.now() - t0;
    rows.push({ town: p.id, layout: grid ? "grid" : "grown", ...measure(built) });
  }
  rows.sort((a, b) => b.houses - a.houses);
  const sum = (k, list = rows) => list.reduce((a, r) => a + r[k], 0);
  console.log(`\n${year}: ${rows.length} towns, built in ${Math.round(ms)} ms`);
  console.log(`${"".padEnd(22)}houses  >10 cm  >50 cm  in street  under roofs`);
  const line = (name, r) => console.log(`${name.padEnd(20)}${String(r.houses).padStart(8)}${String(r.over10cm).padStart(8)}${String(r.over50cm).padStart(8)}${String(r.inStreet).padStart(11)}${r.roofs == null ? "" : `${r.roofs.toFixed(1)} %`.padStart(13)}`);
  for (const r of rows) line(`${r.town}${r.layout === "grown" ? " (grown)" : ""}`, r);
  for (const layout of ["grid", "grown"]) {
    const list = rows.filter((r) => r.layout === layout);
    if (list.length) line(`ALL, ${layout}`, Object.fromEntries(["houses", "over10cm", "over50cm", "inStreet"].map((k) => [k, sum(k, list)])));
  }
  if (MAX != null && rows.some((r) => (ALL ? r.over10cm + r.inStreet : r.layout === "grid" ? r.over10cm : 0) > Number(MAX))) failed = true;
}
if (failed) console.error(`\nSome town${ALL ? "" : " on a grid"} has over ${MAX} houses inside another${ALL ? " or in a street" : ""}.`);

// The scenes, each with the towns whose houses could reach it.
const scenes = [];
for (const j of json("journeys").journeys ?? json("journeys"))
  j.steps.forEach((s, i) => {
    const staged = ["tableau", "stage", "tale", "gabaon", "babylon", "act"];
    // (The towns drawn may be those of another year: Jerusalén before its fall.)
    const year = s.scene?.standing ?? s.year ?? s.around;
    // Filmed at life size without a stage: who stands at its place, and an altar with words on it.
    if (s.scene?.shots && s.scene.scale === 1 && s.scene.travel === "none" && !s.scene.effects?.some((e) => staged.includes(e.type))) {
      const p = places.find((q) => q.id === s.place);
      scenes.push({ name: `${j.id} step ${i}`, year: s.year ?? s.around, t: { at: s.scene.at ?? [p.lat, p.lon], facing: 0 }, spots: [["its company", 0, 0]] });
      for (const e of s.scene.effects ?? []) if (e.type === "inscription") scenes.push({ name: `${j.id} step ${i}`, year: s.year ?? s.around, t: e, spots: [["the altar", 0, 0]] });
    }
    for (const e of s.scene?.effects ?? []) {
      if (e.type === "act") {
        scenes.push({ name: `${j.id} step ${i}, ${e.scene}`, year, t: {}, play: (g) => played({ ...e, seconds: s.scene.seconds }, 1, g) });
        continue;
      }
      if (e.type === "tale" || e.type === "gabaon" || e.type === "babylon" || (e.type === "stage" && e.scene !== "baptism")) {
        scenes.push({ name: `${j.id} step ${i}, ${e.scene ?? e.phase ?? e.stage}`, year: s.year ?? s.around, t: {}, play: (g) => played(e, s.scene.scale ?? 1, g) });
        continue;
      }
      const t = e.type === "tableau" ? tableaux[e.id] : e.type === "stage" ? SPOTS[e.scene] : null;
      if (!t) continue;
      // (Who stands on a town's court is on a great building.)
      const spots = e.type === "stage" ? GROUND[e.scene].map((p) => [e.scene, ...p]) : t.cast.flatMap((c) => [[c.model, c.x, c.z], ...(c.to ? [[c.model, ...c.to]] : [])]);
      scenes.push({ name: `${j.id} step ${i}, ${e.id ?? e.scene}`, year: s.year ?? s.around, t, spots });
    }
  });
let inside = 0;
let towns = 0;
const wet = new Map();
const atSea = [];
let carried = 0;
/** Who a scene told in code shows, and where (its boats' people counted on the way). */
const playedOn = (g, s) => {
  const { spots, aboard } = onTiles(g, [], () => s.play(g));
  carried += aboard.looks;
  for (const [what, t] of aboard.wet) if (!wet.has(what)) wet.set(what, t);
  return spots;
};
for (const year of new Set(scenes.map((s) => s.year))) {
  const { g, eraOf, build } = yearOf(year);
  const here = scenes.filter((s) => s.year === year).map((s) => ({ ...s, spots: s.play ? playedOn(g, s) : s.spots.map(([who, x, z]) => [who, ...g.project(...degreesOf(s.t, [x, z])), 0.3]) }));
  // People set out on the shore, on the ground of the finest tiles: at Sidón
  // and Bellos Puertos they stood on the sea.
  for (const { name, t } of here.filter((s) => s.t.cast)) {
    const feet = t.cast.filter((c) => MODELS[c.model]?.anim).flatMap((c) => [[c.model, c.x, c.z], ...(c.to ? [[c.model, ...c.to]] : [])]).filter(([, x, z]) => !t.decks?.some(([x0, z0, x1, z1]) => x > x0 && x < x1 && z > z0 && z < z1));
    const at = feet.map(([who, x, z]) => [who, ...g.project(...degreesOf(t, [x, z]))]);
    standOn(g, at.map(([, x, z]) => ({ minX: x, maxX: x, minZ: z, maxZ: z })));
    const swims = at.find(([, x, z]) => Math.abs(g.groundAt(x, z)) < 0.02 * METER);
    if (swims) atSea.push(`${name}: ${swims[0]} stands on the sea`);
  }
  for (const p of places) {
    const [px, pz] = g.project(p.lat, p.lon);
    // By anyone in it, not its first: a scene can go from town to town (Elías runs 26 km to Jezreel).
    const near = here.map((s) => ({ ...s, spots: s.spots.filter(([, x, z]) => Math.hypot(x - px, z - pz) < 4000 * METER) })).filter((s) => s.spots.length);
    const era = near.length && eraOf(p);
    if (!era || era.razed) continue;
    const built = build(p, era);
    towns++;
    const things = [
      ...boxesOf(built),
      ...built.blocks
        // (Not what is walked on: a low footing or terrace, the paving of a court or a street.)
        .filter((k) => ((k.kind !== KIND.footing && k.kind !== KIND.terrace) || k.h > 1.5 * METER) && !(k.kind === KIND.plain && k.h < 2 * METER && Math.min(k.w, k.d) > 8 * METER))
        .map((k) => ({ x: k.x / METER, z: k.z / METER, hw: k.w / METER / 2, hd: k.d / METER / 2, c: Math.cos(k.yaw), s: Math.sin(k.yaw), built: true })),
    ];
    const CELL = 25;
    const cells = new Map();
    for (const b of things) {
      const r = Math.hypot(b.hw, b.hd) + 3;
      // A long wall is in every cell its box could reach.
      for (let i = Math.floor((b.x - r) / CELL); i <= (b.x + r) / CELL; i++)
        for (let k = Math.floor((b.z - r) / CELL); k <= (b.z + r) / CELL; k++) cells.set(`${i},${k}`, [...(cells.get(`${i},${k}`) ?? []), b]);
    }
    const beside = riversideOf(p.id, g.project);
    for (const s of near) {
      // One line for each kind of person and what he is in: an army passes in hundreds.
      const hits = new Map();
      for (const [who, wx, wz, half, t] of s.spots) {
        // Nor in the river drawn beside it, which the ground knows nothing of (riversides.ts).
        if (beside?.within(wx, wz, 4)) hits.set(`${who} stands in the river of ${p.id}`, [t === undefined ? "" : `${t} s`]);
        const hit = cells.get(`${Math.floor(wx / METER / CELL)},${Math.floor(wz / METER / CELL)}`)?.find((b) => {
          if (s.t.floor && b.built) return false;
          const dx = wx / METER - b.x;
          const dz = wz / METER - b.z;
          return Math.abs(dx * b.c - dz * b.s) < b.hw + half && Math.abs(dx * b.s + dz * b.c) < b.hd + half;
        });
        if (!hit) continue;
        const key = `${who} stands in a ${hit.built ? "wall or building" : "house"} of ${p.id}`;
        hits.set(key, [...(hits.get(key) ?? []), t === undefined ? "" : `${t} s, ${Math.round((wx - px) / METER)} m east and ${Math.round((pz - wz) / METER)} m north of its middle`]);
      }
      for (const [what, when] of hits) {
        inside++;
        console.error(`${s.name} (${year}): ${what}${when[0] && ` (at ${when[0]}${when.length > 1 ? `, and ${when.length - 1} places more` : ""})`}`);
      }
    }
  }
}
console.log(`\n${scenes.length} scenes, against ${towns} towns near them: ${inside ? `${inside} of their people or things are in a house, a wall or a building` : "nobody in a house, a wall or a building"}`);
for (const what of atSea) console.error(what);
for (const [what, t] of wet) console.error(`${what} (at ${t} s)`);
console.log(`Aboard the boats (${carried} looks): ${wet.size ? `${wet.size} not on their planks` : "everybody inside a hull, on its planks"}`);
if (failed || inside || wet.size || atSea.length) process.exit(1);
