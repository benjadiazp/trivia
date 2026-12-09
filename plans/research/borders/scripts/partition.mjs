// Turn a coloured JW map into a partition of labelled regions with shared borders.
//
// cfg = {
//   image, crop?: [x,y,w,h],             // pixel window to work in (full-image pixel coords are kept)
//   classes: [{ id, seeds: [[x,y]...], region: true|false, samples?: [[x,y]...] }],
//        region:false classes (sea, untinted land) compete in the colour vote but are not output
//   wL: weight of lightness in the colour distance (hillshading changes L, not hue),
//   maxDist: pixels farther than this from every class colour are "unknown",
//   mode: [r, passes] majority filter that removes labels, roads and rivers,
//   gap: unknown pixels within this many px of a region are absorbed by the nearest region,
//   tol: simplification tolerance in px,
//   force: [{ id, poly:[[x,y]...] }] polygons painted onto the label map after the vote
//          (used where the map draws a border as a line and the tints are the same colour),
//   minPart: smallest kept component in px
// }
import * as L from './lib.mjs';

function lab(r, g, b) {
  const f = (c) => { c /= 255; return c > 0.04045 ? ((c + 0.055) / 1.055) ** 2.4 : c / 12.92; };
  const R = f(r), G = f(g), B = f(b);
  let x = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047, y = R * 0.2126 + G * 0.7152 + B * 0.0722, z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883;
  const g3 = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  x = g3(x); y = g3(y); z = g3(z);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

export async function partition(cfg) {
  const full = await L.loadRGB(cfg.image);
  const [cx, cy, w, h] = cfg.crop || [0, 0, full.w, full.h];
  const px = (x, y) => { const i = ((y + cy) * full.w + (x + cx)) * 3; return [full.data[i], full.data[i + 1], full.data[i + 2]]; };
  // class colours: median Lab around each seed/sample
  const K = cfg.classes.length;
  const cols = cfg.classes.map((c) => {
    const pts = (c.samples || []).concat(c.seeds ? (Array.isArray(c.seeds) ? c.seeds : Object.values(c.seeds).flat()) : []);
    return pts.map(([sx, sy]) => { const v = [];
      for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) v.push(lab(...px(sx - cx + dx, sy - cy + dy)));
      const med = (k) => v.map((q) => q[k]).sort((a, b) => a - b)[v.length >> 1];
      return [med(0), med(1), med(2)]; });
  });
  const wL = cfg.wL ?? 0.25, maxD = cfg.maxDist ?? 25;
  const cls = new Int16Array(w * h).fill(-1);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [Lv, a, b] = lab(...px(x, y)); let best = -1, bd = maxD;
    for (let k = 0; k < K; k++) for (const c of cols[k]) { const d = Math.hypot(wL * (Lv - c[0]), a - c[1], b - c[2]); if (d < bd) { bd = d; best = k; } }
    cls[y * w + x] = best;
  }
  // majority filter
  const [mr, passes] = cfg.mode || [4, 2];
  let cur = cls;
  for (let p = 0; p < passes; p++) {
    const counts = []; for (let k = 0; k < K; k++) { const m = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) m[i] = cur[i] === k ? 1 : 0; counts.push(boxSum(m, w, h, mr)); }
    const nxt = new Int16Array(w * h).fill(-1);
    for (let i = 0; i < w * h; i++) { let best = -1, bn = 0; for (let k = 0; k < K; k++) if (counts[k][i] > bn) { bn = counts[k][i]; best = k; } nxt[i] = best; }
    cur = nxt;
  }
  // forced polygons (full-image px)
  for (const f of cfg.force || []) { const k = cfg.classes.findIndex((c) => c.id === f.id);
    const over = f.over ? f.over.map((o) => (o === null ? -1 : cfg.classes.findIndex((c) => c.id === o))) : null;
    const m = L.rasterPoly(f.poly.map(([x, y]) => [x - cx, y - cy]), w, h); for (let i = 0; i < w * h; i++) if (m[i] && (!over || over.includes(cur[i]))) cur[i] = k; }
  // region label map: a region = the components of its colour class that contain its seeds.
  // A class may hold several regions of the same tint (seeds: { regionId: [[x,y],...] }).
  const regions = []; const labm = new Int16Array(w * h).fill(-1);
  cfg.classes.forEach((c, k) => { if (!c.seeds || Array.isArray(c.seeds)) return;
    const m = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) m[i] = cur[i] === k ? 1 : 0;
    for (const [rid, pts] of Object.entries(c.seeds)) { const ri = regions.length; regions.push(rid);
      for (const [sx, sy] of pts) { const s = (sy - cy) * w + (sx - cx); if (!m[s]) { console.warn('seed not in class', rid, sx, sy); continue; }
        if (labm[s] >= 0) continue;
        const comp = L.flood(m, w, h, [sx - cx, sy - cy]); const filled = fillSmallHoles(comp, w, h, cfg.minHole ?? 4000);
        for (let i = 0; i < w * h; i++) if (filled[i] && labm[i] < 0) labm[i] = ri; } } });
  // absorb unknown / non-region pixels that sit between regions (labels, borders lines)
  const gap = cfg.gap ?? 6; grow(labm, w, h, gap, (i) => cur[i] < 0 || cfg.classes[cur[i]].absorb);
  return { labm, w, h, cx, cy, classes: cfg.classes, regions, cur };
}

