// The weather (roadmap row 50): a month of the Jewish calendar and, day by
// day, the weather drawn from the climate of each region. Research:
// ~/trivia-research-cache/research/weather.md (Perspicacia «Calendario»,
// «Lluvia», «Rocío», «Nieve», «Viento», «Nube», «Neblina», «Granizo»,
// «Relámpago», «Palestina», «Galilea, Mar de», «Euroaquilón»).
//
// - The month (Nisán ... Adar) sets the season of the fields (farmland.ts
//   `fieldSeason`) and the chances of each kind of weather: the early rains
//   from mid-October, most rain December to February, the late rains of
//   March and April, the dry summer with dew and morning mist, the east
//   wind's dust at the ends of the dry season, snow on the hills in Tebet
//   and Sebat, thunder and hail in Adar.
// - The climate is a smooth field over the map (no boxes): anchors at the
//   coast, the hills, the lake, the Jordán, the deserts, the Lebanon and the
//   Hermón, the Nile, Mesopotamia, Anatolia, Greece and Italy, each with how
//   rainy, how dusty, how warm it is, blended by distance.
// - Weather moves across the map as fronts from the west: a noise in place
//   and time, so the same year, month, day and hour always give the same
//   weather (a story or a seek sees the same sky), and two regions differ.
// - What it gives: cloud cover and a grey deck, rain, snow, hail, storms
//   with lightning, wind (speed and direction), valley mist, dust haze,
//   the snow line, wet ground, dew. Everything that draws weather reads
//   `weatherUniforms` (plain `{ value }`s, like the other modules') or
//   `currentWeather()`.
// - The «Clima» choice (Automático, Despejado, Nublado, Lluvia, Tormenta,
//   Niebla, Viento del desierto, Nieve) and a story's weather override the
//   drawn weather; a story step without weather gets fair weather, so
//   rain never falls by chance on Jericó or the Red Sea.
import * as THREE from "three";
import { breezeToward } from "./water";

export type WeatherMode = "auto" | "clear" | "cloudy" | "rain" | "storm" | "fog" | "desertWind" | "snow";
export const WEATHER_MODES: [WeatherMode, string][] = [
  ["auto", "Automático"],
  ["clear", "Despejado"],
  ["cloudy", "Nublado"],
  ["rain", "Lluvia"],
  ["storm", "Tormenta"],
  ["fog", "Niebla"],
  ["desertWind", "Viento del desierto"],
  ["snow", "Nieve"],
];

/**
 * The months of the sacred year from Nisán (Perspicacia «Calendario», its
 * table): the old name, about when it falls, the season of the fields
 * (farmland.ts SEASON: Bul 0.1 sowing, Nisán 0.45, Siván 0.65, summer 0.85),
 * and the weather the table gives.
 */
export const MONTHS = [
  { name: "Nisán", old: "Abib", when: "marzo-abril", season: 0.45, note: "Lluvias de primavera; el Jordán crece" },
  { name: "Iyar", old: "Ziv", when: "abril-mayo", season: 0.55, note: "Empieza el tiempo seco" },
  { name: "Siván", old: "", when: "mayo-junio", season: 0.65, note: "Calor del verano, aire claro" },
  { name: "Tamuz", old: "", when: "junio-julio", season: 0.74, note: "Más calor; rocío" },
  { name: "Ab", old: "", when: "julio-agosto", season: 0.82, note: "El calor más fuerte" },
  { name: "Elul", old: "", when: "agosto-septiembre", season: 0.89, note: "Sigue el calor" },
  { name: "Tisri", old: "Etanim", when: "septiembre-octubre", season: 0.97, note: "Fin del verano; lluvias de otoño" },
  { name: "Hesván", old: "Bul", when: "octubre-noviembre", season: 0.08, note: "Lluvias ligeras; siembra" },
  { name: "Kislev", old: "", when: "noviembre-diciembre", season: 0.16, note: "Más lluvias; nieve en los montes" },
  { name: "Tebet", old: "", when: "diciembre-enero", season: 0.24, note: "El frío más fuerte; lluvioso" },
  { name: "Sebat", old: "", when: "enero-febrero", season: 0.31, note: "Menos frío; sigue la lluvia" },
  { name: "Adar", old: "", when: "febrero-marzo", season: 0.38, note: "Truenos y granizo frecuentes" },
] as const;

