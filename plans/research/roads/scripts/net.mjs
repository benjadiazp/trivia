// Road networks traced from the TNM appendix SVGs, georeferenced, and a router over them.
import { readSvg } from './svglib.mjs';
import { pinned, km } from './georef.mjs';
import { MAPS, pt } from './maps.mjs';
import { ctrlOf } from './checkfit.mjs';
import { ROADS } from './defs.mjs';
const cache = {};
export function network(key) {
  if (cache[key]) return cache[key];
  const m = MAPS[key]; const { paths } = readSvg(m.svg);
  const ctrl = ctrlOf(m, paths); const f = pinned(ctrl, m.order, 2, key === 'B13' || key === 'B2' ? 25 : 12);
  const segs = [];
  for (const p of paths) {
    const main = m.main.includes(p.cls), sec = m.sec.includes(p.cls);
    if (!main && !sec) continue;
    if (m.skip && m.skip(p.i)) continue;
    if (m.only && !m.only(p.i)) continue;
    for (const sp of p.pts) {
      let runs = [[]];
      for (const [x, y] of sp) { const inside = !m.clipBox || (x >= m.clipBox[0] && x <= m.clipBox[2] && y >= m.clipBox[1] && y <= m.clipBox[3]);
        if (inside) runs[runs.length - 1].push(f(x, y)); else if (runs[runs.length - 1].length) runs.push([]); }
      for (const r of runs) if (r.length > 1) segs.push({ map: key, path: p.i, main, pts: r });
    }
  }
  // the same road can be drawn twice (once per clip frame): keep one copy
  const sig = s => s.pts.length + ':' + s.pts[0].map(v => v.toFixed(3)) + ':' + s.pts.at(-1).map(v => v.toFixed(3));
  const seen = new Set(); for (let i = segs.length - 1; i >= 0; i--) { const k = sig(segs[i]); if (seen.has(k)) segs.splice(i, 1); else seen.add(k); }
  const covered = (a, b) => { let c = 0; for (const p of a.pts) { if (b.pts.some(q => km(p, q) < 0.5)) c++; } return c / a.pts.length; };
  for (let i = segs.length - 1; i >= 0; i--) for (let j = 0; j < segs.length; j++) { if (i === j || !segs[i] || !segs[j]) continue;
    if (segs[i].pts.length <= segs[j].pts.length && covered(segs[i], segs[j]) > 0.85) { segs.splice(i, 1); break; } }
  // pull the drawn roads through the towns they serve: the map often draws a town's dot a little beside its own road
  const small = key === 'B13' || key === 'B2';
  const dotLL = i => { const p = paths.find(q => q.i === i); const all = p.pts.flat(); const xs = all.map(a => a[0]), ys = all.map(a => a[1]); return f((Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2); };
  const targets = new Map(ctrl.map(c => [c.name, [c.lat, c.lon]]));
  for (const r of ROADS) for (const sg of r.segments) if (sg.map === key) for (const w of sg.via) {
    if (typeof w === 'string') { if (pt(w)) targets.set(w, pt(w)); } else if (Array.isArray(w)) targets.set(w[0], [w[1], w[2]]); else if (w.dot && w.dot[0] === key) targets.set(w.id, dotLL(w.dot[1])); }
  const maxSnap = small ? 10 : 4;
  for (let it = 0; it < 12; it++) for (const [id, ll] of targets) { if (NEAR.has(id)) continue;
    let c = null, d0 = Infinity; for (const sg of segs) for (const p of sg.pts) { const d = km(p, ll); if (d < d0) { d0 = d; c = p.slice(); } }
    if (d0 < 0.005 || d0 > maxSnap) continue;
    const dv = [ll[0] - c[0], ll[1] - c[1]], R = Math.max(2.5 * d0, small ? 8 : 1.5);
    for (const sg of segs) sg.pts = sg.pts.map(p => { const d = km(p, c); if (d >= R) return p; const w = 1 - d / R; return [p[0] + dv[0] * w, p[1] + dv[1] * w]; }); }
  // graph
  const nodes = []; const adj = [];
  const add = ll => { nodes.push(ll); adj.push([]); return nodes.length - 1; };
  const link = (a, b, w, main = true) => { adj[a].push([b, w, main]); adj[b].push([a, w, main]); };
  for (const s of segs) { s.ids = s.pts.map(add); for (let i = 1; i < s.ids.length; i++) link(s.ids[i - 1], s.ids[i], km(s.pts[i - 1], s.pts[i]), s.main); }
  const tol = key === 'B13' || key === 'B2' ? 4 : 1.5;
  for (const s of segs) for (const end of [s.ids[0], s.ids[s.ids.length - 1]]) {
    let best = null, bd = tol;
    for (const t of segs) { if (t === s) continue; for (const id of t.ids) { const d = km(nodes[end], nodes[id]); if (d < bd) { bd = d; best = id; } } }
    if (best !== null) link(end, best, bd);
  }
  // gaps the map draws as joined but the fit pulls apart (listed per map)
  for (const [pa, pb] of m.joins || []) { const A = segs.filter(t => t.path === pa), Bs = segs.filter(t => t.path === pb); let best = null;
    for (const a of A) for (const b of Bs) for (const ea of [a.ids[0], a.ids.at(-1)]) for (const eb of [b.ids[0], b.ids.at(-1)]) { const d = km(nodes[ea], nodes[eb]); if (!best || d < best[2]) best = [ea, eb, d]; }
    if (best) link(best[0], best[1], best[2]); }
  for (const [pa, pb, maxLat = 90] of m.joinsNear || []) { let best = null;
    for (const a of segs.filter(t => t.path === pa)) for (const b of segs.filter(t => t.path === pb)) for (const ia of a.ids) for (const ib of b.ids) { if (nodes[ia][0] > maxLat || nodes[ib][0] > maxLat) continue; const d = km(nodes[ia], nodes[ib]); if (!best || d < best[2]) best = [ia, ib, d]; }
    if (best) link(best[0], best[1], best[2]); }
  // roads that cross between vertices: join the four ends of the two crossing edges through the crossing point
  const E = []; segs.forEach((sg, k) => { for (let i = 1; i < sg.ids.length; i++) E.push([sg.ids[i - 1], sg.ids[i], k]); });
  const bb = E.map(([a, b]) => [Math.min(nodes[a][0], nodes[b][0]), Math.max(nodes[a][0], nodes[b][0]), Math.min(nodes[a][1], nodes[b][1]), Math.max(nodes[a][1], nodes[b][1])]);
  const cross = (p1, p2, p3, p4) => { const d = (p2[0] - p1[0]) * (p4[1] - p3[1]) - (p2[1] - p1[1]) * (p4[0] - p3[0]); if (Math.abs(d) < 1e-12) return null;
    const t = ((p3[0] - p1[0]) * (p4[1] - p3[1]) - (p3[1] - p1[1]) * (p4[0] - p3[0])) / d, u = ((p3[0] - p1[0]) * (p2[1] - p1[1]) - (p3[1] - p1[1]) * (p2[0] - p1[0])) / d;
    return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [p1[0] + t * (p2[0] - p1[0]), p1[1] + t * (p2[1] - p1[1])] : null; };
  const order = E.map((_, i) => i).sort((i, j) => bb[i][0] - bb[j][0]);
  for (let x = 0; x < order.length; x++) { const i = order[x];
    for (let y = x + 1; y < order.length && bb[order[y]][0] <= bb[i][1]; y++) { const j = order[y]; if (E[i][2] === E[j][2]) continue;
      if (bb[j][3] < bb[i][2] || bb[j][2] > bb[i][3]) continue;
      const X = cross(nodes[E[i][0]], nodes[E[i][1]], nodes[E[j][0]], nodes[E[j][1]]); if (!X) continue;
      for (const a of [E[i][0], E[i][1]]) for (const b of [E[j][0], E[j][1]]) link(a, b, km(nodes[a], X) + km(X, nodes[b])); } }
  // roads that cross or run together: join vertices of different segments that (nearly) touch
  const owner = new Int32Array(nodes.length); segs.forEach((s, k) => s.ids.forEach(id => { owner[id] = k; }));
  const cell = 0.01, grid = new Map(); const keyOf = (a, b) => a + ',' + b;
  nodes.forEach((n, i) => { const k = keyOf(Math.floor(n[0] / cell), Math.floor(n[1] / cell)); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(i); });
  const near = key === 'B13' || key === 'B2' ? 0.8 : 0.35;
  nodes.forEach((n, i) => { const cx = Math.floor(n[0] / cell), cy = Math.floor(n[1] / cell);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const j of grid.get(keyOf(cx + dx, cy + dy)) || [])
      if (j > i && owner[j] !== owner[i]) { const d = km(n, nodes[j]); if (d < near) link(i, j, d); } });
  const dot = i => { const p = paths.find(q => q.i === i); const all = p.pts.flat(); const xs = all.map(a => a[0]), ys = all.map(a => a[1]); return f((Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2); };
  return (cache[key] = { key, segs, nodes, adj, dot });
}
function nearest(net, ll) { let best = 0, bd = Infinity; net.nodes.forEach((n, i) => { const d = km(n, ll); if (d < bd) { bd = d; best = i; } }); return [best, bd]; }
function dijkstra(net, a, b, sec = 1.1) {
  const dist = new Float64Array(net.nodes.length).fill(Infinity), prev = new Int32Array(net.nodes.length).fill(-1), done = new Uint8Array(net.nodes.length);
  dist[a] = 0; const heap = [[0, a]];
  while (heap.length) { heap.sort((x, y) => x[0] - y[0]); const [d, u] = heap.shift(); if (done[u]) continue; done[u] = 1; if (u === b) break;
    for (const [v, w0, mn] of net.adj[u]) { const w = mn ? w0 : w0 * sec; if (d + w < dist[v]) { dist[v] = d + w; prev[v] = u; heap.push([dist[v], v]); } } }
  if (!isFinite(dist[b])) return null;
  const out = []; for (let u = b; u !== -1; u = prev[u]) out.push(u); return out.reverse();
}
// waypoints: place ids or [name, lat, lon]
// towns the texts or maps place beside, not on, the road
export const NEAR = new Set(['nazaret', 'nain', 'cana', 'puertas-cilicia', 'listra', 'tiatira', 'filadelfia-asia', 'cades', 'edrei', 'on']);
export function route(key, waypoints, sec = 1.1) {
  const net = network(key); let line = []; const warn = []; const via = [];
  const wp = waypoints.map(w => Array.isArray(w) ? { id: w[0], ll: [w[1], w[2]] } : { id: w, ll: pt(w) });
  for (const w of wp) { if (!w.ll) throw new Error('no coords ' + w.id); const [n, d] = nearest(net, w.ll); w.node = n; w.off = d; if (d > 2) warn.push(`${w.id} queda a ${d.toFixed(1)} km del camino más cercano de ${key}; el trazado no se desvía hasta allí`); via.push(w.id); }
  for (let i = 1; i < wp.length; i++) { const p = dijkstra(net, wp[i - 1].node, wp[i].node, sec);
    if (!p) { warn.push(`${key} no une ${wp[i - 1].id} y ${wp[i].id}: tramo recto`); line.push(wp[i - 1].ll, wp[i].ll); continue; }
    const pts = p.map(u => net.nodes[u]); if (wp[i - 1].off < 0.05) pts[0] = wp[i - 1].ll; if (wp[i].off < 0.05) pts[pts.length - 1] = wp[i].ll; // the network was already pulled through the town
    line.push(...(line.length ? pts.slice(1) : pts)); }
  for (let changed = true; changed;) { changed = false;
    for (let i = 1; i < line.length - 1; i++) if (km(line[i - 1], line[i + 1]) < 0.05 && !wp.some(w => km(w.ll, line[i]) < 0.05)) { line.splice(i, 2); changed = true; break; } }
  return { line, warn, via };
}
export function simplify(pts, tolKm = 0.25, must = new Set()) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const fixed = [0, ...[...must].sort((a, b) => a - b), pts.length - 1].filter((v, i, a) => a.indexOf(v) === i);
  for (const i of fixed) keep[i] = 1;
  const stack = []; for (let i = 1; i < fixed.length; i++) stack.push([fixed[i - 1], fixed[i]]);
  const dist = (p, a, b) => { const k = Math.cos(p[0] * Math.PI / 180) * 111.32, q = 110.57;
    const ax = a[1] * k, ay = a[0] * q, bx = b[1] * k, by = b[0] * q, px = p[1] * k, py = p[0] * q; const dx = bx - ax, dy = by - ay; const L = dx * dx + dy * dy;
    let t = L ? ((px - ax) * dx + (py - ay) * dy) / L : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(px - ax - t * dx, py - ay - t * dy); };
  while (stack.length) { const [a, b] = stack.pop(); let md = 0, mi = -1; for (let i = a + 1; i < b; i++) { const d = dist(pts[i], pts[a], pts[b]); if (d > md) { md = d; mi = i; } }
    if (md > tolKm) { keep[mi] = 1; stack.push([a, mi], [mi, b]); } }
  return pts.filter((_, i) => keep[i]).map(([a, b]) => [+a.toFixed(4), +b.toFixed(4)]);
}
