// The lakes of the rift, without three.js: the water (water.ts,
// webgpu/water.ts) draws each as a surface at its level over its box, and
// the plants' worker (plantScatter.ts through ecology.ts) keeps out of it.

// The Jordan valley is below sea level: there the sea level isn't the
// waterline. The lakes are flat in the elevation data, so their real shores
// come from their surface height.
export const RIFT = { lon: [35.2, 35.8], lat: [29.5, 33.4] };
/**
 * The box's north-west corner is the Mediterranean's coast, not the rift:
 * Tiro's shore runs on to 35.24. As part of the rift the sea there was land
 * at 0 m, a kilometre of green ground with a ruled edge down 35.2.
 */
export const RIFT_COAST = { lon: 35.3, lat: 33 };
export const inRift = (lat: number, lon: number) =>
  lon >= RIFT.lon[0] && lon <= RIFT.lon[1] && lat >= RIFT.lat[0] && lat <= RIFT.lat[1] && !(lat > RIFT_COAST.lat && lon < RIFT_COAST.lon);

/** The lakes of the rift, each a surface of its own at its level. */
export const LAKES = [
  // Mar de Galilea (about −212 m): a lake, smaller waves (and its storms in the stories).
  { id: "galilea", level: -212, lat: [32.69, 32.93], lon: [35.5, 35.67], calm: 0.5, mineral: 0 },
  // Mar Salado (about −415 m): still, milky and mineral, salt on its shores.
  // The elevation data has its surface at −412 m: drawn a metre over that, as
  // the Mar de Galilea is over its −213 m. (At −415 the whole lake lay under
  // the data's flat ground, and only the ground's blue paint was seen.)
  { id: "salado", level: -411, lat: [31.0, 31.85], lon: [35.3, 35.65], calm: 0.85, mineral: 1 },
] as const;

/**
 * How deep the Mar de Galilea is (metres) this far from its shore: ~1 m at
 * 200 m, 6 m at 500 m, 19 m at a kilometre and 43 m, its deepest, in the
 * middle. The elevation data has its surface, not its bed.
 */
const galileaDepth = (shore: number) => 43 * (1 - Math.exp(-((Math.max(0, shore) / 1300) ** 2)));
/** The Mar Salado: ~2 m at 200 m from the shore, 40 m at a kilometre, some 300 m in the middle. */
const saladoDepth = (shore: number) => 300 * (1 - Math.exp(-((Math.max(0, shore) / 2700) ** 2)));
export const lakeDepth = { galilea: galileaDepth, salado: saladoDepth } as const;

/**
 * How much a point is under a lake as drawn (0-1): inside a lake's box the
 * surface stands at its level (half a metre over it, LAKE_RAISE), so ground
 * lower than that is under water whatever the photo says. Near Capernaúm the
 * photo's shore runs some way out from where the drawn water meets the
 * ground, and olive groves and wild trees stood out of the lake there.
 * `h`: the ground in metres above the sea.
 */
export function underLake(lat: number, lon: number, h: number) {
  for (const l of LAKES) {
    if (lat < l.lat[0] || lat > l.lat[1] || lon < l.lon[0] || lon > l.lon[1]) continue;
    // Under the surface, a hand's breadth of wet shore over it (the lake's
    // plain is flat: a metre and a half of margin cleared its fields).
    const t = (h - (l.level + 0.5)) / 0.3;
    return t <= 0 ? 1 : t >= 1 ? 0 : 1 - t * t * (3 - 2 * t);
  }
  return 0;
}
