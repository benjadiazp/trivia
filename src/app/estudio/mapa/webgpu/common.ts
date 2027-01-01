// What the map's node materials share: the shared `{ value }` uniforms the
// map's modules keep (life.ts, sky.ts, roads.ts...) read by nodes, the noise, the clouds' density,
// and the trains of waves of the water and the rivers. One TSL function per
// effect, so every material that shows it draws it the same way.
//
// WGSL only samples a texture with implicit derivatives (and only takes
// derivatives) in uniform control flow: inside an If or a Loop, textures are
// read at an explicit level (`.level`) or gradient (`.grad`).
import * as THREE from "three/webgpu";
import { Fn, cubeTexture, dot, float, fract, mat2, mix, normalize, renderGroup, sin, smoothstep, texture, uniform, vec2, vec3 } from "three/tsl";
import { cloudUniforms, ensureClouds, lifeTime, storyUniforms } from "../life";
import { skyUniforms } from "../sky";

// Typed loosely: TSL's node types don't follow chained calls well.
export type N = any;

/**
 * A shared `{ value }` uniform of the map's modules, read each frame by a node.
 * In the render's shared group: a uniform in the default (object) group is
 * copied into every drawn object's own buffer and written again for each,
 * which three's renderer spends CPU on per draw.
 */
export const shared = <T>(u: { value: T }, initial: T): N => uniform(initial as N).setGroup(renderGroup).onRenderUpdate(() => u.value as N);

/** Where the end of the map goes into the horizon's colour: shares of its width from its edge. The land's (ground.ts) and the sea's (water.ts) alike, or it stood out past the land. */
export const RIM: [number, number] = [0.006, 0.055];

// A texture not made yet (the roads' masks, the clouds) is read as this
// until it is: one transparent black texel.
// Filtered, as all the real ones are (the clouds, the fields' mask, the
// wakes): with no filter three gives the shader no sampler, and a shader
// built over several frames while the real texture arrives would then fail
// for good (see masonry.ts `neutral`).
const placeholder = new THREE.DataTexture(new Uint8Array(4), 1, 1);
placeholder.magFilter = placeholder.minFilter = THREE.LinearFilter;
placeholder.needsUpdate = true;

/**
 * A shared texture uniform of the map's modules, sampled at `uv`: the node
 * follows its `.value` (it may be made, or replaced, after the material).
 * `at`: how to sample ("auto" only outside branches and loops).
 */
export function sharedTexture(u: { value: THREE.Texture | null }, uv: N, at: "auto" | { level: N } | { grad: [N, N] } = "auto"): N {
  let node: N = texture((u.value ?? placeholder) as THREE.Texture, uv);
  if (at !== "auto") node = "level" in at ? node.level(at.level) : node.grad(at.grad[0], at.grad[1]);
  return node.onRenderUpdate(() => u.value ?? placeholder);
}

// A cube not made yet reads as this.
const placeholderCube = new THREE.CubeRenderTarget(1).texture;

/** The sky's cube map (sky.ts skyEnvironment) toward a world direction, at a mip level. */
export const skyAt = (dir: N, level: N): N => {
  const node: N = (cubeTexture((skyUniforms.skyEnv.value ?? placeholderCube) as THREE.CubeTexture, dir) as N).level(level);
  node.onRenderUpdate(() => skyUniforms.skyEnv.value ?? placeholderCube);
  return node.rgb;
};

// --- Uniforms every effect reads ---------------------------------------------------
// Made once: every material reads the same nodes.
/**
 * ?depurar: the relief added in 2026-12 turned off part by part, to measure
 * it from one camera (bits: 1 the masonry's bump and joints, 2 the ruts'
 * slope and the ways' bumps).
 */
export const reliefOff = uniform(0);
/** ?depurar: every part of that relief multiplied (10 shows at once whether a part is wired). */
export const reliefGain = uniform(1);
const reliefBit = (b: number): N => float(1).sub(reliefOff.div(b).floor().mod(2)).mul(reliefGain);
/** 1 when this part of the relief is on, 0 when ?depurar turned it off. */
export const reliefOn = { masonry: reliefBit(1), ruts: reliefBit(2) };

/**
 * Pixels drawn for each of the canvas's, along a side (post.ts: the picture's
 * scale, 0.5-1). A shader that chooses its detail by a pixel's size counts the
 * canvas's, `fwidth(...)` times this: by the drawn ones, detail came and went
 * over the whole picture in the frame the scale changed.
 */
export const drawnScale = uniform(1).setGroup(renderGroup);

/** How dark the shade worked out without shadow maps is (sunShade.ts sets it from the key light: nearly all by day, faint by the moon, none under cloud). */
export const shadeStrength = uniform(0.93).setGroup(renderGroup);

export const u = {
  time: shared(lifeTime, 0),
  sunDirection: shared(skyUniforms.sunDirection, new THREE.Vector3()),
  sunColor: shared(skyUniforms.sunColor, new THREE.Color()),
  skyReflect: shared(skyUniforms.skyReflect, new THREE.Color()),
  tint: shared(storyUniforms.tint, new THREE.Color()),
  partA: shared(storyUniforms.partA, new THREE.Vector2()),
  partB: shared(storyUniforms.partB, new THREE.Vector2()),
  partWidth: shared(storyUniforms.partWidth, 0),
  partAmount: shared(storyUniforms.partAmount, 0),
  cloudOffset: shared(cloudUniforms.cloudOffset, new THREE.Vector2()),
  cloudBias: shared(cloudUniforms.cloudBias, 0),
  cloudShade: shared(cloudUniforms.cloudShade, 1),
  /** The sky light's share now (sky.ts LIGHT_BALANCE). */
  skyK: shared(skyUniforms.skyK, 1),
  /** The direct light's on the ground (the same balance). */
  sunK: shared(skyUniforms.sunK, 1),
  night: shared(skyUniforms.night, 0),
  lamps: shared(skyUniforms.lamps, 0),
};

