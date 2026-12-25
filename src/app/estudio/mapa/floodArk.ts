// The ark, made in code (Génesis 6:14-16): a box of 133 × 22 × 13 m with no
// bow, keel or rudder, three storeys, one door in its side, an opening a codo
// high all round under a roof with a very low ridge, wood covered with pitch.
// In metres: x along it, z out from the door's side, its floor at y = 0.
//
// `aPart` tells the material (webgpu/flood.ts arkMaterial) what each piece is:
// 0 the frame, there from the first day; 1 the planking, which rises course by
// course; 2 the roof and what belongs under it, which come last.
//
// Illustration: where the door and the window are, the frame's spacing, the
// scaffold (poles lashed together, as in the JW pictures), the ramp.
import * as THREE from "three";
import { ARK } from "./floodSpots";

const L = ARK.long / 2;
const W = ARK.wide / 2;
/** The wall's top: over it the opening, a codo high, and the roof. */
const WALL = 12.1;
const EAVES = WALL + 0.45;
/** The door in the side toward +z, its sill on the lowest deck. */
export const DOOR = { half: 2.8, sill: 1, top: 6.6 };
/** The window Noé opens (Génesis 8:6), high in the same side. */
export const WINDOW = { x: -17, half: 1.1, sill: 9.95, top: 11.7, floor: 9.15 };
export const DECKS = [0.85, 4.8, 8.6];
/** The ramp's far end (z) and its foot's height. */
export const RAMP = { from: W, to: W + 11, half: 2.7 };

type Box = [x0: number, y0: number, z0: number, x1: number, y1: number, z1: number];

class Boxes {
  pos: number[] = [];
  nor: number[] = [];
  col: number[] = [];
  part: number[] = [];
  private c = new THREE.Color();
  private n = 1;
  /** A box; `ax`: turned about its own middle, by [angle, axis]. */
  add([x0, y0, z0, x1, y1, z1]: Box, hex: string, part = 0, turned?: [number, "x" | "y" | "z"], jitter = 0.12) {
    const g = new THREE.BoxGeometry(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0)).toNonIndexed();
    if (turned) {
      if (turned[1] === "x") g.rotateX(turned[0]);
      else if (turned[1] === "y") g.rotateY(turned[0]);
      else g.rotateZ(turned[0]);
    }
    g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    this.take(g, hex, part, jitter);
  }
  take(g: THREE.BufferGeometry, hex: string, part = 0, jitter = 0.12) {
    this.n = (this.n * 16807) % 2147483647;
    this.c.set(hex).multiplyScalar(1 + ((this.n / 2147483647) * 2 - 1) * jitter);
    const p = g.getAttribute("position");
    const n = g.getAttribute("normal");
    for (let i = 0; i < p.count; i++) {
      this.pos.push(p.getX(i), p.getY(i), p.getZ(i));
      this.nor.push(n.getX(i), n.getY(i), n.getZ(i));
      this.col.push(this.c.r, this.c.g, this.c.b);
      this.part.push(part);
    }
    g.dispose();
  }
  /** A pole between two points. */
  pole(a: [number, number, number], b: [number, number, number], r: number, hex: string, part = 0) {
    const [va, vb] = [new THREE.Vector3(...a), new THREE.Vector3(...b)];
    const g = new THREE.CylinderGeometry(r, r * 1.1, va.distanceTo(vb), 6, 1).toNonIndexed();
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), vb.clone().sub(va).normalize()));
    g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    this.take(g, hex, part);
  }
  make() {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute("aPart", new THREE.Float32BufferAttribute(this.part, 1));
    return g;
  }
}

const NEW = "#b98a56"; // wood just hewn
const FRAME = "#a87b49";
const INSIDE = "#5a3f26";
const DARK = "#0c0906";

