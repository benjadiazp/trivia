// Wakes behind moving boats (roadmap row 32): two arms of foam spreading
// from the stern at the Kelvin angle (about 19.5° each side), broadening,
// thinning and gone after some twenty seconds, and the churned water
// straight behind the stern, from the boat's own recent track. (At first
// the track kept 5.6 s: behind a fishing boat at 2 m/s, a V 12 m long that
// no one saw.) Self-contained:
// it reads the boats among the map's copies (scene.ts pushModels) and draws
// one small mesh, on either renderer, just over the water where the boat
// floats. Nothing for a boat standing still, or one far from the camera.
import * as THREE from "three";
import { METER } from "./units";
import type { ModelInstance } from "./models";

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
 * The foam's look: white, its alpha soft at both edges of an arm (u), fading
 * toward the tail (v), broken into streaks along it, so the arms read as
 * churned water rather than flat shapes. Near the stern the water is
 * freshly churned: solid white, full across, the streaks only opening
 * further back (it read as thin grey lace from the first metre).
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
      const streak = 0.6 + 0.4 * Math.sin(u * 23 + Math.sin(v * 9) * 2) * Math.sin(v * 31 + u * 7);
      const a = Math.min(1, across * Math.pow(1 - v, 1.3) * (streak + (1 - streak) * ease) * (1 + 0.6 * ease));
      const o = (y * W + x) * 4;
      data[o] = data[o + 1] = data[o + 2] = 255;
      data[o + 3] = Math.round(Math.max(0, Math.min(1, a)) * 255);
    }
  const t = new THREE.DataTexture(data, W, H);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

type Track ={ x: Float32Array; z: Float32Array; t: Float32Array; head: number; count: number; last: number };

export function createWakes(scene: THREE.Scene) {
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
  const material = new THREE.MeshBasicMaterial({ map: foam(), color: "#fbfdfc", transparent: true, opacity: 1, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, fog: true });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  mesh.name = "wakes";
  scene.add(mesh);

  let boats: ModelInstance[] = [];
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
    mesh,
    /** The map's copies changed: the boats among them. */
    setCopies(list: ModelInstance[]) {
      boats = list.filter((i) => BEAM[i.model] != null);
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
    /** Each frame: tracks the boats and lays the foam along their tracks (seconds below 0: none). True when there is foam to draw. */
    update(eye: THREE.Vector3, seconds: number) {
      // Life off, or far out: no foam.
      if (seconds < 0) {
        const was = mesh.visible;
        mesh.visible = false;
        return was;
      }
      near.length = 0;
      for (const b of boats) if (b.visible !== false && Math.hypot(b.position.x - eye.x, b.position.z - eye.z) < RANGE) near.push(b);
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
        const y = b.position.y + 0.12 * METER;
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
            const spread = middle ? -half : beam * 0.45 + dist * KELVIN;
            // The arms broaden as they age, the foam spreading.
            const width = speed > STILL ? (middle ? 2 * half : (1.2 + beam * 0.5 + dist * 0.1) * life) : 0;
            if (width > 0) any = true;
            // Sideways: (dz, −dx) is to the boat's right.
            const sx = dz * side;
            const sz = -dx * side;
            const o = base + (arm * POINTS + i) * 6;
            const inner = spread * METER;
            const outer = (spread + width) * METER;
            // The track is the boat's middle: the foam starts behind its stern.
            const back = beam * 1.2 * METER;
            a[o] = px[j] + sx * inner - dx * back;
            a[o + 1] = y;
            a[o + 2] = pz[j] + sz * inner - dz * back;
            a[o + 3] = px[j] + sx * outer - dx * back;
            a[o + 4] = y;
            a[o + 5] = pz[j] + sz * outer - dz * back;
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
      return n > 0;
    },
    /** ?depurar: whether foam is drawn, how many indices, and its first vertex (world). */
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
      scene.remove(mesh);
      geometry.dispose();
      material.map?.dispose();
      material.dispose();
    },
  };
}
