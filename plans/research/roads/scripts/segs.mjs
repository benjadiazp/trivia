import { network } from './net.mjs';
import { PLACES, ANCHOR } from './maps.mjs';
import { km } from './georef.mjs';
const all = { ...ANCHOR, ...PLACES };
const name = ll => { let b = '', d = 1e9; for (const [k, v] of Object.entries(all)) { const e = km(v, ll); if (e < d) { d = e; b = k; } } return `${b}(${d.toFixed(0)})`; };
const n = network(process.argv[2]);
for (const s of n.segs) { let L = 0; for (let i = 1; i < s.pts.length; i++) L += km(s.pts[i - 1], s.pts[i]);
  console.log(s.path, s.main ? 'M' : 's', name(s.pts[0]), '->', name(s.pts.at(-1)), Math.round(L) + 'km'); }
