// What a town without a researched plan is like in a year: how large, whether
// it has walls, how many gates, how its streets run. Shared by
// scripts/build-towns.mjs (which fits each town's outline to the ground, in
// src/data/towns.json "sites") and towns.ts (which builds it).
//
// Sources (~/trivia-research-cache/research/jerusalem-early.md):
// - Perspicacia «Fortificaciones»: the towns of the Bible lands usually
//   covered "very few hectares"; the capitals of Egypt, Assyria, Babylon,
//   Persia and Rome were exceptionally large.
// - Perspicacia «Ciudad»: towns stood on high places, except on coasts and
//   rivers; cities had walls and gates, villages ("aldeas", "pueblos
//   dependientes") had none, out in the open country (Levítico 25:29-34).
//   Inside the gate, the open market square (Génesis 23:10; Nehemías 8:1).
// - Perspicacia «Calle»: streets mostly narrow and winding; some wide ways in
//   the great cities.
// - The Canaanite towns of the patriarchs had gates (Génesis 19:1; 23:10;
//   34:20), and the spies saw cities "fortified up to the heavens"
//   (Números 13:28): walls from the first years on the map.
//
// The hectares are modelling choices, not JW figures: typical sizes of the
// mounds (tells) and walled areas of each kind of town. The great capitals
// are drawn as their walled core, at most 100 ha, so a year's towns stay
// buildable at once (Babilonia's walls enclosed several times more).

/** The three ages a generated town is drawn in. */
export const PHASES = ["early", "kingdom", "classical"];

/** The age of a year: before the kings (to 1070 a.E.C.), the kings to Alejandro, then Greece and Rome. */
export function phaseOf(year) {
  return year < -1070 ? "early" : year < -332 ? "kingdom" : "classical";
}

