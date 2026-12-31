// Writes plans/research/ninive.json: Nínive from Senaquerib to its ruins, for
// scripts/build-towns.mjs. What is sourced and what is ours: ../ninive.md.
//   node plans/research/ninive/build.mjs
import { writeFileSync } from "node:fs";

// Metres east and north of the place on the map (places.json).
const O = [36.359, 43.152];
const K = 111320 * Math.cos((O[0] * Math.PI) / 180);
const ll = ([x, y]) => [Math.round((O[0] + y / 110960) * 1e5) / 1e5, Math.round((O[1] + x / K) * 1e5) / 1e5];

// The circuit: the line of the wall's remains as they lie today (OpenStreetMap,
// used as an anchor as in jerusalem.md): 12.1 km, the 12 km of La Atalaya 15/8/1976.
const CIRCUIT = [
  [278, 1803], [-74, 1568], [-346, 1396], [-949, 946], [-956, 860], [-857, 719], [-374, 1], [-278, -132], [-103, -382], [35, -550],
  [497, -1099], [684, -1398], [815, -1473], [1000, -1664], [1374, -2191], [1479, -2431], [1508, -2459], [2015, -2497], [2340, -2512],
  [2177, -1397], [1977, -187], [1914, 166], [1798, 548], [1624, 968], [1517, 1169], [1336, 1443], [768, 2093], [729, 2097],
];
// The part built up, along the river side and round the two mounds; between it
// and the eastern wall, gardens and orchards. Ours.
const BUILT = [
  [278, 1803], [-74, 1568], [-346, 1396], [-949, 946], [-956, 860], [-857, 719], [-374, 1], [-278, -132], [-103, -382], [35, -550],
  [497, -1099], [684, -1398], [815, -1473], [1000, -1664], [1374, -2191], [1479, -2431], [1508, -2459], [1720, -2475],
  [1690, -2150], [1530, -1820], [1340, -1540], [1270, -1240], [1070, -1000], [1090, -700], [910, -420], [940, -90], [740, 180], [790, 470], [600, 720], [630, 1000], [420, 1230], [400, 1560],
];
// Fifteen gates (La Atalaya 15/8/1976): where today's map marks one, but for one
// of two that stood 120 m apart. Named here by the side they are on.
const GATES = [
  ["Puerta del muelle", [186, -680]],
  ["Puerta del oeste", [-786, 1035]],
  ["Puerta del norte", [887, 1927]],
  ["Puerta del nordeste (norte)", [1327, 1426]],
  ["Puerta del nordeste (sur)", [1620, 941]],
  ["Puerta del este (norte)", [1829, 475]],
  ["Puerta del este (centro)", [1979, 1]],
  ["Puerta del este (sur)", [2098, -923]],
  ["Puerta del sudeste", [2306, -2123]],
  ["Puerta del sur (este)", [2233, -2505]],
  ["Puerta del sur (centro)", [2011, -2488]],
  ["Puerta del sur (oeste)", [1675, -2463]],
  ["Puerta del sudoeste (sur)", [1457, -2332]],
  ["Puerta del sudoeste (centro)", [955, -1595]],
  ["Puerta del sudoeste (norte)", [595, -1151]],
];
// Set on the wall's line, which a few of them stand up to 56 m from.
const onWall = ([x, y]) => {
  let best = [Infinity, x, y];
  CIRCUIT.forEach(([ax, ay], i) => {
    const [bx, by] = CIRCUIT[(i + 1) % CIRCUIT.length];
    const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)));
    const q = [ax + (bx - ax) * t, ay + (by - ay) * t];
    const d = Math.hypot(q[0] - x, q[1] - y);
    if (d < best[0]) best = [d, ...q];
  });
  return best.slice(1);
};
// The Tigris along the western wall: today it runs up to 2 km farther west. Ours.
const RIVER = [[-4781, 3979], [-3700, 3050], [-2500, 2150], [-1650, 1400], [-1290, 820], [-1010, 380], [-700, -60], [-420, -480], [40, -1010], [330, -1480], [640, -1960], [1000, -2560], [1290, -3250], [1600, -3950], [1833, -4602]];

const base = {
  walls: CIRCUIT.map(ll),
  built: BUILT.map(ll),
  gates: GATES.map(([name, at]) => ({ name, lat: ll(onWall(at))[0], lon: ll(onWall(at))[1] })),
  look: { style: "mesopotamia", israel: false },
  layout: "organic",
  waterside: { river: RIVER.map(ll), river_width_m: 170, moat_offset_m: 48, moat_width_m: 24 },
};
const at = (id, name, x, y, w, d, h, yaw, more = {}) => ({ id, name, lat: ll([x, y])[0], lon: ll([x, y])[1], w_m: w, d_m: d, h_m: h, yaw_deg: yaw, ...more });
const eras = [
  {
    ...base,
    id: "ninive-senaquerib",
    from: -732,
    until: -632,
    buildings: [
      // On Quyunjiq (Perspicacia «Nínive»), 450 × 210 m (Perspicacia «Senaquerib»).
      at("palacio-senaquerib", "Palacio de Senaquerib", 0, 10, 450, 210, 13, 90),
    ],
  },
  // "Montículo de ruinas" (the Babylonian chronicle), burned: Perspicacia «Nínive»; Nahúm 3:15.
  { ...base, id: "ninive-quemada", from: -632, until: -400, state: "razed", fate: "burned", gates: [], buildings: [] },
  // Forgotten by the time Jenofonte went by (La Atalaya 1960): mounds under grass.
  { ...base, id: "ninive-monticulos", from: -400, until: 100000, state: "razed", fate: "ruins", buried: true, gates: [], buildings: [] },
];
writeFileSync(new URL("../ninive.json", import.meta.url), JSON.stringify({ about: "Nínive desde Senaquerib hasta sus ruinas, para el mapa 3D. Trazado APROXIMADO: ver ninive.md (qué dicen las publicaciones y qué es nuestro). Lo escribe ninive/build.mjs.", origin: O, eras }, null, 1) + "\n");
const area = (p) => Math.abs(p.reduce((s, [x, y], i) => s + x * p[(i + 1) % p.length][1] - p[(i + 1) % p.length][0] * y, 0)) / 2e4;
const long = (p) => p.reduce((s, [x, y], i) => s + Math.hypot(p[(i + 1) % p.length][0] - x, p[(i + 1) % p.length][1] - y), 0);
console.log(`circuit ${Math.round(long(CIRCUIT))} m, ${Math.round(area(CIRCUIT))} ha; built up ${Math.round(area(BUILT))} ha; ${GATES.length} gates`);
