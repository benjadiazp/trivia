// Builds src/data/towns.json, the real-size towns of the map, from the
// research in plans/research/jerusalem.json (walls, gates and buildings by
// era, traced from the JW maps). Keeps only what the map draws: positions,
// measures and which model or shape stands for each building.
//   node scripts/build-towns.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { PHASES, SIZED, townSpec } from "../src/app/estudio/mapa/townSpec.mjs";

const root = new URL("../", import.meta.url);
const research = JSON.parse(readFileSync(new URL("plans/research/jerusalem.json", root), "utf8"));
// Babilonia from Nabucodonosor to Ciro (plans/research/babilonia/build.mjs).
const babylonResearch = JSON.parse(readFileSync(new URL("plans/research/babilonia.json", root), "utf8"));
const ninevehResearch = JSON.parse(readFileSync(new URL("plans/research/ninive.json", root), "utf8"));

// Buildings drawn with a model (the rest are drawn as stone blocks with the
// facade shader, in their measures). `fit`: scale the model to the
// building's measures from the maps.
const MODEL_FOR = {
  "templo-salomon": { model: "temple-salomon", fit: true },
  "altar-cobre": { model: "temple-altar", fit: true },
  "mar-fundido": { model: "temple-molten-sea", fit: true },
  "santuario-herodes": { model: "temple-herodes", fit: true },
  "altar-herodes": { model: "temple-altar", fit: true },
  "torre-fasael": { model: "wall-tower", fit: true },
  "torre-herodes-2": { model: "wall-tower", fit: true },
  "torre-herodes-3": { model: "wall-tower", fit: true },
  "torre-hananel": { model: "wall-tower", fit: true },
  "torre-meah": { model: "wall-tower", fit: true },
  "torre-hornos": { model: "wall-tower", fit: true },
  "torre-contrafuerte": { model: "wall-tower", fit: true },
  "tienda-arca": { model: "tent", fit: true },
  "casa-rahab": { model: "rahab-house", fit: false },
  "puerta-jerico": { model: "city-gate", fit: false },
  // Modelled with Meshy from how the Bible and the publications describe
  // them, fitted to the plan; Zerubbabel's temple comes with its walled
  // court, so it keeps its own proportions (along: turned to the plan).
  // `top`: the height of the model's highest part (its tallest tower), which
  // the plan's height (the walls) would squash: the Antonia's south-east
  // tower rose some 70 cubits; Herodes' palace had Fasael's tower, about 40 m.
  antonia: { model: "antonia", fit: true, top: 32 },
  "palacio-herodes": { model: "palacio-herodes", fit: true, top: 40 },
  "palacio-salomon": { model: "palacio-salomon", fit: true },
  "palacio-david": { model: "palacio-david", fit: true },
  "portico-trono": { model: "portico-trono", fit: true },
  "casa-bosque-libano": { model: "casa-bosque-libano", fit: true },
  "templo-zorobabel": { model: "templo-zorobabel", fit: false, along: true },
  // Babilonia: the Tower of Babel's stepped model fitted to the Etemenanki
  // (a base of about 91 m, more than 70 m high); the Ishtar gate's model at
  // its own size, as sites.json has it.
  etemenanki: { model: "ziggurat", fit: true },
  "puerta-istar": { model: "ishtar-gate", fit: false },
};
// Parts of a building already in its model.
const SKIP = new Set(["portico-salomon-templo", "jakin", "boaz", "carritos", "plataforma-cobre"]);
// Platforms other buildings stand on (Herodes' temple mount).
const PLATFORM = new Set(["monte-templo"]);
// Flat areas: paved courts and the like.
const FLAT = new Set(["via-procesional", "patio-palacio", "recinto-etemenanki", "patio-interior", "gran-patio", "era-arauna", "soreg", "recinto-templo", "escalera-templo"]);

