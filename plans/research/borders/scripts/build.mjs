// Rebuilds borders.json from the saved map images and the per-map settings in maps.mjs.
// Run from anywhere:  node build.mjs [mapId ...]   (no network; all inputs are in ../img and ../dl)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as L from './lib.mjs';
import { partition, traceRegions, previewLabels } from './partition.mjs';
import { readSvg } from '/private/tmp/claude-501/s/778075392028/scratchpad/research/roads/scripts/svglib.mjs';
import { G, C } from './gazetteer.mjs';
import { MAPS } from './maps.mjs';
import { ERAS } from './eras.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const CACHE = path.join(ROOT, 'cache'); fs.mkdirSync(CACHE, { recursive: true });
const PREV = path.join(ROOT, 'preview'); fs.mkdirSync(PREV, { recursive: true });
const only = process.argv.slice(2);

// --- SVG town dots, to snap anchors to the exact marker centre ---
function svgDots(svgFile, k) {
  const { paths } = readSvg(svgFile); const res = [];
  for (const p of paths) { const all = p.pts.flat(); if (all.length < 4) continue;
    const xs = all.map((a) => a[0]), ys = all.map((a) => a[1]);
    const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
    if (w > 0.3 && w < 3 && h > 0.3 && h < 3 && Math.abs(w - h) < 0.3 * w) res.push([((Math.max(...xs) + Math.min(...xs)) / 2) * k, ((Math.max(...ys) + Math.min(...ys)) / 2) * k]); }
  return res;
}

async function georef(map) {
  const meta = await L.sharp(path.join(ROOT, map.image)).metadata();
  let dots = [];
  if (map.svg) { const { vb } = readSvg(path.join(ROOT, map.svg)); dots = svgDots(path.join(ROOT, map.svg), meta.width / vb[2]); }
  const anchors = map.anchors.map(([name, px]) => {
    const ll = G[name] || C[name]; if (!ll) throw new Error(`${map.id}: no gazetteer entry for ${name}`);
    let p = px; if (dots.length && G[name]) { let bd = 1e9, b = null; for (const d of dots) { const dd = Math.hypot(d[0] - px[0], d[1] - px[1]); if (dd < bd) { bd = dd; b = d; } }
      if (bd < (map.snap ?? 18)) p = b; else console.warn(`${map.id}: ${name} not snapped (nearest dot ${bd.toFixed(0)} px)`); }
    return { name, px: p, ll };
  });
  const kinds = map.fit ? [map.fit] : map.fits || ['affine', 'quad'];
  const fits = kinds.filter((k) => anchors.length >= (k === 'quad' ? 8 : 4)).map((k) => L.fit(anchors, k));
  const best = map.fit ? fits[0] : map.fitPick ? fits.find((f) => f.kind === map.fitPick) : fits.reduce((a, b) => (b.looRms < a.looRms ? b : a));
  return { fit: best, all: fits.map((f) => ({ kind: f.kind, rms: f.rms, looRms: f.looRms })), anchors };
}

