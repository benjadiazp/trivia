import { readSvg } from './svglib.mjs';
const { styles, paths } = readSvg(process.argv[2]);
const cnt = {};
for (const p of paths) cnt[p.cls] = (cnt[p.cls] || 0) + 1;
for (const [c, k] of Object.entries(cnt)) { const st = styles[c] || {}; if (st.stroke) console.log(c, k, 'stroke', st.stroke, 'w', st['stroke-width'], 'dash', st['stroke-dasharray'] || '', 'fill', st.fill); }
