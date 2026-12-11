// The 3D models (src/data/models.json): people, soldiers, animals, houses,
// walls, gates, temples, boats... made from descriptions of the JW
// illustrations (see plans/estudio.md), each in three levels of detail.
//
// Many copies of a model are drawn as one instanced mesh per level. Every
// frame, the copies nearest the camera get the full model, those a little
// further the lighter one, the far ones the lightest, and beyond that none
// (the map's simple shapes stand in for them). Caps keep the triangle count
// within what an M5 MacBook or M4 iPad draws smoothly.
import * as THREE from "three";
import { modelLoader, pictureLoader } from "./gltf";
import CARDS from "@/data/cards.json";
import modelData from "@/data/models.json";
import { KIND, createBlockLayer, type Instance } from "./cities";
import { bakeImpostor, bakeLight, cardShade, cardTile, impostorMesh, type Impostor } from "./impostors";
import { PROCEDURAL } from "./buildings";
import { onMasonryMaps } from "./masonry";
import { animTexture, animTime, animateMaterial, clipState, gaitOf, type AnimData } from "./animation";

// Beyond the last level, houses are drawn as plain blocks with the facade
// shader: a whole city of them costs almost nothing.
export const STAND_IN: Record<string, { color: string; kind: number }> = {
  "house-israelite": { color: "#cdb48c", kind: KIND.house },
  "house-egypt": { color: "#d6c49b", kind: KIND.brick },
  "house-greco-roman": { color: "#ece6d8", kind: KIND.house },
  ...Object.fromEntries(
    Object.keys(PROCEDURAL)
      .filter((id) => id.startsWith("house-"))
      .map((id) => [
        id,
        id.startsWith("house-cla")
          ? { color: "#ece6d8", kind: KIND.house }
          : id.startsWith("house-egy")
            ? { color: "#e0d4b8", kind: KIND.brick }
            : id.startsWith("house-mes")
              ? { color: "#b58d5f", kind: KIND.brick }
              : id.startsWith("house-bas")
                ? { color: "#5a5550", kind: KIND.house }
                : id.startsWith("house-jud")
                  ? { color: "#e2d9c4", kind: KIND.house }
                  : { color: "#cdb48c", kind: KIND.house },
      ])
  ),
};
export const STAND_IN_RANGE = 1;
// Beyond the models' range, copies are cards (impostors.ts) up to this distance.
export const IMPOSTOR_RANGE = 4;

export type ModelId = keyof typeof modelData;
// The imported models, and those made in code (buildings.ts).
type ModelInfo = { kind: string; meters: number[]; tris: number[]; files: string[]; ktx2?: string[]; anim?: AnimData };
// Each model comes in two sets of files (scripts/import-models.mjs): its
// pictures as WebP, as they were made (the Mac and the iPads: no second lossy
// step, and the smaller download), or as KTX2 (Basis ETC1S, kept compressed
// on the GPU: a quarter of the memory, for the phones, whose tab reloaded
// when it ran short). `files` is this device's set.
const filesFor = (m: ModelInfo) => (BUDGET.tier === "low" && m.ktx2 ? m.ktx2 : m.files);
export const MODELS: Record<string, ModelInfo> = {
  ...Object.fromEntries(Object.entries(modelData as Record<string, ModelInfo>).map(([id, m]) => [id, { ...m, files: filesFor(m) }])),
  ...Object.fromEntries(Object.entries(PROCEDURAL).map(([id, p]) => [id, { kind: p.kind, meters: p.meters, tris: [0, 0, 0], files: [] }])),
};

/** One placed copy: world position (feet on the ground), facing, size. */
export type ModelInstance = {
  model: string;
  position: THREE.Vector3;
  yaw: number;
  scale: number;
  /** Stretch along the model's own axes (a wall piece fitted to its stretch of wall). */
  stretch?: [number, number, number];
  visible?: boolean;
  /** It moves (people, animals, boats): its place is written again every frame. */
  dynamic?: boolean;
  /**
   * Its place is written on the GPU by a pass of webgpu/models.ts `driven`
   * (crowds stepped there, #13), not sent from here each frame. Also `dynamic`.
   */
  driven?: boolean;
  /** Leaning with the ground under it (a cart on a slope): forward and sideways, in radians. */
  tilt?: [number, number];
  /**
   * A clip of its model played once from `start` seconds on the story's clock
   * (animation.ts clipClock) and held at its last frame: a soldier's
   * `fall-back` or `fall-front`. Before then it walks or stands as usual. Set
   * it before the copies go to the layer, or call `touch()` after changing it
   * on a copy that doesn't move.
   */
  clip?: { name: string; start: number };
};