// Per month (Nisán first): the chance a day is rainy where the climate is
// wettest (the hill country), the share of those that thunder, hail, the
// east wind's dust, morning mist, and where snow lies (metres) in the
// Levant (the Hermón crowned nearly all year, the Lebanon's heights most of
// it; Jerusalén's snow in Tebet and Sebat some years).
const RAIN = [0.22, 0.07, 0.02, 0, 0, 0.01, 0.08, 0.2, 0.34, 0.45, 0.42, 0.34];
const THUNDER = [0.35, 0.25, 0.2, 0, 0, 0.1, 0.3, 0.4, 0.45, 0.3, 0.3, 0.5];
const HAIL = [0.08, 0.04, 0, 0, 0, 0, 0.02, 0.04, 0.05, 0.05, 0.06, 0.15];
const DUST = [0.08, 0.14, 0.1, 0.04, 0.05, 0.12, 0.15, 0.08, 0.02, 0.01, 0.02, 0.05];
const MIST = [0.12, 0.1, 0.2, 0.3, 0.3, 0.3, 0.2, 0.15, 0.15, 0.18, 0.18, 0.15];
// Cold spells (rare: Jerusalén's snow some winters).
const COLD = [0, 0, 0, 0, 0, 0, 0, 0, 0.5, 1, 1, 0.4];
const SNOW_LINE = [2100, 2400, 2600, 2750, 2780, 2780, 2750, 2300, 1600, 1150, 1200, 1600];

/** What the weather is at a place and time, all 0-1 unless said. */
export type Weather = {
  /** Cloudiness added to the map's cloud field (about -0.25 to +0.6). */
  cover: number;
  /** A grey deck hiding the sun (0-1). */
  overcast: number;
  /** Falling: rain (1 a downpour), snow, hail. */
  rain: number;
  snow: number;
  hail: number;
  /** A thunderstorm: how often lightning strikes. */
  storm: number;
  /** Wind 10 m up, m/s, and where it blows toward (radians in the map's x/z: 0 east, π/2 south). */
  wind: number;
  windDir: number;
  /** Mist in the valleys and low ground. */
  fog: number;
  /** Dust haze in the air (the east wind) and dust blowing near the ground. */
  haze: number;
  dust: number;
  /** Where snow lies, metres above the sea. */
  snowLine: number;
  /** About how warm, °C. */
  temp: number;
  /** Dew on the ground and the plants (dawn, dry season). */
  dew: number;
  /** How wet the ground is (rain lately). */
  wet: number;
  /** How much water runs in the dry stream beds (wadis.ts): comes with the rain, outlasts it. */
  run: number;
};

const FAIR: Weather = { cover: -0.1, overcast: 0, rain: 0, snow: 0, hail: 0, storm: 0, wind: 4, windDir: Math.PI / 4, fog: 0, haze: 0, dust: 0, snowLine: 2600, temp: 22, dew: 0, wet: 0, run: 0 };

