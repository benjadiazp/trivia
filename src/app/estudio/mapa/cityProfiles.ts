// What makes each city feel like itself: its houses (the stone of its
// region), how crowded it is, where its market stands, and who walks its
// streets and why. Big cities of the Bible get their own profile; the rest
// take one from their land, size and age.
//
// - Jerusalén: white limestone houses, crowded; when a temple stands,
//   pilgrims climb from the gates to it (Salmo 122:1-4) and priests and
//   Levites go about it; under Rome, soldiers patrol from the Antonia.
// - Galilee round the lake (Capernaúm, Betsaida, Magdala, Corazín): black
//   basalt houses; fishermen go between their homes and the shore, nets dry
//   on racks (Marcos 1:16-20).
// - Ports (Tiro, Sidón, Jope, Cesarea...): merchants with donkeys and camels
//   between the harbour, the market and the gates (Ezequiel 27).
// - Roman cities (Cesarea, Roma, Corinto, Éfeso, Atenas...): a market square
//   in the middle (the agora or forum), soldiers on patrol, a busy crowd.
// - Egypt and Mesopotamia: their own houses; crowded streets toward the
//   market, the gates and the river.
// - Villages: few people, the well and the fields; camps: tents and fires.
// - Everywhere: the elders sit at the gate (Rut 4:1, Proverbios 31:23),
//   women go to the well, children run about.
import type { HouseStyle } from "./buildings";
import { MODELS, packTint } from "./models";

/** Why someone walks: what they go to, and what goes with them. */
export type Role = "resident" | "merchant" | "pilgrim" | "priest" | "soldier" | "fisher" | "elder" | "child" | "water";

export type CityProfile = {
  /** The houses of the city, when it is Israel's (overrides the land's default). */
  houses?: HouseStyle;
  /** People per house on the streets at once. */
  crowd: number;
  /** Where the market is: by the main gate (Israel, Canaan) or in the middle (agora, forum). */
  market: "gate" | "center";
  /** A fishing town: boats, net racks and fishermen on the shore. */
  fishing: boolean;
  /** A harbour: merchants come and go from it. */
  port: boolean;
  /** How the crowd is made up: weights per role. */
  roles: Partial<Record<Role, number>>;
};

const GALILEE_LAKE = new Set(["capernaum", "betsaida", "magdala", "corazin", "tiberiades", "genesaret", "gergesa"]);
const JUDEAN = new Set(["jerusalen", "belen", "hebron", "betania", "emaus", "betfage", "anatot", "tecoa", "gabaa", "mizpa", "rama", "betel", "gibeon"]);
const PORTS = new Set(["tiro", "sidon", "jope", "cesarea", "seleucia", "salamina", "pafos", "atalia", "troas", "neapolis", "corinto", "efeso", "mileto", "puteoli", "siracusa", "regio", "alejandria", "acre", "tolemaida", "gaza", "ascalon"]);
// Where Rome's soldiers patrol the streets (from 63 a.E.C.).
const GARRISONS = new Set(["jerusalen", "cesarea", "roma", "corinto", "efeso", "atenas", "filipos", "tesalonica", "antioquia", "antioquia-pisidia", "tarso", "listra", "derbe", "iconio", "berea", "troas", "puteoli", "siracusa", "colosas", "laodicea", "tiberiades", "samaria"]);

