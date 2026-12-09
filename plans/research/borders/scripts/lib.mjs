// Raster and geometry helpers for tracing regions off the JW map images.
// Everything works on Uint8Array masks of size w*h (1 = inside).
import { createRequire } from 'node:module';
const require = createRequire('/Users/benja/git/me/trivia/package.json');
export const sharp = require('sharp');

export async function loadRGB(file) {
  const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, w: info.width, h: info.height };
}

export function hsv(r, g, b) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  let h = 0;
  if (mx > mn) {
    if (mx === r) h = 60 * (((g - b) / (mx - mn)) % 6);
    else if (mx === g) h = 60 * ((b - r) / (mx - mn) + 2);
    else h = 60 * ((r - g) / (mx - mn) + 4);
  }
  if (h < 0) h += 360;
  return [h, mx ? (mx - mn) / mx : 0, mx];
}

// mask of pixels where test(h,s,v,r,g,b) is true
export function classify(img, test) {
  const { data, w, h } = img; const m = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const r = data[i * 3], g = data[i * 3 + 1], b = data[i * 3 + 2];
    const [H, S, V] = hsv(r, g, b);
    if (test(H, S, V, r, g, b)) m[i] = 1;
  }
  return m;
}

// binary dilation / erosion with a square of radius r, via an integral image
function boxCount(m, w, h, r) {
  const W = w + 1; const I = new Int32Array(W * (h + 1));
  for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += m[y * w + x]; I[(y + 1) * W + x + 1] = I[y * W + x + 1] + row; } }
  return (x, y) => { const x0 = Math.max(0, x - r), y0 = Math.max(0, y - r), x1 = Math.min(w, x + r + 1), y1 = Math.min(h, y + r + 1);
    return [I[y1 * W + x1] - I[y0 * W + x1] - I[y1 * W + x0] + I[y0 * W + x0], (x1 - x0) * (y1 - y0)]; };
}
export function dilate(m, w, h, r) { if (r <= 0) return m.slice(); const c = boxCount(m, w, h, r); const o = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) o[y * w + x] = c(x, y)[0] > 0 ? 1 : 0; return o; }
export function erode(m, w, h, r) { if (r <= 0) return m.slice(); const c = boxCount(m, w, h, r); const o = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const [s, n] = c(x, y); o[y * w + x] = s === n ? 1 : 0; } return o; }
export const close = (m, w, h, r) => erode(dilate(m, w, h, r), w, h, r);
export const open = (m, w, h, r) => dilate(erode(m, w, h, r), w, h, r);
export const and = (a, b) => a.map((v, i) => v & b[i]);
export const or = (a, b) => a.map((v, i) => v | b[i]);
export const not = (a) => a.map((v) => 1 - v);

// fill holes: anything not reachable from the image border through 0-pixels becomes 1
export function fillHoles(m, w, h) {
  const seen = new Uint8Array(w * h); const st = [];
  const push = (i) => { if (!seen[i] && !m[i]) { seen[i] = 1; st.push(i); } };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  while (st.length) { const i = st.pop(); const x = i % w, y = (i / w) | 0;
    if (x > 0) push(i - 1); if (x < w - 1) push(i + 1); if (y > 0) push(i - w); if (y < h - 1) push(i + w); }
  const o = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) o[i] = m[i] || !seen[i] ? 1 : 0; return o;
}

// 4-connected component containing seed (x,y), or largest component when seed is null
export function component(m, w, h, seed) {
  const lab = new Int32Array(w * h); let best = 0, bestN = 0, cur = 0;
  for (let s = 0; s < w * h; s++) { if (!m[s] || lab[s]) continue; cur++; let n = 0; const st = [s]; lab[s] = cur;
    while (st.length) { const i = st.pop(); n++; const x = i % w, y = (i / w) | 0;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1])
        if (j >= 0 && m[j] && !lab[j]) { lab[j] = cur; st.push(j); } }
    if (n > bestN) { bestN = n; best = cur; } }
  const want = seed ? lab[seed[1] * w + seed[0]] : best;
  if (!want) throw new Error('seed not inside mask at ' + seed);
  return lab.map((v) => (v === want ? 1 : 0));
}

// flood fill from a seed inside free pixels (free = 1)
export function flood(free, w, h, seed) {
  const o = new Uint8Array(w * h); const s0 = seed[1] * w + seed[0];
  if (!free[s0]) throw new Error('seed on barrier at ' + seed);
  const st = [s0]; o[s0] = 1;
  while (st.length) { const i = st.pop(); const x = i % w, y = (i / w) | 0;
    for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1])
      if (j >= 0 && free[j] && !o[j]) { o[j] = 1; st.push(j); } }
  return o;
}

