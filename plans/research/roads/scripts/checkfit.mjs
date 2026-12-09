import { readSvg } from './svglib.mjs';
import { report } from './georef.mjs';
import { MAPS, pt } from './maps.mjs';
export function ctrlOf(m, paths) {
  const byI = Object.fromEntries(paths.map(p => [p.i, p]));
  return Object.entries(m.ctrl).map(([i, id]) => { const all = byI[i].pts.flat(); const xs = all.map(a => a[0]), ys = all.map(a => a[1]);
    const ll = Array.isArray(id) ? id.slice(1) : pt(id); if (!ll) throw new Error('no coords ' + id); if (Array.isArray(id)) id = id[0];
    return { name: id, x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2, lat: ll[0], lon: ll[1] }; });
}
if ((process.argv[1] || '').endsWith('checkfit.mjs')) for (const k of process.argv.slice(2)) { const m = MAPS[k]; const { paths } = readSvg(m.svg);
  const r = report(ctrlOf(m, paths), m.order); console.log(k, r.map(x => `${x.name}:${x.res}/${x.loo}`).join(' ')); }
