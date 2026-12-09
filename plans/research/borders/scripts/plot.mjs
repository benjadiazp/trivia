// node plot.mjs eraId [eraId...] : draws the output polygons of each era (equirectangular) into ../preview/era_<id>.png
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { sharp } from './lib.mjs';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const d = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'borders.json'), 'utf8'));
const cols = ['#e6194b', '#3cb44b', '#ffe119', '#4363d8', '#f58231', '#911eb4', '#46f0f0', '#f032e6', '#bcf60c', '#fabebe', '#008080', '#e6beff', '#9a6324', '#800000', '#808000', '#000075'];
for (const id of process.argv.slice(2)) {
  const e = d.eras.find((x) => x.id === id); const all = e.regions.flatMap((r) => r.polygon).concat(e.labels.map((l) => l.at));
  const la0 = Math.min(...all.map((p) => p[0])), la1 = Math.max(...all.map((p) => p[0])), lo0 = Math.min(...all.map((p) => p[1])), lo1 = Math.max(...all.map((p) => p[1]));
  const k = Math.cos(((la0 + la1) / 2) * Math.PI / 180), W = 900, sc = W / ((lo1 - lo0) * k), H = Math.round((la1 - la0) * sc) + 40;
  const P = ([a, o]) => [((o - lo0) * k * sc + 10).toFixed(1), ((la1 - a) * sc + 20).toFixed(1)];
  let g = `<rect width="${W + 20}" height="${H}" fill="#f4f8fb"/>`;
  e.regions.forEach((r, i) => { g += `<polygon points="${r.polygon.map((p) => P(p).join(',')).join(' ')}" fill="${cols[i % 16]}" fill-opacity="0.35" stroke="${cols[i % 16]}" stroke-width="1.5"/>`;
    const [x, y] = P(r.labelAt); g += `<text x="${x}" y="${y}" font-size="13" text-anchor="middle" font-family="sans-serif">${r.id}</text>`; });
  for (const l of e.labels) { const [x, y] = P(l.at); g += `<circle cx="${x}" cy="${y}" r="2"/><text x="${+x + 3}" y="${y}" font-size="11" font-style="italic" font-family="sans-serif">${l.name}</text>`; }
  await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W + 20}" height="${H}">${g}</svg>`)).png().toFile(path.join(ROOT, 'preview', `era_${id}.png`));
}
