// Things made in code for the scenes of Pablo's journeys (tableau.ts PROPS):
// the stairs down from the Antonia to the temple's court (Hechos 21:35, 40),
// the two chains (21:33), the house of three floors in Troas (20:8, 9), the
// stones at Listra (14:19), Lidia's purple (16:14) and the tentmakers' court
// in Corinto (18:3). What each looked like is ours: the accounts only name them.
//
// Metres, y = 0 the ground. In here x is to the right for someone looking
// along z, as in the tableaux' data; a mesh's own x is to the left, so every
// x is turned over as it is written (`at`).
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { Builder } from "./buildings";
import { box, rocks, tinted } from "./tableau";

const rnd = (i: number) => (((Math.sin(i * 127.1) * 43758.5453) % 1) + 1) % 1;
const [PLASTER, WOOD, TILE, DARK, ASHLAR] = ["#e6dcc6", "#5c4128", "#b0552f", "#2a2019", "#d3c8ae"];
/** A builder that takes x to the right. */
function builder(seed: number) {
  const b = new Builder(seed);
  const at = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, hex: string, jitter = 0.05) => b.box(-x1, y0, z0, -x0, y1, z1, hex, jitter);
  return { b, at };
}

/** How the flight stands: its foot at z = 0, its steps up to `top`, and the landing before the fortress's wall. */
export const STAIRS = { half: 4, steps: 22, tread: 0.36, rise: 0.18, wall: 12.95 };
/** A flight from the court up to a gate in the Antonia's south wall (its middle at the foot of the first step). */
export function fortStairs() {
  const { half, steps, tread, rise, wall } = STAIRS;
  const { b, at } = builder(61);
  const run = steps * tread;
  const top = steps * rise;
  // (Plain: the stones' chips and stains of the walls came out the same on every riser.)
  b.plain = true;
  for (let i = 0; i < steps; i++) {
    // Each a few stones long, so no step is one bare bar.
    const cuts = [-half, -half * 0.45 - rnd(i), half * 0.3 + rnd(i + 40), half];
    for (let k = 0; k < 3; k++) at(cuts[k] + 0.01, -0.3, i * tread, cuts[k + 1] - 0.01, (i + 1) * rise, (i + 1) * tread + 0.03, "#cbbfa5", 0.07);
  }
  b.plain = false;
  at(-half, -0.3, run, half, top, wall, ASHLAR, 0.02);
  // Low walls up both sides, in steps, and along the landing.
  for (const s of [-1, 1]) {
    const [x0, x1] = [Math.min(s * half, s * (half + 0.55)), Math.max(s * half, s * (half + 0.55))];
    for (let i = 0; i < 6; i++) at(x0, -0.3, (i * run) / 6, x1, (((i + 1) * steps) / 6) * rise + 0.5, ((i + 1) * run) / 6, ASHLAR, 0.05);
    at(x0, -0.3, run, x1, top + 0.95, wall, ASHLAR, 0.03);
  }
  // The gate: jambs, a lintel and the dark way in.
  at(-1.5, top, wall - 0.3, 1.5, top + 3.4, wall + 0.4, DARK, 0);
  for (const s of [-1, 1]) at(Math.min(s * 1.5, s * 2.3), top, wall - 0.55, Math.max(s * 1.5, s * 2.3), top + 3.4, wall + 0.4, "#ddd2b8", 0.03);
  at(-2.6, top + 3.4, wall - 0.65, 2.6, top + 4.2, wall + 0.4, "#ddd2b8", 0.02);
  return b.geometry();
}