// polygon mask (pixel coords)
export function rasterPoly(poly, w, h) {
  const m = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) { const yc = y + 0.5; const xs = [];
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j];
      if ((yi > yc) !== (yj > yc)) xs.push(xi + ((yc - yi) * (xj - xi)) / (yj - yi)); }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.max(0, Math.ceil(xs[k] - 0.5)); x < Math.min(w, xs[k + 1] - 0.5); x++) m[y * w + x] = 1; }
  return m;
}

// Outer boundary of a single-component mask as a ring of lattice points (pixel corners), via boundary-following.
export function traceOuter(m, w, h) {
  const at = (x, y) => (x >= 0 && y >= 0 && x < w && y < h ? m[y * w + x] : 0);
  // start: topmost-leftmost pixel; its top-left corner
  let s = -1; for (let i = 0; i < w * h; i++) if (m[i]) { s = i; break; }
  if (s < 0) return [];
  const sx = s % w, sy = (s / w) | 0;
  // walk the lattice keeping the region on the right (clockwise in image coords: y down)
  let x = sx, y = sy, dir = 0; // dir: 0=east,1=south,2=west,3=north
  const ring = [];
  const dx = [1, 0, -1, 0], dy = [0, 1, 0, -1];
  // pixel on right of edge going in dir from corner (x,y): east->(x,y), south->(x-1,y), west->(x-1,y-1), north->(x,y-1)
  const rightPx = (x, y, d) => [[x, y], [x - 1, y], [x - 1, y - 1], [x, y - 1]][d];
  const leftPx = (x, y, d) => [[x, y - 1], [x, y], [x - 1, y], [x - 1, y - 1]][d];
  let guard = 0;
  do {
    ring.push([x, y]);
    x += dx[dir]; y += dy[dir];
    // choose next dir: try turn left, straight, right (region on right)
    for (const t of [3, 0, 1, 2]) { const nd = (dir + t) % 4; const [rx, ry] = rightPx(x, y, nd); const [lx, ly] = leftPx(x, y, nd);
      if (at(rx, ry) && !at(lx, ly)) { dir = nd; break; } }
    if (++guard > 4 * w * h) throw new Error('trace runaway');
  } while (!(x === sx && y === sy && dir === 0));
  return ring;
}

// Douglas-Peucker on an open polyline
export function dp(pts, tol) {
  if (pts.length < 3) return pts.slice();
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const st = [[0, pts.length - 1]];
  while (st.length) { const [a, b] = st.pop(); let md = -1, mi = -1; const [ax, ay] = pts[a], [bx, by] = pts[b];
    const L = Math.hypot(bx - ax, by - ay) || 1e-9;
    for (let i = a + 1; i < b; i++) { const d = Math.abs((bx - ax) * (ay - pts[i][1]) - (ax - pts[i][0]) * (by - ay)) / L; if (d > md) { md = d; mi = i; } }
    if (md > tol) { keep[mi] = 1; st.push([a, mi], [mi, b]); } }
  return pts.filter((_, i) => keep[i]);
}
export function simplifyRing(ring, tol) {
  // split at the point farthest from ring[0] so DP works on two open chains
  let far = 0, fd = -1; ring.forEach((p, i) => { const d = Math.hypot(p[0] - ring[0][0], p[1] - ring[0][1]); if (d > fd) { fd = d; far = i; } });
  const a = dp(ring.slice(0, far + 1), tol), b = dp(ring.slice(far).concat([ring[0]]), tol);
  return a.concat(b.slice(1, -1));
}

// ---- georeferencing ----
function solve(A, b) { const n = A.length; const M = A.map((r, i) => [...r, b[i]]);
  for (let i = 0; i < n; i++) { let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(M[r][i]) > Math.abs(M[p][i])) p = r; [M[i], M[p]] = [M[p], M[i]];
    for (let r = 0; r < n; r++) if (r !== i) { const f = M[r][i] / M[i][i]; for (let c = i; c <= n; c++) M[r][c] -= f * M[i][c]; } }
  return M.map((r, i) => r[n] / r[i]); }
