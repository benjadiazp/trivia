// The water's reflections of the land and the buildings (row 48, «Reflejos»,
// `?reflejos=0|1`).
//
// A planar mirror for the water nearest below the camera (the Mar de
// Galilea, the Mar Salado or the sea, each flat at its level): the land and
// the code-built buildings (walls, houses, great buildings) drawn again from
// the camera mirrored in the water's plane, at half the page's size in CSS
// pixels, before the frame (webgpu/water.ts reads it; where nothing was
// drawn the water keeps the sky's cube map, clouds and all, as before).
// Far water, and water with no mirror this frame, reflects the sky cube.
//
// Why not three's ReflectorNode: it draws the whole scene again (the
// people, the trees, the grass: everything the frame draws), from inside
// the frame, and (read in its source, not tried) its oblique near plane
// looks written for a standard depth buffer, not this renderer's reversed
// one. Here only what is tagged
// (`userData.reflect` on its material: the ground, masonry) is on the
// mirror's layer, the ground below the water's plane is cut away in its own
// shader (`reflectUniforms.clipY`), and the pass runs only while such water
// is under the view, the camera within 600 m of it and looking across it
// (walking on a shore, a boat, the stories' low shots): every frame while
// the camera moves, every 4th when it is still (the hour, the clouds).
import * as THREE from "three/webgpu";
import { abs, cameraPosition, float, max, mix, normalize, positionWorld, pow, reflect, renderGroup, screenUV, smoothstep, texture, uniform, vec2, vec3 } from "three/tsl";
import { currentGraphics } from "../graphics";
import { METER } from "../units";
import { skyAt, type N } from "./common";

/** The layer the mirror draws: objects whose material has `userData.reflect` join it. */
export const REFLECT_LAYER = 5;

/**
 * How far from the camera walls and great buildings are still mirrored
 * (world units: 5 km). From a shore, the towns across the lake were drawn
 * again for a picture where a wall is a pixel high, broken by the waves.
 * Their hills stay.
 */
const BUILT_REACH = 0.5;

const shared = <T>(v: T): N => uniform(v as N).setGroup(renderGroup);
export const reflectUniforms = {
  /** The mirror drawn this frame (0/1). */
  on: shared(0),
  /** While the mirror is drawn: the ground below this height is cut away (else far below). */
  clipY: shared(-1e9),
  /** The height of the water the mirror was drawn for (a body at another level ignores it). */
  plane: shared(-1e9),
};

const g0 = typeof window === "undefined" ? null : currentGraphics();
/** Compiled into the water: on as the page loaded (the phones start without it). */
export const REFLECT_BUILT = !!g0 && g0.reflections;

// A render target's texture from the start: three decides when the node is
// built whether to flip a texture's rows (render targets are stored upside
// down on WebGPU), so a data texture standing in first left the mirror
// read upside down, the land's reflection in the sky's part of it.
const placeholder = new THREE.RenderTarget(1, 1, { type: THREE.HalfFloatType }).texture;
let mirror: THREE.RenderTarget | null = null;

/**
 * The mirror at a point of the water's surface (screen position, bent by
 * the waves' slope): rgb, and alpha where something was drawn. Mirrored
 * across, as the mirror camera looks the other way round.
 */
export function mirrorAt(bend: N): N {
  const uv = vec2(screenUV.x.oneMinus(), screenUV.y).add(bend);
  return (texture(placeholder, uv) as N).onRenderUpdate(() => mirror?.texture ?? placeholder);
}

/**
 * Babilonia's river (babylon.ts, [reflections hook, row 48]): its stock
 * water (a glossy standard material, the sky's environment its only
 * reflection) made a mirror: lit as before for the water's own colour, and
 * on it the sky's cube map, or the mirror where it drew the city, its walls
 * and the far bank, by the Fresnel of a flat surface. Only where the mirror
 * was drawn for this river (its plane within a few metres: the ribbon
 * follows the plain's slight fall). Without the mirror compiled in (phones)
 * the stock material stays.
 */
