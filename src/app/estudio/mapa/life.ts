// What makes the map feel alive: water that moves and glints, sand ripples in
// the deserts, wildflowers on green hills seen up close, cloud shadows
// drifting over the land, and flocks of birds. All of it is drawn by the
// terrain's own shaders and one small mesh, so it costs almost nothing; the
// page only keeps redrawing while the animation is on.
import * as THREE from "three";

/** One clock for every animated shader, in seconds. */
export const lifeTime = { value: 0 };

// The clouds, the old-game way: one small tiling texture of soft noise used
// as a height map. Two copies of it scroll in different directions and
// blend, so the clouds change shape as they drift; the slope of the height
// map lights their tops and greys their undersides; and the ground's cloud
// shadows read the very same texture, so each shadow stays under its cloud.
function cloudTexture() {
  const N = 256;
  const data = new Uint8Array(N * N * 4);
  // Tiling value noise in several octaves.
  const rand = (x: number, y: number, p: number) => {
    const h = Math.sin(((x % p) + p) % p * 127.1 + (((y % p) + p) % p) * 311.7 + p * 17.3) * 43758.5453;
    return h - Math.floor(h);
  };
  const noise = (x: number, y: number, p: number) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const fx = x - xi;
    const fy = y - yi;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const a = rand(xi, yi, p);
    const b = rand(xi + 1, yi, p);
    const c = rand(xi, yi + 1, p);
    const d = rand(xi + 1, yi + 1, p);
    return (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
  };
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      let v = 0;
      let amp = 0.55;
      let total = 0;
      for (let o = 0, p = 4; o < 5; o++, p *= 2) {
        v += noise((x / N) * p, (y / N) * p, p) * amp;
        total += amp;
        amp *= 0.5;
      }
      const i = (y * N + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = Math.round((v / total) * 255);
      data[i + 3] = 255;
    }
  const t = new THREE.DataTexture(data, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}
/** Shared by the clouds and their shadows: the texture and how far the wind has carried it. */
export const cloudUniforms = {
  cloudMap: { value: null as THREE.Texture | null },
  cloudOffset: { value: new THREE.Vector2() },
};
const ensureClouds = () => (cloudUniforms.cloudMap.value ??= cloudTexture());
/** Moves the clouds with the wind: `speed` in world units a second (faster seen from higher). */
export const blowClouds = (dt: number, speed: number) => cloudUniforms.cloudOffset.value.add(new THREE.Vector2(0.8, 0.3).multiplyScalar(dt * speed));
// The cloud cover at a world position (density 0-1, and the height map's
// slope for the light). Scales: one tile of the texture spans 25 units (250 km).
const CLOUD_GLSL = /* glsl */ `
uniform sampler2D cloudMap;
uniform vec2 cloudOffset;
float cloudDensity(vec2 w) {
  vec2 o = cloudOffset;
  // Weather: wide regions of clear sky and of cloud, drifting slowly. At
  // this size one tile of the texture is larger than the whole map, so it
  // never repeats.
  float weather = texture2D(cloudMap, (w - o * 0.3) / 420.0 + 0.13).r;
  // Bend the coordinates with a slow noise, so no shape comes back twice.
  vec2 wp = (w - o * 0.5) / 90.0;
  vec2 warp = vec2(texture2D(cloudMap, wp + 0.71).r, texture2D(cloudMap, wp.yx + 0.29).r) - 0.5;
  vec2 q = w + warp * 16.0;
  // Two layers of unrelated sizes, one turned, drifting at different speeds.
  vec2 a = (q - o) / 41.0;
  vec2 b = mat2(0.8, -0.6, 0.6, 0.8) * (q - o * vec2(0.7, 1.4)) / 17.3 + 0.37;
  float d = texture2D(cloudMap, a).r * 0.6 + texture2D(cloudMap, b).r * 0.4;
  return d + (weather - 0.5) * 0.6;
}
`;

/**
 * Story effects drawn by the ground itself: a corridor where the sea opens
 * (from a to b, half `width` wide, `amount` 0 closed to 1 open), and a tint
 * over everything (night falls during the crossing of the Red Sea).
 */
export const storyUniforms = {
  partA: { value: new THREE.Vector2() },
  partB: { value: new THREE.Vector2() },
  partWidth: { value: 0 },
  partAmount: { value: 0 },
  tint: { value: new THREE.Color(1, 1, 1) },
};

// The noise the ground and the clouds share.
const NOISE_ONLY = /* glsl */ `
float lifeHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float lifeNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(lifeHash(i), lifeHash(i + vec2(1.0, 0.0)), f.x), mix(lifeHash(i + vec2(0.0, 1.0)), lifeHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
`;

const NOISE = /* glsl */ `
uniform sampler2D kindMap;
uniform float lifeTime;
` + CLOUD_GLSL + `
uniform vec2 partA, partB;
uniform float partWidth, partAmount;
uniform vec3 tint;
varying vec2 vLife;
` + NOISE_ONLY + ``;

// Runs right after the map's color is read. Colors here are linear light.
// World units are 10 km; px is how many of them one screen pixel covers, so
// fine details fade out before they would shimmer.
const LIFE = /* glsl */ `
{
  vec4 kind = texture2D(kindMap, vMapUv);
  float px = max(length(fwidth(vLife)), 1e-5);
  float t = lifeTime;
  // Cloud shadows, drifting slowly from the west.
  // (a little offset from the cloud itself, as the sun is not overhead)
  float cloud = smoothstep(0.55, 0.75, cloudDensity(vLife + vec2(0.6, 0.4)));
  diffuseColor.rgb *= 1.0 - 0.16 * cloud;
  // Sea starts at 0.1 (see paint): below that, the texture is blending into
  // the coast, and the shore stays land.
  float sea = smoothstep(0.07, 0.1, kind.r);
  float water = max(sea, smoothstep(0.4, 0.6, kind.g));
  if (water > 0.01) {
    vec3 still = diffuseColor.rgb;
    // How deep: 0 at the shore, 1 far out (see paint).
    float deep = clamp((kind.r - 0.1) / 0.9, 0.0, 1.0);
    // Waves: directional trains of several sizes, wind from the west-north-
    // west, each faded in only when it is large enough on screen, so nothing
    // shimmers. Their slopes make the surface's normal.
    vec2 wind = normalize(vec2(1.0, 0.35));
    vec2 slope = vec2(0.0);
    float crest = 0.0;
    for (int k = 0; k < 5; k++) {
      float fk = float(k);
      float len = 0.9 * pow(0.32, fk);              // wavelength, world units (9 km down to ~10 m)
      float vis = 1.0 - smoothstep(len * 0.08, len * 0.25, px);
      float ang = (fk - 2.0) * 0.45 + 0.2 * sin(fk * 3.1);
      vec2 d = vec2(wind.x * cos(ang) - wind.y * sin(ang), wind.x * sin(ang) + wind.y * cos(ang));
      float kf = 6.2831853 / len;
      // Longer waves travel faster, but every size crosses the screen at an
      // easy pace: about a tenth of a wavelength a second.
      float ph = dot(vLife, d) * kf - t * (0.5 + 0.15 * fk) + lifeNoise(vLife / len * 0.35 + fk) * 2.5;
      float amp = 0.5 * vis;
      slope += d * cos(ph) * amp;
      crest += (sin(ph) * 0.5 + 0.5) * amp;
    }
    // Fine choppy detail up close.
    float nearSea = 1.0 - smoothstep(0.0008, 0.004, px);
    vec2 cq = vLife * 900.0 + vec2(t * 0.8, t * 0.3);
    slope += (vec2(lifeNoise(cq), lifeNoise(cq + 5.3)) - 0.5) * 0.6 * nearSea;
    vec3 nrm = normalize(vec3(-slope.x * 0.18, 1.0, -slope.y * 0.18));
    // Sky reflected more at grazing angles; the sun's path sparkles.
    vec3 view = normalize(cameraPosition - vec3(vLife.x, 0.0, vLife.y));
    float fres = pow(1.0 - clamp(dot(nrm, view), 0.0, 1.0), 4.0);
    vec3 sunDir = normalize(vec3(-0.5, 0.8, 0.4));
    float spec = pow(clamp(dot(reflect(-view, nrm), sunDir), 0.0, 1.0), 180.0);
    vec3 moving = still * (0.9 + 0.2 * clamp(dot(nrm, sunDir), 0.0, 1.0));
    moving = mix(moving, vec3(0.5, 0.63, 0.78), fres * 0.2 * sea);
    moving += vec3(1.0, 0.95, 0.85) * spec * 1.6 * sea;
    // Turquoise shallows with shimmering light on the bottom, up close.
    float shallow = sea * (1.0 - smoothstep(0.0, 0.12, deep));
    moving = mix(moving, moving * vec3(0.75, 1.15, 1.1) + vec3(0.0, 0.03, 0.03), shallow * 0.6);
    float caustic = pow(abs(sin(lifeNoise(vLife * 2500.0 + t * 0.6) * 6.2831)), 8.0);
    moving += caustic * 0.06 * shallow * nearSea;
    // Whitecaps on the crests out at sea, more where the wind is stronger
    // (under the clouds of a front).
    float gust = smoothstep(0.35, 0.75, cloudDensity(vLife * 0.5));
    float capNoise = lifeNoise(vLife * 260.0 + vec2(t * 0.15, 0.0)) * 0.6 + lifeNoise(vLife * 41.0 - t * 0.05) * 0.4;
    // Scattered, not in lines: crests only count where a patchy noise allows.
    float capPatch = smoothstep(0.55, 0.85, lifeNoise(vLife * 9.0 + vec2(t * 0.02, 0.0)) * 0.6 + gust * 0.5);
    float caps = smoothstep(0.86, 0.97, crest * 0.3 + capNoise * 0.7) * capPatch * sea * smoothstep(0.05, 0.3, deep);
    caps *= 1.0 - smoothstep(0.001, 0.02, px);
    moving = mix(moving, vec3(0.92, 0.95, 0.97), caps * 0.6);
    // Breakers: bands of waves rolling in over the shallows toward the
    // shore, breaking into foam as the water gets shallow.
    float band = fract(deep * 40.0 + t * 0.08 + lifeNoise(vLife * 60.0) * 0.8);
    float breaker = smoothstep(0.9, 0.98, band) * (1.0 - smoothstep(0.01, 0.1, deep)) * sea;
    breaker *= smoothstep(0.35, 0.75, lifeNoise(vLife * 700.0 + t * 0.4));
    moving = mix(moving, vec3(0.9, 0.94, 0.96), breaker * 0.45 * (1.0 - smoothstep(0.002, 0.02, px)));
    // A thin line of surf right at the coast, coming and going: sea with land
    // in the next texels.
    vec2 texel = 1.0 / vec2(textureSize(kindMap, 0));
    float land = 0.0;
    for (int k = 0; k < 4; k++) {
      vec2 o = k == 0 ? vec2(texel.x, 0.0) : k == 1 ? vec2(-texel.x, 0.0) : k == 2 ? vec2(0.0, texel.y) : vec2(0.0, -texel.y);
      vec4 n = texture2D(kindMap, vMapUv + o * 1.5);
      land = max(land, 1.0 - max(smoothstep(0.07, 0.1, n.r), smoothstep(0.4, 0.6, n.g)));
    }
    // Only while a texel covers a few pixels at most: on a coarse map seen up
    // close, a texel-wide line of surf would be a thick band.
    float texelPx = 1.0 / max(length(fwidth(vMapUv / texel)), 1e-4);
    float shore = sea * land * (1.0 - smoothstep(3.0, 6.0, texelPx));
    moving = mix(moving, vec3(0.85, 0.9, 0.93), shore * (0.35 + 0.3 * sin(t * 1.3 + vLife.x * 8.0 + vLife.y * 6.0)));
    // Rivers and lakes: calmer, only the ripples and the light.
    diffuseColor.rgb = mix(still, moving, water * mix(0.55, 1.0, sea));
  }
  if (partAmount > 0.001 && water > 0.01) {
    // The sea opened: wet sea floor between two walls of water, foam along them.
    vec2 ab = partB - partA;
    float h = clamp(dot(vLife - partA, ab) / dot(ab, ab), 0.0, 1.0);
    float d = length(vLife - partA - ab * h);
    float half_ = partWidth * partAmount;
    float floor_ = 1.0 - smoothstep(half_ * 0.85, half_, d);
    vec3 seabed = vec3(0.30, 0.24, 0.15) * (0.85 + 0.15 * lifeNoise(vLife * 40.0));
    diffuseColor.rgb = mix(diffuseColor.rgb, seabed, floor_ * water);
    float foam = smoothstep(half_ * 0.7, half_, d) * (1.0 - smoothstep(half_, half_ * 1.25, d));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.85, 0.92, 0.95), foam * water * partAmount);
  }
  if (water < 0.99) {
    float sv = kind.b * 2.0 - 1.0;
    float sand = clamp(-sv * 1.6, 0.0, 1.0);
    float green = clamp(sv * 1.4, 0.0, 1.0);
    if (sand > 0.02) {
      // Dunes across the wind (from the north-west), and fine ripples on them.
      vec2 d = vec2(0.8, 0.6);
      float warp = lifeNoise(vLife * 0.8) * 3.0;
      float dune = sin(dot(vLife, d) * 5.0 + warp) * 0.5 + 0.5;
      float dunes = 1.0 - smoothstep(0.08, 0.3, px);
      float rip = sin(dot(vLife, d) * 60.0 + warp * 8.0 + lifeNoise(vLife * 12.0) * 4.0) * 0.5 + 0.5;
      float ripples = 1.0 - smoothstep(0.006, 0.025, px);
      // Heat: a faint brightness that wavers over the hot sand.
      float heat = lifeNoise(vLife * 3.0 + vec2(0.0, t * 0.3));
      diffuseColor.rgb *= 1.0 + sand * ((dune - 0.5) * 0.16 * dunes + (rip - 0.5) * 0.12 * ripples + (heat - 0.5) * 0.05);
    }
    if (green > 0.2) {
      // Grass swaying: waves of light moving with the wind.
      float sway = lifeNoise(vLife * 5.0 + vec2(t * 0.35, t * 0.15));
      diffuseColor.rgb *= 1.0 + (sway - 0.5) * 0.08 * green;
      // Wildflowers (anemones, daisies, crocus), one in some cells of ~100 m,
      // seen only when a cell covers a few pixels.
      float cell = 0.01;
      vec2 c = floor(vLife / cell);
      // Gone again very close, where the plants themselves take over: a
      // flower drawn 30 m wide would look like a coloured disc.
      float fade = (1.0 - smoothstep(cell * 0.06, cell * 0.14, px)) * smoothstep(cell * 0.01, cell * 0.03, px);
      if (fade > 0.0 && lifeHash(c) > 1.0 - 0.3 * green) {
        vec2 f = fract(vLife / cell) - 0.5 - (vec2(lifeHash(c + 3.1), lifeHash(c + 7.7)) - 0.5) * 0.5;
        float dot_ = 1.0 - smoothstep(0.1, 0.2, length(f));
        float pick = lifeHash(c + 11.3);
        vec3 col = pick < 0.45 ? vec3(0.8, 0.03, 0.04) : pick < 0.72 ? vec3(0.9, 0.65, 0.03) : pick < 0.9 ? vec3(0.9, 0.9, 0.85) : vec3(0.35, 0.12, 0.6);
        diffuseColor.rgb = mix(diffuseColor.rgb, col, dot_ * fade * 0.9);
      }
    }
  }
  // Up close the photo is a blur (a pixel of it is 100 m or more): the
  // ground gets its own grain, soil and stones of a few metres, patches of
  // tens of metres, and dark dots of scrub on the land, faded in only where
  // the camera is close enough to see them.
  float close = 1.0 - smoothstep(0.0004, 0.004, px);
  if (close > 0.0 && water < 0.5) {
    float grain = lifeNoise(vLife * 2600.0) * 0.5 + lifeNoise(vLife * 700.0) * 0.3 + lifeNoise(vLife * 160.0) * 0.2;
    diffuseColor.rgb *= 1.0 + (grain - 0.5) * 0.32 * close;
    vec2 sc = floor(vLife / 0.0009);
    vec2 sf = fract(vLife / 0.0009) - 0.5 - (vec2(lifeHash(sc + 1.7), lifeHash(sc + 5.3)) - 0.5) * 0.6;
    float bush = (1.0 - smoothstep(0.05, 0.11, length(sf))) * step(0.72 - kind.b * 0.4, lifeHash(sc + 9.1));
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.72, 0.78, 0.6), bush * close * 0.6);
  }
  diffuseColor.rgb *= tint;
}
`;

/**
 * Adds the living ground to a terrain material's shader. Call it from the
 * material's onBeforeCompile, after any other changes; `kind` is the texture
 * of what the ground is (see paint in terrain.ts).
 */
export function addLife(shader: THREE.WebGLProgramParametersWithUniforms, kind: THREE.Texture) {
  shader.uniforms.kindMap = { value: kind };
  shader.uniforms.lifeTime = lifeTime;
  ensureClouds();
  Object.assign(shader.uniforms, storyUniforms, cloudUniforms);
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", "#include <common>\nvarying vec2 vLife;")
    .replace("#include <begin_vertex>", "#include <begin_vertex>\nvLife = (modelMatrix * vec4(position, 1.0)).xz;");
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", "#include <common>\n" + NOISE)
    .replace("#include <map_fragment>", "#include <map_fragment>\n" + LIFE);
}

/** A texture of what the ground is: read as plain data, never smoothed into colors. */
export function kindTexture(canvas: HTMLCanvasElement) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.NoColorSpace;
  t.generateMipmaps = true;
  return t;
}

