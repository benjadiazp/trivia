// Builds babilonia.json: Babilonia from Nabucodonosor to its fall (and a
// little after), for the map. Research notes:
// ~/trivia-research-cache/research/stories/babilonia-539.md.
//
// The JW publications give the walls' thicknesses and spacing, the moat, the
// eight gates, the quays and the river gates, the Vía Procesional, the
// Ishtar gate, the palace, the summer palace 2 km north, a ziggurat of more
// than 70 m, and the bridge; not a plan. The it-1 drawing «La antigua ciudad
// de Babilonia» is a perspective sketch, not a map. So the layout below is
// the excavated one (the inner city on both banks, the old city east of the
// river, the Ishtar gate in the north wall, the Etemenanki in the middle),
// placed on the ground in round metres from the ziggurat: every position
// and outline here is a MODELLING CHOICE within what the texts say.
//   node plans/research/babilonia/build.mjs
import fs from "node:fs";

const W = "https://wol.jw.org/es/wol/d/r4/lp-s/";
const SRC = {
  it: "Perspicacia «Babilonia» (" + W + "1200000530)",
  ciro: "Perspicacia «Ciro» (" + W + "1200001102)",
  belsasar: "Perspicacia «Belsasar» (" + W + "1200000628)",
  w11: "La Atalaya 1/11/2011 pág. 12 (" + W + "2011805)",
  g98: "¡Despertad! 1998 «Puentes» (" + W + "101998804)",
  g61: "¡Despertad! 1961 «El Vaticano de Babilonia» (" + W + "1961446)",
  dp: "Profecía de Daniel cap. 7 (" + W + "1101999026)",
  ip: "Profecía de Isaías II, cap. sobre Isaías 45 (" + W + "1102001026)",
};

// The Etemenanki: the origin of the plan (x metres east, y metres north).
const O = [32.5363, 44.4209];
const K_LAT = 110940;
const K_LON = 111320 * Math.cos((O[0] * Math.PI) / 180);
const ll = ([x, y]) => [+(O[0] + y / K_LAT).toFixed(5), +(O[1] + x / K_LON).toFixed(5)];
const pts = (list) => list.map(ll);

// --- The Éufrates: its course past the city (the ancient bed, west of the
// palace and the ziggurat), from above the place where Ciro's men turned it
// to below the city. Width between the quays about 120 m (modelling choice).
const river = [
  [520, 7600], [380, 6000], [250, 4400], [120, 3300], [40, 2700], [-120, 1900], [-230, 1200], [-265, 800], [-285, 300], [-300, -200],
  [-320, -700], [-345, -1050], [-420, -1800], [-560, -2800], [-760, -4200], [-980, -5600],
];
const RIVER_WIDTH = 120;
// Where it was turned (Heródoto in Perspicacia «Ciro»: "por medio de un
// canal dirigió el río hacia el lago [...] que a la sazón era una ciénaga";
// the Profecía de Isaías: "corriente arriba"). Neither says where: here
// some 5 km above the city, a canal west into a marshy basin.
const canal = [[380, 6000], [-200, 5900], [-900, 5800], [-1700, 5650], [-2300, 5500]];
const marsh = [[-2300, 4700], [-3100, 4500], [-4200, 4700], [-4700, 5300], [-4400, 6000], [-3400, 6300], [-2500, 6100], [-2200, 5500]];

// --- The inner city: one ring round both banks (the moat outside it).
const ring = [
  [-1250, 820], [-700, 820], [-260, 810], [0, 800], [450, 800], [900, 790], [1250, 760],
  [1270, 300], [1280, -150], [1270, -650], [1250, -1050],
  [700, -1060], [200, -1060], [-345, -1060], [-800, -1050], [-1250, -1040],
  [-1270, -600], [-1280, -100], [-1260, 400],
];
// The double wall: the main wall (6.5 m) some 12 m inside the outer one
// (3.5 m, 7 m apart in the clear), both with towers. The map draws both at
// the main wall's thickness.
const inset = (poly, d) => {
  const n = poly.length;
  const cx = poly.reduce((a, p) => a + p[0], 0) / n;
  const cy = poly.reduce((a, p) => a + p[1], 0) / n;
  return poly.map(([x, y]) => {
    // Pulled toward the middle along each axis (the ring is nearly a rectangle).
    return [x + Math.sign(cx - x) * d * (Math.abs(x - cx) > 900 ? 1 : 0), y + Math.sign(cy - y) * d * (Math.abs(y - cy) > 600 ? 1 : 0)];
  });
};
const innerWall = inset(ring, 12);
// Nabucodonosor's outer wall east of the river, round a great area N, E and
// S, with the summer palace in its north corner.
const outerWall = [[110, 2950], [650, 2950], [2700, 400], [900, -2050], [-390, -1950]];
// Nabonido's wall along the east bank, joining the outer wall's ends; in the
// city it is the river wall with its gates onto the quay.
const eastBank = (k) => river.filter(([, y]) => y <= 2950 && y >= -1950).map(([x, y]) => [x + RIVER_WIDTH / 2 + k, y]);
const riverWall = [[110, 2950], ...eastBank(10), [-390, -1950]];

