// node dotsov.mjs map.svg map.jpg out.png [maxSize] [cx cy cw ch] : overlay SVG town dots with their index
import { createRequire } from 'node:module';
import { readSvg } from '/private/tmp/claude-501/s/778075392028/scratchpad/research/roads/scripts/svglib.mjs';
import fs from 'node:fs';
const require = createRequire('/Users/benja/git/me/trivia/package.json');
const sharp = require('sharp');
const [svgF, jpgF, out, maxS = 3, cx, cy, cw, ch] = process.argv.slice(2);
const { styles, paths, vb } = readSvg(svgF);
const meta = await sharp(jpgF).metadata(); const k = meta.width / vb[2];
const res = [];
for (const p of paths) { const all = p.pts.flat(); if (all.length < 4) continue;
  const xs = all.map(a => a[0]), ys = all.map(a => a[1]);
  const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
  if (w > 0.3 && w < +maxS && h > 0.3 && h < +maxS && Math.abs(w - h) < 0.3 * w)
    res.push({ i: p.i, cls: p.cls, x: +((Math.max(...xs) + Math.min(...xs)) / 2).toFixed(2), y: +((Math.max(...ys) + Math.min(...ys)) / 2).toFixed(2) }); }
// dedupe concentric markers
const dd = []; for (const r of res) if (!dd.some(d => Math.hypot(d.x - r.x, d.y - r.y) < 0.6)) dd.push(r);
fs.writeFileSync(out.replace(/\.\w+$/, '.json'), JSON.stringify(dd));
let g = ''; for (const d of dd) g += `<circle cx="${d.x*k}" cy="${d.y*k}" r="5" fill="none" stroke="red" stroke-width="2"/><text x="${d.x*k+6}" y="${d.y*k+14}" font-size="15" font-weight="bold" fill="red" stroke="white" stroke-width="0.5">${d.i}</text>`;
let img = sharp(jpgF).composite([{ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${meta.width}" height="${meta.height}">${g}</svg>`) }]);
if (cx) { const b = await img.png().toBuffer(); img = sharp(b).extract({ left: +cx, top: +cy, width: +cw, height: +ch }); }
await img.jpeg({ quality: 85 }).toFile(out); console.log(dd.length, 'dots; k', k);
