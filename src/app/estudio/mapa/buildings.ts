// Houses and village structures made in code, so each land and age looks
// like itself, with several variants of each (no two streets alike):
//
// - Israelite: the "four-room house" of the hill country (Perspicacia,
//   «Casa»): a broad room across the back, two long rooms on the sides of an
//   open courtyard, a row of pillars, fieldstone below and plastered mud
//   brick above, a flat roof of beams and packed earth with a parapet
//   (Deuteronomio 22:8), an outside stair, sometimes an upper room.
// - Canaanite: houses round a courtyard, mud brick, more irregular.
// - Egyptian: whitewashed mud brick, a roof terrace with a wind catcher,
//   a porch on palm-trunk posts, round granaries in the yard.
// - Mesopotamian: tall blank brick walls round an inner court, one door,
//   two storeys, a bitumen-dark base.
// - Greek and Roman: plastered walls under red tiled roofs: a house round an
//   atrium, and a block of flats (insula) of two or three storeys.
// - Around the towns: a well with its frame and bucket, a threshing floor,
//   a sheepfold of stacked stones.
//
// Each is built in metres (feet on the ground, door toward +z) at three
// levels of detail, with flat-shaded vertex colours; models.ts draws them as
// it draws the imported models, cards from afar included.
import * as THREE from "three";
import { createMasonryMaterial } from "./masonry";
import { vertexOcclusion, type Solid } from "./vertexAO";
import modelList from "@/data/models.json";
import { grownTrees } from "./trees";

type Part = { geometry: THREE.BufferGeometry; material: THREE.Material; local: THREE.Matrix4 };

/** A model made here: its size (metres) and its parts at a level of detail (0 full, 2 lightest). */
export type Procedural = { kind: string; meters: [number, number, number]; build: (level: number) => Part[] };

// Stone, plaster, brick and earth drawn on every face (masonry.ts).
const material = typeof document === "undefined" ? new THREE.MeshStandardMaterial({ vertexColors: true }) : createMasonryMaterial(1);

/** Added to the occlusion (0-1) of a vertex of a plain piece: one more attribute would have to be on every wall too (webgpu/materials.ts reads it). */
const PLAIN = 2;

/** Collects boxes and other shapes into one geometry with vertex colours. */
export class Builder {
  pos: number[] = [];
  col: number[] = [];
  /** The solid blocks it is made of, for its occlusion (vertexAO.ts). */
  solids: Solid[] = [];
  /**
   * While it is on, what is added is no wall: a jar, cloth, fruit, a basket.
   * The masonry's shader (webgpu/materials.ts) lays its courses by colour, and
   * drew bricks on red clay and stones on linen.
   */
  plain = false;
  /** Which vertices were added so (a run: from, to). */
  private plains: number[] = [];
  private c = new THREE.Color();
  private seed: number;
  constructor(seed: number) {
    this.seed = seed;
  }
  rnd() {
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 2147483647;
  }
  private tri(a: number[], b: number[], c: number[], color: THREE.Color) {
    if (this.plain) {
      const at = this.pos.length / 3;
      if (this.plains.at(-1) === at) this.plains[this.plains.length - 1] = at + 3;
      else this.plains.push(at, at + 3);
    }
    this.pos.push(...a, ...b, ...c);
    for (let i = 0; i < 3; i++) this.col.push(color.r, color.g, color.b);
  }
  private quad(a: number[], b: number[], c: number[], d: number[], color: THREE.Color) {
    this.tri(a, b, c, color);
    this.tri(a, c, d, color);
  }
  /** A box from (x0,y0,z0) to (x1,y1,z1), each face a little lighter or darker. */
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, hex: string, jitter = 0.06) {
    const base = this.c.set(hex).clone();
    this.solids.push({ x0: Math.min(x0, x1), y0: Math.min(y0, y1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), y1: Math.max(y0, y1), z1: Math.max(z0, z1) });
    const k = 1 + (this.rnd() - 0.5) * jitter * 2;
    base.multiplyScalar(k);
    const top = base.clone().multiplyScalar(1.08);
    const side = base.clone();
    const p = (x: number, y: number, z: number) => [x, y, z];
    this.quad(p(x0, y1, z0), p(x0, y1, z1), p(x1, y1, z1), p(x1, y1, z0), top); // top
    this.quad(p(x0, y0, z1), p(x1, y0, z1), p(x1, y1, z1), p(x0, y1, z1), side); // front
    this.quad(p(x1, y0, z0), p(x0, y0, z0), p(x0, y1, z0), p(x1, y1, z0), side); // back
    this.quad(p(x0, y0, z0), p(x0, y0, z1), p(x0, y1, z1), p(x0, y1, z0), side); // left
    this.quad(p(x1, y0, z1), p(x1, y0, z0), p(x1, y1, z0), p(x1, y1, z1), side); // right
  }
  /**
   * An upright prism on a convex outline (x, z pairs, either way round) from
   * y0 to y1: the temple mount drawn on its four real corners, not a box.
   * For the occlusion, the box inside it (`inner`: its x0, z0, x1, z1).
   * `open`: no top, for one that is paved (`paved`).
   */
  prism(outline: number[], y0: number, y1: number, hex: string, inner: [number, number, number, number], jitter = 0.03, cut = Infinity, open = false) {
    const base = this.c.set(hex).clone().multiplyScalar(1 + (this.rnd() - 0.5) * jitter * 2);
    this.solids.push({ x0: inner[0], y0, z0: inner[1], x1: inner[2], y1, z1: inner[3] });
    const n = outline.length / 2;
    let area = 0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      area += outline[i * 2] * outline[j * 2 + 1] - outline[j * 2] * outline[i * 2 + 1];
    }
    // Faces wound as box() winds them (outward when seen from outside).
    const at = (i: number) => (area > 0 ? i : n - 1 - i) % n;
    const p = (i: number, y: number) => [outline[at(i) * 2], y, outline[at(i) * 2 + 1]];
    const top = base.clone().multiplyScalar(1.08);
    if (!open) for (let i = 1; i < n - 1; i++) this.tri(p(0, y1), p(i + 1, y1), p(i, y1), top);
    for (let i = 0; i < n; i++) {
      const [ax, , az] = p(i, 0);
      const [bx, , bz] = p((i + 1) % n, 0);
      // `cut`: the sides in stretches no longer than this (metres).
      const parts = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / cut));
      const q = (k: number, y: number) => [ax + ((bx - ax) * k) / parts, y, az + ((bz - az) * k) / parts];
      for (let k = 0; k < parts; k++) this.quad(q(k, y0), q(k, y1), q(k + 1, y1), q(k + 1, y0), base);
    }
  }
  /** Square slabs `cell` wide at the height y, cut to a convex outline (x, z pairs, either way round); `tone` gives each its colour. */
  paved(outline: number[], y: number, cell: number, tone: (i: number, k: number) => string) {
    const xs = outline.filter((_, i) => i % 2 === 0);
    const zs = outline.filter((_, i) => i % 2 === 1);
    const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
    const [mx, mz] = [xs, zs].map((v) => v.reduce((a, b) => a + b, 0) / v.length);
    // A piece of paving less what lies outside each side of the outline.
    const trim = (piece: number[][]) => {
      for (let i = 0; i < xs.length && piece.length; i++) {
        const j = (i + 1) % xs.length;
        const off = (x: number, z: number) => (xs[j] - xs[i]) * (z - zs[i]) - (zs[j] - zs[i]) * (x - xs[i]);
        const inward = Math.sign(off(mx, mz));
        const kept: number[][] = [];
        piece.forEach((a, n) => {
          const b = piece[(n + 1) % piece.length];
          const [da, db] = [off(a[0], a[2]) * inward, off(b[0], b[2]) * inward];
          if (da >= 0) kept.push(a);
          if (da * db < 0) kept.push([a[0] + ((b[0] - a[0]) * da) / (da - db), y, a[2] + ((b[2] - a[2]) * da) / (da - db)]);
        });
        piece = kept;
      }
      return piece;
    };
    for (let x = x0, i = 0; x < x1 - 0.01; x += cell, i++)
      for (let z = z0, k = 0; z < z1 - 0.01; z += cell, k++) {
        const [ex, ez] = [Math.min(x1, x + cell), Math.min(z1, z + cell)];
        const piece = trim([[x, y, z], [x, y, ez], [ex, y, ez], [ex, y, z]]);
        const c = this.c.set(tone(i, k)).clone();
        for (let n = 1; n < piece.length - 1; n++) this.tri(piece[0], piece[n], piece[n + 1], c);
      }
  }
  /** One flat quad (a band of courses along a slanting wall), wound as given. */
  face(a: number[], b: number[], c: number[], d: number[], hex: string) {
    this.quad(a, b, c, d, this.c.set(hex).clone());
  }
  /** One flat triangle (a pediment, the end of a roof), wound as given. */
  triangle(a: number[], b: number[], c: number[], hex: string) {
    this.tri(a, b, c, this.c.set(hex).clone());
  }
  /** A slab `t` thick over [x0,x1]×[z0,z1] whose top slopes from `y0` at z0 to `y1` at z1. */
  slope(x0: number, x1: number, z0: number, y0: number, z1: number, y1: number, t: number, hex: string) {
    const c = this.c.set(hex).clone().multiplyScalar(1 + (this.rnd() - 0.5) * 0.04);
    const lo = Math.min(y0, y1);
    this.solids.push({ x0, y0: lo - t, z0, x1, y1: lo, z1 });
    this.quad([x0, y0, z0], [x0, y1, z1], [x1, y1, z1], [x1, y0, z0], c.clone().multiplyScalar(1.08));
    this.quad([x0, y0 - t, z0], [x0, y1 - t, z1], [x0, y1, z1], [x0, y0, z0], c);
    this.quad([x1, y1 - t, z1], [x1, y0 - t, z0], [x1, y0, z0], [x1, y1, z1], c);
    this.quad([x0, y1 - t, z1], [x1, y1 - t, z1], [x1, y1, z1], [x0, y1, z1], c);
    this.quad([x1, y0 - t, z0], [x0, y0 - t, z0], [x0, y0, z0], [x1, y0, z0], c);
  }
  /** A gable roof along x over [x0,x1]×[z0,z1], from height y up by h. */
  gable(x0: number, z0: number, x1: number, z1: number, y: number, h: number, hex: string) {
    // Its eaves shade the walls under them: the bottom layer of the roof as a block.
    this.solids.push({ x0, y0: y, z0, x1, y1: y + h * 0.15, z1 });
    const c = this.c.set(hex).clone().multiplyScalar(1 + (this.rnd() - 0.5) * 0.1);
    const zm = (z0 + z1) / 2;
    this.quad([x0, y, z1], [x1, y, z1], [x1, y + h, zm], [x0, y + h, zm], c);
    this.quad([x1, y, z0], [x0, y, z0], [x0, y + h, zm], [x1, y + h, zm], c.clone().multiplyScalar(0.85));
    const end = c.clone().multiplyScalar(0.75);
    this.tri([x0, y, z0], [x0, y, z1], [x0, y + h, zm], end);
    this.tri([x1, y, z1], [x1, y, z0], [x1, y + h, zm], end);
  }
  /** A hipped roof over [x0,x1]×[z0,z1]. */
  hip(x0: number, z0: number, x1: number, z1: number, y: number, h: number, hex: string) {
    this.solids.push({ x0, y0: y, z0, x1, y1: y + h * 0.15, z1 });
    const c = this.c.set(hex).clone().multiplyScalar(1 + (this.rnd() - 0.5) * 0.1);
    const inset = Math.min(x1 - x0, z1 - z0) / 2;
    const ra = [x0 + inset, y + h, (z0 + z1) / 2];
    const rb = [x1 - inset, y + h, (z0 + z1) / 2];
    this.quad([x0, y, z1], [x1, y, z1], rb, ra, c);
    this.quad([x1, y, z0], [x0, y, z0], ra, rb, c.clone().multiplyScalar(0.85));
    this.tri([x0, y, z0], [x0, y, z1], ra, c.clone().multiplyScalar(0.92));
    this.tri([x1, y, z1], [x1, y, z0], rb, c.clone().multiplyScalar(0.92));
  }
  /** A cylinder (or dome when `dome`) standing at x,z. */
  round(x: number, z: number, r: number, y0: number, y1: number, hex: string, sides = 10, dome = false) {
    // The square inside the circle: its own faces stay outside it.
    const q = r * 0.7;
    this.solids.push({ x0: x - q, y0: Math.min(y0, y1), z0: z - q, x1: x + q, y1: Math.max(y0, y1), z1: z + q });
    const c = this.c.set(hex).clone().multiplyScalar(1 + (this.rnd() - 0.5) * 0.1);
    for (let i = 0; i < sides; i++) {
      const a0 = (i / sides) * Math.PI * 2;
      const a1 = ((i + 1) / sides) * Math.PI * 2;
      const p0 = [x + Math.cos(a0) * r, y0, z + Math.sin(a0) * r];
      const p1 = [x + Math.cos(a1) * r, y0, z + Math.sin(a1) * r];
      const q0 = [x + Math.cos(a0) * r, y1, z + Math.sin(a0) * r];
      const q1 = [x + Math.cos(a1) * r, y1, z + Math.sin(a1) * r];
      this.quad(p1, p0, q0, q1, c.clone().multiplyScalar(0.85 + 0.15 * Math.cos(a0 - 0.8)));
      if (dome) this.tri(q1, q0, [x, y1 + r * 0.9, z], c.clone().multiplyScalar(1.05));
      else this.tri(q1, q0, [x, y1, z], c.clone().multiplyScalar(1.08));
    }
  }
  /**
   * Something turned or woven round, plain (`plain`): `profile` gives its radius
   * and height ring by ring from its foot up, each band in its own colour
   * (the last again above). `mouth`: the colour closing its top, dark for an open jar.
   */
  turned(x: number, z: number, y: number, profile: [number, number][], hex: string | string[], sides: number, mouth: string) {
    const was = this.plain;
    this.plain = true;
    const widest = Math.max(...profile.map(([r]) => r)) * 0.7;
    this.solids.push({ x0: x - widest, y0: y, z0: z - widest, x1: x + widest, y1: y + profile[profile.length - 1][1], z1: z + widest });
    const tone = 1 + (this.rnd() - 0.5) * 0.1;
    const at = (i: number, [r, h]: [number, number]) => [x + Math.cos((i / sides) * Math.PI * 2) * r, y + h, z + Math.sin((i / sides) * Math.PI * 2) * r];
    for (let k = 1; k < profile.length; k++) {
      const c = this.c.set(typeof hex === "string" ? hex : hex[Math.min(k, hex.length) - 1]).clone().multiplyScalar(tone);
      for (let i = 0; i < sides; i++) this.quad(at(i + 1, profile[k - 1]), at(i, profile[k - 1]), at(i, profile[k]), at(i + 1, profile[k]), c);
    }
    const top = profile[profile.length - 1];
    const c = this.c.set(mouth).clone();
    for (let i = 0; i < sides; i++) this.tri(at(i + 1, top), at(i, top), [x, y + top[1], z], c);
    this.plain = was;
  }
  /** A clay jar `h` tall and `r` at its belly: a narrow foot, a shoulder, a neck and a rim (three bands from some way off). */
  jar(x: number, z: number, y: number, r: number, h: number, hex: string, level = 0) {
    const far: [number, number][] = [[r * 0.55, 0], [r, h * 0.55], [r * 0.45, h]];
    const near: [number, number][] = [[r * 0.5, 0], [r * 0.95, h * 0.38], [r, h * 0.6], [r * 0.45, h * 0.88], [r * 0.52, h]];
    this.turned(x, z, y, level ? far : near, hex, level ? 6 : 9, "#2a1c14");
  }
  /** A basket or a sack `r` wide with its fill heaped over the rim. */
  basket(x: number, z: number, y: number, r: number, h: number, weave: string, fill: string) {
    this.turned(x, z, y, [[r * 0.82, 0], [r, h], [r * 0.62, h * 1.3]], [weave, fill], 8, fill);
  }
  /** Fallen stones and earth: a low mound, no two sides alike (as a round dome it was a tent of stone). */
  heap(x: number, z: number, r: number, h: number, hex: string, sides = 9) {
    const c = this.c.set(hex).clone();
    const at = Array.from({ length: sides }, (_, i) => {
      const a = (i / sides) * Math.PI * 2;
      const [out, up] = [r * (0.8 + this.rnd() * 0.4), h * (0.45 + this.rnd() * 0.45)];
      const ring = (k: number, y: number) => [x + Math.cos(a) * out * k, y, z + Math.sin(a) * out * k];
      return [ring(1, -0.15), ring(0.5, up)];
    });
    const top = [x + (this.rnd() - 0.5) * r * 0.4, h, z + (this.rnd() - 0.5) * r * 0.4];
    for (let i = 0; i < sides; i++) {
      const [[p0, q0], [p1, q1]] = [at[i], at[(i + 1) % sides]];
      const shade = c.clone().multiplyScalar(0.85 + this.rnd() * 0.25);
      this.quad(p1, p0, q0, q1, shade);
      this.tri(q1, q0, top as [number, number, number], shade.clone().multiplyScalar(1.05));
    }
  }
  /** A ring wall (a sheepfold, a well's curb) of `n` stones. */
  ring(x: number, z: number, r: number, h: number, thick: number, hex: string, n: number, gap = 0) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      if (gap && a < gap) continue;
      const cx = x + Math.cos(a) * r;
      const cz = z + Math.sin(a) * r;
      const s = ((Math.PI * 2 * r) / n) * 0.55;
      this.box(cx - s, 0, cz - s, cx + s, h * (0.85 + this.rnd() * 0.3), cz + s, hex, 0.12);
      void thick;
    }
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    g.computeVertexNormals();
    withOcclusion(g, this.solids);
    const ao = g.getAttribute("aAO").array as Float32Array;
    for (let k = 0; k < this.plains.length; k += 2) for (let i = this.plains[k]; i < this.plains[k + 1]; i++) ao[i] += PLAIN;
    return g;
  }
}

