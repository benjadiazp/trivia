// What makes the map feel alive: water that moves and glints, sand ripples in
// the deserts, wildflowers on green hills seen up close, cloud shadows
// drifting over the land, and flocks of birds. All of it is drawn by the
// terrain's own shaders and one small mesh, so it costs almost nothing; the
// page only keeps redrawing while the animation is on.
import * as THREE from "three";
import { GROUND_TILE } from "./groundDetail";
export { GROUND_TILE };

/** One clock for every animated shader, in seconds. */
export const lifeTime = { value: 0 };

// The clouds, the old-game way: one small tiling texture of soft noise used
// as a height map. Two copies of it scroll in different directions and
// blend, so the clouds change shape as they drift; the slope of the height
// map lights their tops and greys their undersides; and the ground's cloud
// shadows read the very same texture, so each shadow stays under its cloud.
let cloudFloor = 0;
function cloudTexture() {
  const N = 256;
  let minimum = 255;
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
      minimum = Math.min(minimum, data[i]);
      data[i + 3] = 255;
    }
  // Linear filtering averages neighbouring values. Allow half a byte
  // per mip level for rounding, plus one for the final sample.
  cloudFloor = Math.max(0, minimum - Math.log2(N) * 0.5 - 1) / 255;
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
  /** How much cloudier than the field the place, season and weather make it (sky.ts setClouds, weather.ts). */
  cloudBias: { value: 0 },
  /**
   * How much the heaped clouds' shadows show (scene.ts): they fade with
   * their clouds from atlas heights, where the specks of a cloud field
   * covered the whole map in white.
   */
  cloudShade: { value: 1 },
};
/** The cloud texture, made on first use (also by the WebGPU materials). */
export const ensureClouds = () => (cloudUniforms.cloudMap.value ??= cloudTexture());
/** A lower bound on every filtered sample, known when building shaders. */
export function minimumCloudSample() {
  ensureClouds();
  return cloudFloor;
}
/** Moves the clouds with the wind: `speed` in world units a second (faster seen from higher). */
export const blowClouds = (dt: number, speed: number) => cloudUniforms.cloudOffset.value.add(cloudWind.clone().multiplyScalar(dt * speed));
// Where the clouds drift (x, z, about unit length): from the west-south-west
// by default; the weather (weather.ts) turns it with its wind.
const cloudWind = new THREE.Vector2(0.8, 0.3);
export const setCloudWind = (x: number, z: number) => {
  const l = Math.hypot(x, z);
  if (l > 1e-3) cloudWind.set((x / l) * 0.85, (z / l) * 0.85);
};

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
  // The creative days (creation.ts): 1 is bare rock before the plants of
  // the third day (Génesis 1:11), 0 the land as it is.
  barren: { value: 0 },
};

/** A texture of what the ground is: read as plain data, never smoothed into colors. */
/**
 * The ground's normals (terrain.ts paint): two bytes a sample,
 * rows from the south up. RG8: half the memory of the RGBA canvas they were.
 */
export function normalTexture(data: Uint8Array, width: number, height: number) {
  const t = new THREE.DataTexture(data, width, height, THREE.RGFormat, THREE.UnsignedByteType);
  t.colorSpace = THREE.NoColorSpace;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

/**
 * A streamed tile's painted picture as bytes (RGBA, rows from the south up:
 * scene.ts rowsUp, or tileCache.ts), filtered and mipmapped as its canvas was.
 */
export function pictureTexture(data: Uint8Array, width: number, height: number, o: { srgb: boolean; anisotropy?: number }) {
  const t = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.colorSpace = o.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = o.anisotropy ?? 1;
  t.needsUpdate = true;
  return t;
}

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
export function createBirds(
  project: (lat: number, lon: number) => [number, number],
  groundY: (lat: number, lon: number) => number,
  /** Their node material (webgpu/clouds.ts). */
  gpu: typeof import("./webgpu/clouds").birdsNodeMaterial
) {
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
  // Birds keep a readable size on screen: smaller as the camera comes down.
  const birdScale = { value: 0.07 };
  const material = gpu(birdScale) as unknown as THREE.MeshBasicMaterial;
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
 * the map: the view ray is marched through a slab of sky in a dozen steps, and
 * at each step the scrolling height map says whether that point is inside a
 * cloud (flat bases, heaped tops, thicker where the map is higher). Light
 * fades with depth into the cloud (bright tops, grey bases, glowing edges
 * against the sun), and opacity builds up as the light would be absorbed.
 * The shadows on the ground come from the same map. Seen from above or from
 * below; they thin out when the camera is inside the layer.
 */
/**
 * A thin layer of cloud at its own height, moved by its own wind: high
 * cirrus streaks racing ahead of the weather, or low ragged scud blown fast
 * under the heaped clouds. Flat and cheap (no marching): one texture read
 * or three per pixel. Seen against the clouds in between, their different
 * speeds and headings give the sky its depth.
 */
export function createCloudLayer(kind: "cirrus" | "scud", gpu: typeof import("./webgpu/clouds").cloudLayerNodeMaterial) {
  const offset = { value: new THREE.Vector2(Math.random() * 50, Math.random() * 50) };
  const opacity = { value: 1 };
  const material = gpu(kind, offset, opacity) as unknown as THREE.MeshBasicMaterial;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), material);
  mesh.renderOrder = kind === "cirrus" ? 1 : 3;
  mesh.frustumCulled = false;
  // Each layer's own wind: cirrus fast from the south-west, scud fast from the west.
  const wind = kind === "cirrus" ? new THREE.Vector2(0.75, -0.66).multiplyScalar(3.2) : new THREE.Vector2(0.95, 0.2).multiplyScalar(2.2);
  return {
    mesh,
    /** Follows the camera at `height`; `dt` seconds of wind at `speed` (as blowClouds); `fade` 0-1. */
    update(camera: THREE.Camera, height: number, size: number, dt: number, speed: number, fade: number) {
      mesh.position.set(camera.position.x, height, camera.position.z);
      mesh.scale.set(size, 1, size);
      offset.value.addScaledVector(wind, dt * speed);
      opacity.value = fade;
      mesh.visible = fade > 0.01;
    },
    dispose() {
      mesh.geometry.dispose();
      material.dispose();
    },
  };
}

export function createClouds(gpu: typeof import("./webgpu/clouds").cloudsNodeMaterial) {
  const slab = { value: new THREE.Vector3(0.3, 0.5, 1) }; // base, top, fade
  const material = gpu(slab) as unknown as THREE.MeshBasicMaterial;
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
