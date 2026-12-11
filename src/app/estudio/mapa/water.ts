// The water as its own surface over the seabed: the sea at sea level, and
// the Mar de Galilea and the Mar Salado at their own levels in the rift.
// Where it meets the land is where the coast is, at the terrain's own
// resolution, not along the pixels of a texture. Its shader:
// - waves: directional trains of several sizes (each only when large enough
//   on screen), whose slopes light the surface;
// - the sky reflected at grazing angles, and the sun's sparkling path;
// - clear turquoise water over sand in the shallows, deep blue far out
//   (how deep comes from the elevation data, in a small texture);
// - whitecaps scattered over open water (more under cloud fronts), and
//   breakers rolling in to the shore, where a line of foam comes and goes;
// - cloud shadows, the night of a story, and the sea opening when it opened.
import * as THREE from "three";
import { cloudUniforms, lifeTime, storyUniforms } from "./life";
import { SKY_GLSL, skyUniforms } from "./sky";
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
  /** A lake's level in the scene, at full relief. */
  lakeY: (meters: number) => number;
  /** The Jordan rift, where the lakes are. */
  rift: { lon: number[]; lat: number[] };
};

// How deep, as a texture over a region: sqrt of the depth, so the shallows
// get most of the range; 0 is land. Shared with the WebGPU water.
export function depthTexture(r: Region, depthAt: (lat: number, lon: number) => number, scale: number) {
  const w = Math.round(r.width * scale);
  const h = Math.round(r.height * scale);
  const data = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const lat = r.lat[1] - ((y + 0.5) / h) * (r.lat[1] - r.lat[0]);
    for (let x = 0; x < w; x++) {
      const lon = r.lon[0] + ((x + 0.5) / w) * (r.lon[1] - r.lon[0]);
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

const WATER = /* glsl */ `
uniform sampler2D depthWide, depthDetail;
uniform vec4 wideBox, detailBox, riftBox; // x0, z0, x1, z1 (world)
uniform float lifeTime, calm, mineral, seaStorm;
uniform sampler2D cloudMap;
uniform vec2 cloudOffset;
uniform vec2 partA, partB;
uniform float partWidth, partAmount;
uniform vec3 tint;
${SKY_GLSL}
varying vec3 vWater;
float wHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float wNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(wHash(i), wHash(i + vec2(1.0, 0.0)), f.x), mix(wHash(i + vec2(0.0, 1.0)), wHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float depthAt(vec2 w) {
  vec2 d = (w - detailBox.xy) / (detailBox.zw - detailBox.xy);
  if (d.x > 0.0 && d.x < 1.0 && d.y > 0.0 && d.y < 1.0) return texture2D(depthDetail, d).r;
  return texture2D(depthWide, (w - wideBox.xy) / (wideBox.zw - wideBox.xy)).r;
}
`;

const SHADE = /* glsl */ `
{
  vec2 w = vWater.xz;
  float t = lifeTime;
  float px = max(length(fwidth(w)), 1e-6);
  // 0 at the water's edge, 1 deep.
  float deep = depthAt(w);
  if (deep < 0.02) discard;
  // The sea doesn't reach into the rift: its lakes have their own surfaces.
  vec2 r0 = min(riftBox.xy, riftBox.zw);
  vec2 r1 = max(riftBox.xy, riftBox.zw);
  if (calm < 0.01 && w.x > r0.x && w.x < r1.x && w.y > r0.y && w.y < r1.y) discard;
  float shore = 1.0 - smoothstep(0.04, 0.14, deep);
  // Fades into the sky at the edges of the map, like the land.
  vec2 e = (w - wideBox.xy) / (wideBox.zw - wideBox.xy);
  float edge = smoothstep(0.0, 0.06, min(min(e.x, 1.0 - e.x), min(e.y, 1.0 - e.y) * 1.4));
  // The sea opened: no water in the corridor.
  if (partAmount > 0.001) {
    vec2 ab = partB - partA;
    float h = clamp(dot(w - partA, ab) / dot(ab, ab), 0.0, 1.0);
    if (length(w - partA - ab * h) < partWidth * partAmount * 0.95) discard;
  }
  // Waves.
  vec2 wind = normalize(vec2(1.0, 0.35));
  vec2 slope = vec2(0.0);
  float crest = 0.0;
  float strength = mix(1.0, 0.45, calm) * (1.0 + 1.3 * seaStorm);
  for (int k = 0; k < 5; k++) {
    float fk = float(k);
    float len = 0.9 * pow(0.32, fk);
    float vis = 1.0 - smoothstep(len * 0.08, len * 0.25, px);
    float ang = (fk - 2.0) * 0.45 + 0.2 * sin(fk * 3.1);
    vec2 d = vec2(wind.x * cos(ang) - wind.y * sin(ang), wind.x * sin(ang) + wind.y * cos(ang));
    float kf = 6.2831853 / len;
    float ph = dot(w, d) * kf - t * (0.5 + 0.15 * fk) + wNoise(w / len * 0.35 + fk) * 2.5;
    slope += d * cos(ph) * 0.5 * vis * strength;
    crest += (sin(ph) * 0.5 + 0.5) * 0.5 * vis;
  }
  float nearW = 1.0 - smoothstep(0.0008, 0.004, px);
  vec2 cq = w * 900.0 + vec2(t * 0.8, t * 0.3);
  slope += (vec2(wNoise(cq), wNoise(cq + 5.3)) - 0.5) * 0.6 * nearW * strength;
  vec3 nrm = normalize(vec3(-slope.x * 0.18, 1.0, -slope.y * 0.18));
  vec3 view = normalize(cameraPosition - vWater);
  vec3 sunDir = sunDirection;
  // The water's own colour: turquoise over sand in the shallows, deep blue
  // far out (the Mar Salado milky and mineral). The shallows are clear: the
  // seabed shows through.
  vec3 shallowC = mix(vec3(0.04, 0.32, 0.4), vec3(0.3, 0.6, 0.55), mineral);
  vec3 deepC = mix(vec3(0.02, 0.12, 0.26), vec3(0.12, 0.36, 0.42), mineral);
  vec3 col = mix(shallowC, deepC, smoothstep(0.08, 0.7, deep));
  float alpha = mix(0.6, 0.97, smoothstep(0.03, 0.3, deep));
  col *= 0.88 + 0.22 * clamp(dot(nrm, sunDir), 0.0, 1.0);
  float fres = pow(1.0 - clamp(dot(nrm, view), 0.0, 1.0), 4.0);
  col = mix(col, skyReflect, fres * 0.3);
  alpha = max(alpha, fres * 0.9);
  float spec = pow(clamp(dot(reflect(-view, nrm), sunDir), 0.0, 1.0), 220.0);
  col += sunColor * spec * 1.8;
  // Whitecaps, scattered, more under cloud fronts (stronger wind).
  vec2 cp = (w * 0.5 - cloudOffset) / 41.0;
  float gust = smoothstep(0.4, 0.8, texture2D(cloudMap, cp).r);
  float capNoise = wNoise(w * 260.0 + vec2(t * 0.15, 0.0)) * 0.6 + wNoise(w * 41.0 - t * 0.05) * 0.4;
  float capPatch = smoothstep(0.55, 0.85, wNoise(w * 9.0 + vec2(t * 0.02, 0.0)) * 0.6 + gust * 0.5 + seaStorm * 0.25);
  float caps = smoothstep(0.86, 0.97, crest * 0.3 + capNoise * 0.7) * capPatch * smoothstep(0.15, 0.4, deep) * (1.0 - calm * (1.0 - seaStorm * 0.5));
  caps *= 1.0 - smoothstep(0.001, 0.02, px);
  col = mix(col, vec3(0.93, 0.96, 0.98), caps * 0.6);
  alpha = max(alpha, caps * 0.8);
  // Breakers rolling in over the shallows, and the line of foam at the edge,
  // coming and going.
  float band = fract(deep * 14.0 + t * 0.12 + wNoise(w * 60.0) * 0.7);
  float breaker = smoothstep(0.88, 0.97, band) * shore * smoothstep(0.35, 0.75, wNoise(w * 700.0 + t * 0.4)) * (1.0 - calm * 0.7);
  float lap = 0.5 + 0.5 * sin(t * 1.1 + wNoise(w * 30.0) * 6.0);
  float edgeFoam = (1.0 - smoothstep(0.02, 0.045 + 0.02 * lap, deep)) * smoothstep(0.3, 0.7, wNoise(w * 500.0 + t * 0.3));
  // The Mar Salado leaves white salt on its shores instead.
  float foam = max(breaker * 0.6, edgeFoam * 0.85) * (1.0 - smoothstep(0.003, 0.03, px) * 0.5);
  col = mix(col, mix(vec3(0.92, 0.95, 0.97), vec3(0.96, 0.95, 0.9), mineral), foam);
  alpha = max(alpha, foam);
  // Cloud shadows, as on the land.
  vec2 a = (w + vec2(0.6, 0.4) - cloudOffset) / 41.0;
  float cloud = smoothstep(0.55, 0.75, texture2D(cloudMap, a).r * 0.6 + texture2D(cloudMap, mat2(0.8, -0.6, 0.6, 0.8) * (w + vec2(0.6, 0.4) - cloudOffset * vec2(0.7, 1.4)) / 17.3 + 0.37).r * 0.4);
  col *= 1.0 - 0.14 * cloud;
  // A storm's water: darker and greyer.
  col = mix(col, vec3(dot(col, vec3(0.33))) * 0.7, seaStorm * 0.5);
  diffuseColor.rgb = col * tint;
  diffuseColor.a = alpha * edge;
}
`;

function waterMaterial(uniforms: Record<string, { value: unknown }>, calm: number, mineral: number) {
  const material = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, fog: true });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, { lifeTime, calm: { value: calm }, seaStorm: waterStorm, mineral: { value: mineral } }, cloudUniforms, storyUniforms, skyUniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWater;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvWater = (modelMatrix * vec4(position, 1.0)).xyz;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\n" + WATER)
      .replace("#include <color_fragment>", "#include <color_fragment>\n" + SHADE);
  };
  material.customProgramCacheKey = () => `water-${calm}-${mineral}`;
  return material;
}

