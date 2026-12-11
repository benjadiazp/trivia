// Builds jerusalem.json from points read off JW map images (pixel coords of the
// original files) and the georeferencing fits in fits.mjs. All positions are
// approximate: the JW maps are schematic.
import fs from 'node:fs';
import { DS, GH, PU, FC, B12, R } from './fits.mjs';
import { toM } from './georef.mjs';

const W = 'https://wol.jw.org/es/wol/mp/r4/lp-s/';
const I = {
  dsMap: W + 'it-1/2020/423', puMap: W + 'it-2/2020/9', ghMap: W + 'it-1/2020/437', fcMap: W + 'it-2/2020/293',
  b12: W + 'nwtsty/2026/117', b8: W + 'nwtsty/2026/100', b11: W + 'nwtsty/2026/116',
  solPlan: W + 'it-1/2020/414', solInside: W + 'it-1/2020/416', herodDiag: W + 'it-2/2020/297',
  house1: W + 'nwtsty/2026/518', roofs: W + 'nwtsty/2026/542', upper: W + 'nwtsty/2026/616', market: W + 'nwtsty/2026/614',
  housePhoto: W + 'it-2/2020/496', burn607: W + 'lfb/2020/584', neh1: W + 'lfb/2020/665', neh2: W + 'wcg/2025/987',
  hezWall: W + 'it-1/2020/523', portico: W + 'nwtsty/2026/780', entrance: W + 'nwtsty/2026/653', pinnacle: W + 'nwtsty/2026/670',
  betzata: W + 'nwtsty/2026/749', siloam: W + 'nwtsty/2026/758', soreg: W + 'nwtsty/2026/1057', sanhedrin: W + 'nwtsty/2026/648',
  courtyard: W + 'lfb/2020/871', altarFire: W + 'lfb/2020/447', davidPlan: W + 'lfb/2020/439', templeCourts: W + 'lfb/2020/709',
  rome70: W + 'it-2/2020/408', stones: W + 'nwtsty/2026/642', guihonPhoto: W + 'it-1/2020/434', kidron: W + 'nwtsty/2026/752',
  hinnom: W + 'nwtsty/2026/544', olives: W + 'nwtsty/2026/731',
};

const ring = (g, pts) => pts.map(p => g(p));
const ctr = (g, [x0, y0, x1, y1]) => g([(x0 + x1) / 2, (y0 + y1) / 2]);
// size in metres of a pixel box on a map (axis-aligned, maps are ~north-up)
const size = (g, [x0, y0, x1, y1]) => { const a = g.m([x0, y0]), b = g.m([x1, y0]), c = g.m([x0, y1]);
  return [Math.round(Math.hypot(b[0] - a[0], b[1] - a[1])), Math.round(Math.hypot(c[0] - a[0], c[1] - a[1]))]; };
const C = 0.445; // codo (cubit) in metres, as Perspicacia uses for the temples
const cod = n => +(n * C).toFixed(1);
const TEMPLE_YAW = 84; // the platform's east wall runs about 6 degrees west of north, so the temple faces about 84 degrees

// ---------- David & Salomón map (it-1 p. 752) ----------
const dsRingFull = [[330,180],[420,95],[560,72],[650,85],[755,112],[870,165],[960,240],[1010,320],[1030,420],[1045,520],[1052,640],[1050,730],[1040,860],[1020,960],[975,1030],[900,1100],[820,1180],[745,1270],[688,1357],[705,1395],[710,1450],[700,1505],[690,1520],[655,1600],[632,1700],[600,1810],[560,1880],[520,1960],[495,2010],[470,2030],[445,2020],[410,1985],[380,1930],[360,1850],[352,1760],[352,1700],[370,1630],[395,1580],[427,1510],[470,1440],[510,1370],[545,1290],[548,1250],[540,1210],[520,1150],[500,1080],[478,970],[470,935],[420,840],[380,750],[335,640],[300,540],[282,450],[275,330],[290,260]];
const iCross0 = dsRingFull.findIndex(p => p[0] === 688 && p[1] === 1357), iCross1 = dsRingFull.findIndex(p => p[0] === 545 && p[1] === 1290);
const dsCityOfDavid = [[545,1290],[615,1322], ...dsRingFull.slice(iCross0, iCross1)];
const dsCrossWall = [[545,1290],[615,1322],[688,1357]];
const dsFort = [[480,1425],[575,1418],[597,1460],[597,1532],[480,1537]];

// ---------- Puertas de Jerusalén map (it-2 p. 759) ----------
// ring clockwise from the Corner gate; the names mark where gates sit on it
const puRing = [[237,500],[320,507],[405,518],[430,522],[455,512],[476,492],[485,400],[495,285],[540,245],[580,210],[640,211],[700,212],[755,210],[800,232],[833,256],[903,302],[915,320],[916,410],[915,522],[913,585],[895,605],[860,640],[822,690],[812,712],[800,770],[790,800],[788,890],[775,915],[748,962],[720,1010],[686,1072],[612,1055],[450,1032],[290,1010],[268,990],[205,895],[215,700]];
const puOldNorthWall = [[476,492],[520,468],[600,452],[690,447],[735,448]];
const puHezekiahWall = [[476,492],[485,400],[495,285],[540,245],[580,210]];
const puManassehWall = [[580,210],[640,211],[700,212],[755,210],[800,232],[833,256],[903,302],[915,320],[916,410],[915,522],[913,585],[895,605],[860,640],[822,690],[812,712],[800,770],[790,800],[788,890],[775,915],[748,962],[720,1010],[686,1072]];
const puDavidWest = [[768,688],[700,800],[698,900],[745,955]];

// ---------- Guihón map (it-1 p. 1068) ----------
const ghTunnel = [[952,414],[880,428],[790,440],[720,450],[700,480],[720,540],[780,590],[815,640],[815,700],[790,760],[815,800],[830,880],[820,960],[830,1050],[830,1110],[790,1180],[740,1215],[680,1200],[600,1170],[520,1140],[460,1150],[420,1200],[405,1260],[414,1290]];
const ghCanal = [[952,414],[945,470],[915,600],[905,700],[890,830],[880,880],[850,980],[830,1080],[780,1180],[735,1240],[680,1340],[600,1380],[520,1385],[470,1400],[440,1430]];
const ghFort = [[545,380],[610,372],[655,410],[668,495],[565,518],[530,520],[515,440]];

// ---------- La Jerusalén del primer siglo map (it-2 p. 542) ----------
const fcRing = [[425,958],[461,950],[464,842],[570,829],[528,520],[578,481],[672,414],[733,420],[739,409],[800,394],[898,501],[906,592],[911,655],[1088,646],[1110,750],[1125,1040],[1073,1115],[1003,1197],[962,1268],[935,1450],[918,1562],[852,1673],[835,1665],[650,1625],[540,1595],[405,1580],[390,1572],[355,1560],[300,1460],[330,1300],[343,1060],[350,1020],[380,975]];
const fcFirstWallNorth = [[425,958],[461,950],[550,962],[644,965],[740,955],[817,940],[855,937]];
const fcTyropoeonWall = [[394,1568],[441,1526],[541,1482],[544,1432],[647,1418],[653,1338],[697,1279],[791,1174],[803,1068],[812,960]];
const fcThirdWall = [[7,420],[53,287],[800,7],[1022,56],[1031,229],[1079,328],[1093,640]];
const fcThirdWallWest = [[7,420],[91,693],[147,760],[200,830],[300,912],[395,915],[425,957]];
const fcAqueduct = [[650,1360],[700,1270],[790,1170],[800,1100],[812,1000],[830,960]];

// ---------- helpers for output ----------
const gate = (name, g, p, refs, extra = {}) => { const [lat, lon] = g ? g(p) : [extra.lat, extra.lon]; return { name, lat, lon, refs, ...extra, lat, lon }; };
const b = (o) => o;
const dist = (a, c) => { const p = toM(a), q = toM(c); return Math.round(Math.hypot(p[0] - q[0], p[1] - q[1])); };

// splice for the divided kingdom: PU ring from the Inspection gate round the south
// and west to the Old City gate, the old north wall to the temple, then Solomon's
// north arc (DS) back to the Inspection gate.
const iInsp = puRing.findIndex(p => p[0] === 916), iOld = puRing.findIndex(p => p[0] === 476);
const dsNorthArc = dsRingFull.slice(dsRingFull.findIndex(p => p[0] === 300 && p[1] === 540)).concat(dsRingFull.slice(0, dsRingFull.findIndex(p => p[0] === 1030) + 1));
const dividedRing = [
  ...ring(PU, puRing.slice(iInsp)), ...ring(PU, puRing.slice(0, iOld + 1)), ...ring(PU, puOldNorthWall.slice(1, -1)),
  ...ring(DS, dsNorthArc),
];

// ---------- the temple of Solomón, placed at the Dome of the Rock ----------
const T = R.dome;
const off = ([lat, lon], dE, dN) => { const [e, n] = toM([lat, lon]); const k = 111320 * Math.cos(31.778 * Math.PI / 180);
  return [+(lat + dN / 110940).toFixed(5), +(lon + dE / k).toFixed(5)]; };
// offset along the temple axis (a = metres toward the front/east, s = metres to the right/south)
const ax = (a, s) => { const y = TEMPLE_YAW * Math.PI / 180; return off(T, a * Math.sin(y) + s * Math.cos(y), a * Math.cos(y) - s * Math.sin(y)); };
const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
// the compass bearing from p to q (degrees): a portico runs along its wall of the platform, whose walls are not square
const bearing = (p, q) => { const k = 111320 * Math.cos(31.778 * Math.PI / 180);
  return +((Math.atan2((q[1] - p[1]) * k, (q[0] - p[0]) * 110940) * 180 / Math.PI + 360) % 360).toFixed(1); };
const turned = (b, t) => +((b + t) % 360).toFixed(1);

