// What the ground looks like close up, drawn in code: four tileable
// pictures (pebbly terra rossa soil, cracked limestone, wind-rippled sand,
// dry grass and litter) in one texture. The ground's shader (life.ts) lays
// them on the land near the camera at two sizes, turned against each other
// so they never visibly repeat, under the colours it already paints: the
// colour says what the ground is, these say what it is made of.
//
// Each picture is grey around 0.5 ("no change") in its red channel, with a
// height in green (stones stand up) the shader uses to shade them.
import * as THREE from "three";
import { METER } from "./units";
import { BUDGET } from "./memory";

/** One detail picture covers this much ground (world units): 3 m. */
export const GROUND_TILE = 3 * METER;

const S = BUDGET.groundDetail;

function tile(paint: (g: CanvasRenderingContext2D, rnd: () => number) => void, seed: number) {
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const g = c.getContext("2d")!;
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  g.fillStyle = "rgb(128,128,128)";
  g.fillRect(0, 0, S, S);
  paint(g, rnd);
  return c;
}

/** Draws at x, y and again across each edge, so the tile wraps. */
function wrapped(x: number, y: number, r: number, draw: (x: number, y: number) => void) {
  for (const ox of [0, -S, S])
    for (const oy of [0, -S, S]) {
      const px = x + ox;
      const py = y + oy;
      if (px + r < 0 || px - r > S || py + r < 0 || py - r > S) continue;
      draw(px, py);
    }
}

function grain(g: CanvasRenderingContext2D, rnd: () => number, amount: number) {
  const img = g.getImageData(0, 0, S, S);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (rnd() - 0.5) * amount;
    img.data[i] += n;
  }
  g.putImageData(img, 0, 0);
}

function blotches(g: CanvasRenderingContext2D, rnd: () => number, count: number, strength: number) {
  for (let i = 0; i < count; i++) {
    const x = rnd() * S;
    const y = rnd() * S;
    const r = 15 + rnd() * 70;
    const v = rnd() < 0.5 ? "0,0,0" : "255,255,255";
    wrapped(x, y, r, (px, py) => {
      const grad = g.createRadialGradient(px, py, 0, px, py, r);
      grad.addColorStop(0, `rgba(${v},${strength})`);
      grad.addColorStop(1, `rgba(${v},0)`);
      g.fillStyle = grad;
      g.fillRect(px - r, py - r, r * 2, r * 2);
    });
  }
}

/**
 * Stones lying on the ground, set into its height (green) as domes: high in
 * the middle, steep at the foot, so the shader's light falls on one side and
 * leaves the other. Each is its own tone (red), a little darker toward its
 * foot, and darkens the soil just round it (where light can't reach, from
 * any side: no painted shadow, since the sun moves). Sizes are in pixels of
 * the picture (S of them cover 3 m); `lift` is how high a stone of size r
 * stands, as a share of r.
 */
function stones(g: CanvasRenderingContext2D, rnd: () => number, count: number, size: [number, number], tone: [number, number], lift = 0.6) {
  const img = g.getImageData(0, 0, S, S);
  const d = img.data;
  // Sizes were chosen for a 512 picture; the phones' 256 one keeps the same stones.
  const k = S / 512;
  for (let i = 0; i < count; i++) {
    const x = rnd() * S;
    const y = rnd() * S;
    const r = (size[0] + rnd() * (size[1] - size[0])) * k;
    const a = rnd() * Math.PI;
    const ry = r * (0.55 + rnd() * 0.4);
    const v = tone[0] + rnd() * (tone[1] - tone[0]);
    const top = r * lift * (0.7 + rnd() * 0.6) * (255 / (24 * k));
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const reach = Math.ceil(r * 1.5) + 1;
    for (let py = -reach; py <= reach; py++)
      for (let px = -reach; px <= reach; px++) {
        const u = (px * ca + py * sa) / r;
        const w = (-px * sa + py * ca) / ry;
        const e = Math.hypot(u, w);
        if (e >= 1.45) continue;
        const X = (((Math.floor(x) + px) % S) + S) % S;
        const Y = (((Math.floor(y) + py) % S) + S) % S;
        const o = (Y * S + X) * 4;
        if (e < 1) {
          const dome = Math.sqrt(1 - e * e);
          const base = d[o + 1];
          d[o + 1] = Math.min(255, Math.max(base, base * 0.3 + 128 * 0.7 + top * dome));
          d[o] = Math.max(0, Math.min(255, v * (0.82 + 0.18 * dome) + (rnd() - 0.5) * 10));
        } else {
          // The soil round its foot, in its shade from every side.
          d[o] = d[o] * (1 - 0.3 * (1.45 - e) / 0.45);
        }
      }
  }
  g.putImageData(img, 0, 0);
}

