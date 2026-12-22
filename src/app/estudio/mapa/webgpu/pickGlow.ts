// The glow on what is picked on the map (inspect.ts): the building or person
// under the pointer, and the one whose card is open.
//
// The picked copy alone is drawn into a small mask, with its own model and
// pose; a card in the scene then paints from it a glow round the silhouette,
// brighter at the edge and thinning outward, and a rim light on the faces
// that turn away. Drawn from the mask, not as a shell of swollen faces, the
// outline has no gaps at the corners of houses. Costs one small pass, only
// while something is picked.
import * as THREE from "three/webgpu";
import { abs, dot, float, max, normalView, positionViewDirection, screenUV, smoothstep, texture, uniform, vec2, vec4 } from "three/tsl";
import type { ModelInstance } from "../models";
import type { AnimData } from "../animation";
import { asyncDraws } from "./asyncPipelines";

// Typed loosely: TSL's node types don't follow chained calls well.
type N = any;

export type GlowRole = "chosen" | "hover";
/** What glows: a model's copy, or a shape of its own (a great building, a pool); `box` is its room. */
export type GlowThing = {
  box: { x: number; y: number; z: number; hw: number; h: number; hd: number; yaw: number };
  inst?: ModelInstance;
  /** In its own units, at the box's place and turn; `scale` to world units. None: the box itself. */
  shape?: { geometry: THREE.BufferGeometry; scale: number };
};

type Anim = { texture: THREE.DataTexture; data: AnimData; smooth: boolean } | null;
/** What models.ts gives of a copy: the parts of a loaded level, and the vertex stage that places it. */
export type PickedCopies = {
  group: THREE.Object3D;
  /** The buffers' generation: materials reading them are made anew when it changes. */
  generation: () => number;
  slotOf: (inst: ModelInstance) => number;
  parts: (inst: ModelInstance, level: number) => { geometry: THREE.BufferGeometry; source: THREE.Material; anim: Anim; draw: number }[] | null;
  place: (anim: Anim, slot: N) => N;
};

type Context = {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGPURenderer;
  copies: PickedCopies;
  requestRender: () => void;
  /** Compiles off the frame (scene.ts), for the view or into the mask. */
  warm: (object: THREE.Object3D, into?: { target: THREE.RenderTarget; camera: THREE.Camera; scene: THREE.Scene }) => Promise<unknown> | undefined;
};

/** How far the glow reaches from the silhouette, in CSS pixels: less round a small thing (a person far off), or it is all glow. */
const REACH = 9;
const REACH_SMALL = 4;
const COLOR = new THREE.Color(0xffa51f);
/** Seconds for it to come up. */
const RISE = 0.25;

