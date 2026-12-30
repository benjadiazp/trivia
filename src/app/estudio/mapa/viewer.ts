// A workbench for the map's 3D things, apart from the map: look at one
// model at each level of detail, play its animations, or put several
// together into a scene, move them about and save it. In metres (1 unit =
// 1 m), on a flat ground with a grid, under the map's own sky (sky.ts), at
// any hour. Used for development
// (/estudio/mapa/modelos), not by the map itself. Drawn with the map's own
// WebGPU renderer and materials, so a model looks here as it does there.
import * as THREE from "three/webgpu";
import { modelLoader } from "./gltf";
import { openScene, type SceneLifetime } from "./sceneLifetime";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { TransformControls } from "three/examples/jsm/controls/TransformControls.js";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";
import modelData from "@/data/models.json";
import { METER } from "./units";
import { PROCEDURAL } from "./buildings";
import { createDebris } from "./debris";
import { attribute, float, positionGeometry, select as either, uint, uniform, varying, vec3, vec4 } from "three/tsl";
import { animTexture, type AnimData, type AnimTextures } from "./animation";
import { boneLegs } from "./legs";
import { boneStaff } from "./staff";
import { ALIASES, baseOf } from "./aliases";
import { bundleTint, dressAlbedo, dressCode, kitOf, lookOfCode, zoneOf } from "./webgpu/dress";
import { kitShown } from "./webgpu/kit";
import { wornPart } from "./webgpu/garments";
import { animateMaterial, poseAt, type Pose } from "./viewerAnimation";
import { onMasonryMaps } from "./masonry";
import { createRenderer, pmremFor, skyCubeTarget, skyDomeMaterial } from "./webgpu";
import { createSky } from "./sky";
import { masonryNodeMaterial, standardNodeMaterial } from "./webgpu/materials";
import { applyPose, evaluateShots, makePose, prepareShots, type PathKey, type Shot } from "./cinema";

type Entry = { kind: string; meters: number[]; tris: number[]; files: string[]; anim?: AnimData; referenceFrom?: string };
const FILES = modelData as Record<string, Entry>;
// With the people made from another's model (aliases.ts): its files and clips.
const IMPORTED: Record<string, Entry> = { ...FILES, ...Object.fromEntries(Object.entries(ALIASES).map(([id, a]) => [id, FILES[a.base]])) };
// Typed loosely: TSL's node types don't follow chained calls well.
type N = any;

/** Every model the viewer can show: imported (Meshy) and made in code. */
export const CATALOGUE: { id: string; kind: string; source: "meshy" | "code"; meters: number[] }[] = [
  ...Object.entries(IMPORTED).map(([id, e]) => ({ id, kind: e.kind, source: "meshy" as const, meters: e.meters })),
  ...Object.entries(PROCEDURAL).map(([id, p]) => ({ id, kind: p.kind, source: "code" as const, meters: p.meters })),
].sort((a, b) => a.id.localeCompare(b.id));

/** A test wall that breaks apart (debris.ts), not a model. */
export const TEST_WALL = "prueba:muro";

type Loaded = { template: THREE.Object3D; clips: THREE.AnimationClip[]; tris: number; bytes: number | null; baked?: { anim: AnimData; texture: THREE.DataTexture } };

/**
 * A person whose clips are baked into a texture (animation.ts), as on the
 * map: one mesh per part, any clip, its own clock.
 */
type Baked = { anim: AnimData; poses: Pose[]; t: number };

export type SceneObject = {
  uid: number;
  model: string;
  level: number;
  object: THREE.Object3D;
  mixer: THREE.AnimationMixer | null;
  clips: THREE.AnimationClip[];
  clip: string | null;
  tris: number;
  bytes: number | null;
  baked?: Baked;
};

/** What a saved scene holds: metres, radians. */
export type SavedScene = { objects: { model: string; level?: number; position: [number, number, number]; yaw: number; scale: number; clip?: string | null }[] };

export type ViewerState = {
  objects: { uid: number; model: string; level: number; tris: number; bytes: number | null; clips: string[]; clip: string | null }[];
  selected: number | null;
  size: [number, number, number] | null;
  draws: number;
  triangles: number;
  fps: number;
  loading: number;
  error: string | null;
};

