// The water as its own surface over the seabed: the sea at sea level, and
// the Mar de Galilea and the Mar Salado at their own levels in the rift
// (drawn by webgpu/water.ts, with FFT waves). Here: what it shares with the
// rest of the map (the lakes, the depth texture, the sea's weather and
// spectrum, the boats' ride, the cuts the hulls and feet make in it).
import * as THREE from "three";
import { LAKES } from "./lakes";

type Region = { lon: [number, number]; lat: [number, number]; width: number; height: number };
/**
 * The lakes are drawn half a metre over their level (world units), so their
 * shores don't flicker against the ground; what floats on them adds it too.
 */
export const LAKE_RAISE = 0.00005;

export type WaterContext = {
  project: (lat: number, lon: number) => [number, number];
  wide: Region;
  detail: Region;
  /** Depth below the water (metres, 0 on land) at a spot. */
  depthAt: (lat: number, lon: number) => number;
  /** How deep the sea's floor as drawn on the coarse maps lies (metres; 0 on land and in the rift). */
  floorAt: (lat: number, lon: number) => number;
  /** A lake's level in the scene, at full relief. */
  lakeY: (meters: number) => number;
  /** The Jordan rift, where the lakes are. */
  rift: { lon: number[]; lat: number[] };
};

// How deep, as a texture over a region: sqrt of the depth, so the shallows
// get most of the range; 0 is land.
export function depthTexture(r: Region, depthAt: (lat: number, lon: number) => number, scale: number, heights?: Int16Array, detail?: Region) {
  const w = Math.round(r.width * scale);
  const h = Math.round(r.height * scale);
  const data = new Uint8Array(w * h);
  // At full resolution each texel falls on a height sample. Positive
  // elevations are always dry (even our highest lake is below sea level).
  // Keep the usual interpolation at and below sea level, and wherever
  // the detailed heights take precedence over the wide map's samples.
  const own = w === r.width && h === r.height ? heights : undefined;
  for (let y = 0; y < h; y++) {
    const lat = r.lat[1] - ((y + 0.5) / h) * (r.lat[1] - r.lat[0]);
    const overlap = detail && lat >= detail.lat[0] && lat <= detail.lat[1] ? detail : null;
    for (let x = 0; x < w; x++) {
      const lon = r.lon[0] + ((x + 0.5) / w) * (r.lon[1] - r.lon[0]);
      if (own && own[y * w + x] > 0 && !(overlap && lon >= overlap.lon[0] && lon <= overlap.lon[1])) continue;
      const d = depthAt(lat, lon);
      data[y * w + x] = d <= 0 ? 0 : Math.max(10, Math.round(Math.sqrt(Math.min(1, d / 1500)) * 255));
    }
  }
  const t = new THREE.DataTexture(data, w, h, THREE.RedFormat);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearFilter;
  t.flipY = false;
  t.needsUpdate = true;
  return t;
}

// --- The lakes and the sea's weather (webgpu/water.ts) -------------------------------

/** The lakes of the rift (lakes.ts, kept free of three.js for the plants' worker). */
export { LAKES };
export type WaterBodyId = "mar" | (typeof LAKES)[number]["id"];

/**
 * The wind on the water, which makes the waves (webgpu/waterWaves.ts):
 * - `wind`: its speed 10 m over the water, m/s (3 a breeze, 8 a fresh
 *   wind with whitecaps, 15 a gale, 25 a storm);
 * - `direction`: where it blows toward, radians in the map's x/z plane
 *   (0 east, π/2 south);
 * - `fetch`: how far it has blown over open water, km (a lake's waves stay
 *   short however strong the wind);
 * - `swell`: 0–1, long waves from a storm far away, at an angle;
 * - `storm`: 0–1, how stormy it looks (darker, wilder water, more spray).
 */
export type SeaWeather = { wind: number; direction: number; fetch: number; swell: number; storm: number };

