// Model files, animation textures and level assembly belong to a single
// renderer. Aliases share a file but create their own clothing and draws.

import * as THREE from "three/webgpu";
import { modelLoader } from "../gltf";
import { MODELS } from "../models";
import { runAll, type FrameWork } from "../frameWork";
import { dressable } from "./dress";
import { kitPart } from "./kit";
import { sewSteps } from "./garments";
import { baseOf } from "../aliases";
import { PROCEDURAL } from "../buildings";
import { animTexture, type AnimData, type AnimTextures } from "../animation";
import { boneLegs } from "../legs";
import { OFF_MIDDLE, boneStaff } from "../staff";
import { type Part, type Level, L } from "./modelLayout";

/**
 * A picture's coordinates in full numbers: the lighter levels of some people
 * have them in 16 bits and of others in 32, and a pipeline takes one or the
 * other. The same values once read.
 */
const wideUv = (g: THREE.BufferGeometry) => {
  const at = g.getAttribute("uv");
  if (!at?.normalized) return;
  const wide = new Float32Array(at.count * 2);
  for (let i = 0; i < at.count; i++) {
    wide[i * 2] = at.getX(i);
    wide[i * 2 + 1] = at.getY(i);
  }
  g.setAttribute("uv", new THREE.BufferAttribute(wide, 2));
};

type AssetOptions = {
  renderer: THREE.WebGPURenderer;
  work?: FrameWork;
  addLegs: (model: string, data: AnimData, texture: THREE.DataTexture) => void;
  addDraws: (model: string, level: number, lvl: Level) => void;
};

export function createModelAssets({ renderer, work, addLegs, addDraws }: AssetOptions) {
  let disposed = false;
  const levels = new Map<string, (Level | "loading" | "failed")[]>();
  const load = (model: string, level: number) => {
    if (!MODELS[model]) return;
    const list = levels.get(model) ?? [];
    levels.set(model, list);
    if (list[level]) return;
    list[level] = "loading";
    const made = PROCEDURAL[model];
    if (made) {
      const parts = made.build(level);
      MODELS[model].tris[level] = parts.reduce((t, p) => t + p.geometry.getAttribute("position").count / 3, 0);
      const lvl: Level = { parts, draws: [] };
      list[level] = lvl;
      addDraws(model, level, lvl);
      return;
    }
    const { anim } = MODELS[model];
    void loadedParts(baseOf(model), level).then(
      ({ parts: body, texture }) => {
        if (disposed) return;
        if (texture && anim) addLegs(model, anim, texture);
        const parts = [...body];
        const put = (kit: Part | null) => {
          if (disposed) return;
          if (kit) parts.push(kit);
          const lvl: Level = { parts, draws: [], anim: texture ? anim : undefined, texture: texture ?? undefined };
          list[level] = lvl;
          addDraws(model, level, lvl);
        };
        // What a generic person may carry, on the near levels (webgpu/kit.ts), or an alias wears on all of them.
        if (!texture || !dressable(model)) return put(null);
        const height = MODELS[model].meters[1];
        if (baseOf(model) === model) return put(level < L - 1 ? kitPart(height, body, false, OFF_MIDDLE[model]) : null);
        // Before the towns' own work: somebody is waiting to be seen.
        const sew = function* () {
          put(yield* sewSteps(model, height, body, level));
        };
        if (work) work.add(`sew ${model}`, sew(), { priority: -2, drawless: true });
        else runAll(sew());
      },
      () => (list[level] = "failed")
    );
  };
  /**
   * A level's file, read once: an alias (aliases.ts) draws its base's own
   * geometry, pictures and bones, so a Philistine costs no memory beside the
   * Greek man he is made from.
   */
  const animations: AnimTextures = new Map();
  const files = new Map<string, Promise<{ parts: Part[]; texture: THREE.DataTexture | null }>>();
  const loadedParts = (model: string, level: number) => {
    const key = `${model}#${level}`;
    let p = files.get(key);
    if (!p) {
      const { anim, files: levelFiles } = MODELS[model];
      // A Mixamo person's texture is made from its level's skeleton (animation.ts).
      const mixamo = anim?.family === "mixamo";
      const clips = anim && !mixamo ? animTexture(animations, anim, undefined, model) : Promise.resolve(null);
      p = modelLoader(renderer)
        .loadAsync(levelFiles[level])
        .then(async (gltf) => {
          const texture = mixamo ? await animTexture(animations, anim!, gltf.scene.userData.mixamoRig, model) : await clips;
          // Immutable for this renderer. addLegs saves the CPU joints before
          // the first draw. Other levels and aliases share the GPU texture.
          if (texture && texture.image.data?.length) {
            texture.onUpdate = () => {
              texture.image.data = new Uint16Array(0);
              texture.onUpdate = null;
            };
          }
          const parts: Part[] = [];
          gltf.scene.updateMatrixWorld(true);
          gltf.scene.traverse((o) => {
            const mesh = o as THREE.Mesh;
            if (!mesh.isMesh) return;
            const material = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.MeshStandardMaterial;
            material.envMapIntensity = 0.6;
            // Its fronds' grey tips, green (webgpu/sway.ts).
            if (model === "date-palm") material.userData.fronds = true;
            if ("metalness" in material) material.metalness = Math.min(material.metalness, 0.3);
            boneStaff(model, mesh.geometry, mesh.matrixWorld);
            boneLegs(model, mesh.geometry, mesh.matrixWorld, gltf.scene.userData.mixamoRig);
            if (anim && level > 0) wideUv(mesh.geometry);
            parts.push({ geometry: mesh.geometry, material, local: mesh.matrixWorld.clone() });
          });
          return { parts, texture };
        });
      files.set(key, p);
    }
    return p;
  };

  return {
    levels, load,
    partsOf: (model: string, level: number) => loadedParts(model, level).then(({ parts }) => parts),
    prefetch(model: string, level: number) {
      if (MODELS[model] && !PROCEDURAL[model]) loadedParts(baseOf(model), level).catch(() => {});
    },
    dispose() {
      disposed = true;
      for (const list of levels.values())
        for (const lvl of list)
          if (typeof lvl === "object") for (const p of lvl.parts) p.geometry.dispose();
    },
  };
}