/** Two chains from the wrists of someone bound (codeClips.ts BOUND) to the belts of the soldiers a step to each side and behind him; and one turn round each wrist. */
export function chains() {
  const links: THREE.BufferGeometry[] = [];
  const iron = "#6b6660";
  for (const s of [-1, 1]) {
    const [from, to] = [new THREE.Vector3(s * 0.12, 1.05, 0.29), new THREE.Vector3(s * 0.8, 0.98, -0.12)];
    links.push(tinted(new THREE.TorusGeometry(0.047, 0.012, 6, 14).rotateY(0.4 * s).translate(from.x, from.y + 0.02, from.z), iron, s));
    const N = 24;
    const p = (k: number) => from.clone().lerp(to, k).add(new THREE.Vector3(0, -0.34 * 4 * k * (1 - k), 0));
    for (let i = 0; i < N; i++) {
      const [a, c] = [p(i / N), p((i + 1) / N)];
      const g = new THREE.TorusGeometry(0.021, 0.006, 5, 9).scale(1, 1.45, 1);
      if (i % 2) g.rotateY(Math.PI / 2);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), c.clone().sub(a).normalize()));
      links.push(tinted(g.translate((a.x + c.x) / 2, (a.y + c.y) / 2, (a.z + c.z) / 2), iron, i));
    }
  }
  return mergeGeometries(links);
}

/**
 * A house of three floors, its front on the street (z = -2) and behind it, at
 * the top, the room where they met (Hechos 20:8), open toward z = -8 for the
 * camera. The windows of that floor are real openings; in the right one sat
 * Eutico. Its lamps' flames are in the tableau's data.
 */