export function cityProfile(id: string, year: number, style: string, israel: boolean, open?: "village" | "camp"): CityProfile {
  const roman = year >= -63;
  const templeStands = (year >= -1027 && year < -607) || (year >= -515 && year < 70);
  const base: CityProfile = {
    crowd: 0.35,
    market: style === "classical" ? "center" : "gate",
    fishing: GALILEE_LAKE.has(id),
    port: PORTS.has(id),
    roles: { resident: 6, child: 2, water: 1.2, elder: 0.6, merchant: 1 },
  };
  if (open === "camp") return { ...base, crowd: 0.6, market: "center", roles: { resident: 5, child: 3, water: 1.5, elder: 0.8 } };
  if (open === "village") return { ...base, crowd: 0.3, roles: { resident: 5, child: 2.5, water: 1.5, elder: 0.8, merchant: 0.3, fisher: base.fishing ? 3 : 0 } };
  if (israel && GALILEE_LAKE.has(id)) base.houses = "basalt";
  if (israel && JUDEAN.has(id)) base.houses = "judean";
  if (base.fishing) base.roles.fisher = 3.5;
  if (base.port) base.roles.merchant = 3;
  if (roman && GARRISONS.has(id)) base.roles.soldier = 1;
  if (style === "classical") base.crowd = 0.5;
  if (style === "egypt" || style === "mesopotamia") {
    base.crowd = 0.45;
    base.roles.merchant = 1.8;
  }
  if (id === "jerusalen") {
    base.crowd = 0.55;
    if (templeStands) {
      base.roles.pilgrim = 4;
      base.roles.priest = 1;
    }
    base.roles.merchant = 2;
  }
  if (id === "babilonia" || id === "ninive" || id === "roma") base.crowd = 0.55;
  return base;
}

/**
 * What a town's walls are built of, by its land (cityWalls.ts colours them;
 * monuments.ts gives the great buildings of Egypt and Mesopotamia their
 * brick from the same eras' style):
 * - the Judean hills: pale limestone (Jerusalén, Belén, Hebrón...);
 * - round the Mar de Galilea: black basalt (Capernaúm, Betsaida...);
 * - the coast of Canaan and Phoenicia (Jope, Tiro, Sidón): dressed blocks of
 *   the coast's sandstone; Tiro's and Sidón's masons were famed (1 Reyes
 *   5:6, 18; Ezequiel 27:8, 9);
 * - Greek and Roman cities: ashlar, the marble cities (Atenas, Corinto,
 *   Éfeso) paler (Perspicacia «Atenas», «Corinto», «Éfeso»: their marble
 *   temples and colonnades);
 * - Egypt and Mesopotamia: mud brick over a stone footing (their own specs).
 * Null: the land's fieldstone.
 */
export type TownStone = "limestone" | "basalt" | "coast" | "ashlar" | "marble";
const COAST = new Set(["jope", "tiro", "sidon", "dor", "ascalon", "gaza", "asdod", "acre", "tolemaida"]);
const MARBLE = new Set(["atenas", "corinto", "efeso"]);
export function townStone(id: string, style: string): TownStone | null {
  if (MARBLE.has(id)) return "marble";
  if (style === "classical") return "ashlar";
  if (GALILEE_LAKE.has(id)) return "basalt";
  if (JUDEAN.has(id)) return "limestone";
  if (COAST.has(id)) return "coast";
  return null;
}

/**
 * The colours of a land's houses, as multipliers on the modelled houses'
 * own pictures (webgpu/models.ts, only on their light parts: plaster,
 * whitewash, rolled clay), so that houses of one model differ a little from
 * house to house and a land's town reads as its own. Small on purpose: the
 * models are already textured in their style.
 * - Judea: limestone, the walls whitewashed with lime (plans/research/
 *   jerusalem.md §4: "walls about 1 m thick and whitewashed"), roofs of
 *   rolled clay over beams and branches (Deuteronomio 22:8).
 * - Round the Mar de Galilea: black basalt laid in mud mortar and plastered
 *   with mud, roofs of earth and straw that could be dug through (Marcos 2:4):
 *   darker, browner walls.
 * - The coast (Jope, Tiro, Sidón...): the coast's yellow sandstone.
 * - Egypt: Nile mud brick, grey-brown, some houses washed white; roofs of
 *   palm ribs and mud (Perspicacia «Ladrillo»).
 * - Mesopotamia: sun-dried brick, buff to yellow, roofs and footings sealed
 *   with bitumen (Génesis 11:3; Perspicacia «Betún»): some roofs dark.
 * - Greek and Roman towns: lime stucco, white or washed ochre and pink;
 *   roofs of fired tile (Lucas 5:19, "por entre las tejas"). On the coast of
 *   Canaan (Cesarea, Jope, Tiro, Sidón...), the stucco over the coast's
 *   sandstone: warmer, under the same tile.
 * - Elsewhere in Israel and Canaan: fieldstone and mud brick, plastered.
 * Each entry: plaster colours, then roof colours (r, g, b multipliers).
 */
