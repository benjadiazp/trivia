// How many of each town's houses stand inside another, or in a street:
// builds the towns of the given years with the map's own code
// (townBuild.ts), on the coarse ground, and measures the houses' boxes.
//
//   npm run check:casas                          every year below, towns on a grid
//   npm run check:casas -- --years 30 --all      one year, the grown towns too
//   npm run check:casas -- --towns efeso,jerusalen --max 0
//
// Then every tableau, staged account and life-size step of the journeys
// (tableaux.json, stageSpots.mjs, journeys.json) in its own year, in the towns round it: exits 1 when one of
// its people or things is in a house, a yard wall or a great building.
//
// `--max N`: exits 1 when a town on a grid has more than N houses that reach
// over 10 cm into another. Not part of check:mapa: it takes some seconds a year.
import { existsSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { gunzipSync } from "node:zlib";

const args = process.argv.slice(2);
const opt = (name, otherwise) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : otherwise);
const YEARS = opt("years", "-1000,-539,-300,30").split(",").map(Number);
const ONLY = opt("towns", "")?.split(",").filter(Boolean);
const ALL = args.includes("--all");
const MAX = opt("max", null);

// The map's TypeScript as Node reads it: "@/…", imports without an ending, JSON as modules.
const SRC = new URL("../src/", import.meta.url);
registerHooks({
  resolve(spec, context, next) {
    if (!spec.startsWith("@/") && !(spec.startsWith(".") && context.parentURL?.startsWith(SRC.href))) return next(spec, context);
    const url = spec.startsWith("@/") ? new URL(spec.slice(2), SRC) : new URL(spec, context.parentURL);
    const found = ["", ".ts", ".tsx", ".mjs"].map((e) => url.href + e).find((u) => /\.\w+$/.test(u) && existsSync(fileURLToPath(u)));
    return found ? { url: found, shortCircuit: true } : next(spec, context);
  },
  load(url, context, next) {
    if (url.startsWith(SRC.href) && url.endsWith(".json")) return { format: "module", source: `export default ${readFileSync(fileURLToPath(url), "utf8")}`, shortCircuit: true };
    return next(url, context);
  },
});
const map = (file) => import(pathToFileURL(fileURLToPath(new URL(`app/estudio/mapa/${file}`, SRC))).href);
const { MODELS } = await map("models.ts");
const { METER } = await map("units.ts");
const { KIND } = await map("cities.ts");
const { buildEraSteps } = await map("townBuild.ts");
const { RUINED, TOWNS, generatedEra } = await map("townData.ts");
const { townGround } = await map("townGround.ts");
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
const centers = Object.fromEntries(places.map((p) => [p.id, [p.lat, p.lon]]));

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
  g.set({ tiles: [], add: [], pads: [], relief: 1 });
  const eraOf = (p) => {
    const kind = { ...p, ...townKind(p.id) };
    if (p.kind !== "city" && kind.open !== "camp") return null;
    const from = kind.years?.[0] ?? p.from;
    const until = kind.years?.[1] ?? p.until;
    const planned = TOWNS.find((t) => t.id === p.id)?.eras.find((e) => year >= e.from && year < e.until);
    if (!planned && ((from != null && year < from) || (until != null && year >= until) || RUINED[p.id]?.some((r) => year >= r.from && year < r.until))) return null;
    return planned ?? generatedEra({ id: p.id, lat: p.lat, lon: p.lon, from, until, size: 1, israel: kind.israel, open: kind.open }, year, ctx).era;
  };
  const build = (p, era) => {
    const steps = buildEraSteps(p.id, era, year, ctx, true);
    let r = steps.next();
    while (!r.done) r = steps.next();
    g.setPads(p.id, []);
    return r.value;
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
  if (MAX != null && rows.some((r) => r.layout === "grid" && r.over10cm > Number(MAX))) failed = true;
}
if (failed) console.error(`\nSome town on a grid has over ${MAX} houses inside another.`);

// The scenes, each with the towns whose houses could reach it.
const scenes = [];
for (const j of json("journeys").journeys ?? json("journeys"))
  j.steps.forEach((s, i) => {
    const staged = ["tableau", "stage", "tale", "gabaon", "babylon"];
    // Filmed at life size without a stage: who stands at its place, and an altar with words on it.
    if (s.scene?.shots && s.scene.scale === 1 && s.scene.travel === "none" && !s.scene.effects?.some((e) => staged.includes(e.type))) {
      const p = places.find((q) => q.id === s.place);
      scenes.push({ name: `${j.id} step ${i}`, year: s.year ?? s.around, t: { at: s.scene.at ?? [p.lat, p.lon], facing: 0 }, spots: [["its company", 0, 0]] });
      for (const e of s.scene.effects ?? []) if (e.type === "inscription") scenes.push({ name: `${j.id} step ${i}`, year: s.year ?? s.around, t: e, spots: [["the altar", 0, 0]] });
    }
    for (const e of s.scene?.effects ?? []) {
      const t = e.type === "tableau" ? tableaux[e.id] : e.type === "stage" ? SPOTS[e.scene] : null;
      if (!t) continue;
      // (Who stands on a town's court is on a great building.)
      const spots = e.type === "stage" ? GROUND[e.scene].map((p) => [e.scene, ...p]) : t.cast.flatMap((c) => [[c.model, c.x, c.z], ...(c.to ? [[c.model, ...c.to]] : [])]);
      scenes.push({ name: `${j.id} step ${i}, ${e.id ?? e.scene}`, year: s.year ?? s.around, t, spots });
    }
  });
let inside = 0;
let towns = 0;
for (const year of new Set(scenes.map((s) => s.year))) {
  const { g, eraOf, build } = yearOf(year);
  const here = scenes.filter((s) => s.year === year).map((s) => ({ ...s, spots: s.spots.map(([who, x, z]) => [who, ...g.project(...degreesOf(s.t, [x, z]))]) }));
  for (const p of places) {
    const [px, pz] = g.project(p.lat, p.lon);
    const near = here.filter((s) => Math.hypot(s.spots[0][1] - px, s.spots[0][2] - pz) < 4000 * METER);
    const era = near.length && eraOf(p);
    if (!era || era.razed) continue;
    const built = build(p, era);
    towns++;
    const things = [
      ...boxesOf(built),
      ...built.blocks
        .filter((k) => k.kind !== KIND.footing || k.h > 1.5 * METER)
        .map((k) => ({ x: k.x / METER, z: k.z / METER, hw: k.w / METER / 2, hd: k.d / METER / 2, c: Math.cos(k.yaw), s: Math.sin(k.yaw), built: true })),
    ];
    for (const s of near)
      for (const [who, wx, wz] of s.spots) {
        const hit = things.find((b) => {
          if (s.t.floor && b.built) return false;
          const dx = wx / METER - b.x;
          const dz = wz / METER - b.z;
          // 0.3 m: a body's half.
          return Math.abs(dx * b.c - dz * b.s) < b.hw + 0.3 && Math.abs(dx * b.s + dz * b.c) < b.hd + 0.3;
        });
        if (!hit) continue;
        inside++;
        console.error(`${s.name} (${year}): ${who} stands in a ${hit.built ? "wall or building" : "house"} of ${p.id}`);
      }
  }
}
console.log(`\n${scenes.length} scenes, against ${towns} towns near them: ${inside ? `${inside} of their people or things are in a house, a wall or a building` : "nobody in a house, a wall or a building"}`);
if (failed || inside) process.exit(1);
