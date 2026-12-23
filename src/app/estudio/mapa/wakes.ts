// Wakes behind moving boats (roadmap row 32): two arms of foam spreading
// from the stern at the Kelvin angle (about 19.5° each side), broadening,
// thinning and gone after some twenty seconds, and the churned water
// straight behind the stern, from the boat's own recent track. (At first
// the track kept 5.6 s: behind a fishing boat at 2 m/s, a V 12 m long that
// no one saw.) It reads the boats among the map's copies (scene.ts
// pushModels) and draws their foam from straight above into a small picture
// of the water round the view (`wakeUniforms`), which the water's own shader
// reads as foam (webgpu/water.ts). So it lies on the waves, broken up and
// lit as their foam is. (It was a mesh of flat ribbons over the water: drawn
// before the water, it showed through it as cyan planks.) Nothing for a boat
// standing still, or one far from the camera.
import * as THREE from "three";
import type { WebGPURenderer } from "three/webgpu";
import { METER } from "./units";
import type { ModelInstance } from "./models";

// Until the first wake is drawn: no foam. Filtered as the picture is: the
// water's shader is made while this is in place, and with a nearest-filtered
// texture it would read every later picture texel by texel (the foam was squares).
const none = new THREE.DataTexture(new Uint8Array(4), 1, 1);
none.magFilter = none.minFilter = THREE.LinearFilter;
none.needsUpdate = true;
/** The picture of the foam (red: how much), and where it lies: x0, z0, size (world units), on (0/1). For the water's shader. */
export const wakeUniforms = {
  wakeMap: { value: none as THREE.Texture | null },
  wakeBox: { value: new THREE.Vector4(0, 0, 1, 0) },
};
/** Texels across the picture (one byte each). */
const PICTURE = 1024;

/** The boats that leave a wake, and their beam in metres. */
const BEAM: Record<string, number> = { "fishing-boat": 2.4, "merchant-ship": 7 };
/** Points of track kept per boat, one every STEP seconds: the wake's length in time. */
const POINTS = 24;
const STEP = 0.8;
/** Boats at most (the nearest), and how far from the eye (world units: 1 = 10 km). */
const MAX = 40;
const RANGE = 0.4;
/** tan(19.5°): how fast the arms spread for each metre the boat goes on. */
const KELVIN = 0.354;
/**
 * Under this speed (metres a second) a boat leaves no foam: a fishing boat
 * drifting over its nets at a few decimetres a second left two white
 * flakes behind it that read as litter, not a wake (seen off Capernaúm).
 * Rowing, sailing and the ships between the ports are well above it.
 */
const STILL = 0.8;

/**
 * How much foam across a ribbon (u) and along it (v): soft at both edges,
 * fading toward the tail. Near the stern the water is freshly churned:
 * full, and nearly to the edges. The water's shader breaks it into blotches.
 */
function foam() {
  const W = 32;
  const H = 64;
  const data = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W;
      const v = (y + 0.5) / H;
      // 0 at the stern, 1 a third of the way back.
      const fresh = 1 - Math.min(1, v / 0.33);
      const ease = fresh * fresh * (3 - 2 * fresh);
      const across = Math.pow(Math.sin(Math.PI * u), 1.5 - 1.1 * ease);
      // The first row is the ribbon's own end: none, so it has no straight edge there.
      const a = y === 0 ? 0 : across * Math.pow(1 - v, 1.3) * (0.7 + 0.3 * ease);
      const o = (y * W + x) * 4;
      data[o] = data[o + 1] = data[o + 2] = Math.round(Math.max(0, Math.min(1, a)) * 255);
      data[o + 3] = 255;
    }
  const t = new THREE.DataTexture(data, W, H);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

type Track ={ x: Float32Array; z: Float32Array; t: Float32Array; head: number; count: number; last: number };