// Each water's usual wind (Perspicacia, "Galilea, Mar de": sudden storms come
// down onto the lake from the heights around it; "Viento": the
// Mediterranean's westerlies, the Euroaquilón of Hechos 27:14).
const USUAL: Record<"mar" | "rojo" | WaterBodyId, SeaWeather> = {
  // The westerlies of the Mediterranean, toward the coast of Israel.
  mar: { wind: 7, direction: Math.atan2(0.35, 1), fetch: 400, swell: 0.35, storm: 0 },
  // The gulfs of the Red Sea: north winds down their length.
  rojo: { wind: 8, direction: Math.PI / 2, fetch: 150, swell: 0.1, storm: 0 },
  // The lake: glassy at dawn, a westerly breeze down from the hills by afternoon.
  galilea: { wind: 5, direction: 0.15, fetch: 12, swell: 0, storm: 0 },
  salado: { wind: 3, direction: Math.PI / 2, fetch: 15, swell: 0, storm: 0 },
};

const usualAt = (body: WaterBodyId, lat: number, lon: number) => USUAL[body === "mar" && lat < 30.2 && lon > 32.2 ? "rojo" : body];
/** Where a fair day's breeze blows toward at a place (radians, as SeaWeather): the direction of the water there or, on land, of the sea it comes from. weather.ts gives it to all the wind moves. */
export function breezeToward(lat: number, lon: number) {
  const lake = LAKES.find((l) => lat > l.lat[0] && lat < l.lat[1] && lon > l.lon[0] && lon < l.lon[1]);
  return usualAt(lake?.id ?? "mar", lat, lon).direction;
}

let storyWeather: Partial<SeaWeather> | null = null;
let brewing = false;
/**
 * The weather a story brings (null: back to the usual), e.g.
 * `setSeaWeather({ wind: 18, storm: 1 })` for the storm Jesús calmed on the
 * lake (Mateo 8:23-27), or `{ wind: 25, direction: …, storm: 1 }` for
 * Pablo's ship off Malta (Hechos 27). What isn't given stays as usual.
 * `rising`: the step raises a storm of its own from nothing, so its first
 * moments ask for a calm that is not meant (see `seaBrewing`).
 */
export const setSeaWeather = (w: Partial<SeaWeather> | null, rising = false) => {
  storyWeather = w;
  brewing = !!w && rising;
};
/**
 * Whether the story's weather is a storm still to rise. The sea then never
 * jumps to the calm a far cut would give it: from Cauda's gale to the wreck
 * at Malta it fell flat for a second and swelled again under the ship.
 */
const seaBrewing = () => brewing;

/** A jump of the view farther than this in one frame (world units: 20 km) is a cut to another place; a water seen from farther than it is not seen close. */
const FAR_CUT = 2;
/** For how long a cut counts (ms): the story's weather may come a frame or two after the camera. */
const CUT_LASTS = 300;
const lastLook = { x: 0, z: 0 };
let cutAt = -Infinity;
/** Once a frame, before the weather and the water: where the camera looks (world x/z), and from how far. */
export const watchCuts = (target: { x: number; z: number }, distance: number) => {
  if (Math.hypot(target.x - lastLook.x, target.z - lastLook.z) > FAR_CUT && distance < FAR_CUT) cutAt = performance.now();
  lastLook.x = target.x;
  lastLook.z = target.z;
};
/**
 * Whether the view has just cut to a place far away, seen close: what is
 * calmer there (the sea, the rain, the grey sky, the wind) is so at once, not
 * eased from the storm of the place left. Never with a storm still to rise.
 */
export const justCutFar = () => performance.now() - cutAt < CUT_LASTS && !seaBrewing();

// The map's weather (weather.ts): its wind raises the waves when it is
// stronger than the water's usual one; a storm darkens and whips them.
let weatherSea: { wind: number; direction: number; storm: number } | null = null;
export const setWeatherSea = (w: typeof weatherSea) => {
  weatherSea = w;
};

const smooth01 = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The weather on a water, where the camera looks (lat, lon), at an hour (0–24). */
export function seaWeatherAt(body: WaterBodyId, lat: number, lon: number, hour: number): SeaWeather {
  const usual = { ...usualAt(body, lat, lon) };
  // The wind rises through the day and drops in the night (sea breezes;
  // the lake is calmest at dawn, Juan 21:4).
  const day = smooth01(7, 13, hour) * (1 - smooth01(18, 23, hour));
  usual.wind *= body === "mar" ? 0.7 + 0.3 * day : 0.25 + 0.75 * day;
  if (weatherSea) {
    // A lake's squalls come stronger than the open sea's share of the same wind.
    usual.wind = Math.max(usual.wind, weatherSea.wind);
    // One wind for all: the waves run the way the rain, the sails and the
    // trees are blown, even where the water's own wind is the stronger.
    usual.direction = weatherSea.direction;
    usual.storm = Math.max(usual.storm, weatherSea.storm);
  }
  return { ...usual, ...storyWeather };
}