// --- Climate: anchors blended by distance --------------------------------------
type Anchor = { at: [number, number]; r: number; rain: number; dust: number; jan: number; aug: number; squall?: number; snowShift?: number };
// `rain` relative to the hill country (1); `dust` how much the east wind and
// the desert raise; `jan`/`aug` sea-level temperatures (°C), lowered by
// altitude; `squall` sudden storms (the lake); `snowShift` metres added to
// the Levant's snow line (one below 0 is a colder winter's: by spring the
// lands to the north are as bare as the Levant at their height). Places outside the Levant follow the
// Mediterranean pattern of wet winters and dry summers (an illustration:
// Perspicacia says little of their weather).
const ANCHORS: Anchor[] = [
  { at: [31.5, 34.45], r: 0.4, rain: 0.5, dust: 0.3, jan: 14, aug: 28 }, // southern coast (Filistea)
  { at: [32.5, 34.9], r: 0.3, rain: 0.65, dust: 0.15, jan: 14, aug: 28 }, // Sarón
  { at: [33.25, 35.2], r: 0.35, rain: 0.8, dust: 0.05, jan: 14, aug: 28 }, // Tiro, the northern coast
  { at: [31.7, 34.9], r: 0.22, rain: 0.65, dust: 0.2, jan: 15, aug: 30 }, // Sefelá
  { at: [31.75, 35.2], r: 0.3, rain: 0.95, dust: 0.25, jan: 15, aug: 29 }, // Judea's hills
  { at: [32.2, 35.25], r: 0.3, rain: 1, dust: 0.15, jan: 15, aug: 29 }, // Samaria
  { at: [32.95, 35.4], r: 0.25, rain: 1.05, dust: 0.05, jan: 15, aug: 29 }, // Galilea's hills
  { at: [32.72, 35.05], r: 0.12, rain: 1.15, dust: 0.05, jan: 15, aug: 29 }, // Carmelo
  { at: [32.82, 35.59], r: 0.12, rain: 0.6, dust: 0.1, jan: 15, aug: 31, squall: 1 }, // Mar de Galilea
  { at: [32.2, 35.57], r: 0.14, rain: 0.3, dust: 0.35, jan: 16, aug: 33 }, // the Jordán valley
  { at: [31.5, 35.48], r: 0.2, rain: 0.12, dust: 0.6, jan: 17, aug: 34 }, // Mar Salado
  { at: [31.9, 35.95], r: 0.35, rain: 0.6, dust: 0.35, jan: 14, aug: 29 }, // the plateau east of the Jordán
  { at: [30.9, 34.8], r: 0.5, rain: 0.15, dust: 0.8, jan: 16, aug: 31 }, // Négueb
  { at: [30.3, 35.2], r: 0.4, rain: 0.04, dust: 0.9, jan: 17, aug: 34 }, // Arabá
  { at: [29.0, 33.8], r: 1, rain: 0.04, dust: 0.9, jan: 16, aug: 31, snowShift: 450 }, // Sinaí (farther south: snow on its peaks in the winter only)
  { at: [33.9, 35.9], r: 0.4, rain: 1.3, dust: 0.05, jan: 14, aug: 28 }, // the Lebanon
  { at: [33.42, 35.86], r: 0.2, rain: 1.3, dust: 0.05, jan: 14, aug: 28 }, // Hermón
  { at: [33.5, 36.9], r: 0.7, rain: 0.25, dust: 0.7, jan: 12, aug: 31 }, // Damasco and the Syrian steppe
  { at: [27.0, 31.2], r: 2.5, rain: 0.01, dust: 0.6, jan: 16, aug: 31, snowShift: 3000 }, // the Nile
  { at: [30.8, 31.0], r: 0.8, rain: 0.12, dust: 0.4, jan: 15, aug: 29, snowShift: 3000 }, // the Delta
  { at: [32.5, 44.5], r: 3, rain: 0.15, dust: 1, jan: 12, aug: 37, snowShift: 800 }, // Mesopotamia
  { at: [36.4, 43.1], r: 1.2, rain: 0.45, dust: 0.4, jan: 9, aug: 33 }, // Asiria (Nínive)
  { at: [27.0, 40.0], r: 4, rain: 0.02, dust: 0.9, jan: 17, aug: 35, snowShift: 3000 }, // Arabia
  { at: [31.0, 52.0], r: 4, rain: 0.2, dust: 0.7, jan: 10, aug: 33 }, // Persia
  { at: [38.5, 32.0], r: 3.5, rain: 0.55, dust: 0.15, jan: 8, aug: 28, snowShift: -900 }, // Anatolia
  { at: [38.0, 23.5], r: 3, rain: 0.75, dust: 0.05, jan: 12, aug: 28, snowShift: -700 }, // Greece and the Aegean
  { at: [41.9, 12.5], r: 3, rain: 0.8, dust: 0.02, jan: 10, aug: 27, snowShift: -1000 }, // Italy
  { at: [35.0, 33.3], r: 1, rain: 0.6, dust: 0.1, jan: 14, aug: 29 }, // Chipre
  { at: [35.2, 24.9], r: 1.2, rain: 0.7, dust: 0.1, jan: 13, aug: 27 }, // Creta
  { at: [34.5, 20.0], r: 6, rain: 0.6, dust: 0.05, jan: 15, aug: 26 }, // the open Mediterranean
];
export type Climate = { rain: number; dust: number; jan: number; aug: number; squall: number; snowShift: number };
export function climateAt(lat: number, lon: number): Climate {
  let w = 0.02;
  const c = { rain: 0.4 * 0.02, dust: 0.2 * 0.02, jan: 14 * 0.02, aug: 29 * 0.02, squall: 0, snowShift: 0 };
  for (const a of ANCHORS) {
    const d2 = ((lat - a.at[0]) ** 2 + ((lon - a.at[1]) * 0.85) ** 2) / (a.r * a.r);
    const k = Math.exp(-d2 * 1.5) * (1 / a.r);
    if (k < 1e-4) continue;
    w += k;
    c.rain += a.rain * k;
    c.dust += a.dust * k;
    c.jan += a.jan * k;
    c.aug += a.aug * k;
    c.squall += (a.squall ?? 0) * k;
    c.snowShift += (a.snowShift ?? 0) * k;
  }
  return { rain: c.rain / w, dust: c.dust / w, jan: c.jan / w, aug: c.aug / w, squall: c.squall / w, snowShift: c.snowShift / w };
}