/** The map's material for a model's part (webgpu/models.ts materialFor), without a copy's own tint. */
const nodeMaterials = new WeakMap<THREE.Material, THREE.NodeMaterial>();
const makeNode = (source: THREE.Material, albedo?: (rgb: N) => N) => {
  const masonry = source.userData.masonry as number | undefined;
  return masonry !== undefined ? masonryNodeMaterial(masonry, { dressed: source.userData.masonryDressed === true }) : standardNodeMaterial(source as THREE.MeshStandardMaterial, albedo);
};
const nodeFor = (source: THREE.Material) => {
  const made = nodeMaterials.get(source) ?? makeNode(source);
  nodeMaterials.set(source, made);
  return made;
};

/** Null where the browser has no WebGPU. */
export function createViewer(container: HTMLElement, onChange: (state: ViewerState) => void, left: AbortSignal) {
  return openScene(left, async (lifetime) => {
    const renderer = await createRenderer(lifetime, false);
    lifetime.check();
    return renderer ? assembleViewer(container, onChange, renderer, lifetime) : null;
  });
}

function assembleViewer(container: HTMLElement, onChange: (state: ViewerState) => void, renderer: THREE.WebGPURenderer, lifetime: SceneLifetime) {
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  container.appendChild(renderer.domElement);
  renderer.domElement.style.display = "block";

  const scene = new THREE.Scene();
  // The map's sky: its sun or moon, its light from above and its reflections,
  // with no tone mapping, as there. No clouds: they need the map's weather.
  type SkyGpu = Parameters<typeof createSky>[4];
  const sky = createSky(scene, renderer, new THREE.Fog("#cfd8de"), new THREE.Color(), {
    dome: (u) => skyDomeMaterial(u, false),
    pmrem: () => pmremFor(renderer) as unknown as ReturnType<SkyGpu["pmrem"]>,
    cubeTarget: skyCubeTarget as unknown as SkyGpu["cubeTarget"],
  });

  lifetime.onRelease(() => sky.dispose());

  const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 2000);
  camera.position.set(6, 4, 8);
  const orbit = new OrbitControls(camera, renderer.domElement);
  orbit.target.set(0, 1, 0);
  orbit.enableDamping = true;
  lifetime.onStop(() => orbit.dispose());

  const sun = sky.keyLight;
  const sunDir = new THREE.Vector3(0, 1, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;

  // The ground: earth colour, with a grid of metres (bold every 10 m).
  const ground = new THREE.Mesh(new THREE.CircleGeometry(400, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: "#b49a74", roughness: 1 }));
  ground.receiveShadow = true;
  scene.add(ground);
  const grids = new THREE.Group();
  const fine = new THREE.GridHelper(100, 100, "#8c7756", "#9f8a68");
  const coarse = new THREE.GridHelper(400, 40, "#6d5a3e", "#6d5a3e");
  for (const g of [fine, coarse]) {
    g.position.y = 0.002;
    (g.material as THREE.Material).transparent = true;
    (g.material as THREE.Material).opacity = g === fine ? 0.35 : 0.6;
    grids.add(g);
  }
  scene.add(grids);

  // A person's height beside the model, to judge its size: 1.75 m.
  const human = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 1.31, 4, 12).translate(0, 0.875, 0), new THREE.MeshStandardMaterial({ color: "#3d6fd6", transparent: true, opacity: 0.55 }));
  human.visible = false;
  scene.add(human);

  // Debris works in the map's units: a group scaled back to metres.
  const debrisRoot = new THREE.Group();
  debrisRoot.scale.setScalar(1 / METER);
  scene.add(debrisRoot);
  const debris = createDebris(debrisRoot as unknown as THREE.Scene, masonryNodeMaterial);
  lifetime.own(debris);

  const box = new THREE.Box3Helper(new THREE.Box3(), "#ff3d7f");
  box.visible = false;
  scene.add(box);
  let showBox = false;

  const gizmo = new TransformControls(camera, renderer.domElement);
  lifetime.onStop(() => gizmo.dispose());
  gizmo.setSize(0.8);
  const gizmoHelper = gizmo.getHelper();
  scene.add(gizmoHelper);
  gizmo.addEventListener("dragging-changed", (e) => {
    orbit.enabled = !(e as unknown as { value: boolean }).value;
  });
  gizmo.addEventListener("objectChange", () => {
    const o = gizmo.object;
    if (o) o.rotation.set(0, o.rotation.y, 0);
    if (selectedObject()?.model === TEST_WALL) wallDirty = true;
    emit();
  });

  const cache = new Map<string, Promise<Loaded>>();
  const animations: AnimTextures = new Map();
  const objects: SceneObject[] = [];
  let uid = 1;
  let selected: number | null = null;
  let loading = 0;
  let error: string | null = null;
  let wireframe = false;
  let playing = true;
  let speed = 1;
  let wallTime = -1;
  let wallDirty = true;

  const countTris = (o: THREE.Object3D) => {
    let t = 0;
    o.traverse((m) => {
      const mesh = m as THREE.Mesh;
      if (!mesh.isMesh) return;
      const g = mesh.geometry;
      t += (g.index ? g.index.count : g.getAttribute("position").count) / 3;
    });
    return Math.round(t);
  };

  const load = (model: string, level: number): Promise<Loaded> => {
    const key = `${model}#${level}`;
    let p = cache.get(key);
    if (p) return p;
    if (model === TEST_WALL) {
      p = Promise.resolve({
        template: new THREE.Mesh(new THREE.BoxGeometry(20, 6, 2).translate(0, 3, 0), new THREE.MeshStandardMaterial({ color: "#b39470", roughness: 0.95 })),
        clips: [],
        tris: 12,
        bytes: null,
      });
    } else if (PROCEDURAL[model]) {
      const group = new THREE.Group();
      for (const part of PROCEDURAL[model].build(level)) {
        const m = new THREE.Mesh(part.geometry, nodeFor(part.material));
        m.applyMatrix4(part.local);
        group.add(m);
      }
      p = Promise.resolve({ template: group, clips: [], tris: countTris(group), bytes: null });
    } else {
      const entry = IMPORTED[model];
      const file = entry?.files[Math.min(level, entry.files.length - 1)];
      if (!file) return Promise.reject(new Error(`No hay archivo para ${model}`));
      p = Promise.all([
        modelLoader(renderer).loadAsync(file),
        entry.anim && entry.anim.family !== "mixamo" ? animTexture(animations, entry.anim, undefined, baseOf(model)) : Promise.resolve(null),
        // Its size as downloaded (already in the cache once the loader has it).
        fetch(file)
          .then((r) => r.arrayBuffer())
          .then((b) => b.byteLength)
          .catch(() => null),
      ]).then(async ([gltf, baked, bytes]) => {
        // A Mixamo person's texture is made from its level's skeleton (animation.ts).
        const texture = entry.anim?.family === "mixamo" ? await animTexture(animations, entry.anim, gltf.scene.userData.mixamoRig, baseOf(model)) : baked;
        gltf.scene.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh) return;
          // As the map shows them (models.ts).
          const material = mesh.material as THREE.MeshStandardMaterial;
          material.envMapIntensity = 0.6;
          if ("metalness" in material) material.metalness = Math.min(material.metalness, 0.3);
          if (!(entry.anim && texture)) mesh.material = nodeFor(material);
        });
        if (entry.anim && texture) {
          // Its parts one by one: each gets a material of its own to be posed (bake).
          gltf.scene.updateMatrixWorld(true);
          const group = new THREE.Group();
          gltf.scene.traverse((o) => {
            const mesh = o as THREE.Mesh;
            if (!mesh.isMesh) return;
            boneStaff(baseOf(model), mesh.geometry, mesh.matrixWorld);
            boneLegs(baseOf(model), mesh.geometry, mesh.matrixWorld, gltf.scene.userData.mixamoRig);
            const part = new THREE.Mesh(mesh.geometry, mesh.material);
            part.applyMatrix4(mesh.matrixWorld);
            group.add(part);
          });
          // An alias's own headgear, apron or load (webgpu/garments.ts).
          if (ALIASES[model]) {
            const body = group.children.map((c) => ({ geometry: (c as THREE.Mesh).geometry, material: (c as THREE.Mesh).material as THREE.Material, local: c.matrix.clone() }));
            const worn = wornPart(model, entry.meters[1], body, level);
            if (worn) group.add(new THREE.Mesh(worn.geometry, worn.material));
          }
          const clips = Object.entries(entry.anim.clips).map(([name, c]) => new THREE.AnimationClip(name, c.seconds, []));
          return { template: group, clips, tris: countTris(group), bytes, baked: { anim: entry.anim, texture } };
        }
        return { template: gltf.scene, clips: gltf.animations, tris: countTris(gltf.scene), bytes };
      });
    }
    cache.set(key, p);
    return p;
  };

  const prepare = (o: THREE.Object3D) =>
    o.traverse((m) => {
      const mesh = m as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      for (const mat of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) if ("wireframe" in mat) (mat as THREE.MeshStandardMaterial).wireframe = wireframe;
    });

  const selectedObject = () => objects.find((o) => o.uid === selected) ?? null;

  const bounds = () => {
    const b = new THREE.Box3();
    for (const o of objects) b.expandByObject(o.object);
    return b;
  };

  const fitShadow = () => {
    const b = bounds();
    const r = b.isEmpty() ? 10 : Math.max(5, b.getBoundingSphere(new THREE.Sphere()).radius * 1.3);
    const c = b.isEmpty() ? new THREE.Vector3() : b.getCenter(new THREE.Vector3());
    sun.position.copy(c).addScaledVector(sunDir, r * 3);
    sun.target.position.copy(c);
    const cam = sun.shadow.camera;
    cam.left = cam.bottom = -r;
    cam.right = cam.top = r;
    cam.near = 0.1;
    cam.far = r * 6;
    cam.updateProjectionMatrix();
  };

  let lastState = "";
  let fps = 0;
  const emit = () => {
    if (lifetime.disposed) return;
    const sel = selectedObject();
    let size: [number, number, number] | null = null;
    if (sel) {
      const b = new THREE.Box3().setFromObject(sel.object);
      const s = b.getSize(new THREE.Vector3());
      size = [s.x, s.y, s.z];
    }
    const state: ViewerState = {
      objects: objects.map((o) => ({ uid: o.uid, model: o.model, level: o.level, tris: o.tris, bytes: o.bytes, clips: o.clips.map((c) => c.name), clip: o.clip })),
      selected,
      size,
      draws: renderer.info.render.drawCalls,
      triangles: renderer.info.render.triangles,
      fps,
      loading,
      error,
    };
    const json = JSON.stringify(state);
    if (json === lastState) return;
    lastState = json;
    onChange(state);
  };

  const updateBox = () => {
    const sel = selectedObject();
    box.visible = showBox && !!sel;
    if (sel) box.box.setFromObject(sel.object);
  };

  let gizmoOn = false;
  const select = (id: number | null) => {
    selected = id;
    const sel = selectedObject();
    if (sel && gizmoOn) gizmo.attach(sel.object);
    else gizmo.detach();
    updateBox();
    emit();
  };

  let dressed = 0;
  /** A baked copy: its own materials, so its own pose. */
  const bake = (template: THREE.Object3D, baked: NonNullable<Loaded["baked"]>, model: string): { object: THREE.Object3D; baked: Baked } => {
    const object = new THREE.Group();
    const poses: Pose[] = [];
    // An alias in its clothes, as on the map: each copy put here takes one of its looks.
    const code = ALIASES[model] ? dressCode(model, { position: { x: ++dressed * 0.37, z: 0.5 } }) : 0;
    for (const child of template.children) {
      const src = child as THREE.Mesh;
      const worn = !!(src.material as THREE.Material).userData.kit;
      const at: N = varying((uniform(src.matrix.clone()) as N).mul(vec4(positionGeometry, 1)).xyz);
      const material = makeNode(src.material as THREE.Material, worn ? (rgb) => rgb.mul(varying(bundleTint(float(code), uint(attribute("kit", "float") as N)))) : code ? (rgb) => dressAlbedo(float(zoneOf(model)), rgb, float(code), at) : undefined);
      if (src.geometry.getAttribute("skinIndex")) poses.push(animateMaterial(material, baked.texture, src.matrix));
      // The pieces of the other looks, and those this copy doesn't carry, fold to nothing.
      if (worn) {
        const shown: N = kitShown(kitOf(float(code)), uint(attribute("kit", "float") as N), lookOfCode(float(code)));
        material.positionNode = either(shown, material.positionNode as N, vec3(0)) as N;
      }
      const part = new THREE.Mesh(src.geometry, material);
      part.applyMatrix4(src.matrix);
      // A pose can reach past the box of the model at rest (a fall).
      part.frustumCulled = false;
      object.add(part);
    }
    return { object, baked: { anim: baked.anim, poses, t: 0 } };
  };

  const poseBaked = (o: SceneObject) => {
    const b = o.baked!;
    for (const pose of b.poses) poseAt(pose, b.anim.clips[o.clip ?? ""], b.t);
  };

  const playClip = (o: SceneObject, name: string | null) => {
    o.clip = name;
    if (o.baked) {
      o.baked.t = 0;
      poseBaked(o);
      return;
    }
    if (!o.mixer) return;
    o.mixer.stopAllAction();
    const clip = o.clips.find((c) => c.name === name);
    if (clip) o.mixer.clipAction(clip).play();
  };

  // Clear invalidates pending loads too. Parallel additions to one scene
  // share a generation, while a new single-model selection replaces it.
  let generation = 0;
  /** Puts a model in the scene and returns its uid. */
  const add = async (model: string, opts: { level?: number; position?: THREE.Vector3; yaw?: number; scale?: number; clip?: string | null; select?: boolean } = {}) => {
    const requested = generation;
    const level = opts.level ?? 0;
    loading++;
    emit();
    try {
      const loaded = await load(model, level);
      if (lifetime.disposed || generation !== requested) return null;
      const made = loaded.baked ? bake(loaded.template, loaded.baked, model) : null;
      const object = made ? made.object : loaded.clips.length ? SkeletonUtils.clone(loaded.template) : loaded.template.clone();
      prepare(object);
      object.position.copy(opts.position ?? new THREE.Vector3());
      object.rotation.y = opts.yaw ?? 0;
      object.scale.setScalar(opts.scale ?? 1);
      scene.add(object);
      const o: SceneObject = { uid: uid++, model, level, object, mixer: loaded.clips.length && !made ? new THREE.AnimationMixer(object) : null, clips: loaded.clips, clip: null, tris: loaded.tris, bytes: loaded.bytes, baked: made?.baked };
      objects.push(o);
      playClip(o, opts.clip !== undefined ? opts.clip : (loaded.clips[0]?.name ?? null));
      if (model === TEST_WALL) wallDirty = true;
      error = null;
      fitShadow();
      if (opts.select !== false) select(o.uid);
      return o.uid;
    } catch (e) {
      if (generation === requested) error = e instanceof Error ? e.message : String(e);
      return null;
    } finally {
      loading--;
      emit();
    }
  };

  const remove = (id: number) => {
    const i = objects.findIndex((o) => o.uid === id);
    if (i < 0) return;
    const [o] = objects.splice(i, 1);
    scene.remove(o.object);
    // A posed copy's materials are its own.
    if (o.baked) o.object.traverse((m) => ((m as THREE.Mesh).material as THREE.Material | undefined)?.dispose());
    o.mixer?.stopAllAction();
    if (o.model === TEST_WALL) {
      debris.clear("wall");
      wallDirty = true;
    }
    if (selected === id) select(null);
    fitShadow();
    emit();
  };

  const clear = () => {
    generation++;
    for (const o of [...objects]) remove(o.uid);
  };

  /** Frames the camera on the selection (or everything). */
  const focus = () => {
    const sel = selectedObject();
    const b = sel ? new THREE.Box3().setFromObject(sel.object) : bounds();
    if (b.isEmpty()) return;
    const sphere = b.getBoundingSphere(new THREE.Sphere());
    const dir = camera.position.clone().sub(orbit.target).normalize();
    const dist = sphere.radius / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2)) * 1.1;
    orbit.target.copy(sphere.center);
    camera.position.copy(sphere.center).addScaledVector(dir, Math.max(dist, 1.5));
    camera.near = Math.max(0.01, dist / 500);
    camera.updateProjectionMatrix();
  };

  // The test wall: broken into blocks from its own size and place.
  const updateWall = () => {
    const wall = objects.find((o) => o.model === TEST_WALL);
    if (!wall) return;
    if (wallDirty) {
      debris.clear("wall");
      const p = wall.object.position;
      const s = wall.object.scale.x;
      const yaw = wall.object.rotation.y;
      // Falls toward the wall's front (+z of its own).
      const out: [number, number] = [Math.sin(yaw), Math.cos(yaw)];
      debris.collapse("wall", [{ x: p.x * METER, z: p.z * METER, y: p.y * METER, yaw: -yaw, w: 20 * s, h: 6 * s, d: 2 * s, delay: 0, out, color: "#b39470" }], { seed: 7 });
      wallDirty = false;
    }
    wall.object.visible = wallTime < 0;
    debris.at("wall", Math.max(0, wallTime));
  };

  // Clicking an object picks it (a click, not a drag of the view).
  const raycaster = new THREE.Raycaster();
  let down: [number, number] | null = null;
  const onDown = (e: PointerEvent) => (down = [e.clientX, e.clientY]);
  const onUp = (e: PointerEvent) => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4 || gizmo.dragging) return;
    down = null;
    const r = renderer.domElement.getBoundingClientRect();
    raycaster.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
    const hit = raycaster.intersectObjects(
      objects.map((o) => o.object),
      true
    )[0];
    if (!hit) return select(null);
    const owner = objects.find((o) => {
      let n: THREE.Object3D | null = hit.object;
      while (n) {
        if (n === o.object) return true;
        n = n.parent;
      }
      return false;
    });
    select(owner?.uid ?? null);
  };
  renderer.domElement.addEventListener("pointerdown", onDown);
  renderer.domElement.addEventListener("pointerup", onUp);
  lifetime.onStop(() => renderer.domElement.removeEventListener("pointerdown", onDown));
  lifetime.onStop(() => renderer.domElement.removeEventListener("pointerup", onUp));

  const resize = () => {
    const w = container.clientWidth;
    const h = container.clientHeight;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  const observer = new ResizeObserver(resize);
  lifetime.onStop(() => observer.disconnect());
  observer.observe(container);
  resize();

  let film: { shots: ReturnType<typeof prepareShots>; env: Parameters<typeof evaluateShots>[2]; start: number; done: () => void } | null = null;
  const filmPose = makePose();
  const origin = { pos: new THREE.Vector3() };

  const clock = new THREE.Clock();
  let frames = 0;
  let since = performance.now();
  let raf = 0;
  lifetime.onStop(() => film?.done());
  lifetime.onStop(() => cancelAnimationFrame(raf));
  const tick = () => {
    raf = requestAnimationFrame(tick);
    const dt = clock.getDelta();
    if (playing)
      for (const o of objects) {
        o.mixer?.update(dt * speed);
        if (o.baked) {
          o.baked.t += dt * speed;
          poseBaked(o);
        }
      }
    // A camera path playing (the shot tool): the same code as the stories,
    // here in metres from the middle of the scene.
    if (film) {
      const t = (performance.now() - film.start) / 1000;
      evaluateShots(film.shots, t, film.env, filmPose);
      applyPose(camera, filmPose);
      orbit.target.copy(filmPose.look);
      if (t > film.env.end) {
        film.done();
        film = null;
        camera.fov = 40;
        camera.updateProjectionMatrix();
      }
    } else orbit.update();
    updateWall();
    if (showBox) updateBox();
    if (sky.update(camera)) {
      sunDir.copy(sun.position).normalize();
      fitShadow();
    }
    renderer.render(scene, camera);
    frames++;
    const now = performance.now();
    if (now - since > 500) {
      fps = Math.round((frames * 1000) / (now - since));
      frames = 0;
      since = now;
      emit();
    }
  };
  // Masonry's pictures are made in a worker: the materials take them when they come.
  lifetime.onStop(onMasonryMaps(emit));
  fitShadow();
  tick();

  return {
    add,
    remove,
    clear,
    select,
    focus,
    /** Replaces everything with one model (the "look at one" mode). */
    async show(model: string, level: number) {
      clear();
      const id = await add(model, { level });
      if (id !== null) focus();
      return id;
    },
    /** Same model, other level of detail, same place. */
    async setLevel(id: number, level: number) {
      const o = objects.find((x) => x.uid === id);
      if (!o || o.level === level) return;
      const { position, rotation, scale } = o.object;
      const keep = { position: position.clone(), yaw: rotation.y, scale: scale.x, clip: o.clip };
      remove(id);
      await add(o.model, { level, ...keep });
    },
    async duplicate(id: number) {
      const o = objects.find((x) => x.uid === id);
      if (!o) return;
      const size = new THREE.Box3().setFromObject(o.object).getSize(new THREE.Vector3());
      await add(o.model, { level: o.level, position: o.object.position.clone().add(new THREE.Vector3(size.x + 0.5, 0, 0)), yaw: o.object.rotation.y, scale: o.object.scale.x, clip: o.clip });
    },
    /** Where a new model goes in a scene: in front of the view, on the ground. */
    spot() {
      return new THREE.Vector3(orbit.target.x, 0, orbit.target.z);
    },
    /** Handles to move things: in a scene, not when looking at one model. */
    setEditing(on: boolean) {
      gizmoOn = on;
      select(selected);
    },
    setGizmo(mode: "translate" | "rotate" | "scale") {
      gizmo.setMode(mode);
      gizmo.showX = mode !== "rotate";
      gizmo.showZ = mode !== "rotate";
      gizmo.showY = mode === "rotate" || mode === "translate";
    },
    setClip(id: number, name: string | null) {
      const o = objects.find((x) => x.uid === id);
      if (o) playClip(o, name);
      emit();
    },
    setPlaying(on: boolean) {
      playing = on;
    },
    setSpeed(s: number) {
      speed = s;
    },
    /** Puts every animation at a time (seconds), paused. */
    seek(t: number) {
      for (const o of objects) {
        if (o.baked) {
          o.baked.t = t;
          poseBaked(o);
        }
        if (!o.mixer) continue;
        o.mixer.setTime(t);
      }
    },
    setWireframe(on: boolean) {
      wireframe = on;
      for (const o of objects) prepare(o.object);
    },
    setBounds(on: boolean) {
      showBox = on;
      updateBox();
    },
    setHuman(on: boolean) {
      human.visible = on;
      const sel = selectedObject();
      const b = sel ? new THREE.Box3().setFromObject(sel.object) : bounds();
      human.position.set(b.isEmpty() ? 1 : b.max.x + 0.6, 0, b.isEmpty() ? 0 : (b.min.z + b.max.z) / 2);
    },
    setGrid(on: boolean) {
      grids.visible = on;
    },
    /** The hour of the day, 0-24, as on the map. */
    setHour(hour: number) {
      sky.setHour(hour);
    },
    setWallTime(t: number) {
      wallTime = t;
    },
    save(): SavedScene {
      return {
        objects: objects.map((o) => ({
          model: o.model,
          level: o.level || undefined,
          position: [+o.object.position.x.toFixed(3), +o.object.position.y.toFixed(3), +o.object.position.z.toFixed(3)],
          yaw: +o.object.rotation.y.toFixed(4),
          scale: +o.object.scale.x.toFixed(3),
          clip: o.clip,
        })),
      };
    },
    async load(saved: SavedScene) {
      clear();
      const requested = generation;
      await Promise.all(saved.objects.map((s) => add(s.model, { level: s.level ?? 0, position: new THREE.Vector3(...s.position), yaw: s.yaw, scale: s.scale, clip: s.clip, select: false })));
      if (!lifetime.disposed && requested === generation) focus();
    },
    /** The camera now, as a keyframe of a path at time t (metres from the middle). */
    cameraKey(t: number): PathKey {
      const r = (v: THREE.Vector3) => v.toArray().map((x) => +x.toFixed(2)) as [number, number, number];
      return { t, pos: r(camera.position), look: r(orbit.target), fov: +camera.fov.toFixed(1) };
    },
    /** Puts the camera at a keyframe. */
    goToKey(k: PathKey) {
      camera.position.set(...k.pos);
      orbit.target.set(...k.look);
      camera.fov = k.fov ?? 40;
      camera.updateProjectionMatrix();
    },
    /** Plays shots (a path from the keyframes, or any list) from the start; resolves at the end. */
    playShots(shots: Shot[]) {
      film?.done();
      const end = Math.max(...shots.map((s) => s.at + (s.keys ? s.keys[s.keys.length - 1].t : 3)));
      return new Promise<void>((done) => {
        film = { shots: prepareShots(shots, end), env: { subject: () => () => origin, unit: 1, end, groundAt: () => 0, aspect: camera.aspect }, start: performance.now(), done };
      });
    },
    stopShots() {
      film?.done();
      film = null;
    },
    /** For scripts and tests: the three.js pieces. */
    debug: () => ({ scene, camera, orbit, renderer, objects }),
    dispose: lifetime.dispose,
  };
}

export type Viewer = NonNullable<Awaited<ReturnType<typeof createViewer>>>;