const solomonTemple = [
  b({ id: 'templo-salomon', name: 'Templo de Jehová (casa)', ...ll(ax(0, 0)), w_m: 22, d_m: 37, h_m: cod(30) + 4.5, yaw_deg: TEMPLE_YAW,
    description: 'Casa rectangular de piedra blanca labrada en la cantera, de frente al este. Por dentro: el Santo, 40 × 20 codos (17,8 × 8,9 m) y unos 30 codos de alto (13,4 m), y detrás el Santísimo, un cubo de 20 codos (8,9 m), separados por puertas de madera de árbol oleífero y una cortina. Paredes interiores de cedro tallado con querubines, palmeras y flores, todo revestido de oro; suelo de enebro. Alrededor, por tres lados (norte, oeste y sur), un edificio de tres pisos de habitaciones laterales con entrada lateral en el sur; sobre el Santísimo, habitaciones de la azotea de unos 10 codos. Techo plano. Ventanas altas y estrechas (en B8 son ranuras rectangulares en la pared exterior). Medidas exteriores aproximadas: unos 37 m de largo con el pórtico y 22 m de ancho con las habitaciones laterales.',
    refs: ['1 Reyes 6:2-10, 15-22, 29-35', '2 Crónicas 3:3-9', 'Perspicacia «Templo»', 'TNM apéndice B8'], images: [I.b8, I.solPlan, I.solInside] }),
  b({ id: 'portico-salomon-templo', name: 'Pórtico del templo', ...ll(ax(16, 0)), w_m: cod(20), d_m: cod(10), h_m: cod(20), yaw_deg: TEMPLE_YAW,
    description: 'Vestíbulo delante del Santo, tan ancho como la casa: 20 codos de ancho y 10 de fondo. Altura: la TNM (2 Crónicas 3:4) da 20 codos (8,9 m); una nota dice que algunos manuscritos dicen 120, y Perspicacia «Pórtico» usa 120 codos (una torre). Aquí se usa la TNM, que coincide con el dibujo de B8. Puertas revestidas de oro.',
    refs: ['1 Reyes 6:3', '2 Crónicas 3:4 (TNM, nota)', 'Perspicacia «Pórtico»', 'TNM apéndice B8'], images: [I.b8] }),
  b({ id: 'jakin', name: 'Columna Jakín', ...ll(ax(20, 3)), w_m: 1.7, d_m: 1.7, h_m: cod(23), yaw_deg: TEMPLE_YAW,
    description: 'Columna de cobre a la derecha (sur) de la entrada: 18 codos de alto más un capitel de 5 codos, unos 12 codos de circunferencia (1,7 m de diámetro). En B8 es cobriza, con un capitel ancho en forma de lirio cubierto por una red.', refs: ['1 Reyes 7:15-22', '2 Crónicas 3:15-17'], images: [I.b8] }),
  b({ id: 'boaz', name: 'Columna Boaz', ...ll(ax(20, -3)), w_m: 1.7, d_m: 1.7, h_m: cod(23), yaw_deg: TEMPLE_YAW,
    description: 'La columna de cobre de la izquierda (norte), gemela de Jakín.', refs: ['1 Reyes 7:21', '2 Crónicas 3:17'], images: [I.b8] }),
  b({ id: 'altar-cobre', name: 'Altar de cobre', ...ll(ax(30, 0)), w_m: cod(20), d_m: cod(20), h_m: cod(10), yaw_deg: TEMPLE_YAW,
    description: 'Altar cuadrado de cobre de 20 × 20 codos y 10 de alto, delante del templo. En B8 tiene una rampa larga de piedra con barandas que baja hacia el sur.', refs: ['2 Crónicas 4:1', 'TNM apéndice B8'], images: [I.b8, I.altarFire] }),
  b({ id: 'mar-fundido', name: 'Mar de metal fundido', ...ll(ax(10, 18)), w_m: cod(10), d_m: cod(10), h_m: cod(5) + 1.5, yaw_deg: TEMPLE_YAW,
    description: 'Gran pila redonda de cobre de 10 codos de diámetro y 5 de alto, sobre 12 toros de cobre que miran hacia fuera de tres en tres. Al sureste de la casa.', refs: ['1 Reyes 7:23-26, 39'], images: [I.b8, I.davidPlan] }),
  b({ id: 'carritos', name: 'Diez carritos con palanganas', ...ll(ax(-2, 16)), w_m: cod(4), d_m: 30, h_m: cod(3) + 1, yaw_deg: TEMPLE_YAW,
    description: 'Diez carritos de cobre con ruedas y una palangana encima, cinco a cada lado de la casa (aquí se da el grupo del sur; el del norte es simétrico). Cada uno de 4 × 4 codos y 3 de alto.', refs: ['1 Reyes 7:27-39'], images: [I.b8] }),
  b({ id: 'plataforma-cobre', name: 'Plataforma de cobre', ...ll(ax(40, 0)), w_m: cod(5), d_m: cod(5), h_m: cod(3), yaw_deg: TEMPLE_YAW,
    description: 'Plataforma de cobre de 5 × 5 codos y 3 de alto, en medio del patio, donde Salomón se puso de pie para orar.', refs: ['2 Crónicas 6:13'], images: [I.b8] }),
];
function ll([lat, lon]) { return { lat: +(+lat).toFixed(5), lon: +(+lon).toFixed(5) }; }

// ---------- eras ----------
const eras = [];

// (0) Before David: Salem in Abrahán's day, then the Jebusite town. The same
// hill as the City of David (Perspicacia «David, Ciudad de»: the spur S of
// Moria, valleys on three sides, 4-6 ha), so the same ring traced from DS.
// Notes: ~/trivia-research-cache/research/jerusalem-early.md.
const gihonSpring = { id: 'manantial-guihon', name: 'Manantial de Guihón', point: R.gihon, w_m: 8, d_m: 6,
  description: 'Manantial en una cueva natural del lado oeste del valle de Cedrón, un poco al este del extremo norte de la ciudad, fuera de los muros. Brota a borbotones varias veces al día. Una de las dos fuentes de la ciudad (la otra, En-roguel, unos 700 m al sur).',
  refs: ['1 Reyes 1:33', '2 Crónicas 32:30', 'Perspicacia «Guihón», «Jerusalén»'] };
const shaft = (description) => ({ id: 'tunel-del-agua', name: 'Túnel del agua (pozo de Warren)', path: ring(GH, [[952, 414], [880, 405], [845, 385], [830, 420]]), description, refs: ['2 Samuel 5:8', 'Perspicacia «Guihón», «Jerusalén»'] });
// Kept apart and put first at the end: the later eras refer to eras[0..3].
const early = [];
const canaaniteHouses = {
  description: 'Casas cananeas de piedra (Perspicacia «Casa»: los israelitas ocuparon luego las casas de los cananeos y construyeron igual durante años, Deuteronomio 6:10, 11): una o dos plantas, cuartos de 3,5 a 4,5 m, patio con horno y a veces cisterna, techo plano de vigas, ramas y tierra con pretil, escalera exterior o de mano, casas tan juntas que se pasaba de una azotea a otra. Calles estrechas y tortuosas sin pavimentar, y una plaza junto a la puerta (Perspicacia «Calle», «Ciudad»). Ninguna ilustración JW de este periodo.',
  images: [],
};
early.push({
  id: 'salem', name: 'Salem (ciudad cananea)', from: -1943, until: -1473,
  note: 'La Salem de Melquisedec, rey y sacerdote (Génesis 14:18; Hebreos 7:1, 2); Perspicacia fecha el encuentro con Abrahán en 1943-1933 a.E.C. y dice que el origen de la ciudad es oscuro. En las cartas de el-Amarna, Urusalim era una ciudad-reino; en tiempos de Josué su rey era Adoni-zédeq (Josué 10:1). Se cree que Salem fue el núcleo original de Jerusalén (Perspicacia «Melquisedec»): la colina al sur del monte Moria, la misma de la Ciudad de David (de 4 a 6 hectáreas, «David, Ciudad de»), así que se usa el mismo anillo. MUROS: ningún texto JW dice si Salem tenía muralla; se ponen como elección de modelo (las ciudades cananeas de los patriarcas tenían puertas, Génesis 19:1; 23:10; 34:20, y los espías las vieron «fortificadas hasta los cielos», Números 13:28), más bajos que los jebuseos y sin fortaleza. El monte Moria, al norte, era entonces una cima pelada sin edificios (Génesis 22:2; Perspicacia «Moria»).',
  walls_source: 'elección de modelo (sin dato JW)',
  look: { style: 'levant', israel: false },
  layout: 'organic',
  walls: ring(DS, dsCityOfDavid),
  inner_walls: [],
  gates: [
    gate('Puerta de Salem hacia Guihón', DS, [690, 1512], ['Mapa it-1 pág. 752 (sitio de la Puerta del Agua)', 'Perspicacia «Guihón»'], { approx: 'posición elegida: hacia el manantial' }),
    gate('Puerta de Salem del sur', DS, [492, 2010], ['Mapa it-1 pág. 752 (sitio de la Puerta de la Fuente)'], { approx: 'posición elegida: hacia En-roguel y el valle del Rey' }),
  ],
  buildings: [],
  water: [gihonSpring, shaft('Las obras del agua desde Guihón se remontan a los inicios de la historia de la ciudad (Perspicacia «Jerusalén»): canal de unos 20 m, pozo vertical de unos 11 m, pasadizo inclinado de unos 39 m. El trazado es esquemático.')],
  houses: canaaniteHouses,
});
early.push({
  id: 'jebus', name: 'Jebús (ciudad jebusea)', from: -1473, until: -1070,
  note: 'La ciudad jebusea hacia el extremo sur de la colina oriental, «el lugar de difícil acceso» (1 Crónicas 11:7), con valles empinados por tres lados y probablemente fortificaciones especiales al norte (Perspicacia «Jerusalén»). Judá la quemó (Jueces 1:8), pero los jebuseos volvieron a dominar sus alturas unos 400 años (Josué 15:63; Jueces 1:21); «ciudad de extranjeros» (Jueces 19:10-12). MUROS: en 1961-62 se halló bajo la entrada superior del pozo un muro primitivo que la dejaba dentro de la ciudad; se cree que era el muro de la ciudad jebusea (Perspicacia «Jerusalén»). La fortaleza de Sión era jebusea antes de que David la tomara en 1070 a.E.C. (2 Samuel 5:7). El incendio de Jueces 1:8 no se muestra (fecha incierta).',
  walls_source: 'Perspicacia «Jerusalén» (muro jebuseo sobre el pozo); trazado del mapa it-1 pág. 752',
  look: { style: 'levant', israel: false },
  layout: 'organic',
  walls: ring(DS, dsCityOfDavid),
  inner_walls: [],
  gates: [
    gate('Puerta norte de Jebús', DS, [615, 1322], ['Mapa it-1 pág. 752 (puerta norte sin nombre)'], { approx: 'el mismo sitio que en tiempos de David' }),
    gate('Puerta de Jebús hacia Guihón', DS, [690, 1512], ['Mapa it-1 pág. 752 (sitio de la Puerta del Agua)', 'Perspicacia «Guihón»'], { approx: 'posición elegida: hacia el manantial' }),
    gate('Puerta de Jebús del sur', DS, [492, 2010], ['Mapa it-1 pág. 752 (sitio de la Puerta de la Fuente)'], { approx: 'posición elegida: hacia En-roguel' }),
  ],
  buildings: [
    b({ id: 'fortaleza-sion', name: 'Fortaleza jebusea de Sión', ...ll(DS([538, 1478])), w_m: size(DS, [480, 1418, 597, 1537])[1], d_m: size(DS, [480, 1418, 597, 1537])[0], h_m: 9, yaw_deg: 90, polygon: ring(DS, dsFort), approx: 'el recinto que el mapa dibuja para David',
      description: 'La fortaleza de los jebuseos en lo alto de la colina, la que David tomó en 1070 a.E.C. y donde luego vivió (2 Samuel 5:7, 9). Su forma no se conoce; se usa el recinto que el mapa «Guihón durante los reinados de David y Salomón» dibuja en ese sitio.', refs: ['2 Samuel 5:6-9', '1 Crónicas 11:5, 7', 'Perspicacia «Jebús», «Jerusalén»'], images: [I.ghMap] }),
  ],
  water: [gihonSpring, shaft('Desde la cueva de Guihón un canal de unos 20 m llega a un depósito; encima, un pozo vertical de unos 11 m; de arriba sale un pasadizo inclinado de unos 39 m hasta dentro de la ciudad. Así los jebuseos sacaban agua sin salir de los muros. Muchos creen que Joab entró por aquí (2 Samuel 5:8). El trazado es esquemático.')],
  houses: canaaniteHouses,
});