export function mirrorWaterMaterial(stock: THREE.MeshStandardMaterial): THREE.Material {
  if (!REFLECT_BUILT) return stock;
  const m = new THREE.MeshLambertNodeMaterial({ color: stock.color, transparent: stock.transparent, opacity: stock.opacity });
  const view: N = normalize(cameraPosition.sub(positionWorld));
  const fresnel = float(0.02).add(pow(float(1).sub(max(view.y, 0)), 5).mul(0.98));
  const r: N = reflect(view.negate(), vec3(0, 1, 0));
  const sky: N = skyAt(vec3(r.x, abs(r.y), r.z), float(1));
  const mir: N = mirrorAt(vec2(0, 0));
  const k = mir.a.mul(reflectUniforms.on).mul(float(1).sub(smoothstep(2 * METER, 6 * METER, abs(positionWorld.y.sub(reflectUniforms.plane))))).clamp(0, 1);
  m.emissiveNode = mix(sky, mir.rgb, k).mul(fresnel);
  m.userData.mirrorWater = true;
  return m;
}

export type ReflectionContext = {
  renderer: THREE.WebGPURenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  /**
   * The height of the water the camera looks at (or is over): the sea's or
   * a lake's surface, null over land. (The sea's mesh is "in view" from
   * anywhere, so the meshes can't say which water is near.)
   */
  plane: () => number | null;
  /**
   * The compute-placed models (webgpu/models.ts): their cull run for the
   * mirrored camera before the mirror is drawn, and for the view's after
   * (null). Those whose draws say `userData.reflect` are on the layer.
   */
  models?: { cullFor(cam: THREE.Camera | null): void } | null;
  /** The shade maps of the cascades (webgpu/shadows.ts): their lights are not three's own, so the scene doesn't tell them. */
  shades?: () => THREE.LightShadow[];
};

