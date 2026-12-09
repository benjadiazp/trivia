// node dotov.mjs map.svg map.jpg out.png [cx cy cw ch]: number every marker dot on the image
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
const require = createRequire('/Users/benja/git/me/trivia/package.json');
const sharp = require('sharp');
const [svgF, jpgF, out, cx, cy, cw, ch] = process.argv.slice(2);
const dots = JSON.parse(execFileSync('node', [new URL('./dots.mjs', import.meta.url).pathname, svgF]));
const meta = await sharp(jpgF).metadata();
const vb = execFileSync('grep', ['-o', 'viewBox="[^"]*"', svgF]).toString().match(/[\d.]+/g).map(Number);
const k = meta.width / vb[2];
let g = '';
for (const d of dots) g += `<circle cx="${d.x * k}" cy="${d.y * k}" r="6" fill="none" stroke="red" stroke-width="2"/><text x="${d.x * k + 6}" y="${d.y * k + 18}" font-size="16" font-weight="bold" fill="red" stroke="white" stroke-width="0.5">${d.i}</text>`;
let img = sharp(jpgF).composite([{ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${meta.width}" height="${meta.height}">${g}</svg>`) }]);
if (cx) { const buf = await img.png().toBuffer(); img = sharp(buf).extract({ left: +cx, top: +cy, width: +cw, height: +ch }); }
await img.png().toFile(out);
