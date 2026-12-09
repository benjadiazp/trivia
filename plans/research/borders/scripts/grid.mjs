// node grid.mjs image out.jpg x y w h [step] [scale]: crop with a labelled pixel grid (full-image coords)
import { sharp } from './lib.mjs';
const [img, out, x, y, w, h, step = 50, scale = 1] = process.argv.slice(2).map((v, i) => (i < 2 ? v : +v));
let g = '';
for (let gx = Math.ceil(x / step) * step; gx < x + w; gx += step) g += `<line x1="${gx - x}" y1="0" x2="${gx - x}" y2="${h}" stroke="red" stroke-width="${gx % (step * 2) ? 0.5 : 1}" opacity="0.6"/><text x="${gx - x + 2}" y="12" font-size="11" fill="red">${gx}</text>`;
for (let gy = Math.ceil(y / step) * step; gy < y + h; gy += step) g += `<line x1="0" y1="${gy - y}" x2="${w}" y2="${gy - y}" stroke="red" stroke-width="${gy % (step * 2) ? 0.5 : 1}" opacity="0.6"/><text x="2" y="${gy - y - 2}" font-size="11" fill="red">${gy}</text>`;
const base = await sharp(img).extract({ left: x, top: y, width: w, height: h }).toBuffer();
const c = await sharp(base).composite([{ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${g}</svg>`) }]).png().toBuffer();
await sharp(c).resize(Math.round(w * scale)).jpeg({ quality: 85 }).toFile(out);