// --- region extraction methods ---
async function extract(map) {
  const img = path.join(ROOT, map.image);
  if (map.method === 'partition') {
    const P = await partition({ ...map.partition, image: img });
    await previewLabels(P, img, path.join(PREV, `${map.id}_labels.jpg`), 1100);
    return { P, parts: traceAuto(P, map.tol ?? 3, { minPart: map.minPart }).map((r) => ({ ...r, id: P.regions[r.k] })) };
  }
  if (map.method === 'rings') {
    // each region is the inside of a tinted band drawn along its border
    const I = await L.loadRGB(img); const { w, h } = I; const labm = new Int16Array(w * h).fill(-1); const regions = [];
    for (const r of map.rings) {
      let m = L.classify(I, r.test);
      if (r.clip) m = L.and(m, L.rasterPoly(r.clip, w, h));
      for (const x of r.extra || []) { let e = L.classify(I, x.test); if (x.notIn) e = L.and(e, L.not(L.rasterPoly(x.notIn, w, h))); m = L.or(m, e); }
      m = L.open(m, w, h, r.open ?? 2);
      if (r.wall) { const wm = L.rasterPoly(r.wall, w, h); m = L.or(m, wm); }
      for (const ln of r.lines || []) m = L.or(m, L.lineMask(ln, w, h, 4));
      // the band may have small gaps: a large closing finds the inside, the band itself keeps its true shape
      // dilate by 1 px so that thin diagonal lines block a 4-connected flood
      const ring = L.dilate(L.close(m, w, h, 4), w, h, 1);
      const big = L.fillHoles(L.dilate(L.close(m, w, h, r.bridge ?? 45), w, h, 1), w, h);
      if (!big[r.seed[1] * w + r.seed[0]]) { // report where the band leaks, to add a 'lines' patch
        const c = L.dilate(L.close(m, w, h, r.bridge ?? 45), w, h, 1); const prev = new Int32Array(w * h).fill(-2); const s0 = r.seed[1] * w + r.seed[0]; prev[s0] = -1; const q = [s0]; let end = -1;
        for (let qi = 0; qi < q.length; qi++) { const i = q[qi]; const x = i % w, y = (i / w) | 0; if (x === 0 || y === 0 || x === w - 1 || y === h - 1) { end = i; break; }
          for (const j of [i - 1, i + 1, i - w, i + w]) if (j >= 0 && j < w * h && !c[j] && prev[j] === -2) { prev[j] = i; q.push(j); } }
        const pth = []; for (let i = end; i >= 0; i = prev[i]) pth.push([i % w, (i / w) | 0]);
        throw new Error(`${map.id}/${r.id}: band leaks; path from border: ${pth.filter((_, k) => k % 60 === 0).map((p) => p.join(',')).join(' ')}`); }
      const inner = L.flood(L.and(big, L.not(ring)), w, h, r.seed);
      const ringPart = L.and(ring, L.dilate(inner, w, h, 30));
      m = L.close(L.or(inner, ringPart), w, h, 3);
      m = L.fillHoles(m, w, h);
      m = L.component(m, w, h, r.seed);
      if (r.cut) m = L.and(m, L.not(L.rasterPoly(r.cut, w, h)));
      const ri = regions.length; regions.push(r.id);
      for (let i = 0; i < w * h; i++) if (m[i] && labm[i] < 0) labm[i] = ri;
    }
    const P = { labm, w, h, cx: 0, cy: 0, regions };
    await previewLabels(P, img, path.join(PREV, `${map.id}_labels.jpg`), 1100);
    return { P, parts: traceAuto(P, map.tol ?? 3, { minPart: map.minPart }).map((r) => ({ ...r, id: regions[r.k] })) };
  }
  if (map.method === 'barriers') {
    // regions separated by dotted lines on flat colour: dots are joined by a closing, then each region is flood-filled from its seed
    const I = await L.loadRGB(img); const { w, h } = I; const b = map.barriers;
    let bar = L.classify(I, b.dark); for (const e of b.erase || []) bar = L.and(bar, L.not(L.rasterPoly(e, w, h))); bar = L.dilate(bar, w, h, b.join ?? 6);
    for (const ln of b.lines || []) bar = L.or(bar, L.lineMask(ln, w, h, 2));
    const land = L.classify(I, b.land); const free = L.and(L.close(land, w, h, 2), L.not(bar));
    const labm = new Int16Array(w * h).fill(-1); const regions = [];
    for (const [id, seeds] of Object.entries(b.seeds)) { const ri = regions.length; regions.push(id);
      for (let sd of seeds) { // move a seed that lands on a label to the nearest free pixel
        if (!free[sd[1] * w + sd[0]]) { let best = null; for (let r = 1; r < 40 && !best; r++) for (let dy = -r; dy <= r && !best; dy++) for (let dx = -r; dx <= r; dx++) if (free[(sd[1] + dy) * w + sd[0] + dx]) { best = [sd[0] + dx, sd[1] + dy]; break; } sd = best; }
        if (labm[sd[1] * w + sd[0]] >= 0) continue; const f = L.flood(free, w, h, sd); for (let i = 0; i < w * h; i++) if (f[i] && labm[i] < 0) labm[i] = ri; } }
    // give the dotted line and the labels back to the regions on either side
    let front = []; for (let i = 0; i < w * h; i++) if (labm[i] >= 0) front.push(i);
    for (let step = 0; step < (b.gap ?? 14) && front.length; step++) { const nf = [];
      for (const i of front) { const x = i % w, y = (i / w) | 0; for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1])
        if (j >= 0 && labm[j] < 0 && (bar[j] || land[j] || !b.sea(...[I.data[j * 3], I.data[j * 3 + 1], I.data[j * 3 + 2]]))) { labm[j] = labm[i]; nf.push(j); } }
      front = nf; }
    const P = { labm, w, h, cx: 0, cy: 0, regions };
    await previewLabels(P, img, path.join(PREV, `${map.id}_labels.jpg`), 1100);
    return { P, parts: traceAuto(P, map.tol ?? 3, { minPart: map.minPart }).map((r) => ({ ...r, id: regions[r.k] })) };
  }
  if (map.method === 'manual') {
    return { parts: map.polys.map((p) => ({ id: p.id, part: 0, px: p.px, manual: true })) };
  }
  throw new Error('unknown method ' + map.method);
}