/** Adds `aAO` (vertexAO.ts) to a geometry built in metres from these blocks. */
export function withOcclusion(g: THREE.BufferGeometry, solids: Solid[]) {
  const ao = vertexOcclusion(g.getAttribute("position").array as Float32Array, g.getAttribute("normal").array as Float32Array, solids);
  g.setAttribute("aAO", new THREE.BufferAttribute(ao, 1));
  return g;
}

const part = (b: Builder): Part[] => [{ geometry: b.geometry(), material, local: new THREE.Matrix4() }];

// --- The houses ----------------------------------------------------------------

/** The Israelite four-room house; `v` picks the variant. */
// Israelite houses by region: the hill-country default; Galilee's black
// basalt round the lake (Capernaúm's houses were basalt fieldstone, roofs of
// beams and branches with clay); Judea's white limestone (Jerusalén, Belén),
// larger, more often with an upper room.
type Palette = { stones: string[]; plasters: string[]; roof: string; upper: number; scale: number };
const PALETTES: Record<"hill" | "basalt" | "judean", Palette> = {
  hill: { stones: ["#a9997c", "#b3a283", "#9d8f74"], plasters: ["#d5c6a4", "#cbb994", "#dccfb1"], roof: "#a48b62", upper: 3, scale: 1 },
  basalt: { stones: ["#4a4644", "#56514c", "#3f3b39"], plasters: ["#5d5751", "#6a625a", "#544e49"], roof: "#8a7a5a", upper: 5, scale: 0.92 },
  judean: { stones: ["#d6cdb8", "#cfc4ab", "#ddd5c2"], plasters: ["#e8e0cc", "#e2d8c0", "#eee6d4"], roof: "#b39b72", upper: 2, scale: 1.08 },
};