/** Gentle swells and hollows of the soil itself, in its height only (green). */
function swells(g: CanvasRenderingContext2D, rnd: () => number, count: number, amount: number) {
  const img = g.getImageData(0, 0, S, S);
  const d = img.data;
  const k = S / 512;
  for (let i = 0; i < count; i++) {
    const x = rnd() * S;
    const y = rnd() * S;
    const r = (12 + rnd() * 50) * k;
    const h = (rnd() - 0.5) * 2 * amount;
    const reach = Math.ceil(r);
    for (let py = -reach; py <= reach; py++)
      for (let px = -reach; px <= reach; px++) {
        const e = Math.hypot(px, py) / r;
        if (e >= 1) continue;
        const X = (((Math.floor(x) + px) % S) + S) % S;
        const Y = (((Math.floor(y) + py) % S) + S) % S;
        const o = (Y * S + X) * 4;
        const f = (1 - e * e) * (1 - e * e);
        d[o + 1] = Math.max(0, Math.min(255, d[o + 1] + h * f));
        // Hollows a little darker (damper, finer soil), swells paler.
        d[o] = Math.max(0, Math.min(255, d[o] + h * f * 0.25));
      }
  }
  g.putImageData(img, 0, 0);
}

const soil = () =>
  tile((g, rnd) => {
    blotches(g, rnd, 40, 0.12);
    swells(g, rnd, 120, 22);
    grain(g, rnd, 40);
    // Grit, pebbles, stones and a few cobbles (0.6 cm a pixel).
    stones(g, rnd, 420, [1.5, 4], [95, 175]);
    stones(g, rnd, 90, [5, 11], [110, 190]);
    stones(g, rnd, 10, [14, 24], [115, 185], 0.45);
  }, 11);

const rock = () =>
  tile((g, rnd) => {
    blotches(g, rnd, 30, 0.18);
    // Bedding planes and the cracks across them.
    for (let i = 0; i < 9; i++) {
      const y = rnd() * S;
      g.strokeStyle = `rgba(0,0,0,${0.25 + rnd() * 0.25})`;
      g.lineWidth = 1 + rnd() * 3;
      wrapped(0, y, 10, (_, py) => {
        g.beginPath();
        g.moveTo(0, py);
        for (let x = 0; x <= S; x += 16) g.lineTo(x, py + Math.sin(x * 0.02 + i) * 6 + (rnd() - 0.5) * 4);
        g.stroke();
      });
    }
    for (let i = 0; i < 40; i++) {
      let x = rnd() * S;
      let y = rnd() * S;
      g.strokeStyle = "rgba(0,0,0,0.35)";
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(x, y);
      for (let k = 0; k < 6; k++) {
        x += (rnd() - 0.5) * 18;
        y += 6 + rnd() * 12;
        g.lineTo(x, y);
      }
      g.stroke();
    }
    grain(g, rnd, 50);
    stones(g, rnd, 50, [2, 6], [120, 190]);
  }, 22);

const sand = () =>
  tile((g, rnd) => {
    // Ripples across the wind, wavy.
    for (let y = 0; y < S; y += 7) {
      g.strokeStyle = `rgba(0,0,0,${0.08 + rnd() * 0.05})`;
      g.lineWidth = 2;
      g.beginPath();
      for (let x = 0; x <= S; x += 8) {
        const yy = y + Math.sin((x / S) * Math.PI * 4 + y * 0.05) * 3;
        if (x === 0) g.moveTo(x, yy);
        else g.lineTo(x, yy);
      }
      g.stroke();
    }
    blotches(g, rnd, 20, 0.06);
    grain(g, rnd, 22);
    stones(g, rnd, 25, [1, 2.5], [120, 170]);
  }, 33);

const litter = () =>
  tile((g, rnd) => {
    blotches(g, rnd, 50, 0.14);
    // Blades and stalks of dry grass lying every way, and seeds.
    for (let i = 0; i < 1800; i++) {
      const x = rnd() * S;
      const y = rnd() * S;
      const a = rnd() * Math.PI;
      const l = 4 + rnd() * 12;
      const v = rnd() < 0.5 ? "255,240,200" : "30,30,20";
      g.strokeStyle = `rgba(${v},${0.15 + rnd() * 0.25})`;
      g.lineWidth = 1;
      wrapped(x, y, l, (px, py) => {
        g.beginPath();
        g.moveTo(px, py);
        g.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l);
        g.stroke();
      });
    }
    grain(g, rnd, 30);
    stones(g, rnd, 60, [1, 3], [110, 170]);
  }, 44);

