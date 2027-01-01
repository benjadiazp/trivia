// What came from the sky in a few accounts, over the people a tableau sets
// out (tableau.ts): the hail and fire on Egipto and the clear sky of Gosén
// (Éxodo 9:22-26, 33), the thunder and rain Samuel asked for at the wheat
// harvest (1 Samuel 12:16-18), the fire and sulphur on Sodoma and the smoke
// Abrahán saw (Génesis 19:24-28). The effect `{ type: "sign", scene }` goes
// beside the step's tableau and is measured in its metres.
//
// Everything seen is a function of the step's second, so a step that is
// paused or sought shows the same: flames, smoke, streaks and drops are
// pictures in one mesh each, laid out again every frame. Only the weather's
// own drops and the sounds need the step to play.
import * as THREE from "three";
import { texture, uv, vertexColor } from "three/tsl";
import type { StorySound } from "./ambience";
import { cloudPuff, tableauFrame } from "./tableau";
import { setCelestialOverride } from "./sky";
import { METER } from "./units";
import type { setWeatherStory } from "./weather";

export type SignScene = "hail" | "gosen" | "hailEnds" | "assembly" | "harvestThunder" | "rainEnds" | "plea" | "dawn" | "fireFalls" | "smokeFar";
type Sky = Parameters<typeof setWeatherStory>[0];
type LatLon = [number, number];

type Context = {
  scene: THREE.Scene;
  camera: THREE.Camera;
  project: (lat: number, lon: number) => [number, number];
  groundAt: (x: number, z: number) => number;
  standAt?: (x: number, z: number) => number;
  sound: (name: StorySound, volume?: number) => void;
  note?: (text: string | null) => void;
};

const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const smooth = THREE.MathUtils.smoothstep;
/** 0 to 1, the same for the same numbers. */
const hash = (i: number, k: number) => (((Math.sin(i * 127.1 + k * 311.7) * 43758.5453) % 1) + 1) % 1;

/** The cities of the District, about where the account puts them: near Sodoma, their own sites unknown (Perspicacia, «Sodoma»). */
const SODOMA: LatLon = [31.05, 35.45];
/** Where the plain burns: [east, south] of Sodoma in metres, and how big. */
const BURNING = [[0, 0, 1], [-1500, 900, 0.8], [-900, -1700, 0.75], [1100, -1500, 0.6], [900, 1500, 0.7], [-2700, -700, 0.6]];

/** Clear in the middle to nothing at the rim. */
export function softDot() {
  const N = 64;
  const data = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) {
    const r = Math.min(1, Math.hypot((i % N) - 31.5, Math.floor(i / N) - 31.5) / 31);
    data.set([255, 255, 255, 255 * (1 - r) ** 2 * (1 + 2 * r)], i * 4);
  }
  const map = new THREE.DataTexture(data, N, N);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}
/** A tongue of fire, or what falls with a tail: bright and wide low down (v near 0.2), drawn out to nothing above. */
export function tongue() {
  const [W, H] = [48, 128];
  const data = new Uint8Array(W * H * 4);
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const v = (j + 0.5) / H;
      const wide = v < 0.18 ? Math.sqrt(Math.max(0, 1 - ((0.18 - v) / 0.18) ** 2)) : (1 - (v - 0.18) / 0.82) ** 1.15;
      const u = Math.abs((i + 0.5) / W - 0.5 + 0.05 * Math.sin(v * 9) * v) * 2.15;
      const k = wide > 0.01 ? Math.max(0, 1 - u / wide) : 0;
      data.set([255, 255, 255, 255 * Math.min(1, k * 1.7) * (1 - v * 0.35)], (j * W + i) * 4);
    }
  const map = new THREE.DataTexture(data, W, H);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

/**
 * Many pictures that face the camera, in one draw. Laid out again each frame
 * in metres from an origin; the order they are put in is the order they are
 * drawn in. `light`: added to what is behind it; "covers": as bright, and
 * hiding it, for a fire against a bright sky (added, the two sum to white).
 */