// --- Deterministic noise -------------------------------------------------------
const hash3 = (x: number, y: number, z: number) => {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const fade = (t: number) => t * t * (3 - 2 * t);
function vnoise(x: number, y: number, z: number) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const fx = fade(x - xi);
  const fy = fade(y - yi);
  const fz = fade(z - zi);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  const c = (dx: number, dy: number, dz: number) => hash3(xi + dx, yi + dy, zi + dz);
  return l(l(l(c(0, 0, 0), c(1, 0, 0), fx), l(c(0, 1, 0), c(1, 1, 0), fx), fy), l(l(c(0, 0, 1), c(1, 0, 1), fx), l(c(0, 1, 1), c(1, 1, 1), fx), fy), fz);
}
/** Spread about evenly over 0-1 (two octaves, stretched). */
const field = (x: number, y: number, z: number) => {
  const n = vnoise(x, y, z) * 0.65 + vnoise(x * 2.3 + 17, y * 2.3 + 5, z * 1.7) * 0.35;
  return Math.min(1, Math.max(0, (n - 0.5) * 2.1 + 0.5));
};
const smooth = (a: number, b: number, x: number) => fade(Math.min(1, Math.max(0, (x - a) / (b - a))));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Which month (0 Nisán) a season of the fields falls in (the inverse of MONTHS' seasons). */
export function monthOfSeason(season: number) {
  let best = 0;
  let bestD = 9;
  MONTHS.forEach((m, i) => {
    const d = Math.abs(((season - m.season + 1.5) % 1) - 0.5);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  });
  return best;
}

/**
 * The weather drawn for a place (lat, lon, the ground's height in metres)
 * at a time: `day` counts days (whole days from the year, the month and the
 * day of the month), `hour` 0-24. No history: wetness and fallen snow come
 * from `drawn` below, which looks back a few hours.
 */
function sample(lat: number, lon: number, elev: number, month: number, day: number, hour: number) {
  const c = climateAt(lat, lon);
  const t = day + hour / 24;
  // Fronts from the west, about a day to pass; showers inside them.
  const front = field(lon / 2.6 - t * 0.55, lat / 2.6, t * 0.12);
  const shower = field(lon / 0.5 - t * 3, lat / 0.5, t * 0.8 + 50);
  const wetness = Math.min(1, c.rain);
  const p = RAIN[month] * wetness * (1 + 0.6 * c.squall);
  const rainy = smooth(0, 0.22, p - front);
  // Cloud before and after the rain, and over the wet regions in the rainy season.
  const cloudy = smooth(-0.25, 0.05, p - front + 0.05);
  // The east wind's dust, at the ends of the dry season, more near the deserts.
  const eastNoise = field(lon / 3 + t * 0.4, lat / 3 + 9, t * 0.2 + 30);
  const dusty = smooth(0, 0.15, DUST[month] * (0.5 + c.dust) - eastNoise) * (1 - rainy);
  // Thunder (spring and autumn, most in the cool months), hail in Adar.
  const stormNoise = field(lon / 1.2 - t * 1.5, lat / 1.2 + 3, t * 0.3 + 70);
  const storm = rainy * smooth(0, 0.15, THUNDER[month] * (0.6 + 0.8 * c.squall) - stormNoise * 0.7);
  const hail = storm * smooth(0, 0.1, HAIL[month] - stormNoise * 0.25);
  // Warmth: the month between January and August, lowered by altitude, cooler in the rain and at night.
  const year = 0.5 - 0.5 * Math.cos((2 * Math.PI * (month - 9.4)) / 12);
  const daily = Math.sin(((hour - 9) / 24) * 2 * Math.PI);
  const cold = COLD[month] * smooth(0.8, 0.95, field(lon / 4 - t * 0.3, lat / 4 + 21, t * 0.1 + 90));
  const temp = lerp(c.jan, c.aug, year) - 6.5 * (Math.max(0, elev) / 1000) - 4 * rainy - 8 * cold + 5 * daily * (1 - 0.6 * cloudy);
  // Rain turns to snow when it is cold enough.
  const snowing = rainy * smooth(2, -1, temp);
  // Mist in the low ground: summer mornings (Os 6:4), and after rain in the cold months.
  const mistNoise = field(lon / 1.5 + 40, lat / 1.5, t * 0.5);
  const dawn = smooth(2.5, 5, hour) * (1 - smooth(8, 10.5, hour));
  const mist = Math.max(smooth(0, 0.15, MIST[month] * (0.6 + c.rain * 0.4) - mistNoise * 0.4) * dawn, cloudy * (1 - rainy) * smooth(-0.1, 0.1, RAIN[month] - 0.25) * 0.5) * (1 - c.dust * 0.7);
  // Wind: the sea breeze by day; the west wind with the rain; the east wind with the dust; squalls on the lake.
  const breeze = 3 + 3 * smooth(8, 14, hour) * (1 - smooth(18, 22, hour));
  const wind = breeze + 9 * rainy + 9 * storm + 10 * dusty + 8 * c.squall * storm;
  const windDir = dusty > rainy ? Math.PI : rainy > 0.1 ? -0.35 : storm > 0 && c.squall > 0.3 ? Math.PI / 2 : breezeToward(lat, lon);
  // Dew at dawn in the dry season, where the air is clear and moist.
  const dry = 1 - smooth(0.05, 0.2, RAIN[month]);
  const dew = dry * dawn * (1 - cloudy) * Math.min(1, 0.4 + c.rain) * (1 - dusty);
  return {
    climate: c,
    cover: -0.15 + 0.45 * cloudy + 0.3 * rainy - 0.15 * c.dust * (1 - cloudy),
    overcast: Math.max(0.85 * rainy, 0.25 * cloudy * wetness),
    rain: rainy * (1 - snowing) * (0.35 + 0.65 * shower),
    snow: snowing * (0.4 + 0.6 * shower),
    hail,
    storm,
    wind,
    windDir,
    fog: mist,
    haze: Math.max(dusty, 0.25 * c.dust * (1 - cloudy) * (0.5 + 0.5 * year)),
    dust: dusty,
    temp,
    dew,
  };
}

// --- State ---------------------------------------------------------------------
let month = 0;
let mode: WeatherMode = "auto";
let dayOfMonth = 10;
let yearSeed = 0;
let enabled = true;
let story: (Partial<Weather> & { mode?: WeatherMode; cell?: { x: number; z: number; r: number; y: number } }) | null = null;
let lastHour = NaN;

/** The month, 0 Nisán ... 11 Adar. */
export const weatherMonth = () => month;
export const weatherMode = () => mode;
export const setWeatherMonth = (m: number) => {
  month = ((Math.round(m) % 12) + 12) % 12;
  notify();
};
export const setWeatherMode = (m: WeatherMode) => {
  mode = m;
  notify();
};
/** The map's year (a seed: each year has its own days). */
export const setWeatherYear = (year: number) => {
  yearSeed = Math.round(year);
};
/** The Gráficos switch «Clima»: off, the sky stays fair. */
export const setWeatherEnabled = (on: boolean) => {
  enabled = on;
  notify();
};
export const weatherEnabled = () => enabled;
/**
 * A story's weather (null: back to the map's). `mode` picks a preset, the
 * rest overrides it; `cell` keeps the falling rain, snow or hail inside a
 * circle (world units), for a storm over one army.
 */
export const setWeatherStory = (w: typeof story) => {
  story = w;
};

/** The fair weather a story step without weather gets. */
export const FAIR_WEATHER = { mode: "clear" as WeatherMode };

// The presets of the «Clima» choice, on top of the place's climate.
function preset(m: WeatherMode, base: Weather): Weather {
  const w = { ...base, rain: 0, snow: 0, hail: 0, storm: 0, fog: 0, dust: 0, haze: Math.min(base.haze, 0.15) };
  switch (m) {
    case "clear":
      return { ...w, cover: -0.3, overcast: 0, wind: Math.min(base.wind, 5) };
    case "cloudy":
      return { ...w, cover: 0.35, overcast: 0.35, wind: Math.max(base.wind, 5) };
    case "rain":
      return { ...w, cover: 0.6, overcast: 0.85, rain: 0.6, wind: 9, windDir: -0.35, temp: Math.min(base.temp, 14) };
    case "storm":
      return { ...w, cover: 0.7, overcast: 1, rain: 1, storm: 1, wind: 18, windDir: -0.35, temp: Math.min(base.temp, 12) };
    case "fog":
      return { ...w, cover: 0.15, overcast: 0.3, fog: 1, wind: 1.5, dew: 0.6 };
    case "desertWind":
      return { ...w, cover: -0.25, overcast: 0, haze: 0.85, dust: 1, wind: 14, windDir: Math.PI, temp: Math.max(base.temp, 32), dew: 0 };
    case "snow":
      return { ...w, cover: 0.55, overcast: 0.8, snow: 0.7, wind: 6, windDir: Math.PI / 2, temp: Math.min(base.temp, -1), snowLine: Math.min(base.snowLine, 600) };
    default:
      return base;
  }
}

/** The weather now, eased (the values every layer reads). */
const now: Weather & { cell: THREE.Vector4; label: string } = { ...FAIR, cell: new THREE.Vector4(), label: "" };
export const currentWeather = () => now;

/** For the shaders: plain `{ value }`s, read each frame. */
export const weatherUniforms = {
  wRain: { value: 0 },
  wSnow: { value: 0 },
  wHail: { value: 0 },
  wWet: { value: 0 },
  /** Metres above the sea where snow lies; how strongly (0 hides it). */
  wSnowLine: { value: 9000 },
  /** Wind, m/s, along the map's x and z. */
  wWind: { value: new THREE.Vector2(3, 0) },
  /** The lightning's flash, 0-1. */
  wFlash: { value: 0 },
  /** Where the last strike fell (world: x, the bolt's middle, z), for its light on the water (webgpu/water.ts). */
  wStrike: { value: new THREE.Vector3(0, 0, 0) },
  /** Mist: how thick, its top (world y), its colour. */
  wMist: { value: 0 },
  wMistTop: { value: 0 },
  wHaze: { value: 0 },
  wDust: { value: 0 },
  wDew: { value: 0 },
  /** x, z, radius (world), on (0-1): a story's storm kept to a circle. */
  wCell: { value: new THREE.Vector4() },
  /** The cell's ground (world y). */
  wCellY: { value: 0 },
  /** World y units per metre (the relief's exaggeration). */
  wYPerMeter: { value: 1 },
};

// --- Lightning -------------------------------------------------------------------
export type Strike = { at: number; x: number; z: number; distance: number; seed: number; hold?: number };
let strikes: Strike[] = [];
const strikeListeners = new Set<(s: Strike) => void>();
/** Called at each lightning strike (the bolt, the thunder). */
export const onStrike = (fn: (s: Strike) => void) => {
  strikeListeners.add(fn);
  return () => void strikeListeners.delete(fn);
};
/** For a check by hand (?depurar): a strike now, `km` away, held `hold` seconds (for a screenshot). */
let forced: number | null = null;
let forcedHold = 0;
export const forceStrike = (km = 3, hold = 0) => {
  forced = km;
  forcedHold = hold;
};

// --- Listeners (the UI) -----------------------------------------------------------
const listeners = new Set<() => void>();
let snapshot: { month: number; mode: WeatherMode; label: string; enabled: boolean } = { month, mode, label: "", enabled };
const notify = () => {
  snapshot = { month, mode, label: now.label, enabled };
  for (const l of listeners) l();
};
export const subscribeWeather = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};
export const weatherSnapshot = () => snapshot;

