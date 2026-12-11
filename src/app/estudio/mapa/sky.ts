// The sky and the light of the hour: one place sets where the sun and the
// moon are, what colour the sky and the light are, and what the water, the
// clouds, the ground and the models see.
//
// - A sky dome, drawn after the opaque things where nothing else is: the daylight sky scattered by the
//   air (Preetham's model, as three's Sky: deep blue overhead, pale and hazy
//   at the horizon, gold and red around a low sun), the sun's disc; at night
//   a dark blue sky, the stars turning about the pole and the Milky Way; the
//   moon with its phase, pale by day when it is up.
// - Clouds painted in the dome itself (roadmap row 49): a layer of cumulus
//   some 1-2 km over the camera and cirrus far above it, projected per view
//   direction (so they shrink toward the horizon), where the map's cloud
//   field (life.ts cloudDensity, the one the ground's shadows read) has its
//   cloud masses; more of them over the coast, Lebanon and in the rainy
//   season, few over the deserts; grey under a story's cloud cover. Lit by
//   the sun (bright tops, grey bases, a silver lining near the sun, warm at
//   dawn and dusk) and faintly by the moon, hiding the stars. Seen from
//   street level, where the heaped clouds (life.ts) clear away; they fade
//   as the camera rises to the layer, where those take over.
// - The sky as a cube map ("skyEnvironment"), drawn again only when the
//   light changes (and every few seconds for the clouds, which show in it):
//   what the water and the rivers reflect, and, blurred, the models'
//   surroundings for their metal and polish.
// - The light: a soft light from the sky, the sun and the moon as two
//   directional lights (each with its colour and strength by the hour), and
//   a tint for the ground, whose relief shading is painted into its colours
//   (it can't be lit again from a new direction, so it is tinted).
// - Fog the colour of the horizon, so far land fades into the sky.
//
// A story can bring the night (the Red Sea opening at night): it is blended
// over the hour of the map. It can also hold the sun still and place the
// moon (Josué 10:12-14): setCelestialOverride.
//
// The sky's formula is here three times, once per language: JS (skyColor,
// for the fog and the lights), GLSL (the WebGL dome) and TSL (webgpu/sky.ts).
import * as THREE from "three";

/** Shared by the water, the ground's rivers and the clouds. */
export const skyUniforms = {
  /** Where the glints come from: the sun by day, the moon by night. */
  sunDirection: { value: new THREE.Vector3(-0.5, 0.8, 0.4).normalize() },
  sunColor: { value: new THREE.Color(1, 0.95, 0.85) },
  /** The sky's average colour (for what has no reflection of its own). */
  skyReflect: { value: new THREE.Color(0.45, 0.6, 0.78) },
  /** The sun and the moon themselves, wherever they are. */
  sun: { value: new THREE.Vector3(-0.5, 0.8, 0.4).normalize() },
  moon: { value: new THREE.Vector3(0.5, 0.5, -0.3).normalize() },
  moonColor: { value: new THREE.Color(0.45, 0.5, 0.65) },
  /** The sky as a cube map (skyEnvironment): sample it by world direction. */
  skyEnv: { value: null as THREE.Texture | null },
};
export const SKY_GLSL = "uniform vec3 sunDirection;\nuniform vec3 sunColor;\nuniform vec3 skyReflect;\n";

/** The sky as a cube map of world directions, redrawn when the light changes; null until the first frame. */
export const skyEnvironment = () => skyUniforms.skyEnv.value;

/**
 * The light's mood as the last apply() left it, for the colour grade and the
 * light shafts (webgpu/post.ts): 0-1 night, golden hour, a grey cover (a
 * story's or the weather's), dust haze; the hour the sun shows.
 */
export const skyMood = { dark: 0, gold: 0, cover: 0, haze: 0, hour: 12 };
/**
 * [gi hook, row 48] The hemisphere light as the models get it (colour ×
 * intensity, with a lightning flash) and the flash's share: webgpu/gi.ts
 * reads it to put the probes' light in its place.
 */
export const skyHemi = { sky: new THREE.Color(1, 1, 1), ground: new THREE.Color(0.3, 0.3, 0.3), flash: 1 };

let storyNight = 0;
// ?depurar: the dome's clouds turned off by hand, to measure what they cost.
let domeCloudsOff = false;
export const setDomeClouds = (on: boolean) => {
  domeCloudsOff = !on;
};
/** How dark a story's scene makes it, 0 to 1. */
export const setStoryNight = (k: number) => {
  storyNight = k;
};

// The weather of the creative days (creation.ts): `overcast` 0-1 greys the
// sky under a cloud cover that hides the sun's disk, the stars and the moon
// (diffuse light, Génesis 1:3); `gloom` 0-1 darkens it like night but, under
// the clouds, without stars or moon.
let storyCover = 0;
let storyGloom = 0;
export const setStoryWeather = (overcast: number, gloom: number) => {
  storyCover = overcast;
  storyGloom = gloom;
};
const OVERCAST = { zenith: new THREE.Color("#8b929b"), horizon: new THREE.Color("#a9aeb3") };

// The weather's sky (weather.ts, set each frame by scene.ts): a grey deck
// (`overcast`), a dust haze in the air (`haze`: golden, the east wind) and
// the lightning's flash. They join a story's cover in apply(); the flash is
// applied each frame, outside apply(), so it never redraws the cube map.
let weatherOvercast = 0;
let weatherHaze = 0;
let weatherFlash = 0;
const HAZE = { zenith: new THREE.Color("#a49572"), horizon: new THREE.Color("#c4a877") };
export const setWeatherSky = (w: { overcast: number; haze: number; flash: number }) => {
  weatherOvercast = w.overcast;
  weatherHaze = w.haze;
  weatherFlash = w.flash;
};

export type CelestialOverride = {
  /** The sun held at this hour's place (0–24) while the map's own clock goes on; null lets it go. */
  hour?: number | null;
  /** The moon at this direction (normalized, y up); null puts it back on its path. */
  moonDir?: THREE.Vector3 | null;
  /** The moon drawn clearly in daylight (not only pale). */
  moonDay?: boolean;
};
let override: { hour: number | null; moonDir: THREE.Vector3 | null; moonDay: boolean } = { hour: null, moonDir: null, moonDay: false };
let overrideKey = "";
/**
 * For stories: holds the sun still at an hour's place for as long as it
 * is set, places the moon, shows it by day. Fields left out keep their
 * value; `setCelestialOverride(null)` clears everything.
 */
