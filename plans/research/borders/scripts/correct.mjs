// Corrections made by hand to the traced borders, for the places where the tracing puts a
// town in a province the publications say it was not in. Run it after build.mjs, which
// overwrites borders.json: node correct.mjs, then node validate.mjs. Running it twice changes nothing.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const FILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'borders.json');
const data = JSON.parse(fs.readFileSync(FILE, 'utf8'));

// Each correction replaces the stretch of one shared border between two points that stay where they are.
// Both neighbours get the same points, so they still share the border exactly.
const CORRECTIONS = [
  {
    // The dotted line of Perspicacia's map «Asia Menor» passes NORTH of Antioquía's dot, but the dot and the
    // printed name touch the line, and the tracing went through them instead. These are the map's own dots,
    // moved near the town by the fit's error there (13.5 km), so the town keeps its printed side of the line.
    era: 'primer-siglo', regions: ['asia', 'galacia'],
    from: [38.2867, 30.6599], to: [38.0767, 31.9899],
    via: [[38.3601, 30.7999], [38.4034, 30.9495], [38.4091, 31.1022], [38.3735, 31.2278], [38.3325, 31.3425], [38.2883, 31.4528],
      [38.2296, 31.5454], [38.1708, 31.6381], [38.1053, 31.7305], [38.0599, 31.8279], [38.0607, 31.9374]],
    note: 'Límite entre Asia y Galacia junto a Antioquía de Pisidia: vuelto a trazar por los puntos del mapa, al norte de la ciudad (nota de estudio de Hechos 13:14: ciudad de la provincia de Galacia).',
  },
  {
    // The map does not print Derbe, and its line leaves the site 17 km inside Antíoco's kingdom. This one goes
    // against the map: Perspicacia «Derbe» makes it the easternmost city of Galacia after 41 E.C., so the line
    // goes round it with as small a bulge as keeps the town clear of it.
    era: 'primer-siglo', regions: ['galacia', 'antioco-0'],
    from: [37.7567, 33.4999], to: [37.2267, 32.9899],
    via: [[37.6067, 33.4899], [37.4667, 33.4799], [37.3467, 33.4499], [37.2767, 33.3599], [37.2467, 33.1899]],
    note: 'Límite entre Galacia y el reino de Antíoco corregido para incluir Derbe, que el mapa no marca (Perspicacia «Derbe»: después del 41 E.C. fue la ciudad más oriental de Galacia).',
  },
  {
    // The map's red is loose over the Aegean: the tracing ran straight from Icaria to Tracia, through the
    // middle of Lesbos and Quíos, and half of each island lay outside the empire (seen in Pablo's third
    // journey, Hechos 20:14, 15). The line goes by the sea instead, west of the islands off Asia.
    era: 'roma', regions: ['roma-0'],
    from: [36.1545, 29.8956], to: [40.7978, 25.3876],
    via: [[35.8, 28.35], [35.75, 27.5], [36.6, 26.75], [37.15, 26.3], [37.45, 25.75], [38.4, 25.35], [39.3, 25.5], [39.65, 24.85], [40.1, 24.85]],
    note: 'Borde del imperio en el Egeo llevado por el mar, al oeste de las islas frente a Asia (Rodas, Cos, Samos, Quíos, Lesbos): el trazado partía Lesbos y Quíos por la mitad.',
  },
];

const same = (a, b) => a[0] === b[0] && a[1] === b[1];
for (const c of CORRECTIONS) {
  const era = data.eras.find((e) => e.id === c.era);
  for (const id of c.regions) {
    const region = era.regions.find((r) => r.id === id);
    const ring = region.polygon;
    const i = ring.findIndex((p) => same(p, c.from)), j = ring.findIndex((p) => same(p, c.to));
    if (i < 0 || j < 0) throw new Error(`${c.era}/${id}: the ends of the corrected stretch are not in the ring; was the map traced again?`);
    // Of the two ways round the ring between the ends, the stretch is the short one.
    const forward = (j - i + ring.length) % ring.length <= ring.length / 2;
    const [a, b, via] = forward ? [i, j, c.via] : [j, i, [...c.via].reverse()];
    const keep = []; // from b round to a, both included
    for (let k = b; ; k = (k + 1) % ring.length) { keep.push(ring[k]); if (k === a) break; }
    const at = keep.indexOf(ring[0]); // start the ring where it started, so a second run gives the same file
    const next = [...keep, ...via];
    region.polygon = at < 0 ? next : [...next.slice(at), ...next.slice(0, at)];
    if (!region.note?.includes(c.note)) region.note = [region.note, c.note].filter(Boolean).join(' ');
  }
}
fs.writeFileSync(FILE, JSON.stringify(data, null, 1));
console.log(`${CORRECTIONS.length} corrections applied`);