import { METER } from "./units";
import { BUDGET } from "./memory";
export { METER };

// The distance (world units) up to which each level is used, and how many
// copies of one model may use it at once (the nearest first).
// Sized for an M5 MacBook and M4 iPads (Apple-silicon GPUs), not a TV.
export const LEVELS = [
  { until: 0.012, cap: 120 }, // under ~120 m: full detail (all models together)
  { until: 0.05, cap: 1500 }, // under ~500 m
  { until: 0.2, cap: 12000 }, // under ~2 km
];
// Detail follows how large a thing looks: the distances above are for a
// thing about 8 m across; a person gets full detail only much nearer, a
// temple from much further.
export const sizeFactor = (model: string) => Math.min(4, Math.max(0.25, Math.max(...MODELS[model].meters) / 8));

// Detail by how large a copy is on screen, in the pixels drawn: the
// distances above hold for the picture the levels were tuned on (745 px
// tall at 1×, a 45° view: ~900 px a radian). A larger picture (an iPad or
// the Mac at 2×) keeps detail further, up to 1.5× the distances; a smaller
// or lower-resolution one (dynamic resolution on a busy GPU) drops it sooner.
// The phones' budget never goes past the tuned distances.
const LOD_PIXELS = 745 / (2 * Math.tan((45 * Math.PI) / 360));
export function lodScale(renderer: { domElement: HTMLCanvasElement; getPixelRatio(): number }, fov: number) {
  const pixels = (renderer.domElement.clientHeight * renderer.getPixelRatio()) / (2 * Math.tan((fov * Math.PI) / 360));
  return Math.min(BUDGET.tier === "low" ? 1 : 1.5, Math.max(0.5, pixels / LOD_PIXELS));
}
/**
 * The triangles a frame may draw (the WebGPU models' copies): past it, the
 * levels are chosen as if the screen were smaller (webgpu/models.ts), so the
 * nearest keep their detail and the rest step down. Above what Jerusalén's
 * streets draw (~5.4 M) on the normal budget; the phones' a third of it.
 */
export const TRIANGLE_BUDGET = BUDGET.tier === "low" ? 2_000_000 : 7_000_000;

type Part = { geometry: THREE.BufferGeometry; material: THREE.Material; local: THREE.Matrix4 };
type Level = { parts: Part[]; meshes: THREE.InstancedMesh[]; anim?: AnimData };