function boxSum(m, w, h, r) { const W = w + 1; const I = new Int32Array(W * (h + 1));
  for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += m[y * w + x]; I[(y + 1) * W + x + 1] = I[y * W + x + 1] + row; } }
  const o = new Uint16Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const x0 = Math.max(0, x - r), y0 = Math.max(0, y - r), x1 = Math.min(w, x + r + 1), y1 = Math.min(h, y + r + 1);
    o[y * w + x] = I[y1 * W + x1] - I[y0 * W + x1] - I[y1 * W + x0] + I[y0 * W + x0]; }
  return o; }

function fillSmallHoles(m, w, h, maxArea) {
  const inv = m.map((v) => 1 - v); const lab = new Int32Array(w * h); const out = m.slice(); let id = 0;
  for (let s = 0; s < w * h; s++) { if (!inv[s] || lab[s]) continue; id++; const st = [s]; lab[s] = id; const comp = []; let border = false;
    while (st.length) { const i = st.pop(); comp.push(i); const x = i % w, y = (i / w) | 0; if (x === 0 || y === 0 || x === w - 1 || y === h - 1) border = true;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) if (j >= 0 && inv[j] && !lab[j]) { lab[j] = id; st.push(j); } }
    if (!border && comp.length <= maxArea) for (const i of comp) out[i] = 1; }
  return out; }

// multi-source BFS: unlabelled pixels accepted by ok(i) take the label of the nearest region, up to r steps
function grow(labm, w, h, r, ok) {
  let front = []; for (let i = 0; i < w * h; i++) if (labm[i] >= 0) front.push(i);
  for (let step = 0; step < r && front.length; step++) { const nf = [];
    for (const i of front) { const x = i % w, y = (i / w) | 0;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1])
        if (j >= 0 && labm[j] < 0 && ok(j)) { labm[j] = labm[i]; nf.push(j); } }
    front = nf; }
}

// Trace every region of a label map; borders shared by two regions are simplified once, identically.
export function traceRegions(P, tol, opts = {}) {
  const { labm, w, h, cx, cy } = P; const out = [];
  const L0 = (x, y) => (x >= 0 && y >= 0 && x < w && y < h ? labm[y * w + x] : -2);
  const arcCache = new Map();
  const ids = [...new Set(labm)].filter((k) => k >= 0);
  for (const k of ids) {
    let m = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) m[i] = labm[i] === k ? 1 : 0;
    // split into components, biggest first
    let parts = 0;
    while (true) {
      let any = false; for (let i = 0; i < w * h; i++) if (m[i]) { any = true; break; } if (!any) break;
      const comp = L.component(m, w, h, null); let n = 0; for (let i = 0; i < w * h; i++) if (comp[i]) { n++; m[i] = 0; }
      if (n < (opts.minPart ?? 3000)) continue;
      const filled = L.fillHoles(comp, w, h);
      const ring = L.traceOuter(filled, w, h);
      // left neighbour label of each edge ring[i] -> ring[i+1]
      const left = ring.map((p, i) => { const q = ring[(i + 1) % ring.length]; const d = q[0] > p[0] ? 0 : q[1] > p[1] ? 1 : q[0] < p[0] ? 2 : 3;
        const [lx, ly] = [[p[0], p[1] - 1], [p[0], p[1]], [p[0] - 1, p[1]], [p[0] - 1, p[1] - 1]][d]; const v = L0(lx, ly); return v === k ? -3 : v; });
      const breaks = []; for (let i = 0; i < ring.length; i++) if (left[i] !== left[(i - 1 + ring.length) % ring.length]) breaks.push(i);
      let simp;
      if (!breaks.length) simp = L.simplifyRing(ring, tol);
      else { simp = [];
        for (let b = 0; b < breaks.length; b++) { const s = breaks[b], e = breaks[(b + 1) % breaks.length];
          const arc = []; for (let i = s; ; i = (i + 1) % ring.length) { arc.push(ring[i]); if (i === e) break; }
          const kA = arc[0].join(','), kB = arc[arc.length - 1].join(','); const fwd = kA < kB || (kA === kB);
          const key = (fwd ? kA + '|' + kB : kB + '|' + kA) + '|' + arc.length;
          let s2 = arcCache.get(key); if (!s2) { const a = fwd ? arc : arc.slice().reverse(); s2 = L.dp(a, tol); arcCache.set(key, s2); }
          const use = fwd ? s2 : s2.slice().reverse(); simp.push(...use.slice(0, -1)); } }
      out.push({ k, part: parts++, area: n, px: simp.map(([x, y]) => [x + cx, y + cy]), edgeTouch: ring.some(([x, y]) => x === 0 || y === 0 || x === w || y === h) });
    }
  }
  return out;
}

export async function previewLabels(P, file, out, width = 1200) {
  const { labm, w, h } = P; const pal = [[230, 25, 75], [60, 180, 75], [255, 225, 25], [0, 130, 200], [245, 130, 48], [145, 30, 180], [70, 240, 240], [240, 50, 230], [210, 245, 60], [250, 190, 212], [0, 128, 128], [220, 190, 255], [170, 110, 40], [128, 0, 0], [170, 255, 195], [128, 128, 0], [0, 0, 128], [128, 128, 128]];
  const buf = Buffer.alloc(w * h * 4);
  for (let i = 0; i < w * h; i++) { const k = labm[i]; if (k < 0) continue; const c = pal[k % pal.length]; buf[i * 4] = c[0]; buf[i * 4 + 1] = c[1]; buf[i * 4 + 2] = c[2]; buf[i * 4 + 3] = 110; }
  const ov = await L.sharp(buf, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer();
  const base = await L.sharp(file).extract({ left: P.cx, top: P.cy, width: w, height: h }).toBuffer();
  const comp = await L.sharp(base).composite([{ input: ov }]).png().toBuffer();
  await L.sharp(comp).resize(width).jpeg({ quality: 80 }).toFile(out);
}
