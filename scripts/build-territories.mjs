// Builds src/data/territories.json: the territories of each era (tribes,
// kingdoms, empires, Roman provinces) for the map's territory layer
// (src/app/estudio/mapa/territories.ts). Usage: node scripts/build-territories.mjs
//
// Shapes come from the tracings of the JW maps in plans/research/borders.json
// (see plans/research/borders.md for how, and how far off each map can be);
// texts, years and links from scripts/territories/content.mjs. The shapes are
// clipped to the map's wide region (what the ground can show) and each
// territory gets its label at the point of its visible area farthest from
// its edges.
import { readFileSync, writeFileSync } from "fs";
import { TERRITORIES, LABEL_ERAS } from "./territories/content.mjs";

const research = JSON.parse(readFileSync(new URL("../plans/research/borders.json", import.meta.url), "utf8"));
const terrain = JSON.parse(readFileSync(new URL("../public/terrain/terrain.json", import.meta.url), "utf8"));
const BOX = { lon: terrain.regions.wide.lon, lat: terrain.regions.wide.lat };

const eras = new Map(research.eras.map((e) => [e.id, e]));
const regionOf = (eraId, regionId) => {
  const r = eras.get(eraId)?.regions.find((x) => x.id === regionId);
  if (!r) throw new Error(`no region ${eraId}/${regionId} in borders.json`);
  return r;
};

/** Sutherland-Hodgman against one side of the box; rings are [lat, lon]. */
const clipSide = (ring, inside, cut) => {
  const out = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const ia = inside(a);
    const ib = inside(b);
    if (ia) out.push(a);
    if (ia !== ib) out.push(cut(a, b));
  }
  return out;
};
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const clipToBox = (ring) => {
  let r = ring;
  const [lon0, lon1] = BOX.lon;
  const [lat0, lat1] = BOX.lat;
  r = clipSide(r, (p) => p[1] >= lon0, (a, b) => lerp(a, b, (lon0 - a[1]) / (b[1] - a[1])));
  r = clipSide(r, (p) => p[1] <= lon1, (a, b) => lerp(a, b, (lon1 - a[1]) / (b[1] - a[1])));
  r = clipSide(r, (p) => p[0] >= lat0, (a, b) => lerp(a, b, (lat0 - a[0]) / (b[0] - a[0])));
  r = clipSide(r, (p) => p[0] <= lat1, (a, b) => lerp(a, b, (lat1 - a[0]) / (b[0] - a[0])));
  return r;
};
const round = (ring) => {
  const out = [];
  for (const [lat, lon] of ring) {
    const p = [Math.round(lat * 1e4) / 1e4, Math.round(lon * 1e4) / 1e4];
    const last = out[out.length - 1];
    if (!last || last[0] !== p[0] || last[1] !== p[1]) out.push(p);
  }
  if (out.length > 1 && out[0][0] === out[out.length - 1][0] && out[0][1] === out[out.length - 1][1]) out.pop();
  return out;
};
const area = (ring) => {
  let a = 0;
  for (let i = 0; i < ring.length; i++) {
    const [y0, x0] = ring[i];
    const [y1, x1] = ring[(i + 1) % ring.length];
    a += x0 * y1 - x1 * y0;
  }
  return Math.abs(a) / 2;
};
const insideRing = (ring, lat, lon) => {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [yi, xi] = ring[i];
    const [yj, xj] = ring[j];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};
// Distance in km-ish (degrees of longitude shrunk by the latitude).
const segDist = (lat, lon, a, b) => {
  const k = Math.cos((lat * Math.PI) / 180);
  const px = lon * k, py = lat;
  const ax = a[1] * k, ay = a[0], bx = b[1] * k, by = b[0];
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - ax - t * dx, py - ay - t * dy) * 111;
};
/** The point of the biggest piece farthest from its edges, on a grid (good enough for a label). */
const labelPoint = (rings) => {
  const ring = rings.reduce((a, b) => (area(b) > area(a) ? b : a));
  const lats = ring.map((p) => p[0]);
  const lons = ring.map((p) => p[1]);
  const [la0, la1, lo0, lo1] = [Math.min(...lats), Math.max(...lats), Math.min(...lons), Math.max(...lons)];
  const n = 80;
  let best = null;
  let bestD = -1;
  for (let i = 0; i <= n; i++)
    for (let j = 0; j <= n; j++) {
      const lat = la0 + ((la1 - la0) * (i + 0.5)) / (n + 1);
      const lon = lo0 + ((lo1 - lo0) * (j + 0.5)) / (n + 1);
      if (!insideRing(ring, lat, lon)) continue;
      let d = Infinity;
      for (let k = 0; k < ring.length; k++) d = Math.min(d, segDist(lat, lon, ring[k], ring[(k + 1) % ring.length]));
      if (d > bestD) {
        bestD = d;
        best = [Math.round(lat * 1e4) / 1e4, Math.round(lon * 1e4) / 1e4];
      }
    }
  return best;
};

