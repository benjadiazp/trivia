// Minimal SVG reader for the JW map exports: styles, stroke paths with matrix transforms.
import fs from 'node:fs';
export function readSvg(file) {
  const s = fs.readFileSync(file, 'utf8');
  const styles = {};
  for (const m of s.matchAll(/\.(c\d+)\{([^}]*)\}/g)) {
    const o = {};
    for (const kv of m[2].split(';')) { const [k, v] = kv.split(':'); if (k) o[k.trim()] = (v || '').trim(); }
    styles[m[1]] = o;
  }
  const body = s.replace(/<symbol[\s\S]*?<\/symbol>/g, '').replace(/<clipPath[\s\S]*?<\/clipPath>/g, '');
  // clip rectangles: id -> bbox, so each path knows which frame (main map or inset) it belongs to
  const clips = {};
  for (const m of s.matchAll(/<clipPath id="([^"]+)">([\s\S]*?)<\/clipPath>/g)) {
    const pd = m[2].match(/ d="([^"]+)"/); const tr = m[2].match(/transform="matrix\(([^)]+)\)"/);
    if (!pd) continue; const M = tr ? nums(tr[1]) : [1, 0, 0, 1, 0, 0];
    const pts = flatten(pd[1]).flat().map(([x, y]) => [M[0] * x + M[2] * y + M[4], M[1] * x + M[3] * y + M[5]]);
    const xs = pts.map(a => a[0]), ys = pts.map(a => a[1]);
    clips[m[1]] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)].map(v => +v.toFixed(1));
  }
  const paths = [];
  let idx = 0; const stack = [];
  for (const m of body.matchAll(/<(\/?)(g|path)([^>]*?)(\/?)>/g)) {
    if (m[2] === 'g') { if (m[1]) stack.pop(); else if (!m[4]) stack.push((m[3].match(/clip-path="url\(#([^)]+)\)"/) || [])[1] || null); continue; }
    if (m[1]) continue;
    const a = m[3];
    const cls = (a.match(/class="([^"]+)"/) || [])[1];
    const d = (a.match(/ d="([^"]+)"/) || [])[1];
    const tr = (a.match(/transform="matrix\(([^)]+)\)"/) || [])[1];
    if (!d) continue;
    const M = tr ? nums(tr) : [1, 0, 0, 1, 0, 0];
    const clipIds = stack.filter(Boolean);
    const clip = clipIds.length ? clips[clipIds[clipIds.length - 1]] : null;
    paths.push({ i: idx++, cls, d, M, clip, pts: flatten(d).map(sp => sp.map(([x, y]) => [M[0] * x + M[2] * y + M[4], M[1] * x + M[3] * y + M[5]])) });
  }
  const vb = nums(s.match(/viewBox="([^"]+)"/)[1]);
  return { styles, paths, vb, clips };
}
export function nums(str) { return (str.match(/-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/gi) || []).map(Number); }
function flatten(d) {
  const toks = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/g);
  const subs = []; let cur = []; let x = 0, y = 0, sx = 0, sy = 0, cmd = null, i = 0;
  const n = () => Number(toks[i++]);
  while (i < toks.length) {
    if (/[a-zA-Z]/.test(toks[i])) cmd = toks[i++];
    const rel = cmd === cmd.toLowerCase(); const C = cmd.toUpperCase();
    if (C === 'M') { const a = n(), b = n(); x = rel ? x + a : a; y = rel ? y + b : b; if (cur.length) subs.push(cur); cur = [[x, y]]; sx = x; sy = y; cmd = rel ? 'l' : 'L'; }
    else if (C === 'L') { const a = n(), b = n(); x = rel ? x + a : a; y = rel ? y + b : b; cur.push([x, y]); }
    else if (C === 'H') { const a = n(); x = rel ? x + a : a; cur.push([x, y]); }
    else if (C === 'V') { const b = n(); y = rel ? y + b : b; cur.push([x, y]); }
    else if (C === 'C') { let p = [n(), n(), n(), n(), n(), n()]; if (rel) p = p.map((v, k) => v + (k % 2 ? y : x));
      for (let t = 0.25; t <= 1.001; t += 0.25) { const u = 1 - t; cur.push([u*u*u*x + 3*u*u*t*p[0] + 3*u*t*t*p[2] + t*t*t*p[4], u*u*u*y + 3*u*u*t*p[1] + 3*u*t*t*p[3] + t*t*t*p[5]]); }
      x = p[4]; y = p[5]; }
    else if (C === 'Z') { cur.push([sx, sy]); x = sx; y = sy; }
    else { i++; }
  }
  if (cur.length) subs.push(cur);
  return subs;
}
