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
// What is no wall at all (a jar, cloth, fruit, a net, sheaves) can't be told
// by its colour: a jar's red clay is a fired brick's. Such pieces are marked as
// they are built (buildings.ts Builder.plain) and drawn without courses or joints.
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
  // Filtered as the atlas is. three writes a shader for the kind of texture
  // it sees: one with no filter gets no sampler. The atlas arrives at any
  // moment, and a shader being built over several frames just then would
  // have one binding more than its layout: its pipeline fails for good (as
  // the light probes' did, webgpu/gi.ts).
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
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
  return () => waiting.delete(then);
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
 * A material for code-built things with vertex colours, as the models carry
 * it (buildings.ts): a stock material marked as masonry, which
 * webgpu/models.ts draws with masonryNodeMaterial (webgpu/materials.ts).
 * `unitsPerMeter`: how many of the geometry's own units make a metre (1 for
 * models built in metres, 1/METER for geometry already placed in the
 * world). `dressed`: stone is dressed ashlar (the great buildings), not
 * fieldstone.
 */
export function createMasonryMaterial(unitsPerMeter = 1, options: THREE.MeshStandardMaterialParameters = {}, dressed = false) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0, flatShading: true, envMapIntensity: 0.45, ...options });
  material.userData.masonry = unitsPerMeter;
  material.userData.masonryDressed = dressed;
  // Occlusion per vertex (vertexAO.ts); geometry without it reads 0, open.
  (material as unknown as { defaultAttributeValues: Record<string, number[]> }).defaultAttributeValues = { aAO: [0] };
  startMasonryMaps();
  return material;
}
