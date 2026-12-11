// Impostors: a model seen from afar drawn as one flat card. Each model is
// baked once, in the browser, into a small atlas of views (8 directions
// around it × 3 heights of the eye), lit like the scene. A card turns to face
// the camera and shows the view nearest to where the camera stands, so a
// house, a tree or a sheep still looks like itself from any side, for two
// triangles. Up close the real model takes over (models.ts).
import * as THREE from "three";
import { storyUniforms } from "./life";
import { BUDGET } from "./memory";

export const COLS = 8;
export const ROWS = 3;
// The eye's height for each row of the atlas (degrees above the horizon).
export const ELEVATIONS = [12, 40, 72];

/**
 * Pixels a view of a model's card: people, animals and small things are
 * under 64 px on screen wherever they are cards (from ~500 m for a person),
 * so they get half the tile of houses, trees and great buildings, a quarter
 * of the memory. The phones' budget halves both.
 */
export const cardTile = (meters: number[], tier = BUDGET.tier) => {
  const tile = tier === "low" ? 64 : 128;
  return Math.max(...meters) <= 4 ? tile / 2 : tile;
};

export type Impostor = {
  texture: THREE.Texture;
  /** On WebGPU, cards share array textures (webgpu/models.ts): its layer in `texture`. */
  layer?: number;
  /** Size of a tile's square, and the height of its middle, in the model's metres. */
  size: number;
  middle: number;
  /** The target it was baked into, when it has one of its own (to read it back: scripts/bake-cards.mjs). */
  target?: THREE.RenderTarget | THREE.WebGLRenderTarget;
  dispose: () => void;
};

// The one depth texture the WebGPU bakes of a renderer draw with (all
// atlases are the same size). three makes the first target that takes it its
// owner and frees it with that target; the atlases are only freed together,
// when the map goes away, so that is when it goes too. One per renderer, so
// a map opened again doesn't draw into the last one's.
// One per tile size, as the atlases now come in two sizes.
const sharedDepth = new WeakMap<object, Map<number, THREE.DepthTexture>>();
export const bakeDepth = (renderer: THREE.WebGLRenderer, tile: number) => {
  let sizes = sharedDepth.get(renderer);
  if (!sizes) sharedDepth.set(renderer, (sizes = new Map()));
  let depth = sizes.get(tile);
  if (!depth) {
    // The type three would pick itself: 32-bit float with a reversed depth buffer.
    const reversed = (renderer as unknown as { reversedDepthBuffer?: boolean }).reversedDepthBuffer === true;
    depth = new THREE.DepthTexture(COLS * tile, ROWS * tile, reversed ? THREE.FloatType : THREE.UnsignedIntType);
    sizes.set(tile, depth);
  }
  return depth;
};

/**
 * The light a card is baked in: the live scene's by day (its sky's
 * reflection, the sky light and the sun's colour and strength), so a card
 * is as bright as its model at the switch. Without the sky's reflection the
 * cards came out ~25 % darker than the models they stand for (measured at
 * Jerusalén from 3 km, the olive groves and the houses, 2026-12-11). At
 * dusk, night or under a story's sky the hour's tint (storyUniforms.tint)
 * darkens the cards when they are drawn, so they are never baked in that
 * light: then the fixed daylight below, without the reflection.
 */
export type BakeLight = { environment: THREE.Texture | null; hemi: THREE.HemisphereLight; sun: THREE.DirectionalLight };
export function bakeLight(scene: THREE.Scene): BakeLight | undefined {
  const tint = storyUniforms.tint.value;
  if (Math.min(tint.r, tint.g, tint.b) < 0.97 || !scene.environment) return undefined;
  let hemi: THREE.HemisphereLight | undefined;
  let sun: THREE.DirectionalLight | undefined;
  for (const o of scene.children) {
    if (!hemi && (o as THREE.HemisphereLight).isHemisphereLight) hemi = o as THREE.HemisphereLight;
    // The first is sky.ts's sun (then the moon).
    if (!sun && (o as THREE.DirectionalLight).isDirectionalLight) sun = o as THREE.DirectionalLight;
  }
  if (!hemi || !sun || sun.intensity < 1) return undefined;
  return { environment: scene.environment as THREE.Texture, hemi, sun };
}

/**
 * How a card is drawn against how it was baked, per kind (linear RGB). A
 * house is baked alone in open daylight; on the map it stands in a crowded
 * town, shading its neighbours and shaded by them (the sun's shadows, the
 * screen's ambient occlusion), and its earth roof and courtyard are seen in
 * that shade. Measured at Jerusalén at the switch distance (houses alone:
 * the pixels that differ from a picture without them), the house cards were
 * ~26 % (1 km) to ~38 % (700 m) brighter than the live houses on screen
 * (sRGB), so the city read pale grey from 3 km against the warm live houses
 * near by. Their cards are drawn this much darker (linear; tried warmer as
 * well, [0.66, 0.63, 0.58], it came out too red at 1 km): at 1 km within ~2 %
 * of the live houses' light and hue.
 */
