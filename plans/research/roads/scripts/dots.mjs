// list small closed filled paths (city markers) with their centres, in viewBox units
import { readSvg } from './svglib.mjs';
const { styles, paths } = readSvg(process.argv[2]);
const maxSize = +(process.argv[3] || 3);
const res = [];
for (const p of paths) { const all = p.pts.flat(); if (all.length < 4) continue;
  const xs = all.map(a => a[0]), ys = all.map(a => a[1]);
  const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
  if (w > 0.3 && w < maxSize && h > 0.3 && h < maxSize && Math.abs(w - h) < 0.3 * w) {
    res.push({ i: p.i, cls: p.cls, fill: (styles[p.cls] || {}).fill, x: +((Math.max(...xs) + Math.min(...xs)) / 2).toFixed(2), y: +((Math.max(...ys) + Math.min(...ys)) / 2).toFixed(2), w: +w.toFixed(2) }); } }
console.log(JSON.stringify(res));
