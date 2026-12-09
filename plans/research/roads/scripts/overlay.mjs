// node overlay.mjs map.svg map.jpg out.png classes(comma) [cropX cropY cropW cropH in jpg px]
import { createRequire } from 'node:module';
import { readSvg } from './svglib.mjs';
const require = createRequire('/Users/benja/git/me/trivia/package.json');
const sharp = require('sharp');
const [svgF, jpgF, out, clsArg, cx, cy, cw, ch] = process.argv.slice(2);
const { paths, vb } = readSvg(svgF);
const meta = await sharp(jpgF).metadata();
const k = meta.width / vb[2];
const want = clsArg.split(',');
const cols = ['#ff00ff', '#00c000', '#0000ff', '#ff0000', '#00aaaa', '#aa5500'];
let g = '';
for (const p of paths) { const ci = want.indexOf(p.cls); if (ci < 0) continue;
  for (const sp of p.pts) { g += `<polyline fill="none" stroke="${cols[ci % 6]}" stroke-width="3" opacity="0.8" points="${sp.map(([x, y]) => `${(x * k).toFixed(1)},${(y * k).toFixed(1)}`).join(' ')}"/>`;
    const m = sp[Math.floor(sp.length / 2)]; g += `<text x="${m[0] * k + 3}" y="${m[1] * k - 3}" font-size="18" font-weight="bold" fill="black" stroke="white" stroke-width="0.6">${p.i}</text>`; } }
const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${meta.width}" height="${meta.height}">${g}</svg>`);
let img = sharp(jpgF).composite([{ input: svg }]);
if (cx) { const buf = await img.png().toBuffer(); img = sharp(buf).extract({ left: +cx, top: +cy, width: +cw, height: +ch }); }
await img.png().toFile(out);
console.log('scale', k);
