// Jonás 4: the shelter he makes east of Nínive, the plant that grows over it
// in one night, and the worm (plans/research/stories/jonas-planta.md). The
// plant is drawn as a climber with broad leaves and a few bottle gourds, one
// of the two plants Perspicacia «Calabaza vinatera» gives for the Hebrew word.
// Its leaves are listed from the root outward, so that it can grow, and
// wither, along its stem (`grow` and `wilt` of the cast, tableau.ts).
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

const rnd = (n: number) => (((Math.sin(n * 127.1 + 11.7) * 43758.5453) % 1) + 1) % 1;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** One colour a piece, a little uneven along it (as tableau.ts `tinted`). */
function tint(g: THREE.BufferGeometry, hex: string, seed = 0) {
  const flat = g.index ? g.toNonIndexed() : g;
  flat.deleteAttribute("uv");
  const c = new THREE.Color(hex);
  const p = flat.getAttribute("position");
  const out = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const k = 0.88 + 0.12 * Math.sin(p.getY(i) * 21 + p.getX(i) * 13 + p.getZ(i) * 9 + seed);
    out.set([c.r * k, c.g * k, c.b * k], i * 3);
  }
  flat.setAttribute("color", new THREE.BufferAttribute(out, 3));
  return flat;
}
const pole = (points: THREE.Vector3[], r: number, hex: string, seed: number, sides = 6) =>
  tint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), points.length * 3, r, sides), hex, seed);

/** Half its width and depth (metres), and how high its roof is before and behind. The front is z > 0. */
const HALF = { w: 1.25, d: 1 };
const ROOF = { front: 2.15, back: 1.75 };
const roofAt = (z: number) => ROOF.back + ((ROOF.front - ROOF.back) * (z + HALF.d)) / (2 * HALF.d);

/** A rough shelter: crooked poles, a roof of branches, brush against its back and one side (Jonás 4:5). */
export function booth() {
  const bark = ["#6d5640", "#7d6549", "#5d4a37"];
  const parts: THREE.BufferGeometry[] = [];
  for (const [i, [x, z]] of [[-1, 1], [1, 1], [-1, -1], [1, -1]].entries()) {
    const top = roofAt(z * HALF.d) + 0.18;
    const [px, pz] = [x * HALF.w, z * HALF.d];
    parts.push(pole([V(px + 0.05 * x, -0.3, pz), V(px + 0.06 * Math.sin(i * 2), top * 0.45, pz + 0.05 * Math.cos(i * 3)), V(px - 0.03 * x, top, pz)], 0.045, bark[i % 3], i));
  }
  for (const z of [-HALF.d, 0, HALF.d]) parts.push(pole([V(-1.5, roofAt(z) + 0.03, z), V(0, roofAt(z) - 0.03, z + 0.03), V(1.5, roofAt(z) + 0.05, z)], 0.035, bark[1], z));
  // The roof: branches laid from the front to the back, thin and with gaps, so the sun comes through.
  for (let i = 0; i < 15; i++) {
    const x = -1.42 + i * 0.2 + (rnd(i) - 0.5) * 0.14;
    const [a, b] = [HALF.d + 0.15 + rnd(i + 20) * 0.4, -HALF.d - 0.1 - rnd(i + 40) * 0.35];
    parts.push(pole([V(x, roofAt(a) + 0.08, a), V(x + (rnd(i + 60) - 0.5) * 0.3, roofAt(0) + 0.06 + 0.04 * rnd(i), 0), V(x + (rnd(i + 80) - 0.5) * 0.4, roofAt(b) + 0.08, b)], 0.014 + rnd(i + 9) * 0.012, bark[i % 3], i, 5));
  }
  // Brushwood stood close together against the back and one side, no two alike.
  for (let i = 0; i < 130; i++) {
    const back = i < 84;
    const along = back ? -HALF.w + (2 * HALF.w * i) / 83 : -HALF.d + (1.7 * HALF.d * (i - 84)) / 45;
    const top = (back ? ROOF.back : roofAt(along)) * (0.62 + 0.42 * rnd(i + 600));
    const [lean, bow, out] = [(rnd(i + 700) - 0.5) * 0.34, (rnd(i + 800) - 0.5) * 0.16, 0.05 + 0.07 * rnd(i + 900)];
    const at = (u: number, y: number, k: number) => (back ? V(u, y, -HALF.d - out + k) : V(-HALF.w - out + k, y, u));
    parts.push(pole([at(along, -0.1, 0), at(along + lean / 2 + bow, top * 0.5, bow * 0.4), at(along + lean, top, 0.03)], 0.009 + 0.012 * rnd(i), ["#8a7350", "#75603f", "#9a845c", "#665238"][i % 4], i, 4));
  }
  // Leafy branches thrown over the roof and hung on the back, drying already.
  for (let i = 0; i < 190; i++) {
    const roof = i < 140;
    const [x, z] = [(rnd(i + 100) - 0.5) * 2.9, roof ? (rnd(i + 200) - 0.5) * 2.4 : -HALF.d - 0.12];
    const y = roof ? roofAt(z) + 0.09 + 0.07 * rnd(i + 300) : 0.4 + 1.3 * rnd(i + 200);
    parts.push(leaf(0.13 + 0.1 * rnd(i + 5), 0.8, ["#8c8450", "#75713f", "#9b8d5a", "#6a673c"][i % 4], i).scale(0.55, 1, 1).rotateX((roof ? 0.1 : 1) + 0.5 * rnd(i + 400)).rotateY(rnd(i + 500) * 6.28).translate(x, y, z));
  }
  return mergeGeometries(parts);
}