function israelite(v: number, level: number, region: keyof typeof PALETTES = "hill") {
  const pal = PALETTES[region];
  const b = new Builder(1000 + v * 77 + region.length * 13);
  const W = (9 + (v % 3) * 1.2) * pal.scale; // across
  const D = (11 + ((v >> 1) % 3) * 1.2) * pal.scale; // deep
  const H = 3.0 + ((v >> 2) % 2) * 0.4;
  const stone = pal.stones[v % 3];
  const plaster = pal.plasters[(v + 1 + (v >> 2)) % 3];
  const roof = pal.roof;
  const x0 = -W / 2;
  const x1 = W / 2;
  const z0 = -D / 2;
  const z1 = D / 2;
  const t = 0.6; // wall thickness
  const back = z0 + 3.2; // the broad room across the back
  if (level >= 2) {
    b.box(x0, 0, z0, x1, H, z1, plaster);
    return part(b);
  }
  // The broad room across the back, the two side rooms, the courtyard between.
  const side = W * 0.3;
  for (const [ax0, az0, ax1, az1] of [
    [x0, z0, x1, back],
    [x0, back, x0 + side, z1],
    [x1 - side, back, x1, z1],
  ]) {
    b.box(ax0, 0, az0, ax1, 1.3, az1, stone, 0.1);
    b.box(ax0, 1.3, az0, ax1, H, az1, plaster);
    // The roof of beams and packed earth, with a parapet round it.
    b.box(ax0 - 0.05, H, az0 - 0.05, ax1 + 0.05, H + 0.25, az1 + 0.05, roof);
    if (level === 0) {
      b.box(ax0, H + 0.25, az0, ax1, H + 0.75, az0 + 0.2, plaster);
      b.box(ax0, H + 0.25, az1 - 0.2, ax1, H + 0.75, az1, plaster);
      b.box(ax0, H + 0.25, az0, ax0 + 0.2, H + 0.75, az1, plaster);
      b.box(ax1 - 0.2, H + 0.25, az0, ax1, H + 0.75, az1, plaster);
      // Beam ends along the top of the wall.
      for (let x = ax0 + 0.4; x < ax1 - 0.2; x += 0.7) b.box(x, H - 0.15, az1, x + 0.15, H, az1 + 0.15, "#6b5236", 0.1);
    }
  }
  // The courtyard's low front wall and gate.
  b.box(x0 + side, 0, z1 - t, -0.7, 1.6, z1, stone, 0.1);
  b.box(0.7, 0, z1 - t, x1 - side, 1.6, z1, stone, 0.1);
  if (level === 0) {
    // The row of pillars along one side of the courtyard, and a lean-to roof over them.
    for (let z = back + 0.6; z < z1 - 0.8; z += 1.5) b.box(x0 + side + 0.15, 0, z, x0 + side + 0.45, 2.3, z + 0.3, "#9a8a70", 0.1);
    b.box(x0 + side, 2.3, back, x0 + side + 1.4, 2.5, z1 - t, roof);
    // An oven and a cistern mouth in the courtyard.
    b.round(1.0, z1 - 2.2, 0.45, 0, 0.6, "#a3825c", 8, true);
    b.round(-0.6, back + 1.6, 0.35, 0, 0.15, "#8f826d", 8);
    // The doors and the small high windows, dark.
    b.box(-0.45, 0, back - 0.05, 0.45, 1.8, back + 0.02, "#3b2c20", 0);
    b.box(x0 - 0.02, 2.2, -1, x0 + 0.02, 2.6, -0.6, "#2e241a", 0);
    b.box(x1 - 0.02, 2.2, 1, x1 + 0.02, 2.6, 1.4, "#2e241a", 0);
  }
  // The outside stair up to the roof, against a side wall.
  const sx = v % 2 ? x1 : x0 - 1.0;
  for (let i = 0; i < 6; i++) b.box(sx, 0, back + 0.2 + i * 0.55, sx + 1.0, (H / 6) * (i + 1), back + 0.75 + i * 0.55, stone, 0.08);
  // Some houses have an upper room on the roof of the broad room (2 Reyes 4:10).
  if (v % pal.upper === 0) {
    b.box(x0 + 0.5, H + 0.25, z0 + 0.3, x0 + W * 0.45, H + 2.6, back - 0.3, plaster);
    b.box(x0 + 0.4, H + 2.6, z0 + 0.2, x0 + W * 0.45 + 0.1, H + 2.8, back - 0.2, roof);
  }
  // A shade of branches on the roof of some.
  if (v % 4 === 1 && level === 0) {
    for (const [px, pz] of [
      [x1 - 2.6, z0 + 0.4],
      [x1 - 0.4, z0 + 0.4],
      [x1 - 2.6, back - 0.4],
      [x1 - 0.4, back - 0.4],
    ])
      b.box(px, H + 0.25, pz, px + 0.12, H + 2.1, pz + 0.12, "#6b5236", 0.1);
    b.box(x1 - 2.7, H + 2.1, z0 + 0.3, x1 - 0.3, H + 2.25, back - 0.3, "#8c7a48", 0.2);
  }
  return part(b);
}

/** A Canaanite courtyard house: mud brick, rooms round a yard, irregular. */
function canaanite(v: number, level: number) {
  const b = new Builder(2000 + v * 91);
  const brick = ["#a5865e", "#b09167", "#9a7c56"][v % 3];
  const roof = "#9c8259";
  const W = 10 + (v % 2) * 2;
  const D = 10 + ((v >> 1) % 2) * 2;
  if (level >= 2) {
    b.box(-W / 2, 0, -D / 2, W / 2, 3, D / 2, brick);
    return part(b);
  }
  // Three or four rooms of different sizes round the yard.
  const rooms = [
    [-W / 2, -D / 2, W / 2, -D / 2 + 3.5, 3.2],
    [-W / 2, -D / 2 + 3.5, -W / 2 + 3.5, D / 2, 2.8],
    [W / 2 - 3, -D / 2 + 3.5, W / 2, D / 2 - 2.5, 3.0 + (v % 2) * 0.6],
  ];
  for (const [ax0, az0, ax1, az1, h] of rooms) {
    b.box(ax0, 0, az0, ax1, h, az1, brick);
    b.box(ax0 - 0.05, h, az0 - 0.05, ax1 + 0.05, h + 0.25, az1 + 0.05, roof);
    if (level === 0) b.box(ax0, h + 0.25, az0, ax1, h + 0.55, az0 + 0.25, brick);
  }
  b.box(-W / 2 + 3.5, 0, D / 2 - 0.5, W / 2, 1.8, D / 2, brick);
  if (level === 0) {
    b.box(-0.4, 0, -D / 2 + 3.48, 0.4, 1.7, -D / 2 + 3.55, "#3b2c20", 0);
    b.round(0.5, 1, 0.5, 0, 0.7, "#a3825c", 8, true);
  }
  return part(b);
}

/** An Egyptian house: whitewashed mud brick, a roof terrace with a wind catcher, granaries. */
function egyptian(v: number, level: number) {
  const b = new Builder(3000 + v * 53);
  const wall = ["#e6dcc4", "#ded1b2", "#cdb48a"][v % 3];
  const W = 9 + (v % 2) * 2;
  const D = 9 + ((v >> 1) % 2) * 2;
  const H = 3.4 + (v % 3) * 0.5;
  b.box(-W / 2, 0, -D / 2, W / 2, H, D / 2 - 2.5, wall);
  if (level >= 2) return part(b);
  b.box(-W / 2 - 0.05, H, -D / 2 - 0.05, W / 2 + 0.05, H + 0.2, D / 2 - 2.45, "#b89c70");
  // A roof room and the wind catcher facing the north wind.
  b.box(-W / 2 + 0.4, H + 0.2, -D / 2 + 0.4, -W / 2 + 3.4, H + 2.3, -D / 2 + 3.2, wall);
  b.box(-W / 2 + 0.8, H + 2.3, -D / 2 + 0.5, -W / 2 + 2.2, H + 3.3, -D / 2 + 1.2, "#c9b28a");
  // A porch on palm-trunk posts over the door.
  if (level === 0) {
    for (const x of [-W / 2 + 1, -1, 1, W / 2 - 1]) b.round(x, D / 2 - 0.6, 0.15, 0, 2.6, "#8a6a45", 6);
    b.box(-W / 2 + 0.6, 2.6, D / 2 - 2.5, W / 2 - 0.6, 2.8, D / 2 - 0.3, "#9c8a5c", 0.2);
    b.box(-0.5, 0, D / 2 - 2.52, 0.5, 2.0, D / 2 - 2.45, "#3b2c20", 0);
    for (const x of [-2.5, 2.5]) b.box(x - 0.3, H - 1.0, D / 2 - 2.52, x + 0.3, H - 0.6, D / 2 - 2.45, "#2e241a", 0);
  }
  // Round granaries in the yard (Génesis 41:48).
  if (v % 2 === 0) for (const x of [W / 2 + 1.2, W / 2 + 2.6]) b.round(x, 0, 0.7, 0, 1.8, "#d6c49b", 10, true);
  return part(b);
}

/** A Mesopotamian courtyard house: tall blank walls, one door, two storeys. */
function mesopotamian(v: number, level: number) {
  const b = new Builder(4000 + v * 61);
  const brick = ["#b58d5f", "#a97f52", "#c09a6a"][v % 3];
  const S = 11 + (v % 2) * 2;
  const H = 5.5 + (v % 3) * 0.6;
  if (level >= 2) {
    b.box(-S / 2, 0, -S / 2, S / 2, H, S / 2, brick);
    return part(b);
  }
  // Four wings round an open court.
  const c = 3.4;
  for (const [ax0, az0, ax1, az1] of [
    [-S / 2, -S / 2, S / 2, -S / 2 + c],
    [-S / 2, S / 2 - c, S / 2, S / 2],
    [-S / 2, -S / 2 + c, -S / 2 + c, S / 2 - c],
    [S / 2 - c, -S / 2 + c, S / 2, S / 2 - c],
  ]) {
    b.box(ax0, 0, az0, ax1, 0.6, az1, "#4a3a2c", 0.05); // bitumen-coated base
    b.box(ax0, 0.6, az0, ax1, H, az1, brick);
    b.box(ax0, H, az0, ax1, H + 0.2, az1, "#8f7048");
  }
  if (level === 0) {
    // Its one door, and a parapet with little steps along the top.
    b.box(-0.6, 0, S / 2 - 0.02, 0.6, 2.2, S / 2 + 0.05, "#2f241a", 0);
    for (let x = -S / 2 + 0.3; x < S / 2; x += 1.1) b.box(x, H + 0.2, S / 2 - 0.3, x + 0.6, H + 0.7, S / 2, brick);
  }
  return part(b);
}