export function createWater(ctx: WaterContext) {
  const group = new THREE.Group();
  const box = (r: Region) => {
    const [x0, z0] = ctx.project(r.lat[1], r.lon[0]);
    const [x1, z1] = ctx.project(r.lat[0], r.lon[1]);
    return new THREE.Vector4(x0, z0, x1, z1);
  };
  const wideBox = box(ctx.wide);
  const detailBox = box(ctx.detail);
  const uniforms = {
    depthWide: { value: depthTexture(ctx.wide, ctx.depthAt, 1) },
    depthDetail: { value: depthTexture(ctx.detail, ctx.depthAt, 1) },
    wideBox: { value: wideBox },
    detailBox: { value: detailBox },
    riftBox: { value: box({ lon: ctx.rift.lon as [number, number], lat: ctx.rift.lat as [number, number], width: 1, height: 1 }) },
  };
  const plane = (x0: number, z0: number, x1: number, z1: number, material: THREE.Material) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2), material);
    mesh.position.set((x0 + x1) / 2, 0, (z0 + z1) / 2);
    mesh.renderOrder = 1;
    group.add(mesh);
    return mesh;
  };
  // The sea, over the whole map.
  const sea = plane(wideBox.x, wideBox.y, wideBox.z, wideBox.w, waterMaterial(uniforms, 0, 0));
  // The lakes of the rift, each at its own level, over its own basin.
  const lakes = LAKES.map((l) => {
    const [x0, z0] = ctx.project(l.lat[1], l.lon[0]);
    const [x1, z1] = ctx.project(l.lat[0], l.lon[1]);
    const mesh = plane(x0, z0, x1, z1, waterMaterial(uniforms, l.calm, l.mineral));
    return { mesh, level: l.level };
  });
  return {
    group,
    /** The lakes' levels follow the relief (scene.ts). */
    setRelief(k: number) {
      for (const l of lakes) l.mesh.position.y = ctx.lakeY(l.level) * k + LAKE_RAISE;
      sea.position.y = 0;
    },
    dispose() {
      for (const m of [sea, ...lakes.map((l) => l.mesh)]) {
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      }
      uniforms.depthWide.value.dispose();
      uniforms.depthDetail.value.dispose();
    },
  };
}

