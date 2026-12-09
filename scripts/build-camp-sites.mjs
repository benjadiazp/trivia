// The ground where Israel's camp can stand at each of its stops
// (src/app/estudio/mapa/camp.ts): which cells of the fine terrain
// (public/terrain/fine, ~100 m) are flat and dry enough for tents, around
// each site. Worked out once from the terrain files and kept as data, so the
// camp is laid out the same way whatever terrain tiles the map has loaded.
// Rerun after public/terrain changes: node scripts/build-camp-sites.mjs
import { readFileSync, writeFileSync } from "fs";
import { gunzipSync } from "zlib";

const meta = JSON.parse(readFileSync("public/terrain/terrain.json", "utf8"));
const f = meta.regions.fine;
const S = f.tile + 2;
const tiles = new Map();
const tile = (key) => {
  if (tiles.has(key)) return tiles.get(key);
  const file = f.tiles[key];
  let h = null;
  if (file) {
    const buf = gunzipSync(readFileSync("public" + file));
    const d = new Int16Array(buf.buffer, buf.byteOffset, buf.length / 2);
    h = new Int16Array(d.length);
    for (let i = 0; i < d.length; i++) h[i] = i % S === 0 ? d[i] + (i >= S ? h[i - S] : 0) : d[i] + h[i - 1];
  }
  tiles.set(key, h);
  return h;
};
const dLat = (f.lat[1] - f.lat[0]) / f.height;
const dLon = (f.lon[1] - f.lon[0]) / f.width;
/** Height (m) of the fine pixel at column c, row r (row 0 = north); NaN where there is no tile (open sea). */
const at = (c, r) => {
  const tx = Math.floor(c / f.tile);
  const ty = Math.floor(r / f.tile);
  const t = tile(`${tx}-${ty}`);
  if (!t) return NaN;
  return t[(r - ty * f.tile + 1) * S + (c - tx * f.tile + 1)];
};

// Nominal centres (see ~/trivia-research-cache/research/stories/camp.md).
const SITES = [
  { id: "sucot-egipto", name: "Sucot", at: [30.07, 32.12], source: "TNM, apéndice B3 (Sucot ?); Perspicacia «Sucot» (2)" },
  { id: "mara", name: "Mará", at: [29.34, 32.98], source: "TNM, apéndice B3; Perspicacia «Mará»: ʽEin Hawwara" },
  { id: "elim", name: "Elim", at: [29.27, 33.02], source: "TNM, apéndice B3; Perspicacia «Elim»: Wadi Gharandel" },
  // The plain of er-Raha, in front of Ras Safsafa (Perspicacia «Sinaí»: about 3 × 1 km).
  // "In front of the mountain" (Éxodo 19:2): no further than about 5 km by the
  // valleys, so nothing camps behind the massif; on the lower slopes too (the
  // valleys there are narrow).
  { id: "sinai", name: "Monte Sinaí, llanura de er-Raha", at: [28.571, 33.955], source: "Perspicacia «Sinaí» (llanura de er-Raha frente a Ras Safsafa)", reach: 7, maxSlope: 0.22 },
  { id: "cades", name: "Cadés", at: [30.59, 34.49], source: "TNM, apéndice B3; Perspicacia «Qadés»: ʽAin Qedeis", keepOut: [[30.59, 34.49, 0.4]] },
  { id: "hor", name: "Monte Hor", at: [30.84, 35.07], source: "TNM, apéndice B3 (Jebel Madurah); Números 33:37" },
  // From Bet-Jesimot (Tell el-ʽAzeimeh) to Abel-Sitim (Tell el-Hammam), Números 33:49.
  { id: "llanuras-de-moab", name: "Llanuras de Moab", at: [31.815, 35.63], source: "Números 33:49; TNM, apéndice B3 (Abel-Sitim); Perspicacia «Sitim», «Bet-jesimot»" },
  // East of Jericó (Josué 4:19); Jericó itself kept clear.
  // "On the eastern edge of Jericó" (Josué 4:19): the tents east of the town.
  { id: "guilgal", name: "Guilgal", at: [31.89, 35.47], source: "Josué 4:19; Perspicacia «Guilgal» (Khirbet el-Mafjir?)", keepOut: [[31.871, 35.444, 1.0]], eastOf: 35.456 },
];