const terms = { affine: (x, y) => [1, x, y], quad: (x, y) => [1, x, y, x * x, x * y, y * y] };
function lsq(rows, ys) { const k = rows[0].length; const A = Array.from({ length: k }, () => new Array(k).fill(0)), b = new Array(k).fill(0);
  rows.forEach((r, n) => { for (let i = 0; i < k; i++) { b[i] += r[i] * ys[n]; for (let j = 0; j < k; j++) A[i][j] += r[i] * r[j]; } }); return solve(A, b); }
// anchors: [{name, px:[x,y], ll:[lat,lon]}] -> {toLL([x,y]) , residuals, loo}
export function fit(anchors, kind = 'affine') {
  // kinds: affine / quad map pixels to (lat, lon) directly; 'merc' maps pixels affinely to (Mercator y, lon),
  // which suits small-scale world maps whose parallels are straight but spaced unevenly.
  const merc = kind === 'merc';
  const T = terms[merc ? 'affine' : kind]; const s = 1000; // normalise pixels for conditioning
  const fwdLat = (a) => (merc ? (Math.log(Math.tan(Math.PI / 4 + (a * Math.PI) / 360)) * 180) / Math.PI : a);
  const invLat = (y) => (merc ? (2 * Math.atan(Math.exp((y * Math.PI) / 180)) - Math.PI / 2) * 180 / Math.PI : y);
  const mk = (as) => { const rows = as.map((a) => T(a.px[0] / s, a.px[1] / s));
    const cl = lsq(rows, as.map((a) => fwdLat(a.ll[0]))), co = lsq(rows, as.map((a) => a.ll[1]));
    return ([x, y]) => { const r = T(x / s, y / s); return [invLat(r.reduce((t, v, i) => t + v * cl[i], 0)), r.reduce((t, v, i) => t + v * co[i], 0)]; }; };
  const f = mk(anchors);
  const res = anchors.map((a) => ({ name: a.name, km: +km(f(a.px), a.ll).toFixed(1) }));
  const loo = anchors.length > T(0, 0).length + 1 ? anchors.map((a, i) => ({ name: a.name, km: +km(mk(anchors.filter((_, j) => j !== i))(a.px), a.ll).toFixed(1) })) : [];
  const rms = (l) => +Math.sqrt(l.reduce((t, r) => t + r.km * r.km, 0) / (l.length || 1)).toFixed(1);
  return { toLL: f, kind, residuals: res, rms: rms(res), looRms: rms(loo), loo };
}
export function km([a1, o1], [a2, o2]) { const R = 6371, r = Math.PI / 180;
  const dA = (a2 - a1) * r, dO = (o2 - o1) * r; const h = Math.sin(dA / 2) ** 2 + Math.cos(a1 * r) * Math.cos(a2 * r) * Math.sin(dO / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h)); }

// preview: draw polygons (pixel coords) over the image
export async function preview(file, polys, out, width = 1400) {
  const meta = await sharp(file).metadata();
  const cols = ['#ff0000', '#0000ff', '#00a000', '#ff00ff', '#ff8800', '#00aaaa', '#884400', '#000000', '#8800ff', '#aaaa00', '#0088ff', '#ff0088'];
  let g = ''; polys.forEach((p, i) => { const c = cols[i % cols.length];
    g += `<polygon points="${p.pts.map((q) => q.join(',')).join(' ')}" fill="${c}" fill-opacity="0.12" stroke="${c}" stroke-width="${meta.width / 500}"/>`;
    if (p.label) g += `<text x="${p.label[0]}" y="${p.label[1]}" font-size="${meta.width / 60}" font-weight="bold" fill="${c}" stroke="white" stroke-width="1">${p.name}</text>`; });
  const comp = await sharp(file).composite([{ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${meta.width}" height="${meta.height}">${g}</svg>`) }]).png().toBuffer();
  await sharp(comp).resize(width).jpeg({ quality: 80 }).toFile(out);
}

// thick polyline as a mask (used to close a tinted band where the tint fades)
export function lineMask(pts, w, h, half = 4) {
  const m = new Uint8Array(w * h);
  for (let k = 0; k + 1 < pts.length; k++) { const [ax, ay] = pts[k], [bx, by] = pts[k + 1];
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - half)), x1 = Math.min(w - 1, Math.ceil(Math.max(ax, bx) + half));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by) - half)), y1 = Math.min(h - 1, Math.ceil(Math.max(ay, by) + half));
    const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L2));
      if (Math.hypot(x - ax - t * dx, y - ay - t * dy) <= half) m[y * w + x] = 1; } }
  return m;
}
