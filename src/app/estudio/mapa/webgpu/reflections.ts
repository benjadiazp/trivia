// The water's reflections of the land and the buildings (row 48, «Reflejos»,
// `?reflejos=0|1`; WebGPU only).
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
import { renderGroup, screenUV, texture, uniform, vec2 } from "three/tsl";
import { currentGraphics } from "../graphics";
import type { N } from "./common";

/** The layer the mirror draws: objects whose material has `userData.reflect` join it. */
export const REFLECT_LAYER = 5;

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
  const stats = { drawn: 0, skipped: 0, ms: 0, plane: NaN, objects: 0 };

  // Objects come and go (tiles, towns): the tagged ones join the mirror's layer now and then.
  const tag = () => {
    let k = 0;
    ctx.scene.traverse((o) => {
      // The lights too: a camera sees only the lights on its layers (else the masonry would draw unlit).
      if ((o as THREE.Light).isLight) o.layers.enable(REFLECT_LAYER);
      const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      if (!m || Array.isArray(m)) return;
      if (m.userData?.reflect) {
        o.layers.enable(REFLECT_LAYER);
        k++;
      }
    });
    stats.objects = k;
  };

  const v = new THREE.Vector3();
  const fwd = new THREE.Vector3();
  const up = new THREE.Vector3();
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
        if (!mirror) {
          mirror = new THREE.RenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: true });
          mirror.texture.minFilter = mirror.texture.magFilter = THREE.LinearFilter;
          mirror.texture.generateMipmaps = false;
        } else if (mirror.width !== w || mirror.height !== h) mirror.setSize(w, h);

        // The camera mirrored in the plane y (as ReflectorNode builds it: looking
        // at the mirrored target, so the picture comes out mirrored across).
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
        try {
          renderer.render(ctx.scene, cam);
        } finally {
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
    /** For ?depurar: how often the mirror was drawn, its last CPU cost, the plane, what it draws. */
    debug: () => ({ built: REFLECT_BUILT, enabled, ...stats, size: mirror ? [mirror.width, mirror.height] : null, target: () => mirror, camera: cam }),
    dispose() {
      mirror?.dispose();
      mirror = null;
    },
  };
}

export type Reflections = ReturnType<typeof createReflections>;