// (a) City of David
eras.push({
  id: 'ciudad-de-david', name: 'Ciudad de David (Sión)', from: -1070, until: -1027,
  note: 'David toma la fortaleza jebusea de Sión en 1070 a.E.C. Antes de esa fecha el mismo anillo era la ciudad jebusea (Jebús). Los muros siguen el mapa de Perspicacia «Jerusalén durante los reinados de David y Salomón» (solo el lóbulo sur, hasta el muro transversal).',
  walls: ring(DS, dsCityOfDavid),
  inner_walls: [],
  gates: [
    gate('Puerta del norte de la Ciudad de David (sin nombre)', DS, [615, 1322], ['Mapa it-1 pág. 752']),
    gate('Puerta del Agua', DS, [690, 1512], ['Mapa it-1 pág. 752 (núm. 11)', 'Nehemías 3:26']),
    gate('Puerta de la Fuente', DS, [492, 2010], ['Mapa it-1 pág. 752 (núm. 12)']),
    gate('Puerta Occidental', DS, [427, 1508], ['Mapa it-1 pág. 752 (núm. 13)']),
  ],
  buildings: [
    b({ id: 'fortaleza-sion', name: 'Fortaleza de Sión / recinto del palacio de David', ...ll(DS([538, 1478])), w_m: size(DS, [480, 1418, 597, 1537])[1], d_m: size(DS, [480, 1418, 597, 1537])[0], h_m: 9, yaw_deg: 90, polygon: ring(DS, dsFort),
      description: 'Recinto amurallado en lo alto de la colina, con torres redondeadas en las esquinas (así lo dibuja el mapa «Guihón durante los reinados de David y Salomón»). Dentro, el palacio y la tienda del Arca.', refs: ['2 Samuel 5:7, 9', 'Mapas it-1 págs. 752 y 1068'], images: [I.dsMap, I.ghMap] }),
    b({ id: 'palacio-david', name: 'Palacio (casa) de David', ...ll(DS([527, 1457])), w_m: size(DS, [505, 1435, 548, 1478])[1], d_m: size(DS, [505, 1435, 548, 1478])[0], h_m: 9, yaw_deg: 90,
      description: 'Casa real de cedro y piedra labrada que hicieron obreros de Hiram, rey de Tiro. Tenía azotea: David paseaba por ella al atardecer y desde allí se veían otras casas. Dos pisos y techo plano con pretil.', refs: ['2 Samuel 5:11', '2 Samuel 11:2', '1 Crónicas 14:1', 'Perspicacia «Muros»', 'Mapa it-1 pág. 752 (núm. 9)'], images: [I.dsMap] }),
    b({ id: 'tienda-arca', name: 'Tienda del Arca', from: -1070, until: -1026, ...ll(DS([536, 1510])), w_m: 8, d_m: 15, h_m: 4, yaw_deg: 90,
      description: 'La tienda que David levantó para el arca del pacto cuando la trajo de la casa de Obed-edom (algo después de tomar la ciudad; la fecha exacta no se da). Tienda de telas y pieles, como el tabernáculo pero sin medidas en la Biblia.', refs: ['2 Samuel 6:12, 17', '1 Crónicas 15:1', 'Mapa it-1 pág. 752 (núm. 10)'], images: [I.dsMap] }),
    b({ id: 'era-arauna', name: 'Era de Arauna (Ornán) y altar de David', from: -1040, ...ll(T), w_m: 15, d_m: 15, h_m: 1, yaw_deg: TEMPLE_YAW,
      description: 'Era (lugar plano de roca para trillar) que David compró al jebuseo Arauna al norte de la ciudad, en el monte Moria; allí construyó un altar. Luego fue el sitio del templo. Fecha aproximada: hacia el final del reinado de David.', refs: ['2 Samuel 24:18-25', '1 Crónicas 21:18-28', '2 Crónicas 3:1', 'Perspicacia «Jebús», «Moria»'], images: [] }),
  ],
  water: [
    { id: 'tunel-del-agua', name: 'Túnel del agua (pozo de Warren)', path: ring(GH, [[952, 414], [880, 405], [845, 385], [830, 420]]), description: 'Desde la cueva de Guihón un canal de unos 20 m llega a un depósito; encima, un pozo vertical de unos 11 m; de arriba sale un pasadizo inclinado de unos 39 m hasta dentro de la ciudad. Muchos creen que Joab entró por aquí. El trazado es esquemático.', refs: ['2 Samuel 5:8', '1 Crónicas 11:6', 'Perspicacia «Guihón»'] },
  ],
  houses: {
    description: 'Ciudad pequeña y apretada en la cresta, de casas de piedra (Jerusalén tiene buena piedra caliza) de una o dos plantas, techos planos de vigas, ramas y barro con pretil, escalera exterior o de mano, patio con horno, ventanas pequeñas. Perspicacia no da una ilustración de este periodo; se usa la descripción de «Casa».',
    images: [I.roofs, I.house1],
  },
});