export const HOUSE_CARD_SHADE: [number, number, number] = [0.56, 0.56, 0.55];
export const cardShade = (model: string): [number, number, number] => (/^(house-(?!shell)|rahab-house)/.test(model) ? HOUSE_CARD_SHADE : [1, 1, 1]);

/** Bakes the atlas of a model's views (its lightest level is enough). */
export function bakeImpostor(renderer: THREE.WebGLRenderer, object: THREE.Object3D, tile: number, light?: BakeLight): Impostor {
  const steps = bakeImpostorSteps(renderer, object, { tile, light });
  for (;;) {
    const r = steps.next();
    if (r.done) return r.value;
  }
}

/**
 * As bakeImpostor, a row of views a step (frameWork.ts): the 24 renders of
 * one atlas took 11–20 ms, several atlases a frame. The renderer's target,
 * viewport and clear colour are set and put back within each step, so the
 * map's own frames between steps draw as usual.
 */
export function* bakeImpostorSteps(
  renderer: THREE.WebGLRenderer,
  object: THREE.Object3D,
  opts: { tile: number; into?: { target: THREE.RenderTarget; layer: number }; light?: BakeLight }
): Generator<unknown, Impostor, undefined> {
  // The WebGPU renderer (webgpu/models.ts) draws into a plain RenderTarget,
  // or a layer of one shared by many cards (`into`).
  const gpu = (renderer as unknown as { isWebGPURenderer?: boolean }).isWebGPURenderer === true;
  const TILE = opts.tile;
  object.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(object, true);
  const dims = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const size = Math.max(dims.x, dims.y, dims.z) * 1.05;
  const options = { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter } as const;
  // On WebGPU every atlas would keep a depth texture of its own for good
  // (1.6 MB each, ~120 MB over the 77 atlases of Jerusalén), needed only
  // while it is baked: they all share one (bakeDepth).
  const layer = opts.into?.layer ?? 0;
  const target = opts.into?.target ?? (gpu ? new THREE.RenderTarget(COLS * TILE, ROWS * TILE, { ...options, depthTexture: bakeDepth(renderer, TILE) }) : new THREE.WebGLRenderTarget(COLS * TILE, ROWS * TILE, options));
  // A shared array's mipmaps are made once, at the end, not after each of
  // the 24 renders for all of its layers.
  if (opts.into) target.texture.mipmapsAutoUpdate = false;
  const scene = new THREE.Scene();
  // The same light as the models on the map by day (bakeLight), else the
  // actors' daylight (story.ts). The sun keeps its place over the model:
  // each view is a side of it, not a place on the map.
  const live = opts.light;
  const sun = new THREE.DirectionalLight(live ? live.sun.color : "#fff1d6", live ? live.sun.intensity : 1.6);
  sun.position.set(-1, 2, -0.6);
  const hemi = live ? new THREE.HemisphereLight(live.hemi.color, live.hemi.groundColor, live.hemi.intensity) : new THREE.HemisphereLight("#fff6e6", "#6b5a44", 1.6);
  scene.add(hemi, sun);
  if (live) scene.environment = live.environment;
  const holder = new THREE.Group();
  holder.add(object);
  scene.add(holder);
  // A narrow, far camera: nearly orthographic. (A true orthographic one
  // would break the map's logarithmic depth buffer.)
  const fov = 6;
  const distance = size / 2 / Math.tan(((fov / 2) * Math.PI) / 180);
  const camera = new THREE.PerspectiveCamera(fov, 1, distance - size, distance + size);

  const previousClear = new THREE.Color();
  const previousViewport = new THREE.Vector4();
  const previousScissorBox = new THREE.Vector4();
  for (let row = 0; row < ROWS; row++) {
    if (row > 0) yield;
    const previousTarget = renderer.getRenderTarget();
    renderer.getClearColor(previousClear);
    const previousAlpha = renderer.getClearAlpha();
    const previousScissor = renderer.getScissorTest();
    renderer.getViewport(previousViewport);
    renderer.getScissor(previousScissorBox);
    renderer.setRenderTarget(target as THREE.WebGLRenderTarget, layer);
    renderer.setClearColor(0x000000, 0);
    // WebGPU takes a target's viewport and scissor from the target itself,
    // not from the renderer's (which only WebGL follows): set on both. Until
    // 2026-12-11 every WebGPU card was its last view stretched over the
    // whole atlas.
    if (gpu) target.scissorTest = false;
    if (row === 0) renderer.clear();
    if (gpu) target.scissorTest = true;
    // A WebGPU render pass clears its whole target when it starts (the
    // scissor limits only the drawing): each view would wipe the others.
    const previousAutoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setScissorTest(true);
    for (let col = 0; col < COLS; col++) {
      // Column 0 looks at the model's front (+Z); columns go round it.
      const a = (col / COLS) * Math.PI * 2;
      const e = (ELEVATIONS[row] * Math.PI) / 180;
      const dir = new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e));
      camera.position.copy(center).addScaledVector(dir, distance);
      camera.up.set(0, 1, 0);
      camera.lookAt(center);
      camera.updateMatrixWorld();
      // Sun fixed to the world, as on the map.
      renderer.setViewport(col * TILE, row * TILE, TILE, TILE);
      renderer.setScissor(col * TILE, row * TILE, TILE, TILE);
      if (gpu) {
        // Its y counts from the top (WebGL's from the bottom); sampled with
        // v flipped, row 0 then sits at the bottom as on WebGL.
        const y = (ROWS - 1 - row) * TILE;
        target.viewport.set(col * TILE, y, TILE, TILE);
        target.scissor.set(col * TILE, y, TILE, TILE);
      }
      renderer.render(scene, camera);
    }
    renderer.autoClear = previousAutoClear;
    renderer.setScissorTest(previousScissor);
    renderer.setViewport(previousViewport);
    renderer.setScissor(previousScissorBox);
    renderer.setRenderTarget(previousTarget);
    renderer.setClearColor(previousClear, previousAlpha);
  }
  holder.remove(object);
  if (opts.into) {
    const backend = (renderer as unknown as { backend?: { generateMipmaps?: (t: THREE.Texture) => void } }).backend;
    backend?.generateMipmaps?.(target.texture);
    return { texture: target.texture, layer, size, middle: center.y, dispose: () => {} };
  }
  return { texture: target.texture, size, middle: center.y, target, dispose: () => target.dispose() };
}

