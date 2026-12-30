// Wakes behind moving boats (roadmap row 32): from each boat's own recent
// track (some twenty seconds of it), a fan of waves inside the Kelvin angle
// (about 19.5° each side) and the churned water straight behind the stern. It
// reads the boats among the map's copies (scene.ts pushModels) and draws them
// from straight above into a small picture of the water round the view
// (`wakeUniforms`; what is drawn is worked out in webgpu/wakes.ts), which the
// water's own shader reads: its slopes lean by it and it foams
// (webgpu/water.ts). So the wake lies on the waves, lit as they are. Nothing for a boat standing
// still, or one far from the camera.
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
/** The picture of the wakes (red: how much foam, a little of it only smoothed water; green: how far the water is raised, metres), and where it lies: x0, z0, size (world units), on (0/1). For the water's shader. */
export const wakeUniforms = {
  wakeMap: { value: none as THREE.Texture | null },
  wakeBox: { value: new THREE.Vector4(0, 0, 1, 0) },
};
/** Texels across the picture (two half floats each: 4 MB, made with the first wake). */
export const PICTURE = 1024;

/** The boats that leave a wake, and their beam and length at the waterline in metres. */
const BEAM: Record<string, number> = { "fishing-boat": 2.4, "merchant-ship": 7 };
const LENGTH: Record<string, number> = { "fishing-boat": 7.4, "merchant-ship": 27 };
/** Points of track kept per boat, one every STEP seconds: the wake's length in time. */
const POINTS = 24;
const STEP = 0.8;
/** Boats at most (the nearest), and how far from the eye (world units: 1 = 10 km). */
const MAX = 40;
const RANGE = 0.4;
/** How fast the strip drawn on widens for each metre the boat goes on: a little over the waves' own tan(19.5°) = 0.354. */
const SPREAD = 0.44;
/** Half the strip's width at the bow, in beams: room for the rings the oars leave. */
const ROOM = 1.7;
/**
 * Under this speed (metres a second) a boat leaves no foam: a fishing boat
 * drifting over its nets at a few decimetres a second left two white
 * flakes behind it that read as litter, not a wake (seen off Capernaúm).
 * Rowing, sailing and the ships between the ports are well above it.
 */
const STILL = 0.8;

/**
 * The oars of a rowed boat, two a side (metres, the boat's own axes): where
 * along it they lie on the rail (their rowers sit on the thwarts just ahead:
 * rowing.ts), how far ahead of there a blade goes in (and behind it comes
 * out), how far out from the middle.
 */
export const OARS = { seats: [0.68, -1.42], reach: 0.8, out: 3.1 };
/**
 * The boats being rowed: the seconds a stroke takes, given by who draws the
 * oars (tales.ts), and where in the stroke they are (0 the blades go in, 1
 * again), given back from the way the boat has gone: the blades and the rings
 * they leave go by one clock.
 */
export const rowing = new WeakMap<ModelInstance, { seconds: number; stroke: number; at: number }>();

/** Boats already on their way when they appear (metres a second): the wake they would have left is laid behind them, straight astern. */
export const underWay = new WeakMap<ModelInstance, number>();

type Track = { x: Float32Array; z: Float32Array; t: Float32Array; head: number; count: number; last: number; way: number; pace: number };