// Hectares in each age [early, kingdom, classical]; null: the town is not
// drawn generated then (or not yet founded: places.json's `from` decides).
const HA = {
  // Mesopotamia and Egypt.
  ur: [50, 50, 50], // the walled oval of Ur, about 1 km by 700 m
  haran: [15, 15, 15],
  babilonia: [100, 100, 100], // the core: drawn at most 100 ha
  ninive: [60, 100, null], // Senaquerib's capital at its largest; fallen in 632
  rameses: [60, 60, 60], // a store city of Faraón (Éxodo 1:11)
  // The land of Canaan and Israel.
  siquem: [6, 6, 4],
  betel: [3, 3, 3],
  hebron: [5, 5, 6],
  guerar: [6, 5, 4], // Abimelec's town in the land of the Philistines (Génesis 20:1; 26:1)
  "beer-seba": [1.5, 1.5, 2],
  jerusalen: [4, 20, 80], // only where the research has no plan
  penuel: [1.5, 1.5, 1.5],
  belen: [1.5, 2, 3],
  dotan: [3, 3, 2],
  cades: [1.5, 1.5, 1.5],
  jerico: [3, 3, 6],
  hai: [3, null, null],
  sodoma: [6, null, null],
  nazaret: [1.5, 1.5, 1.5],
  cana: [2, 2, 2],
  capernaum: [5, 5, 5],
  betania: [1.5, 1.5, 1.5],
  // The Gospels' towns: Galilean villages and fishing towns, without walls.
  betsaida: [null, null, 2],
  corazin: [null, null, 2],
  magadan: [null, null, 2],
  nain: [null, null, 1.5],
  sicar: [null, null, 1.5],
  emaus: [null, null, 1.5],
  lida: [2, 3, 4],
  "cesarea-filipo": [null, null, 15], // enlarged by the tetrarch Filipo
  madian: [1, 1, 1], // herders' tents
  // Gabaón, "a great city, like one of the royal cities" (Josué 10:2): the
  // mound of el-Jib. Siló, a small hill town, smaller after the Ark was taken
  // (1 Samuel 4; Jeremías 7:12). Jezreel: a village, then Acab's royal town
  // (1 Reyes 21:1). Jope: a harbour, larger in Roman times.
  gabaon: [6, 6, 4],
  silo: [3, 2, 1.5],
  azeca: [5, 5, 3],
  maqueda: [3, 3, 2],
  jezreel: [1.5, 4.5, 1.5],
  jope: [4, 4, 10],
  // Judges, kings and prophets (plans/places-assessment.md, Tier 1).
  samaria: [null, 20, 15], // Omrí's capital from about 945 a.E.C. (1 Reyes 16:24)
  hazor: [60, 10, 5], // the chief city of northern Canaan (Josué 11:10), then a royal fort
  meguido: [6, 6, 5],
  dan: [15, 20, 10],
  lakis: [12, 12, 8],
  mizpa: [3, 3, 3],
  "rama-samuel": [2, 2, 2],
  guibea: [2, 3, 2],
  "quiryat-jearim": [3, 3, 3],
  "bet-semes": [3, 3, 2],
  afec: [10, 6, 6],
  "en-dor": [2, 2, 2],
  gaza: [20, 20, 30],
  asdod: [10, 15, 20],
  gat: [30, 30, 5],
  adulam: [3, 3, 2],
  "en-guedi": [1.5, 1.5, 1.5],
  ziclag: [2, 2, 2],
  mahanaim: [3, 3, 3],
  sucot: [2, 2, 2],
  hesbon: [3, 5, 8], // Sehón's capital; the early size is a guess (nothing Canaanite found, Perspicacia)
  edrei: [8, 8, 8], // Og's city
  // Guesses in the table's scale, from what the texts say of each.
  arad: [9, 2, 1],
  guezer: [12, 12, 5],
  ofra: [2, 2, 2],
  zora: [2, 2, 1.5],
  ecron: [18, 16, 4],
  micmash: [1.5, 2, 2],
  nob: [1, 1, 1],
  "jabes-galaad": [3, 3, 2],
  "bet-san": [5, 6, 50],
  raba: [8, 15, 50],
  tirza: [5, 5, 2],
  "abel-mehola": [2, 2, 1.5],
  "ramot-galaad": [3, 5, 3],
  "rama-benjamin": [1.5, 2, 2],
  tecoa: [1.5, 2, 2],
  anatot: [1.5, 1.5, 1.5],
  zoar: [2, 2, 3],
  tiberiades: [null, null, 30],
  betfague: [null, null, 1],
  on: [60, 60, 30],
  menfis: [100, 100, 100],
  tahpanhes: [null, 12, 12],
  ecbatana: [null, 60, 60],
  hierapolis: [null, null, 50],
  cirene: [null, 50, 70],
  // Tier 3 of the assessment. Guesses too, but Cálah: 358 ha (Perspicacia «Cálah»), drawn at most 100.
  timna: [3, 3, 2],
  queila: [3, 3, 2],
  zif: [2, 2.5, 2], // walled by Rehoboam (2 Crónicas 11:8)
  maon: [2, 2, 2],
  libna: [5, 5, 2],
  moreset: [2, 2, 2],
  calah: [60, 100, 60],
  hamat: [10, 15, 15],
  tadmor: [2, 4, 30],
  zoan: [15, 40, 30],
  tebas: [100, 100, 60],
  migdol: [2, 4, 4],
  efrain: [2, 2, 2],
  nicopolis: [null, null, 40],
  sarepta: [3, 4, 4],
  sunem: [2, 2, 2],
  "ezion-guber": [2, 2, 2],
  carquemis: [40, 90, 40],
  ribla: [5, 5, 5],
  susa: [60, 100, 100], // a Persian capital (Ester 1:2), drawn as its core
  // Phoenicia and Syria.
  damasco: [10, 15, 40],
  tiro: [16, 20, 40],
  sidon: [15, 20, 30],
  // The Greek and Roman world.
  alejandria: [null, null, 100], // some 500,000 people at its height (Perspicacia «Alejandría»): drawn at most 100 ha
  roma: [null, 60, 100],
  antioquia: [null, null, 80],
  efeso: [30, 40, 60],
  atenas: [null, 40, 60],
  corinto: [null, 30, 50],
  tarso: [null, 20, 30],
  tesalonica: [null, null, 30],
  mileto: [null, 25, 30],
  siracusa: [null, 30, 40],
  cesarea: [null, null, 25],
  seleucia: [null, null, 20],
  salamina: [null, 15, 20],
  troas: [null, null, 20],
  puteoli: [null, 15, 20],
  filipos: [null, null, 15],
  pafos: [null, null, 15],
  perga: [null, 10, 15],
  "antioquia-pisidia": [null, null, 15],
  regio: [null, 15, 15],
  iconio: [null, 8, 10],
  atalia: [null, null, 10],
  berea: [null, 8, 10],
  mira: [null, 8, 10],
  neapolis: [null, 6, 8],
  listra: [null, null, 5],
  derbe: [null, null, 4],
  // The stops of Pablo's later journeys (Hechos 16-28).
  anfipolis: [null, 20, 25],
  apolonia: [null, 5, 6],
  cencreas: [null, 6, 8], // the eastern harbour of Corinto
  ason: [null, 10, 12],
  mitilene: [null, 20, 25],
  cos: [null, 15, 20],
  rodas: [null, 40, 50],
  patara: [null, 10, 15],
  cnido: [null, 15, 20],
  tolemaida: [8, 10, 20], // Akkó, a harbour town since the judges (Jueces 1:31)
  // Road stops on the Vía Apia: a few houses, no walls.
  "mercado-de-apio": [null, null, 1.5],
  "tres-tabernas": [null, null, 1.5],
  // The congregations of Revelación 2 and 3, and Colosas.
  esmirna: [null, 30, 50],
  pergamo: [null, 30, 50],
  tiatira: [null, 15, 20],
  sardis: [null, 40, 40],
  filadelfia: [null, null, 15],
  laodicea: [null, 20, 30],
  colosas: [null, 10, 8],
};
const DEFAULT_HA = { levant: 3, egypt: 8, mesopotamia: 10, classical: 10 };