type Swatch = [number, number, number];
const PALETTES: Record<string, { plaster: Swatch[]; roof: Swatch[] }> = {
  judean: { plaster: [[1.05, 1.04, 1.01], [1.0, 0.98, 0.94], [0.97, 0.95, 0.91], [1.03, 1.02, 0.98]], roof: [[0.98, 0.95, 0.9], [0.94, 0.92, 0.88]] },
  galilean: { plaster: [[0.84, 0.84, 0.86], [0.9, 0.88, 0.85], [0.94, 0.91, 0.87], [0.87, 0.86, 0.86]], roof: [[0.93, 0.88, 0.8], [0.88, 0.85, 0.8]] },
  coast: { plaster: [[1.03, 0.98, 0.9], [1.0, 0.95, 0.86], [1.04, 1.01, 0.95]], roof: [[0.97, 0.93, 0.86], [0.94, 0.9, 0.84]] },
  egypt: { plaster: [[0.95, 0.92, 0.86], [1.04, 1.03, 1.0], [1.0, 0.96, 0.89], [0.93, 0.9, 0.85]], roof: [[0.93, 0.9, 0.85], [0.97, 0.94, 0.88]] },
  mesopotamia: { plaster: [[1.0, 0.95, 0.87], [0.95, 0.9, 0.83], [1.02, 0.98, 0.92]], roof: [[0.8, 0.77, 0.74], [0.92, 0.88, 0.82], [0.95, 0.91, 0.85]] },
  coastClassical: { plaster: [[1.04, 0.99, 0.91], [1.02, 0.96, 0.87], [1.05, 1.02, 0.96], [1.03, 0.97, 0.9]], roof: [[1.04, 0.94, 0.88], [0.98, 0.92, 0.88], [1.0, 0.9, 0.84]] },
  // (Limewash, ochre, rose and bare stone; tiles new, sun-bleached and dark with age: a street of one house, in one colour, read as copies.)
  classical: { plaster: [[1.12, 1.12, 1.1], [1.06, 0.95, 0.78], [1.08, 0.9, 0.84], [0.95, 0.95, 0.93], [1.04, 1.02, 0.97]], roof: [[1.04, 0.94, 0.88], [0.92, 1.12, 1.18], [0.78, 0.86, 0.9], [1.0, 1.05, 1.0], [0.86, 0.84, 0.82]] },
  levant: { plaster: [[1.0, 0.98, 0.95], [0.97, 0.94, 0.89], [1.02, 1.0, 0.97]], roof: [[0.95, 0.92, 0.87], [0.92, 0.9, 0.86]] },
};
/** A house's land: its model's style where that is foreign (Egypt, Mesopotamia, Greek and Roman), else its town's. */
function paletteOf(model: string, townId: string) {
  if (model.startsWith("house-egy") || model === "house-egypt") return PALETTES.egypt;
  if (model.startsWith("house-mes")) return PALETTES.mesopotamia;
  if (model.startsWith("house-cla") || model === "house-greco-roman") return COAST.has(townId) || townId === "cesarea" ? PALETTES.coastClassical : PALETTES.classical;
  if (GALILEE_LAKE.has(townId) || model.startsWith("house-bas")) return PALETTES.galilean;
  if (JUDEAN.has(townId) || model.startsWith("house-jud")) return PALETTES.judean;
  if (COAST.has(townId)) return PALETTES.coast;
  return PALETTES.levant;
}
/**
 * The imported houses whose roofs are painted far darker than the trodden
 * clay of the ones made in code: from 2 or 3 km they were dark dots all over
 * Jerusalén and Samaria. What the dark part of the roof is multiplied by
 * (webgpu/modelMaterials.ts tintAlbedo: at least 1.45, or it is taken for a
 * common tint).
 */