// (b) Solomon
eras.push({
  id: 'salomon', name: 'Jerusalén de Salomón', from: -1027, until: -830,
  note: 'El templo se edificó de 1034 a 1027 a.E.C. y se inauguró en 1026; los edificios del gobierno tardaron 13 años más (1027-1014). El fin de esta era es aproximado: Perspicacia dice que antes de Amasías (858-830) la ciudad pudo extenderse a la colina occidental. Anillo según el mapa it-1 pág. 752.',
  walls: ring(DS, dsRingFull),
  inner_walls: [{ name: 'Antiguo muro norte de la Ciudad de David', path: ring(DS, dsCrossWall) }],
  gates: [
    gate('Puerta de las Ovejas', DS, [755, 112], ['Mapa it-1 pág. 752 (núm. 14)']),
    gate('Puerta de la Inspección', DS, [1035, 437], ['Mapa it-1 pág. 752 (núm. 15)']),
    gate('Puerta de los Caballos', DS, [1048, 737], ['Mapa it-1 pág. 752 (núm. 16)']),
    gate('Puerta del Agua', DS, [690, 1512], ['Mapa it-1 pág. 752 (núm. 11)']),
    gate('Puerta de la Fuente', DS, [492, 2010], ['Mapa it-1 pág. 752 (núm. 12)']),
    gate('Puerta Occidental', DS, [427, 1508], ['Mapa it-1 pág. 752 (núm. 13)']),
    gate('Puerta del antiguo muro norte (interior)', DS, [615, 1322], ['Mapa it-1 pág. 752']),
  ],
  buildings: [
    ...solomonTemple.map(o => ({ ...o, from: o.id === 'templo-salomon' ? -1027 : o.from })),
    b({ id: 'patio-interior', name: 'Patio interior', ...ll(ax(30, 0)), w_m: size(DS, [460, 342, 725, 498])[1], d_m: size(DS, [460, 342, 725, 498])[0], h_m: 2.5, yaw_deg: TEMPLE_YAW,
      description: 'Patio de los sacerdotes alrededor del templo, con muro de tres hileras de piedra labrada y una hilera de vigas de cedro. Puertas con escalones al norte, al sur y al este (plano B8). A lo largo de los muros, comedores con columnas (B8 núm. 14). Suelo de piedra. Medidas sacadas del mapa (aproximadas).', refs: ['1 Reyes 6:36', '1 Crónicas 28:12', 'TNM apéndice B8', 'Mapa it-1 pág. 752'], images: [I.b8, I.solPlan] }),
    b({ id: 'gran-patio', name: 'Gran patio', ...ll(DS([663, 481])), w_m: size(DS, [398, 255, 928, 707])[1], d_m: size(DS, [398, 255, 928, 707])[0], h_m: 2.5, yaw_deg: TEMPLE_YAW,
      description: 'Patio grande que rodea el templo y su patio interior; su muro es igual: tres hileras de piedra labrada y una de vigas de cedro. Medidas sacadas del mapa (núm. 2), muy aproximadas.', refs: ['1 Reyes 7:12', 'Mapa it-1 pág. 752 (núm. 2)'], images: [I.dsMap] }),
    b({ id: 'portico-trono', name: 'Pórtico del Trono (pórtico de juicio)', from: -1014, ...ll(DS([763, 840])), w_m: size(DS, [718, 808, 808, 860])[0], d_m: size(DS, [718, 808, 808, 860])[1], h_m: 12, yaw_deg: 180,
      description: 'Sala cerrada (sin lados abiertos) forrada de cedro del suelo a las vigas, donde estaba el trono de marfil y oro con seis escalones y leones. Se entraba por el Pórtico de las Columnas, viniendo del sur.', refs: ['1 Reyes 7:7', '1 Reyes 10:18-20', 'Perspicacia «Pórtico»', 'Mapa it-1 pág. 752 (núm. 3)'], images: [I.dsMap] }),
    b({ id: 'portico-columnas', name: 'Pórtico de las Columnas', from: -1014, ...ll(DS([784, 888])), w_m: cod(30), d_m: cod(50), h_m: 9, yaw_deg: 180,
      description: '50 × 30 codos (22,3 × 13,4 m). Filas de columnas imponentes y, delante, otro pórtico con columnas y un cobertizo (techo saliente). Servía de entrada al Pórtico del Trono.', refs: ['1 Reyes 7:6', 'Perspicacia «Pórtico»', 'Mapa it-1 pág. 752 (núm. 4)'], images: [I.dsMap] }),
    b({ id: 'casa-bosque-libano', name: 'Casa del Bosque del Líbano', from: -1014, ...ll(DS([780, 966])), w_m: cod(100), d_m: cod(50), h_m: cod(30), yaw_deg: 180,
      description: '100 × 50 codos (44 × 22 m) y 30 de alto (13 m). Muros de piedra costosa; dentro, cuatro filas de columnas de cedro (tres según la Septuaginta) que sostienen vigas de cedro y, encima, cámaras forradas de cedro en tres pisos con aberturas para la luz enfrentadas. Puertas y ventanas cuadradas, no en arco. Arsenal: 200 escudos grandes y 300 pequeños de oro.', refs: ['1 Reyes 7:2-5', '1 Reyes 10:16, 17', 'Isaías 22:8', 'Perspicacia «Casa del Bosque del Líbano»', 'Mapa it-1 pág. 752 (núm. 5)'], images: [I.dsMap] }),
    b({ id: 'palacio-salomon', name: 'Palacio de Salomón', from: -1014, ...ll(DS([538, 829])), w_m: size(DS, [510, 765, 566, 893])[1], d_m: size(DS, [510, 765, 566, 893])[0], h_m: 12, yaw_deg: 90,
      description: 'Casa del rey, en un patio propio detrás del Pórtico. Muros de piedra costosa labrada por dentro y por fuera, con piedras de fundamento de 8 y 10 codos (3,6 y 4,5 m). Muy rico por dentro (marfil, cedro).', refs: ['1 Reyes 7:1, 8-12', 'Perspicacia «Palacio»', 'Mapa it-1 pág. 752 (núm. 6)'], images: [I.dsMap] }),
    b({ id: 'casa-hija-faraon', name: 'Casa de la hija de Faraón', from: -1014, ...ll(DS([516, 920])), w_m: size(DS, [496, 893, 536, 946])[1], d_m: size(DS, [496, 893, 536, 946])[0], h_m: 9, yaw_deg: 90,
      description: 'Casa para la esposa egipcia de Salomón, hecha como el Pórtico (de piedra costosa).', refs: ['1 Reyes 7:8', '1 Reyes 9:24', 'Mapa it-1 pág. 752 (núm. 7)'], images: [I.dsMap] }),
    b({ id: 'escalera-templo', name: 'Escalera que subía al patio del templo', from: -1014, ...ll(DS([672, 878])), w_m: size(DS, [655, 707, 688, 1050])[0], d_m: size(DS, [655, 707, 688, 1050])[1], h_m: 2, yaw_deg: 0,
      description: 'Escalera o calzada escalonada larga que sube de norte a sur entre los palacios hasta el gran patio. Medidas del mapa (aproximadas).', refs: ['Mapa it-1 pág. 752 (núm. 8)'], images: [I.dsMap] }),
    ...eras[0].buildings.filter(x => x.id !== 'era-arauna'),
  ],
  water: [
    { id: 'canal-siloe', name: 'Canal de Siloé (las aguas que van apaciblemente)', path: ring(GH, ghCanal), description: 'Zanja cubierta con losas, a veces excavada en la roca, que baja desde Guihón por la ladera del Cedrón hasta un estanque en la punta sur (estanque inferior). Pendiente de 4 a 5 mm por metro; aberturas para regar las terrazas. Se cree que es del reinado de Salomón.', refs: ['Isaías 8:6', 'Perspicacia «Jerusalén», «Siloé», «Estanque del Canal»'] },
    { id: 'estanque-inferior', name: 'Estanque inferior (Estanque del Canal)', point: GH([360, 1500]), description: 'Embalse en la boca del Tiropeón (Birket el-Hamra).', refs: ['Isaías 22:9', 'Nehemías 3:15', 'Perspicacia «Estanque del Canal»'] },
    ...eras[0].water,
  ],
  houses: {
    description: 'Como en la era anterior, más casas en la ladera del Ofel entre la Ciudad de David y el templo. Casas de piedra de una y dos plantas con techo plano y pretil; las de los ricos forradas de cedro y pintadas de bermellón. Perspicacia «Casa»: habitaciones de 3,5 a 4,5 m en cuadro; muros de casi 1 m de grueso; ventanas rectangulares con celosías hacia la calle; puertas de madera sobre quicios.',
    images: [I.roofs, I.house1, I.housePhoto],
  },
});

// (c1) divided kingdom with the western hill
const westHillGates = [
  gate('Puerta de la Esquina', PU, [237, 500], ['2 Reyes 14:13', '2 Crónicas 26:9', 'Jeremías 31:38', 'Perspicacia «Puerta»'], { tower: 'Torre de Uzías (y Torre de los Hornos de Cocer, Nehemías 3:11)' }),
  gate('Puerta de Efraín', PU, [405, 518], ['2 Reyes 14:13', 'Nehemías 8:16', 'Nehemías 12:39', 'Perspicacia «Puerta»']),
  gate('Puerta de la Ciudad Vieja', PU, [476, 492], ['Nehemías 3:6', 'Nehemías 12:39', 'Perspicacia «Puerta»'], { note: 'Quizás la «Puerta del Medio» (Jeremías 39:3) y la «Primera Puerta» (Zacarías 14:10).' }),
  gate('Puerta del Valle', PU, [268, 990], ['2 Crónicas 26:9', 'Nehemías 2:13-15', 'Nehemías 3:13'], { tower: 'Torre de Uzías' }),
  gate('Puerta de los Montones de Ceniza', PU, [686, 1072], ['Nehemías 2:13', 'Nehemías 3:14', 'Jeremías 19:2'], { note: 'También «Puerta de los Tiestos». Daba al valle de Hinón.' }),
  gate('Puerta de la Fuente', PU, [748, 962], ['Nehemías 2:14', 'Nehemías 3:15', 'Nehemías 12:37']),
  gate('Puerta del Agua', PU, [812, 712], ['Nehemías 3:26', 'Nehemías 8:1, 3, 16']),
  gate('Puerta de los Caballos', PU, [915, 522], ['Nehemías 3:28', 'Jeremías 31:40']),
  gate('Puerta de la Inspección', PU, [916, 410], ['Nehemías 3:31']),
];
const divTemple = eras[1].buildings.filter(x => !['tienda-arca'].includes(x.id));
eras.push({
  id: 'reino-dividido', name: 'Reino de Judá: la ciudad cruza a la colina occidental', from: -830, until: -732,
  note: 'Fechas aproximadas. Amasías (858-830) vio derribar 400 codos del Muro Ancho, entre la Puerta de la Esquina y la de Efraín, así que la colina occidental ya estaba amurallada; Uzías (829-778) puso torres en la Puerta de la Esquina, la del Valle y el Contrafuerte. Anillo empalmado: oeste, sur y este del mapa «Puertas de Jerusalén»; norte por el «antiguo muro del norte» y el arco norte del mapa de David y Salomón (el empalme junto al templo es inventado y puede fallar unos 50 m).',
  walls: dividedRing,
  inner_walls: [{ name: 'Antiguo muro occidental de la Ciudad de David (línea punteada del mapa)', path: ring(PU, puDavidWest) }],
  gates: [...westHillGates, gate('Puerta de las Ovejas', DS, [755, 112], ['Mapa it-1 pág. 752 (núm. 14)'])],
  buildings: [
    ...divTemple,
    b({ id: 'muro-ancho', name: 'Muro Ancho', ...ll(PU([320, 507])), w_m: 8, d_m: dist(PU([237, 500]), PU([405, 518])), h_m: 10, yaw_deg: 95,
      description: 'Tramo grueso del muro norte de la colina occidental, entre la Puerta de la Esquina y la de Efraín (400 codos según 2 Reyes 14:13; en el mapa sale más largo).', refs: ['2 Reyes 14:13', 'Nehemías 3:8', 'Nehemías 12:38'], images: [I.puMap] }),
    b({ id: 'torre-contrafuerte', name: 'Torre del Contrafuerte', approx: 'solo por el texto', ...ll(PU([880, 600])), w_m: 10, d_m: 10, h_m: 16, yaw_deg: 90,
      description: 'Torre de Uzías en un ángulo del muro oriental, cerca de los edificios reales. Posición solo aproximada.', refs: ['2 Crónicas 26:9', 'Nehemías 3:19, 24, 25'], images: [] }),
  ],
  water: eras[1].water,
  houses: eras[1].houses,
});