export function createWakes() {
  // Three ribbons per boat (the two arms and the churned water straight
  // behind the stern), POINTS cross-sections each, two vertices a section.
  const RIBBONS = 3;
  const perBoat = RIBBONS * POINTS * 2;
  const position = new THREE.BufferAttribute(new Float32Array(MAX * perBoat * 3), 3);
  position.setUsage(THREE.DynamicDrawUsage);
  const index: number[] = [];
  for (let b = 0; b < MAX; b++)
    for (let arm = 0; arm < RIBBONS; arm++)
      for (let i = 0; i < POINTS - 1; i++) {
        const v = b * perBoat + arm * POINTS * 2 + i * 2;
        index.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
      }
  // Across each arm (u: inner edge to outer) and along it (v: the boat to the tail).
  const uv = new Float32Array(MAX * perBoat * 2);
  for (let b = 0; b < MAX; b++)
    for (let arm = 0; arm < RIBBONS; arm++)
      for (let i = 0; i < POINTS; i++)
        for (let e = 0; e < 2; e++) {
          const o = (b * perBoat + arm * POINTS * 2 + i * 2 + e) * 2;
          uv[o] = e;
          uv[o + 1] = i / (POINTS - 1);
        }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", position);
  geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.setDrawRange(0, 0);
  // Where ribbons cross, the thicker foam (not their sum). Both sides: which one is up depends on the turn.
  const material = new THREE.MeshBasicMaterial({ map: foam(), blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, depthWrite: false, depthTest: false, side: THREE.DoubleSide, fog: false });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.name = "wakes";
  // Drawn alone, from straight above, into the picture.
  const above = new THREE.Scene();
  above.add(mesh);
  const eyeDown = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
  // North (−z) up: the picture's first row is its north edge, as z grows.
  eyeDown.position.set(0, 1, 0);
  eyeDown.up.set(0, 0, -1);
  eyeDown.lookAt(0, 0, 0);
  let target: THREE.RenderTarget | null = null;
  const clear = new THREE.Color();
  // The picture's middle (world x, z) and size: the vertices are measured from it.
  let cx = 0;
  let cz = 0;
  let size = 0.03;

  let boats: ModelInstance[] = [];
  // The travellers' ships, which come and go as the camera moves (webgpu/models.ts setLoose).
  let looseBoats: ModelInstance[] = [];
  const tracks = new WeakMap<ModelInstance, Track>();
  const near: ModelInstance[] = [];
  // Scratch: one boat's track, newest first.
  const px = new Float64Array(POINTS);
  const pz = new Float64Array(POINTS);
  const pt = new Float64Array(POINTS);

  const trackOf = (b: ModelInstance) => {
    let t = tracks.get(b);
    if (!t) tracks.set(b, (t = { x: new Float32Array(POINTS), z: new Float32Array(POINTS), t: new Float32Array(POINTS), head: 0, count: 0, last: -Infinity }));
    return t;
  };

  return {
    /** The map's copies changed: the boats among them. */
    setCopies(list: ModelInstance[]) {
      boats = list.filter((i) => BEAM[i.model] != null);
    },
    /** The loose copies alone. */
    setLoose(list: ModelInstance[]) {
      looseBoats = list.filter((i) => BEAM[i.model] != null);
    },
    /** As setCopies, a stretch of the list a step (frameWork.ts; the boats tracked stay until the last). */
    *setCopiesSteps(list: ModelInstance[], chunk = 40000): Generator<unknown, void, undefined> {
      const next: ModelInstance[] = [];
      for (let j = 0; j < list.length; j++) {
        if (BEAM[list[j].model] != null) next.push(list[j]);
        if (j % chunk === chunk - 1) yield "wakes list";
      }
      boats = next;
    },
    /**
     * Each frame: tracks the boats and lays the foam along their tracks
     * (seconds below 0: none). `look`: where the camera looks (the picture is
     * round it). True when there is foam to draw.
     */
    update(eye: THREE.Vector3, look: THREE.Vector3, seconds: number) {
      // Life off, or far out: no foam.
      if (seconds < 0) {
        const was = mesh.visible;
        mesh.visible = false;
        wakeUniforms.wakeBox.value.w = 0;
        return was;
      }
      // The picture: about as wide as the view, 300 m at least (0.3 m a
      // texel), its size in doublings and its middle on its own texels, so
      // the foam doesn't crawl as the camera moves.
      size = 0.03 * 2 ** Math.max(0, Math.ceil(Math.log2((eye.distanceTo(look) * 3) / 0.03)));
      const texel = size / PICTURE;
      cx = Math.round(look.x / texel) * texel;
      cz = Math.round(look.z / texel) * texel;
      near.length = 0;
      for (const list of [boats, looseBoats]) for (const b of list) if (b.visible !== false && Math.hypot(b.position.x - eye.x, b.position.z - eye.z) < RANGE) near.push(b);
      if (near.length > MAX) near.sort((a, b) => Math.hypot(a.position.x - eye.x, a.position.z - eye.z) - Math.hypot(b.position.x - eye.x, b.position.z - eye.z));
      const a = position.array as Float32Array;
      let n = 0;
      for (const b of near) {
        if (n >= MAX) break;
        const tr = trackOf(b);
        const { x, z } = b.position;
        // A new point of track every STEP seconds; a jump (a story seeking, a
        // copy reused) starts the track again.
        if (seconds - tr.last >= STEP || seconds < tr.last) {
          const prev = (tr.head + POINTS - 1) % POINTS;
          if (tr.count && (Math.hypot(x - tr.x[prev], z - tr.z[prev]) > 40 * METER || seconds < tr.last)) tr.count = 0;
          tr.x[tr.head] = x;
          tr.z[tr.head] = z;
          tr.t[tr.head] = seconds;
          tr.head = (tr.head + 1) % POINTS;
          tr.count = Math.min(POINTS, tr.count + 1);
          tr.last = seconds;
        }
        if (tr.count < 3) continue;
        const beam = BEAM[b.model] * b.scale;
        const base = n * perBoat * 3;
        let any = false;
        // The track from the boat (where it is now) back to the oldest point.
        // A point stored this very frame is where the boat is: skipped.
        const skip = seconds - tr.t[(tr.head - 1 + POINTS) % POINTS] < 0.05 ? 1 : 0;
        const m = Math.min(POINTS, tr.count + 1 - skip);
        px[0] = x;
        pz[0] = z;
        pt[0] = seconds;
        for (let i = 1; i < m; i++) {
          const k = (tr.head - i - skip + POINTS * 2) % POINTS;
          px[i] = tr.x[k];
          pz[i] = tr.z[k];
          pt[i] = tr.t[k];
        }
        for (let arm = 0; arm < RIBBONS; arm++) {
          const side = arm === 0 ? -1 : 1;
          const middle = arm === 2;
          let dist = 0;
          for (let i = 0; i < POINTS; i++) {
            const j = Math.min(i, m - 1);
            // The way the boat went there: from this point to the newer one.
            const j0 = Math.max(1, j);
            let dx = px[j0 - 1] - px[j0];
            let dz = pz[j0 - 1] - pz[j0];
            const len = Math.hypot(dx, dz);
            if (len > 1e-9) {
              dx /= len;
              dz /= len;
            }
            const dt = pt[j0 - 1] - pt[j0];
            const speed = dt > 0 ? len / METER / dt : 0;
            if (i > 0 && i < m) dist += len / METER;
            // Spread with the way gone; thinner with age; none where it stood still.
            const life = i >= m ? 0 : Math.max(0, 1 - (seconds - pt[j]) / (POINTS * STEP));
            // The arms: their inner edge on the Kelvin line. The middle: the
            // stern's churned water, as wide as the boat, slowly widening.
            const half = beam * 0.5 + dist * 0.06;
            const spread = middle ? -half : beam * 0.2 + dist * KELVIN;
            // The arms broaden as they age, the foam spreading.
            const width = speed > STILL ? (middle ? 2 * half : (0.5 + beam * 0.3 + dist * 0.1) * life) : 0;
            if (width > 0) any = true;
            // Sideways: (dz, −dx) is to the boat's right.
            const sx = dz * side;
            const sz = -dx * side;
            const o = base + (arm * POINTS + i) * 6;
            const inner = spread * METER;
            const outer = (spread + width) * METER;
            // The track is the boat's middle: the foam starts behind its stern.
            const back = beam * 1.2 * METER;
            a[o] = px[j] - cx + sx * inner - dx * back;
            a[o + 1] = 0;
            a[o + 2] = pz[j] - cz + sz * inner - dz * back;
            a[o + 3] = px[j] - cx + sx * outer - dx * back;
            a[o + 4] = 0;
            a[o + 5] = pz[j] - cz + sz * outer - dz * back;
          }
        }
        if (any) n++;
      }
      geometry.setDrawRange(0, n * RIBBONS * (POINTS - 1) * 6);
      if (n) {
        position.clearUpdateRanges();
        position.addUpdateRange(0, n * perBoat * 3);
        position.needsUpdate = true;
      }
      mesh.visible = n > 0;
      if (!n) wakeUniforms.wakeBox.value.w = 0;
      return n > 0;
    },
    /** Before the frame is drawn: the foam into its picture (nothing to do while no boat leaves any). */
    draw(renderer: WebGPURenderer) {
      if (!mesh.visible) return;
      if (!target) {
        target = new THREE.RenderTarget(PICTURE, PICTURE, { format: THREE.RedFormat, depthBuffer: false });
        wakeUniforms.wakeMap.value = target.texture;
      }
      eyeDown.right = eyeDown.top = size / 2;
      eyeDown.left = eyeDown.bottom = -size / 2;
      eyeDown.updateProjectionMatrix();
      const before = renderer.getRenderTarget();
      const mrt = renderer.getMRT();
      renderer.getClearColor(clear);
      const alpha = renderer.getClearAlpha();
      const autoClear = renderer.autoClear;
      renderer.setMRT(null);
      renderer.setRenderTarget(target);
      renderer.setClearColor(0x000000, 0);
      renderer.autoClear = true;
      renderer.render(above, eyeDown);
      renderer.setClearColor(clear, alpha);
      renderer.autoClear = autoClear;
      renderer.setRenderTarget(before);
      renderer.setMRT(mrt);
      wakeUniforms.wakeBox.value.set(cx - size / 2, cz - size / 2, size, 1);
    },
    /** ?depurar: whether foam is drawn, how many indices, and its first vertex (world units from the picture's middle). */
    report: () => ({ visible: mesh.visible, indices: geometry.drawRange.count, first: Array.from((position.array as Float32Array).slice(0, 3)) }),
    /** ?depurar: the boats near the eye and their speed (m/s) over the last two points of track, to find one under way. */
    boats: () =>
      near.map((b) => {
        const tr = tracks.get(b);
        let speed = 0;
        if (tr && tr.count > 1) {
          const i = (tr.head + POINTS - 1) % POINTS;
          const j = (tr.head + POINTS - 2) % POINTS;
          speed = Math.hypot(tr.x[i] - tr.x[j], tr.z[i] - tr.z[j]) / METER / Math.max(1e-3, tr.t[i] - tr.t[j]);
        }
        return { model: b.model, speed, inst: b };
      }),
    dispose() {
      geometry.dispose();
      target?.dispose();
      wakeUniforms.wakeMap.value = none;
      wakeUniforms.wakeBox.value.w = 0;
      material.map?.dispose();
      material.dispose();
    },
  };
}