/** `shade`: webgpu/wakes.ts wakeMaterial. */
export function createWakes(shade: { material: THREE.Material; texel: { value: number } }) {
  // One widening strip per boat, POINTS cross-sections, two vertices a section.
  const perBoat = POINTS * 2;
  const position = new THREE.BufferAttribute(new Float32Array(MAX * perBoat * 3), 3);
  position.setUsage(THREE.DynamicDrawUsage);
  // What the shader needs at each vertex (webgpu/wakes.ts).
  const wakeAt = new THREE.BufferAttribute(new Float32Array(MAX * perBoat * 4), 4);
  const wakeOf = new THREE.BufferAttribute(new Float32Array(MAX * perBoat * 4), 4);
  const wakeRow = new THREE.BufferAttribute(new Float32Array(MAX * perBoat), 1);
  wakeRow.setUsage(THREE.DynamicDrawUsage);
  wakeAt.setUsage(THREE.DynamicDrawUsage);
  wakeOf.setUsage(THREE.DynamicDrawUsage);
  const index: number[] = [];
  for (let b = 0; b < MAX; b++)
    for (let i = 0; i < POINTS - 1; i++) {
      const v = b * perBoat + i * 2;
      index.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
    }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", position);
  geometry.setAttribute("wakeAt", wakeAt);
  geometry.setAttribute("wakeOf", wakeOf);
  geometry.setAttribute("wakeRow", wakeRow);
  geometry.setIndex(index);
  geometry.setDrawRange(0, 0);
  const material = shade.material;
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
    if (!t) tracks.set(b, (t = { x: new Float32Array(POINTS), z: new Float32Array(POINTS), t: new Float32Array(POINTS), head: 0, count: 0, last: -Infinity, way: 0, pace: 0 }));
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
      // The picture: about as wide as the view, 200 m at least (0.2 m a
      // texel), its size in doublings and its middle on its own texels, so
      // the foam doesn't crawl as the camera moves.
      size = 0.02 * 2 ** Math.max(0, Math.ceil(Math.log2((eye.distanceTo(look) * 3) / 0.02)));
      const texel = size / PICTURE;
      shade.texel.value = texel / METER;
      cx = Math.round(look.x / texel) * texel;
      cz = Math.round(look.z / texel) * texel;
      near.length = 0;
      for (const list of [boats, looseBoats]) for (const b of list) if (b.visible !== false && Math.hypot(b.position.x - eye.x, b.position.z - eye.z) < RANGE) near.push(b);
      if (near.length > MAX) near.sort((a, b) => Math.hypot(a.position.x - eye.x, a.position.z - eye.z) - Math.hypot(b.position.x - eye.x, b.position.z - eye.z));
      const a = position.array as Float32Array;
      const atA = wakeAt.array as Float32Array;
      const ofA = wakeOf.array as Float32Array;
      const rowA = wakeRow.array as Float32Array;
      let n = 0;
      for (const b of near) {
        if (n >= MAX) break;
        const tr = trackOf(b);
        const { x, z } = b.position;
        // A new point of track every STEP seconds; a jump (a story seeking, a
        // copy reused) starts the track again.
        if (seconds - tr.last >= STEP || seconds < tr.last) {
          const prev = (tr.head + POINTS - 1) % POINTS;
          // (A step played again puts its boat a few metres back: a track that
          // doubled on itself drew the arms as a net of crossed lines.)
          const astern = (x - tr.x[prev]) * Math.sin(b.yaw) + (z - tr.z[prev]) * Math.cos(b.yaw) < -2 * METER;
          const away = underWay.has(b) && seconds - tr.last > STEP * 3;
          if (tr.count && (astern || away || Math.hypot(x - tr.x[prev], z - tr.z[prev]) > 40 * METER || seconds < tr.last)) tr.count = 0;
          if (tr.count) tr.way += Math.hypot(x - tr.x[prev], z - tr.z[prev]) / METER;
          else {
            tr.way = tr.pace = 0;
            const v = underWay.get(b);
            if (v) {
              for (let i = 0; i < POINTS - 1; i++) {
                const ago = (POINTS - 1 - i) * STEP;
                tr.x[i] = x - Math.sin(b.yaw) * v * ago * METER;
                tr.z[i] = z - Math.cos(b.yaw) * v * ago * METER;
                tr.t[i] = seconds - ago;
              }
              tr.head = tr.count = POINTS - 1;
              tr.way = (POINTS - 1) * STEP * v;
            }
          }
          tr.x[tr.head] = x;
          tr.z[tr.head] = z;
          tr.t[tr.head] = seconds;
          tr.head = (tr.head + 1) % POINTS;
          tr.count = Math.min(POINTS, tr.count + 1);
          tr.last = seconds;
        }
        if (tr.count < 3) continue;
        const beam = BEAM[b.model] * b.scale;
        const hull = LENGTH[b.model] * b.scale;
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
        // One speed for the whole wake, eased (kept as it was once the boat
        // stops): its waves are as long as the speed makes them, and a
        // speed that wavered from point to point bent every crest.
        const back = Math.min(m - 1, 4);
        const mean = Math.hypot(px[0] - px[back], pz[0] - pz[back]) / METER / Math.max(1e-3, pt[0] - pt[back]);
        if (mean > STILL) tr.pace = tr.pace ? tr.pace + (mean - tr.pace) * 0.02 : mean;
        // How far the boat has come, to where it is now.
        const newest = (tr.head - 1 + POINTS) % POINTS;
        const way = tr.way + Math.hypot(x - tr.x[newest], z - tr.z[newest]) / METER;
        // The way a stroke takes them, kept once they row: changed on the way, the rings already left would move.
        const row = rowing.get(b);
        if (row && tr.pace > 0) {
          if (!row.stroke) row.stroke = Math.max(2.5, Math.min(9, tr.pace * row.seconds));
          row.at = (way / row.stroke) % 1;
        }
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
          const age = i >= m ? 1 : Math.min(1, (seconds - pt[j]) / (POINTS * STEP));
          const under = speed > STILL && tr.pace > 0 ? 1 : 0;
          if (under) any = true;
          // From the bow, where the fan starts: half a hull ahead of the boat's middle.
          const half = beam * ROOM + dist * SPREAD;
          const fore = hull * 0.5 * METER;
          for (let e = 0; e < 2; e++) {
            const across = e ? half : -half;
            const v = n * perBoat + i * 2 + e;
            // Sideways: (dz, −dx) is to the boat's right.
            a[v * 3] = px[j] - cx + dx * fore + dz * across * METER;
            a[v * 3 + 1] = 0;
            a[v * 3 + 2] = pz[j] - cz + dz * fore - dx * across * METER;
            atA[v * 4] = dist;
            atA[v * 4 + 1] = across;
            // (Never a large number: the grain is read at it. By whole strokes, or the oars' rings would jump.)
            atA[v * 4 + 2] = (way % (row?.stroke ? row.stroke * 400 : 4000)) - dist;
            atA[v * 4 + 3] = age;
            ofA[v * 4] = tr.pace;
            ofA[v * 4 + 1] = beam;
            ofA[v * 4 + 2] = hull;
            ofA[v * 4 + 3] = under;
            rowA[v] = row?.stroke ?? 0;
          }
        }
        if (any) n++;
      }
      geometry.setDrawRange(0, n * (POINTS - 1) * 6);
      if (n) {
        for (const at of [position, wakeAt, wakeOf, wakeRow]) {
          at.clearUpdateRanges();
          at.addUpdateRange(0, n * perBoat * at.itemSize);
          at.needsUpdate = true;
        }
      }
      mesh.visible = n > 0;
      if (!n) wakeUniforms.wakeBox.value.w = 0;
      return n > 0;
    },
    /** Before the frame is drawn: the foam into its picture (nothing to do while no boat leaves any). */
    draw(renderer: WebGPURenderer) {
      if (!mesh.visible) return;
      if (!target) {
        target = new THREE.RenderTarget(PICTURE, PICTURE, { format: THREE.RGFormat, type: THREE.HalfFloatType, depthBuffer: false });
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
      material.dispose();
    },
  };
}