/** Greek and Roman houses: a house round an atrium, or a block of flats. */
function classical(v: number, level: number) {
  const b = new Builder(5000 + v * 37);
  const wall = ["#ece6d8", "#e2d6bf", "#efe9dc", "#d9c9a8"][v % 4];
  const tile = ["#b5532e", "#a6482a", "#c0613a"][v % 3];
  if (v % 3 === 2) {
    // An insula: two or three storeys of rooms, shops on the street.
    const W = 14;
    const D = 10;
    const floors = 2 + (v % 2);
    const H = floors * 3.2;
    b.box(-W / 2, 0, -D / 2, W / 2, H, D / 2, wall);
    if (level < 2) b.hip(-W / 2 - 0.4, -D / 2 - 0.4, W / 2 + 0.4, D / 2 + 0.4, H, 2.0, tile);
    if (level === 0) {
      for (let x = -W / 2 + 1; x < W / 2 - 1; x += 3) {
        b.box(x, 0, D / 2 - 0.02, x + 2, 2.4, D / 2 + 0.05, "#3a2a1c", 0);
        for (let f = 1; f < floors; f++) b.box(x + 0.6, f * 3.2 + 1, D / 2 - 0.02, x + 1.4, f * 3.2 + 2, D / 2 + 0.05, "#2e241a", 0);
      }
      b.box(-W / 2, 3.1, D / 2, W / 2, 3.3, D / 2 + 1.2, "#8a6a45");
    }
    return part(b);
  }
  // A domus: rooms round an atrium open to the sky, a tiled roof sloping inward.
  const W = 12;
  const D = 15;
  const H = 4;
  if (level >= 2) {
    b.box(-W / 2, 0, -D / 2, W / 2, H, D / 2, wall);
    return part(b);
  }
  const a = 2.2;
  for (const [ax0, az0, ax1, az1] of [
    [-W / 2, -D / 2, W / 2, -a],
    [-W / 2, a, W / 2, D / 2],
    [-W / 2, -a, -a, a],
    [a, -a, W / 2, a],
  ]) {
    b.box(ax0, 0, az0, ax1, H, az1, wall);
    b.hip(ax0 - 0.3, az0 - 0.3, ax1 + 0.3, az1 + 0.3, H, 1.4, tile);
  }
  if (level === 0) {
    b.box(-a, 0.01, -a, a, 0.05, a, "#9ab0b8", 0); // the pool under the open roof
    b.box(-0.8, 0, D / 2 - 0.02, 0.8, 2.6, D / 2 + 0.05, "#3a2a1c", 0);
    for (const x of [-1.5, 1.5]) b.round(x, D / 2 + 0.5, 0.22, 0, 3.2, "#f3efe6", 8);
    b.gable(-2, D / 2 - 0.2, 2, D / 2 + 1.0, 3.2, 0.8, tile);
  }
  return part(b);
}

// --- Around the towns ------------------------------------------------------------

function well(level: number) {
  const b = new Builder(6001);
  b.round(0, 0, 0.9, 0, 0.8, "#9d8f74", level ? 8 : 14);
  b.round(0, 0, 0.62, 0.79, 0.81, "#1d2a30", level ? 8 : 14);
  if (level < 2) {
    // The frame and its beam, a rope and a bucket.
    b.box(-0.95, 0, -0.08, -0.8, 2.1, 0.08, "#6b5236");
    b.box(0.8, 0, -0.08, 0.95, 2.1, 0.08, "#6b5236");
    b.box(-1.0, 2.0, -0.1, 1.0, 2.15, 0.1, "#5a4530");
    if (level === 0) {
      b.plain = true;
      b.box(-0.02, 1.0, -0.02, 0.02, 2.0, 0.02, "#c9b48a", 0);
      b.round(0, 0, 0.16, 0.85, 1.1, "#4a3a2c", 8);
      b.plain = false;
      // A water trough beside it for the flocks (Génesis 24:20).
      b.box(1.1, 0, -0.4, 2.6, 0.45, 0.4, "#8f826d");
    }
  }
  return part(b);
}

function threshingFloor(level: number) {
  const b = new Builder(6002);
  // A round floor of beaten earth with a stone edge, a heap of grain.
  b.round(0, 0, 7, 0, 0.12, "#c7b088", level ? 12 : 24);
  if (level < 2) b.ring(0, 0, 7.1, 0.35, 0.4, "#a4957a", level ? 14 : 28);
  b.plain = true;
  b.round(1.5, -1, 1.4, 0.12, 0.6, "#d9c27a", 10, true);
  if (level === 0) b.round(-2, 2, 0.9, 0.12, 0.4, "#cdb46a", 10, true);
  return part(b);
}

function sheepfold(level: number) {
  const b = new Builder(6003);
  // A ring of stacked stones with one gap, the door the shepherd lies across (Juan 10:7).
  b.ring(0, 0, 8, 1.2, 0.6, "#a09279", level ? 18 : 40, 0.35);
  return part(b);
}

// --- Markets and the shore ------------------------------------------------------

/** A market stall: a cloth awning on four poles over a table of goods. */
/**
 * The stone a market's stall counters are built of, by land (cityProfiles.ts
 * townStone; the footings' colours in townStanding.ts): Judea's pale limestone,
 * Galilee's black basalt, the coast's sandstone, Greek and Roman ashlar and
 * marble, the mud brick of Egypt and Mesopotamia; fieldstone elsewhere.
 * Written as masonry.ts reads colours (grey stone, dark basalt, warm brick).
 */
export const STALL_STONE = { field: "#b3a07e", limestone: "#bfb193", basalt: "#57524c", coast: "#a3957a", ashlar: "#c4baa5", marble: "#cfc6b3", brick: "#b8956a" } as const;
export type StallStone = keyof typeof STALL_STONE;

function marketStall(v: number, level: number, stone: StallStone = "field") {
  const b = new Builder(7000 + v * 31);
  const cloth = ["#b5523b", "#d9c58c", "#4f6f8f", "#7a8f4f"][v];
  // A counter of the land's stone, a board of wood laid on it.
  b.box(-1.5, 0, -0.9, 1.5, 0.66, 0.9, STALL_STONE[stone]);
  b.box(-1.55, 0.66, -0.95, 1.55, 0.8, 0.95, "#7a5c3c");
  if (level < 2) {
    for (const [x, z] of [
      [-1.6, -1.2],
      [1.5, -1.2],
      [-1.6, 1.1],
      [1.5, 1.1],
    ])
      b.box(x, 0, z, x + 0.1, 2.3, z + 0.1, "#5a4530");
    b.plain = true;
    b.gable(-1.7, -1.3, 1.7, 1.3, 2.3, 0.35, cloth);
    b.plain = false;
  }
  if (level === 0) {
    // Goods: baskets of grain and fruit, jars, bolts of cloth, by the stall.
    const goods = [
      ["#d9c27a", "#b8452f", "#6f8f3a"],
      ["#a3825c", "#c9b48a", "#8f6f4a"],
      ["#3f5f8a", "#a34a6a", "#d9c58c"],
      ["#6f8f3a", "#d9a03a", "#8a3a2a"],
    ][v];
    for (let i = 0; i < 3; i++) b.basket(-0.9 + i * 0.9, 0, 0.8, 0.34, 0.24, "#a88a56", goods[i]);
    b.jar(1.9, 0.6, 0, 0.27, 0.72, "#a87a54");
    b.jar(-1.9, 0.5, 0, 0.24, 0.62, "#b08a60");
  }
  return part(b);
}

/** A broad cloth shade over the market square. */
function marketAwning(level: number) {
  const b = new Builder(7101);
  for (const [x, z] of [
    [-4, -2.5],
    [3.9, -2.5],
    [-4, 2.4],
    [3.9, 2.4],
  ])
    b.box(x, 0, z, x + 0.12, 2.8, z + 0.12, "#5a4530");
  b.plain = true;
  b.box(-4.2, 2.8, -2.7, 4.2, 2.9, 2.7, level ? "#cdb98a" : "#d7c393");
  return part(b);
}

/** Nets spread to dry on a frame of poles by the shore (Ezequiel 26:5, Marcos 1:19). */
function netRack(level: number) {
  const b = new Builder(7201);
  for (const x of [-2.8, 0, 2.7]) b.box(x, 0, -0.05, x + 0.1, 1.9, 0.05, "#5a4530");
  b.box(-2.8, 1.8, -0.06, 2.8, 1.9, 0.06, "#5a4530");
  b.plain = true;
  if (level < 2) b.box(-2.7, 0.5, -0.02, 2.7, 1.8, 0.02, "#7d7360", 0.1);
  if (level === 0) for (let x = -2.4; x < 2.5; x += 0.6) b.box(x, 0.5, -0.03, x + 0.04, 1.8, 0.03, "#5e5646", 0);
  return part(b);
}

// --- Everyday things -----------------------------------------------------------

/** Storage jars by a house: tall jars for grain, oil and wine, a few small ones. */
function jars(level: number) {
  const b = new Builder(7301);
  const spots: [number, number, number][] = [
    [0, 0, 1.1],
    [0.7, 0.2, 0.95],
    [0.3, 0.75, 1.05],
    [-0.6, 0.45, 0.6],
  ];
  spots.slice(0, level === 2 ? 2 : 4).forEach(([x, z, h], i) => b.jar(x, z, 0, 0.29, h, i % 2 ? "#a06e48" : "#b07a52", level));
  return part(b);
}

/** A two-wheeled cart of planks, its shafts for an ox or a donkey. */
function cart(level: number) {
  const b = new Builder(7302);
  b.box(-0.9, 0.7, -1.2, 0.9, 0.85, 1.2, "#7a5a3a");
  if (level < 2) {
    b.box(-0.9, 0.85, -1.2, -0.82, 1.25, 1.2, "#6b4e33");
    b.box(0.82, 0.85, -1.2, 0.9, 1.25, 1.2, "#6b4e33");
  }
  // The two wheels, solid planks.
  for (const x of [-1.0, 0.95]) b.box(x, 0, -0.62, x + 0.1, 1.24, 0.62, "#5a4530");
  b.box(-0.08, 0.6, 1.2, 0.08, 0.72, 3.0, "#6b4e33");
  if (level === 0) {
    // A load of sacks and a jar.
    b.turned(-0.4, -0.5, 0.85, [[0.28, 0], [0.33, 0.26], [0.1, 0.45]], "#c9b48a", 8, "#a08c62");
    b.turned(0.35, 0.3, 0.85, [[0.26, 0], [0.31, 0.24], [0.1, 0.4]], "#b8a274", 8, "#8f7d56");
    b.jar(0.1, -0.8, 0.85, 0.22, 0.6, "#b07a52");
  }
  return part(b);
}

/** An olive press: a round stone basin with a crushing wheel, and a beam press with stone weights (Perspicacia «Olivo»). */
function olivePress(level: number) {
  const b = new Builder(7303);
  b.round(0, 0, 1.6, 0, 0.7, "#a4957a", level ? 10 : 18);
  b.round(0, 0, 0.4, 0.7, 0.9, "#9a8b70", 8);
  if (level < 2) {
    b.box(-0.25, 0.7, -0.9, 0.25, 1.9, 0.9, "#8f826d"); // the crushing wheel on edge
    b.box(-0.06, 1.2, -1.6, 0.06, 1.35, 1.6, "#6b5236"); // its axle beam
  }
  if (level === 0) {
    // The beam press beside it: a long beam, baskets of pulp, hanging stones.
    b.box(2.2, 0, -0.4, 2.5, 2.2, -0.1, "#6b5236");
    b.box(2.3, 1.4, -0.3, 6.5, 1.6, -0.1, "#5a4530");
    for (const x of [5.4, 6.1]) b.round(x, -0.2, 0.32, 0.3, 0.9, "#9d8f74", 8);
    b.plain = true;
    b.round(3.2, -0.2, 0.5, 0, 0.5, "#4f3f2c", 10);
  }
  return part(b);
}