/**
 * A broad leaf with five blunt lobes, drawn on both sides, its stalk at the
 * origin and its tip toward +z. `droop`: how far its edges and tip hang.
 */
function leaf(size: number, droop: number, hex: string, seed: number) {
  const N = 15;
  const rim: THREE.Vector3[] = [];
  for (let i = 0; i <= N; i++) {
    const a = -2.6 + (5.2 * i) / N;
    const r = size * (0.42 + 0.13 * Math.cos(a * 2.42) + 0.1 * Math.cos(a));
    const [x, z] = [Math.sin(a) * r * 1.05, 0.34 * size + Math.cos(a) * r];
    rim.push(V(x, -droop * (Math.abs(x) * 0.9 + Math.max(0, z) ** 2 / size), z));
  }
  const mid = V(0, 0.03 * size, 0.3 * size);
  const at: number[] = [];
  for (let i = 0; i < N; i++) for (const p of [mid, rim[i], rim[i + 1], mid, rim[i + 1], rim[i]]) at.push(p.x, p.y, p.z);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
  g.computeVertexNormals();
  return tint(g, hex, seed);
}

/** The plant's ways up from its root at (0, 0): the middle of the shelter it covers, on its own x (a tableau's x runs the other way: there the shelter stands 1.62 m to the right of the root). */
const B = -1.62;
const post = B + HALF.w;
const VINES: THREE.Vector3[][] = [
  // Up the front post, along the roof's front edge.
  [V(0, -0.05, 0), V(-0.05, 0.4, 0.12), V(-0.12, 0.85, 0.4), V(post + 0.1, 1.45, HALF.d), V(post - 0.1, ROOF.front + 0.16, HALF.d), V(B, ROOF.front + 0.2, HALF.d + 0.1), V(B - 1.2, ROOF.front + 0.12, HALF.d), V(B - 1.45, 1.7, HALF.d + 0.05)],
  // Straight up the side, over the middle of the roof.
  [V(0, -0.05, 0), V(-0.02, 0.5, -0.05), V(-0.2, 1.1, -0.1), V(post + 0.06, 1.8, 0), V(post - 0.3, roofAt(0) + 0.2, 0.1), V(B, roofAt(0) + 0.22, 0.2), V(B - 1.3, roofAt(0) + 0.18, 0)],
  // Up the back.
  [V(0, -0.05, 0), V(0.02, 0.45, -0.2), V(-0.15, 1, -0.6), V(post + 0.08, 1.6, -HALF.d), V(post - 0.3, ROOF.back + 0.2, -HALF.d + 0.2), V(B - 0.2, ROOF.back + 0.24, -0.6), V(B - 1.35, ROOF.back + 0.16, -0.7)],
  // Between them on the roof.
  [V(0, -0.05, 0), V(0.05, 0.5, 0.05), V(-0.1, 1.2, 0.3), V(post + 0.05, 1.9, 0.5), V(post - 0.4, roofAt(0.5) + 0.2, 0.55), V(B - 0.3, roofAt(0.5) + 0.24, 0.6), V(B - 1.4, roofAt(0.4) + 0.14, 0.45)],
];