const LIFT: Record<string, number> = { "house-jud-m0": 1.5, "house-jud-m2": 1.55, "house-isr-m2": 1.65 };
/**
 * A house's plaster and roof tint (packed: models.ts packTint), the same
 * every time for a house at the same place: picked by a hash of its place,
 * never by the town's seeded draws (which would change its layout).
 */
const PLAIN_HOUSES = typeof window !== "undefined" && new URLSearchParams(location.search).get("variar") === "0";
export function houseTint(model: string, townId: string, x: number, z: number): [number, number] | undefined {
  if (!model.startsWith("house-") || model.startsWith("house-shell")) return undefined;
  const p = paletteOf(model, townId);
  let h = Math.imul(Math.round(x * 1e5), 73856093) ^ Math.imul(Math.round(z * 1e5), 19349663);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h ^= h >>> 12;
  const a = p.plaster[(h >>> 0) % p.plaster.length];
  const b = p.roof[(h >>> 8) % p.roof.length];
  // Its own age on top of the land's colours: fresh whitewash, or years of
  // dust and smoke (darker, yellower); a roof's clay newer or older.
  // (?variar=0: the palette alone, to compare.)
  const age = PLAIN_HOUSES ? 0.3 : ((h >>> 16) & 255) / 255;
  const tone = PLAIN_HOUSES ? 0 : (((h >>> 24) & 255) / 255 - 0.5) * 0.06;
  const wear = 1.05 - age * 0.17;
  const plaster: [number, number, number] = [a[0] * (wear + tone), a[1] * (wear - age * 0.02), a[2] * (wear - age * 0.07 - tone)];
  const r = PLAIN_HOUSES ? 1 : 0.92 + (((h >>> 4) & 255) / 255) * 0.14;
  const up = r * (LIFT[model] ?? 1);
  return [packTint(...plaster), packTint(b[0] * up, b[1] * up, b[2] * up)];
}

/** A model if the map has it, else the stand-in (models still being made). */
const pick = (...ids: string[]) => ids.find((id) => MODELS[id]) ?? "israelite-man";

/** What the people of a city wear, by role: its land and its age decide. */
export type Dress = { men: string[]; women: string[]; child: string; elder: string; priest: string; fisher: string; merchant: string; shepherd: string; water: string; scholar?: string };

export function dressOf(style: string, year: number, port: boolean): Dress {
  const israelite: Dress = {
    men: [pick("israelite-man"), pick("israelite-farmer", "israelite-man"), pick("israelite-man")],
    women: [pick("israelite-woman"), pick("water-carrier", "israelite-woman")],
    child: pick("israelite-child"),
    elder: pick("israelite-elder", "israelite-man"),
    priest: pick("levite-priest", "israelite-man"),
    fisher: pick("israelite-fisherman", "israelite-man"),
    merchant: port ? pick("merchant", "israelite-man") : pick("israelite-man"),
    shepherd: pick("israelite-shepherd", "israelite-man"),
    water: pick("water-carrier", "israelite-woman"),
    // Pharisees and scribes in the first century (Mateo 23:2).
    scholar: year >= -100 ? pick("pharisee", "israelite-elder", "israelite-man") : undefined,
  };
  if (style === "egypt")
    return { ...israelite, men: [pick("egyptian-man", "israelite-man")], women: [pick("egyptian-woman", "israelite-woman")], elder: pick("egyptian-man", "israelite-man"), priest: pick("egyptian-man", "israelite-man"), scholar: undefined };
  if (style === "classical")
    return {
      ...israelite,
      men: [pick("greek-man", "israelite-man"), pick("roman-citizen", "israelite-man")],
      women: [pick("roman-woman", "israelite-woman")],
      elder: pick("roman-citizen", "israelite-elder"),
      priest: pick("greek-man", "israelite-man"),
      scholar: undefined,
    };
  return israelite;
}