const G = 9.81;

/** The JONSWAP spectrum's peak (rad/s), level and significant height (m) for a wind and fetch (the WebGPU waves' spectrum, webgpu/waterWaves.ts). */
export function jonswap(w: SeaWeather) {
  const U = Math.max(0.5, w.wind);
  const F = Math.max(1000, w.fetch * 1000);
  // Fetch-limited peak (Hasselmann et al. 1973), never past a fully grown sea.
  const peak = Math.max(22 * Math.cbrt((G * G) / (U * F)), (0.855 * G) / U);
  const alpha = 0.076 * Math.pow((U * U) / (F * G), 0.22);
  // Significant height of a JONSWAP sea, about 4√(m0); m0 ≈ α g² / (5 ωp⁴) × 3.3^0.6.
  const hs = 4 * Math.sqrt(((alpha * G * G) / (5 * peak ** 4)) * 2.0);
  return { peak, alpha, hs };
}

/**
 * The waves as the water drew them last (its significant height in metres
 * and the peak's angular frequency), for the water nearest the camera; NaN
 * before its first frame.
 */
export const drawnSea = {
  hs: NaN,
  peak: 1,
  /** The drawn water's height over its level (metres) at a world x/z now; null before its first frame. */
  heightAt: null as ((x: number, z: number) => number) | null,
  /** The world height the still Mar de Galilea is drawn at; NaN before its first frame. */
  galilea: NaN,
  /** Where the eye is (world x/z). */
  eye: { x: 0, z: 0 },
};

/** How a hull lies on the waves: its middle's height over the still water (metres), and how much it rises toward its bow and toward its left side (metres a metre). */
export type HullRide = { y: number; bow: number; side: number };
/**
 * A hull laid on the waves as drawn (metres: half its length and width): the
 * plane that fits best the water under seven points of it. A ship held at the
 * height of its middle by a clock of its own stood over the troughs, its keel
 * in the air, or in the foam of the crests.
 */
export function layOnWaves(x: number, z: number, yaw: number, halfLength: number, halfWidth: number): HullRide {
  const h = drawnSea.heightAt;
  if (!h) return { y: 0, bow: 0, side: 0 };
  const M = 0.0001;
  const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
  const at = (along: number, across: number) => h(x + (sin * along + cos * across) * M, z + (cos * along - sin * across) * M);
  let sum = 0;
  let turn = 0;
  let q = 0;
  for (const k of [-0.85, -0.42, 0, 0.42, 0.85]) {
    const along = k * halfLength;
    const y = at(along, 0);
    sum += y;
    turn += y * along;
    q += along * along;
  }
  const w = halfWidth * 0.8;
  const [left, right] = [at(0, w), at(0, -w)];
  return { y: (sum + left + right) / 7, bow: turn / q, side: ((left - right) / (2 * w)) * 0.7 };
}
/** The lean (ModelInstance.tilt) of what lies so. */
export const leanOf = (r: HullRide): [number, number] => [-Math.atan(r.bow), Math.atan(r.side)];

/**
 * How far above the still water a floating hull rides (metres): the boats
 * are not moved by the drawn waves (on the GPU, not sampled back), so in a
 * squall the crests rose over their gunwales and the disciples stood
 * chest-deep in the lake ("Calma una tormenta"). The FFT's crests, sharpened
 * by its sideways motion, stand about the significant height over the mean
 * (at half of it the disciples were still waist-deep at 8 s): the hulls
 * ride at 0.6 of it, heaving 0.2 of it at the waves' own period. `w`: the
 * weather, for when no waves are drawn.
 */