/** The hull, its frame, its decks and its roof. */
export function arkGeometry() {
  const b = new Boxes();
  const T = 0.35;
  // --- The frame: posts on both sides and the ends, beams across, braces ---------
  const bays = 30;
  const step = (ARK.long - 1.4) / bays;
  for (let i = 0; i <= bays; i++) {
    const x = -L + 0.7 + i * step;
    const blocked = Math.abs(x) < DOOR.half + 0.3;
    for (const s of [-1, 1]) {
      const z = s * (W - T - 0.25);
      if (!(s > 0 && (blocked || Math.abs(x - WINDOW.x) < 1.7))) b.add([x - 0.2, 0.3, z - 0.22, x + 0.2, EAVES, z + 0.22], FRAME);
      if (i < bays && i % 2 === 0 && !(s > 0 && (Math.abs(x + step / 2) < 7 || Math.abs(x + step / 2 - WINDOW.x) < 5)))
        for (const k of [0, 1, 2]) b.pole([x + (i % 4 ? 0 : step), DECKS[k], z], [x + (i % 4 ? step : 0), (DECKS[k + 1] ?? WALL) - 0.1, z], 0.13, FRAME);
    }
    for (const y of DECKS) b.add([x - 0.18, y - 0.45, -W + 0.6, x + 0.18, y - 0.1, blocked && y > 2 && y < 7 ? 4 : W - 0.6], FRAME);
    // Two rows of posts within, under the beams.
    for (const z of Math.abs(x) < 7 ? [-3.7] : [-3.7, 3.7]) b.add([x - 0.16, 0.8, z - 0.16, x + 0.16, EAVES + 0.2, z + 0.16], FRAME);
    b.add([x - 0.16, EAVES - 0.1, -W + 0.2, x + 0.16, EAVES + 0.16, W - 0.2], FRAME);
  }
  for (const s of [-1, 1]) for (let z = -W + 2.2; z < W - 1; z += 3.7) b.add([s * (L - 0.75) - 0.2, 0.3, z - 0.2, s * (L - 0.75) + 0.2, EAVES, z + 0.2], FRAME);
  // --- The bottom and the decks --------------------------------------------------
  b.add([-L, 0, -W, L, 0.5, W], NEW);
  b.add([-L + 0.4, DECKS[0] - 0.1, -W + 0.4, L - 0.4, DECKS[0] + 0.15, W - 0.4], INSIDE);
  // The middle deck is open behind the door, which is taller than a storey.
  const hall = 7;
  b.add([-L + 0.4, DECKS[1] - 0.1, -W + 0.4, L - 0.4, DECKS[1] + 0.05, 3.8], INSIDE);
  for (const s of [-1, 1]) b.add([s * hall, DECKS[1] - 0.1, 3.8, s * (L - 0.4), DECKS[1] + 0.05, W - 0.4], INSIDE);
  b.add([-L + 0.4, DECKS[2] - 0.1, -W + 0.4, L - 0.4, DECKS[2] + 0.15, W - 0.4], INSIDE);
  // The hall seen through the open door: partitions, darker with depth.
  b.add([-hall, 1, 3.6, hall, DECKS[2] - 0.1, 3.8], "#2a1b10", 1);
  for (const s of [-1, 1]) b.add([s * hall - 0.1, 1, 3.8, s * hall + 0.1, DECKS[2] - 0.1, W - 0.4], "#38261a", 1);
  // --- The planking --------------------------------------------------------------
  const D = DOOR;
  const V = WINDOW;
  const side: [number, number, number, number][] = [
    // x0, x1, y0, y1 round the door and the window
    [-L, V.x - V.half, 0.2, WALL],
    [V.x - V.half, V.x + V.half, 0.2, V.sill],
    [V.x - V.half, V.x + V.half, V.top, WALL],
    [V.x + V.half, -D.half, 0.2, WALL],
    [-D.half, D.half, 0.2, D.sill],
    [-D.half, D.half, D.top, WALL],
    [D.half, L, 0.2, WALL],
  ];
  // Cut in lengths: the light and the pitch vary over them.
  for (const [x0, x1, y0, y1] of side) b.add([x0, y0, W - T, x1, y1, W], NEW, 1, undefined, 0);
  b.add([-L, 0.2, -W, L, WALL, -W + T], NEW, 1, undefined, 0);
  for (const s of [-1, 1]) b.add([s * L, 0.2, -W + T, s * (L - T), WALL, W - T], NEW, 1, undefined, 0);
  // The storeys' beams seen outside, the corner posts, the door's and the window's frames.
  for (const y of [DECKS[1], DECKS[2]]) {
    b.add([-L - 0.12, y - 0.22, -W - 0.12, L + 0.12, y + 0.14, -W], NEW, 1);
    for (const s of [-1, 1]) b.add([s * L, y - 0.22, -W, s * (L + 0.12), y + 0.14, W], NEW, 1);
    const cuts = y < D.top ? [[-L - 0.12, -D.half - 0.3], [D.half + 0.3, L + 0.12]] : [[-L - 0.12, L + 0.12]];
    for (const [x0, x1] of cuts) b.add([x0, y - 0.22, W, x1, y + 0.14, W + 0.12], NEW, 1);
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add([sx * L - 0.3, 0, sz * W - 0.3, sx * L + 0.3, WALL, sz * W + 0.3], NEW, 1);
  for (const s of [-1, 1]) {
    b.add([s * D.half, D.sill - 0.2, W - 0.4, s * (D.half + 0.35), D.top + 0.35, W + 0.2], NEW, 1);
    b.add([V.x + s * V.half, V.sill - 0.2, W - 0.4, V.x + s * (V.half + 0.18), V.top + 0.2, W + 0.12], NEW, 1);
  }
  b.add([-D.half, D.top, W - 0.4, D.half, D.top + 0.35, W + 0.2], NEW, 1);
  b.add([-D.half, D.sill - 0.25, W - 0.4, D.half, D.sill, W + 0.2], NEW, 1);
  b.add([V.x - V.half, V.sill - 0.18, W - 0.4, V.x + V.half, V.sill, W + 0.3], NEW, 1);
  // Behind the window, the dark of the upper deck.
  b.add([V.x - 3, DECKS[2], W - 3.2, V.x + 3, WALL, W - 3], DARK, 2, undefined, 0);
  for (const s of [-1, 1]) b.add([V.x + s * 3, DECKS[2], W - 3.2, V.x + s * 3.1, WALL, W - 0.4], DARK, 2, undefined, 0);
  // --- The opening all round and the roof ------------------------------------------
  b.add([-L + 0.9, WALL - 0.1, -W + 0.9, L - 0.9, EAVES + 0.05, W - 0.9], DARK, 2, undefined, 0);
  for (let i = 0; i <= 44; i++) for (const s of [-1, 1]) b.add([-L + 0.2 + (i * (ARK.long - 0.7)) / 44, WALL - 0.05, s * W - s * 0.32, -L + 0.5 + (i * (ARK.long - 0.7)) / 44, EAVES + 0.03, s * W - s * 0.04], NEW, 2);
  for (let i = 0; i <= 7; i++) for (const s of [-1, 1]) b.add([s * L - s * 0.32, WALL - 0.05, -W + 0.2 + (i * (ARK.wide - 0.7)) / 7, s * L - s * 0.04, EAVES + 0.03, -W + 0.5 + (i * (ARK.wide - 0.7)) / 7], NEW, 2);
  // A ridge a codo high over half its width: all but flat.
  const over = 0.7;
  const rise = Math.atan2(0.5, W + over);
  const slab = Math.hypot(W + over, 0.5);
  for (const s of [-1, 1]) {
    const g = new THREE.BoxGeometry(ARK.long + over * 2, 0.3, slab).toNonIndexed();
    g.rotateX(s * rise).translate(0, EAVES + 0.15 + 0.25, (s * (W + over)) / 2);
    b.take(g, NEW, 2, 0);
  }
  return b.make();
}

/** The door: one leaf, hung on its left post (its own x = 0), shut in the opening. */
export function doorGeometry() {
  const b = new Boxes();
  const w = DOOR.half * 2 - 0.06;
  const h = DOOR.top - DOOR.sill - 0.06;
  b.add([0.03, 0.03, -0.16, w, h, 0.1], NEW, 1, undefined, 0);
  for (const y of [0.7, h / 2, h - 0.7]) b.add([0.05, y - 0.18, 0.1, w - 0.05, y + 0.18, 0.24], NEW, 1);
  b.pole([0.4, 0.9, 0.17], [w - 0.4, h / 2 - 0.2, 0.17], 0.1, NEW, 1);
  b.pole([0.4, h / 2 + 0.2, 0.17], [w - 0.4, h - 0.9, 0.17], 0.1, NEW, 1);
  return b.make();
}

/** The ramp from the ground up to the door's sill. */
export function rampGeometry() {
  const b = new Boxes();
  const long = RAMP.to - RAMP.from;
  const a = Math.atan2(DOOR.sill + 0.1, long);
  const n = 26;
  for (let i = 0; i < n; i++) {
    const k = (i + 0.5) / n;
    const z = RAMP.from + k * long;
    const y = DOOR.sill * (1 - k);
    b.add([-RAMP.half, y - 0.12, z - long / n / 2 + 0.01, RAMP.half, y, z + long / n / 2 - 0.01], i % 3 ? "#8d6a43" : "#7c5b38", 0, [a, "x"], 0.16);
  }
  for (const s of [-1, 1]) {
    b.pole([s * (RAMP.half - 0.1), DOOR.sill - 0.2, RAMP.from], [s * (RAMP.half - 0.1), -0.15, RAMP.to], 0.16, "#6b4d2f");
    for (const k of [0.15, 0.45]) b.pole([s * (RAMP.half - 0.3), -0.3, RAMP.from + k * long], [s * (RAMP.half - 0.3), DOOR.sill * (1 - k) - 0.1, RAMP.from + k * long], 0.14, "#6b4d2f");
  }
  return b.make();
}

/** The heights of the scaffold's platforms (metres): the family works on them. */
export const PLATFORMS = [3.4, 7, 10.4];
/** How far out from the ark's side they stand. */
export const PLATFORM = { from: W + 0.7, to: W + 2.9 };
/** Poles lashed together along the door's side and round one end, with ladders. */
export function scaffoldGeometry() {
  const b = new Boxes();
  const wood = "#8a6b46";
  const [z0, z1] = [PLATFORM.from, PLATFORM.to];
  const xs: number[] = [];
  for (let x = -L + 1; x <= L - 0.5; x += 5.05) xs.push(x);
  for (const x of xs) {
    if (Math.abs(x) < 4) continue;
    const top = 12.2 + Math.sin(x * 3.1) * 0.8;
    for (const z of [z0, z1]) b.pole([x, -0.3, z], [x + Math.sin(x) * 0.08, top, z], 0.09, wood);
    for (const y of PLATFORMS) b.pole([x, y - 0.12, z0 - 0.4], [x, y - 0.12, z1 + 0.4], 0.07, wood);
  }
  for (const [i, y] of PLATFORMS.entries())
    for (const s of [-1, 1]) {
      const [a, e] = [4.6, L - 1];
      for (const z of [z0, z1]) b.pole([s * a, y - 0.02 + (z === z1 ? 1 : 0), z + 0.1], [s * e, y - 0.02 + (z === z1 ? 1 : 0), z + 0.1], 0.06, wood);
      // Its planks, laid loose.
      for (let x = a; x < e - 1; x += 4.4) for (let k = 0; k < 4; k++) b.add([s * x, y, z0 + 0.08 + k * 0.54, s * Math.min(e, x + 4.6), y + 0.06, z0 + 0.56 + k * 0.54], "#a5835a", 0, [Math.sin(x * 7 + k * 3 + i) * 0.01, "y"], 0.2);
    }
  for (let i = 0; i + 1 < xs.length; i += 2) if (Math.abs(xs[i]) > 9) b.pole([xs[i], 0, z1 + 0.1], [xs[i + 1], PLATFORMS[1], z1 + 0.1], 0.07, wood);
  // Ladders.
  for (const [x, y0, y1] of [[-30, 0, 3.4], [-26, 3.4, 7], [31, 0, 3.4], [36, 3.4, 7], [40, 7, 10.4]]) {
    const z = z1 + 0.9;
    const top = z1 + 0.05;
    for (const s of [-0.25, 0.25]) b.pole([x + s, y0, z + 0.4], [x + s, y1 + 0.9, top], 0.05, "#7a5a36");
    for (let k = 0; k < 10; k++) {
      const f = k / 10;
      b.pole([x - 0.28, y0 + 0.3 + f * (y1 - y0), z + 0.4 - f * (z + 0.4 - top)], [x + 0.28, y0 + 0.3 + f * (y1 - y0), z + 0.4 - f * (z + 0.4 - top)], 0.035, "#7a5a36");
    }
  }
  return b.make();
}

/** Where the pitch boils (metres, x and z). */
export const POTS: [number, number][] = [[14, 25], [18, 27.5], [-44, 24]];
/** The yard: logs, sawn planks in stacks, trestles, the pots of pitch on their stones. */
export function yardGeometry() {
  const b = new Boxes();
  const stack = (x: number, z: number, long: number, rows: number, high: number, hex: string, turn = 0) => {
    for (let y = 0; y < high; y++)
      for (let k = 0; k < rows; k++) {
        const o = Math.sin(y * 5 + k * 3 + x) * 0.25;
        b.add([x - long / 2 + o, 0.12 + y * 0.17, z + k * 0.42, x + long / 2 + o, 0.26 + y * 0.17, z + 0.37 + k * 0.42], hex, 0, turn ? [turn, "y"] : undefined, 0.2);
      }
  };
  stack(-21, 25, 7, 5, 7, "#c39a66");
  stack(-31, 27, 6, 4, 5, "#b98d59");
  stack(33, 24, 8, 5, 6, "#c8a06c");
  // Logs in their bark.
  for (const [x, z, n] of [[-52, 28, 4], [46, 29, 5]]) for (let r = 0; r < n; r++) for (let k = 0; k < n - r; k++) b.pole([x - 5 + Math.sin(k + r) * 0.4, 0.42 + r * 0.72, z + k * 0.86 + r * 0.43], [x + 5, 0.42 + r * 0.72, z + k * 0.86 + r * 0.43], 0.42, "#5d432c");
  // Trestles with a beam being hewn.
  for (const x of [-9, 25]) {
    for (const s of [-2, 2]) for (const e of [-1, 1]) b.pole([x + s + 0.1, 0, 29 + e * 0.5], [x + s, 0.85, 29], 0.07, "#6b4d2f");
    b.add([x - 3.4, 0.85, 28.8, x + 3.4, 1.2, 29.2], "#c39a66");
  }
  for (const [x, z] of POTS) {
    for (let k = 0; k < 7; k++) b.add([x + Math.cos(k * 0.9) * 0.75 - 0.2, 0, z + Math.sin(k * 0.9) * 0.75 - 0.2, x + Math.cos(k * 0.9) * 0.75 + 0.2, 0.34, z + Math.sin(k * 0.9) * 0.75 + 0.2], "#6f675c", 0, [k, "y"], 0.2);
    b.take(new THREE.CylinderGeometry(0.72, 0.5, 0.75, 12).toNonIndexed().translate(x, 0.75, z), "#3a332c");
    b.take(new THREE.CylinderGeometry(0.62, 0.62, 0.03, 12).toNonIndexed().translate(x, 1.13, z), "#050403");
  }
  return b.make();
}

/** Jars, baskets and sacks by the ramp: food for all of them (Génesis 6:21). */
export function storesGeometry() {
  const b = new Boxes();
  const at: [number, number][] = [[-7, 16], [-8.2, 16.8], [-7.6, 18.2], [-9.4, 17.6], [-6.6, 19.4], [-9, 19.2], [-10.6, 16.4], [-10.4, 18.8]];
  // (0.66: a basket 70 cm across and a jar to the hip, not to the chest.)
  const S = 0.66;
  at.forEach(([x, z], i) => {
    if (i % 3 === 0) {
      // A basket heaped with grain.
      b.take(new THREE.CylinderGeometry(0.55, 0.42, 0.6, 12).scale(S, S, S).toNonIndexed().translate(x, 0.3 * S, z), "#a17a45");
      b.take(new THREE.SphereGeometry(0.5, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.5, 1).scale(S, S, S).toNonIndexed().translate(x, 0.56 * S, z), "#d8b565");
    } else if (i % 3 === 1) b.take(new THREE.SphereGeometry(0.5, 10, 8).scale(0.95, 0.75, 0.7).scale(S, S, S).toNonIndexed().translate(x, 0.35 * S, z), "#b7a27c");
    else {
      b.take(new THREE.SphereGeometry(0.42, 12, 9).scale(1, 1.25, 1).scale(S, S, S).toNonIndexed().translate(x, 0.5 * S, z), "#9c5f3b");
      b.take(new THREE.CylinderGeometry(0.17, 0.2, 0.25, 10).scale(S, S, S).toNonIndexed().translate(x, 1.08 * S, z), "#8c5434");
    }
  });
  return b.make();
}

/** The altar Noé builds (Génesis 8:20): undressed stones, wood on it. */
export function* altarSteps(): Generator<unknown, THREE.BufferGeometry, undefined> {
  const b = new Boxes();
  // Field stones as they came, the larger below, no two alike.
  for (let y = 0; y < 4; y++) {
    if (y) yield;
    const [n, m, w] = [y < 2 ? 5 : 4, y < 2 ? 4 : 3, 1.3 - y * 0.07];
    for (let i = 0; i < n; i++)
      for (let k = 0; k < m; k++) {
        const o = (s: number) => Math.sin(i * 7.3 + k * 5.1 + y * 11.7 + s);
        const g = new THREE.IcosahedronGeometry(1, 1);
        const p = g.getAttribute("position");
        for (let v = 0; v < p.count; v++) {
          // Bulging toward a block: stones that sit on one another.
          const [px, py, pz] = [p.getX(v), p.getY(v), p.getZ(v)];
          const e = 1 / Math.pow(Math.abs(px) ** 3.4 + Math.abs(py) ** 3.4 + Math.abs(pz) ** 3.4, 1 / 3.4);
          const r = e * (0.93 + 0.1 * Math.sin(px * 5 + o(1) * 6) * Math.cos(pz * 4 + py * 3 + o(2) * 5));
          p.setXYZ(v, px * r, py * r, pz * r);
        }
        g.scale(0.32 + o(3) * 0.05, 0.22 + o(4) * 0.025, 0.3 + o(5) * 0.04).rotateY(o(6) * 0.5).rotateZ(o(7) * 0.1);
        g.translate(-w + 0.3 + (i * (w * 2 - 0.6)) / (n - 1) + o(8) * 0.05, -0.1 + y * 0.38, -w * 0.74 + 0.25 + (k * (w * 1.48 - 0.5)) / (m - 1) + o(9) * 0.05);
        g.computeVertexNormals();
        b.take(g, "#8f8778", 0, 0.3);
      }
  }
  for (let i = 0; i < 6; i++) b.pole([-0.85, 1.3 + (i % 2) * 0.12, -0.6 + i * 0.24], [0.85, 1.32 + (i % 2) * 0.1, -0.55 + i * 0.22], 0.08, "#5a4028");
  return b.make();
}

/** The ark's shade on the ground round it, darkest at its foot (no shadow maps by default). */
export function shadeGeometry() {
  const out = 5;
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const ring = (r: number, a: number) => {
    for (const [x, z] of [[-L - r, -W - r], [L + r, -W - r], [L + r, W + r], [-L - r, W + r]]) {
      pos.push(x, 0.06, z);
      col.push(0, 0, 0, a);
    }
  };
  ring(-1, 0.75);
  ring(0.6, 0.6);
  ring(2, 0.25);
  ring(out, 0);
  for (let r = 0; r < 3; r++) for (let k = 0; k < 4; k++) {
    const [a, b] = [r * 4 + k, r * 4 + ((k + 1) % 4)];
    idx.push(a, a + 4, b, b, a + 4, b + 4);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 4));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
