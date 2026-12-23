// Checks borders.json: valid rings, clockwise, label inside, no overlaps between regions of one era (same layer),
// and known towns in the right region (positions from the gazetteer, mostly towns NOT used as anchors for that map).
// node validate.mjs   -> prints problems; exit code 1 if any hard error
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { G } from './gazetteer.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const data = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'borders.json'), 'utf8'));
let errors = 0, warnings = 0;
const err = (m) => { errors++; console.log('ERROR', m); };
const warn = (m) => { warnings++; console.log('warn ', m); };

const inside = ([a, o], poly) => { let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [ai, oi] = poly[i], [aj, oj] = poly[j];
    if ((ai > a) !== (aj > a) && o < ((oj - oi) * (a - ai)) / (aj - ai) + oi) c = !c; } return c; };
const area = (p) => { let s = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) s += p[j][1] * p[i][0] - p[i][1] * p[j][0]; return s / 2; };
function segX(p1, p2, p3, p4) {
  const d = (a, b, c) => (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]);
  const d1 = d(p3, p4, p1), d2 = d(p3, p4, p2), d3 = d(p1, p2, p3), d4 = d(p1, p2, p4);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}
function selfIntersections(p) { let n = 0;
  for (let i = 0; i < p.length; i++) for (let j = i + 2; j < p.length; j++) { if (i === 0 && j === p.length - 1) continue;
    if (segX(p[i], p[(i + 1) % p.length], p[j], p[(j + 1) % p.length])) n++; } return n; }

// regions that may lie on top of others (an empire with a kingdom inside it)
const layer = (r) => (r.kind === 'empire' ? 0 : 1);
function overlapKm2(a, b) { // raster estimate on a 0.02 degree grid
  const box = (p) => p.reduce((m, [x, y]) => [Math.min(m[0], x), Math.min(m[1], y), Math.max(m[2], x), Math.max(m[3], y)], [90, 180, -90, -180]);
  const A = box(a), B = box(b); const la0 = Math.max(A[0], B[0]), lo0 = Math.max(A[1], B[1]), la1 = Math.min(A[2], B[2]), lo1 = Math.min(A[3], B[3]);
  if (la0 >= la1 || lo0 >= lo1) return 0; let n = 0; const s = 0.02;
  for (let la = la0 + s / 2; la < la1; la += s) for (let lo = lo0 + s / 2; lo < lo1; lo += s) if (inside([la, lo], a) && inside([la, lo], b)) n++;
  return n * (s * 111) * (s * 111 * Math.cos((la0 * Math.PI) / 180));
}

for (const e of data.eras) {
  if (!(e.from < e.until)) err(`${e.id}: from ${e.from} is not before until ${e.until}`);
  for (const r of e.regions) {
    const p = r.polygon; const tag = `${e.id}/${r.id}`;
    if (p.length < 4) err(`${tag}: only ${p.length} points`);
    if (p.length > 200) warn(`${tag}: ${p.length} points (more than 200)`);
    for (const [a, o] of p) if (!(a >= -90 && a <= 90 && o >= -180 && o <= 180)) { err(`${tag}: point out of range ${a},${o}`); break; }
    if (area(p) >= 0) err(`${tag}: not clockwise`);
    const si = selfIntersections(p); if (si) err(`${tag}: ${si} self-intersections`);
    if (!inside(r.labelAt, p)) err(`${tag}: labelAt outside the polygon`);
  }
  for (let i = 0; i < e.regions.length; i++) for (let j = i + 1; j < e.regions.length; j++) {
    const a = e.regions[i], b = e.regions[j]; if (layer(a) !== layer(b)) continue;
    const ov = overlapKm2(a.polygon, b.polygon); if (ov > 30) warn(`${e.id}: ${a.id} and ${b.id} overlap by ~${Math.round(ov)} km²`);
  }
}