/** A winepress cut in the rock: a treading floor and a lower vat (Isaías 5:2). */
function winePress(level: number) {
  const b = new Builder(7304);
  b.box(-2, 0, -2, 2, 0.5, 2, "#b3a283", 0.1);
  b.box(-1.7, 0.45, -1.7, 1.7, 0.5, 1.7, "#7a3a3a", 0); // stained floor
  b.box(-1, 0, 2, 1, 0.3, 3.4, "#a9997c", 0.1);
  if (level === 0) b.box(-0.8, 0.28, 2.2, 0.8, 0.3, 3.2, "#5a1e28", 0);
  return part(b);
}

/** An upright loom against a wall, its warp held taut by stone weights. */
function loom(level: number) {
  const b = new Builder(7305);
  for (const x of [-0.8, 0.8]) b.box(x, 0, -0.05, x + 0.1, 2.0, 0.05, "#6b5236");
  b.box(-0.85, 1.9, -0.06, 0.95, 2.0, 0.06, "#5a4530");
  b.plain = true;
  if (level < 2) b.box(-0.7, 0.5, -0.01, 0.8, 1.9, 0.01, "#c9b48a", 0.05);
  if (level === 0) {
    b.box(-0.7, 1.2, -0.012, 0.8, 1.9, 0.012, "#8a3a3a", 0.05); // the woven part
    for (let x = -0.6; x < 0.8; x += 0.2) b.round(x, 0.05, 0.06, 0.35, 0.5, "#8f826d", 6);
  }
  return part(b);
}

/** A booth of poles and leafy branches, a watchman's shelter in the fields (Isaías 1:8). */
function booth(level: number) {
  const b = new Builder(7306);
  for (const [x, z] of [
    [-1.2, -1],
    [1.1, -1],
    [-1.2, 1],
    [1.1, 1],
  ])
    b.box(x, 0, z, x + 0.1, 2.2, z + 0.1, "#6b5236");
  b.plain = true;
  b.box(-1.4, 2.2, -1.2, 1.4, 2.45, 1.3, level ? "#7d8a4a" : "#6f7d40", 0.15);
  if (level === 0) b.box(-1.3, 2.45, -1.1, 1.3, 2.55, 1.2, "#8a9a52", 0.2);
  return part(b);
}

/** Firewood stacked by a wall, and baskets. */
function woodpile(level: number) {
  const b = new Builder(7307);
  for (let i = 0; i < (level ? 3 : 6); i++) b.box(-0.8, i * 0.16, -0.3 + (i % 2) * 0.05, 0.8, i * 0.16 + 0.15, 0.3, i % 2 ? "#6b5236" : "#7a5c3c", 0.15);
  if (level === 0) {
    b.turned(1.2, 0, 0, [[0.24, 0], [0.3, 0.4]], "#b8a274", 8, "#5a4a30");
    b.turned(1.3, 0.6, 0, [[0.2, 0], [0.25, 0.35]], "#a68f5e", 8, "#5a4a30");
  }
  return part(b);
}

// --- What a household leaves on its roof and in its yard (townStanding.ts houseExtras) ---

// Undyed wool and linen most, then a dye faded by washing and sun, one to
// a line: madder, indigo, saffron (several side by side looked like flags).
const CLOTHS = [
  ["#cfc4aa", "#8e4a3c", "#b9a57f", "#d8d0bc"],
  ["#c4b896", "#d8d0bc", "#5b6a7a", "#a89060"],
  ["#d8d0bc", "#8a7656", "#cfc4aa", "#b8913e"],
];

/** A line between two poles with clothes hung to dry, `v` picks the colours. */
function laundry(v: number, level: number) {
  const b = new Builder(7320 + v);
  b.box(-1.25, 0, -0.04, -1.17, 1.8, 0.04, "#6b5236", 0.1);
  b.box(1.17, 0, -0.04, 1.25, 1.8, 0.04, "#6b5236", 0.1);
  b.box(-1.2, 1.72, -0.012, 1.2, 1.745, 0.012, "#8a7a5a", 0);
  const n = level === 2 ? 2 : 4;
  b.plain = true;
  for (let i = 0; i < n; i++) {
    const x0 = -1.05 + i * (2.1 / n) + 0.04;
    const w = 2.1 / n - 0.12;
    const drop = 0.55 + ((v * 7 + i * 3) % 4) * 0.12;
    b.box(x0, 1.72 - drop, -0.02, x0 + w, 1.73, 0.02, CLOTHS[v % CLOTHS.length][(i * (level === 2 ? 2 : 1)) % 4], 0.04);
  }
  return part(b);
}

/** A shelter of poles and dried branches on a roof, for the shade (and the festival's booths, Nehemías 8:16). */
function roofShade(level: number) {
  const b = new Builder(7370);
  for (const [x, z] of [
    [-1.2, -1],
    [1.1, -1],
    [-1.2, 1],
    [1.1, 1],
  ])
    b.box(x, 0, z, x + 0.09, 2.0, z + 0.09, "#6b5236");
  b.plain = true;
  b.box(-1.35, 2.0, -1.15, 1.35, 2.12, 1.25, "#8a7f58", 0.2);
  if (level === 0) {
    for (let i = 0; i < 5; i++) b.box(-1.4, 2.12, -1.1 + i * 0.52, 1.4, 2.18, -0.95 + i * 0.52, i % 2 ? "#7d7a4e" : "#948a5e", 0.25);
    b.box(-1.25, 0.9, 1.05, 1.15, 2.0, 1.1, "#8a7f58", 0.25);
  }
  return part(b);
}

/** Stalks of flax laid out in rows to dry on a roof (Josué 2:6). */
function flax(level: number) {
  const b = new Builder(7330);
  b.plain = true;
  const rows = level ? 3 : 6;
  for (let i = 0; i < rows; i++) {
    const z = -0.6 + (i * 1.2) / (rows - 1);
    b.box(-0.8, 0, z - 0.09, 0.8, 0.07 + (i % 2) * 0.03, z + 0.09, i % 2 ? "#b8a86a" : "#a8985a", 0.12);
  }
  if (level === 0) b.box(0.85, 0, -0.3, 1.05, 0.35, 0.3, "#9a8a52", 0.15);
  return part(b);
}

/** A reed mat with figs, raisins or grain spread on it to dry, `v` picks which. */
function mats(v: number, level: number) {
  const b = new Builder(7340 + v);
  b.plain = true;
  b.box(-0.75, 0, -0.55, 0.75, 0.025, 0.55, "#b59a62", 0.08);
  // Figs, raisins, grain.
  const crop = ["#7a5a3e", "#4a3a2a", "#c8a85a"][v % 3];
  if (level < 2)
    for (let i = 0; i < (level ? 6 : 14); i++) {
      const x = -0.6 + ((i * 37) % 12) * 0.1;
      const z = -0.42 + ((i * 53) % 9) * 0.1;
      b.box(x, 0.025, z, x + 0.14, 0.06, z + 0.12, crop, 0.15);
    }
  else b.box(-0.6, 0.025, -0.42, 0.6, 0.05, 0.42, crop, 0.1);
  return part(b);
}

/** The clay oven (tannur) in the yard, where the household's bread was baked. */
function oven(level: number) {
  const b = new Builder(7350);
  b.turned(0, 0, 0, [[0.44, 0], [0.45, 0.32], [0.38, 0.6], [0.24, 0.8]], ["#a2724c", "#9e6e49", "#9a6a46"], level ? 8 : 14, "#2a1c14");
  if (level === 0) {
    b.plain = true;
    b.round(0.62, 0.15, 0.2, 0, 0.16, "#8a7a62", 8);
  }
  return part(b);
}

/** A hand mill: the lower stone and the upper one worked to and fro on it. */
function handMill(level: number) {
  const b = new Builder(7360);
  b.box(-0.35, 0, -0.22, 0.35, 0.16, 0.22, "#8a8274", 0.1);
  b.box(-0.12, 0.16, -0.2, 0.12, 0.26, 0.2, "#7a7264", 0.1);
  if (level === 0) b.basket(0.55, 0.2, 0, 0.22, 0.16, "#a88a56", "#d0b878");
  return part(b);
}

// --- The countryside at work (countryside.ts) ---------------------------------

/**
 * Sheaves stood up in a stook to dry in the field after reaping and binding
 * (Rut 2:7, 15; Génesis 37:7): bundles of straw, their ears up.
 */
function sheaves(level: number) {
  const b = new Builder(7310);
  b.plain = true;
  const n = level === 2 ? 3 : 6;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const x = Math.cos(a) * 0.25;
    const z = Math.sin(a) * 0.25;
    b.round(x, z, 0.16, 0, 0.75, i % 2 ? "#c9a75e" : "#bf9b52", level ? 5 : 7);
    if (level === 0) b.round(x * 1.1, z * 1.1, 0.2, 0.75, 1.0, "#d8b86c", 7, true);
  }
  return part(b);
}

/** A low heap (charcoal, lime, clay): three lifts, not a cone. */
function heap(b: Builder, x: number, z: number, r: number, h: number, hex: string, sides = 9) {
  b.plain = true;
  b.round(x, z, r, -0.2, h * 0.4, hex, sides);
  b.round(x + r * 0.06, z - r * 0.05, r * 0.72, h * 0.4, h * 0.75, hex, sides);
  b.round(x - r * 0.05, z + r * 0.06, r * 0.4, h * 0.75, h, hex, sides);
  b.plain = false;
}

/**
 * A lime kiln outside a town: a squat round stone kiln with its stoking
 * mouth, a heap of limestone beside it (Isaías 33:12; Amós 2:1 speak of
 * burning to lime). Its smoke is drawn by countryside.ts.
 */
function limeKiln(level: number) {
  const b = new Builder(7311);
  b.round(0, 0, 2.2, 0, 2.6, "#a8997e", level ? 10 : 16);
  b.round(0, 0, 1.5, 2.6, 2.75, "#5e554a", level ? 10 : 16);
  if (level < 2) {
    b.box(-0.5, 0, 2.0, 0.5, 0.9, 2.35, "#1e1915", 0);
    heap(b, 3.4, 0.5, 1.2, 0.8, "#cfc6b1");
  }
  if (level === 0) heap(b, -3.1, -0.8, 0.9, 0.7, "#6b5236");
  return part(b);
}

/**
 * A potter's yard (Jeremías 18:2-4): a low shed of poles and a reed roof over
 * the wheel, rows of jars drying in the sun, a heap of clay, and the kiln they
 * are fired in (Perspicacia, «Alfarero»: «un horno de alfarería»), a clay
 * dome open at the top with its fire hole in front. countryside.ts knows where
 * its smoke comes out (SMOKES).
 */
