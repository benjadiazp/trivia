// Builds roads.json: named roads routed over the traced TNM networks, plus every traced segment by map.
import fs from 'node:fs';
import { network, route, simplify, NEAR } from './net.mjs';
import { MAPS, PLACES, ANCHOR, pt } from './maps.mjs';
import { readSvg } from './svglib.mjs';
import { ctrlOf } from './checkfit.mjs';
import { km } from './georef.mjs';
import { ROADS } from './defs.mjs';

const OUT = new URL('../../roads.json', import.meta.url).pathname;
// at most ~10 km between points, so a renderer can drape the line on the terrain
const densify = (l, step = 10) => { const o = [l[0]]; for (let i = 1; i < l.length; i++) { const n = Math.ceil(km(l[i - 1], l[i]) / step);
  for (let k = 1; k <= n; k++) o.push([+(l[i - 1][0] + (l[i][0] - l[i - 1][0]) * k / n).toFixed(4), +(l[i - 1][1] + (l[i][1] - l[i - 1][1]) * k / n).toFixed(4)]); } return o; };
const PLACEFROM = Object.fromEntries(JSON.parse(fs.readFileSync('/Users/benja/git/me/trivia/src/data/places.json')).map(p => [p.id, p.from]));
const offTown = [];
const len = l => { let s = 0; for (let i = 1; i < l.length; i++) s += km(l[i - 1], l[i]); return s; };
const placeIds = new Set(Object.keys(PLACES));
const report = [];
const roads = [];
for (const r of ROADS) {
  let line = []; const via = []; const geometry = []; const warns = [];
  for (const sg of r.segments) {
    const wps = sg.via.map(w => (w && w.dot) ? [w.id, ...network(w.dot[0]).dot(w.dot[1])] : w);
    const res = sg.straight ? { line: wps.map(w => Array.isArray(w) ? w.slice(1) : pt(w)), warn: [] } : route(sg.map, wps, sg.sec ?? 1.1);
    warns.push(...res.warn);
    const pts = line.length ? res.line.slice(1) : res.line;
    line.push(...pts);
    for (const w of sg.via) { const id = typeof w === 'string' ? w : (w.id || w[0]); if (via.at(-1) !== id) via.push(id); }
    if (sg.straight) { geometry.push(`Interpolado: línea recta entre ${sg.via.map(w => typeof w === 'string' ? w : (w.id || w[0])).join(' → ')} (ningún mapa JW dibuja este camino)`); continue; }
    geometry.push(`${MAPS[sg.map].ref}: trazado sobre los caminos del mapa, de ${sg.via.map(w => typeof w === 'string' ? w : (w.id || w[0])).join(' → ')}`);
  }
  const keep = new Set(); for (const v of via) { const ll = PLACES[v] || ANCHOR[v]; if (!ll) continue; let bi = 0, bd = Infinity; line.forEach((p, i) => { const d = km(p, ll); if (d < bd) { bd = d; bi = i; } }); if (bd < 0.05) keep.add(bi); }
  const pts = densify(simplify(line, sg0(r) === 'B13' || sg0(r) === 'B2' ? 0.8 : 0.2, keep));
  for (const v of via) if (placeIds.has(v) && !NEAR.has(v)) { const d = Math.min(...pts.map(p => km(p, PLACES[v]))); if (d > 0.05) offTown.push(`${r.id}: ${v} ${d.toFixed(1)} km`); }
  // a road can't be painted before the towns it joins exist in places.json
  let from = r.from; if (r.fromApprox) for (const v of via) if (PLACEFROM[v] != null && PLACEFROM[v] > from) from = PLACEFROM[v];
  // keep the places the road goes through exactly
  const out = { id: r.id, name: r.name, ...(r.partOf ? { partOf: r.partOf } : {}), from, ...(r.fromApprox ? { fromApprox: true } : {}), until: r.until,
    kind: r.kind, ...(r.pavedFrom ? { pavedFrom: r.pavedFrom, pavedFromApprox: !!r.pavedFromApprox } : {}),
    via: via.map(v => placeIds.has(v) ? v : `~${v}`), lengthKm: Math.round(len(line)), points: pts,
    geometry: geometry.join('; '), sources: r.sources, certainty: r.certainty, notes: [r.notes, ...warns.map(w => 'Aviso del trazado: ' + w)].filter(Boolean).join(' ') };
  roads.push(out); report.push(`${r.id}: ${out.lengthKm} km, ${pts.length} pts ${warns.length ? 'WARN ' + warns.join('; ') : ''}`);
}
function sg0(r) { return r.segments[0].map || 'straight'; }

