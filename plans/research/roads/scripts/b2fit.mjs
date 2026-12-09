import { readSvg } from './svglib.mjs';
import { report } from './georef.mjs';
import fs from 'node:fs';
const P = Object.fromEntries(JSON.parse(fs.readFileSync('/Users/benja/git/me/trivia/src/data/places.json')).map(p => [p.id, [p.lat, p.lon]]));
export const ANCHOR = { // standard site positions, used only as anchors
  menfis: [29.85, 31.25], on: [30.13, 31.31], gaza: [31.50, 34.46], meguido: [32.585, 35.185], dan: [33.249, 35.652],
  asterot: [32.80, 36.01], hamat: [35.135, 36.75], ebla: [35.80, 36.80], alepo: [36.20, 37.16], carquemis: [36.83, 38.01],
  tadmor: [34.55, 38.27], mari: [34.55, 40.89], ninive: [36.36, 43.15], calah: [36.10, 43.33], asur: [35.46, 43.26],
  erec: [31.32, 45.64], elat: [29.53, 35.0], bozra: [30.73, 35.61], tiro: [33.272, 35.196], sidon: [33.563, 35.371], damasco: P.damasco };
const pt = id => P[id] || ANCHOR[id];
export const B2MAIN = { 157: 'menfis', 144: 'on', 137: 'gaza', 130: 'beer-seba', 153: 'hebron', 154: 'belen', 152: 'betel', 146: 'siquem', 135: 'dotan', 143: 'meguido',
  150: 'tiro', 147: 'sidon', 134: 'dan', 133: 'damasco', 129: 'asterot', 140: 'hamat', 155: 'ebla', 128: 'alepo', 132: 'carquemis', 148: 'tadmor',
  299: 'haran', 295: 'ninive', 297: 'calah', 294: 'asur', 296: 'babilonia', 298: 'erec', 300: 'ur', 301: 'mari', 151: 'elat', 131: 'bozra' };
export function ctrlFor(file, table) {
  const { paths } = readSvg(file); const byI = Object.fromEntries(paths.map(p => [p.i, p]));
  return Object.entries(table).map(([i, id]) => { const all = byI[i].pts.flat(); const xs = all.map(a => a[0]), ys = all.map(a => a[1]);
    const ll = Array.isArray(id) ? id.slice(1) : pt(id);
    return { name: Array.isArray(id) ? id[0] : id, x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2, lat: ll[0], lon: ll[1] }; });
}
if ((process.argv[1] || '').endsWith('b2fit.mjs')) {
  const c = ctrlFor('img/nwt2019_100.svg', B2MAIN);
  for (const o of [1, 2]) { const r = report(c, o); console.log('order', o, r.map(x => `${x.name}:${x.res}/${x.loo}`).join(' ')); }
}