function potterYard(level: number) {
  const b = new Builder(7312);
  for (const [x, z] of [[-1.6, -1.2], [1.6, -1.2], [-1.6, 1.2], [1.6, 1.2]]) b.round(x, z, 0.08, 0, 2.2, "#6b5236", 6);
  b.plain = true;
  b.box(-1.9, 2.2, -1.5, 1.9, 2.35, 1.5, "#b39a68", 0.1);
  b.plain = false;
  b.round(0, 0, 0.45, 0, 0.55, "#7a5a3a", level ? 8 : 12);
  if (level < 2)
    for (let i = 0; i < 10; i++) {
      const x = 2.6 + (i % 5) * 0.7;
      const z = -1.4 + Math.floor(i / 5) * 1.1;
      b.jar(x, z, 0, 0.25, 0.75, i % 3 ? "#b07a52" : "#a06e48", level);
    }
  heap(b, -3, 0.9, 1, 0.6, "#8a6a4c");
  // The kiln: a drum, its dome in two steps, the dark vent.
  const s = level ? 8 : 12;
  b.plain = true;
  b.round(-3.4, -1.3, 0.95, 0, 0.9, "#96704c", s);
  b.round(-3.4, -1.3, 0.8, 0.9, 1.3, "#a07a55", s);
  b.round(-3.4, -1.3, 0.55, 1.3, 1.6, "#8d6747", s);
  b.round(-3.4, -1.3, 0.32, 1.6, 1.66, "#2c231c", s);
  b.plain = false;
  if (level < 2) b.box(-3.7, 0, -0.45, -3.1, 0.5, -0.32, "#1e1915", 0);
  return part(b);
}

/**
 * A smith's workshop: a stone shed open in front, the forge with its coals and
 * two skin bellows (Isaías 44:12; 54:16; Jeremías 6:29), an anvil, a heap of
 * charcoal, and the ploughshares and mattocks brought to be sharpened
 * (1 Samuel 13:20). Its smoke comes out of the vent over the forge.
 */
function smithy(level: number) {
  const b = new Builder(7315);
  const stone = "#a59577";
  b.box(-2.8, -0.8, -2.2, 2.8, 2.4, -1.75, stone, 0.08);
  b.box(-2.8, -0.8, -1.75, -2.35, 2.4, 1.8, "#9c8c70", 0.08);
  b.box(2.35, -0.8, -1.75, 2.8, 2.4, 1.8, "#a08f72", 0.08);
  b.box(-3, 2.4, -2.4, 3, 2.62, 2.1, "#a88f66", 0.08);
  b.box(-1.75, 2.62, -1.55, -0.85, 2.95, -0.75, "#4a4038", 0);
  if (level === 2) return part(b);
  b.box(-0.1, -0.3, 1.65, 0.1, 2.4, 1.85, "#6b5236", 0.05);
  // The forge and its coals; the bellows beside it.
  b.box(-2, 0, -1.7, -0.6, 0.75, -0.6, "#6f6254", 0.05);
  b.box(-1.6, 0.75, -1.4, -1, 0.85, -0.9, "#e0702c", 0);
  b.plain = true;
  b.round(0, -1.35, 0.32, 0.2, 0.5, "#5b3d28", 8, true);
  b.round(0.65, -1.35, 0.32, 0.2, 0.5, "#64452d", 8, true);
  b.plain = false;
  // The anvil on its block, the trough, the charcoal.
  b.round(0.2, 0.4, 0.3, 0, 0.55, "#6f5437", 8);
  b.box(-0.08, 0.55, 0.22, 0.48, 0.72, 0.58, "#3a3836", 0);
  b.box(1.4, 0, -1.5, 2.2, 0.5, -0.4, "#8d8170", 0.05);
  heap(b, 4, -0.6, 1, 0.55, "#2b2826");
  if (level === 0) {
    b.box(1.45, 0.4, -1.45, 2.15, 0.46, -0.45, "#4c6670", 0);
    // Ploughshares and mattocks leaning on the wall.
    for (let i = 0; i < 4; i++) {
      const z = -0.9 + i * 0.6;
      b.box(2.85, 0, z, 2.95, 1.15, z + 0.09, "#7a5a3a", 0.05);
      b.box(2.83, 1.05, z - 0.16, 3, 1.3, z + 0.25, "#4b4844", 0);
    }
  }
  return part(b);
}

/**
 * A tannery (Perspicacia, «Curtidor»): a workshop of two rooms and a yard with
 * the vats: lime to loosen the hair, then the liquor of sumac or oak bark. The
 * hides dry stretched on frames. Simón's, at Jope, stood by the sea (Hechos
 * 9:43; 10:32).
 */
function tannery(level: number) {
  const b = new Builder(7316);
  b.box(-5, -0.8, -4, 0.2, 2.8, 0, "#b9a684", 0.06);
  b.box(0.2, -0.8, -4, 4, 2.4, -0.4, "#ad9a78", 0.06);
  b.box(-5.15, 2.8, -4.15, 0.35, 3.05, 0.15, "#a08c69", 0.05);
  b.box(0.35, 2.4, -4.1, 4.1, 2.6, -0.3, "#a69270", 0.05);
  if (level === 2) return part(b);
  b.box(-3, 0, -0.02, -2.1, 1.9, 0.04, "#2c231b", 0);
  b.box(1.6, 0, -0.42, 2.5, 1.8, -0.36, "#2c231b", 0);
  // The yard: a terrace of beaten earth, its front (downhill) held by a wall,
  // clear of the grass. The vats: two of lime, four of the brown liquor.
  b.box(-5, -2, 0, 1.4, 0.5, 5, "#a8977a", 0.05);
  const liquor = ["#ddd8c8", "#d5cfbd", "#5d3a22", "#6b4326", "#543420", "#74492a"];
  for (let i = 0; i < 6; i++) {
    const x = -3.6 + (i % 3) * 1.9;
    const z = 1.7 + Math.floor(i / 3) * 1.9;
    b.round(x, z, 0.78, 0.4, 0.95, "#94866c", level ? 8 : 12);
    b.round(x, z, 0.62, 0.95, 0.98, liquor[i], level ? 8 : 12);
  }
  // The hides on their frames.
  const hide = ["#d9c7a6", "#cdb996", "#e0d2b6"];
  for (let i = 0; i < 3; i++) {
    const x = 2.7 + i * 1.75;
    const z = 1.2 + i * 1.1;
    for (const s of [-0.75, 0.75]) b.box(x + s - 0.04, -0.2, z - 0.04, x + s + 0.04, 2, z + 0.04, "#6b5236", 0.05);
    b.box(x - 0.8, 1.92, z - 0.04, x + 0.8, 2, z + 0.04, "#6b5236", 0.05);
    b.plain = true;
    b.box(x - 0.55, 0.55, z - 0.02, x + 0.55, 1.75, z + 0.02, hide[i], 0.05);
    if (level === 0) for (const s of [-0.62, 0.42]) b.box(x + s, 0.4, z - 0.018, x + s + 0.2, 0.75, z + 0.018, hide[i], 0.05);
    b.plain = false;
  }
  if (level === 0) heap(b, -5.9, 0.4, 0.8, 0.6, "#6d4a2c"); // bark
  return part(b);
}

/** How high the quarry's floor is where its worker stands, over the ground of its middle (metres). */
export const QUARRY_FLOOR = 1.02;

/**
 * A quarry: a rock face cut back in benches into the slope, round a floor
 * of trodden chips, and their heap falling down the hillside (1 Reyes 5:17;
 * 6:7; Perspicacia, «Cantera»). The ground can't be dug, so the floor is
 * raised instead: it is level with the hill at the foot of the face, and
 * the waste heaped in front holds it. Its back (-z) goes into the slope (which
 * rises 0.4 to 0.55): one smooth cap of weathered rock runs from the top of
 * the face into the hill, so no block ends in a wedge on the slope.
 */