export const ROOM = { floor: 6.2, half: 4.4, front: -2, back: -8, high: 2.9, windows: [[-2.4, -1], [0.9, 2.3]], sill: 0.55, lintel: 2.15 };
export function upperRoom() {
  const { floor, half, front, back, high, windows, sill, lintel } = ROOM;
  const { b, at } = builder(29);
  const inner = front - 0.35;
  // The two floors below, with a door and small windows shut for the night.
  at(-half, -1, back, half, floor - 0.25, front, PLASTER, 0.02);
  at(-half - 0.03, -1, back - 0.03, half + 0.03, 0.75, front + 0.03, "#8f8069", 0.04);
  at(-0.75, 0, front - 0.05, 0.75, 2.35, front + 0.07, WOOD, 0.02);
  at(-0.62, 0, front, 0.62, 2.2, front + 0.09, "#4a3420", 0.02);
  for (const [x, y] of [[-2.9, 1.2], [2.9, 1.2], [-1.7, 4.1], [1.6, 4.1]]) {
    at(x - 0.5, y - 0.08, front, x + 0.5, y + 1.05, front + 0.07, WOOD, 0.03);
    for (const s of [-1, 1]) at(x + (s < 0 ? -0.42 : 0.02), y, front, x + (s < 0 ? -0.02 : 0.42), y + 0.95, front + 0.1, "#4f3822", 0.12);
  }
  // Where the beams of each floor come out.
  for (const y of [2.9, floor - 0.25]) for (let x = -half + 0.5; x < half; x += 0.9) at(x - 0.08, y - 0.16, front - 0.1, x + 0.08, y, front + 0.2, WOOD, 0.1);
  // The room: boards, three walls and the ceiling's beams.
  for (let i = 0; i < 20; i++) at(-half + (i * 2 * half) / 20 + 0.01, floor - 0.25, back - 0.1, -half + ((i + 1) * 2 * half) / 20 - 0.01, floor, front, "#6f4f31", 0.16);
  for (const s of [-1, 1]) at(Math.min(s * half, s * (half - 0.35)), floor - 0.25, back, Math.max(s * half, s * (half - 0.35)), floor + high, front, PLASTER, 0.02);
  const cuts = [-half, ...windows.flat(), half];
  for (let i = 0; i < cuts.length; i += 2) at(cuts[i], floor - 0.25, inner, cuts[i + 1], floor + high, front, PLASTER, 0.02);
  for (const [x0, x1] of windows) {
    at(x0, floor - 0.25, inner, x1, floor + sill, front, PLASTER, 0.02);
    at(x0, floor + lintel, inner, x1, floor + high, front, PLASTER, 0.02);
    at(x0 - 0.1, floor + sill - 0.07, inner - 0.08, x1 + 0.1, floor + sill, front + 0.12, WOOD, 0.05);
    at(x0 - 0.12, floor + lintel, inner - 0.04, x1 + 0.12, floor + lintel + 0.14, front + 0.05, WOOD, 0.05);
    // Its shutters, open against the wall outside.
    for (const [a, c] of [[x0 - 0.72, x0 - 0.05], [x1 + 0.05, x1 + 0.72]]) at(a, floor + sill, front, c, floor + lintel, front + 0.07, "#6a4c2e", 0.08);
  }
  // Its back wall has one side only: seen through the windows from the street, and not in the way of the camera behind it.
  const wall = [[half, floor], [half, floor + high], [-half, floor + high], [-half, floor]].map(([x, y]) => [x, y, back + 0.05]);
  b.face(wall[3], wall[0], wall[1], wall[2], "#f2dfb4");
  // The ceiling, seen from below: a box has no underside, and the sky would show through.
  const under = floor + high - 0.01;
  b.face([-half, under, back], [half, under, back], [half, under, front], [-half, under, front], "#e6cf9f");
  for (let z = back + 0.4; z < front; z += 0.8) at(-half, floor + high - 0.2, z - 0.08, half, floor + high, z + 0.08, WOOD, 0.1);
  at(-half - 0.05, floor + high, back - 0.05, half + 0.05, floor + high + 0.16, front + 0.05, "#7a5a3a", 0.02);
  b.hip(-half - 0.45, back - 0.45, half + 0.45, front + 0.45, floor + high + 0.16, 1.5, TILE);
  // Clay lamps on brackets, and two on stands (the flames: tableaux.json `lamps`).
  b.plain = true;
  const lamp = (x: number, y: number, z: number) => at(x - 0.07, y - 0.055, z - 0.05, x + 0.07, y - 0.01, z + 0.07, "#a9673f", 0.1);
  for (const z of [-7.2, -5.2, -3.3])
    for (const s of [-1, 1]) {
      lamp(s * 3.9, floor + 1.6, z);
      at(s * 3.95 - 0.12, floor + 1.51, z - 0.1, s * 3.95 + 0.12, floor + 1.545, z + 0.1, WOOD, 0.1);
    }
  for (const x of [-3.2, 0.42, 3.2]) {
    lamp(x, floor + 1.7, -2.5);
    at(x - 0.12, floor + 1.61, -2.62, x + 0.12, floor + 1.645, -2.34, WOOD, 0.1);
  }
  for (const [x, z] of [[-3.3, -6.3], [3.3, -4.2]]) {
    lamp(x, floor + 1.15, z);
    at(x - 0.03, floor, z - 0.03, x + 0.03, floor + 1.1, z + 0.03, "#7a5236", 0.1);
    at(x - 0.17, floor, z - 0.17, x + 0.17, floor + 0.05, z + 0.17, "#7a5236", 0.1);
  }
  for (const x of [-1.15, 1.15]) {
    lamp(x, 1.95, front + 0.17);
    at(x - 0.1, 1.86, front, x + 0.1, 1.895, front + 0.28, WOOD, 0.1);
  }
  b.plain = false;
  return b.geometry();
}

/** Stones as big as a fist or two, lying about. */
export function bigStones() {
  const list = Array.from({ length: 22 }, (_, i) => {
    const [a, r] = [i * 2.4 + rnd(i), 0.75 + 2.1 * Math.sqrt(rnd(i + 30))];
    const w = 0.1 + 0.12 * rnd(i + 60);
    return [Math.cos(a) * r, w * 0.28, Math.sin(a) * r, w, w * 0.75, w * (0.8 + 0.4 * rnd(i + 90))];
  });
  return rocks(list, 3, ["#a89a80", "#8f8370", "#b8aa8c", "#7f7565"]);
}

