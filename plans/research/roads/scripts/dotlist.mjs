import { execFileSync } from 'node:child_process';
const [f, k, disp] = [process.argv[2], +process.argv[3], +(process.argv[4] || 1)];
const a = JSON.parse(execFileSync('node', [new URL('./dots.mjs', import.meta.url).pathname, f, '4']));
const seen = new Set(); const out = [];
for (const d of a) { const key = Math.round(d.x) + ',' + Math.round(d.y); if (seen.has(key)) continue; seen.add(key); out.push(`${d.i}:${d.cls}(${Math.round(d.x * k / disp)},${Math.round(d.y * k / disp)})`); }
console.log(out.join(' '));