// --- Gates. Eight by the Babylonian records (four excavated). Only the
// Ishtar gate is named in the JW texts; the others by where they face.
const gate = (name, p, extra = {}) => ({ name, lat: ll(p)[0], lon: ll(p)[1], ...extra });
const gates = [
  gate("Puerta de Istar", [0, 800], { refs: [SRC.w11, SRC.it] }),
  gate("Puerta del norte (este)", [700, 795]),
  gate("Puerta del este (norte)", [1276, 100]),
  gate("Puerta del este (sur)", [1270, -650]),
  gate("Puerta del sur", [450, -1060]),
  gate("Puerta del sur (ciudad nueva)", [-800, -1050]),
  gate("Puerta del oeste", [-1280, -250]),
  gate("Puerta del norte (ciudad nueva)", [-800, 820]),
];
// The gates in the river wall, onto the quay: left open that night (Isaías
// 45:1; Perspicacia «Babilonia»: "a través de las puertas que había en el
// muelle"). How many, and where, is not known: one by the palace, one by the
// ziggurat's quarter and the bridge, one to the south.
const riverAt = (y) => {
  for (let i = 1; i < river.length; i++) {
    const [x0, y0] = river[i - 1];
    const [x1, y1] = river[i];
    if ((y0 - y) * (y1 - y) <= 0) return x0 + ((x1 - x0) * (y - y0)) / (y1 - y0 || 1);
  }
  return river[0][0];
};
const riverGate = (name, y) => gate(name, [riverAt(y) + RIVER_WIDTH / 2 + 10, y], { river: true, refs: ["Isaías 45:1", SRC.it, SRC.ciro] });
const riverGates = [riverGate("Puerta del río (palacio)", 620), riverGate("Puerta del río (puente)", -150), riverGate("Puerta del río (sur)", -700)];
const bridgeY = -150;

const bld = (o) => {
  const [lat, lon] = ll(o.at);
  const { at, ...rest } = o;
  return { ...rest, lat, lon };
};
const buildings = [
  // Where sites.json puts the modelled gate (32.5434, 44.4209), in the north wall.
  bld({ id: "puerta-istar", name: "Puerta de Istar", at: [0, 788], w_m: 22, d_m: 10, h_m: 15, yaw_deg: 0, from: -575,
    description: "La entrada más grandiosa de Babilonia, en el muro norte, obra de Nabucodonosor: torres a cada lado de un paso abovedado, revestidas de ladrillos vidriados azul intenso con filas de toros en relieve; a lo largo de la Vía Procesional, leones. Unos 15 m de alto la puerta exterior reconstruida.",
    refs: [SRC.w11, SRC.it, "Daniel 4:30"], images: [] }),
  bld({ id: "via-procesional", name: "Vía Procesional", at: [0, 380], w_m: 20, d_m: 780, h_m: 0.6, yaw_deg: 0,
    description: "La gran avenida pavimentada de losas, el bulevar principal, desde la Puerta de Istar hacia el sur, junto al palacio, hasta el recinto del zigurat. Sus muros estaban decorados con leones en relieve.",
    refs: [SRC.it, SRC.w11, SRC.g61], images: [] }),
  bld({ id: "palacio-babilonia", name: "Palacio real (palacio de la ciudad)", at: [-105, 735], w_m: 110, d_m: 170, h_m: 14, yaw_deg: 90,
    description: "El antiguo palacio que Nabucodonosor reparó y amplió, junto al río y al oeste de la Vía Procesional, con patios y salones; aquí se pone el banquete de Belsasar (Daniel 5 no dice en qué palacio). Al noreste, según se cree, los Jardines Colgantes en terrazas sobre bóvedas.",
    refs: ["Daniel 5:1, 5", SRC.it, SRC.belsasar], images: [] }),
  // The hall of the feast: kept open (a court) so the story can set it.
  bld({ id: "patio-palacio", name: "Patio y salón del trono", at: [-105, 640], w_m: 70, d_m: 170, h_m: 0.6, yaw_deg: 90,
    description: "Patio del palacio delante del salón donde Belsasar dio el banquete para mil de sus nobles. Una mano escribió en el enlucido de la pared, enfrente del candelabro.",
    refs: ["Daniel 5:1-5"], images: [] }),
  bld({ id: "recinto-etemenanki", name: "Recinto del zigurat", at: [10, 0], w_m: 400, d_m: 400, h_m: 0.6, yaw_deg: 0,
    description: "Gran patio amurallado en el centro de la ciudad, con el zigurat (la torre escalonada) en medio.",
    refs: [SRC.g61, SRC.w11], images: [] }),
  bld({ id: "etemenanki", name: "Zigurat (Etemenanki)", at: [0, 0], w_m: 91, d_m: 91, h_m: 72, yaw_deg: 180,
    description: "La torre del templo principal, en el centro de la ciudad: una pirámide escalonada de ladrillo de más de 70 m de alto, con una base cuadrada de unos 91 m (arqueología). Los reyes decían que su cima llegaría a los cielos.",
    refs: [SRC.w11, "Perspicacia «Arqueología»", SRC.g61], images: [] }),
  bld({ id: "esagila", name: "Templo principal (Esagila)", at: [-10, -320], w_m: 80, d_m: 90, h_m: 16, yaw_deg: 90,
    description: "El gran templo junto al zigurat, al sur, con patios. Se muestra solo el edificio, sin imágenes.",
    refs: [SRC.g61, SRC.it], images: [] }),
  bld({ id: "palacio-verano", name: "Palacio de verano", at: [400, 2700], w_m: 230, d_m: 230, h_m: 14, yaw_deg: 180,
    description: "Palacio que Nabucodonosor edificó a unos 2 km al norte de la ciudad, en la esquina norte de la muralla exterior.",
    refs: [SRC.it], images: [] }),
];

