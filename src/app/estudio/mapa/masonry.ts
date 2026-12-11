// The surface of everything built in code (houses of every land, the great
// buildings, ruins, wells, folds, debris, city walls), so it matches the
// textured models beside it. Eight materials made in code as PBR sets
// (masonryTextures.ts: albedo, normal, roughness, occlusion, all tiling):
// fieldstone, dressed ashlar, lime plaster, mud brick, fired brick, packed
// earth, basalt and wood. They are laid on each face from its own position
// (no UVs needed), a metre of wall always the same size; the colour each
// piece was built with still decides its tone, and also which material it is:
//
// - nearly black: a door or a window, left as it is;
// - dark and warm: wood;
// - light: plaster (dressed stone in a material made `dressed`, the great
//   buildings, up to the whitest tones, which stay plaster);
// - warm and saturated: brick, fired if red, sun-dried if tan;
// - dark grey: basalt;
// - grey or grey-brown: fieldstone (ashlar when `dressed`);
// - tops of things: packed earth (or the plaster or wood they are made of).
//
// Each face takes one material (its colour is the same all over), so the
// shader reads one tile, not all eight. The relief (normal map) fades out
// as a texel shrinks below a pixel, so houses don't shimmer from afar; the
// mipmaps flatten it too. Walls darken toward the ground (dust and rain
// splash) and vary over the whole building, so no two look freshly painted.
import * as THREE from "three";
import { COLS, MASONRY, ROWS, TILE, buildMasonryAtlas } from "./masonryTextures";

const neutral = (r: number, g: number, b: number) => {
  const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1);
  t.needsUpdate = true;
  return t;
};

/**
 * The atlas, shared by every masonry material of both renderers. It starts
 * neutral (no relief, plain tone) and is swapped for the real one when the
 * worker has drawn it.
 */
export const masonryMaps = {
  /** R albedo, G roughness, B occlusion. */
  a: { value: neutral(128, 235, 255) as THREE.Texture },
  /** RG normal, B height. */
  b: { value: neutral(128, 128, 128) as THREE.Texture },
};
let ready = false;
let started = false;
/** For checking (scene.debug().masonry): where the atlas was drawn, and when it arrived (ms after the start). */
export const masonryStatus = { via: "waiting" as "waiting" | "worker" | "main", ms: 0 };
let startedAt = 0;
const waiting = new Set<() => void>();

/** Runs `then` when the real atlas is in place (at once if it already is), e.g. to draw again. */
export function onMasonryMaps(then: () => void) {
  if (ready) then();
  else waiting.add(then);
  startMasonryMaps();
}

function takeAtlas(r: { width: number; height: number; a: Uint8Array; b: Uint8Array }, via: "worker" | "main") {
  masonryStatus.via = via;
  masonryStatus.ms = Math.round(performance.now() - startedAt);
  const make = (data: Uint8Array) => {
    const t = new THREE.DataTexture(data, r.width, r.height, THREE.RGBAFormat, THREE.UnsignedByteType);
    t.colorSpace = THREE.NoColorSpace;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 8;
    t.needsUpdate = true;
    return t;
  };
  masonryMaps.a.value = make(r.a);
  masonryMaps.b.value = make(r.b);
  ready = true;
  for (const f of waiting) f();
  waiting.clear();
}