/** Folded lengths of purple cloth on a mat, for whoever sold them. */
export function dyedCloth() {
  const parts = [box(1.15, 0.025, 0.62, 0, 0.02, 0, "#a08555")];
  const dyes = ["#6a2a5e", "#7e3468", "#93405f", "#59295f", "#a2587a"];
  for (const [n, x] of [[4, -0.34], [6, 0], [4, 0.35]])
    for (let i = 0; i < n; i++) {
      const g = new THREE.BoxGeometry(0.3 - 0.03 * rnd(i + n), 0.034, 0.42 - 0.04 * rnd(i + 9), 8, 3, 8);
      const p = g.getAttribute("position");
      // Soft: its edges rounded and sagging, its corners not sharp.
      for (let v = 0; v < p.count; v++) {
        const [x0, y0, z0] = [p.getX(v), p.getY(v), p.getZ(v)];
        const edge = Math.max(Math.abs(x0) / 0.15, Math.abs(z0) / 0.21);
        const far = Math.max(0, (Math.abs(x0) / 0.15) ** 4 + (Math.abs(z0) / 0.21) ** 4 - 1);
        p.setXYZ(v, x0 * (1 - 0.06 * far) * (1 - 60 * y0 * y0), y0 * (1 - 0.35 * edge ** 6) - 0.006 * edge ** 4 + 0.003 * Math.sin(x0 * 30 + i * 2) , z0 * (1 - 0.06 * far) * (1 - 45 * y0 * y0));
      }
      g.computeVertexNormals();
      parts.push(tinted(g.rotateY((rnd(i * 3 + n) - 0.5) * 0.2).translate(x + (rnd(i + n * 5) - 0.5) * 0.03, 0.052 + i * 0.034, (rnd(i * 2 + n) - 0.5) * 0.04), dyes[(i * 2 + n) % 5], i));
    }
  // One length shaken out over the grass, to be looked at.
  const g = new THREE.PlaneGeometry(0.42, 1.05, 10, 26).rotateX(-Math.PI / 2);
  const p = g.getAttribute("position");
  for (let v = 0; v < p.count; v++) {
    const [x, z] = [p.getX(v), p.getZ(v)];
    const k = Math.min(1, Math.max(0, (0.3 - z) / 0.25)); // 1 on the pile
    p.setXYZ(v, x + 0.05 * Math.sin(z * 5), 0.03 + 0.17 * k * k * (3 - 2 * k) + 0.012 * Math.sin(x * 40 + z * 9) * (1 - k) + 0.01 * Math.sin(z * 31), z);
  }
  g.computeVertexNormals();
  parts.push(tinted(g.rotateY(-0.12).translate(0.35, 0, 0.42), "#8a3a68", 2));
  return mergeGeometries(parts);
}

/** Dark cloth of goat hair over the knees of someone who sits, down to the ground and along it. */
export function tentCloth() {
  const [W, L] = [18, 40];
  // How it lies, from the lap out: ahead, up.
  const line: [number, number][] = [[0.13, 0.67], [0.3, 0.69], [0.54, 0.68], [0.67, 0.54], [0.71, 0.28], [0.78, 0.07], [0.95, 0.035], [1.3, 0.03], [1.62, 0.025]];
  const pos: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  for (let j = 0; j <= L; j++) {
    const k = (j / L) * (line.length - 1);
    const i = Math.min(line.length - 2, Math.floor(k));
    const t = k - i;
    const [z, y] = [0, 1].map((c) => line[i][c] + (line[i + 1][c] - line[i][c]) * (t * t * (3 - 2 * t)));
    for (let n = 0; n <= W; n++) {
      const u = (n / W) * 2 - 1;
      const down = Math.min(1, j / L / 0.35);
      const fold = 0.028 * Math.sin(u * 13 + j * 0.12) * down + 0.02 * Math.sin(u * 5.3 + j * 0.31);
      const x = u * (0.42 + 0.3 * (j / L)) + 0.05 * Math.sin(j * 0.4);
      // It hangs off the outside of the knees too.
      const side = j < L * 0.45 ? Math.max(0, Math.abs(u) - 0.7) * 0.55 : 0;
      pos.push(x, Math.max(0.012, y + (y > 0.1 ? fold * 0.5 : Math.abs(fold)) - side), z + (y > 0.1 && y < 0.6 ? fold : 0));
      uv.push(u, j / L);
      if (j && n) {
        const v = j * (W + 1) + n;
        index.push(v - W - 2, v - 1, v, v - W - 2, v, v - W - 1);
      }
    }
  }
  const sheet = (list: number[], drop: number) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos.map((v, i) => (i % 3 === 1 ? v - drop : v)), 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(list);
    g.computeVertexNormals();
    return tinted(g, drop ? "#44362a" : "#5f4c3a", 3);
  };
  // Both its sides.
  return mergeGeometries([sheet(index, 0), sheet(index.map((_, i) => index[i - (i % 3) + 2 - (i % 3)]), 0.008)]);
}