// (c2) Hezekiah and Manasseh
const fullGates = [
  ...westHillGates,
  gate('Puerta del Pescado', PU, [580, 210], ['2 Crónicas 33:14', 'Nehemías 3:3', 'Nehemías 13:16', 'Sofonías 1:10']),
  gate('Puerta de las Ovejas', PU, [833, 256], ['Nehemías 3:1, 32', 'Nehemías 12:39', 'Juan 5:2'], { note: 'Quizás la Puerta de Benjamín (Jeremías 37:13; 38:7).' }),
  gate('Puerta de la Guardia', PU, [903, 305], ['Nehemías 12:39']),
];
eras.push({
  id: 'ezequias-manases', name: 'Jerusalén de Ezequías y Manasés', from: -732, until: -607,
  note: 'Perspicacia fecha a Ezequías en 745-717 a.E.C. y el ataque de Senaquerib en 732 (no hacia 700). Ezequías hizo el muro de afuera del «segundo barrio» por el oeste hasta la Puerta del Pescado (línea de puntos); Manasés (716-662) añadió el muro de rayas por el norte, el noreste y el este, «al oeste de Guihón». El túnel a Siloam puede ser anterior. Anillo completo del mapa «Puertas de Jerusalén».',
  walls: ring(PU, puRing),
  inner_walls: [
    { name: 'Antiguo muro del norte', path: ring(PU, puOldNorthWall) },
    { name: 'Muro de Ezequías (oeste del segundo barrio)', path: ring(PU, puHezekiahWall), from: -732 },
    { name: 'Muro de Manasés (norte y este)', path: ring(PU, puManassehWall), from: -680, note: 'fecha aproximada, después de su vuelta de Babilonia' },
    { name: 'Antiguo muro occidental de la Ciudad de David', path: ring(PU, puDavidWest) },
  ],
  gates: [...fullGates],
  buildings: [
    ...divTemple,
    ...eras[2].buildings.filter(x => ['muro-ancho', 'torre-contrafuerte'].includes(x.id)),
    b({ id: 'torre-hananel', name: 'Torre de Hananel', ...ll(PU([700, 212])), w_m: 10, d_m: 10, h_m: 16, yaw_deg: 0, description: 'Torre del muro norte.', refs: ['Jeremías 31:38', 'Zacarías 14:10', 'Nehemías 3:1'], images: [I.puMap] }),
    b({ id: 'torre-meah', name: 'Torre de Meah', ...ll(PU([755, 210])), w_m: 10, d_m: 10, h_m: 16, yaw_deg: 0, description: 'Torre del muro norte, cerca de la Puerta de las Ovejas. «Meah» = «Centenar».', refs: ['Nehemías 3:1', 'Nehemías 12:39'], images: [I.puMap] }),
    b({ id: 'torre-hornos', name: 'Torre de los Hornos de Cocer', ...ll(PU([240, 497])), w_m: 10, d_m: 10, h_m: 16, yaw_deg: 0, description: 'En la esquina noroeste, junto a la Puerta de la Esquina; quizás una de las torres de Uzías; quizás por los panaderos de la zona.', refs: ['Nehemías 3:11', 'Nehemías 12:38', '2 Crónicas 26:9', 'Perspicacia «Torre»'], images: [I.puMap] }),
    b({ id: 'segundo-barrio', name: 'Segundo barrio', ...ll(PU([600, 370])), w_m: dist(PU([495, 370]), PU([735, 370])), d_m: dist(PU([600, 211]), PU([600, 452])), h_m: 0, yaw_deg: 0, district: true,
      description: 'Barrio nuevo al oeste y noroeste del templo, dentro de los muros de Ezequías y Manasés. Casas, el mercado de pescado cerca de la puerta del mismo nombre.', refs: ['2 Reyes 22:14', 'Sofonías 1:10', 'Perspicacia «Jerusalén», «Puerta»'], images: [I.puMap] }),
    b({ id: 'patio-guardia', name: 'Patio de la Guardia y Casa del Rey', approx: 'solo por el texto', ...ll(PU([860, 650])), w_m: 30, d_m: 30, h_m: 8, yaw_deg: 90, description: 'Patio unido a la casa del rey, cerca de la torre que sale, en el lado este (Ofel); allí estuvo preso Jeremías.', refs: ['Jeremías 32:2', 'Jeremías 38:28', 'Nehemías 3:25'], images: [] }),
  ],
  water: [
    { id: 'tunel-ezequias', name: 'Túnel de Ezequías (conducto de Siloam)', path: ring(GH, ghTunnel), description: 'Túnel excavado en la roca desde Guihón hasta el estanque de Siloam, en el lado oeste de la Ciudad de David: unos 533 m de largo, 1,8 m de alto de media, a veces solo 50 cm de ancho; lo cavaron dos equipos desde los dos extremos (inscripción de Siloam). En el mapa el trazado es esquemático (mide unos 440 m).', refs: ['2 Reyes 20:20', '2 Crónicas 32:30', 'Perspicacia «Guihón»'] },
    { id: 'estanque-siloam', name: 'Estanque de Siloam (de Ezequías, Birket Silwan)', point: GH([414, 1292]), description: 'Estanque al final del túnel, en el límite suroeste de la Ciudad de David.', refs: ['Perspicacia «Estanque»'] },
    ...eras[1].water.filter(w => w.id !== 'tunel-del-agua'),
    { id: 'estanque-rey', name: 'Estanque del Rey (?)', approx: true, point: PU([735, 1020]), description: 'Quizás entre la Puerta de los Montones de Ceniza y la de la Fuente, junto al Jardín del Rey.', refs: ['Nehemías 2:14', 'Perspicacia «Estanque»'] },
  ],
  extras: [
    { id: 'jardin-rey', name: 'Jardín del Rey', polygon: ring(PU, [[708, 1022], [742, 966], [752, 972], [718, 1028]]), refs: ['2 Reyes 25:4', 'Nehemías 3:15', 'Jeremías 52:7'], note: 'Junto al «muro doble» por donde huyó Sedequías.' },
  ],
  houses: {
    description: 'Ciudad densa, ya en las dos colinas. La ilustración de Perspicacia del representante de Senaquerib ante Jerusalén muestra murallas altas de sillares claros con torres cuadradas y almenas escalonadas. Casas de piedra con techo plano. Calle de los panaderos (Jeremías 37:21).',
    images: [I.hezWall, I.burn607, I.roofs],
  },
});

// (d) destroyed
eras.push({
  id: 'destruida', name: 'Jerusalén destruida por Babilonia', from: -607, until: -455,
  note: 'El 9 de Tamuz de 607 a.E.C. se abrió brecha; el 10 de Ab Nebuzaradán quemó el templo, el palacio y las casas grandes y derribó los muros. 70 años de desolación. En 537 vuelven los judíos y levantan el altar; en 536 ponen los cimientos del templo; se termina en 515. Los muros siguen derribados hasta 455. Mismo anillo que la era anterior, pero en ruinas (state: "razed").',
  state: 'razed',
  walls: ring(PU, puRing),
  inner_walls: [],
  gates: fullGates.map(g => ({ ...g, state: 'quemada' })),
  buildings: [
    b({ id: 'ruinas-templo', name: 'Ruinas del templo de Salomón', until: -537, ...ll(T), w_m: 22, d_m: 37, h_m: 3, yaw_deg: TEMPLE_YAW, description: 'Escombros quemados de la casa y los patios.', refs: ['2 Reyes 25:9, 13-17', 'Jeremías 52:13'], images: [I.burn607] }),
    b({ id: 'altar-retorno', name: 'Altar reconstruido', from: -537, ...ll(ax(30, 0)), w_m: 9, d_m: 9, h_m: 4, yaw_deg: TEMPLE_YAW, description: 'Altar de piedras levantado en el séptimo mes de 537, en su antiguo lugar.', refs: ['Esdras 3:1-3'], images: [] }),
    b({ id: 'templo-zorobabel', name: 'Templo de Zorobabel', from: -515, ...ll(T), w_m: cod(60), d_m: cod(60) + 10, h_m: cod(60), yaw_deg: TEMPLE_YAW,
      description: 'Cimientos en 536, terminado en marzo de 515. El decreto de Ciro: 60 codos de alto y 60 de ancho (27 m), con tres hileras de piedras grandes y una hilera de maderas; largo no dado. Mucho menos glorioso que el de Salomón; sin arca. Comedores y almacenes alrededor.', refs: ['Esdras 3:8-13', 'Esdras 6:3, 4, 15', 'Hageo 2:3', 'Perspicacia «Templo»'], images: [] }),
  ],
  water: [],
  houses: { description: 'Casas quemadas y derrumbadas; a partir de 537 algunas casas nuevas («casas con paneles», Hageo 1:4), pero la ciudad sigue casi vacía.', images: [I.burn607] },
});