// Walls against the rule below: Belén, fortified by Rehoboam (2 Crónicas
// 11:5, 6; Perspicacia «Ciudad»); Beer-seba walled under the kings.
const WALLED = { belen: ["kingdom", "classical"], "beer-seba": ["kingdom"] };

/**
 * A generated town in a year. `place`: { id, style, open } (open: "village"
 * or "camp", which have no walls). Returns null where the table has no town
 * for that age.
 */
export function townSpec(place, year) {
  const phase = phaseOf(year);
  const row = HA[place.id];
  const i = PHASES.indexOf(phase);
  // An age the table leaves out: the nearest earlier one, else the next.
  let ha = row ? (row[i] ?? row.slice(0, i).reverse().find((v) => v != null) ?? row.slice(i).find((v) => v != null)) : DEFAULT_HA[place.style] ?? 3;
  if (ha == null) ha = DEFAULT_HA[place.style] ?? 3;
  // Villages: no walls (Perspicacia «Ciudad»); a town of a few houses
  // neither. Outside Canaan every town of the map was a walled city.
  const walled = place.open ? false : WALLED[place.id]?.includes(phase) || place.style !== "levant" || ha >= 2.5;
  // One gate in a small town; more in a city, toward its roads.
  const gates = place.open ? 0 : ha < 8 ? 1 : ha < 30 ? 2 : ha < 80 ? 3 : 4;
  // Greek and Roman cities were laid out on a grid (as were the large towns
  // rebuilt in their age); the older towns grew street by street.
  const layout = place.style === "classical" || (phase === "classical" && ha >= 15) ? "grid" : "organic";
  return { phase, ha, walled, gates, layout };
}

/** Every place the table sizes (for the build script and the audit). */
export const SIZED = Object.keys(HA);