/**
 * The court where they worked: a plastered wall with a door behind, an awning
 * of the same dark cloth on poles, lengths of it hung on a frame and rolled,
 * and their tools on a low table. (z ahead; the camera looks along it.)
 */
export function workshop() {
  const { b, at } = builder(83);
  const [half, back] = [4.6, 3.6];
  at(-half, -0.8, back, half, 3.1, back + 0.35, PLASTER, 0.02);
  // (Painted, not brick.)
  b.plain = true;
  at(-half - 0.02, -0.8, back - 0.03, half + 0.02, 0.8, back + 0.1, "#8f4634", 0.03);
  b.plain = false;
  at(-half - 0.15, 3.1, back - 0.15, half + 0.15, 3.24, back + 0.5, TILE, 0.04);
  at(1.5, -0.1, back - 0.06, 2.7, 2.25, back + 0.05, WOOD, 0.03);
  at(1.62, 0, back - 0.08, 2.58, 2.12, back + 0.05, DARK, 0);
  for (const s of [-1, 1]) {
    at(Math.min(s * half, s * (half + 0.35)), -0.8, -0.6, Math.max(s * half, s * (half + 0.35)), 2.2, back + 0.35, PLASTER, 0.03);
    at(Math.min(s * (half - 0.08), s * (half + 0.43)), 2.2, -0.68, Math.max(s * (half - 0.08), s * (half + 0.43)), 2.33, back + 0.43, TILE, 0.04);
  }
  b.plain = true;
  // The awning, sagging between its poles and its cords.
  const [ax, z0, z1] = [3.1, 0.35, back - 0.02];
  for (const x of [-ax, ax]) at(x - 0.045, -0.3, z0 - 0.045, x + 0.045, 2.5, z0 + 0.045, WOOD, 0.1);
  const [N, M] = [16, 6];
  const top = (i: number, k: number) => {
    const [u, v] = [i / N, k / M];
    return [-(ax + 0.15) + u * 2 * (ax + 0.15), 2.48 + 0.42 * v - 0.13 * Math.sin(u * Math.PI) ** 2 - 0.09 * Math.sin(v * Math.PI), z0 - 0.12 + v * (z1 - z0 + 0.12)];
  };
  for (let i = 0; i < N; i++)
    for (let k = 0; k < M; k++) {
      const hex = ["#4a3a2d", "#43342a", "#51402f"][Math.floor(i / 2) % 3];
      const [p, q, r, s] = [top(i, k), top(i, k + 1), top(i + 1, k + 1), top(i + 1, k)];
      b.face(p, q, r, s, hex);
      b.face(s, r, q, p, "#35291f");
    }
  // Its hem hangs in front.
  for (let i = 0; i < N; i++) {
    const [p, q] = [top(i, 0), top(i + 1, 0)];
    const down = (v: number[], n: number) => [v[0], v[1] - 0.2 - 0.05 * Math.sin(n * 2.1), v[2]];
    b.face(p, q, down(q, i + 1), down(p, i), "#3d2f24");
    b.face(down(p, i), down(q, i + 1), q, p, "#3d2f24");
  }
  // A length stretched on a frame at the left, sewn of strips.
  for (const x of [-4.2, -2.75]) at(x - 0.04, -0.2, 2.86, x + 0.04, 2.05, 2.94, WOOD, 0.1);
  for (const y of [0.3, 1.95]) at(-4.3, y - 0.035, 2.87, -2.65, y + 0.035, 2.93, WOOD, 0.1);
  for (let i = 0; i < 4; i++) at(-4.14 + i * 0.335, 0.36, 2.885, -4.14 + (i + 1) * 0.335 - 0.012, 1.9, 2.905, ["#493a2e", "#3e3026"][i % 2], 0.06);
  // Rolls of it by the wall, and a low table with the shears, thread and an awl.
  for (const [x, y, z] of [[3.6, 0.14, 2.9], [3.6, 0.14, 2.6], [3.6, 0.38, 2.75]]) {
    const [r, long] = [0.14, 0.72];
    for (let k = 0; k < 12; k++) {
      const [a, c] = [(k / 12) * Math.PI * 2, ((k + 1) / 12) * Math.PI * 2];
      const p = (t: number, e: number) => [-(x + e * long), y + Math.sin(t) * r, z + Math.cos(t) * r];
      b.face(p(a, -1), p(a, 1), p(c, 1), p(c, -1), ["#45372b", "#4d3d30"][k % 2]);
      b.triangle([-(x - long), y, z], p(a, -1), p(c, -1), "#5a4838");
      b.triangle([-(x + long), y, z], p(c, 1), p(a, 1), "#5a4838");
    }
  }
  at(-0.42, 0.33, 2.5, 0.42, 0.38, 3, "#7d5c3b", 0.05);
  for (const [x, z] of [[-0.36, 2.55], [0.36, 2.55], [-0.36, 2.95], [0.36, 2.95]]) at(x - 0.03, -0.1, z - 0.03, x + 0.03, 0.33, z + 0.03, WOOD, 0.1);
  at(-0.3, 0.38, 2.6, -0.06, 0.395, 2.64, "#8b8780", 0.1);
  at(-0.28, 0.38, 2.68, -0.05, 0.395, 2.72, "#8b8780", 0.1);
  for (const [x, z, hex] of [[0.1, 2.62, "#cbb890"], [0.22, 2.7, "#5b4535"], [0.12, 2.82, "#8c6a45"]] as [number, number, string][]) at(x - 0.04, 0.38, z - 0.04, x + 0.04, 0.47, z + 0.04, hex, 0.1);
  b.plain = false;
  return b.geometry();
}