// Every road the maps draw, by map and era (unnamed), so the whole network can be painted.
const ERA = {
  B2: { from: -2100, until: null, note: 'Red de caminos de B2 (época de los patriarcas). Mesopotamia, Siria y Egipto solo aparecen en este mapa, así que no se les pone fin.' },
  B2i: { from: -2100, until: -1468, note: 'Recuadro de Canaán de B2 (patriarcas). Desde la conquista se usa la red de B6.' },
  B3: { from: -1513, until: null, note: 'Red de caminos de B3 (éxodo). El Sinaí y el Négueb no aparecen con caminos en mapas posteriores, así que no se les pone fin.' },
  B6: { from: -1467, until: -64, note: 'Red de caminos de B6 (jueces; sirve para toda la época israelita, porque B7 no dibuja caminos). Desde 63 a.E.C. se usa la red de B10.' },
  B10: { from: -63, until: null, note: 'Red de caminos de B10 (época de Jesús, Israel bajo Roma desde 63 a.E.C.).' },
  B13: { from: -100, fromApprox: true, until: null, note: 'Red de caminos de B13 (siglo primero). Las calzadas romanas se construyeron en distintos momentos; la fecha es aproximada.' },
};
// Each network is kept only inside its own control area, and gives way to a larger-scale map that covers the same place in the same years.
const SCALE = ['B10', 'B6', 'B2i', 'B3', 'B13', 'B2'];
const BUF = { B10: 15, B6: 15, B2i: 5, B3: 40, B13: 60, B2: 60 };
const hull = {}; for (const key of SCALE) { const m = MAPS[key]; const c = ctrlOf(m, readSvg(m.svg).paths).map(c => [c.lat, c.lon]); hull[key] = convex(c); }
function convex(P) { P = P.slice().sort((a, b) => a[1] - b[1] || a[0] - b[0]); const cr = (o, a, b) => (a[1] - o[1]) * (b[0] - o[0]) - (a[0] - o[0]) * (b[1] - o[1]);
  const lo = [], up = []; for (const p of P) { while (lo.length > 1 && cr(lo.at(-2), lo.at(-1), p) <= 0) lo.pop(); lo.push(p); }
  for (const p of P.slice().reverse()) { while (up.length > 1 && cr(up.at(-2), up.at(-1), p) <= 0) up.pop(); up.push(p); } return lo.slice(0, -1).concat(up.slice(0, -1)); }
function inHull(key, p) { const H = hull[key]; let inside = false;
  for (let i = 0, j = H.length - 1; i < H.length; j = i++) { const [yi, xi] = H[i], [yj, xj] = H[j]; if ((yi > p[0]) !== (yj > p[0]) && p[1] < (xj - xi) * (p[0] - yi) / (yj - yi) + xi) inside = !inside; }
  if (inside) return true; let d = Infinity; for (let i = 0; i < H.length; i++) { const a = H[i], b = H[(i + 1) % H.length];
    for (let t = 0; t <= 1; t += 0.05) d = Math.min(d, km(p, [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])); } return d <= BUF[key]; }