export function setCelestialOverride(o: CelestialOverride | null) {
  override = o
    ? {
        hour: o.hour !== undefined ? o.hour : override.hour,
        moonDir: o.moonDir !== undefined ? (o.moonDir ? o.moonDir.clone().normalize() : null) : override.moonDir,
        moonDay: o.moonDay ?? override.moonDay,
      }
    : { hour: null, moonDir: null, moonDay: false };
  overrideKey = JSON.stringify([override.hour, override.moonDir?.toArray(), override.moonDay]);
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * The sun's direction at an hour (0–24). It rises in the east (+x), crosses
 * the south (+z) at noon some 70° up, and sets in the west.
 */
export function sunAt(hour: number) {
  const a = ((hour - 6) / 12) * Math.PI;
  return new THREE.Vector3(Math.cos(a), Math.sin(a) * 0.94, Math.sin(a) * 0.4).normalize();
}

/**
 * The moon's direction at an hour, `age` days after the new moon: on a
 * path like the sun's, lagging behind it by some 49 minutes a day (full
 * when opposite), a little higher in the south.
 */
export function moonAt(hour: number, age: number) {
  const a = ((hour - (age / 29.53) * 24 - 6) / 12) * Math.PI;
  return new THREE.Vector3(Math.cos(a), Math.sin(a) * 0.9 + 0.05, Math.sin(a) * 0.5).normalize();
}
// Days since the new moon: a waxing gibbous moon, up in the afternoon and
// most of the night.
const MOON_AGE = 10;
// The latitude of the land (degrees): the stars turn about a pole this high in the north (-z).
const LATITUDE = 32;

const C = (hex: string) => new THREE.Color(hex);
const GOLD = { tint: C("#ffdcb8") };
const DAY = { tint: C("#ffffff") };
const NIGHT = { zenith: C("#050913"), horizon: C("#1a2538"), tint: new THREE.Color(0.16, 0.2, 0.36) };

// --- The daylight sky (Preetham, as three's Sky.js) ----------------------------------
/** The air: haze (turbidity), how blue (rayleigh), the glow round the sun (mie), and how bright it is drawn. */
export const SKY_AIR = { turbidity: 3, rayleigh: 1.6, mie: 0.005, mieG: 0.8, exposure: 0.36 };
export const TOTAL_RAYLEIGH = [5.804542996261093e-6, 1.3562911419845635e-5, 3.0265902468824876e-5];
export const MIE_CONST = [1.8399918514433978e14, 2.7798023919660528e14, 4.0790479543861094e14];
const betaR = TOTAL_RAYLEIGH.map((v) => v * SKY_AIR.rayleigh);
const betaM = MIE_CONST.map((v) => 0.434 * 0.2 * SKY_AIR.turbidity * 1e-17 * v * SKY_AIR.mie);
const sunE = (cosZ: number) => 1000 * Math.max(0, 1 - Math.exp(-((1.6110731556870734 - Math.acos(Math.min(1, Math.max(-1, cosZ)))) / 1.5)));
const aces = (x: number) => Math.min(1, Math.max(0, (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14)));
/** How much light the air lets through along a direction (red stays, blue scatters away near the horizon). */
function extinction(d: THREE.Vector3) {
  const z = Math.acos(Math.max(0, d.y));
  const inv = 1 / (Math.cos(z) + 0.15 * Math.pow(93.885 - (z * 180) / Math.PI, -1.253));
  return [0, 1, 2].map((i) => Math.exp(-(betaR[i] * 8400 * inv + betaM[i] * 1250 * inv)));
}
/** The daylight sky's colour (linear, as drawn) toward `d` with the sun at `sun`, without the sun's disc. */
export function skyColor(d: THREE.Vector3, sun: THREE.Vector3, out = new THREE.Color()) {
  const fex = extinction(d);
  const ct = d.dot(sun);
  const rPhase = (3 / (16 * Math.PI)) * (1 + Math.pow(ct * 0.5 + 0.5, 2));
  const g = SKY_AIR.mieG;
  const mPhase = ((1 / (4 * Math.PI)) * (1 - g * g)) / Math.pow(1 - 2 * g * ct + g * g, 1.5);
  const e = sunE(sun.y);
  const k = Math.min(1, Math.max(0, Math.pow(1 - sun.y, 5)));
  const c = [0, 1, 2].map((i) => {
    const ratio = (betaR[i] * rPhase + betaM[i] * mPhase) / (betaR[i] + betaM[i]);
    let lin = Math.pow(e * ratio * (1 - fex[i]), 1.5);
    lin *= 1 - k + k * Math.pow(e * ratio * fex[i], 0.5);
    const tex = (lin + 0.1 * fex[i]) * 0.04 + [0, 0.0003, 0.00075][i];
    return aces(Math.pow(tex, 1 / 2.4) * SKY_AIR.exposure);
  });
  return out.setRGB(c[0], c[1], c[2]);
}

// The same in GLSL (Sky.js's shader, with the curve above).
const SKY_FORMULA_GLSL = /* glsl */ `
const vec3 totalRayleigh = vec3(${TOTAL_RAYLEIGH.join(", ")});
const vec3 mieConst = vec3(${MIE_CONST.map((v) => v.toExponential()).join(", ")});
vec3 skyAces(vec3 x) { return clamp(x * (2.51 * x + 0.03) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
// The daylight sky toward d, with the sun's disc.
vec3 daySky(vec3 d, vec3 sunD) {
  vec3 bR = totalRayleigh * ${SKY_AIR.rayleigh.toFixed(4)};
  vec3 bM = 0.434 * 0.2 * ${SKY_AIR.turbidity.toFixed(4)} * 1e-17 * mieConst * ${SKY_AIR.mie.toFixed(6)};
  float sunE = 1000.0 * max(0.0, 1.0 - exp(-((1.6110731556870734 - acos(clamp(sunD.y, -1.0, 1.0))) / 1.5)));
  float zen = acos(max(0.0, d.y));
  float inv = 1.0 / (cos(zen) + 0.15 * pow(93.885 - zen * 57.29577951, -1.253));
  vec3 fex = exp(-(bR * 8400.0 * inv + bM * 1250.0 * inv));
  float ct = dot(d, sunD);
  float rPhase = 0.05968310365946075 * (1.0 + pow(ct * 0.5 + 0.5, 2.0));
  float g = ${SKY_AIR.mieG.toFixed(4)};
  float mPhase = 0.07957747154594767 * (1.0 - g * g) / pow(1.0 - 2.0 * g * ct + g * g, 1.5);
  vec3 ratio = (bR * rPhase + bM * mPhase) / (bR + bM);
  vec3 lin = pow(sunE * ratio * (1.0 - fex), vec3(1.5));
  lin *= mix(vec3(1.0), pow(sunE * ratio * fex, vec3(0.5)), clamp(pow(1.0 - sunD.y, 5.0), 0.0, 1.0));
  float disc = clamp((ct - 0.99995) * 30000.0, 0.0, 1.0);
  vec3 tex = (lin + 0.1 * fex) * 0.04 + vec3(0.0, 0.0003, 0.00075) + disc * min(sunE * fex, vec3(80.0)) * 0.6;
  return skyAces(pow(tex, vec3(1.0 / 2.4)) * ${SKY_AIR.exposure.toFixed(4)});
}
`;

// --- The clouds in the dome ------------------------------------------------------------
// Their shapes: a tiling texture of puffs made here (cellular noise: the
// distance to the nearest of points scattered one to a cell, inverted, so
// each point is the middle of a round puff), in three sizes added together
// like cauliflower. Read twice at two scales per pixel, it costs far less
// than noise computed per pixel over the whole screen.
let puffs: THREE.DataTexture | null = null;
export function puffTexture() {
  if (puffs) return puffs;
  const N = 256;
  const field = new Float32Array(N * N);
  const rand = (x: number, y: number, s: number) => {
    const h = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453;
    return h - Math.floor(h);
  };
  let lo = Infinity;
  let hi = -Infinity;
  for (const [cells, weight, seed] of [[5, 0.58, 1], [11, 0.28, 2], [23, 0.14, 3]]) {
    const size = N / cells;
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const cx = Math.floor(x / size);
        const cy = Math.floor(y / size);
        let near = Infinity;
        for (let j = -1; j <= 1; j++)
          for (let i = -1; i <= 1; i++) {
            // Wrapped, so the texture tiles.
            const gx = (cx + i + cells) % cells;
            const gy = (cy + j + cells) % cells;
            const px = (cx + i + 0.15 + 0.7 * rand(gx, gy, seed)) * size;
            const py = (cy + j + 0.15 + 0.7 * rand(gy, gx, seed + 9)) * size;
            near = Math.min(near, Math.hypot(px - x, py - y) / size);
          }
        field[y * N + x] += weight * Math.max(0, 1 - near);
      }
  }
  for (const v of field) {
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  const data = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) {
    data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = Math.round(((field[i] - lo) / (hi - lo)) * 255);
    data[i * 4 + 3] = 255;
  }
  puffs = new THREE.DataTexture(data, N, N);
  puffs.wrapS = puffs.wrapT = THREE.RepeatWrapping;
  puffs.magFilter = THREE.LinearFilter;
  puffs.minFilter = THREE.LinearMipmapLinearFilter;
  puffs.generateMipmaps = true;
  puffs.needsUpdate = true;
  return puffs;
}