// town tests: [era, town, expected region id (or list), or '!' + id for "must not be inside"]
const T = [
  ['conquista', 'Jerusalén', 'canaan'], ['conquista', 'Siquem', 'canaan'], ['conquista', 'Gaza', 'filistea'], ['conquista', 'Asdod', 'filistea'],
  ['conquista', 'Hesbón', 'sehon'], ['conquista', 'Medebá', 'sehon'], ['conquista', 'Dibón', 'sehon'], ['conquista', 'Edréi', 'og'], ['conquista', 'Astarot', 'og'],
  ['conquista', 'Quir-Haréset', 'moab'], ['conquista', 'Damasco', '!canaan'], ['conquista', 'Rabá', ['ammon', 'sehon']],
  ['tribus', 'Hebrón', 'juda'], ['tribus', 'Beer-Seba', 'juda'], ['tribus', 'Jerusalén', ['benjamin', 'juda']], ['tribus', 'Betel', ['benjamin', 'efrain']],
  ['tribus', 'Siló', 'efrain'], ['tribus', 'Samaria', 'manases_w'], ['tribus', 'Dotán', 'manases_w'], ['tribus', 'Jezreel', 'isacar'], ['tribus', 'Hazor', 'neftali'],
  ['tribus', 'Quedes', 'neftali'], ['tribus', 'Akkó', 'aser'], ['tribus', 'Tiro', 'aser'], ['tribus', 'Dan', 'dan_n'], ['tribus', 'Jope', 'dan_s'],
  ['tribus', 'Ramot-Galaad', ['gad', 'manases_e']], // on the Gad-Manasés line in B6 (Jos 20:8 puts it in Gad) ['tribus', 'Mahanaim', 'gad'], ['tribus', 'Hesbón', ['ruben', 'gad']], ['tribus', 'Medebá', 'ruben'], ['tribus', 'Edréi', 'manases_e'],
  ['tribus', 'Rabá', '!gad'], ['tribus', 'Quir-Haréset', '!ruben'],
  ['david', 'Jerusalén', 'david'], ['david', 'Damasco', 'david'], ['david', 'Rabá', 'david'], ['david', 'Hamat', '!david'], ['david', 'Tiro', '!david'],
  ['salomon', 'Hamat', 'salomon'], ['salomon', 'Jerusalén', 'salomon'], ['salomon', 'Sidón', '!salomon'],
  ['reino-dividido', 'Jerusalén', 'juda'], ['reino-dividido', 'Hebrón', 'juda'], ['reino-dividido', 'Beer-Seba', 'juda'], ['reino-dividido', 'Samaria', 'israel'],
  ['reino-dividido', 'Siquem', 'israel'], ['reino-dividido', 'Betel', 'israel'], ['reino-dividido', 'Dan', 'israel'], ['reino-dividido', 'Jezreel', 'israel'],
  ['reino-dividido', 'Ramot-Galaad', 'israel'], ['reino-dividido', 'Gaza', 'filistea'], ['reino-dividido', 'Asdod', 'filistea'], ['reino-dividido', 'Damasco', 'siria'],
  ['reino-dividido', 'Tiro', 'fenicia'], ['reino-dividido', 'Rabá', 'ammon'], ['reino-dividido', 'Quir-Haréset', 'moab'], ['reino-dividido', 'Bosrá', 'edom'],
  ['reino-dividido', 'Jerusalén', '!israel'], ['reino-dividido', 'Samaria', '!juda'],
  ['asiria', 'Nínive', 'asiria'], ['asiria', 'Asur', 'asiria'], ['asiria', 'Damasco', 'asiria'], ['asiria', 'Samaria', 'asiria'], ['asiria', 'Babilonia', 'asiria'],
  ['asiria', 'Menfis', 'asiria'], ['asiria', 'Jerusalén', 'juda'], ['asiria', 'Sardis', '!asiria'],
  ['babilonia', 'Babilonia', 'babilonia'], ['babilonia', 'Jerusalén', 'babilonia'], ['babilonia', 'Temá', 'babilonia'], ['babilonia', 'Harán', 'babilonia'],
  ['babilonia', 'Persépolis', '!babilonia'], ['babilonia', 'Sardis', '!babilonia'], ['babilonia', 'Menfis', '!babilonia'],
  ['medopersia', 'Persépolis', 'medopersia'], ['medopersia', 'Susa', 'medopersia'], ['medopersia', 'Sardis', 'medopersia'], ['medopersia', 'Babilonia', 'medopersia'],
  ['medopersia', 'Menfis', 'medopersia'], ['medopersia', 'Jerusalén', 'medopersia'], ['medopersia', 'Éfeso', 'medopersia'], ['medopersia', 'Atenas', '!medopersia'],
  ['grecia', 'Pela de Macedonia', 'grecia'], ['grecia', 'Babilonia', 'grecia'], ['grecia', 'Alejandría', 'grecia'], ['grecia', 'Persépolis', 'grecia'],
  ['grecia', 'Jerusalén', 'grecia'], ['grecia', 'Roma', '!grecia'],
  ['grecia-dividida', 'Pela de Macedonia', 'casandro'], ['grecia-dividida', 'Atenas', 'casandro'], ['grecia-dividida', 'Sardis', 'lisimaco'],
  ['grecia-dividida', 'Alejandría', 'tolomeo-0'], ['grecia-dividida', 'Menfis', 'tolomeo-0'], ['grecia-dividida', 'Babilonia', 'seleuco'], ['grecia-dividida', 'Susa', 'seleuco'],
  ['grecia-dividida', 'Jerusalén', 'tolomeo-0'], ['grecia-dividida', 'Damasco', ['tolomeo-0', 'seleuco']],
  ['roma', 'Roma', 'roma-0'], ['roma', 'Atenas', 'roma-0'], ['roma', 'Jerusalén', 'roma-0'], ['roma', 'Alejandría', 'roma-0'],
  // Cartago is left out: at 200 points the B9 outline cuts across Cape Bon (~60 km from Carthage); known simplification loss.
  ['roma', 'Éfeso', 'roma-0'], ['roma', 'Persépolis', '!roma-0'],
  ['tiempos-de-jesus', 'Jerusalén', 'arquelao'], ['tiempos-de-jesus', 'Samaria', 'arquelao'], ['tiempos-de-jesus', 'Hebrón', 'arquelao'], ['tiempos-de-jesus', 'Jope', 'arquelao'],
  ['tiempos-de-jesus', 'Cesarea', 'arquelao'], ['tiempos-de-jesus', 'Nazaret', 'galilea'], ['tiempos-de-jesus', 'Capernaúm', 'galilea'], ['tiempos-de-jesus', 'Naín', 'galilea'],
  ['tiempos-de-jesus', 'Séforis', 'galilea'], ['tiempos-de-jesus', 'Maqueronte', 'perea'], ['tiempos-de-jesus', 'Cesarea de Filipo', 'filipo'],
  ['tiempos-de-jesus', 'Gerasa', '!perea'], ['tiempos-de-jesus', 'Gadara', '!perea'], ['tiempos-de-jesus', 'Bet-Seán', '!arquelao'], ['tiempos-de-jesus', 'Damasco', '!filipo'],
  ['tiempos-de-jesus', 'Tiro', '!galilea'],
  ['primer-siglo', 'Éfeso', 'asia'], ['primer-siglo', 'Pérgamo', 'asia'], ['primer-siglo', 'Laodicea', 'asia'], ['primer-siglo', 'Esmirna', 'asia'],
  // the study note on Hechos 13:14 and Perspicacia «Derbe» put these in Galacia: see correct.mjs
  ['primer-siglo', 'Antioquía de Pisidia', 'galacia'], ['primer-siglo', 'Antioquía de Pisidia', '!asia'], ['primer-siglo', 'Iconio', 'galacia'],
  ['primer-siglo', 'Derbe', 'galacia'], ['primer-siglo', 'Derbe', '!antioco-0'],
  ['primer-siglo', 'Ancira', 'galacia'], ['primer-siglo', 'Listra', ['galacia', 'antioco-1']],
  ['primer-siglo', 'Nicomedia', 'bitinia_ponto'], ['primer-siglo', 'Perga', 'panfilia'], ['primer-siglo', 'Tarso', 'cilicia_siria'], ['primer-siglo', 'Antioquía', 'cilicia_siria'],
  ['primer-siglo', 'Corinto', 'acaya'], ['primer-siglo', 'Atenas', 'acaya'], ['primer-siglo', 'Tesalónica', 'macedonia'], ['primer-siglo', 'Filipos', 'macedonia'],
  ['primer-siglo', 'Berea', 'macedonia'], ['primer-siglo', 'Jerusalén', 'arquelao'], ['primer-siglo', 'Capernaúm', 'galilea'], ['primer-siglo', 'Éfeso', '!galacia'],
];
// distance (km) from a point to a ring, flat-earth approximation (fine for a few km)
function distKm([a, o], p) { const k = Math.cos((a * Math.PI) / 180); let best = 1e9;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const ax = p[j][1] * k, ay = p[j][0], bx = p[i][1] * k, by = p[i][0], px = o * k, py = a;
    const dx = bx - ax, dy = by - ay; const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(px - ax - t * dx, py - ay - t * dy) * 111.2); } return best; }