export function createModels(scene: THREE.Scene, camera: THREE.Camera, renderer: THREE.WebGLRenderer, requestRender: () => void) {
  const group = new THREE.Group();
  scene.add(group);
  const standIns = createBlockLayer(group);
  const levels = new Map<string, (Level | "loading" | "failed")[]>();
  // Each model's cards, baked when its lightest level arrives.
  const impostors = new Map<string, { imp: Impostor; mesh: THREE.InstancedMesh }>();
  const offlinePending = new Set<string>();
  const offlineFailed = new Set<string>();
  const bake = (model: string, parts: Part[]) => {
    if (impostors.has(model) || offlinePending.has(model)) return;
    // Baked offline (scripts/bake-cards.mjs): its KTX2 picture, else baked here.
    const baked = (CARDS as Record<string, { file: string; tile: number; size: number; middle: number }>)[model];
    if (baked && !offlineFailed.has(model)) {
      offlinePending.add(model);
      pictureLoader(renderer)
        .loadAsync(baked.file)
        .then((texture) => {
          texture.minFilter = THREE.LinearMipmapLinearFilter;
          const imp: Impostor = { texture, size: baked.size, middle: baked.middle, dispose: () => texture.dispose() };
          const mesh = impostorMesh(imp, 256, cardShade(model));
          group.add(mesh);
          impostors.set(model, { imp, mesh });
          dirty = true;
          requestRender();
        })
        .catch(() => {
          offlineFailed.add(model);
          offlinePending.delete(model);
          bake(model, parts);
        });
      return;
    }
    const object = new THREE.Group();
    for (const p of parts) {
      const m = new THREE.Mesh(p.geometry, p.material);
      m.matrixAutoUpdate = false;
      m.matrix.copy(p.local);
      object.add(m);
    }
    const imp = bakeImpostor(renderer, object, cardTile(MODELS[model].meters), bakeLight(scene));
    const mesh = impostorMesh(imp, 256, cardShade(model));
    group.add(mesh);
    impostors.set(model, { imp, mesh });
  };
  let instances: ModelInstance[] = [];
  const dummy = new THREE.Object3D();
  const matrix = new THREE.Matrix4();
  const stretch = new THREE.Vector3();

  const load = (model: string, level: number) => {
    const list = levels.get(model) ?? [];
    levels.set(model, list);
    if (list[level]) return;
    list[level] = "loading";
    const made = PROCEDURAL[model];
    if (made) {
      // Made in code: ready at once (its cards are baked a moment later).
      const parts = made.build(level);
      MODELS[model].tris[level] = parts.reduce((t, p) => t + p.geometry.getAttribute("position").count / 3, 0);
      list[level] = { parts, meshes: [] };
      // The cards wait for masonry's pictures (drawn in a worker), or they
      // would keep the plain stand-in for good.
      if (level === LEVELS.length - 1 && made.kind !== "hero")
        onMasonryMaps(() =>
          setTimeout(() => {
            bake(model, parts);
            requestRender();
          }, 0)
        );
      return;
    }
    // A person that walks: its clips come with its first level.
    const anim = MODELS[model].anim;
    const clips = anim ? animTexture(anim) : Promise.resolve(null);
    modelLoader(renderer).load(
      MODELS[model].files[level],
      async (gltf) => {
        const texture = await clips;
        const parts: Part[] = [];
        gltf.scene.updateMatrixWorld(true);
        gltf.scene.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh) return;
          const material = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.MeshStandardMaterial;
          // The sky's reflection (sky.ts) lights them a little and shines on
          // metal; full metal would still look dark, so gold and copper keep
          // only a little of it.
          material.envMapIntensity = 0.6;
          if ("metalness" in material) material.metalness = Math.min(material.metalness, 0.3);
          const local = mesh.matrixWorld.clone();
          if (anim && texture && mesh.geometry.getAttribute("skinIndex")) animateMaterial(material, texture, anim, local, level === 0);
          parts.push({ geometry: mesh.geometry, material, local });
        });
        list[level] = { parts, meshes: [], anim: texture ? anim : undefined };
        if (level === LEVELS.length - 1 && MODELS[model].kind !== "hero") bake(model, parts);
        update();
        requestRender();
      },
      undefined,
      () => (list[level] = "failed")
    );
  };

  const meshesFor = (lvl: Level, count: number) => {
    if (!lvl.meshes.length || lvl.meshes[0].instanceMatrix.count < count) {
      for (const m of lvl.meshes) {
        group.remove(m);
        m.dispose();
      }
      const size = Math.max(8, Math.ceil(count * 1.5));
      lvl.meshes = lvl.parts.map((p) => {
        // Each copy's place in its clips (animation.ts).
        if (lvl.anim) {
          p.geometry.setAttribute("animState", new THREE.InstancedBufferAttribute(new Float32Array(size * 4), 4).setUsage(THREE.DynamicDrawUsage));
          p.geometry.setAttribute("animPlay", new THREE.InstancedBufferAttribute(new Float32Array(size * 4), 4).setUsage(THREE.DynamicDrawUsage));
        }
        const m = new THREE.InstancedMesh(p.geometry, p.material, size);
        m.frustumCulled = false;
        group.add(m);
        return m;
      });
    }
    return lvl.meshes;
  };

  const eye = new THREE.Vector3();
  const frustum = new THREE.Frustum();
  const projScreen = new THREE.Matrix4();
  const sphere = new THREE.Sphere();
  // What the last full pass drew: each mesh and the copies in it, so that in
  // between passes only the copies that move are written again.
  let drawn: { mesh: THREE.InstancedMesh; copies: ModelInstance[]; local: THREE.Matrix4 | null; anim?: AnimData }[] = [];
  let now = 0;
  /** Writes where a copy is in its clips: walking by the distance it went, idle by the clock. */
  const pose = (mesh: THREE.InstancedMesh, n: number, inst: ModelInstance, anim: AnimData) => {
    const g = gaitOf(inst, inst.position.x, inst.position.z, 1 / (METER * inst.scale), anim.clips.walk.stride || 1.4, now);
    (mesh.geometry.getAttribute("animState") as THREE.InstancedBufferAttribute).setXYZW(n, 1, g.phase, g.idle, g.walking);
    const c = clipState(anim, inst.clip);
    (mesh.geometry.getAttribute("animPlay") as THREE.InstancedBufferAttribute).setXYZW(n, c[0], c[1], c[2], c[3]);
  };
  const lastEye = new THREE.Vector3(Infinity, 0, 0);
  const lastLook = new THREE.Quaternion();
  let lastFull = 0;
  let dirty = true;
  const place = (inst: ModelInstance, local: THREE.Matrix4 | null) => {
    dummy.position.copy(inst.position);
    if (inst.tilt) dummy.rotation.set(inst.tilt[0], inst.yaw, inst.tilt[1], "YXZ");
    else dummy.rotation.set(0, inst.yaw, 0, "XYZ");
    dummy.scale.setScalar(inst.scale * METER);
    if (inst.stretch) dummy.scale.multiply(stretch.set(...inst.stretch));
    dummy.updateMatrix();
    return local ? matrix.multiplyMatrices(dummy.matrix, local) : dummy.matrix;
  };
  /** Only the moving copies, where the last full pass put them. */
  const refresh = () => {
    for (const { mesh, copies, local, anim } of drawn) {
      let any = false;
      for (let n = 0; n < copies.length; n++)
        if (copies[n].dynamic) {
          mesh.setMatrixAt(n, place(copies[n], local));
          if (anim) pose(mesh, n, copies[n], anim);
          any = true;
        }
      if (any) {
        mesh.instanceMatrix.needsUpdate = true;
        if (anim) mesh.geometry.getAttribute("animState").needsUpdate = mesh.geometry.getAttribute("animPlay").needsUpdate = true;
      }
    }
  };
  /**
   * Chooses each copy's level by its distance to the camera. The full pass
   * runs when the camera has moved or turned, the copies changed, or every
   * 0.3 s (so walkers change level as they come closer); in between, only
   * the moving copies are written again.
   */
  const update = () => {
    camera.getWorldPosition(eye);
    now = performance.now() / 1000;
    animTime.value = now;
    const turned = 1 - Math.abs(lastLook.dot(camera.quaternion)) > 1e-7;
    const moved = eye.distanceTo(lastEye) > Math.max(0.05 * METER, eye.y * 0.0005);
    if (!dirty && !turned && !moved && now - lastFull < 0.3) {
      refresh();
      return;
    }
    dirty = false;
    lastFull = now;
    lastEye.copy(eye);
    lastLook.copy(camera.quaternion);
    drawn = [];
    const pixels = renderer.domElement.clientHeight / (2 * Math.tan(((camera as THREE.PerspectiveCamera).fov * Math.PI) / 360));
    const lod = lodScale(renderer, (camera as THREE.PerspectiveCamera).fov);
    // Only what the camera can see: inside the view, and nearer than the far
    // plane (where the fog is complete).
    camera.updateMatrixWorld();
    projScreen.multiplyMatrices((camera as THREE.PerspectiveCamera).projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(projScreen);
    const byModel = new Map<string, { inst: ModelInstance; d: number }[]>();
    const far: Instance[] = [];
    const cards = new Map<string, ModelInstance[]>();
    for (const inst of instances) {
      if (inst.visible === false) continue;
      const m = MODELS[inst.model].meters;
      sphere.center.copy(inst.position);
      sphere.radius = Math.max(m[0], m[1], m[2]) * inst.scale * METER * (inst.stretch ? Math.max(...inst.stretch) : 1);
      if (!frustum.intersectsSphere(sphere)) continue;
      // Smaller than about a pixel on screen: not drawn at all (a far town's
      // houses and people, a hundred kilometres away).
      if ((sphere.radius / Math.max(1e-9, inst.position.distanceTo(eye))) * pixels < 0.7) continue;
      // By how large it is on screen: a copy scaled up (a story's people seen
      // from afar) is as detailed as a true-size one that much closer.
      let d = inst.position.distanceTo(eye) / (sizeFactor(inst.model) * inst.scale * lod);
      // A copy playing its own clip (a fallen soldier) keeps a real level
      // where others become cards: a card would show it standing.
      if (inst.clip && MODELS[inst.model].anim && d > LEVELS[LEVELS.length - 1].until && d < IMPOSTOR_RANGE) d = LEVELS[LEVELS.length - 1].until * 0.999;
      if (d > LEVELS[LEVELS.length - 1].until) {
        // A card, if the model's has been baked (and it isn't stretched to fit).
        const card = impostors.get(inst.model);
        // The ranges of cards and stand-ins by the plain distance (lodScale picks levels only).
        const d0 = d * lod;
        if (!card && !inst.stretch && d0 < IMPOSTOR_RANGE) load(inst.model, LEVELS.length - 1);
        if (card && !inst.stretch && d0 < IMPOSTOR_RANGE) {
          let list = cards.get(inst.model);
          if (!list) cards.set(inst.model, (list = []));
          list.push(inst);
          continue;
        }
        const s = STAND_IN[inst.model];
        if (s && d0 < STAND_IN_RANGE) {
          const m = MODELS[inst.model].meters;
          const k = inst.scale * METER;
          far.push({ part: "box", x: inst.position.x, y: inst.position.y, z: inst.position.z, w: m[0] * k * 0.92, h: m[1] * k * 0.85, d: m[2] * k * 0.92, yaw: inst.yaw, color: s.color, kind: s.kind });
        }
        continue;
      }
      let list = byModel.get(inst.model);
      if (!list) byModel.set(inst.model, (list = []));
      list.push({ inst, d });
    }
    const used = new Set<THREE.InstancedMesh>();
    // One budget for all models together, nearest first: with many kinds of
    // people and houses a cap per model would let thousands into full detail.
    const all: { inst: ModelInstance; d: number; model: string }[] = [];
    for (const [model, list] of byModel) for (const e of list) all.push({ ...e, model });
    all.sort((a, b) => a.d - b.d);
    const taken = LEVELS.map(() => 0);
    const levelOf = new Map<ModelInstance, number>();
    for (const { inst, d } of all) {
      let l = LEVELS.findIndex((L, i) => d < L.until && taken[i] < L.cap);
      if (l < 0) l = LEVELS.length - 1;
      taken[l]++;
      levelOf.set(inst, l);
    }
    for (const [model, list] of byModel) {
      const chosen: ModelInstance[][] = LEVELS.map(() => []);
      for (const { inst } of list) chosen[levelOf.get(inst)!].push(inst);
      // Not loaded yet: those copies show a lighter level that is, if any.
      const shown = new Map<Level, ModelInstance[]>();
      chosen.forEach((copies, l) => {
        if (!copies.length) return;
        load(model, l);
        let lvl = levels.get(model)?.[l];
        for (let k = l + 1; typeof lvl !== "object" && k < LEVELS.length; k++) {
          load(model, k);
          lvl = levels.get(model)?.[k];
        }
        if (typeof lvl !== "object" || !lvl) return;
        shown.set(lvl, [...(shown.get(lvl) ?? []), ...copies]);
      });
      for (const [lvl, copies] of shown)
        meshesFor(lvl, copies.length).forEach((mesh, p) => {
          const local = lvl.parts[p].local;
          copies.forEach((inst, n) => mesh.setMatrixAt(n, place(inst, local)));
          if (lvl.anim) {
            const anim = lvl.anim;
            copies.forEach((inst, n) => pose(mesh, n, inst, anim));
            mesh.geometry.getAttribute("animState").needsUpdate = mesh.geometry.getAttribute("animPlay").needsUpdate = true;
          }
          mesh.count = copies.length;
          mesh.instanceMatrix.needsUpdate = true;
          used.add(mesh);
          if (copies.some((c) => c.dynamic)) drawn.push({ mesh, copies, local, anim: lvl.anim });
        });
    }
    for (const list of levels.values())
      for (const lvl of list) if (typeof lvl === "object") for (const m of lvl.meshes) if (!used.has(m)) m.count = 0;
    standIns.draw(far);
    for (const [model, { mesh }] of impostors) {
      const list = cards.get(model) ?? [];
      let target = mesh;
      if (list.length > mesh.instanceMatrix.count) {
        // Grow: a new mesh with room for more.
        group.remove(mesh);
        mesh.dispose();
        const imp = impostors.get(model)!.imp;
        target = impostorMesh(imp, Math.ceil(list.length * 1.5), cardShade(model));
        group.add(target);
        impostors.set(model, { imp, mesh: target });
      }
      list.forEach((inst, n) => target.setMatrixAt(n, place(inst, null)));
      target.count = list.length;
      target.instanceMatrix.needsUpdate = true;
      if (list.some((c) => c.dynamic)) drawn.push({ mesh: target, copies: list, local: null });
    }
  };

  return {
    group,
    /** Replaces the set of copies on the map. */
    set(list: ModelInstance[]) {
      instances = list;
      dirty = true;
      update();
    },
    /** Something shown or hidden in place (a wall falling): choose again next frame. */
    touch() {
      dirty = true;
    },
    update,
    triangles: () => {
      let t = 0;
      for (const [model, list] of levels)
        list.forEach((lvl, l) => {
          if (typeof lvl === "object") for (const m of lvl.meshes.slice(0, 1)) t += m.count * MODELS[model].tris[l];
        });
      return t;
    },
    dispose() {
      for (const list of levels.values())
        for (const lvl of list)
          if (typeof lvl === "object") {
            for (const m of lvl.meshes) m.dispose();
            for (const p of lvl.parts) {
              p.geometry.dispose();
              p.material.dispose();
            }
          }
      standIns.dispose();
      for (const { imp, mesh } of impostors.values()) {
        imp.dispose();
        mesh.geometry.dispose();
        (mesh.material as THREE.Material).dispose();
      }
      scene.remove(group);
    },
  };
}