export const PHILISTIA = new Set(["guerar", "gaza", "ascalon", "asdod", "ecron", "gat"]);
const PERSIA = new Set(["susa", "ecbatana"]);
const CARAVANS = new Set(["madian", "ezion-guber", "beer-seba", "cades", "galaad", "ramot-galaad", "edrei", "raba"]);
// Where the publicans of the Gospels sat, or a Roman road or port was taxed (Mateo 9:9; Lucas 19:1, 2).
const TAXED = new Set(["capernaum", "jerico", "jerusalen", "cesarea", "magadan", "tiberiades"]);
/**
 * Who a copy of the crowd is, of the people `dressOf` gives: some of a
 * land's men are its own kind (aliases.ts: a Philistine in Gaza, a Persian in
 * Susa), and in any town a few have a trade that shows (a porter under his
 * sack, a beggar, a carpenter with his planks). By a hash of where they
 * start, never the town's seeded draws (which would change who walks where).
 * Few of each, and only the trades a town had: every kind seen is draws of
 * its own.
 */
export function castOf(model: string, at: { id: string; year: number; style: string; israel: boolean; port: boolean }, x: number, z: number): string {
  let h = Math.imul(Math.round(x * 1e5), 0x2c1b3c6d) ^ Math.imul(Math.round(z * 1e5), 0x297a2d39);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  const r = ((h ^ (h >>> 13)) >>> 0) / 4294967296;
  const { id, year, style } = at;
  // The first of [kind, share] the draw falls in.
  const among = (...shares: [string, number][]) => {
    let t = r;
    for (const [kind, share] of shares) if ((t -= share) < 0) return pick(kind, model);
    return model;
  };
  if (model === "israelite-child") return among(["girl", 0.45]);
  if (model === "roman-woman") return among(["greek-woman", id === "roma" || id === "puteoli" ? 0.2 : 0.6]);
  if (model === "levite-priest") return id === "jerusalen" ? among(["levite-singer", 0.25]) : model;
  if (model === "egyptian-man") return among(["egyptian-noble", 0.07], ["egyptian-priest", 0.05], ["porter", 0.04]);
  const man = /^(israelite-(man|farmer|elder|shepherd)|greek-man|merchant)$/.test(model);
  if (!man) return model;
  const trades: [string, number][] = [["porter", 0.05], ["beggar", 0.03], ["carpenter", 0.035], ["potter", 0.025]];
  if (at.port) trades.unshift(["sailor", 0.1]);
  if (style === "classical") return among(...trades);
  if (style === "mesopotamia") {
    if (PERSIA.has(id)) return among(["persian", 0.8], ["porter", 0.05]);
    if (id === "ninive" || (id === "carquemis" && year < -625)) return among(["assyrian", 0.8], ["porter", 0.05]);
    return among(["babylonian", 0.7], ...(year >= -539 ? ([["persian", 0.12]] as [string, number][]) : []), ["porter", 0.05]);
  }
  if (style === "levant" && !at.israel && year < -330) {
    if (PHILISTIA.has(id)) return among(["philistine", 0.6], ["canaanite", 0.12], ...trades);
    return among(["canaanite", 0.55], ...(CARAVANS.has(id) && year < -1000 ? ([["midianite", 0.2]] as [string, number][]) : []), ...trades);
  }
  if (year < -1473) return among(["canaanite", 0.55], ["porter", 0.04]);
  if (CARAVANS.has(id) && year < -1000) trades.push(["midianite", 0.08]);
  if (TAXED.has(id) && year >= 6 && year < 70) trades.push(["tax-collector", 0.015]);
  return among(...trades);
}