const round = (x) => Math.round(x * 1e5) / 1e5;
const pt = ([lat, lon]) => [round(lat), round(lon)];
const building = (b) => {
  const m = MODEL_FOR[b.id];
  return {
    id: b.id,
    name: b.name,
    lat: round(b.lat),
    lon: round(b.lon),
    w: b.w_m,
    d: b.d_m,
    h: b.h_m,
    yaw: b.yaw_deg ?? 0,
    ...(m ? { model: m.model, fit: m.fit, ...(m.along ? { along: true } : {}), ...(m.top ? { top: m.top } : {}) } : {}),
    ...(FLAT.has(b.id) ? { flat: true } : {}),
    ...(PLATFORM.has(b.id) ? { platform: true } : {}),
    // The platform's own outline (the temple mount's four corners), not its box.
    ...(PLATFORM.has(b.id) && b.polygon ? { polygon: b.polygon.map(pt) } : {}),
    ...(b.state === "ruin" || /ruina/i.test(b.id) ? { ruin: true } : {}),
    ...(b.from != null ? { from: b.from } : {}),
    ...(b.until != null ? { until: b.until } : {}),
  };
};

const eras = research.eras.map((e) => ({
  id: e.id,
  from: e.from,
  until: e.until,
  razed: e.state === "razed",
  // A city burned down (`fate`): its broken walls and houses are laid along its old line.
  ...(e.fate ? { fate: e.fate } : {}),
  walls: e.state === "razed" && !e.fate ? [] : e.walls.map(pt),
  inner: (e.inner_walls ?? []).map((w) => ({ name: w.name, path: w.path.map(pt), ...(w.from != null ? { from: w.from } : {}) })),
  gates: e.state === "razed" ? [] : e.gates.map((g) => ({ name: g.name, lat: round(g.lat), lon: round(g.lon) })),
  buildings: e.buildings.filter((b) => !SKIP.has(b.id) && b.lat != null).map(building),
  water: (e.water ?? []).filter((w) => w.point).map((w) => ({ id: w.id, name: w.name, lat: round(w.point[0]), lon: round(w.point[1]), w: w.w_m ?? 20, d: w.d_m ?? 20 })),
  // The eras before David (Salem, Jebús): Canaanite houses and soldiers, and
  // a town grown street by street rather than laid out in lanes.
  ...(e.look ? { look: e.look } : {}),
  ...(e.layout ? { layout: e.layout } : {}),
}));

// Babilonia: the same shape, and its river through the city (drawn by
// babylon.ts, kept clear of houses and walls by towns.ts).
const babylon = {
  id: "babilonia",
  eras: babylonResearch.eras.map((e) => ({
    id: e.id,
    from: e.from,
    until: e.until,
    walls: e.walls.map(pt),
    inner: e.inner_walls.map((w) => ({ name: w.name, path: w.path.map(pt) })),
    gates: e.gates.map((g) => ({ name: g.name, lat: round(g.lat), lon: round(g.lon) })),
    buildings: e.buildings.map(building),
    water: [],
    look: e.look,
    layout: e.layout,
    river: {
      path: e.river.path.map(pt),
      width: e.river.width_m,
      canal: e.river.canal.map(pt),
      canalWidth: e.river.canal_width_m,
      marsh: e.river.marsh.map(pt),
      moat: { offset: e.river.moat_offset_m, width: e.river.moat_width_m },
      bridge: { at: pt(e.river.bridge.at), length: e.river.bridge.length_m, width: e.river.bridge.width_m },
    },
  })),
};

// Nínive from Senaquerib to its ruins (plans/research/ninive/build.mjs): the great
// circuit, the part of it built up, and the water outside (drawn by nineveh.ts).
const nineveh = {
  id: "ninive",
  eras: ninevehResearch.eras.map((e) => ({
    id: e.id,
    from: e.from,
    until: e.until,
    ...(e.state === "razed" ? { razed: true } : {}),
    ...(e.fate ? { fate: e.fate } : {}),
    ...(e.buried ? { buried: true } : {}),
    walls: e.walls.map(pt),
    built: e.built.map(pt),
    inner: [],
    gates: e.gates.map((g) => ({ name: g.name, lat: round(g.lat), lon: round(g.lon) })),
    buildings: e.buildings.map(building),
    water: [],
    look: e.look,
    layout: e.layout,
    waterside: { river: e.waterside.river.map(pt), width: e.waterside.river_width_m, moat: { offset: e.waterside.moat_offset_m, width: e.waterside.moat_width_m } },
  })),
};