// Draw order: empires under kingdoms and peoples, provinces over them, tribes on top.
const LAYER = { empire: 0, kingdom: 1, people: 1, province: 2, tribe: 3 };

const territories = TERRITORIES.map((t) => {
  const regions = t.shapes.map(([e, r]) => regionOf(e, r));
  let clipped = false;
  const polygons = [];
  for (const r of regions) {
    const ring = round(clipToBox(r.polygon));
    if (ring.length !== round(r.polygon).length || ring.some((p, i) => p[0] !== round(r.polygon)[i]?.[0])) clipped = true;
    if (ring.length >= 3 && area(ring) > 1e-4) polygons.push(ring);
  }
  // The research's own flags: where the tint fades, or the source map ends.
  const traced = regions.filter((r) => r.approximate).map((r) => r.approximate);
  const edge = regions.some((r) => r.edgeOfMap);
  const approx = !!(t.approx || traced.length || edge);
  const out = {
    id: t.id,
    name: t.name,
    kind: t.kind,
    from: t.from,
    until: t.until,
    layer: LAYER[t.kind],
    color: t.color,
    about: t.about,
    refs: t.refs,
    ...(t.noRefs ? { noRefs: t.noRefs } : {}),
    sources: t.sources,
    ...(t.persona ? { persona: t.persona } : {}),
    approx,
    ...(approx ? { approxNote: t.approxNote ?? (edge ? "El mapa de origen corta este territorio." : "Límites aproximados.") } : {}),
    ...(t.noShape ? { noShape: t.noShape } : {}),
    ...(t.within ? { within: t.within } : {}),
    // Cut by the wide map's edge: it goes on beyond what the map shows.
    ...(clipped ? { beyondMap: true } : {}),
    traced: regions.map((r) => ({ map: r.map, fitRmsKm: r.fitRmsKm, ...(r.approximate ? { approximate: r.approximate } : {}) })),
    labelAt: t.labelAt ?? (polygons.length ? labelPoint(polygons) : null),
    polygons,
  };
  return out;
});

// Names the maps print without a border (peoples, regions), kept as labels.
const labels = [];
for (const [eraId, years] of Object.entries(LABEL_ERAS)) {
  const era = eras.get(eraId);
  for (const l of era.labels) {
    // Simeón is a territory of its own (without a border).
    if (l.name === "Simeón") continue;
    labels.push({ name: l.name, kind: l.kind, at: l.at, from: years.from, until: years.until, ...(l.note ? { note: l.note } : {}), map: l.map });
  }
}

const out = {
  meta: {
    description:
      "Territories by era for the map (tribes, kingdoms, empires, Roman provinces). Built by scripts/build-territories.mjs from the tracings in plans/research/borders.json and the texts in scripts/territories/content.mjs: edit those, not this file.",
    years: "Signed years (negative = a.E.C.), half-open: shown from `from` up to, not including, `until`.",
    polygons: "[lat, lon] rings, closed implicitly, clipped to the map's wide region.",
    layer: "Draw order on the ground: higher layers are drawn over lower ones (a kingdom inside an empire).",
  },
  territories,
  labels,
};
writeFileSync(new URL("../src/data/territories.json", import.meta.url), JSON.stringify(out, null, 1) + "\n");
console.log(`wrote src/data/territories.json: ${territories.length} territories, ${territories.reduce((a, t) => a + t.polygons.length, 0)} polygons, ${labels.length} labels`);
for (const t of territories) if (t.beyondMap) console.log(`  ${t.id}: clipped to the map`);