let texture: THREE.Texture | null = null;
// Each picture drawn once; let go of when they are one.
const drawn = new Map<() => HTMLCanvasElement, HTMLCanvasElement>();
const picture = (draw: () => HTMLCanvasElement) => {
  let c = drawn.get(draw);
  if (!c) drawn.set(draw, (c = draw()));
  return c;
};
/** The four pictures below, one a step (prepareGround). */
export function* groundDetailSteps() {
  for (const draw of [soil, rock, sand, litter]) {
    if (!texture) picture(draw);
    yield;
  }
  groundDetailTexture();
}
/** The four pictures, two by two: soil, rock / sand, litter. */
export function groundDetailTexture() {
  if (texture) return texture;
  const c = document.createElement("canvas");
  c.width = c.height = S * 2;
  const g = c.getContext("2d")!;
  g.drawImage(picture(soil), 0, 0);
  g.drawImage(picture(rock), S, 0);
  g.drawImage(picture(sand), 0, S);
  g.drawImage(picture(litter), S, S);
  drawn.clear();
  const t = new THREE.CanvasTexture(c);
  // Rows as drawn: soil and rock at v 0, sand and litter at v 0.5.
  t.flipY = false;
  t.colorSpace = THREE.NoColorSpace;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  return (texture = t);
}

/**
 * Paving for the roads and streets that are paved (roads.ts, kinds 1 and
 * 4), drawn in code like the pictures above: polygonal flags, as the Roman
 * roads were laid (basalt in Galilee and the Golan, limestone in Judea), a
 * stone across 40-60 cm, with joints between. Grey around 0.5 in red, each
 * stone its own tone; the height in green, high in a stone's middle, worn
 * down at its edges, lowest in the joints. One picture covers GROUND_TILE
 * and wraps.
 */
let paving: HTMLCanvasElement | null = null;
export function pavingCanvas() {
  if (paving) return paving;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const g = c.getContext("2d")!;
  const img = g.createImageData(S, S);
  let seed = 55;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  // A stone's middle in each cell of a 6 x 6 grid, nudged: about 50 cm apart.
  const N = 6;
  const centres: [number, number, number][] = [];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) centres.push([(i + 0.15 + rnd() * 0.7) / N, (j + 0.15 + rnd() * 0.7) / N, rnd()]);
  // All the pixels in one cell see the same 25 neighbours. Unwrap them
  // once per cell and take roots only for the two nearest stones.
  const neighbours = centres.map((_, cell) => {
    const around: [number, number, number][] = [];
    const ci = cell % N;
    const cj = Math.floor(cell / N);
    for (let j = cj - 2; j <= cj + 2; j++)
      for (let i = ci - 2; i <= ci + 2; i++) {
        const [px, pz, tone] = centres[((j + N) % N) * N + ((i + N) % N)];
        around.push([px + Math.floor(i / N), pz + Math.floor(j / N), tone]);
      }
    return around;
  });
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const v = y / S;
      const ci = Math.floor(u * N);
      const cj = Math.floor(v * N);
      let d1 = Infinity;
      let d2 = Infinity;
      let tone = 0.5;
      for (const stone of neighbours[cj * N + ci]) {
        const dx = stone[0] - u;
        const dz = stone[1] - v;
        const d = dx * dx + dz * dz;
        if (d < d1) {
          d2 = d1;
          d1 = d;
          tone = stone[2];
        } else if (d < d2) d2 = d;
      }
      // How far inside its stone: 0 on the joint, ~0.08 in the middle.
      const edge = (Math.sqrt(d2) - Math.sqrt(d1)) * N;
      const joint = Math.min(1, edge / 0.06);
      const dome = Math.min(1, edge / 0.35);
      const grainN = (rnd() - 0.5) * 18;
      const o = (y * S + x) * 4;
      img.data[o] = Math.max(0, Math.min(255, 128 + (tone - 0.5) * 60 + grainN - (1 - joint) * 70));
      img.data[o + 1] = Math.round(255 * (0.15 + 0.55 * joint + 0.3 * dome));
      img.data[o + 2] = 128;
      img.data[o + 3] = 255;
    }
  g.putImageData(img, 0, 0);
  return (paving = c);
}

/**
 * Where the detail pictures start: a point near the camera, moved only in
 * whole tiles so the pictures never slide. Kept small so the shader's sums
 * stay precise (the world is in units of 10 km).
 */
export const groundDetailUniforms = {
  groundDetailMap: { value: null as THREE.Texture | null },
  groundDetailOrigin: { value: new THREE.Vector2() },
  /**
   * Where the ground's noise is measured from: the camera's target on a
   * 100 km grid. Far from the map's origin (Nínive lies ~750 km out) a
   * world position has only ~8 cm of precision in 32 bits, and noise of a
   * metre or less read from it broke into pixel-sized blocks. Every noise
   * frequency the ground uses is a whole number of cells per 100 km, so the
   * pattern only changes when the target crosses that grid.
   */
  groundNoiseOrigin: { value: new THREE.Vector2() },
};