/**
 * The cloud layers' sizes and how they are drawn (world units: 1 = 10 km),
 * shared by the GLSL and the TSL dome.
 * - PUFF: one tile of the puffs' texture (its largest puffs about 1.2 km
 *   across), and the finer read on top of it (down to some 70 m).
 * - CIRRUS: how far over the cumulus the cirrus are.
 */
export const DOME_CLOUDS = { puff: 0.6, puffFine: 0.17, cirrusAbove: 0.45, toSun: 0.03 };

/**
 * How cloudy it is over a place and a season, added to the cloud field
 * (about -0.2 to +0.15): the coast and the mountains of Lebanon get the
 * sea's moisture, the deserts south and east of the land and Egypt little;
 * the rains fall from autumn to spring (farmland.ts's season: 0.1 sowing,
 * 0.45 Nisán, 0.85 summer).
 */
export function cloudClimate(lat: number, lon: number, season: number) {
  const wet = 0.5 + 0.5 * Math.cos(2 * Math.PI * (season - 0.2));
  const coast = 1 - smooth(34.9, 35.6, lon);
  const north = smooth(32.6, 33.8, lat);
  const desert = Math.max(1 - smooth(30.6, 31.4, lat), smooth(35.9, 36.8, lon) * (1 - smooth(33.2, 34.2, lat)), 1 - smooth(32.6, 33.6, lon), smooth(38, 40, lon));
  return (wet - 0.5) * 0.18 + 0.05 * coast + 0.08 * north - 0.17 * desert;
}

