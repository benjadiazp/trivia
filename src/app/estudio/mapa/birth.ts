// The night Jesús is born in Belén (Lucas 2:4-7), after the town from the air.
//
// Told by the text: María wrapped him in strips of cloth and laid him in a
// manger, since there was no place for them in the lodging. Nothing says who
// else was there, nor animals; the shepherds come later (2:16) and the
// astrologers much later, to a house (Mateo 2:11), so neither is here, nor
// any star. The study edition (Lucas 2:7, note) leaves open whether the
// manger stood outside or under a roof: it is drawn under a poor roof on
// posts, by the town, with a small oil lamp («Ejemplos de fe», cap. 18, has
// lamplight in a dark stable). Ours: the roof, the walls of field stone and
// where it all stands.
import * as THREE from "three";
import type { Act } from "./acts";
import { castOf, frameAt, loops, painted, rnd, smooth } from "./actKit";
import { Builder } from "./buildings";
import type { Subject } from "./cinema";
import { SIT_GROUND } from "./codeClips";
import { infant } from "./infant";
import type { StoryContext } from "./story";
import { Pictures, softDot, tongue } from "./signs";
import { setStoryFill } from "./sky";
import { METER } from "./units";

/** Outside the walls, on the level ground north of the town; looked at with the town beyond. */
const SPOT: [number, number] = [31.70486, 35.19857];
const FACING = 160;
export const BIRTH_GROUND: [lat: number, lon: number, metres: number][] = [[...SPOT, 9]];
/** When the camera is with them. */
const NEAR = 4.4;
const MANGER = { x: 0.15, z: 1.75, top: 0.52 };
const LAMP = { x: 1.42, y: 1.02, z: 2.72 };