// --- Shared with the WebGPU water (webgpu/water.ts) -------------------------------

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

let storyWeather: Partial<SeaWeather> | null = null;
/**
 * The weather a story brings (null: back to the usual), e.g.
 * `setSeaWeather({ wind: 18, storm: 1 })` for the storm Jesús calmed on the
 * lake (Mateo 8:23-27), or `{ wind: 25, direction: …, storm: 1 }` for
 * Pablo's ship off Malta (Hechos 27). What isn't given stays as usual.
 */
export const setSeaWeather = (w: Partial<SeaWeather> | null) => {
  storyWeather = w;
};

// The map's weather (weather.ts): its wind raises the waves when it is
// stronger than the water's usual one; a storm darkens and whips them.
// The WebGL water's share of it (its waves are drawn, not simulated).
const waterStorm = { value: 0 };
let weatherSea: { wind: number; direction: number; storm: number } | null = null;
export const setWeatherSea = (w: typeof weatherSea) => {
  weatherSea = w;
  waterStorm.value = w ? Math.min(1, Math.max(w.storm, (w.wind - 8) / 14)) : 0;
};

const smooth01 = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The weather on a water, where the camera looks (lat, lon), at an hour (0–24). */
export function seaWeatherAt(body: WaterBodyId, lat: number, lon: number, hour: number): SeaWeather {
  const usual = { ...USUAL[body === "mar" && lat < 30.2 && lon > 32.2 ? "rojo" : body] };
  // The wind rises through the day and drops in the night (sea breezes;
  // the lake is calmest at dawn, Juan 21:4).
  const day = smooth01(7, 13, hour) * (1 - smooth01(18, 23, hour));
  usual.wind *= body === "mar" ? 0.7 + 0.3 * day : 0.25 + 0.75 * day;
  if (weatherSea) {
    // A lake's squalls come stronger than the open sea's share of the same wind.
    if (weatherSea.wind > usual.wind) {
      usual.wind = weatherSea.wind;
      usual.direction = weatherSea.direction;
    }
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
 * The waves as the WebGPU water drew them last (its significant height in
 * metres and the peak's angular frequency), for the water nearest the
 * camera; NaN where it doesn't draw them (WebGL, before its first frame).
 */
export const drawnSea = { hs: NaN, peak: 1 };

/**
 * How far above the still water a floating hull rides (metres): the boats
 * are not moved by the drawn waves (on the GPU, not sampled back), so in a
 * squall the crests rose over their gunwales and the disciples stood
 * chest-deep in the lake ("Calma una tormenta"). The FFT's crests, sharpened
 * by its sideways motion, stand about the significant height over the mean
 * (at half of it the disciples were still waist-deep at 8 s): the hulls
 * ride at 0.85 of it, heaving 0.3 of it at the waves' own period. `w`: the
 * weather, for when no waves are drawn.
 */
export type HullCut = { x: number; z: number; yaw: number; halfLength: number; halfWidth: number; top: number; gunwale: number };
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

export function rideHeight(seconds: number, phase: number, w?: SeaWeather) {
  const est = w ? jonswap(w) : null;
  const hs = Number.isFinite(drawnSea.hs) ? drawnSea.hs : (est?.hs ?? 0);
  const peak = Number.isFinite(drawnSea.hs) ? drawnSea.peak : (est?.peak ?? 1);
  return hs * (0.85 + 0.3 * Math.sin(seconds * peak + phase));
}