const j = research.jerico;
const jericho = {
  id: "jerico",
  // Its walls stood until they fell in 1473 a.E.C. (Josué 6:20); the town
  // the map shows before then. Rebuilt by Hiel some 940 a.E.C. (1 Reyes 16:34).
  eras: [
    {
      id: "jerico-josue",
      from: -2000,
      until: -1472,
      walls: j.walls.map(pt),
      inner: [],
      gates: j.buildings.filter((b) => b.id === "puerta-jerico").map((b) => ({ name: b.name, lat: round(b.lat), lon: round(b.lon) })),
      wallHouse: j.buildings.filter((b) => b.id === "casa-rahab").map((b) => ({ lat: round(b.lat), lon: round(b.lon) }))[0],
      buildings: [],
      water: [],
    },
  ],
};

// --- Sites of the towns without a plan ---------------------------------------
// Each town fitted to its ground, once, from the terrain files (the browser
// only has fine heights near the camera, so a town fitted there would change
// shape as the camera came close). For every age a town has (townSpec.mjs):
// where its middle stands and how far its edge reaches in 24 directions.
// Towns stood on high places (Perspicacia «Ciudad»): the middle moves to the
// top of the nearest rise, and the edge follows the hill's contour so the
// town covers its size; on flat land (Egypt, Mesopotamia, the coast) it is
// an irregular round like a mound, and the water cuts it in the browser.
const terrain = JSON.parse(readFileSync(new URL("public/terrain/terrain.json", root), "utf8"));
const grids = new Map();
const unpack = (file, width) => {
  if (!grids.has(file)) {
    const raw = gunzipSync(readFileSync(new URL(`public${file}`, root)));
    const delta = new Int16Array(raw.buffer, raw.byteOffset, raw.length / 2);
    const h = new Int16Array(delta.length);
    for (let i = 0; i < delta.length; i++) h[i] = i % width === 0 ? delta[i] + (i >= width ? h[i - width] : 0) : delta[i] + h[i - 1];
    grids.set(file, h);
  }
  return grids.get(file);
};
/** A region's height at a pixel (metres), or undefined outside it. Missing fine tiles are sea. */
const pixel = (r, col, row) => {
  if (col < 0 || row < 0 || col >= r.width || row >= r.height) return undefined;
  if (r.file) return unpack(r.file, r.width)[row * r.width + col];
  const S = r.tile;
  const file = r.tiles[`${Math.floor(col / S)}-${Math.floor(row / S)}`];
  return file ? unpack(file, S)[(row % S) * S + (col % S)] : 0;
};
/** Height in metres, from the finest region that holds the point (bilinear). */
const heightM = (lat, lon) => {
  for (const name of ["ultra", "fine", "detail", "wide"]) {
    const r = terrain.regions[name];
    if (lon < r.lon[0] || lon > r.lon[1] || lat < r.lat[0] || lat > r.lat[1]) continue;
    const fx = ((lon - r.lon[0]) / (r.lon[1] - r.lon[0])) * r.width - 0.5;
    const fy = ((r.lat[1] - lat) / (r.lat[1] - r.lat[0])) * r.height - 0.5;
    const c = Math.floor(fx);
    const w = Math.floor(fy);
    const a = pixel(r, c, w);
    const b = pixel(r, c + 1, w) ?? a;
    const d = pixel(r, c, w + 1) ?? a;
    const e = pixel(r, c + 1, w + 1) ?? b;
    if (a == null) continue;
    const tx = fx - c;
    const ty = fy - w;
    return (a * (1 - tx) + b * tx) * (1 - ty) + (d * (1 - tx) + e * tx) * ty;
  }
  return 0;
};
const RAYS = 24;
const seededRandom = (text) => {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)) >>> 0) / 4294967296;
};
function fitSite(place, ha, phase) {
  const R0 = Math.sqrt((ha * 1e4) / Math.PI);
  const A = ha * 1e4;
  const kx = 111320 * Math.cos((place.lat * Math.PI) / 180);
  const H = (lat, lon, dx, dz) => heightM(lat + dz / 110940, lon + dx / kx);
  const ringMean = (lat, lon, r) => {
    let s = 0;
    for (let k = 0; k < 12; k++) s += H(lat, lon, Math.cos((k / 12) * 2 * Math.PI) * r, Math.sin((k / 12) * 2 * Math.PI) * r);
    return s / 12;
  };
  // The middle: the top of the nearest rise, not far from where the map puts the town.
  let best = { dx: 0, dz: 0, score: -Infinity };
  const reach = R0 * 0.8 + 120;
  const step = Math.max(20, reach / 6);
  for (let dx = -reach; dx <= reach + 1e-6; dx += step)
    for (let dz = -reach; dz <= reach + 1e-6; dz += step) {
      const dist = Math.hypot(dx, dz);
      if (dist > reach) continue;
      const h = H(place.lat, place.lon, dx, dz);
      if (h <= 0.5 && place.lat < 33.4) continue; // the sea (heights below 0 on land only in the rift)
      const lat = place.lat + dz / 110940;
      const lon = place.lon + dx / kx;
      const score = h - ringMean(lat, lon, R0 * 1.3) - dist * 0.03;
      if (score > best.score) best = { dx, dz, score };
    }
  const lat = place.lat + best.dz / 110940;
  const lon = place.lon + best.dx / kx;
  const random = seededRandom(`site/${place.id}/${phase}`);
  // Heights along each ray, every 5 m out to twice the radius.
  const stepR = Math.max(5, R0 / 60);
  const n = Math.ceil((2 * R0) / stepR);
  const prof = [];
  let lo = Infinity;
  for (let k = 0; k < RAYS; k++) {
    const a = (k / RAYS) * 2 * Math.PI;
    const row = [];
    for (let i = 0; i <= n; i++) {
      const h = H(lat, lon, Math.cos(a) * i * stepR, Math.sin(a) * i * stepR);
      row.push(h);
      lo = Math.min(lo, h);
    }
    prof.push(row);
  }
  const top = prof[0][0];
  // The edge at a level: where each ray first drops below it.
  const radii = (L) => prof.map((row) => {
    for (let i = 1; i < row.length; i++) if (row[i] < L || (row[i] <= 0.5 && lat < 33.4 && top > 0.5 && row[i] < top - 50)) return i * stepR;
    return n * stepR;
  });
  const area = (r) => r.reduce((s, x) => s + 0.5 * x * x * ((2 * Math.PI) / RAYS), 0);
  const relief = top - lo;
  let r;
  let flat = relief < 6 || area(radii(lo - 1)) < A * 1.05;
  if (!flat) {
    let a0 = lo - 1;
    let a1 = top;
    for (let it = 0; it < 30; it++) {
      const m = (a0 + a1) / 2;
      if (area(radii(m)) > A) a0 = m;
      else a1 = m;
    }
    r = radii(a0);
    // A contour that hugs the centre in most directions (a lone peak) is no town shape.
    if (r.filter((x) => x < R0 * 0.35).length > RAYS / 3) flat = true;
  }
  if (flat) {
    // An irregular round: a mound, a riverside town.
    const p2 = random() * 6.28;
    const p3 = random() * 6.28;
    const e = 0.1 + random() * 0.12;
    r = Array.from({ length: RAYS }, (_, k) => {
      const a = (k / RAYS) * 2 * Math.PI;
      return R0 * (1 + e * Math.sin(2 * a + p2) + 0.06 * Math.sin(3 * a + p3));
    });
  } else {
    // Kept from running out along a ridge or pinching in to a gully.
    r = r.map((x) => Math.max(R0 * 0.5, Math.min(R0 * 1.8, x)));
    for (let pass = 0; pass < 2; pass++) r = r.map((x, k) => 0.25 * r[(k + RAYS - 1) % RAYS] + 0.5 * x + 0.25 * r[(k + 1) % RAYS]);
  }
  // A little unevenness, then exactly its size.
  r = r.map((x) => x * (0.96 + random() * 0.08));
  const s = Math.sqrt(A / area(r));
  r = r.map((x) => Math.round(x * s * 2) / 2);
  // The valley below (where the spring or well is) and the highest open ground (the threshing floor).
  let down = 0;
  let high = 0;
  let dmin = Infinity;
  let hmax = -Infinity;
  for (let k = 0; k < RAYS; k++) {
    const a = (k / RAYS) * 2 * Math.PI;
    const h = H(lat, lon, Math.cos(a) * r[k] * 1.6, Math.sin(a) * r[k] * 1.6);
    if (h < dmin && h > 0.5) [dmin, down] = [h, k];
    if (h > hmax) [hmax, high] = [h, k];
  }
  return { phase, ha, lat: round(lat), lon: round(lon), r, down, high, flat };
}
// Towns whose shape is known better than a fit to the ground gives it, in one
// age. The browser cuts them at the water (townPlan.ts).
// - Herodes' Cesarea lay along the shore, its theatre within its southern end
//   and its harbour before it (sites.json); the fit put a round town 300 m
//   north of the theatre and back from the sea.
// - Roma: the part drawn lies on the Tíber's eastern bank (Perspicacia
//   «Roma»), from the forum to the Circo Máximo, and reaches out to the end of it.
const SHAPED = {
  "cesarea/classical": { lat: 32.49914, lon: 34.89078, edge: (a) => rounded(a - 0.166 - Math.PI / 2, 500, 165) },
  "roma/classical": { lat: 41.8897, lon: 12.4848, edge: (a) => 560 + 240 * Math.max(0, Math.cos(a + 1.08)) ** 8 },
};
/** How far the edge of a long block with rounded corners is from its middle: `along` its axis at angle 0, `across`. */
const rounded = (a, along, across) => ((Math.abs(Math.cos(a)) / along) ** 4 + (Math.abs(Math.sin(a)) / across) ** 4) ** -0.25;
function shapedSite(site, shape) {
  const random = seededRandom(`shape/${shape.lat}`);
  const r = Array.from({ length: RAYS }, (_, k) => shape.edge((k / RAYS) * 2 * Math.PI) * (0.98 + random() * 0.04));
  const s = Math.sqrt((site.ha * 1e4) / r.reduce((sum, x) => sum + 0.5 * x * x * ((2 * Math.PI) / RAYS), 0));
  return { ...site, lat: shape.lat, lon: shape.lon, r: r.map((x) => Math.round(x * s * 2) / 2) };
}
const places = JSON.parse(readFileSync(new URL("src/data/places.json", root), "utf8"));
const placeList = Array.isArray(places) ? places : places.places;
const sites = {};
for (const p of placeList) {
  if (!SIZED.includes(p.id)) {
    if (p.kind === "city") console.warn(`townSpec.mjs: no size for ${p.id} (the style's default is used)`);
    continue;
  }
  sites[p.id] = {};
  for (const phase of PHASES) {
    const year = phase === "early" ? -1500 : phase === "kingdom" ? -700 : 30;
    const spec = townSpec({ id: p.id }, year);
    const shape = SHAPED[`${p.id}/${phase}`];
    const fitted = fitSite(p, spec.ha, phase);
    sites[p.id][phase] = shape ? shapedSite(fitted, shape) : fitted;
  }
}

const out = {
  about: "Built by scripts/build-towns.mjs from plans/research/jerusalem.json, babilonia.json and ninive.json. Positions approximate (see the research). `sites`: towns without a plan fitted to the ground per age (src/app/estudio/mapa/townSpec.mjs): middle, edge in 24 directions (metres, from east, counter-clockwise toward north), the valley's and the highest ground's direction.",
  towns: [{ id: "jerusalen", eras }, jericho, babylon, nineveh],
  sites,
};
writeFileSync(new URL("src/data/towns.json", root), JSON.stringify(out) + "\n");
console.log(`towns.json: ${out.towns.map((t) => `${t.id} (${t.eras.length} eras)`).join(", ")}`);