/** A short description of the weather, for the panel. */
function describe(w: Weather) {
  const parts: string[] = [];
  if (w.storm > 0.3) parts.push(w.hail > 0.2 ? "Tormenta con granizo" : "Tormenta");
  else if (w.snow > 0.15) parts.push("Nieva");
  else if (w.rain > 0.55) parts.push("Lluvia fuerte");
  else if (w.rain > 0.08) parts.push("Lluvia");
  else if (w.dust > 0.4) parts.push("Viento del este con polvo");
  else if (w.fog > 0.4) parts.push("Niebla");
  else if (w.overcast > 0.5) parts.push("Nublado");
  else if (w.cover > 0.1) parts.push("Algunas nubes");
  else parts.push("Despejado");
  if (w.dew > 0.35 && w.rain < 0.05) parts.push("rocío");
  parts.push(`unos ${Math.round(w.temp)} °C`);
  // windDir is where it blows toward (x east, z south); a wind is named by where it comes from.
  const a = Math.atan2(-Math.sin(w.windDir), -Math.cos(w.windDir));
  const k = Math.round(((a + 2 * Math.PI) % (2 * Math.PI)) / (Math.PI / 4)) % 8;
  const name = ["este", "sureste", "sur", "suroeste", "oeste", "noroeste", "norte", "noreste"][k];
  parts.push(w.wind > 12 ? `viento fuerte del ${name}` : w.wind > 6 ? `viento del ${name}` : `brisa del ${name}`);
  return parts.join(" · ");
}

