// Compare the same road as drawn on two maps: distance from each vertex of A to the nearest point of B.
import { route } from './net.mjs';
import { km } from './georef.mjs';
const pairs = [
  ['ridge Beer-seba→Siquem', ['B2i', ['beer-seba', 'hebron', 'belen', 'jerusalen', 'betel', 'siquem']], ['B6', ['beer-seba', 'hebron', 'belen', 'jerusalen', 'betel', 'siquem']]],
  ['ridge B6 vs B10 Hebrón→Jerusalén', ['B6', ['hebron', 'belen', 'jerusalen']], ['B10', ['hebron', 'belen', 'jerusalen']]],
  ['Camino del Rey B3 vs B6 (Hesbón→Rabá)', ['B3', ['hesbon', 'dibon']], ['B6', ['hesbon', 'dibon']]],
  ['Camino del Rey B4 vs B6 (Hesbón→Astarot)', ['B4', ['hesbon', 'filadelfia', 'asterot']], ['B6', ['hesbon', 'filadelfia', 'asterot']]],
  ['Camino del mar B6 vs B4 (Meguidó→Hazor)', ['B6', ['meguido', 'hazor']], ['B4', ['meguido', 'hazor']]],
  ['Jericó→Hesbón B2i vs B6', ['B2i', ['jerico', 'hesbon']], ['B6', ['jerico', 'hesbon']]],
];
const dens = l => { const o = []; for (let i = 1; i < l.length; i++) { const n = Math.ceil(km(l[i - 1], l[i]) / 0.5); for (let k = 0; k < n; k++) o.push([l[i - 1][0] + (l[i][0] - l[i - 1][0]) * k / n, l[i - 1][1] + (l[i][1] - l[i - 1][1]) * k / n]); } o.push(l.at(-1)); return o; };
for (const [name, a, b] of pairs) { const A = dens(route(a[0], a[1], 1).line), Bl = dens(route(b[0], b[1], 1).line);
  const d = A.map(p => Math.min(...Bl.map(q => km(p, q)))).sort((x, y) => x - y);
  console.log(name, 'median', d[Math.floor(d.length / 2)].toFixed(1), 'p90', d[Math.floor(d.length * 0.9)].toFixed(1), 'max', d.at(-1).toFixed(1), 'km'); }
