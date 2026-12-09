// What makes the map feel alive: water that moves and glints, sand ripples in
// the deserts, wildflowers on green hills seen up close, cloud shadows
// drifting over the land, and flocks of birds. All of it is drawn by the
// terrain's own shaders and one small mesh, so it costs almost nothing; the
// page only keeps redrawing while the animation is on.
import * as THREE from "three";

/** One clock for every animated shader, in seconds. */
export const lifeTime = { value: 0 };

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

const NOISE = /* glsl */ `
uniform sampler2D kindMap;
uniform float lifeTime;
uniform vec2 partA, partB;
uniform float partWidth, partAmount;
uniform vec3 tint;
varying vec2 vLife;
float lifeHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float lifeNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(lifeHash(i), lifeHash(i + vec2(1.0, 0.0)), f.x), mix(lifeHash(i + vec2(0.0, 1.0)), lifeHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
`;

// Runs right after the map's color is read. Colors here are linear light.
// World units are 10 km; px is how many of them one screen pixel covers, so
// fine details fade out before they would shimmer.
const LIFE = /* glsl */ `
{
  vec4 kind = texture2D(kindMap, vMapUv);
  float px = max(length(fwidth(vLife)), 1e-5);
  float t = lifeTime;
  // Cloud shadows, drifting slowly from the west.
  vec2 cp = vLife * 0.09 + vec2(t * 0.012, t * 0.004);
  float cloud = smoothstep(0.6, 0.82, lifeNoise(cp) * 0.65 + lifeNoise(cp * 2.3 + 4.0) * 0.35);
  diffuseColor.rgb *= 1.0 - 0.14 * cloud;
  // Sea starts at 0.1 (see paint): below that, the texture is blending into
  // the coast, and the shore stays land.
  float sea = smoothstep(0.07, 0.1, kind.r);
  float water = max(sea, smoothstep(0.4, 0.6, kind.g));
  if (water > 0.01) {
    vec3 still = diffuseColor.rgb;
    // Two sizes of waves: broad swells seen from afar, small ones up close.
    float near = 1.0 - smoothstep(0.015, 0.08, px);
    vec2 p = vLife * 0.6;
    float swell = lifeNoise(p + vec2(t * 0.05, t * 0.02)) * 0.6 + lifeNoise(p * 2.3 - vec2(t * 0.07, -t * 0.03)) * 0.4;
    vec2 q = vLife * 6.0;
    float ripple = lifeNoise(q + vec2(t * 0.5, t * 0.2)) * 0.6 + lifeNoise(q * 2.7 - vec2(t * 0.6, -t * 0.4)) * 0.4;
    float w = mix(swell, ripple, near * 0.7);
    vec3 moving = still * (1.0 + (w - 0.5) * 0.14);
    // Sun glints: small, sparse, only up close.
    float g = lifeNoise(q * 3.1 + vec2(t * 0.9, -t * 0.6));
    moving += pow(smoothstep(0.8, 0.98, g * 0.5 + w * 0.5), 4.0) * 0.25 * near;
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
    moving = mix(moving, vec3(0.8, 0.88, 0.92), shore * (0.25 + 0.2 * sin(t * 1.3 + vLife.x * 8.0 + vLife.y * 6.0)) * near);
    diffuseColor.rgb = mix(still, moving, water);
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
      float fade = 1.0 - smoothstep(cell * 0.06, cell * 0.14, px);
      if (fade > 0.0 && lifeHash(c) > 1.0 - 0.3 * green) {
        vec2 f = fract(vLife / cell) - 0.5 - (vec2(lifeHash(c + 3.1), lifeHash(c + 7.7)) - 0.5) * 0.5;
        float dot_ = 1.0 - smoothstep(0.1, 0.2, length(f));
        float pick = lifeHash(c + 11.3);
        vec3 col = pick < 0.45 ? vec3(0.8, 0.03, 0.04) : pick < 0.72 ? vec3(0.9, 0.65, 0.03) : pick < 0.9 ? vec3(0.9, 0.9, 0.85) : vec3(0.35, 0.12, 0.6);
        diffuseColor.rgb = mix(diffuseColor.rgb, col, dot_ * fade * 0.9);
      }
    }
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
  Object.assign(shader.uniforms, storyUniforms);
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