export function createReflections(ctx: ReflectionContext) {
  let enabled = g0?.reflections ?? false;
  const cam = new THREE.PerspectiveCamera();
  cam.layers.set(REFLECT_LAYER);
  let frame = 0;
  let tagged = -1e9;
  const last = new THREE.Matrix4();
  const size = new THREE.Vector2();
  const clear = new THREE.Color();
  const stats = { drawn: 0, skipped: 0, ms: 0, plane: NaN, objects: 0, /** Far walls left out of it. */ left: 0 };

  // The lights whose shadow maps the mirror's render must not redraw (below).
  const shadowed: THREE.Light[] = [];
  // Objects come and go (tiles, towns): the tagged ones join the mirror's layer now and then.
  const middle = new THREE.Vector3();
  const tooFar = (o: THREE.Object3D) => {
    const sphere = (o as THREE.Mesh).geometry?.boundingSphere;
    if (!sphere) return false;
    return middle.copy(sphere.center).applyMatrix4(o.matrixWorld).distanceTo(ctx.camera.position) - sphere.radius * o.matrixWorld.getMaxScaleOnAxis() > BUILT_REACH;
  };
  const tag = () => {
    let k = 0;
    stats.left = 0;
    shadowed.length = 0;
    ctx.scene.traverse((o) => {
      // The lights too: a camera sees only the lights on its layers (else the masonry would draw unlit).
      if ((o as THREE.Light).isLight) {
        o.layers.enable(REFLECT_LAYER);
        if ((o as THREE.DirectionalLight).shadow) shadowed.push(o as THREE.Light);
      }
      const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      if (!m || Array.isArray(m)) return;
      // An object's own say first (the models' draws: houses and boats yes,
      // people no, though they share materials), then its material's.
      const own = o.userData?.reflect as boolean | undefined;
      if (own === undefined && m.userData?.built && tooFar(o)) {
        o.layers.disable(REFLECT_LAYER);
        stats.left++;
      } else if (own ?? m.userData?.reflect) {
        o.layers.enable(REFLECT_LAYER);
        k++;
      } else if (own === false) o.layers.disable(REFLECT_LAYER);
    });
    stats.objects = k;
  };
  // The shadow maps are drawn by the first render of a frame that reads them
  // (three's ShadowNode, then marked done): the mirror's render comes first,
  // so it would draw them, with the models' lists culled for the mirrored
  // view (the view's casters missing). Held off for the mirror; the frame's
  // own render draws them as before.
  const held: [THREE.LightShadow, boolean, boolean][] = [];
  const holdShadows = () => {
    held.length = 0;
    const hold = (sh: THREE.LightShadow | null | undefined) => {
      if (!sh) return;
      held.push([sh, sh.needsUpdate, sh.autoUpdate]);
      sh.needsUpdate = false;
      sh.autoUpdate = false;
    };
    for (const l of shadowed) hold((l as THREE.DirectionalLight).shadow);
    ctx.shades?.().forEach(hold);
  };
  const releaseShadows = () => {
    for (const [sh, needs, auto] of held) {
      sh.needsUpdate = needs;
      sh.autoUpdate = auto;
    }
    held.length = 0;
  };
  // The mirror's pipelines are made asynchronously as it draws: an object
  // whose pipeline isn't ready yet is left out of the reflection for a few
  // frames (three skips a draw until its pipeline is ready). Made in the
  // frame instead (three's default), the first mirror over a lake made the
  // ground's and the terrain batches' pipelines for its target there, and
  // the GPU process stopped the page while it compiled them: frames of
  // 0.5-1.6 s once in a few flights (hitch «lago»), with almost no script in
  // them. The warm (warmInto) still makes most of them ahead.
  type Pipelines = { updateForRender(ro: unknown): void; getForRender(ro: unknown, promises: Promise<unknown>[] | null): unknown };
  const pipelines = (ctx.renderer as unknown as { _pipelines?: Pipelines })._pipelines;
  const pending: Promise<unknown>[] = [];
  const asyncPipelines = (ro: unknown) => {
    pipelines!.getForRender(ro, pending);
    // Their promises settle by themselves; only the pipelines are kept.
    pending.length = 0;
  };
  const renderAsync = (scene: THREE.Object3D, camera: THREE.Camera) => {
    if (!pipelines?.updateForRender || !pipelines.getForRender) return ctx.renderer.render(scene, camera);
    const own = pipelines.updateForRender;
    pipelines.updateForRender = asyncPipelines;
    try {
      ctx.renderer.render(scene, camera);
    } finally {
      pipelines.updateForRender = own;
    }
  };
  const makeMirror = (w: number, h: number) => {
    const t = new THREE.RenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: true });
    t.texture.minFilter = t.texture.magFilter = THREE.LinearFilter;
    t.texture.generateMipmaps = false;
    return t;
  };

  const v = new THREE.Vector3();
  const fwd = new THREE.Vector3();
  const up = new THREE.Vector3();
  // The camera mirrored in the plane y (as ReflectorNode builds it: looking
  // at the mirrored target, so the picture comes out mirrored across).
  const mirrorCamera = (y: number) => {
    const camera = ctx.camera;
    camera.updateMatrixWorld();
    const p = camera.position;
    cam.position.set(p.x, 2 * y - p.y, p.z);
    fwd.set(0, 0, -1).transformDirection(camera.matrixWorld);
    v.copy(p).add(fwd);
    v.y = 2 * y - v.y;
    up.set(0, 1, 0).transformDirection(camera.matrixWorld);
    up.y = -up.y;
    cam.up.copy(up);
    cam.lookAt(v);
    cam.near = camera.near;
    cam.far = camera.far;
    cam.updateMatrixWorld();
    cam.projectionMatrix.copy(camera.projectionMatrix);
    cam.projectionMatrix.elements[8] *= -1;
    cam.projectionMatrix.elements[12] *= -1;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
  };
  return {
    setEnabled(on: boolean) {
      enabled = on && REFLECT_BUILT;
      if (!enabled) reflectUniforms.on.value = 0;
    },
    /** Before the frame is drawn. `moving`: the camera moved since the last frame. */
    render(moving: boolean) {
      reflectUniforms.on.value = 0;
      if (!enabled) return;
      const camera = ctx.camera;
      // The water under the view, within 600 m below the camera, and a view
      // that looks across it (at most 35° down): from higher or steeper the
      // land's reflection is a sliver at the far shore (checked: from 2 km
      // over the Mar de Galilea at the controls' steepest, nothing to see),
      // and the pass would cost its draws for nothing.
      let y = ctx.plane();
      const h = y === null ? -1 : camera.position.y - y;
      fwd.set(0, 0, -1).transformDirection(camera.matrixWorld);
      if (!(h > 0 && h < 0.06 && fwd.y > -0.57)) y = null;
      if (y === null) {
        stats.skipped++;
        return;
      }
      frame++;
      const same = last.equals(camera.matrixWorld) && stats.plane === y;
      if (mirror && same && frame % 4 !== 0) {
        reflectUniforms.on.value = 1;
        reflectUniforms.plane.value = y;
        return;
      }
      if (moving || !same || frame % 4 === 0) {
        const t0 = performance.now();
        last.copy(camera.matrixWorld);
        stats.plane = y;
        if (frame - tagged > 120 || !mirror) {
          tagged = frame;
          tag();
        }
        const { renderer } = ctx;
        renderer.getDrawingBufferSize(size);
        const ratio = renderer.getPixelRatio();
        const w = Math.max(64, Math.round(size.x / ratio / 2));
        const h = Math.max(64, Math.round(size.y / ratio / 2));
        if (!mirror) mirror = makeMirror(w, h);
        else if (mirror.width !== w || mirror.height !== h) mirror.setSize(w, h);

        mirrorCamera(y);
        const target = renderer.getRenderTarget();
        const mrt = renderer.getMRT();
        renderer.getClearColor(clear);
        const alpha = renderer.getClearAlpha();
        const autoClear = renderer.autoClear;
        renderer.setMRT(null);
        renderer.setRenderTarget(mirror);
        renderer.setClearColor(clear, 0);
        renderer.autoClear = true;
        reflectUniforms.clipY.value = y;
        holdShadows();
        try {
          ctx.models?.cullFor(cam);
          renderAsync(ctx.scene, cam);
        } finally {
          ctx.models?.cullFor(null);
          releaseShadows();
          reflectUniforms.clipY.value = -1e9;
          renderer.setClearColor(clear, alpha);
          renderer.autoClear = autoClear;
          renderer.setRenderTarget(target);
          renderer.setMRT(mrt);
        }
        stats.drawn++;
        stats.ms = performance.now() - t0;
      }
      reflectUniforms.on.value = 1;
      reflectUniforms.plane.value = y;
    },
    /**
     * For a warm (post.warm's `into`): the mirror's target, camera and the
     * objects it draws, so the mirror's pipelines (its own target's format
     * and outputs: not the frame's) are made ahead, not in the first frame
     * over a lake. Null while it is off. `reveal` shows every tagged object
     * for the moment the scene is walked (their culling off) and gives back
     * how to put them back.
     */
    warmInto() {
      if (!enabled) return null;
      tag();
      tagged = frame;
      if (!mirror) mirror = makeMirror(64, 64);
      mirrorCamera(ctx.camera.position.y - 0.01);
      const reveal = () => {
        const kept: [THREE.Object3D, boolean, boolean][] = [];
        ctx.scene.traverse((o) => {
          if (!o.layers.isEnabled(REFLECT_LAYER) || (o as THREE.Light).isLight) return;
          kept.push([o, o.frustumCulled, o.visible]);
          o.frustumCulled = false;
          // The models' draws are hidden while their lists were empty of late (models.ts): shown for the walk.
          if (o.userData.reflect === true) o.visible = true;
        });
        return () => kept.forEach(([o, f, vis]) => {
          o.frustumCulled = f;
          o.visible = vis;
        });
      };
      return { target: mirror, camera: cam as THREE.Camera, reveal };
    },
    /** For ?depurar: how often the mirror was drawn, its last CPU cost, the plane, what it draws. */
    debug: () => ({ built: REFLECT_BUILT, enabled, ...stats, size: mirror ? [mirror.width, mirror.height] : null, target: () => mirror, camera: cam }),
    dispose() {
      mirror?.dispose();
      mirror = null;
    },
  };
}

export type Reflections = ReturnType<typeof createReflections>;