/** The plant over the shelter; `dry`: as the worm and the heat leave it, brown and hanging (Jonás 4:7). Of the same leaves, in the same order. */
export function gourd(dry: boolean) {
  const pieces: { key: number; g: THREE.BufferGeometry }[] = [];
  const green = dry ? ["#8d7440", "#7a6236", "#9c8550", "#6b5733"] : ["#4d7a34", "#5d8a3c", "#3f6a2d", "#6c9645"];
  const up = V(0, 1, 0);
  for (const [v, points] of VINES.entries()) {
    const curve = new THREE.CatmullRomCurve3(points);
    const PARTS = 26;
    for (let i = 0; i < PARTS; i++) {
      const [a, b] = [i / PARTS, (i + 1) / PARTS];
      const seg = new THREE.CatmullRomCurve3([curve.getPointAt(a), curve.getPointAt((a + b) / 2), curve.getPointAt(b)]);
      pieces.push({ key: a, g: tint(new THREE.TubeGeometry(seg, 3, 0.034 - 0.022 * a, 7), dry ? "#7d6a45" : "#5f7a3a", v) });
    }
    const LEAVES = 62;
    for (let i = 0; i < LEAVES; i++) {
      const n = v * 100 + i;
      // Withered, more than half have fallen: the sun comes through.
      if (dry && rnd(n + 3) < 0.58) continue;
      // (Its foot bare: the worm is seen on the stem.)
      const u = 0.16 + (0.84 * (i + rnd(n) * 0.8)) / LEAVES;
      const at = curve.getPointAt(Math.min(1, u));
      const onRoof = at.y > roofAt(THREE.MathUtils.clamp(at.z, -1, 1)) - 0.1;
      const turn = rnd(n + 31) * Math.PI * 2;
      const reach = onRoof ? 0.1 + 0.32 * rnd(n + 53) : 0.06 + 0.16 * rnd(n + 53);
      const size = (onRoof ? 0.34 : 0.26) + 0.14 * rnd(n + 77);
      const g = leaf(size, dry ? 1.5 + rnd(n) : 0.35, green[n % 4], n);
      if (dry) g.scale(0.72, 1, 0.72);
      // On the roof flat to the sky; on the way up, hanging out over the side.
      const tip = onRoof ? 0.18 + 0.3 * rnd(n + 91) : 0.8 + 0.5 * rnd(n + 91);
      g.rotateX(dry ? tip + 0.5 : tip).rotateY(turn);
      const out = V(Math.sin(turn), 0, Math.cos(turn)).multiplyScalar(reach);
      g.translate(at.x + out.x, at.y + (onRoof ? 0.05 + 0.08 * rnd(n + 13) : 0) - (dry ? 0.05 : 0), at.z + out.z);
      pieces.push({ key: u, g });
    }
    // A gourd hangs from the edge here and there.
    if (v === 0 || v === 2)
      for (const u of [0.62, 0.86]) {
        const at = curve.getPointAt(u).addScaledVector(up, -0.3);
        const body = new THREE.LatheGeometry([[0, -0.15], [0.07, -0.13], [0.1, -0.06], [0.075, 0.02], [0.04, 0.07], [0.045, 0.12], [0.015, 0.2], [0, 0.21]].map(([r, y]) => new THREE.Vector2(r, y)), 12);
        pieces.push({ key: u, g: tint(body.translate(at.x, at.y, at.z), dry ? "#a58a52" : "#a9b86a", u) });
      }
  }
  pieces.sort((a, b) => a.key - b.key);
  return mergeGeometries(pieces.map((p) => p.g));
}

/** The worm at the plant's stem (Jonás 4:7), looping up it: some 5 cm long as made here; the Bible gives neither kind nor size. */
export function worm() {
  const parts: THREE.BufferGeometry[] = [];
  const N = 11;
  for (let i = 0; i < N; i++) {
    const k = i / (N - 1);
    const r = 0.0052 * (0.72 + 0.4 * Math.sin(Math.PI * Math.min(1, k * 0.9 + 0.12)));
    const g = new THREE.SphereGeometry(r, 10, 7).scale(1, 0.86, 1);
    parts.push(tint(g.translate(0, (k - 0.5) * 0.052, 0.006 + 0.009 * Math.sin(Math.PI * k) ** 2), i === N - 1 ? "#4a3222" : i % 2 ? "#c9b27a" : "#b79c62", i));
  }
  // Leaning as the stem does there.
  return mergeGeometries(parts).rotateX(0.55);
}