/** Starts drawing the atlas (once), in a worker where there is one. */
export function startMasonryMaps() {
  if (started || typeof window === "undefined") return;
  started = true;
  startedAt = performance.now();
  try {
    const worker = new Worker(new URL("./masonry.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e) => {
      takeAtlas(e.data, "worker");
      worker.terminate();
    };
    worker.onerror = () => {
      worker.terminate();
      takeAtlas(buildMasonryAtlas(), "main");
    };
    worker.postMessage(0);
  } catch {
    setTimeout(() => takeAtlas(buildMasonryAtlas(), "main"), 0);
  }
}

/** Where each material's tile is in the atlas (index → column, row), for the shaders. */
export const MASONRY_INDEX = Object.fromEntries(MASONRY.map((k, i) => [k, i])) as Record<(typeof MASONRY)[number], number>;
/** One tile is 2 m of wall; the atlas is COLS × ROWS tiles of TILE texels. */
export const MASONRY_ATLAS = { cols: COLS, rows: ROWS, tile: TILE, metersPerTile: 2 };
/** How strong the relief is, up close. */
export const MASONRY_RELIEF = 1;
/**
 * The share of the occlusion per vertex (vertexAO.ts, `aAO`) put in the
 * colour, so corners and eaves darken in sunlight too; the rest goes on the
 * sky's light, as the baked models do (scripts/models/blender-pbr.py).
 */
export const MASONRY_AO_ALBEDO = 0.55;

/**
 * A change to where a masonry material's vertices go (cityWalls.ts: walls
 * brought down to a stub): GLSL declarations, code run after
 * `begin_vertex` on `transformed`, its uniforms, and a key that names it
 * (it gets a shader program of its own).
 */
export type MasonryVertexHook = { key: string; head: string; body: string; uniforms: Record<string, THREE.IUniform> };

const I = MASONRY_INDEX;
/** The material of a face from its colour, in GLSL (the TSL twin is in webgpu/materials.ts). */
const CLASSIFY = /* glsl */ `
  float masonryKind(vec3 linear, float top, bool dressed) {
    // Judged on the colour as written in the code (sRGB), not as lit.
    vec3 c = pow(max(linear, vec3(0.0)), vec3(1.0 / 2.2));
    float hi = max(c.r, max(c.g, c.b));
    float lo = min(c.r, min(c.g, c.b));
    float lum = dot(c, vec3(0.299, 0.587, 0.114));
    float sat = (hi - lo) / max(1e-3, hi);
    // Hue from red (0) to yellow (1), for colours with red on top.
    float hue = c.r >= hi ? (c.g - c.b) / max(1e-3, c.r - c.b) : 2.0;
    bool brown = sat > 0.38 && hue > 0.3 && hue < 0.7;
    if (brown && lum < 0.42) return ${I.wood}.0;
    bool plaster = dressed ? lum > 0.86 : lum > 0.68 && sat < 0.36;
    if (top > 0.5 && !plaster) return ${I.earth}.0;
    if (plaster) return ${I.plaster}.0;
    if (sat > 0.36) return hue < 0.45 ? ${I.firedbrick}.0 : ${I.mudbrick}.0;
    if (lum < 0.42 && sat < 0.2) return ${I.basalt}.0;
    return dressed ? ${I.ashlar}.0 : ${I.fieldstone}.0;
  }`;

/**
 * A material for code-built things with vertex colours. `unitsPerMeter`:
 * how many of the geometry's own units make a metre (1 for models built in
 * metres, 1/METER for geometry already placed in the world). `dressed`:
 * stone is dressed ashlar (the great buildings), not fieldstone.
 */
export function createMasonryMaterial(unitsPerMeter = 1, options: THREE.MeshStandardMaterialParameters = {}, hook?: MasonryVertexHook, dressed = false) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0, flatShading: true, envMapIntensity: 0.45, ...options });
  const perMeter = { value: unitsPerMeter };
  // The WebGPU path (webgpu/materials.ts) draws it with its own node material.
  material.userData.masonry = unitsPerMeter;
  material.userData.masonryDressed = dressed;
  // Occlusion per vertex (vertexAO.ts); geometry without it reads 0, open.
  (material as unknown as { defaultAttributeValues: Record<string, number[]> }).defaultAttributeValues = { aAO: [0] };
  startMasonryMaps();
  material.onBeforeCompile = (shader) => {
    shader.uniforms.masonryA = masonryMaps.a;
    shader.uniforms.masonryB = masonryMaps.b;
    shader.uniforms.masonryPerMeter = perMeter;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float masonryPerMeter;\nattribute float aAO;\nvarying float vMasonryAO;\nvarying vec3 vMasonryP;\nvarying vec3 vMasonryN;\nvarying vec3 vMasonryT;\nvarying vec3 vMasonryB;")
      .replace(
        "#include <begin_vertex>",
        /* glsl */ `#include <begin_vertex>
        vMasonryP = position / masonryPerMeter;
        vMasonryAO = aAO;
        vMasonryN = normal;
        {
          // The directions u and v of this face's picture (the same choice
          // of axis as in the fragment shader), carried to view space here,
          // where the instance and model matrices are known exactly.
          vec3 an = abs(normal);
          vec3 mT = vec3(1.0, 0.0, 0.0);
          vec3 mB = vec3(0.0, 1.0, 0.0);
          if (an.x > an.z) {
            if (an.y > an.x) mB = vec3(0.0, 0.0, 1.0);
            else mT = vec3(0.0, 0.0, 1.0);
          } else if (an.y > an.z) mB = vec3(0.0, 0.0, 1.0);
          #ifdef USE_INSTANCING
            mT = mat3(instanceMatrix) * mT;
            mB = mat3(instanceMatrix) * mB;
          #endif
          vMasonryT = (modelViewMatrix * vec4(mT, 0.0)).xyz;
          vMasonryB = (modelViewMatrix * vec4(mB, 0.0)).xyz;
        }`
      );
    if (hook) {
      Object.assign(shader.uniforms, hook.uniforms);
      shader.vertexShader = shader.vertexShader.replace("#include <common>", `#include <common>\n${hook.head}`).replace("vMasonryN = normal;", `vMasonryN = normal;\n${hook.body}`);
    }
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>\nuniform sampler2D masonryA;\nuniform sampler2D masonryB;\nvarying float vMasonryAO;\nvarying vec3 vMasonryP;\nvarying vec3 vMasonryN;\nvarying vec3 vMasonryT;\nvarying vec3 vMasonryB;\n${CLASSIFY}`
      )
      .replace(
        "#include <color_fragment>",
        /* glsl */ `#include <color_fragment>
        // Doors and windows (nearly black) keep their colour, flat.
        float masonryOpening = 1.0 - smoothstep(0.035, 0.05, dot(vColor.rgb, vec3(0.299, 0.587, 0.114)));
        vec3 masonryN = normalize(vMasonryN);
        float masonryTop = smoothstep(0.6, 0.9, masonryN.y);
        float masonryK = masonryKind(vColor.rgb, masonryTop, ${dressed ? "true" : "false"});
        // Laid on each face from its own position: 2 m of wall per tile.
        vec3 masonryP = vMasonryP * 0.5;
        vec3 masonryAn = abs(masonryN);
        vec2 masonryUV = masonryAn.x > masonryAn.z ? (masonryAn.y > masonryAn.x ? masonryP.xz : masonryP.zy) : (masonryAn.y > masonryAn.z ? masonryP.xz : masonryP.xy);
        // The tile in the atlas, with a margin so mipmaps don't bleed.
        vec2 masonryCell = vec2(mod(masonryK, ${COLS}.0), floor(masonryK / ${COLS}.0));
        vec2 masonryScale = vec2(${(1 / COLS).toFixed(6)}, ${(1 / ROWS).toFixed(6)});
        vec2 masonryF = (fract(masonryUV) * 0.98 + 0.01 + masonryCell) * masonryScale;
        vec2 masonryDx = dFdx(masonryUV);
        vec2 masonryDy = dFdy(masonryUV);
        vec2 masonryGx = masonryDx * 0.98 * masonryScale;
        vec2 masonryGy = masonryDy * 0.98 * masonryScale;
        vec4 masonryTexA = textureGrad(masonryA, masonryF, masonryGx, masonryGy);
        {
          // Large-scale variation over the building (the earth tile, wide), and grime near the ground.
          vec2 wideUV = vMasonryP.xz * 0.037;
          vec2 wideCell = vec2(${I.earth % COLS}.0, ${Math.floor(I.earth / COLS)}.0);
          float wide = textureGrad(masonryA, (fract(wideUV) * 0.98 + 0.01 + wideCell) * masonryScale, dFdx(wideUV) * masonryScale, dFdy(wideUV) * masonryScale).r * 2.0;
          float grime = mix(0.72, 1.0, smoothstep(0.0, 1.4, vMasonryP.y));
          float k = masonryTexA.r * 2.0 * mix(1.0, wide, 0.35) * mix(grime, 1.0, masonryTop);
          diffuseColor.rgb *= mix(k, 1.0, masonryOpening);
          // Corners, eaves, recesses (vertexAO.ts): part in the colour, so
          // it shows in the sun too; the rest on the sky's light below.
          diffuseColor.rgb *= 1.0 - ${MASONRY_AO_ALBEDO.toFixed(2)} * vMasonryAO * (1.0 - masonryOpening);
        }`
      )
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(masonryTexA.g, roughnessFactor, masonryOpening);")
      .replace(
        "#include <normal_fragment_maps>",
        /* glsl */ `#include <normal_fragment_maps>
        {
          // Texels per pixel: the relief is gone by the time 8 texels share one.
          float texels = max(length(masonryDx), length(masonryDy)) * ${TILE}.0;
          float strength = ${MASONRY_RELIEF.toFixed(2)} * (1.0 - smoothstep(1.5, 8.0, texels)) * (1.0 - masonryOpening);
          if (strength > 0.0) {
            vec2 nxy = textureGrad(masonryB, masonryF, masonryGx, masonryGy).rg * 2.0 - 1.0;
            vec3 T = normalize(vMasonryT - normal * dot(normal, vMasonryT));
            vec3 B = vMasonryB - normal * dot(normal, vMasonryB);
            B = normalize(B - T * dot(T, B));
            normal = normalize(normal + (T * nxy.x + B * nxy.y) * strength / max(0.2, sqrt(max(0.0, 1.0 - dot(nxy, nxy)))));
          }
        }`
      )
      .replace(
        "#include <aomap_fragment>",
        /* glsl */ `#include <aomap_fragment>
        {
          // The hollows (mortar joints, pits) see less of the sky.
          float masonryAO = mix(masonryTexA.b, 1.0, masonryOpening);
          masonryAO *= (1.0 - vMasonryAO) / max(1.0 - ${MASONRY_AO_ALBEDO.toFixed(2)} * vMasonryAO, 1e-3);
          reflectedLight.indirectDiffuse *= masonryAO;
          reflectedLight.indirectSpecular *= masonryAO;
        }`
      );
  };
  material.customProgramCacheKey = () => `masonry-${unitsPerMeter === 1 ? "m" : "w"}${dressed ? "-d" : ""}${hook ? `-${hook.key}` : ""}`;
  return material;
}