/** What the Roman court (tableau.ts) stands on where the ground falls away before it: its footing, and three steps up to its front. */
export function podium() {
  const { b, at } = builder(17);
  at(-7.9, -2.2, -6.9, 7.9, -0.3, 7.7, ASHLAR, 0.02);
  for (let i = 0; i < 4; i++) at(-2.6, -2.2, -7 - (i + 1) * 0.42, 2.6, -0.2 - i * 0.2, -6.88 - i * 0.42, "#cdc0a4", 0.05);
  return b.geometry();
}

/** A mole from the land out to the quay (tableau.ts), where the land as drawn goes under the water little by little: 100 m of slabs over a core, and a ramp up onto it. Its top at y = 0. */
export function mole() {
  const { b, at } = builder(47);
  const [x0, x1, z0, z1] = [-4.6, 2.4, -92, 7.1];
  at(x0 + 0.15, -4, z0, x1 - 0.15, -0.2, z1, "#8d8064", 0.02);
  for (let z = z0; z < z1 - 0.1; z += 1.98)
    for (let i = 0; i < 4; i++) {
      const cut = (k: number) => (k === 0 ? x0 : k === 4 ? x1 : x0 + (k * (x1 - x0)) / 4 + 0.5 * (rnd(z * 3 + k) - 0.5));
      at(cut(i) + 0.02, -0.25, z + 0.02, cut(i + 1) - 0.02, -0.02 * rnd(z + i), z + 1.96, "#c3b494", 0.1);
    }
  for (let i = 0; i < 16; i++) at(x0, -4, z0 - (i + 1) * 0.6, x1, -0.1 * (i + 1), z0 - i * 0.6, "#b9aa8a", 0.06);
  return b.geometry();
}
