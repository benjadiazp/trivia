// Draw lat/lon polylines back onto a map image (inverse fit), to check routes by eye.
import { createRequire } from 'node:module';
import { readSvg } from './svglib.mjs';
import { fit } from './georef.mjs';
import { MAPS } from './maps.mjs';
import { ctrlOf } from './checkfit.mjs';
const require = createRequire('/Users/benja/git/me/trivia/package.json');
const sharp = require('sharp');
export async function preview(key, jpg, lines, out, crop) {
  const m = MAPS[key]; const { paths, vb } = readSvg(m.svg);
  const ctrl = ctrlOf(m, paths).map(c => ({ ...c, x: c.lat, y: c.lon, lat: c.x, lon: c.y }));
  const inv = fit(ctrl, m.order);
  const meta = await sharp(jpg).metadata(); const k = meta.width / vb[2];
  const cols = ['#ff00ff', '#0000ff', '#00a000', '#ff0000', '#00aaaa', '#ff8800', '#8800ff', '#000000'];
  let g = ''; let ci = 0;
  for (const [name, line] of Object.entries(lines)) { const c = cols[ci++ % cols.length];
    const P = line.map(([la, lo]) => inv(la, lo).map(v => v * k));
    g += `<polyline fill="none" stroke="${c}" stroke-width="4" opacity="0.75" points="${P.map(p => p.map(v => v.toFixed(1)).join(',')).join(' ')}"/>`;
    for (const p of P) g += `<circle cx="${p[0]}" cy="${p[1]}" r="3" fill="${c}"/>`;
    const mid = P[Math.floor(P.length / 2)]; g += `<text x="${mid[0] + 6}" y="${mid[1]}" font-size="20" font-weight="bold" fill="${c}" stroke="white" stroke-width="0.7">${name}</text>`; }
  let img = sharp(jpg).composite([{ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${meta.width}" height="${meta.height}">${g}</svg>`) }]);
  if (crop) { const buf = await img.png().toBuffer(); img = sharp(buf).extract({ left: crop[0], top: crop[1], width: crop[2], height: crop[3] }); }
  await img.png().toFile(out);
}