// --- Each frame -----------------------------------------------------------------
type Place = { lat: number; lon: number; elev: number };
let target: Weather = { ...FAIR };
let lastDraw = -Infinity;

/** A dry cut can end a storm even while its last flash is still lit. */
export function endLightning() {
  strikes.length = 0;
  forced = null;
  now.storm = 0;
  lastDraw = -Infinity;
}
let lastStrikeBin = -1;
const wind2 = new THREE.Vector2();

/**
 * The weather where the camera looks: drawn a few times a second, eased
 * each frame. `place`: lat, lon and the ground's height (m) at the view's
 * target; `hour`; `lowGround`: the lowest ground near (world y) for the
 * mist; `yPerMeter`; `off`: before Adán (creation.ts has its own sky).
 * `cut`: the view has just cut to a place far away (water.ts justCutFar).
 * Returns true while something moves (rain, snow, lightning, easing).
 */
export function updateWeather(dt: number, seconds: number, place: Place, hour: number, lowGround: number, yPerMeter: number, off = false, still = false, cut = false): boolean {
  // A new day when the clock passes midnight.
  if (hour < lastHour - 12) dayOfMonth = (dayOfMonth + 1) % 30;
  else if (hour > lastHour + 12) dayOfMonth = (dayOfMonth + 29) % 30;
  lastHour = hour;
  // (Every frame just after a cut: the last one drawn is the place left's.)
  if (cut || seconds - lastDraw > 0.25 || lastDraw > seconds) {
    lastDraw = seconds;
    target = draw(place, hour);
    if (!enabled || off) target = { ...FAIR, temp: target.temp, snowLine: off ? 9000 : target.snowLine, wet: 0, run: 0 };
  }
  // Eased over a couple of seconds (a change of the choice fades in).
  // `still` («Animación» off): in a moment and then exactly there, so the map
  // can come to rest; no lightning of its own outside a story.
  const k = 1 - Math.exp(-dt / (still ? 0.15 : 1.6));
  let moving = false;
  // How near counts as there: a last hundredth, or 5 m of snow line, is not seen.
  const near = still ? 5 : 1;
  for (const key of ["cover", "overcast", "rain", "snow", "hail", "storm", "wind", "fog", "haze", "dust", "snowLine", "temp", "dew", "wet"] as const) {
    // After a far cut the storm of the place left is over at once, as on the
    // sea (webgpu/water.ts): Malta's rain fell on over Siracusa's still
    // harbour for seconds. (`cover` too: with the rest gone its clouds alone
    // kept the sky grey.) What rises still takes its time.
    if (cut && (key === "cover" || key === "rain" || key === "overcast" || key === "storm" || key === "wind") && target[key] < now[key]) {
      now[key] = target[key];
      moving = true;
      continue;
    }
    const d = target[key] - now[key];
    if (Math.abs(d) > near * (key === "snowLine" ? 1 : key === "wind" || key === "temp" ? 0.05 : 0.002)) moving = true;
    else if (still) {
      now[key] = target[key];
      continue;
    }
    now[key] += d * k;
  }
  // The stream beds fill in half a minute of rain and take some minutes to
  // dry (hours, in truth). In a story, or with the weather off, at once: a
  // step's fair weather must not find a stream in the way.
  const wait = still ? 0.15 : story || !enabled || off ? 1.6 : target.run > now.run ? 10 : 70;
  now.run += (target.run - now.run) * (1 - Math.exp(-dt / wait));
  // The wind's direction turns the short way round.
  const dd = Math.atan2(Math.sin(target.windDir - now.windDir), Math.cos(target.windDir - now.windDir));
  now.windDir += dd * k;
  if (still && (Math.abs(dd) > 0.01 || Math.abs(target.run - now.run) > 0.005)) moving = true;
  const cell = story?.cell;
  now.cell.set(cell?.x ?? 0, cell?.z ?? 0, cell?.r ?? 0, cell ? 1 : 0);

  // Lightning: strikes at random moments, more in a stronger storm; the
  // same second of the clock gives the same strike.
  const bin = Math.floor(seconds * 2);
  if (bin !== lastStrikeBin) {
    lastStrikeBin = bin;
    const rate = now.storm * 0.22;
    if (forced !== null || (rate > 0.02 && (!still || story) && hash3(bin, 7, yearSeed) < rate)) {
      const a = hash3(bin, 11, 3) * Math.PI * 2;
      const km = forced ?? 1.5 + hash3(bin, 13, 5) ** 1.5 * 12;
      const s: Strike = { at: seconds, x: Math.cos(a) * km * 1000, z: Math.sin(a) * km * 1000, distance: km * 1000, seed: hash3(bin, 17, 9), hold: forced !== null ? forcedHold : 0 };
      forced = null;
      strikes.push(s);
      for (const l of strikeListeners) l(s);
    }
  }
  strikes = strikes.filter((s) => seconds - s.at < 1 + (s.hold ?? 0));
  let flash = 0;
  for (const s of strikes) {
    const t = Math.max(0, seconds - s.at - (s.hold ?? 0));
    // A bright flicker or two, fading: weaker from far away.
    const flicker = Math.exp(-t * 9) + 0.6 * Math.exp(-Math.max(0, t - 0.18) * 12) * (t > 0.18 ? 1 : 0);
    flash = Math.max(flash, flicker * (0.35 + 0.65 * (1 - smooth(1500, 12000, s.distance))));
  }

  // The shaders' values.
  const u = weatherUniforms;
  u.wRain.value = now.rain;
  u.wSnow.value = now.snow;
  u.wHail.value = now.hail;
  u.wWet.value = now.wet;
  u.wSnowLine.value = now.snowLine;
  u.wWind.value.set(Math.cos(now.windDir), Math.sin(now.windDir)).multiplyScalar(now.wind);
  u.wFlash.value = flash;
  u.wMist.value = now.fog;
  u.wMistTop.value = lowGround + (60 + 140 * now.fog) * yPerMeter;
  u.wHaze.value = now.haze;
  u.wDust.value = now.dust;
  u.wDew.value = now.dew;
  u.wCell.value.copy(now.cell);
  u.wCellY.value = cell?.y ?? 0;
  u.wYPerMeter.value = yPerMeter;
  wind2.copy(u.wWind.value);

  const label = enabled ? describe(now) : "";
  if (label !== now.label) {
    now.label = label;
    notify();
  }
  if (still) return moving || strikes.length > 0;
  return moving || flash > 0 || now.rain + now.snow + now.hail + now.dust > 0.01 || now.storm > 0.02;
}