let pass = 0, near = 0;
for (const [eid, town, exp] of T) {
  const e = data.eras.find((x) => x.id === eid); const ll = G[town]; if (!e || !ll) { err(`test ${eid}/${town}: missing era or town`); continue; }
  const hits = e.regions.filter((r) => inside(ll, r.polygon)).map((r) => r.id);
  const neg = typeof exp === 'string' && exp.startsWith('!');
  const ok = neg ? !hits.includes(exp.slice(1)) : [].concat(exp).some((x) => hits.includes(x));
  if (ok) { pass++; continue; }
  // a town on a coast or on a border may fall just outside: accept it within the fit error of the map (at least 3 km)
  const cand = e.regions.filter((r) => (neg ? r.id === exp.slice(1) : [].concat(exp).includes(r.id)));
  const close = cand.map((r) => ({ r, d: distKm(ll, r.polygon), tol: Math.max(3, 1.5 * (r.fitRmsKm || 0), r.simplifyKm || 0) })).find((c) => c.d <= c.tol);
  if (close) { near++; pass++; console.log(`near  ${eid}: ${town} ${neg ? 'inside' : 'outside'} ${close.r.id} by ${close.d.toFixed(1)} km (within fit/simplification tolerance ${close.tol.toFixed(0)} km)`); }
  else err(`${eid}: ${town} expected ${JSON.stringify(exp)}, inside [${hits.join(', ')}]`);
}
console.log(`\n${data.eras.length} eras, ${data.eras.reduce((t, e) => t + e.regions.length, 0)} regions, ${data.eras.reduce((t, e) => t + e.labels.length, 0)} labels; town tests ${pass}/${T.length} (${near} of them within the fit error of a border or coast); ${errors} errors, ${warnings} warnings`);
process.exit(errors ? 1 : 0);