export function createPickGlow(ctx: Context) {
  const { camera, renderer, copies } = ctx;
  // Red: the chosen thing's shape; green: the hovered one's; blue: the rim.
  const mask = new THREE.RenderTarget(64, 64, { depthBuffer: true, samples: 0 });
  mask.texture.minFilter = mask.texture.magFilter = THREE.LinearFilter;
  mask.texture.generateMipmaps = false;
  const maskScene = new THREE.Scene();
  const draw = asyncDraws(renderer, (ro) => ro.scene === maskScene, ctx.requestRender);

  // --- The mask's materials ------------------------------------------------------
  const materials = new Map<string, THREE.MeshBasicNodeMaterial>();
  const ids = new WeakMap<object, number>();
  let nextId = 0;
  const idOf = (o: object | null | undefined) => {
    if (!o) return "-";
    let id = ids.get(o);
    if (id === undefined) ids.set(o, (id = nextId++));
    return String(id);
  };
  let generation = -1;
  const materialFor = (anim: Anim, source: THREE.Material | null, placed: boolean) => {
    // Leaves and cloth are cut out by their picture; the rest needs none.
    const cut = source && source.alphaTest > 0 ? (source as THREE.MeshStandardMaterial).map : null;
    const key = `${placed}|${idOf(anim?.texture)}|${anim?.smooth}|${idOf(cut)}`;
    let m = materials.get(key);
    if (m) return m;
    m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, fog: false });
    if (placed) {
      const slot: N = uniform(0, "uint").onObjectUpdate(({ object }: N) => object.userData.slot);
      m.positionNode = copies.place(anim, slot);
    }
    if (cut) m.maskNode = (texture(cut) as N).a.greaterThan(source!.alphaTest);
    const hover: N = uniform(0).onObjectUpdate(({ object }: N) => (object.userData.role === "hover" ? 1 : 0));
    const rim: N = float(1).sub(abs(dot(normalView as N, positionViewDirection as N))).clamp(0, 1).pow(2);
    m.outputNode = vec4(hover.oneMinus(), hover, rim, 1);
    materials.set(key, m);
    return m;
  };

  // --- The card that paints it -----------------------------------------------------
  const texel: N = uniform(new THREE.Vector2());
  const plane = new THREE.PlaneGeometry(2, 2);
  const cardMaterial = (role: GlowRole, strength: N, reach: N, through: boolean) => {
    const at = (offset: N | null): N => {
      const s: N = (texture(mask.texture, offset ? (screenUV as N).add(offset) : screenUV) as N).level(0);
      return role === "hover" ? s.g : s.r;
    };
    const here: N = at(null).toVar();
    // Two rings of samples: how much of the shape is about this pixel.
    let wide: N = float(0);
    let tight: N = float(0);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const b = a + Math.PI / 8;
      wide = wide.add(at(texel.mul(vec2(Math.cos(a), Math.sin(a)).mul(reach))));
      tight = tight.add(at(texel.mul(vec2(Math.cos(b), Math.sin(b)).mul(reach.mul(0.35)))));
    }
    const w: N = wide.div(8).toVar();
    const t: N = tight.div(8).toVar();
    const outer: N = here.oneMinus().mul(smoothstep(0, 0.45, w).mul(0.5).add(smoothstep(0, 0.4, t).mul(0.5)));
    const inner: N = here.mul(t.oneMinus().mul(1.1).add(w.oneMinus().mul(0.35)));
    const rim: N = here.mul((texture(mask.texture, screenUV) as N).level(0).b).mul(0.45);
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: !through, fog: false });
    m.colorNode = uniform(COLOR.clone().multiplyScalar(1.6));
    m.opacityNode = max(outer, inner.add(rim).add(here.mul(0.08))).clamp(0, 1).mul(strength).mul(through ? 0.25 : 1);
    return m;
  };
  const cards = new THREE.Group();
  ctx.scene.add(cards);

  type Slot = { thing: GlowThing | null; key: string; meshes: THREE.Mesh[]; ready: boolean; since: number; strength: N; reach: N; full: number; card: THREE.Group };
  const makeSlot = (role: GlowRole, full: number): Slot => {
    const strength: N = uniform(0);
    const reach: N = uniform(REACH);
    const card = new THREE.Group();
    // Whole where nothing stands in front of it, faint through what does.
    for (const through of [true, false]) {
      const mesh = new THREE.Mesh(plane, cardMaterial(role, strength, reach, through));
      mesh.renderOrder = 10;
      mesh.frustumCulled = false;
      card.add(mesh);
    }
    card.visible = false;
    cards.add(card);
    return { thing: null, key: "", meshes: [], ready: false, since: 0, strength, reach, full, card };
  };
  const slots: Record<GlowRole, Slot> = { chosen: makeSlot("chosen", 1), hover: makeSlot("hover", 0.6) };

  const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const eye = new THREE.Vector3();
  const middle = new THREE.Vector3();
  const heightPx = () => renderer.domElement.clientHeight || 1;
  const pixelsAt = (d: number) => heightPx() / (2 * Math.tan((camera.fov * Math.PI) / 360) * Math.max(1e-9, d));

  // The meshes for a thing: its model's parts at the detail its size on
  // screen asks for, or its own shape.
  let warmedCards = false;
  const build = (role: GlowRole) => {
    const s = slots[role];
    const thing = s.thing!;
    const b = thing.box;
    const tall = Math.max(b.h, b.hw * 2, b.hd * 2) * pixelsAt(eye.distanceTo(middle.set(b.x, b.y, b.z)));
    const level = tall > 260 ? 0 : tall > 90 ? 1 : 2;
    const parts = thing.inst && copies.slotOf(thing.inst) >= 0 ? copies.parts(thing.inst, level) : null;
    const key = `${generation}|${parts ? parts.map((p) => p.draw).join(",") : thing.shape ? idOf(thing.shape.geometry) : "box"}`;
    if (key === s.key) return;
    s.key = key;
    s.ready = false;
    maskScene.remove(...s.meshes);
    s.meshes = (parts ?? [null]).map((p) => {
      const mesh = p ? new THREE.Mesh(p.geometry, materialFor(p.anim, p.source, true)) : new THREE.Mesh(thing.shape?.geometry ?? box, materialFor(null, null, false));
      mesh.frustumCulled = false;
      mesh.matrixAutoUpdate = false;
      mesh.userData = { role, draw: p?.draw, slot: 0, placed: !!p };
      return mesh;
    });
    const holder = new THREE.Group();
    holder.children = s.meshes;
    const jobs = [ctx.warm(holder, { target: mask, camera, scene: maskScene })];
    if (!warmedCards) {
      warmedCards = true;
      const flat = new THREE.Group();
      flat.children = Object.values(slots).flatMap((x) => x.card.children);
      jobs.push(ctx.warm(flat));
    }
    void Promise.all(jobs)
      .catch(() => {})
      .then(() => {
        if (s.key !== key || !s.thing) return;
        maskScene.add(...s.meshes);
        s.ready = true;
        ctx.requestRender();
      });
  };
  const drop = (s: Slot) => {
    if (s.meshes.length) maskScene.remove(...s.meshes);
    s.meshes = [];
    s.key = "";
    s.ready = false;
    s.card.visible = false;
    s.strength.value = 0;
  };

  const size = new THREE.Vector2();
  const clear = new THREE.Color();
  const stats = { draws: 0, ms: 0 };
  return {
    /** What glows in a role from the next frame on (null: nothing). Called every frame: only a change costs. */
    set(role: GlowRole, thing: GlowThing | null, same: boolean) {
      const s = slots[role];
      if (!thing) {
        if (!s.thing) return;
        s.thing = null;
        drop(s);
        ctx.requestRender();
        return;
      }
      if (!same || !s.thing) {
        s.since = performance.now();
        s.strength.value = 0;
        ctx.requestRender();
      }
      s.thing = thing;
    },
    /** Before the frame is drawn: the mask of what glows. */
    render() {
      stats.draws = 0;
      if (!slots.chosen.thing && !slots.hover.thing) return;
      const t0 = performance.now();
      camera.getWorldPosition(eye);
      if (generation !== copies.generation()) {
        generation = copies.generation();
        for (const m of materials.values()) m.dispose();
        materials.clear();
      }
      let any = false;
      for (const role of ["chosen", "hover"] as const) {
        const s = slots[role];
        if (!s.thing) continue;
        build(role);
        const { box: b, inst, shape } = s.thing;
        const slot = inst ? copies.slotOf(inst) : -1;
        const hidden = inst?.visible === false;
        s.card.visible = s.ready && !hidden;
        for (const mesh of s.meshes) {
          mesh.visible = !hidden;
          if (mesh.userData.placed) {
            mesh.userData.slot = Math.max(0, slot);
            // The copies are placed from a point near the camera, where their group stands.
            mesh.matrix.copy(copies.group.matrixWorld);
          } else {
            mesh.matrix.makeRotationY(b.yaw).setPosition(b.x, b.y, b.z);
            if (shape) mesh.matrix.scale(middle.setScalar(shape.scale));
            else mesh.matrix.scale(middle.set(b.hw * 2, Math.max(b.h, 1e-6), b.hd * 2));
          }
        }
        if (!s.card.visible) continue;
        any = true;
        const k = Math.min(1, (performance.now() - s.since) / 1000 / RISE);
        s.strength.value = s.full * k * (2 - k);
        if (k < 1) ctx.requestRender();
        // The card faces the camera just in front of the thing, so what
        // stands before it hides the glow and the ground under it does not.
        middle.set(b.x, b.y + b.h / 2, b.z);
        const d = Math.max(1e-9, eye.distanceTo(middle));
        const r = Math.hypot(b.hw, b.h / 2, b.hd);
        s.reach.value = THREE.MathUtils.clamp(r * 2 * pixelsAt(d) * 0.06, REACH_SMALL, REACH);
        s.card.position.copy(middle).lerp(eye, Math.min(r / d, 0.8));
        s.card.quaternion.copy(camera.quaternion);
        s.card.scale.setScalar(r + (REACH * 2) / pixelsAt(d));
      }
      cards.updateMatrixWorld(true);
      if (!any) return;
      const { clientWidth: w, clientHeight: h } = renderer.domElement;
      const k = Math.min(1, renderer.getPixelRatio());
      size.set(Math.max(64, Math.round(w * k)), Math.max(64, Math.round(h * k)));
      if (mask.width !== size.x || mask.height !== size.y) mask.setSize(size.x, size.y);
      texel.value.set(1 / Math.max(1, w), 1 / Math.max(1, h));
      const target = renderer.getRenderTarget();
      const mrt = renderer.getMRT();
      renderer.getClearColor(clear as never);
      const alpha = renderer.getClearAlpha();
      const autoClear = renderer.autoClear;
      renderer.setMRT(null);
      renderer.setRenderTarget(mask);
      renderer.setClearColor(0x000000, 0);
      renderer.autoClear = true;
      try {
        draw(() => renderer.render(maskScene, camera));
      } finally {
        renderer.setClearColor(clear, alpha);
        renderer.autoClear = autoClear;
        renderer.setRenderTarget(target);
        renderer.setMRT(mrt);
      }
      stats.draws = maskScene.children.length;
      stats.ms = performance.now() - t0;
    },
    /** For ?depurar. */
    debug: () => ({ ...stats, size: [mask.width, mask.height], chosen: slots.chosen.key, hover: slots.hover.key, ready: [slots.chosen.ready, slots.hover.ready], mask }),
    dispose() {
      ctx.scene.remove(cards);
      for (const s of Object.values(slots)) for (const c of s.card.children) ((c as THREE.Mesh).material as THREE.Material).dispose();
      for (const m of materials.values()) m.dispose();
      plane.dispose();
      box.dispose();
      mask.dispose();
    },
  };
}
export type PickGlow = ReturnType<typeof createPickGlow>;