for (const key of Object.keys(ERA)) {
  const net = network(key); const e = ERA[key]; let n = 0;
  for (const s of net.segs) {
    // label every point with its painting window
    const DROP = 'drop';
    const win = s.pts.map(p => { if (!inHull(key, p)) return DROP; let until = e.until;
      for (const k of SCALE.slice(0, SCALE.indexOf(key))) { if (!inHull(k, p)) continue; const f = ERA[k].from; if (f <= e.from) return DROP; until = until == null ? f - 1 : Math.min(until, f - 1); }
      return until; });
    let i = 0;
    while (i < s.pts.length) { if (win[i] === DROP) { i++; continue; } let j = i; while (j + 1 < s.pts.length && win[j + 1] === win[i]) j++;
      const run = s.pts.slice(Math.max(0, i - (i > 0 && win[i - 1] !== DROP ? 1 : 0)), j + 1);
      if (run.length > 1 && (win[i] == null || win[i] >= e.from)) { const pts = densify(simplify(run, key === 'B13' || key === 'B2' ? 0.8 : 0.2));
        roads.push({ id: `red-${key.toLowerCase()}-${s.path}-${n++}`, name: null, network: key,
          from: e.from, ...(e.fromApprox || e.from === -2100 ? { fromApprox: true } : {}), until: win[i] ?? null,
          kind: key === 'B13' || key === 'B10' ? (s.main ? 'roman-main' : 'roman') : (s.main ? 'highway' : 'track'),
          lengthKm: Math.round(len(run)), points: pts, geometry: `${MAPS[key].ref}: trazo vectorial ${s.path}${s.main ? ' (línea gruesa: camino principal)' : ''}`,
          sources: [MAPS[key].ref], certainty: 'medium', notes: e.note + (win[i] !== e.until ? ' Termina antes porque un mapa de escala mayor cubre esta zona desde ese año.' : '') }); }
      i = j + 1; }
  }
}
// Small-scale maps put some coast roads a little offshore: move such points to the nearest land (within 10 km).
import { elev } from './sea.mjs';
const rift = (la, lo) => la > 29.4 && la < 33.4 && lo > 35.1 && lo < 35.75;
let moved = 0;
for (const r of roads) { let m = 0; r.points = r.points.map(([la, lo]) => { const e = elev(la, lo); if (!e || e.h >= -3 || rift(la, lo)) return [la, lo];
  for (let d = 0.5; d <= 10; d += 0.5) for (let a = 0; a < 16; a++) { const t = a * Math.PI / 8; const q = [la + d / 111 * Math.cos(t), lo + d / (111 * Math.cos(la * Math.PI / 180)) * Math.sin(t)];
    const f = elev(q[0], q[1]); if (f && f.h >= 1) { m++; return q.map(v => +v.toFixed(4)); } }
  return [la, lo]; });
  if (m) { moved += m; r.notes += ` ${m} punto(s) del trazado estaban en el mar (mapa de escala pequeña) y se movieron a la costa más cercana.`; } }
console.log('points moved ashore:', moved);
const streets = JSON.parse(fs.readFileSync(new URL('./streets.json', import.meta.url)));
fs.writeFileSync(OUT, JSON.stringify({ meta: META(), roads, streets }, null, 1));
console.log(report.join('\n'));
console.log('towns not on their road:', offTown.length ? offTown.join('; ') : 'none');
console.log('named', ROADS.length, 'total', roads.length, 'bytes', fs.statSync(OUT).size);

function META() {
  return {
    topic: 'Caminos antiguos por época, según los mapas y textos de las publicaciones de los testigos de Jehová',
    years: 'Enteros con signo, como events.json (negativo = a.E.C.). «from»/«until» indican cuándo se pinta el camino tal como lo dibuja el mapa citado; until null = sigue en uso al final del período que cubren los mapas. fromApprox: fecha aproximada. -2100 significa «ya existía en tiempos de los patriarcas» (B2), no una fecha de construcción. En los caminos con nombre y fecha aproximada, «from» se sube al «from» más tardío de los lugares de places.json por los que pasa, para que el camino no aparezca antes que sus pueblos; las redes sin nombre conservan -2100.',
    coords: 'points = [lat, lon]. Trazados sobre los caminos vectoriales de los SVG del apéndice B de la TNM (iguales en 2019 y en la edición de estudio 2026), georreferenciados con pueblos conocidos (ajuste polinómico + corrección local para que cada pueblo caiga en su coordenada). Error típico: 0,5–2 km en B6/B10, 1–5 km en B2/B13, hasta 10–20 km en el oeste de B3.',
    kinds: { 'paved-roman': 'calzada romana pavimentada (el texto lo dice)', roman: 'camino de época romana dibujado en B10/B13', 'roman-main': 'camino principal (línea gruesa) en B10/B13', highway: 'camino principal o gran ruta comercial', track: 'camino secundario o ruta de caravanas' },
    via: 'ids de places.json; con «~» los que no están en places.json (pueblos con coordenada estándar o puntos de paso).',
    networks: 'Las entradas sin nombre (network: B2, B2i, B3, B6, B10, B13) son los caminos que dibuja cada mapa, recortados a la zona de sus puntos de control; donde un mapa de escala mayor cubre el mismo lugar, el de escala menor termina el año antes de que empiece el otro (o se quita si se solapan del todo). Los caminos con nombre repiten parte de esa geometría.',
  };
}
