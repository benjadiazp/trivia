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
import { MODELS } from "./models";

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
const ROMAN = new Set(["cesarea", "roma", "corinto", "efeso", "atenas", "filipos", "tesalonica", "antioquia", "antioquia-pisidia", "tarso", "listra", "derbe", "iconio", "berea", "troas", "puteoli", "siracusa", "colosas", "laodicea", "tiberiades", "sebaste", "samaria"]);

export function cityProfile(id: string, year: number, style: string, israel: boolean, open?: "village" | "camp"): CityProfile {
  const roman = year >= -63;
  const templeStands = (year >= -1027 && year < -607) || (year >= -515 && year < 70);
  const base: CityProfile = {
    crowd: 0.35,
    market: style === "classical" || ROMAN.has(id) ? "center" : "gate",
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
  if (roman && (ROMAN.has(id) || id === "jerusalen" || id === "cesarea")) base.roles.soldier = 1;
  if (style === "classical" || ROMAN.has(id)) base.crowd = 0.5;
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
  if (style === "classical" || ROMAN.has(id)) return "ashlar";
  if (GALILEE_LAKE.has(id)) return "basalt";
  if (JUDEAN.has(id)) return "limestone";
  if (COAST.has(id)) return "coast";
  return null;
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
