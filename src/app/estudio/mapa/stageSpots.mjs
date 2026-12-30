// Where each staged account stands (stages.ts), in plain JS so `npm run
// check:mapa` checks the same spots the map uses. Each is laid out in metres
// round its place: x to the right and z ahead, for someone standing there and
// looking along `facing`.
import { phaseOf } from "./townSpec.mjs";

/** @typedef {"ladder" | "chariot" | "baptism" | "lazarus" | "gethsemane" | "golgotha"} StageScene */

/** Where each scene stands, and the bearing it looks along. @type {Record<StageScene, { at: [number, number], facing: number }>} */
export const SPOTS = {
  ladder: { at: [31.9305, 35.22065], facing: 0 },
  // On open ground just south of Menfis, going toward it.
  chariot: { at: [29.842, 31.2555], facing: 10 },
  // By the river's east bank («al otro lado del Jordán», Juan 1:28), looking
  // at it: how far out is asked of the river as it is painted (SHORE).
  baptism: { at: [32.52, 35.56951], facing: 90 },
  lazarus: { at: [31.76964, 35.25775], facing: 170 },
  gethsemane: { at: [31.7793, 35.2394], facing: 250 },
  // Looking away from the city, whose walls stand close behind (Juan 19:20).
  golgotha: { at: [31.7787, 35.2292], facing: 270 },
};
/** The garden's tomb, "cerca" (Juan 19:42), in metres from the stakes. @type {[number, number]} */
export const TOMB = [-30, 14];
/** Everywhere its people and props are during the scene: [x, z] in its metres. @type {Record<StageScene, [number, number][]>} */
export const GROUND = {
  ladder: [[0, 0], [3, 0], [-3, 0], [0, 12]],
  // The chariot's run, the men ahead of it, the people along it.
  chariot: Array.from({ length: 20 }, (_, i) => [-6, 0, 6].map((x) => [x, -48 + i * 4])).flat(),
  baptism: [[0, 0], [3.4, 15]],
  lazarus: [[0, 0], [0, -8], [-4, 15], [-7, 9], [12, 6], [3, 13]],
  // The three asleep, the trees, the crowd's way in.
  gethsemane: [[0, 0], [-20, -14], [10, 15], [6, -21], ...Array.from({ length: 10 }, (_, i) => /** @type {[number, number]} */ ([0, i * 9]))],
  golgotha: [[0, 0], [-4.5, 0], [4.5, 0], TOMB, [TOMB[0] - 5, TOMB[1] - 21], [TOMB[0] - 5, TOMB[1] + 6], [TOMB[0] + 5, TOMB[1] + 6]],
};

const PER_LAT = 110940;
/** A spot of the scene's own metres, in degrees. */
export function degreesOf({ at, facing }, [x, z]) {
  const b = (facing * Math.PI) / 180;
  const east = Math.sin(b) * z + Math.cos(b) * x;
  const north = Math.cos(b) * z - Math.sin(b) * x;
  return [at[0] + north / PER_LAT, at[1] + east / (PER_LAT * Math.cos((at[0] * Math.PI) / 180))];
}
/**
 * Where a tableau stands inside a town (`inTown`: the metres round it): the
 * town's plan keeps its houses, yards and lanes off it (townBuild.ts).
 * @param {Record<string, { at: [number, number], inTown?: number }>} tableaux
 * @returns {[lat: number, lon: number, metres: number, year?: number][]}
 */
export const clearingsOf = (tableaux) => [...Object.values(tableaux).flatMap((t) => (t.inTown ? [/** @type {[number, number, number]} */ ([...t.at, t.inTown])] : [])), ...BREACH_LANE];
/** The breach of 607 in Jerusalén's north wall (siege607.ts). @type {[number, number]} */
export const BREACH = [31.78037, 35.23467];
/** The way in behind it, which only the city of that siege keeps open: its lanes move whenever the towns' plan does. @type {[lat: number, lon: number, metres: number, year: number][]} */
const BREACH_LANE = [[9, 8], [20, 5], [31, 4]].map(([south, r]) => [BREACH[0] - south / 111320, BREACH[1], r, -608]);
const inside = ([lat, lon], poly) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [yi, xi] = poly[i];
    const [yj, xj] = poly[j];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};

/**
 * The town a scene would stand in (its id), or null. In that year's plan: a
 * researched town's walls, else the outline a town grown by itself is built
 * in (`sites`: 24 distances from its middle, from the east toward the north).
 */
export const townOver = (scene, year, data, places, spot = SPOTS[scene]) => townAt(GROUND[scene].map((p) => degreesOf(spot, p)), year, data, places);
/** The same for any spots, in degrees. */
export function townAt(spots, year, { towns, sites }, places) {
  for (const p of places) {
    if (p.from != null && year < p.from) continue;
    const era = towns.find((t) => t.id === p.id)?.eras.find((e) => year >= e.from && year < e.until);
    let poly = era?.walls;
    if (!era) {
      const site = sites[p.id]?.[phaseOf(year)];
      if (!site) continue;
      const n = site.r.length;
      const perLon = PER_LAT * Math.cos((site.lat * Math.PI) / 180);
      poly = site.r.map((r, k) => [site.lat + (Math.sin((k / n) * 2 * Math.PI) * r) / PER_LAT, site.lon + (Math.cos((k / n) * 2 * Math.PI) * r) / perLon]);
    }
    if (poly?.length && spots.some((s) => inside(s, poly))) return p.id;
  }
  return null;
}
