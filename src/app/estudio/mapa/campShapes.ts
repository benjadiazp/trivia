// The shapes Israel's camp is drawn with (camp.ts): goat-hair tents at three
// levels of detail, the runs of tents seen from afar, the banners, and the
// soft sprites of the fires and of the pillar of cloud and fire.
import * as THREE from "three";
import { METER } from "./units";
import { TRIBES, rng, type Layout } from "./campLayout";

/** Triangles (x, y, z in metres, front toward +z) with a colour each, into a geometry. */
function shape(tris: [number, number, number][][], colors: string[]) {
  const pos: number[] = [];
  const col: number[] = [];
  const c = new THREE.Color();
  tris.forEach((t, k) => {
    c.set(colors[k]);
    for (const p of t) {
      pos.push(...p);
      col.push(c.r, c.g, c.b);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}
const quad = (a: number[], b: number[], c: number[], d: number[]) => [a, b, c, a, c, d].reduce<[number, number, number][][]>((out, p, i) => (i % 3 ? out[out.length - 1].push(p as [number, number, number]) : out.push([p as [number, number, number]]), out), []);

// Goat-hair tents (Perspicacia «Tienda»): black cloth on poles of 1.5-2 m,
// the tallest in the middle, the roof sagging between them, the sides closed
// with cloths and the front open.
export function midTent() {
  // The back slope darker than the front, or from above the two run
  // together into one flat slab.
  const hair = "#ffffff";
  const backHair = "#8c8c8c";
  const cloth = "#a8a8a8";
  const inside = "#3a3a3a";
  // Three poles along the ridge, the cloth sagging between them (as the Meshy tent).
  const xs = [-4, -2.6, -1.3, 0, 1.3, 2.6, 4];
  const ridge = [1.7, 2.3, 1.95, 2.35, 1.95, 2.3, 1.7];
  const back = 1.1;
  const front = 1.5;
  const tris: [number, number, number][][] = [];
  const cols: string[] = [];
  const push = (q: [number, number, number][][], color: string) => {
    for (const t of q) {
      tris.push(t);
      cols.push(color);
    }
  };
  for (let k = 0; k < xs.length - 1; k++) {
    // Back slope, front slope, wound to face up: they faced down, so from
    // above the roof was culled and only the back and side cloths were seen
    // (thin dark slivers as the tents came down, slabs in the camp).
    push(quad([xs[k], back, -3], [xs[k], ridge[k], 0], [xs[k + 1], ridge[k + 1], 0], [xs[k + 1], back, -3]), backHair);
    push(quad([xs[k], ridge[k], 0], [xs[k], front, 3], [xs[k + 1], front, 3], [xs[k + 1], ridge[k + 1], 0]), hair);
  }
  // The back cloth to the ground, and the side cloths.
  push(quad([4, 0, -3], [-4, 0, -3], [-4, back, -3], [4, back, -3]), cloth);
  for (const x of [-4, 4]) {
    const flip = x < 0;
    const pts: [number, number, number][] = [
      [x, 0, -3],
      [x, 0, 3],
      [x, front, 3],
      [x, ridge[flip ? 0 : xs.length - 1], 0],
      [x, back, -3],
    ];
    for (const [a, b, c] of [
      [0, 1, 2],
      [0, 2, 3],
      [0, 3, 4],
    ]) {
      tris.push(flip ? [pts[a], pts[b], pts[c]] : [pts[a], pts[c], pts[b]]);
      cols.push(cloth);
    }
  }
  // The shade inside the open front.
  push(quad([-3.9, 0, 1.2], [3.9, 0, 1.2], [3.9, 2.1, 1.2], [-3.9, 2.1, 1.2]), inside);
  return ridgeLit(shape(tris, cols), 2.35);
}
/**
 * A far tent: two roof slopes to the ground (4 triangles), inside the near
 * one. `wide`: a little longer and wider than the tent (with its shade and
 * ropes, as the far rows are), for blocks with no near tents in them, so
 * that from half a kilometre and more, where a tent is a few pixels, the
 * camp still reads as tents in rows rather than a faint dotted grid (seen
 * at Sinaí from 1.2 km, 2026-12-11).
 */
/**
 * The far tents' cloth, lighter toward the ridge, where the sun fades it and
 * the light falls: one flat black, a tent seen from above had no shape and
 * the camp was rows of dark slabs.
 */
function ridgeLit(g: THREE.BufferGeometry, top: number) {
  const pos = g.getAttribute("position");
  const col = g.getAttribute("color");
  for (let i = 0; i < pos.count; i++) {
    const up = Math.min(1, Math.max(0, pos.getY(i) / top));
    const k = 0.75 + 2.4 * up;
    col.setXYZ(i, col.getX(i) * k, col.getY(i) * k, col.getZ(i) * k * 0.93);
  }
  return g;
}
export function miniTent(wide = false) {
  const c = "#ffffff";
  const [x, z, h] = wide ? [4.8, 3.8, 2.1] : [3.8, 2.8, 1.9];
  // Both slopes wound to face up and out (they faced down: from above, where
  // the far camp is seen from, the small tents and the rows were culled away).
  // The ridge shorter than the eaves: the ends slope in, as cloth on poles does.
  const r = x * 0.68;
  return ridgeLit(
    shape(
      [
        ...quad([-x, 0, -z], [-r, h, 0], [r, h, 0], [x, 0, -z]),
        ...quad([-r, h, 0], [-x, 0, z], [x, 0, z], [r, h, 0]),
        [
          [-x, 0, z],
          [-r, h, 0],
          [-x, 0, -z],
        ],
        [
          [x, 0, -z],
          [r, h, 0],
          [x, 0, z],
        ],
      ],
      [c, c, c, c, c, c]
    ),
    h
  );
}
/**
 * A run of five tents along a row, seen from far: 1 m long (stretched to the
 * run), a small roof of four sides for each tent and bare ground between two.
 * It was one ridge that dipped twice, and from a kilometre up a run was a
 * dark slab. Wider than a tent (a tent and its shade), so that the camp still
 * reads as the dark spread it was. Each way of drawing a run covers about as
 * much ground a tent (~75 m²), and so does the wide small tent: where they
 * covered 60 to 84, the camp was darker in one patch than in the next.
 */
export function rowTents() {
  const c = "#ffffff";
  const [l, w, h] = [0.088, 4.2, 2.4];
  const tris: [number, number, number][][] = [];
  for (let i = -2; i <= 2; i++) {
    const x = i * 0.2;
    const foot: [number, number, number][] = [
      [x - l, 0, -w],
      [x - l, 0, w],
      [x + l, 0, w],
      [x + l, 0, -w],
    ];
    for (let k = 0; k < 4; k++) tris.push([foot[k], foot[(k + 1) % 4], [x, h, 0]]);
  }
  return ridgeLit(shape(tris, tris.map(() => c)), h);
}
/**
 * The same run from kilometres away, five tents of two triangles: the slopes
 * before and behind the ridge, each narrowing to a point on the ground, so a
 * gap still shows between two of them.
 */
export function farTents() {
  const c = "#ffffff";
  const n = 5;
  const [l, w, h] = [0.5 / n, 7.5, 2.4];
  const tris: [number, number, number][][] = [];
  for (let i = 0; i < n; i++) {
    const x = (2 * i + 1) * l - 0.5;
    const [a, b]: [number, number, number][] = [
      [x - l, h, 0],
      [x + l, h, 0],
    ];
    tris.push([a, [x, 0, w], b], [b, [x, 0, -w], a]);
  }
  return ridgeLit(shape(tris, tris.map(() => c)), h);
}
/**
 * And from farther still, one plain ridge: the gaps between tents, smaller
 * than a pixel there, beat against the pixels in a herringbone over the whole
 * camp. The lanes between the rows are what reads.
 */
export function farRun() {
  const c = "#ffffff";
  // Low: seen aslant its whole front shows, and of the narrowing tents' only half.
  const [w, h] = [3.75, 1.2];
  const tris = [...quad([-0.5, 0, -w], [-0.5, h, 0], [0.5, h, 0], [0.5, 0, -w]), ...quad([-0.5, h, 0], [-0.5, 0, w], [0.5, 0, w], [0.5, h, 0])];
  return ridgeLit(shape(tris, tris.map(() => c)), h);
}
// The goat hair: black and dark browns, now and then a faded, patched one.
export const TONES = ["#262220", "#2e2823", "#211d1b", "#362e27", "#2b2725", "#3b3229", "#5a4d3f"].map((h) => new THREE.Color(h));

/** Banners: a pole and a cloth in two bands, the leading tribes' larger. */
export function bannerGeometry(list: Layout["banners"], groundAt: (e: number, s: number) => number) {
  // Built in world units around the camp's centre: metres across, the ground's height up.
  const pos: number[] = [];
  const col: number[] = [];
  const c = new THREE.Color();
  const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, color: string) => {
    c.set(color);
    const v = [
      [x0, y0, z0],
      [x1, y0, z0],
      [x1, y1, z0],
      [x0, y1, z0],
      [x0, y0, z1],
      [x1, y0, z1],
      [x1, y1, z1],
      [x0, y1, z1],
    ].map(([x, y, z]) => [x * METER, y, z * METER]);
    for (const f of [
      [0, 3, 2, 1],
      [4, 5, 6, 7],
      [0, 4, 7, 3],
      [1, 2, 6, 5],
      [3, 7, 6, 2],
      [0, 1, 5, 4],
    ])
      for (const k of [0, 1, 2, 0, 2, 3]) {
        pos.push(...v[f[k]]);
        col.push(c.r, c.g, c.b);
      }
  };
  for (const b of list) {
    const t = TRIBES[b.tribe];
    const k = b.lead ? 1.4 : 1;
    const y = groundAt(b.e, b.s);
    const m = METER;
    const pole = 7 * k;
    box(b.e - 0.08, y, b.s - 0.08, b.e + 0.08, y + pole * m, b.s + 0.08, "#6b5236");
    box(b.e + 0.08, y + (pole - 1.1 * k) * m, b.s - 0.03, b.e + 0.08 + 3 * k, y + (pole - 0.05) * m, b.s + 0.03, t.flag[0]);
    box(b.e + 0.08, y + (pole - 2.1 * k) * m, b.s - 0.03, b.e + 0.08 + 3 * k, y + (pole - 1.1 * k) * m, b.s + 0.03, t.flag[1]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

export function softSprite(core: number) {
  const S = 64;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = S;
  const g = canvas.getContext("2d")!;
  const grad = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  grad.addColorStop(0, `rgba(255,255,255,${core})`);
  grad.addColorStop(0.45, `rgba(255,255,255,${core * 0.45})`);
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, S, S);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** A soft, lumpy puff for the pillar of cloud (as vfx.ts draws its smoke). */
export function puffTexture() {
  const S = 128;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = S;
  const g = canvas.getContext("2d")!;
  const random = rng(11);
  for (let i = 0; i < 16; i++) {
    const x = S / 2 + (random() - 0.5) * S * 0.4;
    const y = S / 2 + (random() - 0.5) * S * 0.4;
    const r = S * (0.16 + random() * 0.2);
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, "rgba(255,255,255,0.5)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, S, S);
  }
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