// Trace with a tolerance that keeps every ring at 200 points or fewer and free of self-intersections.
// The same tolerance is used for the whole map, so shared borders stay identical.
function selfX(p) { const d = (a, b, c) => (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]);
  for (let i = 0; i < p.length; i++) for (let j = i + 2; j < p.length; j++) { if (i === 0 && j === p.length - 1) continue;
    const p1 = p[i], p2 = p[(i + 1) % p.length], p3 = p[j], p4 = p[(j + 1) % p.length];
    const d1 = d(p3, p4, p1), d2 = d(p3, p4, p2), d3 = d(p1, p2, p3), d4 = d(p1, p2, p4);
    if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return true; } return false; }
function traceAuto(P, tol, opts) {
  let t = tol, best = null;
  for (let k = 0; k < 12; k++) {
    const parts = traceRegions(P, t, opts); const many = parts.some((q) => q.px.length > 200); const bad = parts.some((q) => selfX(q.px));
    if (!many && !bad) { parts.forEach((q) => (q.tol = t)); return parts; }
    if (!many && !best) { best = parts; parts.forEach((q) => (q.tol = t)); }
    t *= many ? 1.25 : 0.85; if (bad && many) t *= 1.1;
  }
  console.warn('  could not reach <=200 points without self-intersection; tol', t.toFixed(2));
  const r = best || traceRegions(P, t, opts); r.forEach((q) => (q.tol = q.tol ?? t)); return r;
}

// point farthest inside the polygon (good spot for a label)
function labelPoint(poly) {
  let [x0, y0, x1, y1] = [1e9, 1e9, -1e9, -1e9]; for (const [x, y] of poly) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  let best = null, bd = -1; const n = 40;
  for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) { const p = [x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * j) / n];
    if (!inside(p, poly)) continue; let d = 1e9;
    for (let a = 0, b = poly.length - 1; a < poly.length; b = a++) d = Math.min(d, segDist(p, poly[b], poly[a]));
    if (d > bd) { bd = d; best = p; } }
  return best;
}
export function inside([x, y], poly) { let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; }
function segDist([px, py], [ax, ay], [bx, by]) { const dx = bx - ax, dy = by - ay; const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - ax - t * dx, py - ay - t * dy); }
const r4 = (v) => Math.round(v * 1e4) / 1e4;

// --- main ---
const out = { meta: {}, maps: {}, eras: [] };
const mapResults = {};
for (const map of MAPS) {
  if (only.length && !only.includes(map.id)) {
    const cached = path.join(CACHE, map.id + '.json'); if (fs.existsSync(cached)) { mapResults[map.id] = JSON.parse(fs.readFileSync(cached, 'utf8')); continue; }
  }
  console.log('map', map.id);
  const g = await georef(map);
  const ex = await extract(map);
  const regions = {};
  for (const part of ex.parts) {
    const key = ex.parts.filter((q) => q.id === part.id).length > 1 ? `${part.id}#${part.part}` : part.id;
    const ll = part.px.map((p) => g.fit.toLL(p)).map(([a, o]) => [r4(a), r4(o)]);
    const kmPerPx = L.km(g.fit.toLL([0, 0]), g.fit.toLL([100, 0])) / 100;
    regions[key] = { id: part.id, part: part.part, area: part.area, simplifyKm: part.tol ? +(part.tol * kmPerPx).toFixed(1) : undefined, edge: !!part.edgeTouch, polygon: ll, labelAt: g.fit.toLL(labelPoint(part.px)).map(r4), px: part.px.length };
  }
  await L.preview(path.join(ROOT, map.image), ex.parts.map((p) => ({ name: p.id, pts: p.px, label: labelPoint(p.px) })), path.join(PREV, `${map.id}_polys.jpg`), 1100);
  const res = { id: map.id, source: map.source, image: map.image, georef: { kind: g.fit.kind, rmsKm: g.fit.rms, looRmsKm: g.fit.looRms, compared: g.all, residualsKm: g.fit.residuals, anchors: g.anchors.length }, anchorsUsed: g.anchors.map((a) => ({ name: a.name, px: a.px, ll: a.ll })), regions };
  fs.writeFileSync(path.join(CACHE, map.id + '.json'), JSON.stringify(res));
  mapResults[map.id] = res;
  console.log(`  fit ${g.fit.kind} rms ${g.fit.rms} km, leave-one-out ${g.fit.looRms} km; regions: ${Object.keys(regions).join(', ')}`);
}