export type HullCut = {
  x: number;
  z: number;
  yaw: number;
  halfLength: number;
  halfWidth: number;
  /** At the hull's middle; the two rise with its lean (`bow`, `side`: HullRide). */
  top: number;
  gunwale: number;
  bow: number;
  side: number;
};
export type FootCut = { x: number; z: number; r: number; y: number };
/**
 * Where the drawn water gives way this frame (world units), written by what
 * floats or stands on it (tales.ts) and read by the WebGPU water's waves.
 * The hulls ride at the height rideHeight gives, but the waves under them
 * are the GPU's own, at their own phase: a crest at a hull rose through its
 * floor, and from inside the boat ("Camina sobre el agua", "Calma una
 * tormenta") the disciples stood chest-deep in a lake that filled it and
 * hid its sides. Inside a hull (`top`: the world height the water stays
 * under) the waves stay below its floor, and round it below its gunwale
 * (else the cut's wall of water stood over the side, seen from inside); round someone standing on the water
 * (`y` within `r`) its surface is held at their feet, so Jesús walks on the
 * waves and not through them, and Pedro sinks into them (Mateo 14:29, 30).
 */
export const waterCuts: { hulls: HullCut[]; feet: FootCut[] } = { hulls: [], feet: [] };

/** How deep a merchant ship's keel lies (metres): laden, the sea comes to a little under the pale band along its side. Shallower, all of its hull stood out of the sea. */
export const SHIP_DRAFT = 2.4;
// The ships near the view, for the cuts in the waves (nearShips).
const afloat = new Map<object, { cut: HullCut; seen: number }>();
/**
 * Lays a merchant ship on the open sea, down to its draft and leaning with
 * the waves under it (layOnWaves); the drawn waves are kept out of its hull
 * (nearShips). `size`: how many times life size it is drawn.
 */
export function floatShip(ship: { position: THREE.Vector3; yaw: number; tilt?: [number, number] }, x: number, z: number, size = 1) {
  const M = 0.0001; // a metre (units.ts; this file is read outside the map too)
  // Kilometres off its heaving is not seen: down to its draft in still water.
  const far = Math.hypot(x - drawnSea.eye.x, z - drawnSea.eye.z) > 0.2;
  const ride = far ? { y: 0, bow: 0, side: 0 } : layOnWaves(x, z, ship.yaw, 13.5 * size, 3.4 * size);
  let a = afloat.get(ship);
  if (!a) afloat.set(ship, (a = { cut: { x: 0, z: 0, yaw: 0, halfLength: 0, halfWidth: 0, top: 0, gunwale: 0, bow: 0, side: 0 }, seen: 0 }));
  Object.assign(a.cut, { x, z, yaw: ship.yaw, halfLength: 13.5 * size * M, halfWidth: 3.4 * size * M, top: (ride.y - 0.3 * size) * M, gunwale: (ride.y + size) * M, bow: ride.bow, side: ride.side });
  a.seen = performance.now();
  ship.position.set(x, (ride.y - SHIP_DRAFT * size) * M, z);
  ship.tilt = leanOf(ride);
}
/** The cuts of the ships drawn now within a kilometre of a point, the nearest first. */
export function nearShips(x: number, z: number): HullCut[] {
  const now = performance.now();
  const near: [number, HullCut][] = [];
  for (const [ship, a] of afloat) {
    if (now - a.seen > 1000) afloat.delete(ship);
    else {
      const d = Math.hypot(a.cut.x - x, a.cut.z - z);
      if (d < 0.1) near.push([d, a.cut]);
    }
  }
  return near.sort((a, b) => a[0] - b[0]).map((n) => n[1]);
}

export function rideHeight(seconds: number, phase: number, w?: SeaWeather) {
  const est = w ? jonswap(w) : null;
  const hs = Number.isFinite(drawnSea.hs) ? drawnSea.hs : (est?.hs ?? 0);
  const peak = Number.isFinite(drawnSea.hs) ? drawnSea.peak : (est?.peak ?? 1);
  // (Its keel 65 cm down, empty as it is: at the crests' height alone, an
  // everyday boat hung in the air over a fair day's ripples. In a storm the
  // crests lift it out of reach, as before.)
  return hs * (0.6 + 0.2 * Math.sin(seconds * peak + phase)) - 0.65;
}