// The clouds in GLSL: the field at the layer where the view ray meets it.
const CLOUD_UNIFORMS_GLSL = /* glsl */ `
uniform sampler2D cloudMap;
uniform vec2 cloudOffset;
uniform float cloudHeight;
uniform float cloudCover;
varying float vCloudMass;
`;
// The cloud masses (life.ts's cloudDensity, five dependent reads), worked
// out at the dome's vertices: the field changes over kilometres, so it is
// smooth across the sky, and the pixels only read the puffs.
const CLOUD_MASS_GLSL = /* glsl */ `
float domeMacro(vec2 w) {
  vec2 o = cloudOffset;
  float weather = textureLod(cloudMap, (w - o * 0.3) / 420.0 + 0.13, 0.0).r;
  vec2 wp = (w - o * 0.5) / 90.0;
  vec2 warp = vec2(textureLod(cloudMap, wp + 0.71, 0.0).r, textureLod(cloudMap, wp.yx + 0.29, 0.0).r) - 0.5;
  vec2 q = w + warp * 16.0;
  vec2 a = (q - o) / 41.0;
  vec2 b = mat2(0.8, -0.6, 0.6, 0.8) * (q - o * vec2(0.7, 1.4)) / 17.3 + 0.37;
  return textureLod(cloudMap, a, 0.0).r * 0.6 + textureLod(cloudMap, b, 0.0).r * 0.4 + (weather - 0.5) * 0.6;
}
float cloudMassAt(vec3 d) {
  float t = max(cloudHeight - cameraPosition.y, 0.0) / max(d.y, 0.004);
  return domeMacro(cameraPosition.xz + d.xz * t) + cloudCover;
}
`;
const CLOUDS_GLSL = /* glsl */ `
uniform sampler2D puffMap;
uniform float cloudFade;
uniform float cirrusFade;
uniform vec3 cloudLit;
uniform vec3 cloudShade;
uniform vec3 cloudHaze;
uniform vec3 cloudLightDir;
// Over the sky's colour: cirrus, then the cumulus.
vec3 domeClouds(vec3 d, vec3 sky) {
  float dy = max(d.y, 0.004);
  vec3 ro = cameraPosition;
  vec2 o = cloudOffset;
  // Where the view ray meets the cumulus' layer, and how far that is.
  float t = max(cloudHeight - ro.y, 0.0) / dy;
  vec2 w = ro.xz + d.xz * t;
  // The cloud masses where the map's field has them (as the heaped clouds
  // seen from above), with this place and season's share.
  float k = smoothstep(0.25, 0.7, vCloudMass);
  float fine = texture2D(puffMap, (w - o * 1.15) / ${DOME_CLOUDS.puffFine.toFixed(3)} + 0.37).r * 0.38;
  float c = clamp((texture2D(puffMap, (w - o) / ${DOME_CLOUDS.puff.toFixed(3)}).r * 0.62 + fine - 0.7 + k * 0.45) * 4.0, 0.0, 1.0);
  // A step toward the light: more cloud there shades this side of it.
  vec2 toLight = normalize(cloudLightDir.xz + vec2(1e-4)) * ${DOME_CLOUDS.toSun.toFixed(3)};
  float cs = clamp((texture2D(puffMap, (w + toLight - o) / ${DOME_CLOUDS.puff.toFixed(3)}).r * 0.62 + fine - 0.7 + k * 0.45) * 4.0, 0.0, 1.0);
  // Thin edges bright, thick middles grey underneath, the lit side brighter.
  float light = clamp(1.0 - c * 0.65 + (c - cs) * 0.6, 0.0, 1.0);
  vec3 col = mix(cloudShade, cloudLit, light);
  float toSun = max(dot(d, cloudLightDir), 0.0);
  // The silver lining: thin cloud near the sun lit through.
  col += cloudLit * (pow(toSun, 12.0) * 1.3 + pow(toSun, 3.0) * 0.08) * (1.0 - c * 0.8);
  // Far clouds pale into the haze of the horizon.
  float low = 1.0 - smoothstep(0.0, 0.3, d.y);
  col = mix(col, cloudHaze, min(0.9, (1.0 - exp(-t * 0.1)) * 0.6 + low * 0.25));
  float a = c * cloudFade * smoothstep(0.0, 0.035, d.y);

  // Cirrus: streaks combed out along the high wind, far above.
  float tc = max(cloudHeight + ${DOME_CLOUDS.cirrusAbove.toFixed(3)} - ro.y, 0.0) / dy;
  vec2 q = mat2(0.94, -0.34, 0.34, 0.94) * (ro.xz + d.xz * tc - o * vec2(1.9, -1.2));
  float streak = texture2D(cloudMap, vec2(q.x / 5.0, q.y / 0.7) + 0.41).r * 0.6 + texture2D(cloudMap, vec2(q.x / 1.6, q.y / 0.13) + 0.77).r * 0.4;
  float ci = smoothstep(0.6, 0.85, streak) * smoothstep(0.25, 0.6, k + 0.25) * cirrusFade * smoothstep(0.02, 0.15, d.y);
  vec3 cirrus = mix(cloudLit, cloudHaze, 0.25 + low * 0.4) + cloudLit * pow(toSun, 8.0) * 0.5;
  sky = mix(sky, cirrus, ci * 0.3);
  return mix(sky, col, a);
}
`;

const DOME_VERTEX = /* glsl */ `
varying vec3 vDir;
${CLOUD_UNIFORMS_GLSL}
${CLOUD_MASS_GLSL}
void main() {
  vDir = normalize(position);
  vCloudMass = cloudMassAt(vDir);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const DOME_FRAGMENT = /* glsl */ `