// --- Birds ---------------------------------------------------------------------------

type Flock = { lat: number; lon: number; birds: number; radius: number; color: string; tips?: string };
// Where birds gather: the Hula valley and the Jordan, on the great
// migration route between Africa and Europe (storks and cranes), the Sea of
// Galilee, the Nile delta, the coast by Carmel, and the rivers of Mesopotamia.
const FLOCKS: Flock[] = [
  { lat: 33.1, lon: 35.62, birds: 16, radius: 1.4, color: "#f4f1ea", tips: "#1d1d1d" }, // storks
  { lat: 32.82, lon: 35.58, birds: 12, radius: 0.7, color: "#f2f2ee", tips: "#555" }, // gulls over the lake
  { lat: 32.3, lon: 35.56, birds: 12, radius: 1.2, color: "#9a9aa0", tips: "#2a2a2a" }, // cranes
  { lat: 31.75, lon: 35.2, birds: 7, radius: 0.8, color: "#4a3a30" },
  { lat: 32.75, lon: 34.95, birds: 10, radius: 1.0, color: "#f0f0f0", tips: "#888" }, // gulls
  { lat: 30.9, lon: 31.2, birds: 18, radius: 2.0, color: "#ecebe6", tips: "#222" },
  { lat: 30.05, lon: 31.25, birds: 10, radius: 1.2, color: "#3b3b3b" },
  { lat: 32.54, lon: 44.42, birds: 12, radius: 1.5, color: "#efefe9", tips: "#222" },
  { lat: 31.0, lon: 46.1, birds: 10, radius: 1.2, color: "#3a3a3e" },
  { lat: 36.36, lon: 43.15, birds: 9, radius: 1.2, color: "#4a3a30" },
  { lat: 35.2, lon: 33.4, birds: 9, radius: 1.3, color: "#f0f0f0", tips: "#888" },
  { lat: 37.95, lon: 27.35, birds: 9, radius: 1.2, color: "#f0f0f0", tips: "#888" },
  { lat: 37.97, lon: 23.72, birds: 8, radius: 1.0, color: "#3a3a3e" },
];