// (e) Nehemiah
const nehGates = [
  ...fullGates.map(g => ({ ...g })),
];
eras.push({
  id: 'nehemias', name: 'Jerusalén de Nehemías', from: -455, until: -37,
  note: 'En 455 a.E.C. el muro y sus puertas se reconstruyen en 52 días. Nehemías 3 empieza en la Puerta de las Ovejas y da la vuelta hacia el oeste; Nehemías 12 describe dos coros que salen (al parecer) de la Puerta del Valle en direcciones opuestas y se juntan en el templo. Anillo del mapa «Puertas de Jerusalén» de Perspicacia, hecho para esta época. Los cambios de los asmoneos (siglos II-I a.E.C.) no se modelan.',
  walls: ring(PU, puRing),
  inner_walls: [{ name: 'Antiguo muro del norte', path: ring(PU, puOldNorthWall) }],
  gates: nehGates,
  nehemiah3_order: ['Puerta de las Ovejas', 'Torre de Meah', 'Torre de Hananel', 'Puerta del Pescado', 'Puerta de la Ciudad Vieja', 'Muro Ancho', 'Torre de los Hornos de Cocer', 'Puerta del Valle', 'Puerta de los Montones de Ceniza (1.000 codos más allá)', 'Puerta de la Fuente', 'Estanque del Canal, Jardín del Rey, Escalera de la Ciudad de David', 'Sepulcros de David, estanque hecho, Casa de los Poderosos', 'Contrafuerte / ángulo', 'Torre que sale de la Casa del Rey, Patio de la Guardia', 'Ofel', 'Puerta del Agua', 'Puerta de los Caballos', 'Puerta Oriental (del templo)', 'Puerta de la Inspección', 'Cámara del techo de la esquina', 'Puerta de las Ovejas'],
  buildings: [
    b({ id: 'templo-zorobabel', name: 'Templo de Zorobabel', ...ll(T), w_m: cod(60), d_m: cod(60) + 10, h_m: cod(60), yaw_deg: TEMPLE_YAW, description: 'Ver era anterior. En el patio, el altar de piedra.', refs: ['Esdras 6:3, 4'], images: [] }),
    b({ id: 'castillo', name: 'Castillo de la casa (fortaleza del templo)', ...ll(PU([727, 232])), w_m: size(PU, [697, 216, 757, 248])[0], d_m: size(PU, [697, 216, 757, 248])[1], h_m: 14, yaw_deg: 180,
      description: 'Fortaleza al norte del templo, entre la Torre de Hananel y la de Meah; Nehemías pidió madera para sus puertas. Más tarde, en el mismo lugar, la Fortaleza Antonia.', refs: ['Nehemías 2:8', 'Nehemías 7:2', 'Perspicacia «Antonia, Fortaleza»'], images: [I.puMap] }),
    b({ id: 'recinto-templo', name: 'Recinto del templo', ...ll(PU([790, 407])), w_m: size(PU, [735, 365, 845, 448])[1], d_m: size(PU, [735, 365, 845, 448])[0], h_m: 3, yaw_deg: TEMPLE_YAW, description: 'Patios del templo como los dibuja el mapa (muy aproximado).', refs: ['Mapa it-2 pág. 759'], images: [I.puMap] }),
    ...eras[3].buildings.filter(x => ['torre-hananel', 'torre-meah', 'torre-hornos', 'muro-ancho', 'torre-contrafuerte', 'patio-guardia', 'segundo-barrio'].includes(x.id)),
    b({ id: 'plaza-agua', name: 'Plaza pública delante de la Puerta del Agua', polygon: ring(PU, [[768, 683], [812, 690], [800, 748], [780, 747]]), ...ll(PU([790, 715])), w_m: 40, d_m: 60, h_m: 0, yaw_deg: 90, description: 'Allí Esdras leyó la Ley desde una plataforma de madera; luego se hicieron cabañas para la fiesta.', refs: ['Nehemías 8:1-4, 16'], images: [I.puMap] }),
    b({ id: 'plaza-efrain', name: 'Plaza pública de la Puerta de Efraín', polygon: ring(PU, [[385, 520], [418, 520], [418, 547], [385, 547]]), ...ll(PU([401, 533])), w_m: 45, d_m: 40, h_m: 0, yaw_deg: 0, description: 'Plaza donde se levantaron cabañas.', refs: ['Nehemías 8:16'], images: [I.puMap] }),
  ],
  water: eras[3].water,
  extras: eras[3].extras,
  houses: {
    description: 'Ciudad «ancha y grande» pero con pocas casas edificadas (Nehemías 7:4). Muros y torres de bloques de piedra caliza grandes y escuadrados, de color arena, con almenas (ilustraciones de lfb 67 y wcg 40, con andamios de madera, sogas y poleas mientras se construye). Casas de piedra con techo plano; cabañas en las azoteas en la fiesta (Nehemías 8:16).',
    images: [I.neh2, I.neh1],
  },
});

