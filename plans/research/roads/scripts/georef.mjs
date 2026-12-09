// Least-squares polynomial fit from SVG units to lat/lon, with leave-one-out checks and an
// inverse-distance correction so that every control dot lands exactly on its known place.
function terms(x, y, order) { const t = [1, x, y]; if (order >= 2) t.push(x * x, x * y, y * y); return t; }
function solve(A, b) { // normal equations, Gaussian elimination
  const n = A[0].length; const M = Array.from({ length: n }, () => new Array(n + 1).fill(0));
  for (let r = 0; r < A.length; r++) for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) M[i][j] += A[r][i] * A[r][j]; M[i][n] += A[r][i] * b[r]; }
  for (let i = 0; i < n; i++) { let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(M[r][i]) > Math.abs(M[p][i])) p = r; [M[i], M[p]] = [M[p], M[i]];
    for (let r = 0; r < n; r++) if (r !== i) { const f = M[r][i] / M[i][i]; for (let c = i; c <= n; c++) M[r][c] -= f * M[i][c]; } }
  return M.map((row, i) => row[n] / row[i]);
}
export function km(a, b) { const R = 6371, t = Math.PI / 180; const dLat = (b[0] - a[0]) * t, dLon = (b[1] - a[1]) * t;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * t) * Math.cos(b[0] * t) * Math.sin(dLon / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); }
export function fit(ctrl, order = 1) { // ctrl: [{x,y,lat,lon,name}]
  const A = ctrl.map(c => terms(c.x, c.y, order));
  const cl = solve(A, ctrl.map(c => c.lat)), co = solve(A, ctrl.map(c => c.lon));
  const f = (x, y) => { const t = terms(x, y, order); return [t.reduce((s, v, i) => s + v * cl[i], 0), t.reduce((s, v, i) => s + v * co[i], 0)]; };
  return f;
}
export function report(ctrl, order) {
  const f = fit(ctrl, order); const out = [];
  for (let i = 0; i < ctrl.length; i++) { const c = ctrl[i];
    const loo = ctrl.length > (order === 2 ? 7 : 4) ? fit(ctrl.filter((_, j) => j !== i), order)(c.x, c.y) : null;
    out.push({ name: c.name, res: +km(f(c.x, c.y), [c.lat, c.lon]).toFixed(1), loo: loo ? +km(loo, [c.lat, c.lon]).toFixed(1) : null }); }
  return out;
}
export function pinned(ctrl, order = 1, power = 2, R = 15) {
  const f = fit(ctrl, order);
  const d = ctrl.map(c => { const g = f(c.x, c.y); return [c.lat - g[0], c.lon - g[1]]; });
  return (x, y) => { const g = f(x, y); let ws = 1 / R ** power, a = 0, b = 0;
    for (let i = 0; i < ctrl.length; i++) { const dd = Math.hypot(x - ctrl[i].x, y - ctrl[i].y); if (dd < 1e-6) return [ctrl[i].lat, ctrl[i].lon];
      const w = 1 / dd ** power; ws += w; a += w * d[i][0]; b += w * d[i][1]; }
    return [g[0] + a / ws, g[1] + b / ws]; };
}