/**
 * Flocks wheeling over their places, their wings beating. Every bird moves in
 * the vertex shader from its own circle and phase, so nothing runs per frame
 * but the clock. Tiny from afar: hidden beyond `farthest` world units.
 */
export function createBirds(project: (lat: number, lon: number) => [number, number], groundY: (lat: number, lon: number) => number) {
  // One bird: two wings and a small body, 1 unit wide (scaled in the shader).
  const shape = new Float32Array([
    // left wing
    -1, 0, -0.05, -0.12, 0, 0.18, -0.12, 0, -0.2,
    // right wing
    1, 0, -0.05, 0.12, 0, -0.2, 0.12, 0, 0.18,
    // body
    0, 0, 0.42, -0.12, 0, -0.2, 0.12, 0, -0.2,
    0, 0, -0.5, 0.12, 0, -0.2, -0.12, 0, -0.2,
  ]);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(shape, 3));
  const n = FLOCKS.reduce((sum, f) => sum + f.birds, 0);
  const circle = new Float32Array(n * 4); // centre x, z, radius, phase
  const height = new Float32Array(n * 2); // y, speed
  const color = new Float32Array(n * 6); // body, wing tips
  let i = 0;
  let seed = 7;
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (const f of FLOCKS) {
    const [x, z] = project(f.lat, f.lon);
    const y = Math.max(0, groundY(f.lat, f.lon));
    const body = new THREE.Color(f.color);
    const tips = new THREE.Color(f.tips ?? f.color);
    for (let b = 0; b < f.birds; b++, i++) {
      // Each bird on its own circle near the flock's centre, at its own phase.
      circle.set([x + (random() - 0.5) * f.radius * 0.6, z + (random() - 0.5) * f.radius * 0.6, f.radius * (0.5 + random() * 0.6), random() * Math.PI * 2], i * 4);
      height.set([y + 0.35 + random() * 0.25, 0.05 + random() * 0.03], i * 2);
      color.set([body.r, body.g, body.b, tips.r, tips.g, tips.b], i * 6);
    }
  }
  geometry.setAttribute("aCircle", new THREE.InstancedBufferAttribute(circle, 4));
  geometry.setAttribute("aHeight", new THREE.InstancedBufferAttribute(height, 2));
  // Six colors per bird, read as two vec3s: the body and the wing tips.
  const colors = new THREE.InstancedInterleavedBuffer(color, 6);
  geometry.setAttribute("aColor0", new THREE.InterleavedBufferAttribute(colors, 3, 0));
  geometry.setAttribute("aColor1", new THREE.InterleavedBufferAttribute(colors, 3, 3));
  geometry.instanceCount = n;
  const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  // Birds keep a readable size on screen: smaller as the camera comes down.
  const birdScale = { value: 0.07 };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.lifeTime = lifeTime;
    shader.uniforms.birdScale = birdScale;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nuniform float lifeTime;\nuniform float birdScale;\nattribute vec4 aCircle;\nattribute vec2 aHeight;\nattribute vec3 aColor0;\nattribute vec3 aColor1;\nvarying vec3 vBird;"
      )
      .replace(
        "#include <begin_vertex>",
        /* glsl */ `
        // Around its circle (the speed in world units a second, ~180 km/h on
        // the map's scale, slow enough to follow), wings flapping.
        float a = aCircle.w + lifeTime * aHeight.y / aCircle.z;
        float flap = sin(lifeTime * 9.0 + aCircle.w * 5.0);
        vec3 local = position;
        float span = abs(local.x);
        local.y += flap * 0.55 * span * span;
        vBird = mix(aColor0, aColor1, smoothstep(0.6, 1.0, span));
        // Face along the circle (counter-clockwise), tilted into the turn.
        vec2 dir = vec2(-sin(a), cos(a));
        mat2 yaw = mat2(dir.y, -dir.x, dir.x, dir.y);
        local.y += local.x * 0.25;
        local.xz = yaw * local.xz;
        vec3 transformed = local * birdScale;
        transformed += vec3(aCircle.x + cos(a) * aCircle.z, aHeight.x + sin(lifeTime * 0.7 + aCircle.w) * 0.05, aCircle.y + sin(a) * aCircle.z);
        `
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vBird;")
      .replace("vec4 diffuseColor = vec4( diffuse, opacity );", "vec4 diffuseColor = vec4( vBird, opacity );");
  };
  const mesh = new THREE.Mesh(geometry, material);
  // Birds move in the shader, so three.js can't know where they are.
  mesh.frustumCulled = false;
  return {
    mesh,
    /** Shows the birds only when the camera is close enough to see them. */
    update(cameraDistance: number) {
      mesh.visible = cameraDistance < 50;
      birdScale.value = Math.min(0.07, Math.max(0.004, cameraDistance * 0.004));
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

/**
 * Clouds with volume, the way recent games draw them, made light enough for
 * a TV: the view ray is marched through a slab of sky in a dozen steps, and
 * at each step the scrolling height map says whether that point is inside a
 * cloud (flat bases, heaped tops, thicker where the map is higher). Light
 * fades with depth into the cloud (bright tops, grey bases, glowing edges
 * against the sun), and opacity builds up as the light would be absorbed.
 * The shadows on the ground come from the same map. Seen from above or from
 * below; they thin out when the camera is inside the layer.
 */
export function createClouds() {
  const material = new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, depthWrite: false, fog: true, side: THREE.DoubleSide });
  const slab = { value: new THREE.Vector3(0.3, 0.5, 1) }; // base, top, fade
  material.onBeforeCompile = (shader) => {
    shader.uniforms.slab = slab;
    ensureClouds();
    Object.assign(shader.uniforms, cloudUniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vCloudW;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvCloudW = (modelMatrix * vec4(position, 1.0)).xyz;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec3 slab;\nvarying vec3 vCloudW;" + NOISE_ONLY + CLOUD_GLSL)
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        vec3 ro = cameraPosition;
        vec3 rd = normalize(vCloudW - ro);
        float base = slab.x;
        float top = slab.y;
        float depth = top - base;
        // Where the view ray is inside the slab.
        float ta = (base - ro.y) / rd.y;
        float tb = (top - ro.y) / rd.y;
        float t0 = max(0.0, min(ta, tb));
        float t1 = max(ta, tb);
        // Long grazing rays are cut short: they would only add haze.
        t1 = min(t1, t0 + depth * 6.0);
        // Clear sky along this ray: stop before the march (most of the map).
        vec3 pa = ro + rd * t0;
        vec3 pb = ro + rd * t1;
        if (max(cloudDensity(pa.xz), max(cloudDensity(pb.xz), cloudDensity(mix(pa.xz, pb.xz, 0.5)))) < 0.48) discard;
        const int STEPS = 12;
        float dt = (t1 - t0) / float(STEPS);
        // Jitter the start, so the steps never show as bands.
        float t = t0 + dt * lifeHash(gl_FragCoord.xy);
        float trans = 1.0;
        vec3 light = vec3(0.0);
        vec3 sun = normalize(vec3(-0.5, 0.8, 0.4));
        float glow = pow(clamp(dot(rd, sun), 0.0, 1.0), 6.0);
        for (int i = 0; i < STEPS; i++) {
          vec3 p = ro + rd * t;
          float n = cloudDensity(p.xz);
          // The cloud's own top over its flat base: higher where denser.
          float h = smoothstep(0.5, 0.92, n);
          float rel = (p.y - base) / depth;
          // A lens: the base rises toward the cloud's edge as its top falls,
          // so clouds are rounded, not columns.
          float bottom = (1.0 - h) * 0.45;
          float topH = 0.35 + h * 0.65;
          float inside = h * smoothstep(bottom, bottom + 0.12, rel) * (1.0 - smoothstep(topH - 0.2, topH, rel)) * step(0.001, h);
          if (inside > 0.001) {
            float a = 1.0 - exp(-inside * dt / depth * 6.0);
            // Light reaching this point: less the deeper below the cloud's top.
            float lit = exp(-max(0.0, h - rel) * 2.6);
            vec3 col = mix(vec3(0.58, 0.63, 0.72), vec3(1.0, 0.98, 0.94), lit) + glow * 0.25 * (1.0 - h);
            light += trans * a * col;
            trans *= 1.0 - a;
            if (trans < 0.03) break;
          }
          t += dt;
        }
        float alpha = (1.0 - trans) * slab.z * 0.72;
        diffuseColor.rgb = light / max(1.0 - trans, 0.001);
        diffuseColor.a = alpha;`
      );
  };
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), material);
  mesh.renderOrder = 2;
  mesh.frustumCulled = false;
  return {
    mesh,
    /**
     * Follows the camera. `height`: the base of the layer; `thickness`;
     * `fade` 0-1 (0: gone). The plane sits on the side of the slab facing
     * the camera, so the march always starts where the view enters it.
     */
    update(camera: THREE.Camera, height: number, size: number, fade: number, thickness = 0.2) {
      const above = camera.position.y > height + thickness;
      mesh.position.set(camera.position.x, above ? height + thickness : height, camera.position.z);
      mesh.scale.set(size, 1, size);
      slab.value.set(height, height + thickness, fade);
      mesh.visible = fade > 0.01;
    },
    dispose() {
      mesh.geometry.dispose();
      material.dispose();
    },
  };
}