// (f) first century, snapshot of 33 E.C.
const H = (p) => FC(p);
const lerp = (p, q, t) => [+(p[0] + (q[0] - p[0]) * t).toFixed(5), +(p[1] + (q[1] - p[1]) * t).toFixed(5)];
// the FC fit leaves 20-35 m between its platform and the real one; snap the ring's
// platform vertices to the real Temple Mount so there is only one east wall
function fcRingSnapped() {
  const snap = { '911,655': lerp(R.tmNW, R.tmNE, 0.33), '1088,646': R.tmNE, '1110,750': lerp(R.tmNE, R.tmSE, 0.26), '1125,1040': R.tmSE };
  return fcRing.map(p => snap[p.join(',')] || FC(p));
}
const fcFirstNorthSnapped = () => [...ring(FC, fcFirstWallNorth.slice(0, -1)), lerp(R.tmNW, R.tmSW, 0.68)];
eras.push({
  id: 'siglo-primero', name: 'Jerusalén en el siglo primero (año 33)', from: -37, until: 70,
  note: 'Herodes controla Jerusalén desde 37/36 a.E.C. y empieza a reedificar el templo en el año 18 de su reinado (el santuario en 18 meses; los patios siguen hasta unos 6 años antes de 70). Instantánea de 33 E.C.: dos muros; el estanque de Betzata queda fuera. El tercer muro (Herodes Agripa I, c. 41-44 E.C.) va como muro aparte con from: 41. Destruida por Tito en 70 E.C.; solo quedaron las torres del palacio de Herodes y parte del muro occidental. Muros según el mapa de Perspicacia «La Jerusalén del primer siglo» (it-2 pág. 542), comparado con TNM B12.',
  walls: fcRingSnapped(),
  inner_walls: [
    { name: 'Primer muro, tramo norte (separa la ciudad alta del segundo barrio)', path: fcFirstNorthSnapped() },
    { name: 'Muro interior junto al Tiropeón (entre ciudad alta y baja)', path: ring(FC, fcTyropoeonWall) },
    { name: 'Tercer muro (Herodes Agripa I)', from: 41, path: [...ring(FC, fcThirdWallWest).reverse(), ...ring(FC, fcThirdWall).slice(1)], note: 'empezado c. 41-44 E.C.; parte del trazado está fuera del recuadro del mapa' },
  ],
  gates: [
    gate('Puerta del segundo muro (noroeste)', FC, [578, 481], ['Mapa it-2 pág. 542']),
    gate('Puerta de Genat (del Jardín) (?)', FC, [458, 952], ['Perspicacia «Puerta» (Josefo)', 'Mapa it-2 pág. 542'], { note: 'Perspicacia la relaciona con la antigua Puerta de Efraín.' }),
    gate('Puerta del primer muro norte', FC, [644, 965], ['Mapa it-2 pág. 542']),
    gate('Puerta de los esenios (?)', FC, [390, 1572], ['Perspicacia «Puerta» (Josefo)'], { note: 'En o cerca de la antigua Puerta del Valle.' }),
    gate('Puerta sur (cerca de la antigua de los Montones de Ceniza)', FC, [835, 1665], ['Mapa it-2 pág. 542']),
    gate('Puerta sureste (cerca de la antigua de la Fuente)', FC, [918, 1562], ['Mapa it-2 pág. 542']),
    gate('Puertas de Julda (doble)', null, null, ['Perspicacia «Puerta» (Misná)'], { lat: 31.77588, lon: 35.23548, temple: true }),
    gate('Puertas de Julda (triple)', null, null, ['Perspicacia «Puerta» (Misná)'], { lat: 31.77597, lon: 35.23608, temple: true }),
    gate('Puerta del Arco de Robinson (escalera al Tiropeón)', null, null, ['Perspicacia «Puerta» (Josefo)'], { lat: 31.77582, lon: 35.23459, temple: true }),
    gate('Puerta de Barclay', null, null, ['Perspicacia «Puerta»'], { lat: 31.77625, lon: 35.23450, temple: true }),
    gate('Puerta del Arco de Wilson (puente sobre el Tiropeón)', null, null, ['Perspicacia «Puerta», «Jerusalén»'], { lat: 31.77707, lon: 35.23432, temple: true, note: 'Quizás la de Coponio.' }),
    gate('Puerta de Warren', null, null, ['Perspicacia «Puerta»'], { lat: 31.77840, lon: 35.23400, temple: true }),
    gate('Puerta de Tadi (norte)', null, null, ['Perspicacia «Puerta» (Misná)'], { lat: 31.78022, lon: 35.23560, temple: true, approx: 'posición en el muro norte inventada' }),
    gate('Puerta oriental del monte del templo', null, null, ['Perspicacia «Puerta» (Misná)'], { lat: 31.77896, lon: 35.23709, temple: true, note: 'En el sitio de la actual Puerta Dorada (tradición).' }),
  ].map(g => g.lat === undefined && g.lon === undefined ? g : g),
  buildings: [
    b({ id: 'monte-templo', name: 'Monte del templo (explanada de Herodes) y Patio de los Gentiles', ...ll(mid(mid(R.tmNW, R.tmSE), mid(R.tmNE, R.tmSW))), polygon: [R.tmNW, R.tmNE, R.tmSE, R.tmSW], w_m: 485, d_m: 280, h_m: 30, yaw_deg: TEMPLE_YAW,
      description: 'Plataforma enorme de piedra que Herodes duplicó en tamaño con muros de contención. Sillares gigantes de piedra caliza clara con el borde rebajado; las hiladas de abajo del Muro de las Lamentaciones son de Herodes, de unos 90 cm de alto cada una. Encima, el Patio de los Gentiles: gran explanada enlosada abierta, rodeada de pórticos (columnatas) por los cuatro lados. Medidas reales del monte (no de la Misná, que da 500 × 500 codos). Altura del muro sobre el valle: muy variable; 30 m es una media para el sur.', refs: ['Juan 2:20', 'Perspicacia «Templo», «Jerusalén»', 'TNM apéndice B11'], images: [I.b11, I.portico, I.pinnacle, I.stones] }),
    b({ id: 'portico-real', name: 'Pórtico Real (Columnata real)', ...ll(off(mid(R.tmSW, R.tmSE), 0, 18)), w_m: 280, d_m: 32, h_m: 30, yaw_deg: turned(bearing(R.tmSW, R.tmSE), 270),
      description: 'Sala larga en todo el lado sur: cuatro filas de columnas corintias (162), tres naves, la del centro más alta, con techo a dos aguas de tejas rojizas (así en B11 y en las animaciones). Columnas tan gruesas que tres hombres con los brazos abiertos apenas las rodeaban. Debajo, en el muro sur, las Puertas de Julda con grandes escalinatas.', refs: ['Perspicacia «Templo»', 'TNM apéndice B11 (núm. 10)'], images: [I.b11, I.portico, I.pinnacle] }),
    b({ id: 'portico-salomon', name: 'Pórtico (Columnata) de Salomón', ...ll(off(mid(R.tmNE, R.tmSE), -10, 0)), w_m: 460, d_m: 15, h_m: 12, yaw_deg: turned(bearing(R.tmSE, R.tmNE), 270),
      description: 'Corredor ancho y cubierto en todo el lado este del Patio de los Gentiles: dos pasillos con hileras de columnas de mármol y techo plano de cedro. Allí Jesús caminaba en invierno y se reunían los primeros cristianos.', refs: ['Juan 10:22-24', 'Hechos 3:11', 'Hechos 5:12', 'Perspicacia «Columnata de Salomón»', 'TNM apéndice B11 (núm. 11)'], images: [I.portico, I.b11] }),
    b({ id: 'porticos-norte-oeste', name: 'Pórticos del norte y del oeste', ...ll(off(mid(R.tmNW, R.tmSW), 10, 0)), w_m: 470, d_m: 15, h_m: 10, yaw_deg: turned(bearing(R.tmSW, R.tmNW), 90),
      description: 'Columnatas más sencillas en los lados oeste y norte (aquí el del oeste; el del norte corre a lo largo del muro norte).', refs: ['Perspicacia «Templo»'], images: [I.b11] }),
    b({ id: 'soreg', name: 'Barrera (Soreg)', ...ll(ax(41, 0)), w_m: 100, d_m: 175, h_m: cod(3), yaw_deg: TEMPLE_YAW,
      description: 'Muro bajo de 3 codos (1,3 m), de celosía de piedra, alrededor de los patios interiores, con aberturas y losas con la advertencia en griego y latín para los no judíos. Medidas de planta aproximadas.', refs: ['Efesios 2:14', 'Hechos 21:28, 29', 'Perspicacia «Templo»', 'TNM apéndice B11 (núm. 9)'], images: [I.soreg] }),
    b({ id: 'patio-mujeres', name: 'Patio de las Mujeres', ...ll(ax(83, 0)), w_m: 60, d_m: 60, h_m: 12, yaw_deg: TEMPLE_YAW,
      description: 'Patio cuadrado 14 escalones más arriba, con un edificio-almacén en cada esquina (plano B11) y las 13 arcas de la tesorería con forma de trompeta. Entrada del este: probablemente la Puerta Hermosa (Hechos 3:2), de bronce de Corinto, 50 codos de alto según Josefo. Al oeste, 15 grandes escalones semicirculares suben a la puerta del Patio de Israel. Medidas de planta aproximadas (según el plano B11).', refs: ['Marcos 12:41-44', 'Hechos 3:2', 'Perspicacia «Templo», «Puerta»', 'TNM apéndice B11 (núm. 7)'], images: [I.b11, I.entrance, I.templeCourts] }),
    b({ id: 'patios-israel-sacerdotes', name: 'Patio de Israel y Patio de los Sacerdotes', ...ll(ax(11, 0)), w_m: 60, d_m: 83, h_m: 14, yaw_deg: TEMPLE_YAW,
      description: 'Patio interior rodeado de un muro alto con almacenes y puertas-torre (tres al norte, tres al sur en B11). La franja del este es el Patio de Israel (hombres limpios); dentro, el Patio de los Sacerdotes con el altar de piedras no labradas (32 × 32 codos según la Misná), la rampa y el mar fundido. Medidas aproximadas.', refs: ['Perspicacia «Templo»', 'TNM apéndice B11 (núms. 3-6)'], images: [I.b11, I.entrance] }),
    b({ id: 'altar-herodes', name: 'Altar de la ofrenda quemada', ...ll(ax(35, 0)), w_m: 14.2, d_m: 14.2, h_m: 7, yaw_deg: TEMPLE_YAW, description: 'De piedras no labradas, base de 32 × 32 codos (Misná; Josefo dice que era mayor), con rampa (al sur).', refs: ['Perspicacia «Templo», «Altar»'], images: [I.entrance] }),
    b({ id: 'santuario-herodes', name: 'Santuario (templo de Herodes)', ...ll(T), w_m: 44, d_m: 44, h_m: 44, yaw_deg: TEMPLE_YAW,
      description: 'Casa de piedra blanca con la fachada del este más ancha que el resto (alas de 20 codos a cada lado), recubierta de oro y deslumbrante al amanecer. Puertas de oro de 55 × 16 codos (24,5 × 7,1 m). Suelo 12 escalones sobre el Patio de los Sacerdotes. Santo de 40 × 20 codos, Santísimo de 20 × 20 tras una cortina gruesa; cuartos laterales y piso superior. Altura: «algunas fuentes» dicen 15 pisos; aquí 100 codos (44 m), como el ancho de la fachada (cifra de Josefo, no de JW).', refs: ['Mateo 27:51', 'Lucas 1:9', 'Perspicacia «Templo»', 'nwtsty «Entrada al templo de Herodes»'], images: [I.entrance, I.b11, I.herodDiag], note: 'Los mapas JW lo dibujan unos 90 m al norte (it-2 pág. 542) o al este (B12) de la Cúpula de la Roca; aquí se deja en el mismo sitio que el de Salomón.' }),
    b({ id: 'antonia', name: 'Fortaleza Antonia', ...ll(FC([852, 625])), w_m: size(FC, [795, 595, 908, 657])[0], d_m: size(FC, [795, 595, 908, 657])[1], h_m: 18, yaw_deg: 180,
      description: 'Cuartel romano en la esquina noroeste del monte del templo, sobre una roca de 50 codos (22 m). Murallas de más de 40 codos (18 m), torres en las cuatro esquinas: tres de 50 codos (22 m) y la del sureste de 70 codos (31 m), que dominaba el templo. Probablemente con patio central; dentro, habitaciones, baños y alojamiento. Escaleras bajaban al patio del templo (Pablo habló desde ellas). Antes, el castillo de Nehemías / la Baris.', refs: ['Hechos 21:31-40', 'Hechos 23:10, 16', 'Perspicacia «Antonia, Fortaleza»', 'TNM apéndice B11 (núm. 12)'], images: [I.b11, I.fcMap] }),
    b({ id: 'palacio-herodes', name: 'Palacio de Herodes (residencia del gobernador)', ...ll(FC([383, 1175])), polygon: ring(FC, [[380, 975], [420, 975], [420, 1300], [330, 1300], [343, 1060], [350, 1020]]), w_m: size(FC, [345, 1050, 420, 1300])[1], d_m: size(FC, [345, 975, 420, 1300])[0], h_m: 13, yaw_deg: 90,
      description: 'Palacio fortificado en el ángulo noroeste de la ciudad alta: murallas de 30 codos (13 m) con torres a distancias iguales; dentro, peristilos (patios con columnas), arboledas, salones lujosos con oro, plata y mármol, y dormitorios para cien huéspedes. Allí Pilato juzgó a Jesús (residencia del gobernador; El Empedrado, Gábbatha, delante).', refs: ['Mateo 27:2, 27', 'Juan 18:28', 'Juan 19:13', 'Perspicacia «Palacio del gobernador», «Jerusalén»', 'TNM B12 (núm. 3)'], images: [I.fcMap, I.b12] }),
    b({ id: 'torre-fasael', name: 'Torre de Fasael', ...ll(FC([418, 990])), w_m: 18, d_m: 18, h_m: 40, yaw_deg: 0, description: 'Una de las tres torres de Herodes en la esquina noroeste del palacio; su base sigue en la llamada Torre de David. Torres macizas de sillares, cuadradas.', refs: ['Perspicacia «Torre», «Jerusalén»'], images: [I.fcMap] }),
    b({ id: 'torre-herodes-2', name: 'Segunda torre de Herodes', ...ll(FC([382, 990])), w_m: 15, d_m: 15, h_m: 35, yaw_deg: 0, description: 'Torre del palacio (Perspicacia no da su nombre).', refs: ['Perspicacia «Torre»'], images: [I.fcMap] }),
    b({ id: 'torre-herodes-3', name: 'Tercera torre de Herodes', ...ll(FC([418, 1020])), w_m: 12, d_m: 12, h_m: 30, yaw_deg: 0, description: 'Torre del palacio (Perspicacia no da su nombre).', refs: ['Perspicacia «Torre»'], images: [I.fcMap] }),
    b({ id: 'sanedrin', name: 'Salón del Sanedrín (?)', ...ll(FC([846, 972])), w_m: 18, d_m: 25, h_m: 10, yaw_deg: 90, description: 'Sala con muros de grandes sillares y tres filas de asientos de piedra en semicírculo para 71 miembros; dos mesas de secretarios. Ubicación dudosa, junto al muro oeste del templo.', refs: ['Lucas 22:66', 'Hechos 4:15', 'Hechos 22:30', 'nwtsty «El Sanedrín»'], images: [I.sanhedrin] }),
    b({ id: 'palacio-antipas', name: 'Palacio usado por Herodes Antipas (?)', ...ll(B12([325.4, 981.25])), w_m: 30, d_m: 30, h_m: 12, yaw_deg: 90, description: 'Ubicación dudosa (B12).', refs: ['Lucas 23:7', 'TNM B12 (núm. 5)'], images: [I.b12] }),
    b({ id: 'casa-caifas', name: 'Casa de Caifás (?)', ...ll(B12([240, 1095.4])), w_m: 30, d_m: 30, h_m: 10, yaw_deg: 0, description: 'Casa grande del sumo sacerdote en la ciudad alta (ubicación dudosa): patio central con fuego, arcadas y galería alta con baranda (ilustración de lfb 89).', refs: ['Mateo 26:57, 58, 69', 'Juan 18:15-18', 'TNM B12 (núm. 4)'], images: [I.courtyard, I.b12] }),
    b({ id: 'golgota', name: 'Gólgota (?)', ...ll(off(FC([462, 880]), -40, 0)), note: 'B12 pone el punto justo fuera de la cara oeste del segundo muro; como el muro aquí sale del mapa de Perspicacia y el punto de B12 caía encima de él, se coloca unos 40 m al oeste de ese muro, a la misma altura.', w_m: 20, d_m: 20, h_m: 0, yaw_deg: 0, description: 'Fuera del muro, probablemente al norte/noroeste; cerca había un camino y una tumba nueva en un jardín. La Biblia no dice que fuera una colina. Ubicación dudosa (punto de B12).', refs: ['Mateo 27:33, 39', 'Juan 19:17, 20, 41', 'Hebreos 13:12', 'Perspicacia «Gólgotha»'], images: [I.b12] }),
  ],
  water: [
    { id: 'betzata', name: 'Estanque de Betzata', point: FC([995, 541]), w_m: 46, d_m: 92, description: 'Estanque doble de unos 46 × 92 m, dividido por un tabique de roca, con cinco pórticos: cuatro alrededor y uno en medio (la ilustración los pinta con columnas y techo de tejas rojas). Fuera del muro en 33 E.C., cerca de la Puerta de las Ovejas.', refs: ['Juan 5:2, 3', 'Perspicacia «Betzata»', 'nwtsty «Estanque de Betzata»'] },
    { id: 'siloam', name: 'Estanque de Siloam (siglo primero)', point: FC([873, 1597]), description: 'Estanque grande hallado en 2004, a menos de 100 m al sureste del pequeño Birket Silwan: escalones y descansos de piedra que bajan al agua por los lados. Recibe el agua de Guihón por el túnel.', refs: ['Juan 9:7', 'nwtsty «Estanque de Siloam»', 'Perspicacia «Estanque»'] },
    { id: 'tunel-ezequias', name: 'Túnel de Ezequías', path: ring(GH, ghTunnel), refs: ['Perspicacia «Guihón»'] },
    { id: 'acueducto', name: 'Acueducto', path: ring(FC, fcAqueduct), description: 'Acueducto que entraba al monte del templo por el puente del Arco de Wilson (trazado del mapa).', refs: ['Perspicacia «Jerusalén»', 'Mapa it-2 pág. 542'] },
  ],
  extras: [
    { id: 'getsemani', name: 'Jardín de Getsemaní (?)', point: B12([520, 875]), refs: ['Mateo 26:36', 'Juan 18:1', 'Perspicacia «Getsemaní»', 'TNM B12 (núm. 2)'] },
    { id: 'akeldama', name: 'Akéldama (?)', point: B12([362.5, 1247.5]), refs: ['Mateo 27:7, 8', 'Hechos 1:19', 'TNM B12 (núm. 10)'] },
    { id: 'ciudad-alta', name: 'Ciudad alta (casas ricas)', point: FC([480, 1300]) },
    { id: 'ciudad-baja', name: 'Ciudad baja', point: FC([860, 1400]) },
    { id: 'segundo-barrio-1', name: 'Segundo barrio (casas)', point: FC([560, 640]) },
  ],
  houses: {
    description: 'Una casa del siglo primero (nwtsty): adobes o piedras cortadas, paredes enlucidas, suelo de tierra apisonada o enlosado; techo de vigas sobre postes, cubiertas con cañas y ramas y una capa de tierra apisonada; escalera de mano por fuera en las casas pobres, escalera de piedra en las mejores. Casas de techo plano apiñadas, con pretiles, jarras, esteras, lino secándose, pérgolas con parras, hornos de barro en las azoteas. Algunas casas con cuarto de arriba (el aposento alto de la última cena y de Pentecostés). En la ciudad alta, casas grandes con patio central y galerías. Mercados en calles estrechas con toldos y puestos.',
    images: [I.house1, I.roofs, I.upper, I.market, I.courtyard],
  },
});