uniform vec3 sunDir;
uniform vec3 moonDir;
uniform float night;
uniform float day;
uniform float moonShow;
uniform float overcast;
uniform vec3 overcastZenith;
uniform vec3 overcastHorizon;
uniform vec3 nightZenith;
uniform vec3 nightHorizon;
uniform mat3 starTurn;
varying vec3 vDir;
${SKY_FORMULA_GLSL}
${CLOUD_UNIFORMS_GLSL}
${CLOUDS_GLSL}
float skyHash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float skyNoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(skyHash(i), skyHash(i + vec3(1, 0, 0)), f.x), mix(skyHash(i + vec3(0, 1, 0)), skyHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(skyHash(i + vec3(0, 0, 1)), skyHash(i + vec3(1, 0, 1)), f.x), mix(skyHash(i + vec3(0, 1, 1)), skyHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
// A star in the cell of a grid of n cells a radian where d falls (one cell in
// so many, rare): a round point somewhere in it, brighter or fainter.
float skyStar(vec3 d, float n, float rare, float seed) {
  vec3 cell = floor(d * n);
  vec3 at = (cell + 0.5 + (vec3(skyHash(cell + seed + 1.0), skyHash(cell + seed + 2.0), skyHash(cell + seed + 3.0)) - 0.5) * 0.6) / n;
  float r = length(d - normalize(at)) * n;
  return step(rare, skyHash(cell + seed)) * pow(skyHash(cell + seed + 7.0), 3.0) * (1.0 - smoothstep(0.1, 0.24, r));
}
void main() {
  vec3 d = normalize(vDir);
  float up = clamp(d.y, -0.2, 1.0);
  // The day's sky, faded by a story's night; under it the night's own blue.
  vec3 col = daySky(d, sunDir) * day;
  // Under a story's cloud cover: grey, no disk of the sun.
  col = mix(col, mix(overcastHorizon, overcastZenith, pow(smoothstep(-0.02, 0.9, up), 0.6)) * day, overcast);
  col += mix(nightHorizon, nightZenith, pow(smoothstep(-0.02, 0.9, up), 0.6)) * night;
  if (night > 0.01) {
    // The stars, turning about the pole with the hour: a few bright ones and
    // many faint, fewer toward the horizon; the Milky Way a band of light.
    vec3 s = starTurn * d;
    float star = skyStar(s, 300.0, 0.9965, 0.0) * 2.2 + skyStar(s, 700.0, 0.996, 3.0) * 0.35;
    float band = dot(s, normalize(vec3(0.35, 0.55, 0.76)));
    float milky = exp(-band * band * 40.0) * (0.35 + 0.65 * skyNoise(s * 9.0)) * (0.6 + 0.4 * skyNoise(s * 31.0));
    float clear = (1.0 - overcast) * night * smoothstep(0.02, 0.25, d.y) * (1.0 - smoothstep(0.05, 0.3, dot(col, vec3(0.33)) - 0.05));
    col += (vec3(0.85, 0.9, 1.0) * star + vec3(0.11, 0.12, 0.16) * milky) * clear;
  }
  // The moon: lit on the side facing the sun (its phase), pale by day.
  float mc = dot(d, moonDir);
  if (mc > 0.999) {
    vec3 o = (d - moonDir * mc) / 0.022;
    float r = length(o);
    float disc = 1.0 - smoothstep(0.92, 1.0, r);
    vec3 n = o - moonDir * sqrt(max(0.0, 1.0 - r * r));
    float lit = smoothstep(-0.06, 0.06, dot(n, sunDir));
    float maria = 0.78 + 0.22 * skyNoise(o * 3.0 + 4.0);
    vec3 face = vec3(0.95, 0.94, 0.88) * maria;
    float show = (1.0 - overcast) * disc * smoothstep(-0.01, 0.02, d.y) * mix(moonShow, 1.0, night);
    col = mix(col, max(col, face * lit * mix(0.9, 0.8, night)) + vec3(0.012, 0.014, 0.02) * night, show);
  }
  float glow = pow(max(mc, 0.0), 60.0) * 0.08 * night * smoothstep(-0.02, 0.1, moonDir.y);
  col += vec3(0.75, 0.8, 0.95) * glow;
  // The clouds last, over the stars and the moon.
  if (cloudFade + cirrusFade > 0.002) col = domeClouds(d, col);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

type Probe = { texture: THREE.Texture; dispose: () => void };
type Pmrem = { fromCubemap: (cube: THREE.Texture, target?: Probe | null) => Probe; dispose: () => void };
type CubeTarget = THREE.RenderTarget & { texture: THREE.Texture };
export type SkyDomeUniforms = {
  sunDir: { value: THREE.Vector3 };
  moonDir: { value: THREE.Vector3 };
  night: { value: number };
  day: { value: number };
  moonShow: { value: number };
  overcast: { value: number };
  overcastZenith: { value: THREE.Color };
  overcastHorizon: { value: THREE.Color };
  nightZenith: { value: THREE.Color };
  nightHorizon: { value: THREE.Color };
  starTurn: { value: THREE.Matrix3 };
  /** The map's cloud field (life.ts cloudUniforms), lent each frame by setClouds. */
  cloudMap: { value: THREE.Texture | null };
  cloudOffset: { value: THREE.Vector2 };
  puffMap: { value: THREE.Texture };
  /** The cumulus' layer (world y), how much of it and of the cirrus shows (0-1), the place and season's share. */
  cloudHeight: { value: number };
  cloudFade: { value: number };
  cirrusFade: { value: number };
  cloudCover: { value: number };
  /** The clouds' lit side, their shade, the horizon's haze, where their light comes from. */
  cloudLit: { value: THREE.Color };
  cloudShade: { value: THREE.Color };
  cloudHaze: { value: THREE.Color };
  cloudLightDir: { value: THREE.Vector3 };
};
/** What the scene tells the sky about its clouds each frame (setClouds). */
export type SkyClouds = {
  /** life.ts cloudUniforms: the field the heaped clouds and the ground's shadows read. */
  field: { cloudMap: { value: THREE.Texture | null }; cloudOffset: { value: THREE.Vector2 }; cloudBias?: { value: number } };
  /** The heaped clouds' base (world y). */
  height: number;
  /** 0-1: how much the dome's cumulus and cirrus may show (0 where the flat layers take over, or with the life off). */
  low: number;
  high: number;
  /** Where the camera is, and the season (farmland.ts), for how cloudy it is. */
  lat: number;
  lon: number;
  season: number;
  /** The weather's cloud cover (weather.ts), in place of the climate's when given. */
  cover?: number;
};
/** On the WebGPU path (?webgpu): the dome's node material, its probe maker and its cube target (webgpu/). */
export type SkyGpu = {
  dome: (u: SkyDomeUniforms, clouds: boolean) => THREE.Material;
  pmrem: () => Pmrem;
  cubeTarget: (size: number) => CubeTarget;
};

// The cube map's size: enough for reflections on moving water (the dome
// itself is drawn at full sharpness).
const CUBE = 256;
// How often the cube map follows the clouds (seconds).
const CLOUD_REFRESH = 2;

/** `tint`: the colour the ground and water are multiplied by (life.ts). */
export function createSky(scene: THREE.Scene, renderer: THREE.WebGLRenderer, fog: THREE.Fog, tint: THREE.Color, gpu?: SkyGpu) {
  const domeUniforms: SkyDomeUniforms = {
    sunDir: { value: new THREE.Vector3() },
    moonDir: { value: new THREE.Vector3() },
    night: { value: 0 },
    day: { value: 1 },
    moonShow: { value: 0.5 },
    overcast: { value: 0 },
    overcastZenith: { value: OVERCAST.zenith.clone() },
    overcastHorizon: { value: OVERCAST.horizon.clone() },
    nightZenith: { value: NIGHT.zenith.clone() },
    nightHorizon: { value: NIGHT.horizon.clone() },
    starTurn: { value: new THREE.Matrix3() },
    cloudMap: { value: null },
    cloudOffset: { value: new THREE.Vector2() },
    puffMap: { value: puffTexture() },
    cloudHeight: { value: 0.25 },
    cloudFade: { value: 0 },
    cirrusFade: { value: 0 },
    cloudCover: { value: 0 },
    cloudLit: { value: new THREE.Color(1, 1, 1) },
    cloudShade: { value: new THREE.Color(0.6, 0.63, 0.7) },
    cloudHaze: { value: new THREE.Color(0.7, 0.8, 0.9) },
    cloudLightDir: { value: new THREE.Vector3(0, 1, 0) },
  };
  // ?nubes=0 (to measure): no clouds in the dome, not even compiled in.
  const noClouds = new URLSearchParams(typeof window === "undefined" ? "" : window.location.search).get("nubes") === "0";
  const domeMaterial = gpu
    ? gpu.dome(domeUniforms, !noClouds)
    : new THREE.ShaderMaterial({
        uniforms: domeUniforms,
        vertexShader: DOME_VERTEX,
        fragmentShader: noClouds ? DOME_FRAGMENT.replace("if (cloudFade + cirrusFade > 0.002) col = domeClouds(d, col);", "") : DOME_FRAGMENT,
        side: THREE.BackSide,
        depthTest: true,
        depthWrite: false,
        fog: false,
      });
  const domeGeometry = new THREE.SphereGeometry(1, 64, 32);
  const dome = new THREE.Mesh(domeGeometry, domeMaterial);
  // Drawn after everything opaque, just inside the far plane, with the depth
  // test: only the pixels where nothing else was drawn pay for the sky and
  // its clouds (before, it shaded the whole screen, under the land too).
  // Transparent things (the cloud layers, the particles) still come after.
  dome.renderOrder = 1000;
  dome.frustumCulled = false;
  scene.add(dome);
  scene.background = null;

  // The light the models get.
  const hemi = new THREE.HemisphereLight("#fff6e6", "#6b5a44", 1.4);
  const sun = new THREE.DirectionalLight("#fff1d6", 1.6);
  const moon = new THREE.DirectionalLight("#9fb4e0", 0);
  scene.add(hemi, sun, sun.target, moon, moon.target);

  // The sky as a cube map, drawn from where the camera is: a scene of its
  // own (the dome again), lent the clouds while it is drawn (walking the
  // whole map six times for it would cost more than drawing it).
  const cubeTarget: CubeTarget = gpu
    ? gpu.cubeTarget(CUBE)
    : new THREE.WebGLCubeRenderTarget(CUBE, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const cubeCamera = new THREE.CubeCamera(0.1, 4000, cubeTarget as THREE.WebGLCubeRenderTarget);
  const skyScene = new THREE.Scene();
  skyScene.fog = fog;
  const skyDome = new THREE.Mesh(domeGeometry, domeMaterial);
  skyDome.renderOrder = -1000;
  skyDome.frustumCulled = false;
  skyScene.add(skyDome, cubeCamera);
  let reflected: THREE.Object3D[] = [];
  skyUniforms.skyEnv.value = cubeTarget.texture;
  // Blurred, for the models.
  const pmrem: Pmrem = gpu ? gpu.pmrem() : (new THREE.PMREMGenerator(renderer) as unknown as Pmrem);
  let probe: Probe | null = null;

  let hour = 15;
  // The camera's height at the last update (for the clouds' fade).
  let cameraY = 0;
  let domeCloudsShown = false;
  let applied = { hour: NaN, night: NaN, override: "", overcast: NaN, gloom: NaN };
  // The overcast's colours as last applied (grey, or yellowed by dust), and
  // the sky light's strength before a flash.
  const overcastNow = { zenith: OVERCAST.zenith.clone(), horizon: OVERCAST.horizon.clone() };
  let hemiBase = 1.4;
  let flashShown = false;
  const overcastOf = () => Math.max(storyCover, weatherOvercast, weatherHaze * 0.6);
  let lastCube = -Infinity;
  /** Time spent on the last cube map and on the last blur, ms of CPU (to measure). */
  let cubeMs = 0;
  let blurMs = 0;

  const dir = new THREE.Vector3();
  const pole = new THREE.Vector3(0, Math.sin((LATITUDE * Math.PI) / 180), -Math.cos((LATITUDE * Math.PI) / 180));
  const turn = new THREE.Matrix4();
  const zenithC = new THREE.Color();
  const horizonC = new THREE.Color();
  const c = new THREE.Color();

  const apply = () => {
    // A story's cover, or the weather's grey deck, or its dust haze (a
    // yellowed deck, thinner): the sky, the fog and the light follow.
    const haze = weatherHaze * 0.6;
    const storyOvercast = Math.max(storyCover, weatherOvercast, haze);
    const hazeShare = haze > 0.01 ? haze / Math.max(storyOvercast, 1e-3) : 0;
    domeUniforms.overcastZenith.value.copy(OVERCAST.zenith).lerp(HAZE.zenith, hazeShare);
    domeUniforms.overcastHorizon.value.copy(OVERCAST.horizon).lerp(HAZE.horizon, hazeShare);
    overcastNow.zenith.copy(domeUniforms.overcastZenith.value);
    overcastNow.horizon.copy(domeUniforms.overcastHorizon.value);
    const sunDir = sunAt(override.hour ?? hour);
    const e = sunDir.y;
    // 0 by day, 1 at night (sun well below the horizon), with the story's night.
    const dark = Math.max(1 - smooth(-0.18, 0.02, e), storyNight, storyGloom);
    const day = 1 - Math.max(storyNight, storyGloom);
    // Golden around sunrise and sunset.
    const gold = (1 - smooth(0.05, 0.35, e)) * (1 - dark) * (1 - storyOvercast);
    const moonDir = override.moonDir ?? moonAt(hour, MOON_AGE);
    // How much of the moon is lit (0 new, 1 full), from its angle to the sun.
    const phase = (1 - moonDir.dot(sunDir)) / 2;

    domeUniforms.sunDir.value.copy(sunDir);
    domeUniforms.moonDir.value.copy(moonDir);
    domeUniforms.night.value = dark;
    domeUniforms.overcast.value = storyOvercast;
    domeUniforms.day.value = day;
    domeUniforms.moonShow.value = override.moonDay ? 0.95 : 0.5;
    // The stars turn westward about the pole, a turn a day.
    turn.makeRotationAxis(pole, ((hour - 12) / 24) * Math.PI * 2);
    domeUniforms.starTurn.value.setFromMatrix4(turn);

    // The colours of the day's sky, as the dome draws them: overhead, and at
    // the horizon all round (the fog's colour).
    skyColor(dir.set(0, 1, 0), sunDir, zenithC).multiplyScalar(day);
    horizonC.setRGB(0, 0, 0);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      horizonC.add(skyColor(dir.set(Math.cos(a), 0.04, Math.sin(a)).normalize(), sunDir, c));
    }
    horizonC.multiplyScalar(day / 8);
    // Under a story's cloud cover (the creative days).
    zenithC.lerp(c.copy(overcastNow.zenith).multiplyScalar(day), storyOvercast);
    horizonC.lerp(c.copy(overcastNow.horizon).multiplyScalar(day), storyOvercast);
    zenithC.add(c.copy(NIGHT.zenith).multiplyScalar(dark));
    horizonC.add(c.copy(NIGHT.horizon).multiplyScalar(dark));
    fog.color.copy(horizonC);

    // The ground and the water: tinted by the light of the hour.
    tint.copy(DAY.tint).lerp(GOLD.tint, gold).lerp(NIGHT.tint, dark);
    // Under the weather's grey deck or dust the land is dimmer and flatter.
    tint.multiplyScalar(1 - 0.3 * Math.max(weatherOvercast, weatherHaze * 0.5));
    // Glints come from the sun by day, the moon by night.
    const lightDir = dark > 0.5 ? moonDir : sunDir;
    // Sunlight through the air: redder the lower the sun.
    const through = extinction(sunDir.clone().setY(Math.max(0.02, sunDir.y)).normalize());
    const top = Math.max(...through);
    const sunLight = new THREE.Color(through[0] / top, through[1] / top, through[2] / top).lerp(new THREE.Color(1, 0.95, 0.85), 0.35);
    skyUniforms.sun.value.copy(sunDir);
    skyUniforms.moon.value.copy(moonDir);
    skyUniforms.moonColor.value.setRGB(0.45, 0.5, 0.65).multiplyScalar(0.4 + 0.6 * phase);
    skyUniforms.sunDirection.value.copy(lightDir);
    skyUniforms.sunColor.value.copy(sunLight).lerp(skyUniforms.moonColor.value, dark);
    skyUniforms.skyReflect.value.copy(horizonC).lerp(zenithC, 0.5);

    // The clouds' colours (as the dome draws, 0-1): their lit side takes the
    // sunlight (reddened low down), their shade the sky's blue greyed; at
    // night the moon's faint light; grey and flat under a story's cover.
    const sunOn = smooth(-0.06, 0.1, e) * day;
    const moonOn = (0.25 + 0.75 * phase) * smooth(-0.02, 0.15, moonDir.y);
    domeUniforms.cloudLit.value.copy(sunLight).multiplyScalar(0.98 * sunOn).lerp(c.setRGB(0.07, 0.08, 0.105).multiplyScalar(0.3 + 0.7 * moonOn), dark);
    domeUniforms.cloudShade.value.setRGB(0.36, 0.39, 0.46).lerp(zenithC, 0.2).multiplyScalar(0.25 + 0.75 * sunOn).lerp(c.copy(NIGHT.zenith).multiplyScalar(1.3), dark);
    domeUniforms.cloudLit.value.lerp(c.copy(overcastNow.horizon).multiplyScalar(day * 1.05), storyOvercast * 0.8);
    domeUniforms.cloudShade.value.lerp(c.copy(overcastNow.zenith).multiplyScalar(day * 0.72), storyOvercast);
    domeUniforms.cloudHaze.value.copy(horizonC);
    domeUniforms.cloudLightDir.value.copy(lightDir);

    // The lights for the models: the sky's own colour, the sun and the moon.
    const sunUp = smooth(-0.04, 0.12, e) * day * (1 - 0.75 * storyOvercast);
    hemi.color.copy(zenithC).lerp(new THREE.Color("#fff6e6"), 0.6 * (1 - dark));
    hemi.groundColor.set("#6b5a44").multiplyScalar(0.3 + 0.7 * (1 - dark));
    hemi.intensity = 0.35 + 1.05 * (1 - dark);
    hemiBase = hemi.intensity;
    sun.position.copy(sunDir).multiplyScalar(10);
    sun.color.copy(sunLight);
    sun.intensity = 1.6 * sunUp;
    moon.position.copy(moonDir).multiplyScalar(10);
    moon.color.set("#9fb4e0");
    moon.intensity = (1 - storyOvercast) * 0.45 * phase * smooth(-0.02, 0.1, moonDir.y) * Math.max(dark, 0.15 * (1 - sunUp));
    // The light that casts shadows (webgpu/shadows.ts) is `sun`: at night it
    // carries the moon (the same switch as the glints', `lightDir`), so one
    // set of shadow maps serves both. Shadows are as strong as the light
    // that casts them is against the sky's: soft through twilight, faint by
    // moonlight, gone under a story's cloud cover.
    if (dark > 0.5) {
      sun.position.copy(moonDir).multiplyScalar(10);
      sun.color.copy(moon.color);
      sun.intensity = moon.intensity;
      moon.intensity = 0;
    }
    sun.shadow.intensity = Math.min(1, sun.intensity / (dark > 0.5 ? 0.6 : 0.8)) * (dark > 0.5 ? 0.55 : 0.85) * (1 - storyOvercast);
    skyMood.dark = dark;
    skyMood.gold = gold;
    skyMood.cover = Math.max(storyCover, weatherOvercast);
    skyMood.haze = weatherHaze;
    skyMood.hour = override.hour ?? hour;
    applied = { hour, night: storyNight, override: overrideKey, overcast: storyOvercast, gloom: storyGloom };
  };

  // The cube map, from where the camera is; the models' blurred copy only
  // when the light changed enough to show on them (the clouds in it don't
  // matter to them): half an hour of the sun, the night, a story's sky.
  let blurred = { hour: NaN, night: NaN, override: "", overcast: NaN };
  const drawCube = (camera: THREE.Camera, light: boolean) => {
    const t0 = performance.now();
    cubeCamera.position.copy(camera.position);
    skyDome.position.copy(camera.position);
    skyDome.scale.setScalar(1000);
    const lent = reflected.filter((o) => o.visible && o.parent).map((o) => [o, o.parent!] as const);
    for (const [o] of lent) skyScene.add(o);
    cubeCamera.update(renderer, skyScene);
    for (const [o, parent] of lent) parent.add(o);
    const t1 = performance.now();
    cubeMs = t1 - t0;
    const sunHour = override.hour ?? hour;
    if (light && (!probe || !(Math.abs(sunHour - blurred.hour) < 0.5 && Math.abs(storyNight - blurred.night) < 0.1 && overrideKey === blurred.override && Math.abs(overcastOf() - blurred.overcast) < 0.15))) {
      // Drawn again into the same target: a new texture each time made
      // three build every material's nodes again (the environment is part of
      // their key), half a second each time the clouds refreshed it in a
      // storm.
      const next = pmrem.fromCubemap(cubeTarget.texture, probe);
      if (probe && next !== probe) probe.dispose();
      probe = next;
      if (scene.environment !== probe.texture) scene.environment = probe.texture;
      blurred = { hour: sunHour, night: storyNight, override: overrideKey, overcast: overcastOf() };
      blurMs = performance.now() - t1;
    }
  };

  return {
    /** The hour of the day, 0–24. */
    setHour(h: number) {
      hour = ((h % 24) + 24) % 24;
    },
    /** The light that casts the shadows: the sun, or the moon at night. */
    keyLight: sun,
    get hour() {
      return hour;
    },
    /**
     * Each frame, before update: the clouds of the dome (see SkyClouds).
     * They show from below their layer and fade as the camera climbs to it.
     */
    setClouds(p: SkyClouds) {
      const u = domeUniforms;
      u.cloudMap.value = p.field.cloudMap.value;
      u.cloudOffset.value.copy(p.field.cloudOffset.value);
      u.cloudHeight.value = p.height;
      const y = cameraY;
      u.cloudFade.value = noClouds || domeCloudsOff ? 0 : p.low * smooth(0.01, 0.07, p.height - y);
      u.cirrusFade.value = noClouds || domeCloudsOff ? 0 : p.high * smooth(0.02, 0.15, p.height + DOME_CLOUDS.cirrusAbove - y);
      // Eased, so flying over the land the sky changes slowly; under a
      // story's cover, cloud everywhere.
      const cover = (p.cover ?? cloudClimate(p.lat, p.lon, p.season)) + storyCover * 0.75;
      u.cloudCover.value += (cover - u.cloudCover.value) * (Math.abs(cover - u.cloudCover.value) > 0.3 ? 1 : 0.02);
      // The ground's cloud shadows and the heaped clouds follow the same cover.
      if (p.field.cloudBias) p.field.cloudBias.value = u.cloudCover.value;
    },
    /** The dome's clouds show (the cube map follows them as they drift). */
    get cloudsShown() {
      return domeUniforms.cloudFade.value + domeUniforms.cirrusFade.value > 0.002;
    },
    /** What else shows in the cube map besides the sky (the clouds). */
    reflect(objects: THREE.Object3D[]) {
      reflected = objects;
    },
    /** The last cube map's and the last blur's cost (ms of CPU to record them). */
    get cubeMs() {
      return { cube: cubeMs, blur: blurMs };
    },
    /**
     * Each frame: follows the camera; returns true when the light changed.
     * `clouds`: the clouds are showing and moving, so the cube map follows
     * them every few seconds.
     */
    update(camera: THREE.PerspectiveCamera, clouds = false) {
      cameraY = camera.position.y;
      const domeClouds = domeUniforms.cloudFade.value + domeUniforms.cirrusFade.value > 0.002;
      // When they come or go, the cube map is drawn again at once (else the
      // reflections would keep the last clouds).
      const flipped = domeClouds !== domeCloudsShown;
      domeCloudsShown = domeClouds;
      clouds ||= domeClouds;
      dome.position.copy(camera.position);
      dome.scale.setScalar(camera.far * 0.985);
      // The lightning's flash: the grey deck and the sky's light, this frame only.
      if (weatherFlash > 0.001 || flashShown) {
        flashShown = weatherFlash > 0.001;
        const k = 1 + weatherFlash * 2.2;
        domeUniforms.overcastZenith.value.copy(overcastNow.zenith).multiplyScalar(k);
        domeUniforms.overcastHorizon.value.copy(overcastNow.horizon).multiplyScalar(k);
        hemi.intensity = hemiBase * (1 + weatherFlash * 2.5);
      }
      const now = performance.now() / 1000;
      // (Written as "not the same", so the first frame, against NaN, applies.)
      const changed = !(Math.abs(hour - applied.hour) < 0.1 && Math.abs(storyNight - applied.night) < 0.03 && overrideKey === applied.override && Math.abs(overcastOf() - applied.overcast) < 0.03 && Math.abs(storyGloom - applied.gloom) < 0.03);
      if (changed) apply();
      if (changed || !probe || flipped) {
        lastCube = now;
        drawCube(camera, true);
      } else if (clouds && now - lastCube > CLOUD_REFRESH) {
        lastCube = now;
        drawCube(camera, false);
      }
      // [gi hook, row 48]
      skyHemi.sky.copy(hemi.color).multiplyScalar(hemi.intensity);
      skyHemi.ground.copy(hemi.groundColor).multiplyScalar(hemi.intensity);
      skyHemi.flash = hemi.intensity / Math.max(1e-4, hemiBase);
      return changed;
    },
    dispose() {
      probe?.dispose();
      pmrem.dispose();
      cubeTarget.dispose();
      skyUniforms.skyEnv.value = null;
      domeGeometry.dispose();
      domeMaterial.dispose();
      scene.remove(dome, hemi, sun, sun.target, moon, moon.target);
    },
  };
}
