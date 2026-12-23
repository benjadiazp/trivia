// Checks src/data/territories.json (the map's territories by era), for
// check-atlas.mjs. Returns a list of problems.
//
// - ids unique, kinds known, years in order and after Adán;
// - every ring has 3 or more points, inside the wide map, finite, not
//   crossing itself, with some area; "closed" means implicitly (the first
//   point is not repeated);
// - a territory with no shape says why (noShape) and has a label or none;
// - sources always; Bible references unless noRefs says why; a persona
//   that exists in people.json;
// - the label inside the territory's shape;
// - no more than 255 territories (one byte per texel in the id textures);
// - territories of the same layer shown in the same years don't overlap
//   (checked on a coarse grid; the tracings share their borders exactly);
// - the towns the publications put in a province lie inside its shape.
import { readFileSync } from "fs";

const KINDS = ["tribe", "kingdom", "empire", "province", "people"];
// Towns a source puts in a province: the tracings are a few km off, so a new
// tracing can leave one outside. Study note on Hechos 13:14; Perspicacia
// «Galacia» and «Derbe».
const TOWNS_OF = { galacia: ["antioquia-pisidia", "iconio", "listra", "derbe"] };
const COLOR = /^#[0-9a-f]{6}$/i;

const insideRing = (ring, lat, lon) => {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [yi, xi] = ring[i];
    const [yj, xj] = ring[j];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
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
// Proper crossings only (shared endpoints of neighbouring edges don't count).
const crosses = (a, b, c, d) => {
  const o = (p, q, r) => Math.sign((q[1] - p[1]) * (r[0] - p[0]) - (q[0] - p[0]) * (r[1] - p[1]));
  return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
};
const selfCrossing = (ring) => {
  const n = ring.length;
  for (let i = 0; i < n; i++)
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      if (crosses(ring[i], ring[(i + 1) % n], ring[j], ring[(j + 1) % n])) return true;
    }
  return false;
};

export function territoryProblems({ people, adan, box }) {
  const data = JSON.parse(readFileSync(new URL("../src/data/territories.json", import.meta.url), "utf8"));
  const problems = [];
  const ids = new Set();
  const inBox = ([lat, lon]) => lat >= box.lat[0] && lat <= box.lat[1] && lon >= box.lon[0] && lon <= box.lon[1];
  if (data.territories.length > 255) problems.push(`territories: ${data.territories.length} (at most 255 fit the id textures)`);
  for (const t of data.territories) {
    const where = `territory ${t.id}`;
    if (ids.has(t.id)) problems.push(`${where}: repeated id`);
    ids.add(t.id);
    if (!t.name) problems.push(`${where}: no name`);
    if (!KINDS.includes(t.kind)) problems.push(`${where}: unknown kind ${t.kind}`);
    if (!(Number.isInteger(t.from) && Number.isInteger(t.until) && t.from < t.until)) problems.push(`${where}: years ${t.from}..${t.until} out of order`);
    if (t.from < adan) problems.push(`${where}: starts before Adán`);
    if (!COLOR.test(t.color ?? "")) problems.push(`${where}: colour ${t.color}`);
    if (!t.about) problems.push(`${where}: no text for its card`);
    if (!t.sources?.length) problems.push(`${where}: no sources`);
    if (!t.refs?.length && !t.noRefs) problems.push(`${where}: no Bible reference (or noRefs saying why)`);
    if (t.persona && !people.has(t.persona)) problems.push(`${where}: unknown persona ${t.persona}`);
    if (t.approx && !t.approxNote) problems.push(`${where}: approximate without a note`);
    if (t.within && !data.territories.some((o) => o.id === t.within)) problems.push(`${where}: within unknown ${t.within}`);
    if (!t.polygons.length && !t.noShape) problems.push(`${where}: no shape and no noShape saying why`);
    for (const [k, ring] of t.polygons.entries()) {
      const w = `${where} ring ${k}`;
      if (ring.length < 3) problems.push(`${w}: ${ring.length} points`);
      if (!ring.every((p) => p.length === 2 && p.every(Number.isFinite))) problems.push(`${w}: a point is not [lat, lon]`);
      else if (!ring.every(inBox)) problems.push(`${w}: outside the map`);
      const [f, l] = [ring[0], ring[ring.length - 1]];
      if (f[0] === l[0] && f[1] === l[1]) problems.push(`${w}: first point repeated (rings close implicitly)`);
      if (area(ring) < 1e-4) problems.push(`${w}: no area`);
      if (selfCrossing(ring)) problems.push(`${w}: crosses itself`);
    }
    if (t.labelAt) {
      if (!inBox(t.labelAt)) problems.push(`${where}: label off the map`);
      else if (t.polygons.length && !t.polygons.some((r) => insideRing(r, t.labelAt[0], t.labelAt[1]))) problems.push(`${where}: label outside its shape`);
    } else if (t.polygons.length) problems.push(`${where}: no label point`);
  }
  const places = JSON.parse(readFileSync(new URL("../src/data/places.json", import.meta.url), "utf8"));
  for (const [id, towns] of Object.entries(TOWNS_OF))
    for (const town of towns) {
      const p = places.find((x) => x.id === town);
      const inside = data.territories.filter((t) => t.kind !== "empire" && t.from < 70 && t.until > 33 && t.polygons.some((r) => insideRing(r, p.lat, p.lon)));
      if (inside.length !== 1 || inside[0].id !== id) problems.push(`territory ${id}: ${town} should be inside it, and is inside ${inside.map((t) => t.id).join(", ") || "none"}`);
    }
  // Same layer, same years: no overlap (sampled every 0.1°).
  const shaped = data.territories.filter((t) => t.polygons.length);
  for (let i = 0; i < shaped.length; i++)
    for (let j = i + 1; j < shaped.length; j++) {
      const a = shaped[i];
      const b = shaped[j];
      if (a.layer !== b.layer || a.from >= b.until || b.from >= a.until) continue;
      let hits = 0;
      const rings = a.polygons;
      const lats = rings.flat().map((p) => p[0]);
      const lons = rings.flat().map((p) => p[1]);
      for (let lat = Math.min(...lats); lat <= Math.max(...lats); lat += 0.1)
        for (let lon = Math.min(...lons); lon <= Math.max(...lons); lon += 0.1)
          if (a.polygons.some((r) => insideRing(r, lat, lon)) && b.polygons.some((r) => insideRing(r, lat, lon))) hits++;
      // A few samples on a shared border are rounding; more is an overlap.
      if (hits > 3) problems.push(`territories ${a.id} and ${b.id}: overlap (${hits} samples of 0.1°)`);
    }
  for (const l of data.labels) {
    if (!(l.from < l.until)) problems.push(`label ${l.name}: years out of order`);
    if (!inBox(l.at)) problems.push(`label ${l.name}: off the map`);
  }
  return problems;
}