function quarry(level: number) {
  const b = new Builder(7317);
  // Light enough to be drawn as bare rock, not as laid stones (masonry.ts).
  const fresh = ["#d8ccae", "#d2c4a3", "#dcd1b6", "#cfc09d"];
  // Darker, for the masonry's earth: what the weather and feet have worn.
  const worn = ["#a5936f", "#ab9975", "#a08e6b"];
  const pick = (list: string[]) => list[Math.floor(b.rnd() * list.length) % list.length];
  const W = 6.9;
  // The face curves round the floor: deepest in the middle, its two ends lower and further out.
  const crest = (x: number) => 3.4 - 2.6 * Math.min(1.3, Math.abs(x) / W) ** 2;
  const n = level === 0 ? 11 : level === 1 ? 8 : 5;
  for (let i = 0; i < n; i++) {
    const x0 = -W + (i * 2 * W) / n;
    const x1 = -W + ((i + 1) * 2 * W) / n;
    const side = Math.min(1, Math.abs(x0 + x1) / 2 / W);
    const foot = -3 + 3.9 * side ** 2.4 + (b.rnd() - 0.5) * 0.5;
    const top = Math.min(crest(x0), crest(x1));
    // The top bench under the hill's own surface, then the benches down to the floor.
    b.box(x0, -3, foot - 3, x1, top, foot - 1.15, pick(fresh), 0.05);
    b.box(x0, -3, foot - 1.2, x1, top - 0.8 - b.rnd() * 0.2, foot - 0.45 + b.rnd() * 0.2, pick(fresh), 0.05);
    if (level === 2) continue;
    // The lowest bench: some of its blocks already taken, the next ones parted by the channels cut round them.
    if (side > 0.8 || b.rnd() < 0.32) continue;
    b.box(x0 + 0.09, -3, foot - 0.5, x1 - 0.09, 1.15 + 0.72 + b.rnd() * 0.12, foot + 0.55, pick(fresh), 0.05);
  }
  // The cap: over the benches' tops, back to where the hill has risen past it, and down at both ends.
  const E = W + 1.6;
  const m = level === 2 ? 6 : 12;
  const front = (x: number) => -3 + 3.9 * Math.min(1, Math.abs(x) / W) ** 2.4 - 1.5;
  const cap = (x: number, k: number): number[] => {
    const y = crest(x);
    const z0 = front(x);
    const back = Math.min(z0 - 1, -y / 0.38 - 1.2);
    return [x, y + 0.06 + 0.16 * Math.sin(x * 1.7) * Math.sin(k * 2.2) - (Math.abs(x) > W ? 1.4 * k * 0.5 + 0.7 : 0), z0 + (back - z0) * k];
  };
  for (let i = 0; i < m; i++)
    for (let k = 0; k < 2; k++) {
      const x0 = -E + (i * 2 * E) / m;
      const x1 = -E + ((i + 1) * 2 * E) / m;
      b.face(cap(x0, (k + 1) / 2), cap(x0, k / 2), cap(x1, k / 2), cap(x1, (k + 1) / 2), pick(worn));
    }
  // Down into the ground all round the cap: where the hill is gentler than
  // the cap or falls away, no daylight under its edge.
  const skirt = (p: number[], q: number[]) => b.face(p, [p[0], -6, p[2]], [q[0], -6, q[2]], q, pick(fresh));
  for (let i = 0; i < m; i++) skirt(cap(-E + ((i + 1) * 2 * E) / m, 1), cap(-E + (i * 2 * E) / m, 1));
  for (let k = 0; k < 2; k++) {
    skirt(cap(-E, (k + 1) / 2), cap(-E, k / 2));
    skirt(cap(E, k / 2), cap(E, (k + 1) / 2));
  }
  // The floor and the waste heaped before it.
  const rows = level === 2 ? [-3.4, 1.4, 4.6, 8.2] : [-3.4, -1.2, 1, 2.4, 3.7, 5.2, 6.8, 8.4];
  const cols = level === 2 ? 4 : level === 1 ? 6 : 10;
  const lip = 2.4;
  const heap = (x: number, z: number) => {
    const u = Math.abs(x) / W;
    // Its edge wanders, and it falls away to both sides past the rock's ends.
    const out = Math.max(0, z - lip + 0.8 * Math.sin(x * 0.9 + 1) + 1.6 * u * u);
    const beside = THREE.MathUtils.smoothstep(z, 0, 1.6) * THREE.MathUtils.smoothstep(u, 0.3, 1.05) * 2.7;
    return 1.12 - 0.07 * (z + 1) - out * (0.6 + 0.25 * u * u) - beside + (out > 0.1 ? 0.1 * Math.sin(x * 1.3 + z * 0.8) : 0);
  };
  const heapFrom = b.pos.length;
  for (let r = 0; r + 1 < rows.length; r++)
    for (let c = 0; c < cols; c++) {
      const x0 = -W + 0.2 + (c * (2 * W - 0.4)) / cols;
      const x1 = -W + 0.2 + ((c + 1) * (2 * W - 0.4)) / cols;
      const p = (x: number, z: number) => [x, heap(x, z), z];
      b.face(p(x0, rows[r]), p(x0, rows[r + 1]), p(x1, rows[r + 1]), p(x1, rows[r]), rows[r + 1] <= lip ? pick(["#b3a17c", "#b8a681"]) : pick(worn));
    }
  const heapTo = b.pos.length;
  const built = () => {
    const parts = part(b);
    // The masonry lays earth on what faces up and coursed stone on what is
    // steep, which the heap's sides are: a dry-stone wall down the hill. Its
    // normals are turned up to say it is loose ground all over (the light
    // doesn't read them: the material is flat-shaded).
    const n = parts[0].geometry.getAttribute("normal");
    for (let i = heapFrom / 3; i < heapTo / 3; i++) {
      const v = new THREE.Vector3(n.getX(i) * 0.3, 1, n.getZ(i) * 0.3).normalize();
      n.setXYZ(i, v.x, v.y, v.z);
    }
    return parts;
  };
  // Its toe and its sides too, where the slope falls faster than the heap.
  const edge = W - 0.2;
  const toe = rows[rows.length - 1];
  const on = (x: number, z: number) => [x, heap(x, z), z];
  for (let c = 0; c < cols; c++) skirt(on(-edge + (c * 2 * edge) / cols, toe), on(-edge + ((c + 1) * 2 * edge) / cols, toe));
  for (let r = 0; r + 1 < rows.length; r++) {
    skirt(on(-edge, rows[r]), on(-edge, rows[r + 1]));
    skirt(on(edge, rows[r + 1]), on(edge, rows[r]));
  }
  // Squared blocks waiting on the floor, one of them on another, one on its rollers.
  const block = (x: number, z: number, long: number, deep: number, high: number, lift = 0) => b.box(x, heap(x + long / 2, z + deep / 2) - 0.15 + lift, z, x + long, heap(x + long / 2, z + deep / 2) + high + lift, z + deep, pick(fresh), 0.05);
  block(-4.6, 0.3, 1.9, 0.9, 0.8);
  block(-4.4, 0.35, 1.5, 0.8, 0.7, 0.8);
  block(2.6, 0.2, 2, 0.95, 0.85);
  if (level === 2) return built();
  block(-2.1, 1.1, 1.5, 0.8, 0.72);
  for (const x of [-1.9, -1.35, -0.85]) b.box(x, heap(x, 1.5) - 0.02, 0.85, x + 0.16, heap(x, 1.5) + 0.14, 2.15, "#7a5f3f");
  if (level === 0) {
    // Broken stone down the heap and at the foot of the face.
    for (let i = 0; i < 70; i++) {
      const x = -5.2 + b.rnd() * 10.4;
      const z = i < 12 ? -1.6 + b.rnd() * 2 : 2.2 + b.rnd() * 5;
      const s = 0.1 + b.rnd() ** 2 * 0.5;
      b.box(x, heap(x, z) - 0.2, z, x + s * 1.5, heap(x, z) + s * 0.6, z + s, pick(fresh), 0.08);
    }
  }
  return built();
}

/**
 * A small house of a hamlet (hamlets.ts): one room under a flat roof with
 * its parapet (Deuteronomio 22:8), a low wall round the yard in front, and in
 * some an upper room or a lean-to. Its walls go down well under the floor:
 * it stands on the slope without a footing of its own.
 */
function cottage(v: number, level: number) {
  const b = new Builder(4021 + v * 97);
  const wall = ["#b8a37e", "#bca888", "#ad9a78"][v];
  const cap = ["#b09b76", "#b5a07f", "#a5916d"][v];
  const w = [3.6, 3.1, 3.4][v];
  b.box(-w, -1.6, -3.6, w, 2.6, 0.6, wall, 0.05);
  for (const [x0, z0, x1, z1] of [[-w, -3.6, w, -3.3], [-w, 0.3, w, 0.6], [-w, -3.3, -w + 0.3, 0.3], [w - 0.3, -3.3, w, 0.3]]) b.box(x0, 2.6, z0, x1, 3.2, z1, cap, 0.05);
  // The yard's wall, open in front.
  const low = "#a3937a";
  b.box(-w, -1.6, 0.6, -w + 0.35, 1.1, 3.6, low, 0.08);
  b.box(w - 0.35, -1.6, 0.6, w, 1.1, 3.6, low, 0.08);
  b.box(-w + 0.35, -1.6, 3.25, -0.7, 1.1, 3.6, low, 0.08);
  if (v === 1) b.box(-w + 0.3, 2.6, -3.3, -0.1, 4.7, -0.4, "#bda986", 0.05);
  if (v === 2) b.slope(0.9, w - 0.35, 0.6, 2.2, 2.6, 1.7, 0.14, "#a88d5e");
  if (level === 2) return part(b);
  b.box(-0.5, 0, 0.58, 0.4, 1.8, 0.66, "#2c231b", 0);
  b.box(-w + 0.8, 1.5, 0.58, -w + 1.2, 1.95, 0.66, "#2c231b", 0);
  // A ladder of steps to the roof, outside.
  for (let i = 0; i < (level ? 3 : 6); i++) {
    const k = level ? 2 : 1;
    b.box(w, -1.6, -0.2 - (i + 1) * 0.45 * k, w + 0.7, 2.6 - (level ? 0.86 * (2 - i) : 0.43 * (5 - i)), -0.2 - i * 0.45 * k, "#ab9772", 0.04);
  }
  if (level === 0) {
    b.round(-w + 1, 2.4, 0.5, 0, 0.5, "#9a6f4c", 10, true);
    b.round(1.2, 1.1, 0.24, 0, 0.5, "#b07a52", 8);
  }
  return part(b);
}

/**
 * A farmstead out among the fields: a flat-roofed house with its upper room,
 * a walled yard for the animals with a lean-to, an oven and a grain jar or two
 * (the unwalled settlements in the country round a city: Levítico 25:31).
 */
function farmstead(level: number) {
  const b = new Builder(7318);
  const wall = "#b8a37e";
  b.box(-6, -0.9, -5.5, 2, 2.9, -1, wall, 0.05);
  // The roof's parapet (Deuteronomio 22:8).
  for (const [x0, z0, x1, z1] of [[-6, -5.5, 2, -5.2], [-6, -1.3, 2, -1], [-6, -5.2, -5.7, -1.3], [1.7, -5.2, 2, -1.3]]) b.box(x0, 2.9, z0, x1, 3.6, z1, "#b09b76", 0.05);
  b.box(-5.7, 2.9, -5.2, -2.6, 5.2, -2.4, "#bda986", 0.05);
  b.box(-5.85, 5.2, -5.35, -2.45, 5.4, -2.25, "#a18d69", 0.05);
  // The yard's wall, its gate in front.
  const low = "#a3937a";
  b.box(-6, -0.9, -1, -5.6, 1.35, 5.5, low, 0.08);
  b.box(5.6, -0.9, -5.5, 6, 1.35, 5.5, low, 0.08);
  b.box(2, -0.9, -5.5, 5.6, 1.35, -5.1, low, 0.08);
  b.box(-5.6, -0.9, 5.1, -1, 1.35, 5.5, low, 0.08);
  b.box(1, -0.9, 5.1, 5.6, 1.35, 5.5, low, 0.08);
  // The lean-to for the animals.
  b.slope(2.4, 5.6, -5.1, 2.3, -1.6, 1.8, 0.16, "#a88d5e");
  if (level === 2) return part(b);
  for (const x of [2.6, 5.3]) b.box(x, -0.4, -1.85, x + 0.14, 1.75, -1.7, "#6b5236", 0.05);
  b.box(-2.4, 0, -1.02, -1.4, 1.9, -0.95, "#2c231b", 0);
  b.box(-4.6, 1.5, -1.02, -4.1, 1.95, -0.95, "#2c231b", 0);
  b.box(-2.62, 3, -3.9, -2.56, 4.7, -3.1, "#2c231b", 0);
  // Steps up to the roof, outside.
  for (let i = 0; i < (level ? 4 : 8); i++) {
    const k = level ? 2 : 1;
    b.box(2, -0.4, -1.3 - (i + 1) * 0.42 * k, 2.8, 2.9 - (level ? 0.72 * (3 - i) : 0.36 * (7 - i)), -1.3 - i * 0.42 * k, "#ab9772", 0.04);
  }
  b.round(-4.3, 3.6, 0.6, 0, 0.55, "#9a6f4c", level ? 8 : 12, true);
  if (level === 0) {
    b.round(-0.6, -0.55, 0.28, 0, 0.6, "#b07a52", 8);
    b.round(0.1, -0.5, 0.24, 0, 0.5, "#a06e48", 8);
    b.box(3.2, 0, -4.8, 5, 0.45, -4.3, "#8d8170", 0.05); // manger
  }
  return part(b);
}