// Jericó (brief): JW gives no size or wall plan; this ring is a modelling choice
const JC = [31.8711, 35.4440];
const jRing = []; for (let i = 0; i < 24; i++) { const t = i / 24 * 2 * Math.PI, rot = 15 * Math.PI / 180; const a = 75 * Math.sin(t), n = 140 * Math.cos(t);
  const e2 = a * Math.cos(rot) + n * Math.sin(rot), n2 = -a * Math.sin(rot) + n * Math.cos(rot); jRing.push(off(JC, e2, n2)); }
const jerico = {
  note: 'Tell es-Sultan. Ningún texto JW da el tamaño ni el trazado del muro; solo que Jericó «no era tan grande», estaba «rodeada por una enorme muralla» alta, de adobe (en las tierras bajas) sobre base de piedra según las ilustraciones, con casas encima del muro. El anillo es una elipse de unos 300 × 150 m (tamaño típico de un tell así), elegida para el modelo: no es dato JW. Ver jericho.md para el resto.',
  year: -1473,
  walls: jRing,
  buildings: [
    b({ id: 'casa-rahab', name: 'Casa de Rahab (en el muro)', ...ll(off(JC, -76, 0)), w_m: 6, d_m: 8, h_m: 6, yaw_deg: 270, approx: 'lado elegido', description: 'Casa construida en el muro, con una ventana hacia fuera de la ciudad; azotea plana con tallos de lino secándose y escalera de mano. Se pone en el lado oeste porque los espías huyeron a la región montañosa (al oeste); la Biblia no dice qué lado. Es el único tramo de muro que queda en pie.', refs: ['Josué 2:6, 15, 16', 'Josué 6:22, 23', 'Perspicacia «Jericó», «Rahab», «Casa»'], images: [W + 'lfb/2020/305', W + 'lfb/2020/306'] }),
    b({ id: 'puerta-jerico', name: 'Puerta de la ciudad', approx: 'posición elegida', ...ll(off(JC, 70, -20)), w_m: 8, d_m: 15, h_m: 9, yaw_deg: 90, description: 'La puerta que se cerraba al anochecer (Josué 2:5, 7). Se pone hacia el este (camino del Jordán), sin fuente JW.', refs: ['Josué 2:5, 7'], images: [] }),
  ],
};

eras.unshift(...early);

// tidy gates without map points
// flat areas are not buildings: move them to extras so nothing extrudes them
const FLAT = new Set(['segundo-barrio', 'plaza-agua', 'plaza-efrain', 'golgota']);
for (const e of eras) { const flat = e.buildings.filter(x => FLAT.has(x.id)); e.buildings = e.buildings.filter(x => !FLAT.has(x.id));
  e.extras = [...(e.extras || []), ...flat.map(({ w_m, d_m, h_m, yaw_deg, lat, lon, ...x }) => ({ ...x, point: [lat, lon], w_m, d_m }))]; }
for (const e of eras) { e.gates = e.gates.map(g => { const { lat, lon, ...rest } = g; return { name: g.name, lat, lon, ...rest }; });
  for (const x of e.buildings) x.yaw_deg = +(((x.yaw_deg % 360) + 360) % 360).toFixed(1); }

const out = {
  about: 'Jerusalén por épocas, para el mapa 3D. Todas las posiciones son APROXIMADAS: salen de mapas esquemáticos de publicaciones JW, georreferenciados con puntos reales (ver jerusalem.md).',
  conventions: {
    coords: '[lat, lon] en grados WGS84, 5 decimales',
    years: 'enteros con signo: negativo = a.E.C., positivo = E.C. (como events.json)',
    walls: 'anillo exterior cerrado implícitamente (el último punto une con el primero), en sentido horario',
    inner_walls: 'polilíneas abiertas (muros interiores, más viejos o más nuevos)',
    yaw_deg: 'rumbo, en grados desde el norte en sentido horario, hacia donde mira el frente del edificio (su puerta principal o el lado abierto de un pórtico). w_m = medida a lo ancho del frente; d_m = fondo, de frente a atrás; h_m = altura. Una escalera o tramo de muro tiene el yaw a lo largo de su recorrido, así que su largo es d_m.',
    codo: '44,5 cm (el que usa Perspicacia para los templos)',
    from_until: 'en edificios y muros: años dentro de la era en que existe (si faltan, toda la era)',
    images: 'URL de wol.jw.org (solo como referencia, no copiar en la app)',
  },
  georef: Object.fromEntries(Object.entries({ DS, GH, PU, FC, B12 }).map(([k, g]) => [k, { m_per_px: g.mpp, residuals: g.res }])),
  eras,
  jerico,
};
// ---------- validation ----------
function inside(ring, [lat, lon]) { const P = ring.map(toM), [x, y] = toM([lat, lon]); let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [xi, yi] = P[i], [xj, yj] = P[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; }
function distToRing(ring, p) { const P = ring.map(toM), q = toM(p); let best = 1e9;
  for (let i = 0; i < P.length; i++) { const a = P[i], c = P[(i + 1) % P.length], dx = c[0] - a[0], dy = c[1] - a[1];
    const t = Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(a[0] + t * dx - q[0], a[1] + t * dy - q[1])); } return Math.round(best); }
const errs = [];
const E = id => eras.find(e => e.id === id);
const find = (e, id) => { const x = [...e.buildings, ...(e.extras || []), ...(e.water || [])].find(y => y.id === id); if (!x) { errs.push(`${e.id}: no ${id}`); return null; } return x.point || [x.lat, x.lon]; };
const expect = (e, id, want) => { const p = find(e, id); if (p && inside(e.walls, p) !== want) errs.push(`${e.id}: ${id} should be ${want ? 'inside' : 'outside'}`); };
const f1 = E('siglo-primero');
for (const id of ['golgota', 'betzata', 'getsemani', 'akeldama']) expect(f1, id, false);
for (const id of ['siloam', 'casa-caifas', 'palacio-antipas', 'sanedrin']) expect(f1, id, true);
for (const id of ['salem', 'jebus', 'ciudad-de-david', 'salomon', 'ezequias-manases']) if (inside(E(id).walls, R.gihon)) errs.push(`${id}: Guihón inside`);
if (!inside(E('ezequias-manases').walls, R.silwan)) errs.push('ezequias-manases: Birket Silwan outside');
for (const e of eras) {
  for (const g of e.gates) { if (!Number.isFinite(g.lat) || !Number.isFinite(g.lon)) errs.push(`${e.id}: gate ${g.name} no coords`);
    else if (!g.temple) { const d = distToRing(e.walls, [g.lat, g.lon]); const inner = (e.inner_walls || []).some(w => distToRing(w.path, [g.lat, g.lon]) < 15); if (d > 15 && !inner) errs.push(`${e.id}: gate ${g.name} ${d} m from ring`); } }
  for (const x of e.buildings) for (const k of ['id', 'name', 'lat', 'lon', 'w_m', 'd_m', 'h_m', 'yaw_deg', 'description', 'refs', 'images']) if (x[k] === undefined || x[k] === null || (typeof x[k] === 'number' && !Number.isFinite(x[k]))) errs.push(`${e.id}: ${x.id} missing ${k}`);
}
console.log(errs.length ? 'VALIDATION:\n' + errs.join('\n') : 'validation ok');

fs.writeFileSync(new URL('../../jerusalem.json', import.meta.url), JSON.stringify(out, null, 1));
console.log('eras', eras.map(e => `${e.id}: walls ${e.walls.length} pts, gates ${e.gates.length}, buildings ${e.buildings.length}`).join('\n'));