/**
 * The cards of one model: an instanced quad whose vertex shader faces the
 * camera and picks the atlas tile. The instance matrix carries position,
 * facing and scale, as for the real model.
 */
export function impostorMesh(imp: Impostor, capacity: number, shade: [number, number, number] = [1, 1, 1]) {
  const material = new THREE.MeshBasicMaterial({ map: imp.texture, alphaTest: 0.45, transparent: false, side: THREE.DoubleSide });
  // Baked in daylight: the light of the hour tints them (dusk, night).
  material.color = storyUniforms.tint.value;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.impSize = { value: imp.size };
    shader.uniforms.impMiddle = { value: imp.middle };
    // Drawn as dark as its live model stands in a town (cardShade).
    shader.uniforms.cardShade = { value: new THREE.Vector3(...shade) };
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec3 cardShade;")
      .replace("#include <map_fragment>", "#include <map_fragment>\ndiffuseColor.rgb *= cardShade;");
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float impSize;\nuniform float impMiddle;")
      .replace(
        "#include <project_vertex>",
        `
        // Where the copy stands, how it is turned and how large it is.
        vec3 base = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        float scale = length(instanceMatrix[0].xyz);
        float yaw = atan(-instanceMatrix[0].z, instanceMatrix[0].x);
        vec3 middle = base + vec3(0.0, impMiddle * length(instanceMatrix[1].xyz), 0.0);
        vec3 toCam = cameraPosition - middle;
        vec3 dir = normalize(toCam);
        // The view nearest to where the camera stands, around and above.
        float around = atan(dir.x, dir.z) - yaw;
        float col = mod(floor(around / (6.2831853 / ${COLS}.0) + 0.5), ${COLS}.0);
        float elev = degrees(asin(clamp(dir.y, -1.0, 1.0)));
        float row = elev < ${(ELEVATIONS[0] + ELEVATIONS[1]) / 2}.0 ? 0.0 : elev < ${(ELEVATIONS[1] + ELEVATIONS[2]) / 2}.0 ? 1.0 : 2.0;
        vMapUv = (vec2(col, row) + uv) / vec2(${COLS}.0, ${ROWS}.0);
        // The card faces the camera.
        vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), dir));
        vec3 up = cross(dir, right);
        vec3 world = middle + (right * position.x + up * position.y) * impSize * scale;
        vec4 mvPosition = viewMatrix * vec4(world, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        `
      );
  };
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), material, capacity);
  mesh.frustumCulled = false;
  mesh.count = 0;
  return mesh;
}