/** Cedar logs, trimmed, stacked for hauling to the sea (1 Reyes 5:6, 9). */
function cedarLogs(level: number) {
  const b = new Builder(7313);
  const rows = level === 2 ? 2 : 3;
  for (let r = 0; r < rows; r++)
    for (let i = 0; i < rows - r + 1; i++) {
      const x = (i - (rows - r) / 2) * 0.75;
      b.box(x - 0.33, r * 0.62, -4, x + 0.33, r * 0.62 + 0.62, 4, i % 2 ? "#8a5f3c" : "#7a5233", 0.1);
    }
  return part(b);
}

/** One cedar log being dragged by its oxen. */
function cedarLog(level: number) {
  const b = new Builder(7314);
  b.box(-0.35, 0, -5, 0.35, 0.7, 5, "#7a5233", level ? 0.05 : 0.1);
  return part(b);
}

// --- Ruins ---------------------------------------------------------------------

// What is left of a city: stubs of its wall, the shells of houses without
// their roofs, heaps of stones. A burned city's stones are blackened
// (Josué 8:28, «un montón de ruinas»).
const RUIN = { stone: "#a39680", dark: "#4a4038", earth: "#8f7c62" };
const shade = (burned: boolean, hex: string) => (burned ? new THREE.Color(hex).lerp(new THREE.Color(RUIN.dark), 0.7).getStyle() : hex);

function rubble(v: number, burned: boolean, level: number) {
  const b = new Builder(7400 + v * 17 + (burned ? 5 : 0));
  b.heap(0, 0, 2.3 + v * 0.4, 0.75 + v * 0.15, shade(burned, RUIN.earth), level ? 7 : 11);
  for (let i = 0; i < (level === 2 ? 3 : level ? 6 : 12); i++) {
    const x = (b.rnd() - 0.5) * 3.4;
    const z = (b.rnd() - 0.5) * 3.4;
    const s = 0.3 + b.rnd() * 0.5;
    b.box(x, 0, z, x + s, s * 0.7 + b.rnd() * 0.3, z + s * 0.8, shade(burned, RUIN.stone), 0.2);
  }
  return part(b);
}

function houseShell(v: number, burned: boolean, level: number) {
  const b = new Builder(7500 + v * 23 + (burned ? 7 : 0));
  const W = 8 + v;
  const D = 9;
  const stone = shade(burned, RUIN.stone);
  // Four walls broken to uneven heights, a gap where the door was.
  const wall = (x0: number, z0: number, x1: number, z1: number) => {
    const along = Math.abs(x1 - x0) > Math.abs(z1 - z0);
    const len = along ? x1 - x0 : z1 - z0;
    const steps = level ? 2 : 4;
    for (let k = 0; k < steps; k++) {
      const a = (k / steps) * len;
      const c = ((k + 1) / steps) * len;
      const h = 0.4 + b.rnd() * (level ? 1.2 : 2.2);
      if (along) b.box(x0 + a, 0, z0, x0 + c, h, z1, stone, 0.15);
      else b.box(x0, 0, z0 + a, x1, h, z0 + c, stone, 0.15);
    }
  };
  wall(-W / 2, -D / 2, W / 2, -D / 2 + 0.6);
  wall(-W / 2, -D / 2, -W / 2 + 0.6, D / 2);
  wall(W / 2 - 0.6, -D / 2, W / 2, D / 2);
  wall(-W / 2, D / 2 - 0.6, -0.8, D / 2);
  wall(0.8, D / 2 - 0.6, W / 2, D / 2);
  if (level < 2) b.heap(1, 0, 2.4, 0.8, shade(burned, RUIN.earth), 8);
  if (level === 0 && burned) b.box(-2, 0.01, -2, 1, 0.04, 1, RUIN.dark, 0); // ash
  return part(b);
}

function wallStub(burned: boolean, level: number) {
  const b = new Builder(7601 + (burned ? 3 : 0));
  // A stretch of fallen wall: the lowest courses still in line, the rest tumbled outward.
  const stone = shade(burned, RUIN.stone);
  for (let k = 0; k < (level ? 3 : 6); k++) {
    const x0 = -14 + (k * 28) / (level ? 3 : 6);
    const x1 = -14 + ((k + 1) * 28) / (level ? 3 : 6);
    b.box(x0, 0, -2, x1, 0.8 + b.rnd() * 2.2, 2, stone, 0.15);
  }
  if (level < 2) b.heap(0, 3.5, 4.2, 1.2, shade(burned, RUIN.earth), 10);
  return part(b);
}

// --- The catalogue -------------------------------------------------------------

const VARIANTS = 6;
export const PROCEDURAL: Record<string, Procedural> = {};
const add = (id: string, kind: string, meters: [number, number, number], build: (level: number) => Part[]) => (PROCEDURAL[id] = { kind, meters, build });
for (let v = 0; v < VARIANTS; v++) {
  add(`house-isr-${v}`, "prop", [12, 6, 13], (l) => israelite(v, l));
  add(`house-bas-${v}`, "prop", [11, 6, 12], (l) => israelite(v, l, "basalt"));
  add(`house-jud-${v}`, "prop", [13, 7, 14], (l) => israelite(v, l, "judean"));
  add(`house-can-${v}`, "prop", [12, 4, 12], (l) => canaanite(v, l));
  add(`house-egy-${v}`, "prop", [13, 7, 11], (l) => egyptian(v, l));
  add(`house-mes-${v}`, "prop", [13, 7, 13], (l) => mesopotamian(v, l));
  add(`house-cla-${v}`, "prop", [15, 10, 16], (l) => classical(v, l));
}
add("well", "prop", [5, 2.2, 2], well);
add("threshing-floor", "prop", [15, 1, 15], threshingFloor);
add("sheepfold", "prop", [17, 1.4, 17], sheepfold);
for (let v = 0; v < 4; v++) {
  add(`market-stall-${v}`, "prop", [3.4, 2.6, 2.6], (l) => marketStall(v, l));
  for (const stone of Object.keys(STALL_STONE) as StallStone[]) if (stone !== "field") add(`market-stall-${stone}-${v}`, "prop", [3.4, 2.6, 2.6], (l) => marketStall(v, l, stone));
}
add("net-rack", "prop", [6, 2, 1.2], netRack);
add("market-awning", "prop", [8, 3, 5], marketAwning);
add("jars", "prop", [1.6, 1.2, 1.4], jars);
add("cart", "prop", [2.2, 1.4, 4.2], cart);
add("olive-press", "prop", [8, 2, 3.4], olivePress);
add("wine-press", "prop", [4, 0.6, 5.4], winePress);
add("loom", "prop", [1.8, 2, 0.2], loom);
add("booth", "prop", [2.8, 2.6, 2.6], booth);
add("woodpile", "prop", [3, 1, 1], woodpile);
// Trees grown in code (trees.ts), until the woods have models of their own.
for (const t of grownTrees()) add(t.id, "prop", t.meters, t.build);
for (let v = 0; v < 3; v++) {
  add(`laundry-${v}`, "prop", [2.5, 1.8, 0.1], (l) => laundry(v, l));
  add(`drying-mat-${v}`, "prop", [1.5, 0.06, 1.1], (l) => mats(v, l));
}
add("drying-flax", "prop", [2.1, 0.35, 1.4], flax);
add("roof-shade", "prop", [2.8, 2.2, 2.4], roofShade);
add("bread-oven", "prop", [1.3, 0.8, 0.95], oven);
add("hand-mill", "prop", [1.1, 0.3, 0.6], handMill);
add("sheaves", "prop", [0.9, 1.1, 0.9], sheaves);
add("lime-kiln", "prop", [9, 2.8, 6], limeKiln);
add("potter-yard", "prop", [10.5, 2.4, 4.6], potterYard);
add("smithy", "prop", [7.4, 2.95, 4.6], smithy);
add("tannery", "prop", [12.6, 3.05, 8.6], tannery);
add("quarry", "prop", [14.4, 3.6, 17], quarry);
add("farmstead", "prop", [12, 5.4, 11], farmstead);
for (let v = 0; v < 3; v++) add(`cottage-${v}`, "prop", v === 1 ? [7.6, 4.7, 7.4] : [7.6, 3.4, 7.4], (l) => cottage(v, l));
add("cedar-logs", "prop", [2.6, 1.9, 8], cedarLogs);
add("cedar-log", "prop", [0.7, 0.7, 10], cedarLog);
for (const burned of [false, true]) {
  const tag = burned ? "-burned" : "";
  for (let v = 0; v < 3; v++) {
    add(`rubble${tag}-${v}`, "prop", [5, 1.2, 5], (l) => rubble(v, burned, l));
    add(`house-shell${tag}-${v}`, "prop", [10, 2.6, 9], (l) => houseShell(v, burned, l));
  }
  add(`wall-stub${tag}`, "prop", [28, 3, 8], (l) => wallStub(burned, l));
}

export type HouseStyle = "israelite" | "basalt" | "judean" | "canaanite" | "egypt" | "mesopotamia" | "classical";
const PREFIX: Record<HouseStyle, string> = { israelite: "house-isr", basalt: "house-bas", judean: "house-jud", canaanite: "house-can", egypt: "house-egy", mesopotamia: "house-mes", classical: "house-cla" };
/**
 * The house models of a style. Where the style has its modelled houses
 * (`house-isr-m0`... made with Meshy, textured like the people and the
 * landmarks), only those: a street of them next to plain code-built ones
 * looked like two different games. The houses made in code stay for the
 * styles not modelled yet.
 */
// Models kept out of the towns until they are made again: house-mes-m1's
// roof is crossed by a tilted slab (its stair's cover) that stands above
// the roof on one side and dips under it on the other, a dark gash seen
// from above (plans/estudio.md).
const FLAWED = new Set(["house-mes-m1"]);
export function housesOf(style: HouseStyle): string[] {
  const modelled = Object.keys(modelList).filter((id) => id.startsWith(`${PREFIX[style]}-m`) && !FLAWED.has(id));
  if (modelled.length) return modelled;
  const own = Array.from({ length: VARIANTS }, (_, v) => `${PREFIX[style]}-${v}`);
  // The imported model only where its look fits (not among basalt houses).
  const imported = style === "israelite" || style === "canaanite" || style === "judean" ? ["house-israelite"] : style === "egypt" || style === "mesopotamia" ? ["house-egypt"] : style === "classical" ? ["house-greco-roman"] : [];
  return [...own, ...imported];
}