export class Pictures {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private at: Float32Array;
  private tint: Float32Array;
  private n = 0;
  private right = new THREE.Vector3();
  private up = new THREE.Vector3();
  private a = new THREE.Vector3();
  private b = new THREE.Vector3();
  private eye = new THREE.Vector3();
  private max: number;
  private camera: THREE.Camera;
  constructor(max: number, map: THREE.Texture, light: boolean | "covers", order: number, camera: THREE.Camera) {
    this.max = max;
    this.camera = camera;
    this.at = new Float32Array(max * 12);
    this.tint = new Float32Array(max * 16);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(this.at, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("color", new THREE.BufferAttribute(this.tint, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(max * 8).map((_, i) => [0, 0, 1, 0, 1, 1, 0, 1][i % 8]), 2));
    g.setIndex(Array.from({ length: max * 6 }, (_, i) => Math.floor(i / 6) * 4 + [0, 1, 2, 0, 2, 3][i % 6]));
    const m = new THREE.MeshBasicMaterial({ map, vertexColors: true, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, forceSinglePass: true, blending: light === true ? THREE.AdditiveBlending : THREE.NormalBlending });
    // Marked for the bloom only as far as the picture itself is seen: one value
    // over its whole square made the sky behind it shine, a pale box over Sodoma.
    if (light) m.userData.glowNode = texture(map, uv()).a.mul(vertexColor().a).clamp(0, 1).mul(0.5);
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = order;
    this.mesh.scale.setScalar(METER);
    this.mesh.visible = false;
  }
  begin(origin: THREE.Vector3, metre = METER) {
    this.n = 0;
    this.mesh.scale.setScalar(metre);
    this.mesh.position.copy(origin);
    this.right.setFromMatrixColumn(this.camera.matrixWorld, 0);
    this.up.setFromMatrixColumn(this.camera.matrixWorld, 1);
    this.eye.setFromMatrixPosition(this.camera.matrixWorld).sub(origin).divideScalar(metre);
  }
  /** One at x, y, z (its middle), `w` by `h` metres, turned; along `axis` (unit) if given, else upright to the camera. */
  put(x: number, y: number, z: number, w: number, h: number, c: readonly number[], alpha: number, turn = 0, axis?: THREE.Vector3) {
    if (this.n >= this.max || alpha <= 0.003) return;
    const { a, b } = this;
    if (axis) {
      b.copy(axis);
      a.set(this.eye.x - x, this.eye.y - y, this.eye.z - z).cross(b).normalize();
    } else {
      const [s, k] = [Math.sin(turn), Math.cos(turn)];
      a.copy(this.right).multiplyScalar(k).addScaledVector(this.up, s);
      b.copy(this.up).multiplyScalar(k).addScaledVector(this.right, -s);
    }
    a.multiplyScalar(w / 2);
    b.multiplyScalar(h / 2);
    const p = this.n * 12;
    for (let i = 0; i < 4; i++) {
      const [u, v] = [i === 0 || i === 3 ? -1 : 1, i < 2 ? -1 : 1];
      this.at[p + i * 3] = x + a.x * u + b.x * v;
      this.at[p + i * 3 + 1] = y + a.y * u + b.y * v;
      this.at[p + i * 3 + 2] = z + a.z * u + b.z * v;
      this.tint.set([c[0], c[1], c[2], alpha], this.n * 16 + i * 4);
    }
    this.n++;
  }
  end() {
    const g = this.mesh.geometry;
    this.mesh.visible = this.n > 0;
    g.setDrawRange(0, this.n * 6);
    g.getAttribute("position").needsUpdate = g.getAttribute("color").needsUpdate = true;
  }
  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.map?.dispose();
    this.mesh.material.dispose();
  }
}

