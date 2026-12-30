// What the accounts told in code share (acts.ts): a frame of metres round a
// point, people kept from frame to frame, and boxes in one draw.
import * as THREE from "three";
import { steppedClip } from "./animation";
import { MODELS, METER, type ModelInstance } from "./models";

export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;
export const smooth = (a: number, b: number, x: number) => {
  const k = clamp01((x - a) / (b - a));
  return k * k * (3 - 2 * k);
};
/** The same number, 0 to 1, for the same `i`. */
export const rnd = (i: number) => (((Math.sin(i * 127.1 + 11.7) * 43758.5453) % 1) + 1) % 1;

/** Metres round a place: x to the right and z ahead for someone looking along the compass bearing `facing`; headings in degrees from ahead to the right. */
export function frameAt([ox, oz]: [number, number], facing: number) {
  const b = THREE.MathUtils.degToRad(facing);
  const [sx, sz] = [Math.sin(b), -Math.cos(b)];
  return {
    xz: (x: number, z: number): [number, number] => [ox + (sx * z - sz * x) * METER, oz + (sz * z + sx * x) * METER],
    yaw: (degrees: number) => Math.PI - b - THREE.MathUtils.degToRad(degrees),
  };
}
export type Frame = ReturnType<typeof frameAt>;
/** The heading (degrees) from one point of a frame to another. */
export const toward = (x0: number, z0: number, x1: number, z1: number) => THREE.MathUtils.radToDeg(Math.atan2(x1 - x0, z1 - z0));

/** A scene's people: the same copies every frame, hidden by `visible`. */
export function castOf(models: string[]) {
  const all: ModelInstance[] = models.map((model) => ({ model, position: new THREE.Vector3(), yaw: 0, scale: 1, dynamic: true, visible: true }));
  // Only those there: a hidden copy would keep its name tag. The same people
  // give the same list, since another one is a change to announce.
  let key = "";
  let shown: ModelInstance[] = [];
  return {
    all,
    shown() {
      const now = all.map((o) => (o.visible ? 1 : 0)).join("");
      if (now !== key) {
        key = now;
        shown = all.filter((o) => o.visible);
      }
      return shown;
    },
  };
}

/** Steps for someone who has walked `metres` in `seconds`, whatever second is looked at. */
export function walks(o: ModelInstance, metres: number, seconds: number, now: number, clip = "walk") {
  const anim = MODELS[o.model]?.anim;
  o.clip = anim?.clips[clip] ? steppedClip(anim, clip, metres, seconds, now) : undefined;
}
/** A clip over and over, each person at a moment of their own. */
export function loops(o: ModelInstance, clip: string | undefined, n: number) {
  o.clip = clip && MODELS[o.model]?.anim?.clips[clip] ? { name: clip, start: -n * 1.7 } : undefined;
}

/** A shape in one colour, a little uneven, for a material with vertex colours. */
export function painted(g: THREE.BufferGeometry, hex: string, seed = 0) {
  const flat = g.index ? g.toNonIndexed() : g;
  flat.deleteAttribute("uv");
  const c = new THREE.Color(hex);
  const p = flat.getAttribute("position");
  const out = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const k = 0.88 + 0.12 * Math.sin(p.getY(i) * 23 + p.getX(i) * 9 + seed);
    out.set([c.r * k, c.g * k, c.b * k], i * 3);
  }
  flat.setAttribute("color", new THREE.BufferAttribute(out, 3));
  return flat;
}

const m = new THREE.Matrix4();
const q = new THREE.Quaternion();
const e = new THREE.Euler();
const p = new THREE.Vector3();
const s = new THREE.Vector3();
/** Many copies of a shape in one draw, each set out again every frame: `put` them, then `done`. */
export function manyOf(geometry: THREE.BufferGeometry, material: THREE.Material, most: number) {
  const mesh = new THREE.InstancedMesh(geometry, material, most);
  mesh.frustumCulled = false;
  mesh.castShadow = mesh.receiveShadow = true;
  let n = 0;
  return {
    mesh,
    /** World position, turned (x, y, z radians: yaw first), sized in metres. */
    put(at: THREE.Vector3, rx: number, ry: number, rz: number, wide: number, high: number, long: number, colour?: THREE.Color) {
      if (n >= most) return;
      mesh.setMatrixAt(n, m.compose(p.copy(at), q.setFromEuler(e.set(rx, ry, rz, "YXZ")), s.set(wide, high, long).multiplyScalar(METER)));
      if (colour) mesh.setColorAt(n, colour);
      n++;
    },
    done() {
      mesh.count = n;
      mesh.visible = n > 0;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      n = 0;
    },
  };
}
