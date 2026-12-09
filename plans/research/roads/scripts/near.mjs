// node near.mjs KEY px py [r]  -> road paths passing near an image pixel (full-res jpg pixels)
import { readSvg } from './svglib.mjs';
import { MAPS } from './maps.mjs';
import { createRequire } from 'node:module';
const require = createRequire('/Users/benja/git/me/trivia/package.json'); const sharp = require('sharp');
const [key, px, py, r = 25] = process.argv.slice(2); const m = MAPS[key];
const { paths, vb } = readSvg(m.svg); const jpg = m.svg.replace(/_(\d+)\.svg/, (a, n) => `_${+n + 1}.jpg`);
const k = (await sharp(jpg).metadata()).width / vb[2];
for (const p of paths) { if (![...m.main, ...m.sec].includes(p.cls)) continue;
  const d = Math.min(...p.pts.flat().map(([x, y]) => Math.hypot(x * k - px, y * k - py)));
  if (d < r) { const a = p.pts[0][0], b = p.pts.at(-1).at(-1); console.log(p.i, p.cls, 'd', d.toFixed(0), 'from', a.map(v => Math.round(v * k)), 'to', b.map(v => Math.round(v * k))); } }
