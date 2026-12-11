// Wakes behind moving boats (roadmap row 32): two arms of foam spreading
// from the stern at the Kelvin angle (about 19.5° each side), narrowing and
// gone after a few seconds, from the boat's own recent track. Self-contained:
// it reads the boats among the map's copies (scene.ts pushModels) and draws
// one small mesh, on either renderer, just over the water where the boat
// floats. Nothing for a boat standing still, or one far from the camera.
import * as THREE from "three";
import { METER } from "./units";
import type { ModelInstance } from "./models";

/** The boats that leave a wake, and their beam in metres. */
const BEAM: Record<string, number> = { "fishing-boat": 2.4, "merchant-ship": 7 };
/** Points of track kept per boat, one every STEP seconds: the wake's length in time. */
const POINTS = 16;
const STEP = 0.35;
/** Boats at most (the nearest), and how far from the eye (world units: 1 = 10 km). */
const MAX = 40;
const RANGE = 0.4;
/** tan(19.5°): how fast the arms spread for each metre the boat goes on. */
const KELVIN = 0.354;
/** Under this speed (metres a second) a boat leaves no new foam. */
const STILL = 0.15;

type Track = { x: Float32Array; z: Float32Array; t: Float32Array; head: number; count: number; last: number };

export function createWakes(scene: THREE.Scene) {
  // Two arms per boat, POINTS cross-sections each, two vertices a section.
  const perBoat = 2 * POINTS * 2;
  const position = new THREE.BufferAttribute(new Float32Array(MAX * perBoat * 3), 3);
  position.setUsage(THREE.DynamicDrawUsage);
  const index: number[] = [];
  for (let b = 0; b < MAX; b++)
    for (let arm = 0; arm < 2; arm++)
      for (let i = 0; i < POINTS - 1; i++) {
        const v = b * perBoat + arm * POINTS * 2 + i * 2;
        index.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
      }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", position);
  geometry.setIndex(index);
  geometry.setDrawRange(0, 0);
  const material = new THREE.MeshBasicMaterial({ color: "#f2f6f4", transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, fog: true });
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
        const m = Math.min(POINTS, tr.count + 1);
        px[0] = x;
        pz[0] = z;
        pt[0] = seconds;
        for (let i = 1; i < m; i++) {
          const k = (tr.head - i + POINTS * 2) % POINTS;
          px[i] = tr.x[k];
          pz[i] = tr.z[k];
          pt[i] = tr.t[k];
        }
        for (let arm = 0; arm < 2; arm++) {
          const side = arm ? 1 : -1;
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
            const spread = beam * 0.45 + dist * KELVIN;
            const life = i >= m ? 0 : Math.max(0, 1 - (seconds - pt[j]) / (POINTS * STEP));
            const width = speed > STILL ? (0.5 + beam * 0.25) * life : 0;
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
      geometry.setDrawRange(0, n * 2 * (POINTS - 1) * 6);
      if (n) {
        position.clearUpdateRanges();
        position.addUpdateRange(0, n * perBoat * 3);
        position.needsUpdate = true;
      }
      mesh.visible = n > 0;
      return n > 0;
    },
    dispose() {
      scene.remove(mesh);
      geometry.dispose();
      material.dispose();
    },
  };
}
