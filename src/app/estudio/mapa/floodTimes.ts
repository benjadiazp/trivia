// The seconds of the Flood's story (flood.ts), apart from its scenes, which
// need three.js (storyTimes.ts reads the lengths for «Historias»).
//
// The cues are where the narrator should say each thing: worked out from the
// letters before it at 0.0762 s a letter (the mean of the 176 steps recorded
// by 2026-12-25). A recording that runs otherwise needs these moved, and
// with them the same seconds written out in two more places: the literals in
// flood.ts (RISE_CUT, DOVE_OVER, the hull's, pitch's and springs' ends) and
// the shots' and music's `at` in journeys.json (steps 6, 7 and 8).

export type FloodScene = "build" | "animals" | "door" | "rise" | "sea" | "ground" | "dove" | "rainbow";
export const FLOOD_SCENES: FloodScene[] = ["build", "animals", "door", "rise", "sea", "ground", "dove", "rainbow"];

/** Each at least its narration and two seconds. */
export const FLOOD_LENGTH: Record<FloodScene, number> = { build: 26.5, animals: 23, door: 23.5, rise: 21.5, sea: 20, ground: 22.5, dove: 23.5, rainbow: 25.5 };

export const CUES = {
  /** «…y la cubren de alquitrán»: the walls are up by then. */
  build: { box: 10.9, pitch: 17.6 },
  /** «Pero de los animales puros… siete»; «…guarda comida». */
  animals: { sevens: 10.8, food: 17.7 },
  /** «Entonces Jehová cierra la puerta»; «el agua brota…»; «…y empieza a llover». */
  door: { shut: 12.1, springs: 14.9, rain: 17.6 },
  /** «…levanta el arca del suelo»; «La tierra se inunda»; «El arca es una caja». */
  rise: { lift: 6.2, flooded: 9.1, box: 10.7 },
  sea: { alone: 7.7, days: 11.9 },
  /** «Hace que sople un viento»; «El arca toca tierra»; «por fin se asoman las cimas». */
  ground: { wind: 5, touch: 9.4, peaks: 15.2 },
  /** The first flight, back; the second; at dusk with the leaf; «Así Noé sabe». */
  dove: { first: 2.2, back: 8.5, second: 10.1, dusk: 12.7, leaf: 12.9, home: 17.2, knows: 18.4 },
  rainbow: { out: 0.9, animals: 6.9, altar: 9, fire: 12.4, promise: 12, bow: 17.8 },
} as const;