// --- Noise (life.ts lifeHash, lifeNoise) ---------------------------------------------
export const hash = (p: N): N => fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453));
export const noise = Fn(([p]: [N]) => {
  const i: N = p.floor();
  const f0: N = fract(p);
  const f: N = f0.mul(f0).mul(f0.mul(-2).add(3));
  return mix(mix(hash(i), hash(i.add(vec2(1, 0))), f.x), mix(hash(i.add(vec2(0, 1))), hash(i.add(vec2(1, 1))), f.x), f.y);
});

// --- Clouds (life.ts's cloud texture) -----------------------------------------------
/** The cloud texture sampled at `uv` (see sharedTexture for `at`). */
export const cloudAt = (uv: N, at: Parameters<typeof sharedTexture>[2] = "auto"): N => {
  ensureClouds();
  return sharedTexture(cloudUniforms.cloudMap, uv, at).r;
};

/** The cloud cover at a world position (density, about 0-1), as life.ts cloudDensity. */
export const cloudDensity = (w: N, at: Parameters<typeof sharedTexture>[2] = "auto"): N => {
  const o: N = u.cloudOffset;
  // Weather: wide regions of clear sky and of cloud, drifting slowly.
  const weather = cloudAt(w.sub(o.mul(0.3)).div(420).add(0.13), at);
  // Bend the coordinates with a slow noise, so no shape comes back twice.
  const wp: N = w.sub(o.mul(0.5)).div(90);
  const warp = vec2(cloudAt(wp.add(0.71), at), cloudAt(wp.yx.add(0.29), at)).sub(0.5);
  const q: N = w.add(warp.mul(16));
  // Two layers of unrelated sizes, one turned, drifting at different speeds.
  const a = q.sub(o).div(41);
  const b = (mat2(0.8, -0.6, 0.6, 0.8) as N).mul(q.sub(o.mul(vec2(0.7, 1.4)))).div(17.3).add(0.37);
  const d = cloudAt(a, at).mul(0.6).add(cloudAt(b, at).mul(0.4));
  return d.add(weather.sub(0.5).mul(0.6)).add(u.cloudBias);
};

// --- Waves (life.ts LIFE and water.ts SHADE) -------------------------------------------
/**
 * The slope of the water at `w`: directional trains of several sizes, wind
 * from the west-north-west, each faded in only when it is large enough on
 * screen (`px`: world size of a pixel), and fine choppy detail up close.
 * `strength` scales the slope; `crest` is how high on the crests (whitecaps).
 */
export const waves = (w: N, px: N, strength: N = float(1)) => {
  const t: N = u.time;
  const wind = new THREE.Vector2(1, 0.35).normalize();
  let slope: N = vec2(0);
  let crest: N = float(0);
  for (let k = 0; k < 5; k++) {
    const len = 0.9 * Math.pow(0.32, k); // wavelength, world units (9 km down to ~10 m)
    const vis = float(1).sub(smoothstep(len * 0.08, len * 0.25, px));
    const ang = (k - 2) * 0.45 + 0.2 * Math.sin(k * 3.1);
    const d = new THREE.Vector2(wind.x * Math.cos(ang) - wind.y * Math.sin(ang), wind.x * Math.sin(ang) + wind.y * Math.cos(ang));
    const kf = (2 * Math.PI) / len;
    // Longer waves travel faster, but every size crosses the screen at an
    // easy pace: about a tenth of a wavelength a second.
    const ph = dot(w, vec2(d.x, d.y)).mul(kf).sub(t.mul(0.5 + 0.15 * k)).add(noise(w.div(len).mul(0.35).add(k)).mul(2.5));
    slope = slope.add(vec2(d.x, d.y).mul(ph.cos()).mul(vis.mul(0.5).mul(strength)));
    crest = crest.add(ph.sin().mul(0.5).add(0.5).mul(vis.mul(0.5)));
  }
  const near = float(1).sub(smoothstep(0.0008, 0.004, px));
  const cq = w.mul(900).add(vec2(t.mul(0.8), t.mul(0.3)));
  slope = slope.add(vec2(noise(cq), noise(cq.add(5.3))).sub(0.5).mul(near.mul(0.6).mul(strength)));
  const normal: N = normalize(vec3(slope.x.mul(-0.18), 1, slope.y.mul(-0.18)));
  return { slope, crest, normal, near };
};

/** How far into the corridor where the sea opened (story.ts): the distance from its middle line, and its half width. */
export const parting = (w: N) => {
  const ab: N = u.partB.sub(u.partA);
  const h = dot(w.sub(u.partA), ab).div(dot(ab, ab).max(1e-12)).clamp(0, 1);
  const d: N = w.sub(u.partA).sub(ab.mul(h)).length();
  return { d, half: u.partWidth.mul(u.partAmount) };
};

