// Where the Flood's story stands, and the ground it keeps clear (flood.ts;
// sceneLand.ts asks). No place in the Bible: "La Biblia no dice en qué lugar".
import type { FloodScene } from "./floodTimes";

const METER = 0.0001;

/** The ark by the book: 300 × 50 × 30 codos of 44.45 cm (Génesis 6:15). */
export const ARK = { long: 133, wide: 22, high: 13 };
/** How deep she lies in the water: laden, some two fifths of her height (illustration). */
export const DRAFT = 5.5;

/**
 * The plain where it is built is any plain: it has no name and no pin (this
 * one because it is flat for kilometres and no town of the map is near). The
 * ark comes to rest on the highest ground of the «Montañas de Ararat» as the
 * map has them, on a summit made for it (floodRange.ts), since the mountains
 * round it are still under water when it touches (Génesis 8:4, 5). `turn`: which way its door looks, in
 * degrees from south toward east (0 south, 90 east: the gentler side, and the
 * morning sun on it as they come out, with the rainbow behind).
 */
export const PLAIN = { at: [36.75, 41.6] as [number, number], turn: 0 };
export const RIDGE = { at: [39.7, 44.2875] as [number, number], turn: 90 };
export const spotFor = (scene: FloodScene) => (scene === "ground" || scene === "dove" || scene === "rainbow" ? RIDGE : PLAIN);

/** A spot's own metres (x along the ark, z out from its door) on the map. */
export function frameAt(spot: { at: [number, number]; turn: number }, project: (lat: number, lon: number) => [number, number]) {
  const [ox, oz] = project(...spot.at);
  const yaw = (spot.turn * Math.PI) / 180;
  const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
  return {
    x: ox,
    z: oz,
    yaw,
    xz: (x: number, z: number): [number, number] => [ox + (x * c + z * s) * METER, oz + (z * c - x * s) * METER],
    /** Back: the spot's metres of a point of the map. */
    own: (wx: number, wz: number): [number, number] => [((wx - ox) * c - (wz - oz) * s) / METER, ((wx - ox) * s + (wz - oz) * c) / METER],
  };
}

/** Nothing grows under the ark, where they work and where the animals come (trodden bare). */
export function floodGround(project: (lat: number, lon: number) => [number, number]) {
  const spots = [PLAIN, RIDGE].map((s) => frameAt(s, project));
  return (x: number, z: number) =>
    spots.some((f) => {
      if (Math.abs(x - f.x) > 0.016 || Math.abs(z - f.z) > 0.016) return false;
      const [a, b] = f.own(x, z);
      // Its edge wanders, as trodden ground does.
      const w = 5 * Math.sin(a * 0.11) + 4 * Math.sin(b * 0.17 + a * 0.05);
      return a > -84 - w && a < 122 + w && b > -20 + w * 0.6 && b < 74 + w;
    });
}