const era = {
  id: "babilonia-nabucodonosor",
  name: "Babilonia de Nabucodonosor a Ciro",
  from: -625,
  until: -520,
  note: "Nabucodonosor terminó de restaurar la ciudad y la llevó a su gloria (desde 625 a.E.C.); cayó la noche del 5 al 6 de octubre de 539 a.E.C. sin que se derribaran sus muros. Con Darío I se rebeló dos veces y la segunda fue demolida: aquí la era termina en 520 a.E.C. (aproximado). Todo el trazado es una elección de modelo sobre la disposición excavada; ver babilonia.md.",
  walls_source: SRC.it,
  look: { style: "mesopotamia", israel: false },
  layout: "organic",
  walls: pts(ring),
  inner_walls: [
    { name: "Muro principal (doble muralla interior)", path: pts([...innerWall, innerWall[0]]) },
    { name: "Muralla exterior de Nabucodonosor", path: pts(outerWall) },
    { name: "Muro del río (orilla oriental)", path: pts(riverWall) },
  ],
  gates: [...gates, ...riverGates],
  buildings,
  water: [],
  river: {
    name: "Río Éufrates",
    path: pts(river),
    width_m: RIVER_WIDTH,
    canal: pts(canal),
    canal_width_m: 60,
    marsh: pts(marsh),
    moat_offset_m: 45,
    moat_width_m: 40,
    bridge: { at: ll([riverAt(bridgeY), bridgeY]), length_m: RIVER_WIDTH + 30, width_m: 10 },
    refs: ["Isaías 44:27", "Jeremías 50:38", "Jeremías 51:32", SRC.it, SRC.ciro, SRC.ip, SRC.g98],
    note: "El cauce antiguo pasaba al oeste del palacio y del zigurat (hoy el río corre más al oeste). Ancho entre muelles elegido (~120 m). El foso rodeaba la muralla interior y se llenaba del río al norte y al sur. El canal y la ciénaga del desvío están donde Heródoto los pone (un canal hacia el lago, entonces una ciénaga), río arriba; su sitio exacto no se sabe. El puente de la reina Nitocris (Heródoto): maderos, ladrillo cocido y piedra.",
  },
  houses: {
    description: "Casas de adobe de techo plano alrededor de un patio, calles rectas desde las puertas; jardines y huertos dentro de los muros (la ciudad tenía de todo para un asedio).",
    images: [],
  },
};

// --- validation ---
const inside = (poly, [x, y]) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};
const errs = [];
for (const id of ["etemenanki", "esagila", "palacio-babilonia", "patio-palacio"]) {
  const b = buildings.find((x) => x.id === id);
  const p = [(b.lon - O[1]) * K_LON, (b.lat - O[0]) * K_LAT];
  if (!inside(ring, p)) errs.push(`${id} outside the ring`);
  if (Math.abs(p[0] - riverAt(p[1])) < RIVER_WIDTH / 2 + (b.yaw_deg % 180 ? b.d_m : b.w_m) / 2 && id !== "patio-palacio") errs.push(`${id} in the river`);
}
if (inside(ring, [400, 2700])) errs.push("summer palace inside the inner city");
console.log(errs.length ? "VALIDATION:\n" + errs.join("\n") : "validation ok");

const out = {
  about: "Babilonia en tiempos de Nabucodonosor, Belsasar y Ciro, para el mapa 3D. Trazado APROXIMADO: elección de modelo sobre la disposición excavada, con las medidas que dan las publicaciones JW (ver babilonia.md).",
  conventions: { coords: "[lat, lon] WGS84", years: "negativo = a.E.C.", yaw_deg: "rumbo del frente, grados desde el norte" },
  origin: O,
  eras: [era],
};
fs.writeFileSync(new URL("../babilonia.json", import.meta.url), JSON.stringify(out, null, 1));
console.log(`babilonia: walls ${era.walls.length} pts, gates ${era.gates.length}, buildings ${buildings.length}`);