export function createBirth(ctx: StoryContext): Act {
  const group = new THREE.Group();
  const f = frameAt(ctx.project(...SPOT), FACING);
  const ground = (x: number, z: number) => ctx.standAt?.(x, z) ?? ctx.groundAt(x, z);
  /** Its floor, over the highest ground under it. */
  const level = () => Math.max(...[[0, 1.8], [-3, -0.6], [3, -0.6], [-3, 4], [3, 4], [0, -0.8]].map(([x, z]) => ground(...f.xz(x, z))));
  const seen = new THREE.Vector3();
  const v = new THREE.Vector3();
  const made: { dispose: () => void }[] = [];
  const shed = new THREE.Group();
  shed.scale.setScalar(METER);
  // (The frame's x is to the right of its z; three's is to the left.)
  shed.rotation.y = f.yaw(0);
  group.add(shed);
  const stone = ctx.masonry?.() ?? new THREE.MeshLambertMaterial({ vertexColors: true });
  const plain = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  made.push(stone, plain);
  const add = (g: THREE.BufferGeometry, m: THREE.Material) => {
    const mesh = new THREE.Mesh(g, m);
    mesh.castShadow = mesh.receiveShadow = true;
    made.push(g);
    shed.add(mesh);
    return mesh;
  };
  /** A box in the frame's own x (to the right). */
  const b = new Builder(41);
  const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, hex: string, jitter = 0.1) => b.box(-x1, y0, z0, -x0, y1, z1, hex, jitter);
  const FIELD = ["#8f8069", "#9a8b72", "#85775f", "#a19078"];
  // Walls of field stones laid dry: two at the sides and a low one behind.
  const course = (x0: number, z0: number, x1: number, z1: number, high: number, seed: number) => {
    const long = Math.hypot(x1 - x0, z1 - z0);
    const [ux, uz] = [(x1 - x0) / long, (z1 - z0) / long];
    for (let y = 0, r = 0; y < high; r++) {
      const h = 0.17 + 0.09 * rnd(seed + r * 3);
      for (let d = -0.2 * rnd(seed + r); d < long; ) {
        const w = 0.26 + 0.34 * rnd(seed + r * 17 + d * 9);
        const deep = 0.2 + 0.05 * rnd(seed + d * 5 + r);
        const [a, e] = [Math.max(0, d), Math.min(long, d + w - 0.015)];
        if (e - a > 0.08) {
          const [xa, za, xb, zb] = [x0 + ux * a, z0 + uz * a, x0 + ux * e, z0 + uz * e];
          box(Math.min(xa, xb) - Math.abs(uz) * deep, y - (r ? 0 : 0.5), Math.min(za, zb) - Math.abs(ux) * deep, Math.max(xa, xb) + Math.abs(uz) * deep, y + h - 0.012, Math.max(za, zb) + Math.abs(ux) * deep, FIELD[Math.floor(rnd(seed + r * 7 + d * 13) * 4)], 0.16);
        }
        d += w;
      }
      y += h;
    }
  };
  course(-3, 0.3, -3, 3.9, 2.05, 3);
  course(3, 0.7, 3, 3.9, 2.05, 51);
  course(-2.8, 3.95, 2.8, 3.95, 0.95, 97);
  // Posts, beams and a roof of branches.
  for (const [x, z, y] of [[-2.95, 0.15, 2.3], [2.95, 0.5, 2.3], [-2.9, 3.95, 2.1], [2.9, 3.95, 2.1], [0.1, 3.95, 2.12]]) box(x - 0.08, -0.4, z - 0.08, x + 0.08, y, z + 0.08, "#5c432b");
  box(-3.3, 2.28, 0.05, 3.3, 2.44, 0.22, "#614831");
  box(-3.3, 2.08, 3.85, 3.3, 2.24, 4.02, "#5a422c");
  add(b.geometry(), stone);
  const bits: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 46; i++) {
    const x = -3.35 + (i / 45) * 6.7;
    bits.push(painted(new THREE.CylinderGeometry(0.035 + 0.02 * rnd(i), 0.045 + 0.02 * rnd(i + 5), 4.7 + 0.5 * rnd(i + 9), 5).rotateX(Math.PI / 2 + 0.052).rotateY(0.04 * (rnd(i + 3) - 0.5)).translate(-x, 2.42 + 0.03 * rnd(i + 2), 2.05), ["#5d4a30", "#6f5937", "#514128"][i % 3], i));
  }
  // The floor, trodden, with straw about.
  const floor = new THREE.BoxGeometry(6.3, 0.9, 5.2, 12, 1, 10).translate(0, -0.42, 1.7);
  bits.push(painted(floor, "#7d6748", 2));
  const straw = (n: number, x: number, z: number, wide: number, long: number, y: number, high: number, seed: number) => {
    for (let i = 0; i < n; i++) {
      const [a, r] = [i * 2.4, Math.sqrt((i + 0.5) / n)];
      const l = 0.16 + 0.2 * rnd(seed + i);
      bits.push(
        painted(new THREE.BoxGeometry(0.011, 0.007, l).rotateX(0.9 * (rnd(seed + i * 3) - 0.5)).rotateY(rnd(seed + i * 7) * Math.PI).translate(-(x + Math.cos(a) * r * wide), y + high * (1 - r * r) * (0.4 + 0.6 * rnd(seed + i * 5)), z + Math.sin(a) * r * long), ["#c9a75c", "#b8934a", "#d8bb74", "#a07f40"][i % 4], i),
      );
    }
  };
  straw(230, 0.1, 1.7, 2.4, 1.6, 0.05, 0.03, 11);
  straw(190, 1.05, 1.75, 0.55, 0.5, 0.06, 0.07, 400);
  // The manger: a trough cut in a block of stone, filled with straw.
  const t = new Builder(7);
  const { x: mx, z: mz, top } = MANGER;
  const trough = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => t.box(-(mx + x1), y0, mz + z0, -(mx + x0), y1, mz + z1, "#a2937a", 0.05);
  trough(-0.6, 0, -0.32, 0.6, 0.2, 0.32);
  for (const s of [-1, 1]) {
    trough(-0.6, 0.2, s * 0.27 - 0.055, 0.6, top, s * 0.27 + 0.055);
    trough(s * 0.54 - 0.06, 0.2, -0.22, s * 0.54 + 0.06, top, 0.22);
  }
  add(t.geometry(), stone);
  bits.push(painted(new THREE.BoxGeometry(0.98, 0.2, 0.44).translate(-mx, 0.32, mz), "#a98847", 5));
  straw(210, mx, mz, 0.5, 0.24, 0.43, 0.09, 900);
  // The lamp, of clay, on a stone standing by the wall.
  const l = new Builder(9);
  l.box(-(LAMP.x + 0.2), -0.2, LAMP.z - 0.17, -(LAMP.x - 0.2), LAMP.y - 0.06, LAMP.z + 0.17, "#8d7e66", 0.08);
  add(l.geometry(), stone);
  bits.push(painted(new THREE.SphereGeometry(0.07, 14, 8).scale(1, 0.42, 1.15).translate(-LAMP.x, LAMP.y - 0.035, LAMP.z), "#a9673f", 1));
  bits.push(painted(new THREE.CylinderGeometry(0.014, 0.02, 0.05, 8).rotateX(-1.1).translate(-LAMP.x, LAMP.y - 0.02, LAMP.z - 0.09), "#7d4a2c", 1));
  // One draw for all of it: built in code, each of one colour.
  const merged = (() => {
    const [p, n, c] = ["position", "normal", "color"].map((name) => {
      const all = bits.map((g) => g.getAttribute(name).array as Float32Array);
      const out = new Float32Array(all.reduce((sum, x) => sum + x.length, 0));
      let at = 0;
      for (const x of all) {
        out.set(x, at);
        at += x.length;
      }
      return new THREE.BufferAttribute(out, 3);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", p);
    g.setAttribute("normal", n);
    g.setAttribute("color", c);
    for (const x of bits) x.dispose();
    return g;
  })();
  add(merged, plain);
  const child = add(infant(), plain);
  child.position.set(-mx + 0.02, top + 0.035, mz);
  child.rotation.set(-0.12, Math.PI / 2, 0, "YXZ");

  const flame = new Pictures(3, tongue(), "covers", 6, ctx.camera);
  const shine = new Pictures(3, softDot(), true, 7, ctx.camera);
  group.add(flame.mesh, shine.mesh);
  const cast = castOf(["maria", "jose-carpintero"]);
  const [maria, jose] = cast.all;
  const light: [number, number, number] = [0, 0, 0];
  let lit = false;
  const set = (o: typeof maria, x: number, z: number, heading: number) => {
    const [wx, wz] = f.xz(x, z);
    o.position.set(wx, shed.position.y + 0.03 * METER, wz);
    o.yaw = f.yaw(heading);
    o.ride = true;
  };
  return {
    group,
    models: () => ["maria", "jose-carpintero"],
    at(_scene, t) {
      const [x0, z0] = f.xz(0, 0);
      shed.position.set(x0, level(), z0);
      set(maria, 0.86, 2.5, -140);
      loops(maria, SIT_GROUND, 0);
      set(jose, -0.85, 2.5, 126);
      loops(jose, "kneel", 1);
      const near = t >= NEAR;
      // (From the air their names stood over a speck.)
      maria.visible = jose.visible = near;
      // It breathes, as a small flame does.
      const flicker = 1 + 0.05 * Math.sin(t * 9.1) + 0.035 * Math.sin(t * 14.7 + 1);
      const [lx, lz] = f.xz(LAMP.x, LAMP.z - 0.12);
      v.set(lx, shed.position.y + (LAMP.y + 0.02) * METER, lz);
      flame.begin(v);
      flame.put(0, 0.028 * flicker, 0, 0.03, 0.075 * flicker, [2, 0.95, 0.26], 0.95);
      flame.put(0, 0.018, 0, 0.016, 0.04, [2.2, 1.7, 0.8], 0.9);
      flame.end();
      shine.begin(v);
      shine.put(0, 0.03, 0, 0.5 * flicker, 0.5 * flicker, [1, 0.55, 0.2], 0.32);
      shine.put(0, 0.03, 0, 3.4, 3, [1, 0.5, 0.18], 0.13 * flicker);
      shine.end();
      light[0] = near ? 0.47 * flicker : 0.24;
      light[1] = near ? 0.34 * flicker : 0.29;
      light[2] = near ? 0.21 * flicker : 0.4;
      if (!lit) {
        lit = true;
        setStoryFill(() => light);
      }
      return { list: cast.shown(), night: near ? 0.9 : 0.1 + 0.6 * smooth(0, 4.2, t), weather: { mode: "clear", haze: 0.15, wind: 1, windDir: 0 } };
    },
    subject(ref): Subject | null {
      if (ref !== "@stage") return null;
      return () => {
        const [x, z] = f.xz(MANGER.x, MANGER.z);
        return { pos: seen.set(x, level(), z), yaw: f.yaw(0) };
      };
    },
    clear() {
      if (lit) setStoryFill(null);
      lit = false;
    },
    dispose() {
      if (lit) setStoryFill(null);
      for (const o of made) o.dispose();
      for (const p of [flame, shine]) {
        p.mesh.material.map?.dispose();
        p.mesh.material.dispose();
        p.mesh.geometry.dispose();
      }
    },
  };
}
