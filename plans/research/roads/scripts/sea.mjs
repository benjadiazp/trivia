// Flags road points that fall in the sea, using the terrarium elevation tiles cached for the terrain build.
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire('/Users/benja/git/me/trivia/package.json');
const { PNG } = require('pngjs');
const dir = process.env.HOME + '/.cache/trivia-sources/terrain/';
const tiles = new Map();
function tile(z, x, y) { const k = `${z}-${x}-${y}`; if (!tiles.has(k)) { const f = dir + k + '.png'; tiles.set(k, fs.existsSync(f) ? PNG.sync.read(fs.readFileSync(f)) : null); } return tiles.get(k); }
export function elev(lat, lon) {
  for (const z of [11, 10, 7]) { const n = 2 ** z; const fx = (lon + 180) / 360 * n, s = Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)); const fy = (1 - s / Math.PI) / 2 * n;
    const t = tile(z, Math.floor(fx), Math.floor(fy)); if (!t) continue;
    const px = Math.min(255, Math.floor((fx % 1) * 256)), py = Math.min(255, Math.floor((fy % 1) * 256)); const i = (py * 256 + px) * 4;
    return { h: t.data[i] * 256 + t.data[i + 1] + t.data[i + 2] / 256 - 32768, z }; }
  return null;
}
const rift = (la, lo) => la > 29.4 && la < 33.4 && lo > 35.1 && lo < 35.75;
if ((process.argv[1] || '').endsWith('sea.mjs')) {
  const R = JSON.parse(fs.readFileSync(new URL('../../roads.json', import.meta.url))).roads;
  let bad = 0, n = 0; const byRoad = {};
  for (const r of R) for (let i = 0; i < r.points.length; i++) { const p = r.points[i]; const q = r.points[i + 1];
    const samples = q ? [p, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]] : [p];
    for (const [la, lo] of samples) { const e = elev(la, lo); n++; if (e && e.h < -3 && !rift(la, lo)) { bad++; (byRoad[r.id] ||= []).push(`${la.toFixed(3)},${lo.toFixed(3)} ${Math.round(e.h)}m z${e.z}`); } } }
  console.log('samples', n, 'below -3 m outside the rift', bad);
  for (const [k, v] of Object.entries(byRoad)) console.log(k, v.length, v.slice(0, 4).join(' | '));
}