type Crop = "barley" | "flax" | "wheat";
/** A field set out in the tableau's metres: its middle, how wide and deep. */
type Field = { crop: Crop; x: number; z: number; w: number; d: number };
// Barley in the ear and flax in flower (Éxodo 9:31).
const EGYPT: Field[] = [{ crop: "barley", x: -7.2, z: 11, w: 11, d: 12 }, { crop: "flax", x: 7.2, z: 11, w: 11, d: 12 }];
const FIELDS: Partial<Record<SignScene, Field[]>> = {
  hail: EGYPT,
  hailEnds: EGYPT,
  gosen: [{ crop: "barley", x: -8.5, z: 9, w: 10, d: 11 }, { crop: "flax", x: 9, z: 10, w: 9, d: 11 }],
  assembly: [{ crop: "wheat", x: 0, z: 21, w: 30, d: 9 }],
  harvestThunder: [{ crop: "wheat", x: 0, z: 21, w: 30, d: 9 }],
  rainEnds: [{ crop: "wheat", x: 0, z: 21, w: 30, d: 9 }],
};
const LOOKS: Record<Crop, { tall: number; stem: string; low: string; ear: string; earLong: number; earWide: number }> = {
  barley: { tall: 0.95, stem: "#a9a24e", low: "#6f7f3a", ear: "#d3b765", earLong: 0.15, earWide: 0.028 },
  wheat: { tall: 1.05, stem: "#cda84e", low: "#a98a42", ear: "#e0b95a", earLong: 0.11, earWide: 0.03 },
  flax: { tall: 0.8, stem: "#6f9150", low: "#4d6f39", ear: "#6f8fe0", earLong: 0.035, earWide: 0.05 },
};
/** A tuft of six stalks with their ears or flowers, from y = 0. */
function tuft(crop: Crop) {
  const look = LOOKS[crop];
  const [stem, low, ear] = [look.stem, look.low, look.ear].map((c) => new THREE.Color(c));
  const pos: number[] = [];
  const col: number[] = [];
  const tri = (list: number[][], colours: THREE.Color[]) => list.forEach((p, i) => (pos.push(...p), col.push(...colours[i].toArray())));
  for (let i = 0; i < 6; i++) {
    const [x, z] = [(hash(i, 1) - 0.5) * 0.26, (hash(i, 2) - 0.5) * 0.26];
    const [lx, lz] = [(hash(i, 3) - 0.5) * 0.24, (hash(i, 4) - 0.5) * 0.24];
    const h = look.tall * (0.82 + 0.3 * hash(i, 5));
    const a = hash(i, 6) * Math.PI;
    const [cx, cz] = [Math.cos(a), Math.sin(a)];
    const w = 0.007;
    const top = [x + lx, h, z + lz];
    tri([[x - cx * w, 0, z - cz * w], [x + cx * w, 0, z + cz * w], top], [low, low, stem]);
    // Its ear bends over a little; a flower opens at the top.
    const [e, l] = [look.earWide / 2, look.earLong];
    const tip = [top[0] + lx * 0.35, h + l, top[2] + lz * 0.35];
    const mid = [(top[0] + tip[0]) / 2, h + l * 0.45, (top[2] + tip[2]) / 2];
    for (const [dx, dz] of [[cx, cz], [-cz, cx]]) {
      const [p, q] = [[mid[0] - dx * e, mid[1], mid[2] - dz * e], [mid[0] + dx * e, mid[1], mid[2] + dz * e]];
      tri([top, q, p, p, q, tip], Array(6).fill(ear));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  // Lit as the field, not as each blade.
  g.setAttribute("normal", new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  return g;
}

const FLAME = [1.5, 0.5, 0.09];
const HEART = [1.7, 1.15, 0.42];

export function createSigns(ctx: Context) {
  const group = new THREE.Group();
  group.visible = false;
  ctx.scene.add(group);
  const stand = (x: number, z: number) => ctx.standAt?.(x, z) ?? ctx.groundAt(x, z);
  const dark = new Pictures(420, cloudPuff(), false, 5, ctx.camera);
  const fire = new Pictures(1300, tongue(), true, 6, ctx.camera);
  const glow = new Pictures(140, softDot(), true, 7, ctx.camera);
  const drops = new Pictures(460, softDot(), false, 8, ctx.camera);
  const pictures = [dark, fire, glow, drops];
  group.add(...pictures.map((p) => p.mesh));

  const cropMaterial = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const TUFTS = 1900;
  const crops = new Map<Crop, THREE.InstancedMesh>();
  for (const crop of ["barley", "flax", "wheat"] as const) {
    const m = new THREE.InstancedMesh(tuft(crop), cropMaterial, TUFTS);
    m.frustumCulled = false;
    m.receiveShadow = true;
    m.visible = false;
    crops.set(crop, m);
    group.add(m);
  }
  const STONES = 1500;
  const stones = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshLambertMaterial({ color: "#eef4f7", emissive: "#5c6a72", emissiveIntensity: 0.35 }), STONES);
  stones.frustumCulled = false;
  stones.visible = false;
  stones.castShadow = stones.receiveShadow = true;
  group.add(stones);

  type Frame = ReturnType<typeof tableauFrame>;
  const [v, w, q, turn] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Quaternion(), new THREE.Quaternion()];
  const one = new THREE.Matrix4();
  const UP = new THREE.Vector3(0, 1, 0);
  /** What the fields and the hail on the ground were last laid for: they are left as they are till it changes. */
  let laid = "";
  /** The ground under a scene, so that they are laid again when a finer tile comes in. */
  const groundKey = (f: Frame) => [[0, 0], [-7, 11], [7, 11], [0, 21]].map(([x, z]) => Math.round(stand(...f.xz(x, z)) / METER * 20)).join();
  const layFields = (scene: SignScene, f: Frame, origin: THREE.Vector3, down: number) => {
    for (const m of crops.values()) m.visible = false;
    for (const field of FIELDS[scene] ?? []) {
      const m = crops.get(field.crop)!;
      m.visible = true;
      m.position.copy(origin);
      m.scale.setScalar(METER);
      const step = Math.sqrt((field.w * field.d) / TUFTS);
      const across = Math.floor(field.w / step);
      let n = 0;
      for (let i = 0; n < TUFTS; i++) {
        const [cx, cz] = [i % across, Math.floor(i / across)];
        if (cz * step > field.d) break;
        // In rows, a ragged edge.
        const x = field.x - field.w / 2 + (cx + 0.5 + (hash(i, 11) - 0.5) * 0.7) * step;
        const z = field.z - field.d / 2 + (cz + 0.5 + (hash(i, 12) - 0.5) * 0.9) * step;
        const rim = Math.min(field.w / 2 - Math.abs(x - field.x), field.d / 2 - Math.abs(z - field.z));
        if (rim < hash(i, 13) * 0.8) continue;
        const [wx, wz] = f.xz(x, z);
        // Beaten down one after another, some left broken halfway.
        const k = smooth(down, hash(i, 14) * 0.72, hash(i, 14) * 0.72 + 0.28);
        const lean = k * (1.05 + 0.42 * hash(i, 15)) + 0.09 * (hash(i, 16) - 0.5);
        const a = hash(i, 17) * 1.6 + 0.4;
        q.setFromAxisAngle(w.set(Math.cos(a), 0, Math.sin(a)), lean).multiply(turn.setFromAxisAngle(UP, hash(i, 18) * 6.28));
        const s = 0.86 + 0.28 * hash(i, 19);
        one.compose(v.set((wx - origin.x) / METER, (stand(wx, wz) - origin.y) / METER + 0.05 * k, (wz - origin.z) / METER), q, w.set(s, s * (1 - 0.35 * k), s));
        m.setMatrixAt(n++, one);
      }
      m.count = n;
      m.instanceMatrix.needsUpdate = true;
    }
  };
  /** Hail lying on the ground: `k` of it (0-1), in drifts here and there. */
  const layStones = (f: Frame, origin: THREE.Vector3, k: number) => {
    stones.visible = k > 0;
    if (!k) return;
    stones.position.copy(origin);
    stones.scale.setScalar(METER);
    const count = Math.floor(STONES * k);
    for (let i = 0; i < count; i++) {
      const r = 0.8 + 21 * Math.sqrt(hash(i, 31));
      const a = hash(i, 32) * Math.PI * 2;
      const [x, z] = [Math.cos(a) * r, 6 + Math.sin(a) * r];
      const [wx, wz] = f.xz(x, z);
      const s = 0.018 + 0.03 * hash(i, 33) ** 2;
      one.compose(v.set((wx - origin.x) / METER, (stand(wx, wz) - origin.y) / METER + s * 0.6, (wz - origin.z) / METER), q.identity(), w.set(s, s * 0.85, s));
      stones.setMatrixAt(i, one);
    }
    stones.count = count;
    stones.instanceMatrix.needsUpdate = true;
  };

  const axis = new THREE.Vector3();
  /** A flame `h` metres high standing at x, y, z, alive at second t. */
  const flame = (x: number, y: number, z: number, h: number, alpha: number, t: number, seed: number) => {
    const lick = 0.78 + 0.22 * Math.sin(t * 11 + seed * 7) * Math.sin(t * 7.3 + seed * 3);
    // Four tongues of their own heights that lick by turns: one alone is a cone.
    const turn = hash(seed, 71) * 6.28;
    for (let i = 0; i < 4; i++) {
      const own = i === 0 ? lick : (0.34 + 0.34 * hash(seed, 72 + i)) * (0.7 + 0.3 * Math.sin(t * (8 + i * 2.3) + seed * 4 + i * 2));
      const [ox, oz] = i === 0 ? [0, 0] : [Math.cos(turn + i * 2.1) * h * 0.2, Math.sin(turn + i * 2.1) * h * 0.2];
      axis.set(0.2 * Math.sin(t * 5 + seed * 5 + i * 1.7) + ox / h, 1, 0.2 * Math.cos(t * 4.3 + seed * 2 + i) + oz / h).normalize();
      fire.put(x + ox, y + h * own * 0.38, z + oz, h * (i === 0 ? 0.3 : 0.24), h * own, FLAME, alpha * 0.8, 0, axis);
    }
    fire.put(x, y + h * lick * 0.2, z, h * 0.3, h * lick * 0.42, HEART, alpha * 0.7, 0, axis);
  };
  /**
   * Fire flashing down among the hail and running along the ground (Éxodo
   * 9:23, 24), round the scene's middle: `k` 0-1 how much.
   */
  /** `lane`: none falls on whoever walks up the middle (Moisés, seen from behind him), nor runs over him. */
  const fireInHail = (f: Frame, origin: THREE.Vector3, t: number, k: number, lane = false) => {
    const spot = (x: number, z: number) => {
      const [wx, wz] = f.xz(x, z);
      return [(wx - origin.x) / METER, (stand(wx, wz) - origin.y) / METER, (wz - origin.z) / METER];
    };
    for (let i = 0; i < 34; i++) {
      const every = 1.5 + hash(i, 41) * 1.3;
      const turnNo = Math.floor(t / every + hash(i, 42));
      const s = (t / every + hash(i, 42) - turnNo) * every;
      const n = i * 17 + turnNo;
      if (hash(n, 43) > k) continue;
      const far = 4 + hash(n, 45) ** 1.8 * 135;
      const off = (hash(n, 44) - 0.5) * (22 + far);
      const [x, z] = [lane ? Math.sign(off) * (4.5 + 0.24 * far + 0.7 * Math.abs(off)) : off, far];
      const [gx, gy, gz] = spot(x, z);
      const [slantX, slantZ] = [0.35 + 0.3 * hash(n, 46), 0.2 * (hash(n, 47) - 0.5)];
      // Down in a third of a second.
      const fall = s / 0.34;
      if (fall < 1.35) {
        const long = 16 + 16 * hash(n, 48);
        const h = Math.max(0, 1 - fall) * 70 + long * 0.4;
        axis.set(-slantX, 1, slantZ).normalize();
        fire.put(gx - slantX * h, gy + h, gz + slantZ * h, 1.1, long, FLAME, 1 - smooth(fall, 1, 1.35), 0, axis);
        fire.put(gx - slantX * (h - 2), gy + h - 2, gz + slantZ * (h - 2), 0.45, long * 0.6, HEART, 1 - smooth(fall, 1, 1.35), 0, axis);
      }
      const hit = s - 0.34;
      if (hit > 0 && hit < 0.5) glow.put(gx, gy + 1.5, gz, 16, 9, [1.3, 0.55, 0.16], 0.55 * (1 - hit / 0.5));
      // And along the ground from there.
      if (hit < 0) continue;
      const way = hash(n, 49) * 6.28;
      const run = Math.min(1, hit / 0.9);
      for (let j = 0; j < 9; j++) {
        const along = (j / 8) * 15 * run;
        const [a, b] = [x + Math.cos(way) * along + 0.8 * Math.sin(along * 0.9 + n), z + Math.sin(way) * along + 0.8 * Math.cos(along * 0.7 + n)];
        const left = 1 - smooth(hit, 0.35 + j * 0.05, 0.95 + j * 0.06);
        if (left <= 0 || (lane && Math.abs(a) < 3.5 + 0.2 * Math.max(0, b))) continue;
        const p = spot(a, b);
        // None right before the lens: from so near they are seen to be pictures.
        const e = ctx.camera.matrixWorld.elements;
        const off = Math.hypot(e[12] - origin.x - p[0] * METER, e[13] - origin.y - p[1] * METER, e[14] - origin.z - p[2] * METER) / METER;
        flame(p[0], p[1] - 0.05, p[2], (0.6 + 0.7 * hash(n, 60 + j)) * (0.5 + 0.5 * left), left * smooth(off, 13, 19), t, n + j);
      }
    }
  };

  /**
   * What falls close to the eye, over the weather's own drops: hail (white,
   * as long as its fall blurs it) or rain. In a box that goes with the
   * camera, each drop at a place of its own in the world.
   */
  const falling = (origin: THREE.Vector3, t: number, hail: number, rain: number) => {
    const [ex, ey, ez] = [ctx.camera.matrixWorld.elements[12], ctx.camera.matrixWorld.elements[13], ctx.camera.matrixWorld.elements[14]];
    const [cx, cy, cz] = [(ex - origin.x) / METER, (ey - origin.y) / METER, (ez - origin.z) / METER];
    const wrap = (p: number, c: number, size: number) => c + ((((p - c) / size + 0.5) % 1) + 1) % 1 * size - size / 2;
    axis.set(-0.16, 1, 0.05).normalize();
    for (let i = 0; i < 440; i++) {
      const ice = i < 200;
      if (hash(i, 121) > (ice ? hail : rain)) continue;
      const size = ice ? 26 : 20;
      const fall = (ice ? 19 : 12) * (0.85 + 0.3 * hash(i, 122));
      const y = wrap(hash(i, 124) * 15 - t * fall, cy, 15);
      const x = wrap(hash(i, 123) * size + t * fall * 0.16, cx, size);
      const z = wrap(hash(i, 125) * size - t * fall * 0.05, cz, size);
      const near = Math.hypot(x - cx, y - cy, z - cz);
      if (near < 2.4) continue;
      if (ice) drops.put(x, y, z, 0.035 + 0.03 * hash(i, 126), 0.34, [0.93, 0.97, 1], 0.85 * (1 - smooth(near, 9, 15)), 0, axis);
      else drops.put(x, y, z, 0.014, 0.75, [0.72, 0.77, 0.84], 0.42 * (1 - smooth(near, 7, 12)), 0, axis);
    }
  };

  /** Smoke going up from x, y, z: `high` and `wide` metres, blown toward x by `lean` of its height. */
  const smoke = (x: number, y: number, z: number, high: number, wide: number, lean: number, count: number, alpha: number, t: number, seed: number, lit: number, colour: readonly number[], foot = 0.34) => {
    for (let i = 0; i < count; i++) {
      const p = (i / count + t * 0.011 + hash(seed, 71)) % 1;
      const r = wide * (foot + 0.95 * p ** 0.8);
      const [a, b] = [(hash(i, seed + 72) - 0.5) * r * 0.7, (hash(i, seed + 73) - 0.5) * r * 0.7];
      // Lit from under by the fire, pale and thin at the top.
      const under = lit * (1 - smooth(p, 0, 0.3));
      const c = colour.map((v, n) => v * (0.72 + 0.5 * p + 0.25 * hash(i, seed + 74)) + [0.75, 0.24, 0.05][n] * under);
      dark.put(x + a + lean * high * p ** 1.5, y + high * p, z + b, r * 1.25, r * 1.1, c, alpha * smooth(p, 0, 0.05) * (1 - smooth(p, 0.62, 1)), hash(i, seed + 75) * 6.28 + t * 0.02 * (hash(i, seed + 76) - 0.5));
    }
  };
  /** The storm over Egipto seen from Gosén: a wall of cloud toward `yaw`, its rain and hail under it, lightning in it. */
  const stormWall = (t: number, yaw: number) => {
    const out = (a: number, d: number): [number, number] => [Math.sin(yaw + a) * d, Math.cos(yaw + a) * d];
    for (let layer = 0; layer < 3; layer++)
      for (let i = 0; i < 44; i++) {
        const n = layer * 44 + i;
        const a = ((i + 0.5) / 44 - 0.5) * 2.7 + 0.02 * Math.sin(t * 0.1 + n);
        const d = 15500 - layer * 900;
        const [x, z] = out(a, d);
        // Heaped above, flat below.
        const edge = 1 - smooth(Math.abs(a), 0.95, 1.35);
        const y = layer === 0 ? 3600 + 1500 * hash(n, 81) : layer === 1 ? 2500 + 700 * hash(n, 81) : 1700 + 260 * hash(n, 81);
        const size = (layer === 2 ? 2300 : 2900) * (0.8 + 0.5 * hash(n, 82));
        const flash = bolt(t, a);
        const c = [[0.4, 0.43, 0.49], [0.2, 0.22, 0.27], [0.1, 0.11, 0.145]][layer].map((v, k) => v * (0.85 + 0.3 * hash(n, 83)) + flash * [0.75, 0.78, 0.9][k]);
        dark.put(x, y * (0.6 + 0.4 * edge), z, size * 1.35, size * (layer === 2 ? 0.62 : 0.85), c, 0.95 * edge, (hash(n, 84) - 0.5) * 0.7);
      }
    // What falls from it, to the ground.
    axis.set(0.1, 1, 0).normalize();
    for (let i = 0; i < 70; i++) {
      const a = ((i + hash(i, 85)) / 70 - 0.5) * 2.25;
      const [x, z] = out(a, 14200 + 700 * hash(i, 86));
      dark.put(x, 700, z, 900 + 700 * hash(i, 87), 2500, [0.19, 0.205, 0.245], 0.6 * (0.6 + 0.4 * hash(i, 88)), 0, axis);
    }
    for (let i = 0; i < 5; i++) {
      // Each in its turn: a bolt to the ground, or fire among the hail.
      const a = [-0.55, 0.2, 0.62, -0.18, 0.4][i];
      const k = flicker(t, i);
      if (!k) continue;
      const [x, z] = out(a, 13600);
      let [px, py] = [0, 1900];
      for (let j = 0; j < 9; j++) {
        const ny = 1900 * (1 - (j + 1) / 9);
        const nx = px + (hash(i * 9 + j, 91) - 0.5) * 420;
        const [sx, sz] = [Math.cos(yaw + a), -Math.sin(yaw + a)];
        axis.set(sx * (nx - px), ny - py, sz * (nx - px));
        const long = axis.length();
        axis.normalize();
        const [mx, my] = [(px + nx) / 2, (py + ny) / 2];
        glow.put(x + sx * mx, my, z + sz * mx, 95, long * 1.9, i % 2 ? [1.5, 0.7, 0.28] : [1.05, 1.1, 1.35], k, 0, axis);
        [px, py] = [nx, ny];
      }
      glow.put(x, 1500, z, 5200, 3000, i % 2 ? [0.6, 0.28, 0.1] : [0.32, 0.36, 0.5], k * 0.28);
    }
  };
  /** Bolt `i` at second t: 0, or how bright (two flickers, as lightning does). */
  const flicker = (t: number, i: number) => {
    const s = (t + 0.6 + i * 1.13) % 3.7;
    return s < 0.09 ? 1 : s < 0.17 ? 0.25 : s < 0.34 ? 0.9 : s < 0.62 ? 0.9 * (1 - (s - 0.34) / 0.28) : 0;
  };
  const bolt = (t: number, a: number) => [-0.55, 0.2, 0.62, -0.18, 0.4].reduce((sum, at, i) => sum + 0.24 * flicker(t, i) * Math.max(0, 1 - Math.abs(a - at) / 0.32), 0);

  /** Fire and sulphur falling on the cities and the plain (Génesis 19:24, 25), and what goes up from them. */
  const burnPlain = (t: number, k: number, ground: number[]) => {
    BURNING.forEach(([x, z, big], i) => {
      const lit = smooth(k, i * 0.09, 0.35 + i * 0.09);
      const y = ground[i];
      for (let j = 0; j < 9; j++) {
        const [a, b] = [(hash(i * 9 + j, 101) - 0.5) * 760 * big, (hash(i * 9 + j, 102) - 0.5) * 760 * big];
        flame(x + a, y - 5, z + b, (55 + 80 * hash(i * 9 + j, 103)) * big * lit, lit, t * 0.6, i * 9 + j);
      }
      glow.put(x, y + 60, z, 2100 * big, 760 * big, [1.1, 0.4, 0.1], 0.5 * lit * (0.9 + 0.1 * Math.sin(t * 6 + i)));
    });
    // The farther first: these pictures are drawn in the order they are put.
    const order = BURNING.map((_, i) => i).sort((a, b) => BURNING[a][0] - BURNING[b][0]);
    for (const i of order) {
      const [x, z, big] = BURNING[i];
      smoke(x, ground[i] + 30, z, 2600 * (0.35 + 0.65 * k) * (0.7 + 0.3 * big), 620 * big, 0.42, 30, 0.8 * smooth(k, 0.1 + i * 0.07, 0.5 + i * 0.07), t, i * 10, 1, [0.075, 0.068, 0.066]);
    }
    for (let i = 0; i < 90; i++) {
      const every = 1.7 + hash(i, 111) * 1.5;
      const no = Math.floor(t / every + hash(i, 112));
      const s = t / every + hash(i, 112) - no;
      const n = i * 13 + no;
      if (hash(n, 113) > smooth(k, 0, 0.18)) continue;
      const city = BURNING[Math.floor(hash(n, 114) * BURNING.length)];
      const [x, z] = [city[0] + (hash(n, 115) - 0.5) * 1700, city[1] + (hash(n, 116) - 0.5) * 1700];
      const down = s * 1.12;
      axis.set(-0.42, 1, 0.12).normalize();
      if (down < 1) {
        const h = (1 - down) * 2700 + 60;
        const seen = smooth(down, 0, 0.18);
        const y = ground[0] + h;
        fire.put(x - 0.42 * h, y, z + 0.12 * h, 30, 620, FLAME, seen * 0.9, 0, axis);
        fire.put(x - 0.42 * (h - 60), y - 60, z + 0.12 * (h - 60), 15, 260, HEART, seen, 0, axis);
      } else glow.put(x, ground[0] + 40, z, 520, 300, [1.5, 0.7, 0.2], 1 - (down - 1) / 0.12);
    }
  };

  // --- The weather, the hour and the dark ---------------------------------------
  const skyOf = (scene: SignScene, t: number): { weather: Sky; hour: number; night: number } => {
    switch (scene) {
      case "hail": {
        const k = smooth(t, 4.6, 7.2);
        const falls = smooth(t, 7, 8.2);
        return { hour: 10.5, night: 0.4 * k, weather: { mode: "clear", cover: -0.25 + 1.05 * k, overcast: k, rain: 0.3 * falls, hail: falls, storm: k, wind: mix(3, 15, k), windDir: 0.5, haze: 0.1, temp: 18 } };
      }
      case "hailEnds": {
        const k = 1 - smooth(t, 6.6, 9.6);
        return { hour: 15.6, night: 0.32 * k, weather: { mode: "clear", cover: -0.1 + 0.9 * k, overcast: k, rain: 0.35 * k, hail: 0.9 * (1 - smooth(t, 6.4, 7.6)), storm: 1 - smooth(t, 6.4, 7.4), wind: mix(3, 14, k), windDir: 0.5, wet: 0.5, temp: 18 } };
      }
      case "gosen":
        return { hour: 10.5, night: 0, weather: { mode: "clear", cover: -0.4, overcast: 0, haze: 0, wind: 4, windDir: 0.5, temp: 20 } };
      case "assembly":
        return { hour: 10, night: 0, weather: { mode: "clear", cover: -0.6, overcast: 0, haze: 0.22, wind: 2, temp: 33 } };
      case "harvestThunder": {
        // Six months of the year hardly a cloud is seen (Perspicacia, «Lluvia»).
        const k = smooth(t, 3.8, 7.4);
        const falls = smooth(t, 7.8, 9.2);
        return { hour: 11, night: 0.42 * k, weather: { mode: "clear", cover: -0.6 + 1.35 * k, overcast: k, haze: 0.22 * (1 - k), rain: falls, storm: k, wind: mix(2, 13, k), windDir: 0.2, temp: mix(33, 21, k) } };
      }
      case "rainEnds": {
        const k = 1 - smooth(t, 0.8, 5.5);
        return { hour: 15.5, night: 0.12 * k, weather: { mode: "clear", cover: 0.5 * k - 0.05, overcast: 0.75 * k, rain: 0.22 * (1 - smooth(t, 0.5, 3)), storm: 0, wind: 3, wet: 0.4, haze: 0.05, temp: 24 } };
      }
      case "plea":
        return { hour: 16.4, night: 0, weather: { mode: "clear", cover: -0.35, haze: 0.12, wind: 3 } };
      case "dawn":
        // «Cuando empezaba a amanecer» (Génesis 19:15).
        return { hour: 6.35, night: 0, weather: { mode: "clear", cover: -0.45, haze: 0.05, wind: 2 } };
      case "fireFalls":
        // «Ya había salido el sol» (19:23).
        return { hour: 7, night: 0.16 * smooth(t, 0, 4), weather: { mode: "clear", cover: 0.55, overcast: 0.5, haze: 0.3, wind: 6, windDir: 0 } };
      case "smokeFar":
        return { hour: 6.9, night: 0, weather: { mode: "clear", cover: -0.35, haze: 0.08, wind: 2 } };
    }
  };
  const SOUNDS: Partial<Record<SignScene, [StorySound, number, number][]>> = {
    hail: [["thunderFar", 5.6, 0.5], ["thunderNear", 7.4, 0.9], ["hail", 7.8, 0.9], ["fire", 9, 0.55], ["thunderNear", 11.4, 0.9], ["thunderNear", 14.6, 0.7]],
    gosen: [["thunderFar", 1.2, 0.35], ["thunderFar", 6, 0.35], ["thunderFar", 10.4, 0.3]],
    hailEnds: [["hail", 0.2, 0.6], ["thunderNear", 2.4, 0.7], ["thunderFar", 6.6, 0.4]],
    assembly: [["crowd", 1, 0.45]],
    harvestThunder: [["thunderFar", 5.4, 0.6], ["thunderNear", 7.6, 0.9], ["downpour", 8.2, 0.75], ["crowd", 9.6, 0.5], ["thunderNear", 12.2, 0.8]],
    fireFalls: [["eruption", 0.6, 0.7], ["fire", 4, 0.7], ["fire", 10.5, 0.45]],
  };
  // How many just people would do for the city to be spared (Génesis 18:24-32).
  const ASKED: [number, string][] = [[3.4, "¿Y si hay 50 justos?"], [5.4, "¿Y si hay 45?"], [6.8, "¿Y si hay 40?"], [8.2, "¿Y si hay 30?"], [9.6, "¿Y si hay 20?"], [11, "¿Y si solo hay 10?"]];
  let noted: string | null = null;
  const note = (text: string | null) => {
    if (text !== noted) ctx.note?.((noted = text));
  };

  let current: SignScene | null = null;
  let hourSet = NaN;
  const fired = new Set<string>();
  const [here, there] = [new THREE.Vector3(), new THREE.Vector3()];

  return {
    group,
    /** The sky, the fields and what falls at second t; its weather and how dark it is. `tableau`: whose metres it is in. */
    at(scene: SignScene, tableau: string, t: number, playing: boolean) {
      if (current !== scene) {
        current = scene;
        laid = "";
        fired.clear();
      }
      group.visible = true;
      const f = tableauFrame(tableau, ctx.project);
      const [ox, oz] = f.xz(0, 0);
      here.set(ox, stand(ox, oz), oz);

      const down = scene === "hail" ? smooth(t, 8.2, 12.6) : scene === "hailEnds" ? 1 : 0;
      const white = scene === "hail" ? smooth(t, 8, 14) * 0.8 : scene === "hailEnds" ? 1 : 0;
      const key = [scene, groundKey(f), down.toFixed(3), white.toFixed(3)].join("|");
      if (key !== laid) {
        laid = key;
        layFields(scene, f, here, down);
        layStones(f, here, white);
      }

      const far = scene === "fireFalls" || scene === "smokeFar";
      if (far) {
        const [x, z] = ctx.project(...SODOMA);
        there.set(x, stand(x, z), z);
      }
      for (const p of pictures) p.begin(far ? there : here);
      if (scene === "hail") fireInHail(f, here, t, smooth(t, 7.6, 9));
      else if (scene === "hailEnds") fireInHail(f, here, t + 40, 0.75 * (1 - smooth(t, 5.4, 7)), true);
      else if (scene === "gosen") {
        // Toward Egipto's capital of old: up the river, southwest.
        const [ex, ez] = ctx.project(29.85, 31.25);
        stormWall(t, Math.atan2(ex - ox, ez - oz));
      } else if (scene === "fireFalls") {
        const ground = BURNING.map(([x, z]) => (stand(there.x + x * METER, there.z + z * METER) - there.y) / METER);
        burnPlain(t + 30, smooth(t, 0, 9), ground);
      } else if (scene === "smokeFar") {
        // One great smoke of them all, as dense as a kiln's, wide at its foot.
        // (Near one another and broad from the ground up: apart, they stood on thin legs.)
        BURNING.forEach(([x, z, big], i) => smoke(x * 0.55, -300, z * 0.55, 12500 * (0.6 + 0.4 * big), 3300 * big, 0.2, 62, 0.86, t + 90, i * 10, 0.05, [0.15, 0.138, 0.135], 0.62));
      }
      if (!far) falling(here, t, scene === "hail" ? smooth(t, 7.2, 8.4) : scene === "hailEnds" ? 1 - smooth(t, 6.4, 7.8) : 0, scene === "harvestThunder" ? smooth(t, 7.8, 9.2) : scene === "rainEnds" ? 0.35 * (1 - smooth(t, 0.5, 3)) : 0);
      for (const p of pictures) p.end();

      const { weather, hour, night } = skyOf(scene, t);
      if (hour !== hourSet) setCelestialOverride({ hour: (hourSet = hour) });
      note(scene === "plea" ? (ASKED.findLast(([at]) => t >= at && t < 13.4)?.[1] ?? null) : null);

      if (playing) {
        for (const [name, time, volume] of SOUNDS[scene] ?? []) {
          const id = `${name}@${time}`;
          if (t < time || fired.has(id)) continue;
          fired.add(id);
          if (t - time < 0.5) ctx.sound(name, volume);
        }
      }
      return { weather, night };
    },
    clear() {
      if (!current) return;
      current = null;
      hourSet = NaN;
      group.visible = false;
      setCelestialOverride(null);
      note(null);
    },
    dispose() {
      this.clear();
      ctx.scene.remove(group);
      for (const p of pictures) p.dispose();
      for (const m of crops.values()) m.geometry.dispose();
      cropMaterial.dispose();
      stones.geometry.dispose();
      (stones.material as THREE.Material).dispose();
    },
  };
}
export type Signs = ReturnType<typeof createSigns>;