// --- assemble eras ---
const fitOf = (m) => L.fit(m.anchorsUsed, m.georef.kind);
const signedArea = (poly) => { let a = 0; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) a += poly[j][1] * poly[i][0] - poly[i][1] * poly[j][0]; return a / 2; };
const clockwise = (poly) => (signedArea(poly) > 0 ? poly.slice().reverse() : poly); // (lon, lat) area < 0 = clockwise

// Re-cut regions from different maps on one lat/lon grid: earlier regions win, shared borders come out identical.
function compose(list, res = 0.01) {
  let la0 = 90, la1 = -90, lo0 = 180, lo1 = -180;
  for (const r of list) for (const [a, o] of r.polygon) { la0 = Math.min(la0, a); la1 = Math.max(la1, a); lo0 = Math.min(lo0, o); lo1 = Math.max(lo1, o); }
  la0 -= 0.05; lo0 -= 0.05; la1 += 0.05; lo1 += 0.05;
  const w = Math.ceil((lo1 - lo0) / res), h = Math.ceil((la1 - la0) / res);
  const toPx = ([a, o]) => [(o - lo0) / res, (la1 - a) / res]; const toLL = ([x, y]) => [la1 - y * res, lo0 + x * res];
  const labm = new Int16Array(w * h).fill(-1);
  list.forEach((r, k) => { const m = L.rasterPoly(r.polygon.map(toPx), w, h); for (let i = 0; i < w * h; i++) if (m[i] && labm[i] < 0) labm[i] = k; });
  const parts = traceAuto({ labm, w, h, cx: 0, cy: 0 }, 0.7, { minPart: 4 });
  return list.map((r, k) => { const ps = parts.filter((p) => p.k === k).sort((a, b) => b.area - a.area);
    if (!ps.length) return null; return { ...r, polygon: ps[0].px.map(toLL).map(([a, o]) => [r4(a), r4(o)]) }; }).filter(Boolean);
}

for (const era of ERAS) {
  const e = { id: era.id, name: era.name, from: era.from, until: era.until, note: era.note, sources: era.sources, regions: [], labels: [] };
  let regs = [];
  for (const r of era.regions) {
    const m = mapResults[r.map]; if (!m) { console.warn('missing map', r.map); continue; }
    const src = m.regions[r.from || r.id]; if (!src) { console.warn(`era ${era.id}: region ${r.from || r.id} not in map ${r.map}`); continue; }
    regs.push({ id: (r.from || r.id).replace('#', '-'), name: r.name, kind: r.kind, polygon: src.polygon.slice(), labelAt: src.labelAt, color: r.color,
      approximate: r.approximate, edgeOfMap: src.edge || undefined, note: r.note, refs: r.refs, map: r.map, fitRmsKm: m.georef.rmsKm, simplifyKm: src.simplifyKm });
  }
  if (era.compose) regs = compose(regs);
  const seen = {};
  for (const r of regs) { seen[r.id] = (seen[r.id] || 0) + 1; if (seen[r.id] > 1) r.id += '-' + seen[r.id]; r.polygon = clockwise(r.polygon);
    if (!inside([r.labelAt[1], r.labelAt[0]], r.polygon.map(([a, o]) => [o, a]))) { const lp = labelPoint(r.polygon.map(([a, o]) => [o, -a])); r.labelAt = [r4(-lp[1]), r4(lp[0])]; }
    e.regions.push(r); }
  for (const lb of era.labels || []) { const m = mapResults[lb.map]; const [a, o] = fitOf(m).toLL(lb.px); e.labels.push({ name: lb.name, kind: lb.kind, at: [r4(a), r4(o)], note: lb.note, map: lb.map }); }
  out.eras.push(e);
}
out.meta = {
  description: 'Borders of nations, kingdoms, tribes and provinces by era, traced from JW maps (TNM appendix B, Perspicacia, Veamos «la buena tierra»).',
  years: 'Signed years; negative = a.E.C. (JW chronology).',
  polygon: '[lat, lon] rings, closed implicitly, clockwise when drawn with north up. Shared borders between regions of the same map are identical vertex for vertex.',
  generatedBy: 'scripts/build.mjs',
};
out.maps = Object.fromEntries(Object.values(mapResults).map((m) => [m.id, { source: m.source, image: m.image, georef: m.georef }]));
fs.writeFileSync(path.join(ROOT, '..', 'borders.json'), JSON.stringify(out, null, 1));
console.log('wrote borders.json:', out.eras.length, 'eras', out.eras.reduce((t, e) => t + e.regions.length, 0), 'regions');