/** The weather drawn for the place and hour (before easing): story, then the choice, then the climate. */
function draw(place: Place, hour: number): Weather {
  const day = yearSeed * 365 + month * 30 + dayOfMonth;
  const s = sample(place.lat, place.lon, place.elev, month, day, hour);
  // Lying snow: the season's line, lower after a snowfall; the ground wet
  // after rain. Both look back over the last hours.
  let wet = 0;
  let fallen = 0;
  let run = 0;
  for (let h = 1; h <= 10; h += 1.5) {
    const back = sample(place.lat, place.lon, place.elev, month, day + Math.floor((hour - h) / 24), (((hour - h) % 24) + 24) % 24);
    const keep = Math.exp(-h / 5);
    wet = Math.max(wet, Math.min(1, back.rain * 2.5) * keep);
    run = Math.max(run, Math.min(1, back.rain * 2) * Math.exp(-h / 7));
    fallen = Math.max(fallen, Math.min(1, back.snow * 3) * Math.exp(-h / 20));
  }
  wet = Math.max(wet, Math.min(1, s.rain * 3), s.dew * 0.25);
  run = Math.max(run, Math.min(1, s.rain * 2));
  const shift = s.climate.snowShift;
  let snowLine = SNOW_LINE[month] + (shift < 0 ? shift * (0.15 + 0.85 * COLD[month]) : shift);
  if (fallen > 0.05) snowLine = Math.min(snowLine, place.elev - 80 * fallen + 200 * (1 - fallen));
  const base: Weather = { ...s, snowLine, wet, run };
  const chosen = story?.mode ?? (story ? "auto" : mode);
  let w = chosen === "auto" ? base : preset(chosen, base);
  if (chosen !== "auto") w.wet = chosen === "rain" || chosen === "storm" ? 1 : chosen === "snow" ? 0.6 : chosen === "fog" ? 0.3 : 0;
  if (chosen !== "auto") w.run = chosen === "storm" ? 1 : chosen === "rain" ? 0.8 : 0;
  if (story) {
    const { mode: _m, cell: _c, ...rest } = story;
    void _m;
    void _c;
    w = { ...w, ...rest };
  }
  return w;
}

/**
 * Whether a boat heading `yaw` at `speed` (m/s) has its sail set (0 or 1):
 * under way with a working wind that isn't ahead of it. Its one square sail
 * can't work into the wind: then, in a calm or a storm it is furled and the
 * boat rowed.
 */
export function sailSet(yaw: number, speed: number) {
  const { x, y } = weatherUniforms.wWind.value;
  const blows = Math.hypot(x, y);
  return speed > 0.5 && blows > 2 && blows < 11 && x * Math.sin(yaw) + y * Math.cos(yaw) > -0.1 * blows ? 1 : 0;
}

/** The wind now, m/s along x and z (for the clouds, the grass, the water). */
export const weatherWind = () => wind2;

/** The season of the fields for the month (farmland.ts SEASON). */
export const monthSeason = (m = month) => MONTHS[m].season;

// ?depurar: hooks for checks by hand.
export const weatherDebug = { setWeatherMonth, setWeatherMode, setWeatherStory, forceStrike, currentWeather, climateAt, sample: (lat: number, lon: number, elev: number, m: number, day: number, hour: number) => sample(lat, lon, elev, m, day, hour) };