const HALF_KM = 11;
// Tents stand on ground no steeper than this (rise over run, on the 100 m grid).
const MAX_SLOPE = 0.14;
const KM = 111.32;
const out = { source: "public/terrain fine (~100 m); scripts/build-camp-sites.mjs", maxSlope: MAX_SLOPE, sites: {} };
for (const s of SITES) {
  const [lat, lon] = s.at;
  const cos = Math.cos((lat * Math.PI) / 180);
  const c0 = Math.floor((lon - HALF_KM / (KM * cos) - f.lon[0]) / dLon);
  const c1 = Math.ceil((lon + HALF_KM / (KM * cos) - f.lon[0]) / dLon);
  const r0 = Math.floor((f.lat[1] - (lat + HALF_KM / KM)) / dLat);
  const r1 = Math.ceil((f.lat[1] - (lat - HALF_KM / KM)) / dLat);
  const w = c1 - c0;
  const h = r1 - r0;
  const ex = dLon * KM * 1000 * cos;
  const ey = dLat * KM * 1000;
  const rift = lon > 35.3 && lat > 29.5;
  const flat = new Uint8Array(w * h);
  let count = 0;
  for (let r = 0; r < h; r++)
    for (let c = 0; c < w; c++) {
      const C = c0 + c;
      const R = r0 + r;
      const z = at(C, R);
      // Dry land: above the sea, and above the Dead Sea down in the rift.
      if (!(z > (rift ? -390 : 1))) continue;
      const gx = (at(C + 1, R) - at(C - 1, R)) / (2 * ex);
      const gy = (at(C, R + 1) - at(C, R - 1)) / (2 * ey);
      const slope = Math.hypot(gx, gy);
      if (!(slope <= (s.maxSlope ?? MAX_SLOPE))) continue;
      const cLat = f.lat[1] - (R + 0.5) * dLat;
      const cLon = f.lon[0] + (C + 0.5) * dLon;
      if ((s.keepOut ?? []).some(([a, b, km]) => Math.hypot((cLat - a) * KM, (cLon - b) * KM * cos) < km)) continue;
      if (s.eastOf && cLon < s.eastOf) continue;
      flat[r * w + c] = 1;
      count++;
    }
  // The tabernacle: the nearest cell to the nominal centre with flat ground
  // all round it (7 × 7 cells, about 700 m).
  const nc = Math.round((lon - f.lon[0]) / dLon) - c0;
  const nr = Math.round((f.lat[1] - lat) / dLat) - r0;
  let best = null;
  for (let rad = 0; rad < 40 && !best; rad++)
    for (let r = nr - rad; r <= nr + rad; r++)
      for (let c = nc - rad; c <= nc + rad; c++) {
        if (Math.max(Math.abs(r - nr), Math.abs(c - nc)) !== rad) continue;
        let ok = 0;
        for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) ok += flat[(r + a) * w + (c + b)] ?? 0;
        if (ok >= 46 && (!best || Math.hypot(r - nr, c - nc) < Math.hypot(best[0] - nr, best[1] - nc))) best = [r, c];
      }
  if (!best) best = [nr, nc];
  // Only the ground the camp can reach on foot from its centre: a flat
  // ledge on a mountain top, cut off by cliffs, is left out.
  const reached = new Uint8Array(w * h);
  // Breadth first, so each cell knows how far it is on foot (in cells), up to the site's reach.
  const steps = new Int32Array(w * h).fill(-1);
  const limit = ((s.reach ?? 11) * 1000) / ey;
  const queue = [best[0] * w + best[1]];
  reached[queue[0]] = 1;
  steps[queue[0]] = 0;
  for (let head = 0; head < queue.length; head++) {
    const i = queue[head];
    if (steps[i] >= limit) continue;
    const r = Math.floor(i / w);
    const c = i % w;
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const rr = r + a;
      const cc = c + b;
      if (rr < 0 || cc < 0 || rr >= h || cc >= w) continue;
      const j = rr * w + cc;
      if (flat[j] && !reached[j]) {
        reached[j] = 1;
        steps[j] = steps[i] + 1;
        queue.push(j);
      }
    }
  }
  count = 0;
  for (let i = 0; i < w * h; i++) {
    flat[i] &= reached[i];
    count += flat[i];
  }
  const bits = new Uint8Array(Math.ceil((w * h) / 8));
  for (let i = 0; i < w * h; i++) if (flat[i]) bits[i >> 3] |= 1 << (i & 7);
  out.sites[s.id] = {
    name: s.name,
    nominal: s.at,
    center: [+(f.lat[1] - (r0 + best[0] + 0.5) * dLat).toFixed(5), +(f.lon[0] + (c0 + best[1] + 0.5) * dLon).toFixed(5)],
    // North-west corner of the grid, cell size in degrees, cells across and down.
    origin: [+(f.lat[1] - r0 * dLat).toFixed(6), +(f.lon[0] + c0 * dLon).toFixed(6)],
    cell: [dLat, dLon],
    w,
    h,
    flat: Buffer.from(bits).toString("base64"),
    source: s.source,
  };
  console.log(`${s.id}: ${w}×${h} cells, ${((count / (w * h)) * 100).toFixed(0)}% flat (${((count * ex * ey) / 1e6).toFixed(0)} km²), centre ${out.sites[s.id].center} (${(Math.hypot(best[0] - nr, best[1] - nc) * 0.1).toFixed(1)} km from nominal)`);
}
writeFileSync("src/data/camp-sites.json", JSON.stringify(out) + "\n");
